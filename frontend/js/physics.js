(() => {
  const CS = (window.CrevasseSeam = window.CrevasseSeam || {});

  const SAFE_TENSION_LIMIT = 0.85;
  const SEVERE_GUST_THRESHOLD = 22;
  const ANCHOR_DURATION = 4.0;
  const ANCHOR_ACTIVATION_COST = 3.0;
  const ANCHOR_SPOOL_DRAIN = 2.2;
  const ANCHOR_MIN_SPOOL_KEEP = 0.25;

  function computeBobbinGustSlip(windForce) {
    const absWind = Math.abs(windForce || 0);
    if (absWind <= SEVERE_GUST_THRESHOLD) return 0;
    const excess = absWind - SEVERE_GUST_THRESHOLD;
    return Math.sign(windForce) * Math.min(185, excess * 4.2);
  }

  function canPairPolarity(a, b) {
    return a !== b;
  }

  function isThreadInCorniceDanger(bobbin, cornices) {
    if (bobbin.hookState !== 'casting' && bobbin.hookState !== 'hooked') {
      return false;
    }
    for (const cornice of cornices) {
      if (cornice.laneIndex !== bobbin.laneIndex) continue;
      if (cornice.phase !== 'telegraph' && cornice.phase !== 'shearing') {
        continue;
      }
      if (
        segmentIntersectsRect(
          bobbin.x,
          bobbin.y + 18,
          bobbin.hookPos.x,
          bobbin.hookPos.y,
          cornice.x,
          cornice.yStart,
          cornice.width,
          cornice.yEnd - cornice.yStart
        )
      ) {
        return true;
      }
    }
    return false;
  }

  function computeWindForce(baseForce, gustAmplitude, gustPeriod, elapsed) {
    if (gustPeriod <= 0) return baseForce;
    const phase = (elapsed / gustPeriod) * Math.PI * 2;
    return baseForce + Math.sin(phase) * gustAmplitude;
  }

  /**
   * Evaluates signed horizontal wind force at `elapsed` seconds. When a seeded
   * `gustSequence` is present (Daily Challenge), interpolates smoothly across
   * randomized gust segments with deterministic micro-turbulence.
   */
  function computeWindFromState(wind, elapsed) {
    const seq = wind.gustSequence;
    if (!seq || seq.length === 0) {
      return computeWindForce(
        wind.baseForce,
        wind.gustAmplitude,
        wind.gustPeriod,
        elapsed
      );
    }

    let totalCycle = 0;
    for (const seg of seq) {
      totalCycle += Math.max(0.2, seg.duration);
    }
    const wrapped = ((elapsed % totalCycle) + totalCycle) % totalCycle;

    let accum = 0;
    for (let i = 0; i < seq.length; i++) {
      const seg = seq[i];
      const dur = Math.max(0.2, seg.duration);
      if (wrapped <= accum + dur || i === seq.length - 1) {
        const prev = seq[(i - 1 + seq.length) % seq.length];
        const localT = Math.max(0, Math.min(1, (wrapped - accum) / dur));
        const smooth = 0.5 - 0.5 * Math.cos(Math.PI * localT);
        const baseWave =
          prev.targetForce + (seg.targetForce - prev.targetForce) * smooth;
        const ripple = Math.sin(elapsed * 2.7 + i * 1.9) * seg.turbulence;
        return baseWave + ripple;
      }
      accum += dur;
    }
    return wind.baseForce;
  }

  /**
   * Calculates a deterministic competitive score from completion status,
   * remaining spool, elapsed time, and clean-execution bonuses/penalties.
   */
  function computeChallengeScore(state) {
    const lockedCount = state.slots.filter((s) => s.locked).length;
    if (state.outcome !== 'victory') {
      return Math.max(0, lockedCount * 150 - state.shearCount * 40);
    }
    const baseCompletion = 1000;
    const spoolBonus = Math.round(Math.max(0, state.spool) * 18);
    const speedBonus = Math.max(0, Math.round((120 - state.elapsed) * 15));
    const cleanBonus = state.shearCount === 0 && state.repelCount === 0 ? 250 : 0;
    const penalties = state.shearCount * 120 + state.repelCount * 40;
    return Math.max(
      100,
      baseCompletion + spoolBonus + speedBonus + cleanBonus - penalties
    );
  }

  function findHookableBlock(
    bobbin,
    blocks,
    hookX,
    hookY,
    extraHitRadius = 12
  ) {
    let closest = null;
    let bestDist = Infinity;

    for (const blk of blocks) {
      if (blk.laneIndex !== bobbin.laneIndex) continue;
      if (blk.lockedSlotId !== null) continue;
      const dx = blk.x - hookX;
      const dy = blk.y - hookY;
      const dist = Math.hypot(dx, dy);
      if (dist <= blk.radius + extraHitRadius && dist < bestDist) {
        bestDist = dist;
        closest = blk;
      }
    }
    return closest;
  }

  function segmentIntersectsRect(x1, y1, x2, y2, rx, ry, rw, rh) {
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    const minY = Math.min(y1, y2);
    const maxY = Math.max(y1, y2);

    if (maxX < rx || minX > rx + rw || maxY < ry || minY > ry + rh) {
      return false;
    }

    const steps = 6;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const px = x1 + (x2 - x1) * t;
      const py = y1 + (y2 - y1) * t;
      if (px >= rx && px <= rx + rw && py >= ry && py <= ry + rh) {
        return true;
      }
    }
    return false;
  }

  function stepCornice(cornice, dt) {
    cornice.timer -= dt;
    if (cornice.phase === 'dormant') {
      if (cornice.timer <= 0) {
        cornice.phase = 'telegraph';
        cornice.timer = cornice.telegraphDuration;
        cornice.shearProgress = 0;
      }
    } else if (cornice.phase === 'telegraph') {
      if (cornice.timer <= 0) {
        cornice.phase = 'shearing';
        cornice.timer = cornice.shearDuration;
        cornice.shearProgress = 0;
      }
    } else if (cornice.phase === 'shearing') {
      cornice.shearProgress = Math.min(
        1,
        1 - Math.max(0, cornice.timer) / Math.max(0.01, cornice.shearDuration)
      );
      if (cornice.timer <= 0) {
        cornice.phase = 'cooldown';
        cornice.timer = cornice.safeDuration;
        cornice.shearProgress = 0;
      }
    } else if (cornice.phase === 'cooldown') {
      if (cornice.timer <= 0) {
        cornice.phase = 'telegraph';
        cornice.timer = cornice.telegraphDuration;
        cornice.shearProgress = 0;
      }
    }
  }

  function evaluateOutcome(state) {
    const allLocked =
      state.slots.length > 0 && state.slots.every((s) => s.locked);
    if (allLocked) {
      return {
        outcome: 'victory',
        reason: 'All seam patterns locked into stable bridges!',
      };
    }
    if (state.spool <= 0) {
      return {
        outcome: 'defeat',
        reason: 'Spools emptied before all seam bridges locked.',
      };
    }
    return { outcome: 'none', reason: '' };
  }

  function addCue(state, x, y, text, color) {
    state.cues.push({
      id: state.nextCueId++,
      x,
      y,
      text,
      color,
      life: 1.5,
      maxLife: 1.5,
    });
  }

  function stepSimulation(state, intent, rawDt) {
    const dt = Math.min(Math.max(rawDt, 0), 0.05);
    const events = [];

    if (state.outcome !== 'none') {
      return events;
    }

    state.shakeTrauma = Math.max(0, state.shakeTrauma - dt * 1.9);
    for (let i = state.cues.length - 1; i >= 0; i--) {
      state.cues[i].life -= dt;
      state.cues[i].y -= dt * 22;
      if (state.cues[i].life <= 0) {
        state.cues.splice(i, 1);
      }
    }

    for (const slot of state.slots) {
      if (slot.locked && slot.lockAnim < 1) {
        slot.lockAnim = Math.min(1, slot.lockAnim + dt * 4.5);
      }
    }

    if (state.hitstopTimer > 0) {
      state.hitstopTimer = Math.max(0, state.hitstopTimer - dt);
      return events;
    }

    state.elapsed += dt;

    if (
      intent.selectLaneIndex !== null &&
      intent.selectLaneIndex >= 0 &&
      intent.selectLaneIndex < state.lanes.length
    ) {
      state.activeLane = intent.selectLaneIndex;
    } else if (intent.switchLaneDelta !== 0 && state.lanes.length > 1) {
      state.activeLane =
        (state.activeLane + intent.switchLaneDelta + state.lanes.length) %
        state.lanes.length;
    }

    state.wind.currentForce = computeWindFromState(state.wind, state.elapsed);

    while (state.elapsed >= state.nextWindSampleTime) {
      const sampleTime = Number(state.nextWindSampleTime.toFixed(2));
      const sampleVelocity = computeWindFromState(state.wind, sampleTime);
      const shearActive = state.cornices.some(
        (c) => c.phase === 'telegraph' || c.phase === 'shearing'
      );
      state.windHistory.push({
        time: sampleTime,
        velocity: sampleVelocity,
        gust: Math.abs(sampleVelocity),
        shearActive,
      });
      if (state.windHistory.length > 48) {
        state.windHistory.shift();
      }
      state.nextWindSampleTime += 0.25;
    }

    const activeBobbin = state.bobbins[state.activeLane] || state.bobbins[0];
    const bobbinSpeed = 460;
    const gustSlip = computeBobbinGustSlip(state.wind.currentForce);

    for (const bobbin of state.bobbins) {
      const isActive = bobbin.id === activeBobbin.id;

      if (isActive && intent.anchorJustPressed) {
        if (bobbin.anchored) {
          bobbin.anchored = false;
          bobbin.anchorTimer = 0;
          events.push({
            type: 'unanchor',
            x: bobbin.x,
            y: bobbin.y,
            laneIndex: bobbin.laneIndex,
          });
        } else if (state.spool > ANCHOR_ACTIVATION_COST + ANCHOR_MIN_SPOOL_KEEP) {
          state.spool = Math.max(0, state.spool - ANCHOR_ACTIVATION_COST);
          bobbin.anchored = true;
          bobbin.anchorTimer = ANCHOR_DURATION;
          bobbin.vx = 0;
          state.shakeTrauma = Math.min(1, state.shakeTrauma + 0.14);
          addCue(
            state,
            bobbin.x,
            bobbin.y - 34,
            `AXE ANCHORED! -${ANCHOR_ACTIVATION_COST}m`,
            '#38BDF8'
          );
          events.push({
            type: 'anchor',
            x: bobbin.x,
            y: bobbin.y,
            laneIndex: bobbin.laneIndex,
          });
        } else {
          addCue(
            state,
            bobbin.x,
            bobbin.y - 34,
            'LOW SPOOL FOR AXE ANCHOR',
            '#FB7185'
          );
          events.push({
            type: 'anchorDenied',
            x: bobbin.x,
            y: bobbin.y,
            laneIndex: bobbin.laneIndex,
          });
        }
      }

      if (bobbin.anchored) {
        bobbin.anchorTimer = Math.max(0, (bobbin.anchorTimer || 0) - dt);
        bobbin.vx = 0;
        if (bobbin.anchorTimer <= 0 || state.spool <= ANCHOR_MIN_SPOOL_KEEP) {
          bobbin.anchored = false;
          bobbin.anchorTimer = 0;
          events.push({
            type: 'unanchor',
            x: bobbin.x,
            y: bobbin.y,
            laneIndex: bobbin.laneIndex,
          });
        }
      }

      if (isActive) {
        if (!bobbin.anchored) {
          if (intent.moveX !== 0) {
            bobbin.vx = intent.moveX * bobbinSpeed + gustSlip * 0.45;
            bobbin.x += bobbin.vx * dt;
          } else if (intent.targetBobbinX !== null) {
            const diff = intent.targetBobbinX - bobbin.x;
            const maxStep = bobbinSpeed * 1.45 * dt;
            if (Math.abs(diff) <= maxStep) {
              bobbin.x = intent.targetBobbinX;
              bobbin.vx = gustSlip * 0.3;
              bobbin.x += gustSlip * 0.3 * dt;
            } else {
              const dir = Math.sign(diff);
              bobbin.x += (dir * maxStep) + gustSlip * 0.3 * dt;
              bobbin.vx = dir * bobbinSpeed + gustSlip * 0.3;
            }
          } else {
            const damping = Math.pow(0.001, dt);
            bobbin.vx = bobbin.vx * damping + gustSlip * (1 - damping);
            bobbin.x += gustSlip * dt;
          }

          bobbin.x = Math.max(bobbin.minX, Math.min(bobbin.maxX, bobbin.x));
        }

        let targetAim = Math.PI / 2;
        if (intent.aimWorld) {
          const dx = intent.aimWorld.x - bobbin.x;
          const dy = Math.max(40, intent.aimWorld.y - bobbin.y);
          targetAim = Math.atan2(dy, dx);
        } else {
          let bestBlock = null;
          let bestScore = Infinity;
          for (const blk of state.blocks) {
            if (blk.laneIndex !== bobbin.laneIndex || blk.lockedSlotId !== null) {
              continue;
            }
            const score = Math.abs(blk.x - bobbin.x);
            if (score < bestScore) {
              bestScore = score;
              bestBlock = blk;
            }
          }
          if (bestBlock && bestScore < 220) {
            targetAim = Math.atan2(
              Math.max(60, bestBlock.y - bobbin.y),
              bestBlock.x - bobbin.x
            );
          }
        }
        bobbin.aimAngle += (targetAim - bobbin.aimAngle) * Math.min(1, dt * 16);

        if (intent.releaseJustPressed && bobbin.hookState === 'hooked') {
          bobbin.hookState = 'retracting';
          bobbin.hookedBlockId = null;
        }

        if (intent.castJustPressed && bobbin.hookState !== 'idle') {
          state.castBufferTimer = 0.14;
        } else {
          state.castBufferTimer = Math.max(0, (state.castBufferTimer || 0) - dt);
        }

        if (
          (intent.castJustPressed || state.castBufferTimer > 0) &&
          bobbin.hookState === 'idle'
        ) {
          state.castBufferTimer = 0;
          const speed = 780;
          bobbin.hookState = 'casting';
          bobbin.hookPos = { x: bobbin.x, y: bobbin.y + 18 };
          bobbin.hookVel = {
            x: Math.cos(bobbin.aimAngle) * speed,
            y: Math.sin(bobbin.aimAngle) * speed,
          };
          events.push({
            type: 'cast',
            x: bobbin.x,
            y: bobbin.y,
            laneIndex: bobbin.laneIndex,
          });
        }
      } else if (!bobbin.anchored) {
        const damping = Math.pow(0.001, dt);
        bobbin.vx = bobbin.vx * damping + gustSlip * 0.75 * (1 - damping);
        bobbin.x = Math.max(
          bobbin.minX,
          Math.min(bobbin.maxX, bobbin.x + gustSlip * 0.75 * dt)
        );
      }

      if (bobbin.hookState === 'idle' && Math.abs(bobbin.vx) > 2) {
        bobbin.wheelAngle += (bobbin.vx / 28) * dt;
      }

      const lane = state.lanes[bobbin.laneIndex];

      if (bobbin.hookState === 'idle') {
        bobbin.hookPos.x = bobbin.x;
        bobbin.hookPos.y = bobbin.y + 18;
        bobbin.threadTension = Math.max(0, bobbin.threadTension - dt * 4);
      } else if (bobbin.hookState === 'casting') {
        bobbin.hookVel.x += state.wind.currentForce * 1.15 * dt;
        bobbin.hookPos.x += bobbin.hookVel.x * dt;
        bobbin.hookPos.y += bobbin.hookVel.y * dt;
        bobbin.threadTension = isThreadInCorniceDanger(bobbin, state.cornices)
          ? 0.92
          : 0.62;
        bobbin.wheelAngle += dt * 10;

        const hitBlock = findHookableBlock(
          bobbin,
          state.blocks,
          bobbin.hookPos.x,
          bobbin.hookPos.y
        );
        if (hitBlock) {
          bobbin.hookState = 'hooked';
          bobbin.hookedBlockId = hitBlock.id;
          bobbin.threadTension = 0.9;
          events.push({
            type: 'hook',
            x: hitBlock.x,
            y: hitBlock.y,
            laneIndex: bobbin.laneIndex,
          });
        } else if (
          bobbin.hookPos.y >= lane.crevasseBottomY - 6 ||
          bobbin.hookPos.x < 100 ||
          bobbin.hookPos.x > 1180 ||
          Math.hypot(bobbin.hookPos.x - bobbin.x, bobbin.hookPos.y - bobbin.y) >
            450
        ) {
          bobbin.hookState = 'retracting';
        }
      } else if (bobbin.hookState === 'retracting') {
        const tx = bobbin.x;
        const ty = bobbin.y + 18;
        const dx = tx - bobbin.hookPos.x;
        const dy = ty - bobbin.hookPos.y;
        const dist = Math.hypot(dx, dy);
        const retractSpeed = 920;
        bobbin.wheelAngle -= dt * 14;
        bobbin.threadTension = 0.35;

        if (dist <= retractSpeed * dt + 8) {
          bobbin.hookState = 'idle';
          bobbin.hookPos = { x: tx, y: ty };
          bobbin.threadTension = 0;
        } else {
          bobbin.hookPos.x += (dx / dist) * retractSpeed * dt;
          bobbin.hookPos.y += (dy / dist) * retractSpeed * dt;
        }
      } else if (bobbin.hookState === 'hooked') {
        const hookedBlk = state.blocks.find(
          (b) => b.id === bobbin.hookedBlockId
        );
        if (!hookedBlk || hookedBlk.lockedSlotId !== null) {
          bobbin.hookState = 'retracting';
          bobbin.hookedBlockId = null;
        } else {
          const windLoad =
            Math.min(0.28, Math.abs(state.wind.currentForce) * 0.0055) *
            (bobbin.anchored ? 0.55 : 1);
          const inDanger = isThreadInCorniceDanger(bobbin, state.cornices);
          let targetTension;

          if (isActive && intent.winding) {
            const dx = bobbin.x - hookedBlk.x;
            const dy = bobbin.y + 34 - hookedBlk.y;
            const dist = Math.max(1, Math.hypot(dx, dy));
            const pullAccel = 740;
            hookedBlk.vx += (dx / dist) * pullAccel * dt;
            hookedBlk.vy += (dy / dist) * pullAccel * dt;
            bobbin.wheelAngle -= dt * 13;
            targetTension = 0.72 + windLoad + (inDanger ? 0.25 : 0);
          } else {
            const dx = bobbin.x - hookedBlk.x;
            const dy = bobbin.y + 42 - hookedBlk.y;
            const dist = Math.hypot(dx, dy);
            if (dist > 140) {
              hookedBlk.vx += (dx / dist) * 180 * dt;
              hookedBlk.vy += (dy / dist) * 180 * dt;
            }
            targetTension = 0.42 + windLoad * 0.65 + (inDanger ? 0.46 : 0);
          }
          bobbin.threadTension +=
            (targetTension - bobbin.threadTension) * Math.min(1, dt * 10);
          bobbin.hookPos.x = hookedBlk.x;
          bobbin.hookPos.y = hookedBlk.y;
        }
      }
    }

    for (const blk of state.blocks) {
      if (blk.repelFlash > 0) blk.repelFlash = Math.max(0, blk.repelFlash - dt);
      if (blk.snapScale !== 1) {
        blk.snapScale += (1 - blk.snapScale) * Math.min(1, dt * 10);
      }

      if (blk.lockedSlotId !== null) {
        const slot = state.slots.find((s) => s.id === blk.lockedSlotId);
        if (slot) {
          blk.x += (slot.x - blk.x) * Math.min(1, dt * 18);
          blk.y += (slot.y - blk.y) * Math.min(1, dt * 18);
        }
        continue;
      }

      const lane = state.lanes[blk.laneIndex];
      const isHooked = state.bobbins.some(
        (b) => b.hookState === 'hooked' && b.hookedBlockId === blk.id
      );

      blk.vx += state.wind.currentForce * 1.45 * dt;

      if (!isHooked) {
        blk.vx += (blk.homeX - blk.x) * 1.8 * dt;
        blk.vy += (blk.homeY - blk.y) * 2.4 * dt;
      } else {
        blk.vy += 45 * dt;
      }

      const damping = Math.pow(0.18, dt);
      blk.vx *= damping;
      blk.vy *= damping;

      blk.x += blk.vx * dt;
      blk.y += blk.vy * dt;

      const minX = 140;
      const maxX = 1140;
      const minY = lane.crevasseTopY + blk.radius + 4;
      const maxY = lane.crevasseBottomY - blk.radius - 4;
      if (blk.x < minX) {
        blk.x = minX;
        blk.vx = Math.abs(blk.vx) * 0.4;
      }
      if (blk.x > maxX) {
        blk.x = maxX;
        blk.vx = -Math.abs(blk.vx) * 0.4;
      }
      if (blk.y < minY) {
        blk.y = minY;
        blk.vy = Math.abs(blk.vy) * 0.3;
      }
      if (blk.y > maxY) {
        blk.y = maxY;
        blk.vy = -Math.abs(blk.vy) * 0.3;
      }

      for (const slot of state.slots) {
        if (slot.laneIndex !== blk.laneIndex || slot.locked) continue;
        const dx = blk.x - slot.x;
        const dy = blk.y - slot.y;
        const dist = Math.hypot(dx, dy);

        if (dist <= slot.radius + blk.radius * 0.28) {
          if (canPairPolarity(slot.anchorPolarity, blk.polarity)) {
            slot.locked = true;
            slot.lockAnim = 0.05;
            slot.pairedBlockId = blk.id;
            blk.lockedSlotId = slot.id;
            blk.vx = 0;
            blk.vy = 0;
            blk.snapScale = 1.24;

            for (const b of state.bobbins) {
              if (b.hookedBlockId === blk.id) {
                b.hookState = 'idle';
                b.hookedBlockId = null;
                b.hookPos = { x: b.x, y: b.y + 18 };
                b.threadTension = 0;
              }
            }

            state.spool = Math.min(state.maxSpool, state.spool + state.lockBonus);
            state.hitstopTimer = 0.055;
            state.shakeTrauma = Math.min(1, state.shakeTrauma + 0.38);
            addCue(
              state,
              slot.x,
              slot.y - 36,
              `BRIDGE LOCKED +${state.lockBonus}m`,
              '#34D399'
            );
            events.push({
              type: 'lock',
              x: slot.x,
              y: slot.y,
              laneIndex: slot.laneIndex,
            });
            break;
          } else if (blk.repelFlash <= 0) {
            const nx = dx / Math.max(1, dist);
            const ny = Math.max(0.5, dy / Math.max(1, dist));
            blk.vx = nx * 240;
            blk.vy = ny * 310;
            blk.repelFlash = 0.55;
            blk.snapScale = 0.8;
            state.repelCount += 1;
            state.shakeTrauma = Math.min(1, state.shakeTrauma + 0.25);

            for (const b of state.bobbins) {
              if (b.hookedBlockId === blk.id) {
                b.hookState = 'retracting';
                b.hookedBlockId = null;
              }
            }
            addCue(
              state,
              slot.x,
              slot.y - 34,
              'SAME POLARITY REPELS! PAIR + WITH -',
              '#F87171'
            );
            events.push({
              type: 'repel',
              x: slot.x,
              y: slot.y,
              laneIndex: slot.laneIndex,
            });
          }
        }
      }
    }

    for (const cornice of state.cornices) {
      const prevPhase = cornice.phase;
      stepCornice(cornice, dt);

      if (prevPhase !== cornice.phase) {
        if (cornice.phase === 'telegraph') {
          events.push({
            type: 'corniceWarning',
            x: cornice.x + cornice.width * 0.5,
            y: cornice.yStart,
            laneIndex: cornice.laneIndex,
          });
        } else if (cornice.phase === 'shearing') {
          events.push({
            type: 'corniceShear',
            x: cornice.x + cornice.width * 0.5,
            y: cornice.yStart,
            laneIndex: cornice.laneIndex,
          });
        }
      }

      if (cornice.phase === 'shearing') {
        const shearY =
          cornice.yStart +
          (cornice.yEnd - cornice.yStart) * cornice.shearProgress;
        const slabHeight = 36;

        for (const bobbin of state.bobbins) {
          if (bobbin.laneIndex !== cornice.laneIndex) continue;
          if (
            bobbin.hookState !== 'casting' &&
            bobbin.hookState !== 'hooked'
          ) {
            continue;
          }

          const hitThread = segmentIntersectsRect(
            bobbin.x,
            bobbin.y + 18,
            bobbin.hookPos.x,
            bobbin.hookPos.y,
            cornice.x,
            shearY - slabHeight / 2,
            cornice.width,
            slabHeight
          );

          if (hitThread) {
            const midX = (bobbin.x + bobbin.hookPos.x) * 0.5;
            const midY = (bobbin.y + bobbin.hookPos.y) * 0.5;
            if (bobbin.hookedBlockId) {
              const hookedBlk = state.blocks.find(
                (b) => b.id === bobbin.hookedBlockId
              );
              if (hookedBlk) {
                hookedBlk.vy += 190;
                hookedBlk.snapScale = 0.82;
              }
            }
            bobbin.hookState = 'retracting';
            bobbin.hookedBlockId = null;
            bobbin.threadTension = 0;

            state.spool = Math.max(0, state.spool - state.shearPenalty);
            state.shearCount += 1;
            state.hitstopTimer = 0.045;
            state.shakeTrauma = Math.min(1, state.shakeTrauma + 0.52);
            addCue(
              state,
              midX,
              midY,
              `SHEARED! -${state.shearPenalty}m`,
              '#FBBF24'
            );
            events.push({
              type: 'shear',
              x: midX,
              y: midY,
              laneIndex: cornice.laneIndex,
            });
          }
        }
      }
    }

    state.tensionWarningCooldown = Math.max(
      0,
      (state.tensionWarningCooldown || 0) - dt
    );
    const overTensionBobbin = state.bobbins.find(
      (b) => b.threadTension > SAFE_TENSION_LIMIT
    );
    if (overTensionBobbin) {
      if (state.tensionWarningCooldown <= 0) {
        state.tensionWarningCooldown = 0.85;
        events.push({
          type: 'tensionWarning',
          x: overTensionBobbin.x,
          y: overTensionBobbin.y,
          laneIndex: overTensionBobbin.laneIndex,
        });
      }
    } else {
      state.tensionWarningCooldown = Math.min(
        state.tensionWarningCooldown,
        0.15
      );
    }

    const isActivelyWinding =
      intent.winding &&
      (activeBobbin.hookState === 'hooked' ||
        activeBobbin.hookState === 'casting');
    let anchoredCount = 0;
    for (let i = 0; i < state.bobbins.length; i++) {
      if (state.bobbins[i].anchored) anchoredCount++;
    }
    const drainRate =
      state.passiveSpoolDrain +
      (isActivelyWinding ? state.windSpoolDrain : 0) +
      anchoredCount * ANCHOR_SPOOL_DRAIN;
    state.spool = Math.max(0, state.spool - drainRate * dt);

    // Smooth damped camera tracking around active bobbin & lane
    if (!state.camera) {
      state.camera = { x: 0, y: 0, zoom: 1 };
    }
    const activeLaneObj = state.lanes[state.activeLane] || state.lanes[0];
    const laneMidY = activeLaneObj
      ? (activeLaneObj.railY + activeLaneObj.crevasseBottomY) * 0.5
      : 360;
    const targetCamX = (activeBobbin.x - 640) * -0.045;
    const targetCamY = (laneMidY - 360) * -0.04;
    const targetZoom =
      activeBobbin.hookState === 'hooked'
        ? 1.016
        : activeBobbin.hookState === 'casting'
        ? 1.008
        : 1.0;
    const camBlend = 1 - Math.exp(-6.5 * dt);
    state.camera.x += (targetCamX - state.camera.x) * camBlend;
    state.camera.y += (targetCamY - state.camera.y) * camBlend;
    state.camera.zoom += (targetZoom - state.camera.zoom) * camBlend;

    const result = evaluateOutcome(state);
    if (result.outcome !== 'none') {
      state.outcome = result.outcome;
      state.outcomeReason = result.reason;
      events.push({
        type: result.outcome,
        x: activeBobbin.x,
        y: activeBobbin.y,
      });
    }

    return events;
  }

  function computeNextShearCountdown(cornices) {
    if (cornices.length === 0) return null;
    let soonest = Infinity;
    for (const c of cornices) {
      if (c.phase === 'shearing') {
        return 0;
      }
      if (c.phase === 'telegraph') {
        soonest = Math.min(soonest, Math.max(0, c.timer));
      } else {
        soonest = Math.min(
          soonest,
          Math.max(0, c.timer) + c.telegraphDuration
        );
      }
    }
    return Number.isFinite(soonest) ? soonest : null;
  }

  function projectCorniceShearWindows(cornices, horizonSec = 4.5) {
    const windows = [];
    for (const c of cornices) {
      let offset = 0;
      let phase = c.phase;
      let remaining = Math.max(0, c.timer);

      for (let guard = 0; guard < 16 && offset < horizonSec; guard++) {
        const span = Math.min(remaining, horizonSec - offset);
        if (span > 0.01 && (phase === 'telegraph' || phase === 'shearing')) {
          windows.push({
            startOffset: Number(offset.toFixed(2)),
            endOffset: Number((offset + span).toFixed(2)),
            phase,
            laneIndex: c.laneIndex,
          });
        }
        offset += remaining;
        if (phase === 'dormant' || phase === 'cooldown') {
          phase = 'telegraph';
          remaining = Math.max(0.1, c.telegraphDuration);
        } else if (phase === 'telegraph') {
          phase = 'shearing';
          remaining = Math.max(0.1, c.shearDuration);
        } else {
          phase = 'cooldown';
          remaining = Math.max(0.1, c.safeDuration);
        }
      }
    }
    return windows.sort((a, b) => a.startOffset - b.startOffset);
  }

  function computePeakGustThreshold(wind) {
    const maxAbs = Math.max(
      Math.abs(wind.baseForce + wind.gustAmplitude),
      Math.abs(wind.baseForce - wind.gustAmplitude),
      Math.abs(wind.currentForce)
    );
    return Number(Math.max(18, maxAbs * 0.72).toFixed(1));
  }

  function computeAvalancheRiskAssessment(state, horizonSec = 6.5) {
    const wind = state.wind || {
      baseForce: 0,
      gustAmplitude: 0,
      gustPeriod: 6,
      currentForce: 0,
    };
    const threshold = Math.max(30, computePeakGustThreshold(wind) * 0.88);
    const stepSec = 0.5;
    const count = Math.floor(horizonSec / stepSec);

    let currentRun = 0;
    let bestRun = 0;
    let bestStartOffset = null;
    let runStart = null;
    let peakWind = Math.abs(wind.currentForce || 0);
    let soonestHighOffset = null;

    for (let i = 0; i <= count; i++) {
      const offset = Number((i * stepSec).toFixed(2));
      const speed = Math.abs(
        computeWindFromState(wind, (state.elapsed || 0) + offset)
      );
      if (speed > peakWind) peakWind = speed;

      if (speed >= threshold) {
        if (soonestHighOffset === null) soonestHighOffset = offset;
        if (runStart === null) runStart = offset;
        currentRun++;
        if (currentRun > bestRun) {
          bestRun = currentRun;
          bestStartOffset = runStart;
        }
      } else {
        currentRun = 0;
        runStart = null;
      }
    }

    // Count recent sustained high-wind samples from windHistory
    let recentHighSec = 0;
    const history = Array.isArray(state.windHistory) ? state.windHistory : [];
    for (let i = history.length - 1; i >= 0; i--) {
      if (Math.abs(history[i].velocity || 0) >= threshold) {
        recentHighSec += 0.25;
      } else {
        break;
      }
    }

    const sustainedDurationSec = Number(
      Math.max(bestRun * stepSec, recentHighSec).toFixed(1)
    );
    const soonestSurgeOffset =
      soonestHighOffset !== null
        ? soonestHighOffset
        : bestStartOffset !== null
        ? bestStartOffset
        : horizonSec;

    const nextShear = computeNextShearCountdown(state.cornices || []);
    const imminentWallCollapse =
      nextShear !== null && nextShear <= 2.5;

    let level = 'low';
    if (
      sustainedDurationSec >= 1.0 &&
      soonestSurgeOffset <= 2.5 &&
      peakWind >= threshold
    ) {
      if (
        (soonestSurgeOffset <= 0.5 &&
          (peakWind >= 42 || sustainedDurationSec >= 2.0)) ||
        (imminentWallCollapse && peakWind >= 36)
      ) {
        level = 'critical';
      } else {
        level = 'elevated';
      }
    }

    const visible = level !== 'low';
    const message =
      level === 'critical'
        ? imminentWallCollapse
          ? 'AVALANCHE RISK CRITICAL — CREVASSE WALL COLLAPSE IMMINENT'
          : 'AVALANCHE RISK CRITICAL — SUSTAINED GALE WALL INSTABILITY'
        : level === 'elevated'
        ? soonestSurgeOffset <= 0.5
          ? 'AVALANCHE WARNING — SUSTAINED HIGH GUSTS THREATENING WALLS'
          : `AVALANCHE WARNING — SUSTAINED GUST SURGE IN +${soonestSurgeOffset.toFixed(
              1
            )}s`
        : 'Crevasse walls stable';

    return {
      visible,
      level,
      threshold: Number(threshold.toFixed(1)),
      peakPredictedWind: Number(peakWind.toFixed(1)),
      sustainedDurationSec,
      soonestSurgeOffset: Number(soonestSurgeOffset.toFixed(1)),
      imminentWallCollapse,
      message,
    };
  }

  function buildHudSnapshot(state) {
    const lockedCount = state.slots.filter((s) => s.locked).length;
    const corniceWarning = state.cornices.some(
      (c) => c.phase === 'telegraph' || c.phase === 'shearing'
    );
    const dormantTimers = state.cornices
      .filter((c) => c.phase === 'dormant')
      .map((c) => c.timer);
    const corniceGraceRemaining =
      dormantTimers.length > 0 ? Math.max(0, Math.min(...dormantTimers)) : 0;

    const activeBobbin = state.bobbins[state.activeLane] || state.bobbins[0];
    const maxTension = state.bobbins.reduce(
      (m, b) => Math.max(m, b.threadTension),
      0
    );
    const threadTension = activeBobbin ? activeBobbin.threadTension : 0;
    const tensionWarning = maxTension > SAFE_TENSION_LIMIT;
    const spoolHealthPct = Math.max(
      0,
      Math.min(100, Math.round((state.spool / Math.max(1, state.maxSpool)) * 100))
    );

    let liveStatus = { code: 'ready', label: 'READY' };
    if (tensionWarning) {
      liveStatus = { code: 'overtension', label: 'OVER-TENSION' };
    } else if (corniceWarning) {
      liveStatus = { code: 'cornice', label: 'CORNICE ALERT' };
    } else if (activeBobbin && activeBobbin.anchored) {
      liveStatus = { code: 'anchored', label: 'ANCHORED' };
    } else if (
      activeBobbin &&
      activeBobbin.hookState === 'hooked' &&
      activeBobbin.threadTension > 0.65
    ) {
      liveStatus = { code: 'reeling', label: 'REELING' };
    } else if (activeBobbin && activeBobbin.hookState === 'casting') {
      liveStatus = { code: 'casting', label: 'CASTING' };
    } else if (state.levelId === 1 && corniceGraceRemaining > 0) {
      liveStatus = { code: 'calm', label: 'TUTORIAL CALM' };
    }

    return {
      levelId: state.levelId,
      levelName: state.levelName,
      isDailyChallenge: state.isDailyChallenge,
      dailyDateKey: state.dailyDateKey,
      dailySeedCode: state.dailySeedCode,
      elapsed: state.elapsed,
      spool: state.spool,
      maxSpool: state.maxSpool,
      lockedCount,
      totalSlots: state.slots.length,
      activeLane: state.activeLane,
      laneCount: state.lanes.length,
      laneLabels: state.lanes.map((l) => l.label),
      windForce: state.wind.currentForce,
      windBaseForce: state.wind.baseForce,
      windGustAmplitude: state.wind.gustAmplitude,
      windGustPeriod: state.wind.gustPeriod,
      windGustSequence: state.wind.gustSequence,
      windHistory: state.windHistory.slice(),
      nextShearCountdown: computeNextShearCountdown(state.cornices),
      upcomingShearWindows: projectCorniceShearWindows(state.cornices, 4.5),
      peakGustThreshold: computePeakGustThreshold(state.wind),
      threadTension,
      safeTensionLimit: SAFE_TENSION_LIMIT,
      tensionWarning,
      spoolHealthPct,
      hookState: activeBobbin ? activeBobbin.hookState : 'idle',
      anchored: Boolean(activeBobbin && activeBobbin.anchored),
      anchorTimer: activeBobbin ? activeBobbin.anchorTimer || 0 : 0,
      anchorMaxDuration: ANCHOR_DURATION,
      severeWind: Math.abs(state.wind.currentForce || 0) > SEVERE_GUST_THRESHOLD,
      liveStatus,
      corniceWarning,
      corniceGraceRemaining,
      avalancheRisk: computeAvalancheRiskAssessment(state),
      outcome: state.outcome,
      outcomeReason: state.outcomeReason,
      shearCount: state.shearCount,
      repelCount: state.repelCount,
      score: computeChallengeScore(state),
    };
  }

  CS.SAFE_TENSION_LIMIT = SAFE_TENSION_LIMIT;
  CS.SEVERE_GUST_THRESHOLD = SEVERE_GUST_THRESHOLD;
  CS.ANCHOR_DURATION = ANCHOR_DURATION;
  CS.ANCHOR_ACTIVATION_COST = ANCHOR_ACTIVATION_COST;
  CS.ANCHOR_SPOOL_DRAIN = ANCHOR_SPOOL_DRAIN;
  CS.computeBobbinGustSlip = computeBobbinGustSlip;
  CS.canPairPolarity = canPairPolarity;
  CS.computeWindForce = computeWindForce;
  CS.computeWindFromState = computeWindFromState;
  CS.computeChallengeScore = computeChallengeScore;
  CS.findHookableBlock = findHookableBlock;
  CS.segmentIntersectsRect = segmentIntersectsRect;
  CS.stepCornice = stepCornice;
  CS.evaluateOutcome = evaluateOutcome;
  CS.stepSimulation = stepSimulation;
  CS.computeNextShearCountdown = computeNextShearCountdown;
  CS.projectCorniceShearWindows = projectCorniceShearWindows;
  CS.computePeakGustThreshold = computePeakGustThreshold;
  CS.computeAvalancheRiskAssessment = computeAvalancheRiskAssessment;
  CS.buildHudSnapshot = buildHudSnapshot;
})();

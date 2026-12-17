import {
  Bobbin,
  HudSnapshot,
  InputIntent,
  OutcomeKind,
  Polarity,
  PolarityBlock,
  SeamSlot,
  SimulationState,
  SnowCornice,
  WindState,
} from './types';

export interface SimEvent {
  type:
    | 'cast'
    | 'hook'
    | 'lock'
    | 'repel'
    | 'shear'
    | 'corniceWarning'
    | 'corniceShear'
    | 'victory'
    | 'defeat';
  x: number;
  y: number;
  laneIndex?: number;
}

export function canPairPolarity(a: Polarity, b: Polarity): boolean {
  return a !== b;
}

export function computeWindForce(
  baseForce: number,
  gustAmplitude: number,
  gustPeriod: number,
  elapsed: number
): number {
  if (gustPeriod <= 0) return baseForce;
  const phase = (elapsed / gustPeriod) * Math.PI * 2;
  return baseForce + Math.sin(phase) * gustAmplitude;
}

/**
 * Evaluates signed horizontal wind force at `elapsed` seconds. When a seeded
 * `gustSequence` is present (Daily Challenge), interpolates smoothly across
 * randomized gust segments with deterministic micro-turbulence.
 */
export function computeWindFromState(wind: WindState, elapsed: number): number {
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
export function computeChallengeScore(
  state: Pick<
    SimulationState,
    'outcome' | 'spool' | 'elapsed' | 'shearCount' | 'repelCount' | 'slots'
  >
): number {
  const lockedCount = state.slots.filter((s) => s.locked).length;
  if (state.outcome !== 'victory') {
    return Math.max(0, lockedCount * 150 - state.shearCount * 40);
  }
  const baseCompletion = 1000;
  const spoolBonus = Math.round(Math.max(0, state.spool) * 18);
  const speedBonus = Math.max(0, Math.round((120 - state.elapsed) * 15));
  const cleanBonus = state.shearCount === 0 && state.repelCount === 0 ? 250 : 0;
  const penalties = state.shearCount * 120 + state.repelCount * 40;
  return Math.max(100, baseCompletion + spoolBonus + speedBonus + cleanBonus - penalties);
}

export function findHookableBlock(
  bobbin: Bobbin,
  blocks: PolarityBlock[],
  hookX: number,
  hookY: number,
  extraHitRadius = 12
): PolarityBlock | null {
  let closest: PolarityBlock | null = null;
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

export function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean {
  const minX = Math.min(x1, x2);
  const maxX = Math.max(x1, x2);
  const minY = Math.min(y1, y2);
  const maxY = Math.max(y1, y2);

  if (maxX < rx || minX > rx + rw || maxY < ry || minY > ry + rh) {
    return false;
  }

  // Also check if endpoints or center cross horizontal overlap cleanly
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

export function stepCornice(cornice: SnowCornice, dt: number): void {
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

export function evaluateOutcome(state: SimulationState): {
  outcome: OutcomeKind;
  reason: string;
} {
  const allLocked = state.slots.length > 0 && state.slots.every((s) => s.locked);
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

function addCue(
  state: SimulationState,
  x: number,
  y: number,
  text: string,
  color: string
) {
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

export function stepSimulation(
  state: SimulationState,
  intent: InputIntent,
  rawDt: number
): SimEvent[] {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  const events: SimEvent[] = [];

  if (state.outcome !== 'none') {
    return events;
  }

  // Decay trauma & floating cues in real time even during hitstop
  state.shakeTrauma = Math.max(0, state.shakeTrauma - dt * 1.9);
  for (let i = state.cues.length - 1; i >= 0; i--) {
    state.cues[i].life -= dt;
    state.cues[i].y -= dt * 22;
    if (state.cues[i].life <= 0) {
      state.cues.splice(i, 1);
    }
  }

  // Slot lock animations continue smoothly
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

  // Update lane switching
  if (intent.selectLaneIndex !== null && intent.selectLaneIndex >= 0 && intent.selectLaneIndex < state.lanes.length) {
    state.activeLane = intent.selectLaneIndex;
  } else if (intent.switchLaneDelta !== 0 && state.lanes.length > 1) {
    state.activeLane =
      (state.activeLane + intent.switchLaneDelta + state.lanes.length) %
      state.lanes.length;
  }

  // Update dynamic alpine wind & record rolling history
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

  // Move active bobbin & update all bobbins
  const activeBobbin = state.bobbins[state.activeLane] ?? state.bobbins[0];
  const bobbinSpeed = 460;

  for (const bobbin of state.bobbins) {
    const isActive = bobbin.id === activeBobbin.id;

    if (isActive) {
      if (intent.moveX !== 0) {
        bobbin.vx = intent.moveX * bobbinSpeed;
        bobbin.x += bobbin.vx * dt;
      } else if (intent.targetBobbinX !== null) {
        const diff = intent.targetBobbinX - bobbin.x;
        const maxStep = bobbinSpeed * 1.45 * dt;
        if (Math.abs(diff) <= maxStep) {
          bobbin.x = intent.targetBobbinX;
          bobbin.vx = 0;
        } else {
          const dir = Math.sign(diff);
          bobbin.x += dir * maxStep;
          bobbin.vx = dir * bobbinSpeed;
        }
      } else {
        bobbin.vx *= Math.pow(0.001, dt);
      }

      bobbin.x = Math.max(bobbin.minX, Math.min(bobbin.maxX, bobbin.x));

      // Aiming: if mouse pointer is provided, aim toward pointer; otherwise aim downward/toward nearest free block in corridor
      if (intent.aimWorld) {
        const dx = intent.aimWorld.x - bobbin.x;
        const dy = Math.max(40, intent.aimWorld.y - bobbin.y);
        bobbin.aimAngle = Math.atan2(dy, dx);
      } else {
        // Gentle auto-guidance toward the nearest unlocked block in the same lane within horizontal reach
        let bestBlock: PolarityBlock | null = null;
        let bestScore = Infinity;
        for (const blk of state.blocks) {
          if (blk.laneIndex !== bobbin.laneIndex || blk.lockedSlotId !== null) continue;
          const dx = Math.abs(blk.x - bobbin.x);
          if (dx < bestScore) {
            bestScore = dx;
            bestBlock = blk;
          }
        }
        if (bestBlock && bestScore < 210) {
          bobbin.aimAngle = Math.atan2(bestBlock.y - bobbin.y, bestBlock.x - bobbin.x);
        } else {
          bobbin.aimAngle = Math.PI / 2;
        }
      }

      // Release/drop hooked block if requested
      if (intent.releaseJustPressed && bobbin.hookState === 'hooked') {
        bobbin.hookState = 'retracting';
        bobbin.hookedBlockId = null;
      }

      // Cast shuttle if idle and castJustPressed or holding winding
      if (bobbin.hookState === 'idle' && (intent.castJustPressed || intent.winding)) {
        const castSpeed = 860;
        bobbin.hookState = 'casting';
        bobbin.hookPos = { x: bobbin.x, y: bobbin.y + 18 };
        bobbin.hookVel = {
          x: Math.cos(bobbin.aimAngle) * castSpeed,
          y: Math.sin(bobbin.aimAngle) * castSpeed,
        };
        bobbin.threadTension = 0.35;
        events.push({ type: 'cast', x: bobbin.x, y: bobbin.y, laneIndex: bobbin.laneIndex });
      }
    } else {
      bobbin.vx *= Math.pow(0.001, dt);
    }

    // Step hook physics for every bobbin
    const lane = state.lanes[bobbin.laneIndex];
    const maxReachY = (lane?.crevasseBottomY ?? 640) + 10;

    if (bobbin.hookState === 'idle') {
      bobbin.hookPos.x = bobbin.x;
      bobbin.hookPos.y = bobbin.y + 18;
      bobbin.threadTension = Math.max(0, bobbin.threadTension - dt * 3);
    } else if (bobbin.hookState === 'casting') {
      bobbin.hookPos.x += bobbin.hookVel.x * dt;
      bobbin.hookPos.y += bobbin.hookVel.y * dt;
      // Subtle wind deflection on cast thread
      bobbin.hookPos.x += state.wind.currentForce * 0.4 * dt;
      bobbin.wheelAngle += dt * 14;

      const hit = findHookableBlock(
        bobbin,
        state.blocks,
        bobbin.hookPos.x,
        bobbin.hookPos.y,
        14
      );
      if (hit) {
        bobbin.hookState = 'hooked';
        bobbin.hookedBlockId = hit.id;
        bobbin.threadTension = 0.75;
        hit.snapScale = 1.18;
        events.push({ type: 'hook', x: hit.x, y: hit.y, laneIndex: bobbin.laneIndex });
      } else if (
        bobbin.hookPos.y >= maxReachY ||
        bobbin.hookPos.x < 60 ||
        bobbin.hookPos.x > 1220 ||
        Math.hypot(bobbin.hookPos.x - bobbin.x, bobbin.hookPos.y - bobbin.y) > 420
      ) {
        bobbin.hookState = 'retracting';
      }
    } else if (bobbin.hookState === 'retracting') {
      const dx = bobbin.x - bobbin.hookPos.x;
      const dy = bobbin.y + 18 - bobbin.hookPos.y;
      const dist = Math.hypot(dx, dy);
      const retractSpeed = 940;
      bobbin.wheelAngle -= dt * 18;
      if (dist <= retractSpeed * dt + 8) {
        bobbin.hookState = 'idle';
        bobbin.hookPos = { x: bobbin.x, y: bobbin.y + 18 };
        bobbin.threadTension = 0;
      } else {
        bobbin.hookPos.x += (dx / dist) * retractSpeed * dt;
        bobbin.hookPos.y += (dy / dist) * retractSpeed * dt;
      }
    } else if (bobbin.hookState === 'hooked') {
      const blk = state.blocks.find((b) => b.id === bobbin.hookedBlockId);
      if (!blk || blk.lockedSlotId !== null) {
        bobbin.hookState = 'retracting';
        bobbin.hookedBlockId = null;
      } else {
        bobbin.hookPos.x = blk.x;
        bobbin.hookPos.y = blk.y;

        const activelyWinding = isActive && intent.winding;
        if (activelyWinding) {
          // Reel block toward bobbin X/Y! Pull strength is strong & crisp so wind creates a fun slight curve
          const targetY = bobbin.y + 72;
          const targetX = bobbin.x;
          const dx = targetX - blk.x;
          const dy = targetY - blk.y;
          const dist = Math.max(1, Math.hypot(dx, dy));
          const reelSpeed = 320;
          blk.vx += ((dx / dist) * reelSpeed - blk.vx) * Math.min(1, dt * 8.5);
          blk.vy += ((dy / dist) * reelSpeed - blk.vy) * Math.min(1, dt * 8.5);
          bobbin.wheelAngle -= dt * 16;
          bobbin.threadTension = Math.min(1, bobbin.threadTension + dt * 2.5);
        } else {
          // Suspended on tensioned thread: gentle tether keeps block near bobbin X while drifting in wind
          const tetherX = bobbin.x - blk.x;
          blk.vx += tetherX * 2.2 * dt;
          bobbin.threadTension = 0.45;
        }
      }
    }
  }

  // Step block physics (wind drift, home buoyancy, lane bounds, squash recovery)
  for (const blk of state.blocks) {
    if (blk.repelFlash > 0) {
      blk.repelFlash = Math.max(0, blk.repelFlash - dt);
    }
    blk.snapScale += (1 - blk.snapScale) * Math.min(1, dt * 12);

    if (blk.lockedSlotId !== null) {
      const slot = state.slots.find((s) => s.id === blk.lockedSlotId);
      if (slot) {
        blk.x += (slot.x - blk.x) * Math.min(1, dt * 18);
        blk.y += (slot.y - blk.y) * Math.min(1, dt * 18);
      }
      blk.vx = 0;
      blk.vy = 0;
      continue;
    }

    const isHooked = state.bobbins.some(
      (b) => b.hookState === 'hooked' && b.hookedBlockId === blk.id
    );

    // Alpine wind force pushes all unlocked blocks horizontally
    blk.vx += state.wind.currentForce * 1.45 * dt;

    if (!isHooked) {
      // Gentle buoyancy spring back toward floating dock anchor
      blk.vx += (blk.homeX - blk.x) * 1.5 * dt;
      blk.vy += (blk.homeY - blk.y) * 2.4 * dt;
    }

    // Damping
    const damp = Math.pow(0.18, dt);
    blk.vx *= damp;
    blk.vy *= damp;

    blk.x += blk.vx * dt;
    blk.y += blk.vy * dt;

    const lane = state.lanes[blk.laneIndex];
    const minY = (lane?.crevasseTopY ?? 200) - 8;
    const maxY = (lane?.crevasseBottomY ?? 600) + 12;
    blk.x = Math.max(100, Math.min(1180, blk.x));
    blk.y = Math.max(minY, Math.min(maxY, blk.y));
  }

  // Check Seam Slot Pairing (Opposite polarity locks, same polarity repels!)
  for (const slot of state.slots) {
    if (slot.locked) continue;

    for (const blk of state.blocks) {
      if (blk.laneIndex !== slot.laneIndex || blk.lockedSlotId !== null) continue;
      const dx = blk.x - slot.x;
      const dy = blk.y - slot.y;
      const dist = Math.hypot(dx, dy);

      // Gentle magnetic attraction when approaching opposite-polarity slot
      if (canPairPolarity(blk.polarity, slot.anchorPolarity) && dist < slot.radius + 54) {
        const pull = 280 * (1 - dist / (slot.radius + 54));
        blk.vx += (-dx / Math.max(1, dist)) * pull * dt * 6;
        blk.vy += (-dy / Math.max(1, dist)) * pull * dt * 6;
      }

      if (dist <= slot.radius) {
        if (canPairPolarity(blk.polarity, slot.anchorPolarity)) {
          // LOCK INTO STABLE BRIDGE!
          slot.locked = true;
          slot.lockAnim = 0.05;
          slot.pairedBlockId = blk.id;
          blk.lockedSlotId = slot.id;
          blk.x = slot.x;
          blk.y = slot.y;
          blk.vx = 0;
          blk.vy = 0;
          blk.snapScale = 1.32;

          // Detach bobbin cleanly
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
          addCue(state, slot.x, slot.y - 36, `BRIDGE LOCKED +${state.lockBonus}m`, '#34D399');
          events.push({ type: 'lock', x: slot.x, y: slot.y, laneIndex: slot.laneIndex });
          break;
        } else if (blk.repelFlash <= 0) {
          // SAME POLARITY REPULSION!
          const nx = dx / Math.max(1, dist);
          const ny = Math.max(0.5, dy / Math.max(1, dist));
          blk.vx = nx * 240;
          blk.vy = ny * 310;
          blk.repelFlash = 0.55;
          blk.snapScale = 0.8;
          state.repelCount += 1;
          state.shakeTrauma = Math.min(1, state.shakeTrauma + 0.25);

          // Release bobbin hook so player can grab the opposite block
          for (const b of state.bobbins) {
            if (b.hookedBlockId === blk.id) {
              b.hookState = 'retracting';
              b.hookedBlockId = null;
            }
          }
          addCue(state, slot.x, slot.y - 34, 'SAME POLARITY REPELS! PAIR + WITH -', '#F87171');
          events.push({ type: 'repel', x: slot.x, y: slot.y, laneIndex: slot.laneIndex });
        }
      }
    }
  }

  // Step Shearing Snow Cornices & Check Thread Shear Collisions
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
      const shearY = cornice.yStart + (cornice.yEnd - cornice.yStart) * cornice.shearProgress;
      const slabHeight = 36;

      for (const bobbin of state.bobbins) {
        if (bobbin.laneIndex !== cornice.laneIndex) continue;
        if (bobbin.hookState !== 'casting' && bobbin.hookState !== 'hooked') continue;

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
          // Shear snaps the un-locked thread!
          const midX = (bobbin.x + bobbin.hookPos.x) * 0.5;
          const midY = (bobbin.y + bobbin.hookPos.y) * 0.5;
          if (bobbin.hookedBlockId) {
            const hookedBlk = state.blocks.find((b) => b.id === bobbin.hookedBlockId);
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
          addCue(state, midX, midY, `SHEARED! -${state.shearPenalty}m`, '#FBBF24');
          events.push({ type: 'shear', x: midX, y: midY, laneIndex: cornice.laneIndex });
        }
      }
    }
  }

  // Spool consumption (passive + active winding)
  const isActivelyWinding =
    intent.winding &&
    (activeBobbin.hookState === 'hooked' || activeBobbin.hookState === 'casting');
  const drainRate =
    state.passiveSpoolDrain + (isActivelyWinding ? state.windSpoolDrain : 0);
  state.spool = Math.max(0, state.spool - drainRate * dt);

  // Check Victory / Defeat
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

export function computeNextShearCountdown(cornices: SnowCornice[]): number | null {
  if (cornices.length === 0) return null;
  let soonest = Infinity;
  for (const c of cornices) {
    if (c.phase === 'shearing') {
      return 0;
    }
    if (c.phase === 'telegraph') {
      soonest = Math.min(soonest, Math.max(0, c.timer));
    } else {
      soonest = Math.min(soonest, Math.max(0, c.timer) + c.telegraphDuration);
    }
  }
  return Number.isFinite(soonest) ? soonest : null;
}

export function buildHudSnapshot(state: SimulationState): HudSnapshot {
  const lockedCount = state.slots.filter((s) => s.locked).length;
  const corniceWarning = state.cornices.some((c) => c.phase === 'telegraph' || c.phase === 'shearing');
  const dormantTimers = state.cornices
    .filter((c) => c.phase === 'dormant')
    .map((c) => c.timer);
  const corniceGraceRemaining =
    dormantTimers.length > 0 ? Math.max(0, Math.min(...dormantTimers)) : 0;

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
    corniceWarning,
    corniceGraceRemaining,
    outcome: state.outcome,
    outcomeReason: state.outcomeReason,
    shearCount: state.shearCount,
    repelCount: state.repelCount,
    score: computeChallengeScore(state),
  };
}

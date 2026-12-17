(() => {
  const CS = (window.CrevasseSeam = window.CrevasseSeam || {});

  const POOL_SIZE = 420;
  const SNOW_COLOR = 'rgba(226, 242, 254, 0.85)';
  const CRYSTAL_COLORS = ['#7DD3FC', '#BAE6FD', '#E0F2FE', '#FDE68A'];

  function computeSnowFlurryParams(windForce) {
    const absWind = Math.abs(windForce);
    const gustIntensity = Math.min(1.5, absWind / 45);
    const spawnInterval = 0.092 / (1 + gustIntensity * 3.0);
    const sideSpawnChance = Math.min(0.55, absWind / 90);
    const horizontalSpeedScale = 4.8 + gustIntensity * 1.4;
    return {
      gustIntensity,
      spawnInterval,
      sideSpawnChance,
      horizontalSpeedScale,
    };
  }

  class ParticlePool {
    constructor() {
      this.cursor = 0;
      this.snowAccum = 0;
      this.castTrailAccum = 0;
      this.items = Array.from({ length: POOL_SIZE }, () => ({
        active: false,
        x: 0,
        y: 0,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 1,
        size: 2,
        color: '#ffffff',
        kind: 'snow',
        depth: 1,
        phase: 0,
      }));
    }

    acquireSlot(allowOverwriteNonSnow) {
      for (let i = 0; i < POOL_SIZE; i++) {
        const idx = (this.cursor + i) % POOL_SIZE;
        if (!this.items[idx].active) {
          this.cursor = (idx + 1) % POOL_SIZE;
          return this.items[idx];
        }
      }
      if (!allowOverwriteNonSnow) {
        for (let i = 0; i < POOL_SIZE; i++) {
          const idx = (this.cursor + i) % POOL_SIZE;
          if (this.items[idx].kind === 'snow') {
            this.cursor = (idx + 1) % POOL_SIZE;
            return this.items[idx];
          }
        }
        return null;
      }
      const fallback = this.items[this.cursor];
      this.cursor = (this.cursor + 1) % POOL_SIZE;
      return fallback;
    }

    spawn(x, y, vx, vy, life, size, color, kind, depth = 1, phase = 0) {
      const p = this.acquireSlot(kind !== 'snow');
      if (!p) return;
      p.active = true;
      p.x = x;
      p.y = y;
      p.vx = vx;
      p.vy = vy;
      p.life = life;
      p.maxLife = life;
      p.size = size;
      p.color = color;
      p.kind = kind;
      p.depth = depth;
      p.phase = phase;
    }

    emitSnowFlurries(dt, windForce) {
      const params = computeSnowFlurryParams(windForce);
      this.snowAccum = Math.min(this.snowAccum + Math.max(0, dt), 0.25);

      let spawned = 0;
      while (this.snowAccum >= params.spawnInterval) {
        this.snowAccum -= params.spawnInterval;
        const depth = 0.45 + Math.random() * 0.8;
        const phase = Math.random() * Math.PI * 2;
        const fromUpwindEdge = Math.random() < params.sideSpawnChance;
        const x = fromUpwindEdge
          ? windForce >= 0
            ? -12
            : CS.WORLD_W + 12
          : Math.random() * CS.WORLD_W;
        const y = fromUpwindEdge ? Math.random() * (CS.WORLD_H * 0.85) : -10;
        const vx =
          windForce * params.horizontalSpeedScale * depth +
          (Math.random() - 0.5) * 22;
        const vy =
          (32 + depth * 30) * (1 + params.gustIntensity * 0.35) +
          (Math.random() - 0.5) * 12;
        const life = 3.8 + (1.25 - depth) * 1.1;
        const size = 1.1 + depth * 1.4;

        this.spawn(x, y, vx, vy, life, size, SNOW_COLOR, 'snow', depth, phase);
        spawned++;
      }
      return spawned;
    }

    /**
     * Emits glowing crystalline shard particles along a casting bobbin's
     * shuttle tip and taut thread path.
     */
    emitCastingTrail(dt, bobbin) {
      if (!bobbin || bobbin.hookState !== 'casting' || dt <= 0) return 0;
      this.castTrailAccum = Math.min(this.castTrailAccum + dt, 0.08);

      let spawned = 0;
      const interval = 0.014;
      while (this.castTrailAccum >= interval) {
        this.castTrailAccum -= interval;
        const hx = bobbin.hookPos.x;
        const hy = bobbin.hookPos.y;
        const vx = (bobbin.hookVel && bobbin.hookVel.x) || 0;
        const vy = (bobbin.hookVel && bobbin.hookVel.y) || 0;

        // Primary crystalline shard behind shuttle hook tip
        const color =
          CRYSTAL_COLORS[Math.floor(Math.random() * CRYSTAL_COLORS.length)];
        const angle = Math.random() * Math.PI * 2;
        const spin = (Math.random() - 0.5) * 9;
        this.spawn(
          hx + (Math.random() - 0.5) * 6,
          hy + (Math.random() - 0.5) * 6,
          -vx * 0.14 + (Math.random() - 0.5) * 38,
          -vy * 0.14 + (Math.random() - 0.5) * 38,
          0.38 + Math.random() * 0.26,
          2.8 + Math.random() * 2.2,
          color,
          'crystal',
          angle,
          spin
        );
        spawned++;

        // Secondary shimmer along the trailing thread span
        if (Math.random() < 0.65) {
          const t = 0.25 + Math.random() * 0.65;
          const sx = bobbin.x + (hx - bobbin.x) * t;
          const sy = bobbin.y + 16 + (hy - (bobbin.y + 16)) * t;
          this.spawn(
            sx + (Math.random() - 0.5) * 5,
            sy + (Math.random() - 0.5) * 5,
            (Math.random() - 0.5) * 24,
            -12 + (Math.random() - 0.5) * 24,
            0.28 + Math.random() * 0.2,
            2.1 + Math.random() * 1.5,
            '#BAE6FD',
            'crystal',
            Math.random() * Math.PI * 2,
            (Math.random() - 0.5) * 8
          );
          spawned++;
        }
      }
      return spawned;
    }

    burst(x, y, count, speed, color, kind) {
      for (let i = 0; i < count; i++) {
        const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const sp = speed * (0.45 + Math.random() * 0.75);
        this.spawn(
          x,
          y,
          Math.cos(a) * sp,
          Math.sin(a) * sp,
          0.35 + Math.random() * 0.4,
          2.5 + Math.random() * 3.5,
          color,
          kind,
          Math.random() * Math.PI * 2,
          (Math.random() - 0.5) * 8
        );
      }
    }

    update(dt, windForce) {
      if (dt <= 0) return;
      const params = computeSnowFlurryParams(windForce);
      const absWind = Math.abs(windForce);
      const snowXResponse = 1 - Math.exp(-3.4 * dt);
      const snowYResponse = 1 - Math.exp(-2.8 * dt);

      for (let i = 0; i < POOL_SIZE; i++) {
        const p = this.items[i];
        if (!p.active) continue;
        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          continue;
        }

        if (p.kind === 'snow') {
          const flutterX =
            Math.sin(p.phase + p.life * 3.2) * (10 + absWind * 0.45);
          const targetVx =
            windForce * params.horizontalSpeedScale * p.depth + flutterX;
          p.vx += (targetVx - p.vx) * snowXResponse;

          const flutterY =
            Math.cos(p.phase + p.life * 2.6) * (6 + absWind * 0.25);
          const targetVy =
            (34 + p.depth * 32) * (1 + params.gustIntensity * 0.4) + flutterY;
          p.vy += (targetVy - p.vy) * snowYResponse;

          p.x += p.vx * dt;
          p.y += p.vy * dt;

          if (p.y > CS.WORLD_H + 30 || p.x < -80 || p.x > CS.WORLD_W + 80) {
            p.active = false;
          }
          continue;
        }

        if (p.kind === 'crystal') {
          p.vx += windForce * 0.25 * dt;
          p.vx *= Math.pow(0.15, dt);
          p.vy *= Math.pow(0.15, dt);
          p.depth += p.phase * dt;
          p.x += p.vx * dt;
          p.y += p.vy * dt;
          continue;
        }

        p.vx += windForce * 0.5 * dt;
        if (p.kind === 'thread') {
          p.vy += 120 * dt;
        } else {
          p.vx *= Math.pow(0.2, dt);
          p.vy *= Math.pow(0.2, dt);
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
      }
    }
  }

  function computeViewportTransform(canvasWidth, canvasHeight) {
    const scale = Math.min(canvasWidth / CS.WORLD_W, canvasHeight / CS.WORLD_H);
    const offsetX = (canvasWidth - CS.WORLD_W * scale) * 0.5;
    const offsetY = (canvasHeight - CS.WORLD_H * scale) * 0.5;
    return { scale, offsetX, offsetY };
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function polarityColors(polarity) {
    if (polarity === 'north') {
      return {
        fill: '#EA6A3B',
        dark: '#9A3412',
        rim: '#FDBA74',
        glow: 'rgba(234, 106, 59, 0.35)',
        symbol: '+',
      };
    }
    return {
      fill: '#22A7E8',
      dark: '#075985',
      rim: '#BAE6FD',
      glow: 'rgba(34, 167, 232, 0.35)',
      symbol: '−',
    };
  }

  let cachedBgCanvas = null;
  let cachedBgW = 0;
  let cachedBgH = 0;

  function drawBackground(ctx, canvasW, canvasH, elapsed, windForce, isTitle) {
    if (!cachedBgCanvas || cachedBgW !== canvasW || cachedBgH !== canvasH) {
      cachedBgCanvas = document.createElement('canvas');
      cachedBgCanvas.width = Math.max(1, Math.round(canvasW));
      cachedBgCanvas.height = Math.max(1, Math.round(canvasH));
      cachedBgW = canvasW;
      cachedBgH = canvasH;
      const bctx = cachedBgCanvas.getContext('2d');
      if (bctx) {
        const grad = bctx.createLinearGradient(0, 0, 0, canvasH);
        grad.addColorStop(0, '#0B1722');
        grad.addColorStop(0.55, '#102436');
        grad.addColorStop(1, '#08121C');
        bctx.fillStyle = grad;
        bctx.fillRect(0, 0, canvasW, canvasH);

        bctx.fillStyle = '#132B40';
        bctx.beginPath();
        bctx.moveTo(0, canvasH * 0.48);
        bctx.lineTo(canvasW * 0.14, canvasH * 0.28);
        bctx.lineTo(canvasW * 0.29, canvasH * 0.42);
        bctx.lineTo(canvasW * 0.48, canvasH * 0.21);
        bctx.lineTo(canvasW * 0.66, canvasH * 0.39);
        bctx.lineTo(canvasW * 0.84, canvasH * 0.24);
        bctx.lineTo(canvasW, canvasH * 0.44);
        bctx.lineTo(canvasW, canvasH);
        bctx.lineTo(0, canvasH);
        bctx.closePath();
        bctx.fill();
      }
    }

    ctx.drawImage(cachedBgCanvas, 0, 0, canvasW, canvasH);

    const windDir = windForce >= 0 ? 1 : -1;
    const windSpeed = 40 + Math.abs(windForce) * 3.8;
    ctx.save();
    ctx.strokeStyle = isTitle
      ? 'rgba(186, 230, 253, 0.08)'
      : 'rgba(186, 230, 253, 0.12)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 12; i++) {
      const baseY = ((i * 73 + 45) % Math.max(80, canvasH - 60)) + 30;
      const rawX =
        (((i * 211 + elapsed * windSpeed * windDir) % (canvasW + 300)) +
          (canvasW + 300)) %
        (canvasW + 300);
      const x = rawX - 150;
      const len = 70 + (i % 4) * 35;
      ctx.beginPath();
      ctx.moveTo(x, baseY);
      ctx.quadraticCurveTo(
        x + len * 0.5,
        baseY + Math.sin(elapsed * 2 + i) * 6,
        x + len,
        baseY
      );
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawLaneChasm(ctx, state, laneIndex) {
    const lane = state.lanes[laneIndex];
    const isActive = laneIndex === state.activeLane;
    const topY = lane.crevasseTopY;
    const botY = lane.crevasseBottomY;
    const x0 = 90;
    const w = CS.WORLD_W - 180;

    const chasmGrad = ctx.createLinearGradient(0, topY, 0, botY);
    chasmGrad.addColorStop(0, '#07131E');
    chasmGrad.addColorStop(0.5, '#0D2134');
    chasmGrad.addColorStop(1, '#091622');
    ctx.fillStyle = chasmGrad;
    drawRoundedRect(ctx, x0, topY, w, botY - topY, 16);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x0, topY, w, botY - topY, 16);
    ctx.clip();
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.06)';
    ctx.lineWidth = 2;
    for (let gx = x0 + 30; gx < x0 + w; gx += 46) {
      ctx.beginPath();
      ctx.moveTo(gx, topY);
      ctx.lineTo(gx - 12, botY);
      ctx.stroke();
    }

    const wf = state.wind.currentForce;
    const dir = wf >= 0 ? 1 : -1;
    const flowSpeed = 32 + Math.abs(wf) * 3.1;
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.16)';
    ctx.lineWidth = 1.5;
    for (let row = 0; row < 3; row++) {
      const sy = topY + ((botY - topY) * (row + 1)) / 4;
      for (let k = 0; k < 5; k++) {
        const rx =
          (((k * 230 + state.elapsed * flowSpeed * dir) % w) + w) % w + x0;
        ctx.beginPath();
        ctx.moveTo(rx - 22 * dir, sy);
        ctx.lineTo(rx + 22 * dir, sy);
        ctx.lineTo(rx + 14 * dir, sy - 4);
        ctx.stroke();
      }
    }
    ctx.restore();

    const shelfY = lane.railY - 14;
    const shelfH = topY - shelfY + 6;
    ctx.fillStyle = isActive ? '#D9EFFB' : '#9EC7E0';
    drawRoundedRect(ctx, x0 - 12, shelfY, w + 24, shelfH, 12);
    ctx.fill();

    ctx.fillStyle = isActive ? '#6FAAD0' : '#4C7C9D';
    drawRoundedRect(ctx, x0 - 12, topY - 14, w + 24, 18, 6);
    ctx.fill();

    ctx.fillStyle = '#B8DFF3';
    drawRoundedRect(ctx, x0 - 12, botY - 8, w + 24, 24, 10);
    ctx.fill();
    ctx.fillStyle = '#538CB3';
    drawRoundedRect(ctx, x0 - 12, botY + 6, w + 24, 10, 4);
    ctx.fill();

    ctx.fillStyle = '#1E293B';
    ctx.fillRect(140, lane.railY - 4, CS.WORLD_W - 280, 8);
    ctx.fillStyle = isActive ? '#F59E0B' : '#64748B';
    ctx.fillRect(140, lane.railY - 1, CS.WORLD_W - 280, 2);

    if (state.lanes.length > 1) {
      ctx.save();
      ctx.font = '600 12px "DM Sans", sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = isActive ? '#FBBF24' : '#94A3B8';
      ctx.fillText(
        isActive ? `ACTIVE · ${lane.label.toUpperCase()}` : lane.label.toUpperCase(),
        x0 + 6,
        lane.railY - 26
      );
      ctx.restore();
    }
  }

  function drawSeamSlot(ctx, slot, elapsed, bobbinX) {
    const anchorStyle = polarityColors(slot.anchorPolarity);
    const reqStyle = polarityColors(slot.requiredPolarity);

    ctx.save();

    if (slot.locked) {
      const anim = Math.min(1, slot.lockAnim);
      ctx.strokeStyle = '#FCD34D';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      const zigCount = 6;
      const span = 52;
      for (let i = 0; i <= zigCount; i++) {
        const t = i / zigCount;
        const y = slot.anchorY - 10 + t * (span + 45) * anim;
        const x = slot.x + (i % 2 === 0 ? -18 : 18);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(slot.x - 22, slot.anchorY - 10);
      ctx.lineTo(slot.x - 22, slot.y + 24);
      ctx.moveTo(slot.x + 22, slot.anchorY - 10);
      ctx.lineTo(slot.x + 22, slot.y + 24);
      ctx.stroke();

      ctx.fillStyle = anchorStyle.fill;
      drawRoundedRect(ctx, slot.x - 20, slot.anchorY - 16, 40, 26, 7);
      ctx.fill();
      ctx.strokeStyle = '#34D399';
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 18px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(anchorStyle.symbol, slot.x, slot.anchorY - 3);
    } else {
      const aligned = Math.abs(bobbinX - slot.x) < 42;
      const pulse = 0.65 + 0.35 * Math.sin(elapsed * 4.2);

      ctx.setLineDash([6, 6]);
      ctx.strokeStyle = aligned
        ? `rgba(252, 211, 77, ${0.5 + 0.35 * pulse})`
        : 'rgba(148, 163, 184, 0.38)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(slot.x - 18, slot.anchorY);
      ctx.lineTo(slot.x + 18, slot.y);
      ctx.moveTo(slot.x + 18, slot.anchorY);
      ctx.lineTo(slot.x - 18, slot.y);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = anchorStyle.fill;
      drawRoundedRect(ctx, slot.x - 20, slot.anchorY - 16, 40, 26, 7);
      ctx.fill();
      ctx.strokeStyle = anchorStyle.rim;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 18px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(anchorStyle.symbol, slot.x, slot.anchorY - 3);

      ctx.beginPath();
      ctx.arc(slot.x, slot.y, slot.radius * 0.72, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(11, 23, 34, 0.75)';
      ctx.fill();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = reqStyle.rim;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = reqStyle.rim;
      ctx.font = '700 13px "DM Sans", sans-serif';
      ctx.fillText(`PAIR ${reqStyle.symbol}`, slot.x, slot.y);
    }

    ctx.restore();
  }

  function drawPolarityBlock(ctx, blk, isHooked) {
    const style = polarityColors(blk.polarity);
    ctx.save();
    ctx.translate(blk.x, blk.y);
    ctx.scale(blk.snapScale, blk.snapScale);

    if (blk.repelFlash > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, blk.radius + 11, 0, Math.PI * 2);
      ctx.strokeStyle = '#F87171';
      ctx.lineWidth = 3;
      ctx.stroke();
    } else if (isHooked) {
      ctx.beginPath();
      ctx.arc(0, 0, blk.radius + 8, 0, Math.PI * 2);
      ctx.strokeStyle = '#FCD34D';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }

    const r = blk.radius;
    ctx.fillStyle = blk.repelFlash > 0 ? '#EF4444' : style.fill;
    drawRoundedRect(ctx, -r, -r, r * 2, r * 2, 10);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    drawRoundedRect(ctx, -r + 4, -r + 4, r * 2 - 8, r - 4, 6);
    ctx.fill();

    ctx.strokeStyle = blk.lockedSlotId ? '#34D399' : style.rim;
    ctx.lineWidth = blk.lockedSlotId ? 3 : 2.2;
    drawRoundedRect(ctx, -r, -r, r * 2, r * 2, 10);
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 24px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(style.symbol, 0, 1);

    ctx.restore();
  }

  function drawBobbin(
    ctx,
    bobbin,
    isActive,
    laneBottomY,
    aimPoint,
    spoolRatio = 1,
    elapsed = 0
  ) {
    ctx.save();
    const isCritical = spoolRatio < 0.2;
    const isOverTension = bobbin.threadTension > (CS.SAFE_TENSION_LIMIT || 0.85);
    const pulse =
      isCritical || isOverTension ? 0.5 + 0.5 * Math.sin(elapsed * 8.5) : 0;

    if (isActive && bobbin.hookState === 'idle') {
      const dirX = Math.cos(bobbin.aimAngle);
      const dirY = Math.sin(bobbin.aimAngle);
      const rayLen = Math.min(240, laneBottomY - bobbin.y);
      ctx.save();
      ctx.setLineDash([5, 6]);
      ctx.strokeStyle = 'rgba(252, 211, 77, 0.45)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(bobbin.x, bobbin.y + 18);
      ctx.lineTo(bobbin.x + dirX * rayLen, bobbin.y + 18 + dirY * rayLen);
      ctx.stroke();
      ctx.restore();

      if (aimPoint) {
        ctx.beginPath();
        ctx.arc(aimPoint.x, aimPoint.y, 7, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(252, 211, 77, 0.7)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }

    if (bobbin.hookState !== 'idle') {
      const startX = bobbin.x;
      const startY = bobbin.y + 16;
      const endX = bobbin.hookPos.x;
      const endY = bobbin.hookPos.y;
      const midX = (startX + endX) * 0.5;
      const midY = (startY + endY) * 0.5;
      const sag = (1 - bobbin.threadTension) * 18;

      ctx.save();
      if (isCritical || isOverTension) {
        ctx.shadowColor = `rgba(244, 63, 94, ${0.65 + pulse * 0.35})`;
        ctx.shadowBlur = 8 + pulse * 10;
      } else if (bobbin.hookState === 'casting') {
        ctx.shadowColor = 'rgba(125, 211, 252, 0.85)';
        ctx.shadowBlur = 10;
      }
      ctx.strokeStyle =
        isCritical || isOverTension
          ? pulse > 0.5
            ? '#FB7185'
            : '#FCD34D'
          : bobbin.hookState === 'casting'
          ? '#BAE6FD'
          : bobbin.threadTension > 0.7
          ? '#FCD34D'
          : '#F8FAFC';
      ctx.lineWidth =
        2.6 +
        bobbin.threadTension * 1.2 +
        (isCritical || isOverTension ? pulse * 0.9 : 0);
      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.quadraticCurveTo(midX, midY + sag, endX, endY);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle =
        (isCritical || isOverTension) && pulse > 0.5 ? '#FB7185' : '#F59E0B';
      ctx.beginPath();
      ctx.arc(endX, endY, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFBEB';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.translate(bobbin.x, bobbin.y);
    const tilt = Math.max(-0.14, Math.min(0.14, (bobbin.vx || 0) * 0.00028));
    ctx.rotate(tilt);

    if (isActive) {
      ctx.save();
      if (isCritical) {
        ctx.shadowColor = `rgba(244, 63, 94, ${0.6 + pulse * 0.4})`;
        ctx.shadowBlur = 10 + pulse * 14;
        ctx.beginPath();
        ctx.arc(0, 0, 27 + pulse * 5, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(251, 113, 133, ${0.55 + pulse * 0.45})`;
        ctx.lineWidth = 2.5 + pulse * 1.8;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, 27, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(245, 158, 11, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.fillStyle = isActive ? '#334155' : '#1E293B';
    drawRoundedRect(ctx, -22, -16, 44, 30, 8);
    ctx.fill();
    ctx.strokeStyle = isActive
      ? isCritical
        ? '#FB7185'
        : '#FBBF24'
      : '#64748B';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.save();
    ctx.rotate(bobbin.wheelAngle);
    ctx.fillStyle = isActive
      ? isCritical && pulse > 0.5
        ? '#E11D48'
        : '#D99B38'
      : '#78623B';
    ctx.beginPath();
    ctx.arc(0, -1, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = isCritical && isActive ? '#FECDD3' : '#FEF3C7';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.beginPath();
      ctx.moveTo(0, -1);
      ctx.lineTo(Math.cos(a) * 11, -1 + Math.sin(a) * 11);
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.translate(0, 14);
    ctx.rotate(bobbin.aimAngle - tilt - Math.PI / 2);
    ctx.fillStyle = '#E2E8F0';
    ctx.beginPath();
    ctx.moveTo(-6, 0);
    ctx.lineTo(6, 0);
    ctx.lineTo(0, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  function drawCornice(ctx, cornice, elapsed) {
    ctx.save();
    const cx = cornice.x;
    const cw = cornice.width;

    if (cornice.phase === 'telegraph') {
      const pulse = 0.5 + 0.5 * Math.sin(elapsed * 18);
      ctx.fillStyle = `rgba(245, 158, 11, ${0.09 + pulse * 0.1})`;
      ctx.fillRect(cx, cornice.yStart, cw, cornice.yEnd - cornice.yStart);

      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = `rgba(251, 191, 36, ${0.55 + pulse * 0.4})`;
      ctx.lineWidth = 2.2;
      ctx.strokeRect(cx, cornice.yStart, cw, cornice.yEnd - cornice.yStart);
      ctx.setLineDash([]);

      ctx.font = '700 12px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(8, 18, 28, 0.92)';
      ctx.strokeText(
        `CORNICE SHEAR IN ${cornice.timer.toFixed(1)}s`,
        cx + cw * 0.5,
        cornice.yStart + 24
      );
      ctx.fillStyle = '#FCD34D';
      ctx.fillText(
        `CORNICE SHEAR IN ${cornice.timer.toFixed(1)}s`,
        cx + cw * 0.5,
        cornice.yStart + 24
      );
    }

    const jitterX = cornice.phase === 'telegraph' ? Math.sin(elapsed * 45) * 3 : 0;
    ctx.fillStyle = cornice.phase === 'telegraph' ? '#FEF3C7' : '#E2F1FA';
    ctx.beginPath();
    ctx.moveTo(cx + jitterX, cornice.yStart - 10);
    ctx.lineTo(cx + cw + jitterX, cornice.yStart - 10);
    ctx.lineTo(cx + cw - 12 + jitterX, cornice.yStart + 14);
    ctx.lineTo(cx + cw * 0.65 + jitterX, cornice.yStart + 8);
    ctx.lineTo(cx + cw * 0.35 + jitterX, cornice.yStart + 16);
    ctx.lineTo(cx + 12 + jitterX, cornice.yStart + 9);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = cornice.phase === 'telegraph' ? '#F59E0B' : '#4B89B0';
    ctx.lineWidth = 2;
    ctx.stroke();

    if (cornice.phase === 'dormant' && cornice.timer > 0) {
      ctx.font = '700 11px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = 'rgba(8, 18, 28, 0.92)';
      ctx.strokeText(
        `SHEAR CYCLE IN ${Math.ceil(cornice.timer)}s`,
        cx + cw * 0.5,
        cornice.yStart + 30
      );
      ctx.fillStyle = '#BAE6FD';
      ctx.fillText(
        `SHEAR CYCLE IN ${Math.ceil(cornice.timer)}s`,
        cx + cw * 0.5,
        cornice.yStart + 30
      );
    }

    if (cornice.phase === 'shearing') {
      const shearY =
        cornice.yStart + (cornice.yEnd - cornice.yStart) * cornice.shearProgress;
      const slabH = 34;

      ctx.fillStyle = 'rgba(248, 250, 252, 0.92)';
      drawRoundedRect(ctx, cx, shearY - slabH * 0.5, cw, slabH, 8);
      ctx.fill();
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2.5;
      ctx.stroke();

      const trailGrad = ctx.createLinearGradient(0, shearY - 65, 0, shearY);
      trailGrad.addColorStop(0, 'rgba(224, 242, 254, 0)');
      trailGrad.addColorStop(1, 'rgba(224, 242, 254, 0.42)');
      ctx.fillStyle = trailGrad;
      ctx.fillRect(cx + 6, shearY - 65, cw - 12, 65);
    }

    ctx.restore();
  }

  function drawParticles(ctx, particles) {
    ctx.save();
    ctx.lineCap = 'round';

    for (let i = 0; i < particles.items.length; i++) {
      const p = particles.items[i];
      if (!p.active) continue;

      const lifeRatio = Math.max(0, Math.min(1, p.life / p.maxLife));

      if (p.kind === 'snow') {
        const ageRatio = 1 - lifeRatio;
        const fadeIn = Math.min(1, ageRatio / 0.1);
        const fadeOut = Math.min(1, lifeRatio / 0.28);
        const depthAlpha = 0.45 + Math.min(1, p.depth) * 0.5;
        ctx.globalAlpha = fadeIn * fadeOut * depthAlpha;

        const speed = Math.hypot(p.vx, p.vy);
        const streak = Math.min(
          16,
          Math.max(0, (Math.abs(p.vx) - 45) * 0.065 * p.depth)
        );

        if (streak > 0.8 && speed > 1) {
          const nx = p.vx / speed;
          const ny = p.vy / speed;
          const half = streak * 0.5;
          ctx.strokeStyle = p.color;
          ctx.lineWidth = p.size * 1.35;
          ctx.beginPath();
          ctx.moveTo(p.x - nx * half, p.y - ny * half);
          ctx.lineTo(p.x + nx * half, p.y + ny * half);
          ctx.stroke();
        } else {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
          ctx.fill();
        }
        continue;
      }

      if (p.kind === 'crystal') {
        const twinkle = 0.75 + 0.25 * Math.sin(p.life * 28 + p.phase);
        const r = p.size * (0.55 + 0.55 * lifeRatio);
        ctx.save();
        ctx.globalAlpha = lifeRatio * twinkle;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10 * lifeRatio;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.depth);

        // Diamond ice-crystal facet
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.35);
        ctx.lineTo(r * 0.85, 0);
        ctx.lineTo(0, r * 1.35);
        ctx.lineTo(-r * 0.85, 0);
        ctx.closePath();
        ctx.fill();

        // Crisp specular glint core
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(0.8, r * 0.32), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        continue;
      }

      ctx.globalAlpha = lifeRatio;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function renderSimulation(
    ctx,
    canvasWidth,
    canvasHeight,
    state,
    particles,
    aimWorld,
    isTitleMode
  ) {
    const vp = computeViewportTransform(canvasWidth, canvasHeight);

    drawBackground(
      ctx,
      canvasWidth,
      canvasHeight,
      state.elapsed,
      state.wind.currentForce,
      isTitleMode
    );

    ctx.save();
    if (isTitleMode) {
      const titleScale = 0.86;
      const titleOffsetX =
        (canvasWidth - CS.WORLD_W * vp.scale * titleScale) * 0.5;
      const titleOffsetY = vp.offsetY + 155 * vp.scale;
      ctx.translate(titleOffsetX, titleOffsetY);
      ctx.scale(vp.scale * titleScale, vp.scale * titleScale);
    } else {
      ctx.translate(vp.offsetX, vp.offsetY);
      ctx.scale(vp.scale, vp.scale);

      const cam = state.camera;
      if (cam) {
        const cx = CS.WORLD_W * 0.5;
        const cy = CS.WORLD_H * 0.5;
        const z = cam.zoom || 1;
        ctx.translate(cx + (cam.x || 0), cy + (cam.y || 0));
        ctx.scale(z, z);
        ctx.translate(-cx, -cy);
      }
    }

    if (state.shakeTrauma > 0) {
      const mag = state.shakeTrauma * state.shakeTrauma * 12;
      const ox = (Math.random() - 0.5) * 2 * mag;
      const oy = (Math.random() - 0.5) * 2 * mag;
      ctx.translate(ox, oy);
    }

    for (let i = 0; i < state.lanes.length; i++) {
      drawLaneChasm(ctx, state, i);
    }

    for (const slot of state.slots) {
      const bobbin = state.bobbins[slot.laneIndex] || state.bobbins[0];
      drawSeamSlot(ctx, slot, state.elapsed, bobbin.x);
    }

    for (const blk of state.blocks) {
      const isHooked = state.bobbins.some(
        (b) => b.hookState === 'hooked' && b.hookedBlockId === blk.id
      );
      drawPolarityBlock(ctx, blk, isHooked);
    }

    const spoolRatio = state.spool / Math.max(1, state.maxSpool);
    for (let i = 0; i < state.bobbins.length; i++) {
      const b = state.bobbins[i];
      const lane = state.lanes[b.laneIndex];
      const isActive = !isTitleMode && b.laneIndex === state.activeLane;
      drawBobbin(
        ctx,
        b,
        isActive,
        lane ? lane.crevasseBottomY : 600,
        isActive ? aimWorld : null,
        isTitleMode ? 1 : spoolRatio,
        state.elapsed
      );
    }

    if (!isTitleMode) {
      for (const cornice of state.cornices) {
        drawCornice(ctx, cornice, state.elapsed);
      }
    }

    drawParticles(ctx, particles);

    for (const cue of state.cues) {
      const alpha = Math.min(1, (cue.life / cue.maxLife) * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '700 14px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(8, 18, 28, 0.9)';
      ctx.strokeText(cue.text, cue.x, cue.y);
      ctx.fillStyle = cue.color;
      ctx.fillText(cue.text, cue.x, cue.y);
      ctx.restore();
    }

    ctx.restore();
  }

  CS.computeSnowFlurryParams = computeSnowFlurryParams;
  CS.ParticlePool = ParticlePool;
  CS.computeViewportTransform = computeViewportTransform;
  CS.renderSimulation = renderSimulation;
})();

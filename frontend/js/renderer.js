(() => {
  const CS = (window.CrevasseSeam = window.CrevasseSeam || {});

  const POOL_SIZE = 420;
  const SNOW_COLOR = 'rgba(226, 242, 254, 0.85)';
  const CRYSTAL_COLORS = ['#7DD3FC', '#BAE6FD', '#E0F2FE', '#FDE68A'];
  const FROST_COLORS = ['#F0F9FF', '#E0F2FE', '#BAE6FD', '#7DD3FC', '#A5F3FC'];
  const FROST_WARN_COLORS = ['#F0F9FF', '#BAE6FD', '#FDE68A', '#FDA4AF'];

  function computeFrostSparkleParams(bobbin, state) {
    const absVx = Math.abs((bobbin && bobbin.vx) || 0);
    if (!bobbin || absVx < 18) {
      return {
        active: false,
        intensity: 0,
        interval: 1,
        overLimit: false,
        nearOpenSeam: false,
      };
    }

    const threadTension = bobbin.threadTension || 0;
    const windForce = (state && state.wind && state.wind.currentForce) || 0;
    const absWind = Math.abs(windForce);
    const laneIndex = bobbin.laneIndex;

    let nearOpenSeam = false;
    if (state && Array.isArray(state.slots)) {
      for (let i = 0; i < state.slots.length; i++) {
        const slot = state.slots[i];
        if (
          !slot.locked &&
          slot.laneIndex === laneIndex &&
          Math.abs(bobbin.x - slot.x) <= 110
        ) {
          nearOpenSeam = true;
          break;
        }
      }
    }

    let laneShearActive = false;
    if (state && Array.isArray(state.cornices)) {
      for (let i = 0; i < state.cornices.length; i++) {
        const c = state.cornices[i];
        if (
          c.laneIndex === laneIndex &&
          (c.phase === 'telegraph' || c.phase === 'shearing')
        ) {
          laneShearActive = true;
          break;
        }
      }
    }

    const highTensionThread = threadTension >= 0.52;
    const highTensionSeam =
      nearOpenSeam &&
      (threadTension >= 0.35 || absWind >= 22 || laneShearActive);

    if (!highTensionThread && !highTensionSeam) {
      return {
        active: false,
        intensity: 0,
        interval: 1,
        overLimit: false,
        nearOpenSeam,
      };
    }

    const tensionComponent = Math.max(0, (threadTension - 0.32) / 0.58);
    const seamBoost = nearOpenSeam
      ? laneShearActive
        ? 0.55
        : absWind >= 22
        ? Math.min(0.55, absWind / 48)
        : 0
      : 0;
    const speedBoost = Math.min(0.25, absVx / 1800);
    const intensity = Math.min(
      1.25,
      Math.max(0.28, tensionComponent + seamBoost + speedBoost)
    );
    const interval = 0.036 / (0.65 + intensity * 1.15);
    const overLimit = threadTension > (CS.SAFE_TENSION_LIMIT || 0.85);

    return {
      active: true,
      intensity,
      interval,
      overLimit,
      nearOpenSeam,
    };
  }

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
      this.frostTrailAccum = 0;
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

    /**
     * Emits frost crystal sparkle trails behind an active bobbin while
     * traversing high-tension glacier seams.
     */
    emitFrostSparkleTrail(dt, bobbin, state) {
      if (!bobbin || dt <= 0) return 0;
      const params = computeFrostSparkleParams(bobbin, state);
      if (!params.active) {
        this.frostTrailAccum = 0;
        return 0;
      }

      this.frostTrailAccum = Math.min(this.frostTrailAccum + dt, 0.08);
      const dirX = bobbin.vx >= 0 ? 1 : -1;
      const absVx = Math.abs(bobbin.vx || 0);
      const palette = params.overLimit ? FROST_WARN_COLORS : FROST_COLORS;

      let spawned = 0;
      while (this.frostTrailAccum >= params.interval) {
        this.frostTrailAccum -= params.interval;
        const color = palette[Math.floor(Math.random() * palette.length)];
        const spawnX = bobbin.x - dirX * (15 + Math.random() * 11);
        const spawnY = bobbin.y + 4 + Math.random() * 15;
        const trailVx =
          -dirX * (32 + absVx * 0.14 + Math.random() * 48) +
          (Math.random() - 0.5) * 20;
        const trailVy = -14 + (Math.random() - 0.5) * 38;
        const life = 0.34 + Math.random() * 0.26;
        const size = 2.2 + params.intensity * 1.15 + Math.random() * 1.3;

        this.spawn(
          spawnX,
          spawnY,
          trailVx,
          trailVy,
          life,
          size,
          color,
          'frost',
          Math.random() * Math.PI * 2,
          (Math.random() - 0.5) * 7.5
        );
        spawned++;

        if (params.intensity > 0.72 && Math.random() < 0.5) {
          this.spawn(
            bobbin.x - dirX * (20 + Math.random() * 12),
            bobbin.y + 12 + Math.random() * 8,
            -dirX * (22 + Math.random() * 34),
            -6 + (Math.random() - 0.5) * 26,
            0.24 + Math.random() * 0.18,
            1.6 + Math.random() * 1.2,
            '#FFFFFF',
            'frost',
            Math.random() * Math.PI * 2,
            (Math.random() - 0.5) * 9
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

        if (p.kind === 'frost') {
          p.vx += windForce * 0.35 * dt;
          p.vx *= Math.pow(0.18, dt);
          p.vy *= Math.pow(0.18, dt);
          p.vy -= 18 * dt;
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
  let cachedVignetteCanvas = null;
  let cachedVignetteW = 0;
  let cachedVignetteH = 0;
  let cachedMistSprite = null;
  let cachedChasmCanvas = null;
  let cachedChasmKey = '';

  function getMistSprite() {
    if (cachedMistSprite) return cachedMistSprite;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 80;
    const mctx = c.getContext('2d');
    if (mctx) {
      const g = mctx.createRadialGradient(128, 40, 8, 128, 40, 120);
      g.addColorStop(0, 'rgba(186, 230, 253, 0.085)');
      g.addColorStop(1, 'rgba(186, 230, 253, 0)');
      mctx.fillStyle = g;
      mctx.fillRect(0, 0, 256, 80);
    }
    cachedMistSprite = c;
    return c;
  }

  function drawVignette(ctx, canvasW, canvasH) {
    if (
      !cachedVignetteCanvas ||
      cachedVignetteW !== canvasW ||
      cachedVignetteH !== canvasH
    ) {
      cachedVignetteCanvas = document.createElement('canvas');
      cachedVignetteCanvas.width = Math.max(1, Math.round(canvasW));
      cachedVignetteCanvas.height = Math.max(1, Math.round(canvasH));
      cachedVignetteW = canvasW;
      cachedVignetteH = canvasH;
      const vctx = cachedVignetteCanvas.getContext('2d');
      if (vctx) {
        const vig = vctx.createRadialGradient(
          canvasW * 0.5,
          canvasH * 0.5,
          Math.min(canvasW, canvasH) * 0.34,
          canvasW * 0.5,
          canvasH * 0.5,
          Math.max(canvasW, canvasH) * 0.72
        );
        vig.addColorStop(0, 'rgba(4, 10, 18, 0)');
        vig.addColorStop(1, 'rgba(4, 10, 18, 0.34)');
        vctx.fillStyle = vig;
        vctx.fillRect(0, 0, canvasW, canvasH);
      }
    }
    ctx.drawImage(cachedVignetteCanvas, 0, 0, canvasW, canvasH);
  }

  function drawMountainRange(
    ctx,
    canvasW,
    canvasH,
    peaks,
    parallaxX,
    bodyColor,
    litColor,
    shadowColor
  ) {
    // Base mountain silhouette
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.moveTo(-80, canvasH);
    for (let i = 0; i < peaks.length; i++) {
      ctx.lineTo(peaks[i][0] * canvasW + parallaxX, peaks[i][1] * canvasH);
    }
    ctx.lineTo(canvasW + 80, canvasH);
    ctx.closePath();
    ctx.fill();

    // 3D directional lighting facets (sunlit left ridges, shadowed right faces)
    for (let i = 1; i < peaks.length - 1; i += 2) {
      const lx = peaks[i - 1][0] * canvasW + parallaxX;
      const ly = peaks[i - 1][1] * canvasH;
      const px = peaks[i][0] * canvasW + parallaxX;
      const py = peaks[i][1] * canvasH;
      const rx = peaks[i + 1][0] * canvasW + parallaxX;
      const ry = peaks[i + 1][1] * canvasH;
      const ridgeMidX = px + (rx - lx) * 0.06;
      const ridgeBaseY = Math.max(ly, ry) + canvasH * 0.14;

      ctx.fillStyle = litColor;
      ctx.beginPath();
      ctx.moveTo(lx, ly);
      ctx.lineTo(px, py);
      ctx.lineTo(ridgeMidX, ridgeBaseY);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = shadowColor;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(rx, ry);
      ctx.lineTo(ridgeMidX, ridgeBaseY);
      ctx.closePath();
      ctx.fill();
    }
  }

  function drawBackground(
    ctx,
    canvasW,
    canvasH,
    elapsed,
    windForce,
    isTitle,
    camera
  ) {
    if (!cachedBgCanvas || cachedBgW !== canvasW || cachedBgH !== canvasH) {
      cachedBgCanvas = document.createElement('canvas');
      cachedBgCanvas.width = Math.max(1, Math.round(canvasW));
      cachedBgCanvas.height = Math.max(1, Math.round(canvasH));
      cachedBgW = canvasW;
      cachedBgH = canvasH;
      const bctx = cachedBgCanvas.getContext('2d');
      if (bctx) {
        const grad = bctx.createLinearGradient(0, 0, 0, canvasH);
        grad.addColorStop(0, '#050C15');
        grad.addColorStop(0.38, '#0B1D30');
        grad.addColorStop(0.72, '#13314B');
        grad.addColorStop(1, '#07111C');
        bctx.fillStyle = grad;
        bctx.fillRect(0, 0, canvasW, canvasH);

        // Distant alpine sky horizon glow
        const horizonGlow = bctx.createRadialGradient(
          canvasW * 0.25,
          canvasH * 0.22,
          10,
          canvasW * 0.25,
          canvasH * 0.22,
          canvasW * 0.65
        );
        horizonGlow.addColorStop(0, 'rgba(56, 189, 248, 0.14)');
        horizonGlow.addColorStop(0.55, 'rgba(14, 116, 144, 0.05)');
        horizonGlow.addColorStop(1, 'rgba(5, 12, 21, 0)');
        bctx.fillStyle = horizonGlow;
        bctx.fillRect(0, 0, canvasW, canvasH);
      }
    }

    ctx.drawImage(cachedBgCanvas, 0, 0, canvasW, canvasH);

    const camX = (camera && camera.x) || 0;

    // Subtle twinkling high-altitude stars (single fillStyle, zero string allocs)
    ctx.save();
    ctx.fillStyle = '#E0F2FE';
    for (let s = 0; s < 22; s++) {
      const sx = (((s * 173 + 37) % 100) / 100) * canvasW;
      const sy = (((s * 89 + 19) % 34) / 100) * canvasH;
      ctx.globalAlpha =
        0.25 + 0.55 * (0.5 + 0.5 * Math.sin(elapsed * 1.6 + s * 2.1));
      const sz = s % 3 === 0 ? 2 : 1.3;
      ctx.fillRect(sx, sy, sz, sz);
    }
    ctx.globalAlpha = 1;

    // Dynamic swaying aurora / atmospheric light curtains (flat translucent fills)
    for (let a = 0; a < 3; a++) {
      const sway = Math.sin(elapsed * 0.35 + a * 1.7) * (canvasW * 0.04);
      const ax = canvasW * (0.2 + a * 0.3) + sway + camX * 0.15;
      ctx.fillStyle =
        a === 1
          ? 'rgba(110, 231, 183, 0.032)'
          : 'rgba(56, 189, 248, 0.038)';
      ctx.beginPath();
      ctx.moveTo(ax - 60, 0);
      ctx.lineTo(ax + 65, 0);
      ctx.lineTo(ax + 190, canvasH * 0.55);
      ctx.lineTo(ax + 20, canvasH * 0.55);
      ctx.closePath();
      ctx.fill();
    }

    // Far & near 3D-faceted parallax mountain ridges
    drawMountainRange(
      ctx,
      canvasW,
      canvasH,
      [
        [-0.08, 0.45],
        [0.11, 0.25],
        [0.25, 0.38],
        [0.44, 0.17],
        [0.61, 0.35],
        [0.79, 0.2],
        [0.95, 0.36],
        [1.08, 0.46],
      ],
      camX * 0.28,
      '#0E2235',
      'rgba(96, 165, 250, 0.12)',
      'rgba(4, 10, 18, 0.35)'
    );

    drawMountainRange(
      ctx,
      canvasW,
      canvasH,
      [
        [-0.06, 0.54],
        [0.08, 0.35],
        [0.2, 0.46],
        [0.34, 0.27],
        [0.52, 0.44],
        [0.69, 0.28],
        [0.86, 0.43],
        [1.06, 0.52],
      ],
      camX * 0.55,
      '#132D45',
      'rgba(147, 197, 253, 0.16)',
      'rgba(5, 13, 22, 0.42)'
    );

    // Drifting alpine valley mist bands (using cached mist sprite)
    const windDir = windForce >= 0 ? 1 : -1;
    const windSpeed = 40 + Math.abs(windForce) * 3.8;
    const mistSpeed = 12 + Math.abs(windForce) * 1.1;
    const mistSprite = getMistSprite();
    for (let m = 0; m < 4; m++) {
      const my = canvasH * (0.36 + m * 0.12);
      const mx =
        (((m * 370 + elapsed * mistSpeed * windDir) % (canvasW + 460)) +
          (canvasW + 460)) %
          (canvasW + 460) -
        230;
      ctx.drawImage(mistSprite, mx - 220, my - 55, 440, 110);
    }

    // Dynamic wind ribbons in background space
    ctx.strokeStyle = isTitle
      ? 'rgba(186, 230, 253, 0.08)'
      : 'rgba(186, 230, 253, 0.13)';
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

  function drawStaticLaneChasm(ctx, state, laneIndex) {
    const lane = state.lanes[laneIndex];
    const isActive = laneIndex === state.activeLane;
    const topY = lane.crevasseTopY;
    const botY = lane.crevasseBottomY;
    const x0 = 90;
    const w = CS.WORLD_W - 180;

    // 3D Chasm recessed interior gradient
    const chasmGrad = ctx.createLinearGradient(0, topY, 0, botY);
    chasmGrad.addColorStop(0, '#040C14');
    chasmGrad.addColorStop(0.45, '#0C2135');
    chasmGrad.addColorStop(0.85, '#0A1A2B');
    chasmGrad.addColorStop(1, '#050D16');
    ctx.fillStyle = chasmGrad;
    drawRoundedRect(ctx, x0, topY, w, botY - topY, 16);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x0, topY, w, botY - topY, 16);
    ctx.clip();

    // 3D Perspective left & right angled ice cliff walls
    const wallW = 32;
    const leftWallGrad = ctx.createLinearGradient(x0, 0, x0 + wallW, 0);
    leftWallGrad.addColorStop(0, '#16354E');
    leftWallGrad.addColorStop(1, 'rgba(10, 26, 43, 0)');
    ctx.fillStyle = leftWallGrad;
    ctx.beginPath();
    ctx.moveTo(x0, topY);
    ctx.lineTo(x0 + wallW, topY + 18);
    ctx.lineTo(x0 + wallW * 0.72, botY - 12);
    ctx.lineTo(x0, botY);
    ctx.closePath();
    ctx.fill();

    const rightWallGrad = ctx.createLinearGradient(x0 + w - wallW, 0, x0 + w, 0);
    rightWallGrad.addColorStop(0, 'rgba(10, 26, 43, 0)');
    rightWallGrad.addColorStop(1, '#204A6C');
    ctx.fillStyle = rightWallGrad;
    ctx.beginPath();
    ctx.moveTo(x0 + w, topY);
    ctx.lineTo(x0 + w - wallW, topY + 18);
    ctx.lineTo(x0 + w - wallW * 0.72, botY - 12);
    ctx.lineTo(x0 + w, botY);
    ctx.closePath();
    ctx.fill();

    // Angled translucent ice strata ribs
    ctx.strokeStyle = 'rgba(125, 211, 252, 0.06)';
    ctx.lineWidth = 2;
    for (let gx = x0 + 30; gx < x0 + w; gx += 46) {
      ctx.beginPath();
      ctx.moveTo(gx, topY);
      ctx.lineTo(gx - 14, botY);
      ctx.stroke();
    }

    // Overhang cast shadow under the upper ice lip
    const topShadow = ctx.createLinearGradient(0, topY, 0, topY + 38);
    topShadow.addColorStop(0, 'rgba(2, 7, 14, 0.72)');
    topShadow.addColorStop(1, 'rgba(2, 7, 14, 0)');
    ctx.fillStyle = topShadow;
    ctx.fillRect(x0, topY, w, 38);
    ctx.restore();

    // 3D Beveled Top Ice Shelf
    const shelfY = lane.railY - 14;
    const shelfH = topY - shelfY + 6;
    const shelfGrad = ctx.createLinearGradient(0, shelfY, 0, topY);
    shelfGrad.addColorStop(0, isActive ? '#EAF7FF' : '#B5D9EE');
    shelfGrad.addColorStop(1, isActive ? '#BDE3F9' : '#85B3D1');
    ctx.fillStyle = shelfGrad;
    drawRoundedRect(ctx, x0 - 12, shelfY, w + 24, shelfH, 12);
    ctx.fill();

    // Specular sunlit top rim
    ctx.strokeStyle = isActive
      ? 'rgba(255, 255, 255, 0.65)'
      : 'rgba(224, 242, 254, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x0, shelfY + 1);
    ctx.lineTo(x0 + w, shelfY + 1);
    ctx.stroke();

    // Top shelf front beveled ice cliff lip
    const lipGrad = ctx.createLinearGradient(0, topY - 14, 0, topY + 4);
    lipGrad.addColorStop(0, isActive ? '#6BA9D1' : '#4E80A3');
    lipGrad.addColorStop(1, isActive ? '#396F96' : '#2C5675');
    ctx.fillStyle = lipGrad;
    drawRoundedRect(ctx, x0 - 12, topY - 14, w + 24, 18, 6);
    ctx.fill();

    // 3D Perspective Glacial Floor Ledge
    const floorGrad = ctx.createLinearGradient(0, botY - 12, 0, botY + 16);
    floorGrad.addColorStop(0, '#D4EEFC');
    floorGrad.addColorStop(0.55, '#92C7E6');
    floorGrad.addColorStop(1, '#3D7399');
    ctx.fillStyle = floorGrad;
    drawRoundedRect(ctx, x0 - 12, botY - 10, w + 24, 26, 10);
    ctx.fill();

    ctx.fillStyle = '#477FA6';
    drawRoundedRect(ctx, x0 - 12, botY + 6, w + 24, 10, 4);
    ctx.fill();

    // Rail shadow & support stanchions
    ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
    ctx.fillRect(140, lane.railY + 2, CS.WORLD_W - 280, 5);
    ctx.fillStyle = '#334155';
    for (let sx = 170; sx <= CS.WORLD_W - 170; sx += 140) {
      ctx.fillRect(sx - 2, lane.railY + 2, 4, 9);
    }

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
        isActive
          ? `ACTIVE · ${lane.label.toUpperCase()}`
          : lane.label.toUpperCase(),
        x0 + 6,
        lane.railY - 26
      );
      ctx.restore();
    }
  }

  function drawCachedStaticChasms(ctx, state) {
    const key = `${state.levelId}:${state.activeLane}:${state.lanes.length}`;
    if (!cachedChasmCanvas || cachedChasmKey !== key) {
      cachedChasmCanvas = document.createElement('canvas');
      cachedChasmCanvas.width = CS.WORLD_W;
      cachedChasmCanvas.height = CS.WORLD_H;
      cachedChasmKey = key;
      const cctx = cachedChasmCanvas.getContext('2d');
      if (cctx) {
        for (let i = 0; i < state.lanes.length; i++) {
          drawStaticLaneChasm(cctx, state, i);
        }
      }
    }
    ctx.drawImage(cachedChasmCanvas, 0, 0);
  }

  function drawLaneChasmEffects(ctx, state, laneIndex) {
    const lane = state.lanes[laneIndex];
    const topY = lane.crevasseTopY;
    const botY = lane.crevasseBottomY;
    const x0 = 90;
    const w = CS.WORLD_W - 180;

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(x0, topY, w, botY - topY, 16);
    ctx.clip();

    // Volumetric swaying glacial light shafts inside the crevasse
    ctx.fillStyle = 'rgba(125, 211, 252, 0.045)';
    for (let b = 0; b < 3; b++) {
      const bx = x0 + w * (0.22 + b * 0.28) + Math.sin(state.elapsed * 0.6 + b) * 18;
      ctx.beginPath();
      ctx.moveTo(bx - 34, topY);
      ctx.lineTo(bx + 26, topY);
      ctx.lineTo(bx + 84, botY);
      ctx.lineTo(bx + 6, botY);
      ctx.closePath();
      ctx.fill();
    }

    // Flowing wind stream arrows inside the lane chasm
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

      // Cast shadow & 3D extruded anchor
      ctx.fillStyle = 'rgba(2, 8, 16, 0.5)';
      drawRoundedRect(ctx, slot.x - 18, slot.anchorY - 10, 40, 26, 7);
      ctx.fill();

      ctx.fillStyle = anchorStyle.dark;
      drawRoundedRect(ctx, slot.x - 20, slot.anchorY - 13, 40, 26, 7);
      ctx.fill();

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

      // 3D Recessed Capture Socket
      const sockGrad = ctx.createRadialGradient(
        slot.x - 4,
        slot.y - 4,
        2,
        slot.x,
        slot.y,
        slot.radius * 0.72
      );
      sockGrad.addColorStop(0, 'rgba(3, 10, 18, 0.92)');
      sockGrad.addColorStop(1, 'rgba(13, 33, 52, 0.78)');
      ctx.beginPath();
      ctx.arc(slot.x, slot.y, slot.radius * 0.72, 0, Math.PI * 2);
      ctx.fillStyle = sockGrad;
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

  function drawPolarityBlock(ctx, blk, isHooked, laneBottomY, elapsed, index) {
    const style = polarityColors(blk.polarity);

    // Subtle natural hover bob when floating freely
    const bobOffset =
      blk.lockedSlotId === null && !isHooked
        ? Math.sin(elapsed * 2.3 + index * 1.4) * 1.8
        : 0;
    const drawY = blk.y + bobOffset;

    // 3D soft contact shadow projected onto the glacial floor ledge
    if (blk.lockedSlotId === null) {
      const heightAboveFloor = Math.max(0, laneBottomY - 6 - drawY);
      const shadowScale = Math.max(0.35, 1 - heightAboveFloor / 260);
      const shadowAlpha = Math.max(0.12, 0.45 * shadowScale);
      ctx.save();
      ctx.fillStyle = `rgba(3, 10, 18, ${shadowAlpha.toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(
        blk.x + 3,
        laneBottomY - 3,
        blk.radius * 1.05 * shadowScale,
        5.5 * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    ctx.translate(blk.x, drawY);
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

    // 3D extruded underside depth bevel
    ctx.fillStyle = blk.repelFlash > 0 ? '#991B1B' : style.dark;
    drawRoundedRect(ctx, -r, -r + 4, r * 2, r * 2, 10);
    ctx.fill();

    // Lit front face gradient from upper-left directional light
    const faceGrad = ctx.createLinearGradient(-r, -r, r, r);
    faceGrad.addColorStop(0, blk.repelFlash > 0 ? '#F87171' : style.rim);
    faceGrad.addColorStop(0.28, blk.repelFlash > 0 ? '#EF4444' : style.fill);
    faceGrad.addColorStop(1, blk.repelFlash > 0 ? '#B91C1C' : style.dark);
    ctx.fillStyle = faceGrad;
    drawRoundedRect(ctx, -r, -r, r * 2, r * 2, 10);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.22)';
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

    // Cast shadow onto the ice shelf beneath the carriage
    ctx.save();
    ctx.fillStyle = 'rgba(4, 12, 22, 0.32)';
    ctx.beginPath();
    ctx.ellipse(bobbin.x + 2, bobbin.y + 18, 22, 5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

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
      } else if (bobbin.anchored) {
        const ratio = Math.max(
          0,
          Math.min(1, (bobbin.anchorTimer || 0) / (CS.ANCHOR_DURATION || 4.0))
        );
        ctx.beginPath();
        ctx.arc(0, 0, 29, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, 29, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
        ctx.strokeStyle = '#38BDF8';
        ctx.lineWidth = 3;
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

    if (bobbin.anchored) {
      ctx.save();
      // Ice fissure & frosty grip marks where the spike bites into the ledge
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.85)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-29, 17);
      ctx.lineTo(-22, 22);
      ctx.moveTo(-23, 16);
      ctx.lineTo(-16, 21);
      ctx.stroke();

      // Anchor tether cord from spool carriage to ice axe head
      ctx.strokeStyle = '#FBBF24';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-20, -4);
      ctx.quadraticCurveTo(-25, 2, -29, -11);
      ctx.stroke();

      // Ice axe shaft driven cleanly into glacier rail
      ctx.strokeStyle = '#CBD5E1';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-31, -15);
      ctx.lineTo(-23, 19);
      ctx.stroke();

      // Steel spike ferrule at rail contact
      ctx.strokeStyle = '#38BDF8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-25, 12);
      ctx.lineTo(-23, 21);
      ctx.stroke();

      // Forged steel pick & adze head
      ctx.fillStyle = '#E2E8F0';
      ctx.strokeStyle = '#0F172A';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(-40, -14);
      ctx.lineTo(-21, -18);
      ctx.lineTo(-15, -10);
      ctx.lineTo(-22, -13);
      ctx.lineTo(-37, -11);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    const carriageGrad = ctx.createLinearGradient(-22, -16, 22, 14);
    carriageGrad.addColorStop(0, isActive ? '#475569' : '#334155');
    carriageGrad.addColorStop(1, isActive ? '#1E293B' : '#0F172A');
    ctx.fillStyle = carriageGrad;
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
    const wheelGrad = ctx.createRadialGradient(-4, -5, 2, 0, -1, 13);
    if (isActive && isCritical && pulse > 0.5) {
      wheelGrad.addColorStop(0, '#FDA4AF');
      wheelGrad.addColorStop(1, '#BE123C');
    } else if (isActive) {
      wheelGrad.addColorStop(0, '#FEF08A');
      wheelGrad.addColorStop(0.65, '#D99B38');
      wheelGrad.addColorStop(1, '#92400E');
    } else {
      wheelGrad.addColorStop(0, '#A68B5B');
      wheelGrad.addColorStop(1, '#574628');
    }
    ctx.fillStyle = wheelGrad;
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

    // 3D shadowed cornice underside
    ctx.fillStyle = 'rgba(30, 64, 96, 0.65)';
    ctx.beginPath();
    ctx.moveTo(cx + 4 + jitterX, cornice.yStart - 6);
    ctx.lineTo(cx + cw + 4 + jitterX, cornice.yStart - 6);
    ctx.lineTo(cx + cw - 10 + jitterX, cornice.yStart + 19);
    ctx.lineTo(cx + cw * 0.65 + jitterX, cornice.yStart + 13);
    ctx.lineTo(cx + cw * 0.35 + jitterX, cornice.yStart + 21);
    ctx.lineTo(cx + 14 + jitterX, cornice.yStart + 14);
    ctx.closePath();
    ctx.fill();

    const corniceGrad = ctx.createLinearGradient(
      cx,
      cornice.yStart - 10,
      cx,
      cornice.yStart + 16
    );
    corniceGrad.addColorStop(
      0,
      cornice.phase === 'telegraph' ? '#FFFBEB' : '#F4FAFF'
    );
    corniceGrad.addColorStop(
      1,
      cornice.phase === 'telegraph' ? '#FDE68A' : '#B9DFF5'
    );
    ctx.fillStyle = corniceGrad;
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

      if (p.kind === 'frost') {
        const twinkle = 0.62 + 0.38 * Math.sin(p.life * 32 + p.phase);
        const r = p.size * (0.45 + 0.6 * lifeRatio);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.depth);

        // Soft icy halo (cheaper than per-particle shadowBlur at 60 FPS)
        ctx.globalAlpha = lifeRatio * twinkle * 0.28;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.9, 0, Math.PI * 2);
        ctx.fill();

        // 4-point frost crystal star
        ctx.globalAlpha = lifeRatio * twinkle * 0.95;
        ctx.fillStyle = p.color;
        const tip = r * 1.45;
        const waist = r * 0.34;
        ctx.beginPath();
        ctx.moveTo(0, -tip);
        ctx.lineTo(waist, -waist);
        ctx.lineTo(tip, 0);
        ctx.lineTo(waist, waist);
        ctx.lineTo(0, tip);
        ctx.lineTo(-waist, waist);
        ctx.lineTo(-tip, 0);
        ctx.lineTo(-waist, -waist);
        ctx.closePath();
        ctx.fill();

        // White specular crystal core
        ctx.globalAlpha = lifeRatio * twinkle;
        ctx.fillStyle = '#FFFFFF';
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(0.7, r * 0.3), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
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
      isTitleMode,
      isTitleMode ? null : state.camera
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

    drawCachedStaticChasms(ctx, state);
    for (let i = 0; i < state.lanes.length; i++) {
      drawLaneChasmEffects(ctx, state, i);
    }

    for (const slot of state.slots) {
      const bobbin = state.bobbins[slot.laneIndex] || state.bobbins[0];
      drawSeamSlot(ctx, slot, state.elapsed, bobbin.x);
    }

    for (let i = 0; i < state.blocks.length; i++) {
      const blk = state.blocks[i];
      const lane = state.lanes[blk.laneIndex];
      const isHooked = state.bobbins.some(
        (b) => b.hookState === 'hooked' && b.hookedBlockId === blk.id
      );
      drawPolarityBlock(
        ctx,
        blk,
        isHooked,
        lane ? lane.crevasseBottomY : 600,
        state.elapsed,
        i
      );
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

    drawVignette(ctx, canvasWidth, canvasHeight);
  }

  CS.computeSnowFlurryParams = computeSnowFlurryParams;
  CS.computeFrostSparkleParams = computeFrostSparkleParams;
  CS.ParticlePool = ParticlePool;
  CS.computeViewportTransform = computeViewportTransform;
  CS.renderSimulation = renderSimulation;
})();

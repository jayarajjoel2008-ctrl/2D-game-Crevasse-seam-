(() => {
  const CS = (window.CrevasseSeam = window.CrevasseSeam || {});

  function boot() {
    const container = document.getElementById('canvas-mount');
    const canvas = document.getElementById('game-canvas');
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const params = new URLSearchParams(window.location.search);
    const initialAutoStart = params.get('autostart') === '1';
    const initialGallery = params.get('gallery') === '1';
    const initialDaily = params.get('daily') === '1';
    const requestedLevel = Number(params.get('level'));
    const initialLevelId =
      initialDaily || requestedLevel === CS.DAILY_CHALLENGE_LEVEL_ID
        ? CS.DAILY_CHALLENGE_LEVEL_ID
        : requestedLevel === 2
        ? 2
        : 1;

    const dailyDateKey = CS.getDailyDateKey();
    const dailyConfig = CS.generateDailyChallengeConfig(dailyDateKey);

    function createSimForLevel(levelId) {
      return levelId === CS.DAILY_CHALLENGE_LEVEL_ID
        ? CS.createDailySimulation(dailyDateKey)
        : CS.createInitialSimulation(levelId);
    }

    const initialDailyBest = CS.loadLocalDailyBest(dailyDateKey);

    const appState = {
      phase: initialAutoStart ? 'playing' : initialGallery ? 'gallery' : 'title',
      selectedLevel: initialLevelId,
      bestTimes: CS.loadBestTimes(),
      dailyConfig,
      dailyBestScore: initialDailyBest.bestScore,
      dailyBestTime: initialDailyBest.bestTime,
      dailyLeaderboard: initialDailyBest.entries,
      isNewDailyBest: false,
      dailyRank: null,
      callsign: CS.loadCallsign(),
      muted: false,
      hasNextLevel:
        initialLevelId !== CS.DAILY_CHALLENGE_LEVEL_ID &&
        initialLevelId < CS.LEVELS.length,
      hud: null,
    };

    let sim = createSimForLevel(initialLevelId);
    let particles = new CS.ParticlePool();
    appState.hud = CS.buildHudSnapshot(sim);

    let forceRedraw = true;
    let rafId = 0;
    let timeoutId = 0;
    let lastTime = performance.now();
    let hudSyncAccum = 0;
    let lastOutcome = sim.outcome;

    const keysHeld = new Set();
    let mouseDown = false;
    let touchMoveLeft = false;
    let touchMoveRight = false;
    let touchWinding = false;
    let pointerWorld = null;
    let targetBobbinX = null;
    let castJustPressed = false;
    let releaseJustPressed = false;
    let anchorJustPressed = false;
    let switchLaneDelta = 0;
    let selectLaneIndex = null;

    let ui = null;

    function clearInputs() {
      keysHeld.clear();
      mouseDown = false;
      touchMoveLeft = false;
      touchMoveRight = false;
      touchWinding = false;
      castJustPressed = false;
      releaseJustPressed = false;
      anchorJustPressed = false;
      switchLaneDelta = 0;
      selectLaneIndex = null;
      if (ui) ui.clearTouchVisuals();
    }

    function syncUi() {
      appState.hasNextLevel =
        appState.selectedLevel !== CS.DAILY_CHALLENGE_LEVEL_ID &&
        appState.selectedLevel < CS.LEVELS.length;
      ui.sync(appState);
    }

    function kickLoop() {
      if (rafId === 0) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(frame);
      }
    }

    function setPhase(nextPhase) {
      appState.phase = nextPhase;
      if (nextPhase !== 'playing') {
        CS.soundEngine.stopWind();
      }
      forceRedraw = true;
      syncUi();
      kickLoop();
    }

    function startLevel(levelId) {
      CS.soundEngine.unlock();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      clearInputs();
      sim = createSimForLevel(levelId);
      particles = new CS.ParticlePool();
      targetBobbinX = null;
      lastOutcome = sim.outcome;
      appState.isNewDailyBest = false;
      appState.dailyRank = null;
      appState.selectedLevel = levelId;
      appState.hud = CS.buildHudSnapshot(sim);
      setPhase('playing');
      canvas.focus();
    }

    function handlePauseToggle() {
      if (appState.phase === 'playing') {
        clearInputs();
        setPhase('paused');
      } else if (appState.phase === 'paused') {
        clearInputs();
        setPhase('playing');
        canvas.focus();
      }
    }

    function handleToggleMute() {
      appState.muted = CS.soundEngine.toggleMute();
      syncUi();
    }

    const gallery = CS.createGalleryController({
      onClose() {
        setPhase('title');
      },
    });

    ui = CS.createUiController({
      onOpenGallery() {
        setPhase('gallery');
        gallery.open();
      },
      onSelectLevel(id) {
        appState.selectedLevel = id;
        sim = createSimForLevel(id);
        appState.hud = CS.buildHudSnapshot(sim);
        forceRedraw = true;
        syncUi();
      },
      onChangeCallsign(name) {
        appState.callsign = name;
        CS.saveCallsign(name);
      },
      onStart() {
        startLevel(appState.selectedLevel);
      },
      onToggleMute: handleToggleMute,
      onPause: handlePauseToggle,
      onResume: handlePauseToggle,
      onRestart() {
        startLevel(sim.levelId);
      },
      onNextLevel() {
        startLevel(sim.levelId + 1);
      },
      onBackToTitle() {
        clearInputs();
        sim = createSimForLevel(appState.selectedLevel);
        lastOutcome = sim.outcome;
        appState.hud = CS.buildHudSnapshot(sim);
        setPhase('title');
      },
      onSelectLane(idx) {
        selectLaneIndex = idx;
        sim.activeLane = idx;
        appState.hud = CS.buildHudSnapshot(sim);
        syncUi();
      },
      onTouchMove(dir, active) {
        if (appState.phase !== 'playing') return;
        if (dir === 'left') touchMoveLeft = active;
        if (dir === 'right') touchMoveRight = active;
        if (active) targetBobbinX = null;
      },
      onTouchSwitchLane(delta) {
        if (appState.phase !== 'playing') return;
        switchLaneDelta = delta;
      },
      onTouchCastStart() {
        if (appState.phase !== 'playing') return;
        castJustPressed = true;
        touchWinding = true;
      },
      onTouchCastEnd() {
        touchWinding = false;
      },
      onTouchRelease() {
        if (appState.phase !== 'playing') return;
        releaseJustPressed = true;
      },
      onAnchorToggle() {
        if (appState.phase !== 'playing') return;
        CS.soundEngine.unlock();
        anchorJustPressed = true;
        targetBobbinX = null;
      },
    });

    window.addEventListener(
      'touchstart',
      () => {
        document.body.classList.add('has-touch');
      },
      { passive: true, once: true }
    );

    function screenToWorld(clientX, clientY) {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const vp = CS.computeViewportTransform(rect.width, rect.height);
      let wx = (clientX - rect.left - vp.offsetX) / vp.scale;
      let wy = (clientY - rect.top - vp.offsetY) / vp.scale;
      if (appState.phase === 'playing' && sim.camera) {
        const cx = CS.WORLD_W * 0.5;
        const cy = CS.WORLD_H * 0.5;
        const z = sim.camera.zoom || 1;
        wx = (wx - (cx + (sim.camera.x || 0))) / z + cx;
        wy = (wy - (cy + (sim.camera.y || 0))) / z + cy;
      }
      return {
        x: Math.max(0, Math.min(CS.WORLD_W, wx)),
        y: Math.max(0, Math.min(CS.WORLD_H, wy)),
      };
    }

    // Unified Keyboard & Focus-Loss Hygiene
    window.addEventListener('keydown', (e) => {
      CS.soundEngine.unlock();
      const code = e.code;

      if (appState.phase === 'gallery') {
        return;
      }

      if (appState.phase === 'title') {
        const tag = e.target && e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') {
          return;
        }
        if (code === 'Enter' || code === 'Space') {
          e.preventDefault();
          startLevel(appState.selectedLevel);
        }
        return;
      }

      if (code === 'KeyM') {
        e.preventDefault();
        handleToggleMute();
        return;
      }

      if (code === 'KeyP' || code === 'Escape') {
        if (appState.phase === 'playing' || appState.phase === 'paused') {
          e.preventDefault();
          handlePauseToggle();
        }
        return;
      }

      if (code === 'KeyR') {
        e.preventDefault();
        startLevel(sim.levelId);
        return;
      }

      if (appState.phase !== 'playing') return;

      if (
        code === 'Space' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight' ||
        code === 'ArrowUp' ||
        code === 'ArrowDown' ||
        code === 'Tab'
      ) {
        e.preventDefault();
      }

      if (!e.repeat) {
        if (code === 'Space') {
          castJustPressed = true;
        } else if (code === 'KeyE' || code === 'ShiftLeft' || code === 'ShiftRight') {
          anchorJustPressed = true;
          targetBobbinX = null;
        } else if (code === 'KeyX' || code === 'Backspace') {
          releaseJustPressed = true;
        } else if (code === 'KeyW' || code === 'ArrowUp') {
          switchLaneDelta = -1;
        } else if (
          code === 'KeyS' ||
          code === 'ArrowDown' ||
          code === 'Tab'
        ) {
          switchLaneDelta = 1;
        } else if (code === 'Digit1') {
          selectLaneIndex = 0;
        } else if (code === 'Digit2') {
          selectLaneIndex = 1;
        }
      }

      keysHeld.add(code);
      if (
        code === 'KeyA' ||
        code === 'KeyD' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        targetBobbinX = null;
      }
    });

    window.addEventListener('keyup', (e) => {
      keysHeld.delete(e.code);
    });
    window.addEventListener('blur', clearInputs);
    document.addEventListener('visibilitychange', () => {
      clearInputs();
      if (document.hidden) {
        CS.soundEngine.stopWind();
        window.clearTimeout(timeoutId);
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else {
        kickLoop();
      }
    });

    // Canvas pointer controls
    canvas.addEventListener('pointermove', (e) => {
      if (appState.phase !== 'playing') return;
      const pt = screenToWorld(e.clientX, e.clientY);
      if (!pt) return;
      pointerWorld = pt;
      if (mouseDown) {
        targetBobbinX = pt.x;
      }
    });

    canvas.addEventListener('pointerdown', (e) => {
      CS.soundEngine.unlock();
      if (appState.phase !== 'playing') return;
      const pt = screenToWorld(e.clientX, e.clientY);
      if (!pt) return;
      pointerWorld = pt;

      if (sim.lanes.length > 1) {
        let closestLane = 0;
        let bestDist = Infinity;
        for (const lane of sim.lanes) {
          const midY = (lane.railY + lane.crevasseBottomY) * 0.5;
          const d = Math.abs(pt.y - midY);
          if (d < bestDist) {
            bestDist = d;
            closestLane = lane.index;
          }
        }
        selectLaneIndex = closestLane;
      }

      targetBobbinX = pt.x;
      mouseDown = true;
      castJustPressed = true;
    });

    canvas.addEventListener('pointerup', () => {
      mouseDown = false;
    });
    canvas.addEventListener('pointercancel', () => {
      mouseDown = false;
    });

    // Canvas sizing
    let width = container.clientWidth || window.innerWidth;
    let height = container.clientHeight || window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    function applyResize() {
      width = container.clientWidth || window.innerWidth;
      height = container.clientHeight || window.innerHeight;
      const maxDpr = width < 768 ? 1.5 : 2;
      dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      forceRedraw = true;
    }

    applyResize();
    const observer = new ResizeObserver(applyResize);
    observer.observe(container);

    function hudSnapshotChanged(prev, next) {
      if (!prev) return true;
      const prevLatest =
        prev.windHistory[prev.windHistory.length - 1] &&
        prev.windHistory[prev.windHistory.length - 1].time;
      const nextLatest =
        next.windHistory[next.windHistory.length - 1] &&
        next.windHistory[next.windHistory.length - 1].time;

      const prevWin = prev.upcomingShearWindows && prev.upcomingShearWindows[0];
      const nextWin = next.upcomingShearWindows && next.upcomingShearWindows[0];

      return !(
        prev.levelId === next.levelId &&
        prev.lockedCount === next.lockedCount &&
        prev.score === next.score &&
        Math.round(prev.spool) === Math.round(next.spool) &&
        Math.floor(prev.elapsed) === Math.floor(next.elapsed) &&
        Math.round(prev.windForce) === Math.round(next.windForce) &&
        prev.windHistory.length === next.windHistory.length &&
        prevLatest === nextLatest &&
        prev.nextShearCountdown === next.nextShearCountdown &&
        (prev.upcomingShearWindows || []).length ===
          (next.upcomingShearWindows || []).length &&
        (prevWin && prevWin.startOffset) === (nextWin && nextWin.startOffset) &&
        prev.activeLane === next.activeLane &&
        prev.hookState === next.hookState &&
        prev.anchored === next.anchored &&
        Math.ceil((prev.anchorTimer || 0) * 10) ===
          Math.ceil((next.anchorTimer || 0) * 10) &&
        prev.severeWind === next.severeWind &&
        (prev.liveStatus && prev.liveStatus.code) ===
          (next.liveStatus && next.liveStatus.code) &&
        prev.tensionWarning === next.tensionWarning &&
        Math.round((prev.threadTension || 0) * 100) ===
          Math.round((next.threadTension || 0) * 100) &&
        prev.corniceWarning === next.corniceWarning &&
        (prev.avalancheRisk && prev.avalancheRisk.level) ===
          (next.avalancheRisk && next.avalancheRisk.level) &&
        Math.round(
          ((prev.avalancheRisk && prev.avalancheRisk.soonestSurgeOffset) || 0) * 2
        ) ===
          Math.round(
            ((next.avalancheRisk && next.avalancheRisk.soonestSurgeOffset) || 0) * 2
          ) &&
        Math.round(
          (prev.avalancheRisk && prev.avalancheRisk.peakPredictedWind) || 0
        ) ===
          Math.round(
            (next.avalancheRisk && next.avalancheRisk.peakPredictedWind) || 0
          ) &&
        Math.ceil(prev.corniceGraceRemaining) ===
          Math.ceil(next.corniceGraceRemaining) &&
        prev.outcome === next.outcome
      );
    }

    // Reusable per-frame buffers to prevent GC pressure at 60 FPS
    const frameEvents = [];
    const reusableIntent = {
      moveX: 0,
      targetBobbinX: null,
      aimWorld: null,
      winding: false,
      castJustPressed: false,
      releaseJustPressed: false,
      anchorJustPressed: false,
      switchLaneDelta: 0,
      selectLaneIndex: null,
    };

    function frame(now) {
      const elapsedSec = Math.max(0.001, (now - lastTime) / 1000);
      const totalDt = navigator.webdriver
        ? Math.min(0.14, elapsedSec)
        : Math.min(0.05, elapsedSec);
      const rawDt = Math.min(0.05, totalDt);
      lastTime = now;

      const curPhase = appState.phase;

      if (curPhase === 'title' || curPhase === 'playing' || curPhase === 'gallery') {
        particles.emitSnowFlurries(rawDt, sim.wind.currentForce);
      }

      if (curPhase === 'title' || curPhase === 'gallery') {
        sim.elapsed += totalDt;
        sim.wind.currentForce = CS.computeWindFromState(sim.wind, sim.elapsed);
        const b = sim.bobbins[0];
        if (b) {
          b.x = 760 + Math.sin(sim.elapsed * 0.65) * 140;
          b.wheelAngle = Math.sin(sim.elapsed * 0.65) * 0.8;
        }
        particles.update(totalDt, sim.wind.currentForce);
      } else if (curPhase === 'playing') {
        const moveLeft =
          keysHeld.has('KeyA') || keysHeld.has('ArrowLeft') || touchMoveLeft;
        const moveRight =
          keysHeld.has('KeyD') || keysHeld.has('ArrowRight') || touchMoveRight;
        const moveX = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);

        reusableIntent.moveX = moveX;
        reusableIntent.targetBobbinX = moveX !== 0 ? null : targetBobbinX;
        reusableIntent.aimWorld = pointerWorld;
        reusableIntent.winding =
          keysHeld.has('Space') || mouseDown || touchWinding;
        reusableIntent.castJustPressed = castJustPressed;
        reusableIntent.releaseJustPressed = releaseJustPressed;
        reusableIntent.anchorJustPressed = anchorJustPressed;
        reusableIntent.switchLaneDelta = switchLaneDelta;
        reusableIntent.selectLaneIndex = selectLaneIndex;

        castJustPressed = false;
        releaseJustPressed = false;
        anchorJustPressed = false;
        switchLaneDelta = 0;
        selectLaneIndex = null;

        const subSteps = Math.max(1, Math.ceil(totalDt / 0.045));
        const subDt = totalDt / subSteps;
        frameEvents.length = 0;
        for (let s = 0; s < subSteps; s++) {
          if (s > 0) {
            reusableIntent.castJustPressed = false;
            reusableIntent.releaseJustPressed = false;
            reusableIntent.anchorJustPressed = false;
            reusableIntent.switchLaneDelta = 0;
            reusableIntent.selectLaneIndex = null;
          }
          const stepEvs = CS.stepSimulation(sim, reusableIntent, subDt);
          for (let k = 0; k < stepEvs.length; k++) {
            frameEvents.push(stepEvs[k]);
          }
          for (let bi = 0; bi < sim.bobbins.length; bi++) {
            const bobbin = sim.bobbins[bi];
            if (bobbin.hookState === 'casting') {
              particles.emitCastingTrail(subDt, bobbin);
            }
          }
          const activeBobbin = sim.bobbins[sim.activeLane] || sim.bobbins[0];
          particles.emitFrostSparkleTrail(subDt, activeBobbin, sim);
          particles.update(subDt, sim.wind.currentForce);
        }

        const events = frameEvents;
        let maxTension = 0;
        for (let bi = 0; bi < sim.bobbins.length; bi++) {
          const t = sim.bobbins[bi].threadTension || 0;
          if (t > maxTension) maxTension = t;
        }
        const shearActive = sim.cornices.some(
          (c) => c.phase === 'telegraph' || c.phase === 'shearing'
        );
        CS.soundEngine.updateWind(
          sim.wind.currentForce,
          sim.outcome === 'none',
          shearActive,
          maxTension
        );

        for (const ev of events) {
          if (ev.type === 'cast') {
            CS.soundEngine.playCast();
            particles.burst(ev.x, ev.y + 16, 4, 80, '#FDE68A', 'spark');
            particles.burst(ev.x, ev.y + 16, 7, 115, '#7DD3FC', 'crystal');
          } else if (ev.type === 'hook') {
            CS.soundEngine.playHook();
            particles.burst(ev.x, ev.y, 7, 110, '#FCD34D', 'spark');
          } else if (ev.type === 'lock') {
            CS.soundEngine.playLock();
            particles.burst(ev.x, ev.y, 20, 190, '#34D399', 'snap');
            particles.burst(ev.x, ev.y, 10, 140, '#FCD34D', 'spark');
          } else if (ev.type === 'repel') {
            CS.soundEngine.playRepel();
            particles.burst(ev.x, ev.y, 14, 175, '#F87171', 'spark');
          } else if (ev.type === 'corniceWarning') {
            CS.soundEngine.playAvalancheWarning();
            particles.burst(ev.x, ev.y + 8, 6, 65, '#E2F1FA', 'snow');
          } else if (ev.type === 'tensionWarning') {
            CS.soundEngine.playTensionWarning();
            particles.burst(ev.x, ev.y + 16, 4, 95, '#FB7185', 'spark');
          } else if (ev.type === 'corniceShear') {
            CS.soundEngine.playCorniceShear();
            particles.burst(ev.x, ev.y + 18, 12, 135, '#F8FAFC', 'snow');
          } else if (ev.type === 'anchor') {
            CS.soundEngine.playIceAxePlant();
            particles.burst(ev.x - 22, ev.y + 16, 8, 120, '#BAE6FD', 'frost');
            particles.burst(ev.x - 22, ev.y + 16, 5, 95, '#E0F2FE', 'crystal');
          } else if (ev.type === 'unanchor') {
            CS.soundEngine.playIceAxeRelease();
            particles.burst(ev.x - 22, ev.y + 16, 4, 70, '#E2F1FA', 'snow');
          } else if (ev.type === 'shear') {
            CS.soundEngine.playShear();
            particles.burst(ev.x, ev.y, 16, 200, '#E0F2FE', 'thread');
          } else if (ev.type === 'victory') {
            CS.soundEngine.playVictory();
            if (sim.isDailyChallenge && sim.dailyDateKey) {
              const finalScore = CS.computeChallengeScore(sim);
              const payload = {
                dateKey: sim.dailyDateKey,
                playerName: CS.saveCallsign(appState.callsign),
                score: finalScore,
                elapsed: Number(sim.elapsed.toFixed(2)),
                spoolRemaining: Number(sim.spool.toFixed(1)),
                shearCount: sim.shearCount,
              };
              const saved = CS.recordLocalDailyScore(payload);
              appState.dailyBestScore = saved.record.bestScore;
              appState.dailyBestTime = saved.record.bestTime;
              appState.dailyLeaderboard = saved.record.entries;
              appState.isNewDailyBest = saved.isNewBest;
              appState.dailyRank = saved.rank;
              CS.submitRemoteDailyScore(payload).then((remote) => {
                if (remote) {
                  appState.dailyLeaderboard = remote.scores;
                  appState.dailyRank = remote.rank;
                  syncUi();
                }
              });
            } else {
              appState.bestTimes = {
                ...CS.saveBestTime(sim.levelId, sim.elapsed),
              };
            }
          } else if (ev.type === 'defeat') {
            CS.soundEngine.playDefeat();
          }
        }

        if (sim.outcome !== 'none' && lastOutcome === 'none') {
          CS.soundEngine.stopWind();
          lastOutcome = sim.outcome;
          appState.hud = CS.buildHudSnapshot(sim);
          appState.phase = 'gameover';
          syncUi();
        } else {
          lastOutcome = sim.outcome;
          hudSyncAccum += rawDt;
          if (hudSyncAccum >= 0.08 || events.length > 0) {
            hudSyncAccum = 0;
            const nextHud = CS.buildHudSnapshot(sim);
            if (hudSnapshotChanged(appState.hud, nextHud)) {
              appState.hud = nextHud;
              syncUi();
            }
          }
        }
      }

      const shouldRedraw =
        curPhase === 'title' ||
        curPhase === 'gallery' ||
        curPhase === 'playing' ||
        forceRedraw;

      if (shouldRedraw) {
        forceRedraw = false;
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        CS.renderSimulation(
          ctx,
          width,
          height,
          sim,
          particles,
          pointerWorld,
          curPhase === 'title' || curPhase === 'gallery'
        );
        ctx.restore();
      }

      if (
        document.hidden ||
        appState.phase === 'paused' ||
        appState.phase === 'gameover'
      ) {
        rafId = 0;
        return;
      }
      if (navigator.webdriver) {
        timeoutId = window.setTimeout(() => {
          rafId = requestAnimationFrame(frame);
        }, 90);
      } else {
        rafId = requestAnimationFrame(frame);
      }
    }

    if (initialGallery) {
      gallery.open();
    }
    syncUi();
    CS.fetchRemoteDailyLeaderboard(dailyDateKey).then((remote) => {
      if (remote && remote.length > 0) {
        appState.dailyLeaderboard = remote;
        syncUi();
      }
    });
    rafId = requestAnimationFrame(frame);

    window.addEventListener('beforeunload', () => {
      window.clearTimeout(timeoutId);
      cancelAnimationFrame(rafId);
      observer.disconnect();
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();

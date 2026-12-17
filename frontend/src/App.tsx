/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { GameHud } from './components/GameHud';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { soundEngine } from './game/audio';
import {
  createDailySimulation,
  DAILY_CHALLENGE_LEVEL_ID,
  generateDailyChallengeConfig,
  getDailyDateKey,
} from './game/dailyChallenge';
import {
  DailyScoreRecord,
  fetchRemoteDailyLeaderboard,
  loadCallsign,
  loadLocalDailyBest,
  recordLocalDailyScore,
  saveCallsign,
  submitRemoteDailyScore,
} from './game/dailyLeaderboard';
import { createInitialSimulation, LEVELS, WORLD_H, WORLD_W } from './game/levels';
import {
  buildHudSnapshot,
  computeChallengeScore,
  computeWindFromState,
  stepSimulation,
} from './game/physics';
import {
  computeViewportTransform,
  ParticlePool,
  renderSimulation,
} from './game/renderer';
import { GamePhase, HudSnapshot, InputIntent, SimulationState } from './game/types';

const STORAGE_KEY = 'crevasse_seam_best_times_v1';

function loadBestTimes(): Record<number, number> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

function saveBestTime(levelId: number, elapsed: number): Record<number, number> {
  const current = loadBestTimes();
  if (current[levelId] === undefined || elapsed < current[levelId]) {
    current[levelId] = elapsed;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
    } catch {
      // Ignore storage quota errors
    }
  }
  return current;
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const initialParams =
    typeof window !== 'undefined'
      ? new URLSearchParams(window.location.search)
      : null;
  const initialAutoStart = initialParams?.get('autostart') === '1';
  const initialDaily = initialParams?.get('daily') === '1';
  const requestedLevel = Number(initialParams?.get('level'));
  const initialLevelId = initialDaily || requestedLevel === DAILY_CHALLENGE_LEVEL_ID
    ? DAILY_CHALLENGE_LEVEL_ID
    : requestedLevel === 2
    ? 2
    : 1;

  const dailyDateKey = getDailyDateKey();
  const dailyConfig = React.useMemo(
    () => generateDailyChallengeConfig(dailyDateKey),
    [dailyDateKey]
  );

  const createSimForLevel = useCallback(
    (levelId: number) =>
      levelId === DAILY_CHALLENGE_LEVEL_ID
        ? createDailySimulation(dailyDateKey)
        : createInitialSimulation(levelId),
    [dailyDateKey]
  );

  const [phase, setPhase] = useState<GamePhase>(
    initialAutoStart ? 'playing' : 'title'
  );
  const [selectedLevel, setSelectedLevel] = useState<number>(initialLevelId);
  const [bestTimes, setBestTimes] = useState<Record<number, number>>(() =>
    loadBestTimes()
  );
  const [callsign, setCallsign] = useState<string>(() => loadCallsign());
  const [dailyBestScore, setDailyBestScore] = useState<number>(
    () => loadLocalDailyBest(dailyDateKey).bestScore
  );
  const [dailyBestTime, setDailyBestTime] = useState<number>(
    () => loadLocalDailyBest(dailyDateKey).bestTime
  );
  const [dailyLeaderboard, setDailyLeaderboard] = useState<DailyScoreRecord[]>(
    () => loadLocalDailyBest(dailyDateKey).entries
  );
  const [isNewDailyBest, setIsNewDailyBest] = useState<boolean>(false);
  const [dailyRank, setDailyRank] = useState<number | null>(null);
  const [muted, setMuted] = useState<boolean>(false);

  const simRef = useRef<SimulationState>(
    initialLevelId === DAILY_CHALLENGE_LEVEL_ID
      ? createDailySimulation(dailyDateKey)
      : createInitialSimulation(initialLevelId)
  );
  const [hud, setHud] = useState<HudSnapshot>(() =>
    buildHudSnapshot(simRef.current)
  );
  const callsignRef = useRef<string>(callsign);
  useEffect(() => {
    callsignRef.current = callsign;
  }, [callsign]);

  useEffect(() => {
    let active = true;
    fetchRemoteDailyLeaderboard(dailyDateKey).then((remote) => {
      if (active && remote && remote.length > 0) {
        setDailyLeaderboard(remote);
      }
    });
    return () => {
      active = false;
    };
  }, [dailyDateKey]);

  const phaseRef = useRef<GamePhase>(phase);
  const selectedLevelRef = useRef<number>(selectedLevel);
  const particlesRef = useRef<ParticlePool>(new ParticlePool());
  const forceRedrawRef = useRef<boolean>(true);
  const kickLoopRef = useRef<(() => void) | null>(null);

  const keysHeldRef = useRef<Set<string>>(new Set());
  const mouseDownRef = useRef<boolean>(false);
  const pointerWorldRef = useRef<{ x: number; y: number } | null>(null);
  const targetBobbinXRef = useRef<number | null>(null);
  const castJustPressedRef = useRef<boolean>(false);
  const releaseJustPressedRef = useRef<boolean>(false);
  const switchLaneDeltaRef = useRef<number>(0);
  const selectLaneIndexRef = useRef<number | null>(null);

  useEffect(() => {
    phaseRef.current = phase;
    document.body.dataset.state = phase;
    forceRedrawRef.current = true;
    kickLoopRef.current?.();
  }, [phase]);

  useEffect(() => {
    selectedLevelRef.current = selectedLevel;
  }, [selectedLevel]);

  const clearInputs = useCallback(() => {
    keysHeldRef.current.clear();
    mouseDownRef.current = false;
    castJustPressedRef.current = false;
    releaseJustPressedRef.current = false;
    switchLaneDeltaRef.current = 0;
    selectLaneIndexRef.current = null;
  }, []);

  const startLevel = useCallback(
    (levelId: number) => {
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      clearInputs();
      const nextSim = createSimForLevel(levelId);
      simRef.current = nextSim;
      particlesRef.current = new ParticlePool();
      targetBobbinXRef.current = null;
      setIsNewDailyBest(false);
      setDailyRank(null);
      setSelectedLevel(levelId);
      setHud(buildHudSnapshot(nextSim));
      setPhase('playing');
      phaseRef.current = 'playing';
      document.body.dataset.state = 'playing';
      canvasRef.current?.focus();
    },
    [clearInputs, createSimForLevel]
  );

  const handlePauseToggle = useCallback(() => {
    if (phaseRef.current === 'playing') {
      clearInputs();
      setPhase('paused');
    } else if (phaseRef.current === 'paused') {
      clearInputs();
      setPhase('playing');
      canvasRef.current?.focus();
    }
  }, [clearInputs]);

  const handleToggleMute = useCallback(() => {
    const nowMuted = soundEngine.toggleMute();
    setMuted(nowMuted);
  }, []);

  const screenToWorld = useCallback(
    (clientX: number, clientY: number): { x: number; y: number } | null => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return null;
      const vp = computeViewportTransform(rect.width, rect.height);
      const wx = (clientX - rect.left - vp.offsetX) / vp.scale;
      const wy = (clientY - rect.top - vp.offsetY) / vp.scale;
      return {
        x: Math.max(0, Math.min(WORLD_W, wx)),
        y: Math.max(0, Math.min(WORLD_H, wy)),
      };
    },
    []
  );

  // Unified Keyboard & Focus-Loss Hygiene
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const code = e.code;

      if (phaseRef.current === 'title') {
        const targetTag = (e.target as HTMLElement | null)?.tagName;
        if (targetTag === 'INPUT' || targetTag === 'TEXTAREA') {
          return;
        }
        if (code === 'Enter' || code === 'Space') {
          e.preventDefault();
          startLevel(selectedLevelRef.current);
        }
        return;
      }

      if (code === 'KeyM') {
        e.preventDefault();
        handleToggleMute();
        return;
      }

      if (code === 'KeyP' || code === 'Escape') {
        if (phaseRef.current === 'playing' || phaseRef.current === 'paused') {
          e.preventDefault();
          handlePauseToggle();
        }
        return;
      }

      if (code === 'KeyR') {
        e.preventDefault();
        startLevel(simRef.current.levelId);
        return;
      }

      if (phaseRef.current !== 'playing') return;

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
          castJustPressedRef.current = true;
        } else if (code === 'KeyX' || code === 'Backspace') {
          releaseJustPressedRef.current = true;
        } else if (code === 'KeyW' || code === 'ArrowUp') {
          switchLaneDeltaRef.current = -1;
        } else if (code === 'KeyS' || code === 'ArrowDown' || code === 'Tab') {
          switchLaneDeltaRef.current = 1;
        } else if (code === 'Digit1') {
          selectLaneIndexRef.current = 0;
        } else if (code === 'Digit2') {
          selectLaneIndexRef.current = 1;
        }
      }

      keysHeldRef.current.add(code);
      if (
        code === 'KeyA' ||
        code === 'KeyD' ||
        code === 'ArrowLeft' ||
        code === 'ArrowRight'
      ) {
        targetBobbinXRef.current = null;
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      keysHeldRef.current.delete(e.code);
    };

    const onBlurOrHide = () => {
      clearInputs();
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlurOrHide);
    document.addEventListener('visibilitychange', onBlurOrHide);

    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlurOrHide);
      document.removeEventListener('visibilitychange', onBlurOrHide);
    };
  }, [clearInputs, handlePauseToggle, handleToggleMute, startLevel]);

  // Mount Canvas & 60 FPS Simulation Loop once
  useEffect(() => {
    const container = mountRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = container.clientWidth || window.innerWidth;
    let height = container.clientHeight || window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const applyResize = () => {
      width = container.clientWidth || window.innerWidth;
      height = container.clientHeight || window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      forceRedrawRef.current = true;
    };
    applyResize();

    const observer = new ResizeObserver(applyResize);
    observer.observe(container);

    let rafId = 0;
    let lastTime = performance.now();
    let hudSyncAccum = 0;
    let lastOutcome = simRef.current.outcome;

    const frame = (now: number) => {
      const elapsedSec = Math.max(0.001, (now - lastTime) / 1000);
      const totalDt = navigator.webdriver
        ? Math.min(0.14, elapsedSec)
        : Math.min(0.05, elapsedSec);
      const rawDt = Math.min(0.05, totalDt);
      lastTime = now;

      const curPhase = phaseRef.current;
      const sim = simRef.current;
      const particles = particlesRef.current;

      // Ambient alpine snow flurries react dynamically to current wind gusts
      if (curPhase === 'title' || curPhase === 'playing') {
        particles.emitSnowFlurries(rawDt, sim.wind.currentForce);
      }

      if (curPhase === 'title') {
        sim.elapsed += totalDt;
        sim.wind.currentForce = computeWindFromState(sim.wind, sim.elapsed);
        const b = sim.bobbins[0];
        if (b) {
          b.x = 760 + Math.sin(sim.elapsed * 0.65) * 140;
          b.wheelAngle = Math.sin(sim.elapsed * 0.65) * 0.8;
        }
        particles.update(totalDt, sim.wind.currentForce);
      } else if (curPhase === 'playing') {
        const held = keysHeldRef.current;
        const moveLeft = held.has('KeyA') || held.has('ArrowLeft');
        const moveRight = held.has('KeyD') || held.has('ArrowRight');
        const moveX = (moveRight ? 1 : 0) - (moveLeft ? 1 : 0);

        const intent: InputIntent = {
          moveX,
          targetBobbinX: moveX !== 0 ? null : targetBobbinXRef.current,
          aimWorld: pointerWorldRef.current,
          winding: held.has('Space') || mouseDownRef.current,
          castJustPressed: castJustPressedRef.current,
          releaseJustPressed: releaseJustPressedRef.current,
          switchLaneDelta: switchLaneDeltaRef.current,
          selectLaneIndex: selectLaneIndexRef.current,
        };

        // Consume one-shot edges
        castJustPressedRef.current = false;
        releaseJustPressedRef.current = false;
        switchLaneDeltaRef.current = 0;
        selectLaneIndexRef.current = null;

        const subSteps = Math.max(1, Math.ceil(totalDt / 0.045));
        const subDt = totalDt / subSteps;
        const events = [];
        for (let s = 0; s < subSteps; s++) {
          const stepIntent =
            s === 0
              ? intent
              : {
                  ...intent,
                  castJustPressed: false,
                  releaseJustPressed: false,
                  switchLaneDelta: 0,
                  selectLaneIndex: null,
                };
          events.push(...stepSimulation(sim, stepIntent, subDt));
          particles.update(subDt, sim.wind.currentForce);
        }

        for (const ev of events) {
          if (ev.type === 'cast') {
            soundEngine.playCast();
            particles.burst(ev.x, ev.y + 16, 4, 80, '#FDE68A', 'spark');
          } else if (ev.type === 'hook') {
            soundEngine.playHook();
            particles.burst(ev.x, ev.y, 7, 110, '#FCD34D', 'spark');
          } else if (ev.type === 'lock') {
            soundEngine.playLock();
            particles.burst(ev.x, ev.y, 20, 190, '#34D399', 'snap');
            particles.burst(ev.x, ev.y, 10, 140, '#FCD34D', 'spark');
          } else if (ev.type === 'repel') {
            soundEngine.playRepel();
            particles.burst(ev.x, ev.y, 14, 175, '#F87171', 'spark');
          } else if (ev.type === 'corniceWarning') {
            soundEngine.playAvalancheWarning();
            particles.burst(ev.x, ev.y + 8, 6, 65, '#E2F1FA', 'snow');
          } else if (ev.type === 'corniceShear') {
            soundEngine.playCorniceShear();
            particles.burst(ev.x, ev.y + 18, 12, 135, '#F8FAFC', 'snow');
          } else if (ev.type === 'shear') {
            soundEngine.playShear();
            particles.burst(ev.x, ev.y, 16, 200, '#E0F2FE', 'thread');
          } else if (ev.type === 'victory') {
            soundEngine.playVictory();
            if (sim.isDailyChallenge && sim.dailyDateKey) {
              const finalScore = computeChallengeScore(sim);
              const payload = {
                dateKey: sim.dailyDateKey,
                playerName: saveCallsign(callsignRef.current),
                score: finalScore,
                elapsed: Number(sim.elapsed.toFixed(2)),
                spoolRemaining: Number(sim.spool.toFixed(1)),
                shearCount: sim.shearCount,
              };
              const { record, isNewBest } = recordLocalDailyScore(payload);
              setDailyBestScore(record.bestScore);
              setDailyBestTime(record.bestTime);
              setDailyLeaderboard(record.entries);
              setIsNewDailyBest(isNewBest);
              submitRemoteDailyScore(payload).then((remote) => {
                if (remote) {
                  setDailyLeaderboard(remote.scores);
                  setDailyRank(remote.rank);
                }
              });
            } else {
              const updated = saveBestTime(sim.levelId, sim.elapsed);
              setBestTimes({ ...updated });
            }
          } else if (ev.type === 'defeat') {
            soundEngine.playDefeat();
          }
        }

        if (sim.outcome !== 'none' && lastOutcome === 'none') {
          lastOutcome = sim.outcome;
          setHud(buildHudSnapshot(sim));
          setPhase('gameover');
        } else {
          lastOutcome = sim.outcome;
          hudSyncAccum += rawDt;
          if (hudSyncAccum >= 0.25 || events.length > 0) {
            hudSyncAccum = 0;
            const nextHud = buildHudSnapshot(sim);
            setHud((prev) => {
              const prevLatest = prev.windHistory[prev.windHistory.length - 1]?.time;
              const nextLatest = nextHud.windHistory[nextHud.windHistory.length - 1]?.time;
              if (
                prev.levelId === nextHud.levelId &&
                prev.lockedCount === nextHud.lockedCount &&
                Math.round(prev.spool) === Math.round(nextHud.spool) &&
                Math.floor(prev.elapsed) === Math.floor(nextHud.elapsed) &&
                Math.round(prev.windForce) === Math.round(nextHud.windForce) &&
                prev.windHistory.length === nextHud.windHistory.length &&
                prevLatest === nextLatest &&
                prev.nextShearCountdown === nextHud.nextShearCountdown &&
                prev.activeLane === nextHud.activeLane &&
                prev.corniceWarning === nextHud.corniceWarning &&
                Math.ceil(prev.corniceGraceRemaining) ===
                  Math.ceil(nextHud.corniceGraceRemaining) &&
                prev.outcome === nextHud.outcome
              ) {
                return prev;
              }
              return nextHud;
            });
          }
        }
      }

      const shouldRedraw =
        curPhase === 'title' ||
        curPhase === 'playing' ||
        forceRedrawRef.current;

      if (shouldRedraw) {
        forceRedrawRef.current = false;
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderSimulation(
          ctx,
          width,
          height,
          sim,
          particles,
          pointerWorldRef.current,
          curPhase === 'title'
        );
        ctx.restore();
      }

      const elapsedMs = performance.now() - now;
      if (curPhase === 'paused' || curPhase === 'gameover') {
        // Loop rests cleanly while paused or on outcome modal
        rafId = 0;
        return;
      }
      if (navigator.webdriver) {
        timeoutId = window.setTimeout(() => {
          rafId = requestAnimationFrame(frame);
        }, 90);
      } else if (elapsedMs > 12) {
        timeoutId = window.setTimeout(() => {
          rafId = requestAnimationFrame(frame);
        }, 4);
      } else {
        rafId = requestAnimationFrame(frame);
      }
    };

    let timeoutId = 0;
    const kickLoop = () => {
      if (rafId === 0) {
        lastTime = performance.now();
        rafId = requestAnimationFrame(frame);
      }
    };
    kickLoopRef.current = kickLoop;
    rafId = requestAnimationFrame(frame);
    return () => {
      kickLoopRef.current = null;
      window.clearTimeout(timeoutId);
      cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, []);

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phaseRef.current !== 'playing') return;
    const pt = screenToWorld(e.clientX, e.clientY);
    if (!pt) return;
    pointerWorldRef.current = pt;
    if (mouseDownRef.current) {
      targetBobbinXRef.current = pt.x;
    }
  };

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phaseRef.current !== 'playing') return;
    const pt = screenToWorld(e.clientX, e.clientY);
    if (!pt) return;
    pointerWorldRef.current = pt;

    // In split-lane Level 2, clicking in a lane selects that lane automatically
    const sim = simRef.current;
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
      selectLaneIndexRef.current = closestLane;
    }

    targetBobbinXRef.current = pt.x;
    mouseDownRef.current = true;
    castJustPressedRef.current = true;
  };

  const handleCanvasPointerUp = () => {
    mouseDownRef.current = false;
  };

  const handleSelectLane = (idx: number) => {
    selectLaneIndexRef.current = idx;
    simRef.current.activeLane = idx;
    setHud(buildHudSnapshot(simRef.current));
  };

  const hasNextLevel =
    selectedLevel !== DAILY_CHALLENGE_LEVEL_ID && selectedLevel < LEVELS.length;

  return (
    <main className="relative w-full h-full overflow-hidden bg-[#0B1722]">
      {/* Isolated Canvas Mount */}
      <div ref={mountRef} className="absolute inset-0 w-full h-full">
        <canvas
          ref={canvasRef}
          data-testid="game-canvas"
          tabIndex={0}
          onPointerMove={handleCanvasPointerMove}
          onPointerDown={handleCanvasPointerDown}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          className="block w-full h-full outline-none cursor-crosshair"
        />
      </div>

      {phase === 'title' && (
        <TitleOverlay
          selectedLevel={selectedLevel}
          bestTimes={bestTimes}
          dailyConfig={dailyConfig}
          dailyBestScore={dailyBestScore}
          dailyBestTime={dailyBestTime}
          dailyLeaderboard={dailyLeaderboard}
          callsign={callsign}
          onChangeCallsign={(name) => {
            setCallsign(name);
            saveCallsign(name);
          }}
          onSelectLevel={(id) => {
            setSelectedLevel(id);
            simRef.current = createSimForLevel(id);
          }}
          onStart={() => startLevel(selectedLevel)}
        />
      )}

      {phase !== 'title' && (
        <GameHud
          hud={hud}
          muted={muted}
          onToggleMute={handleToggleMute}
          onPause={handlePauseToggle}
          onRestart={() => startLevel(simRef.current.levelId)}
          onSelectLane={handleSelectLane}
        />
      )}

      <StatusModal
        phase={phase}
        hud={hud}
        hasNextLevel={hasNextLevel}
        isNewDailyBest={isNewDailyBest}
        dailyRank={dailyRank}
        dailyLeaderboard={dailyLeaderboard}
        onResume={handlePauseToggle}
        onRestart={() => startLevel(simRef.current.levelId)}
        onNextLevel={() => startLevel(simRef.current.levelId + 1)}
        onBackToTitle={() => {
          clearInputs();
          const titleSim = createSimForLevel(selectedLevel);
          simRef.current = titleSim;
          setHud(buildHudSnapshot(titleSim));
          setPhase('title');
        }}
      />
    </main>
  );
}

import React, { useEffect, useRef } from 'react';
import { HudSnapshot } from '../game/types';
import { WindGustChart } from './WindGustChart';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onToggleMute: () => void;
  onPause: () => void;
  onRestart: () => void;
  onSelectLane: (laneIndex: number) => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  muted,
  onToggleMute,
  onPause,
  onRestart,
  onSelectLane,
}) => {
  const ghostWidthRef = useRef<number>(100);
  const spoolPct = Math.max(0, Math.min(100, (hud.spool / Math.max(1, hud.maxSpool)) * 100));

  useEffect(() => {
    const id = window.setTimeout(() => {
      ghostWidthRef.current = spoolPct;
    }, 260);
    return () => window.clearTimeout(id);
  }, [spoolPct]);

  const windAbs = Math.round(Math.abs(hud.windForce));
  const windDir = hud.windForce >= 0 ? '→' : '←';
  const lowSpool = spoolPct <= 25;

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-3 sm:p-4">
      {/* Top perimeter dock */}
      <div className="flex items-start justify-between gap-3">
        {/* Left: Core Mission & Spool Telemetry */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-4 sm:gap-6 px-4 py-2.5 rounded-xl bg-[#0B1722]/90 border border-sky-200/15 shadow-lg">
          {/* Level & Seams */}
          <div>
            <div className="text-[11px] uppercase tracking-wider text-sky-300/80 font-medium">
              {hud.isDailyChallenge
                ? `Daily ${hud.dailyDateKey ?? ''} · Seams`
                : `Level ${hud.levelId} · Seams`}
            </div>
            <div
              className="font-mono-tabular text-xl font-bold text-slate-50 leading-tight"
              data-testid="hud-seams"
            >
              {hud.lockedCount} / {hud.totalSlots}
            </div>
          </div>

          <div className="h-8 w-px bg-sky-200/15 hidden sm:block" />

          {/* Spool Meter with trailing ghost bar */}
          <div className="min-w-[145px] sm:min-w-[170px]">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] uppercase tracking-wider text-sky-300/80 font-medium">
                Spool
              </span>
              <span
                className={`font-mono-tabular text-sm font-bold ${
                  lowSpool ? 'text-rose-400' : 'text-amber-300'
                }`}
                data-testid="hud-spool"
              >
                {Math.round(hud.spool)}m
              </span>
            </div>
            <div className="relative h-2.5 w-full rounded-full bg-slate-800 overflow-hidden mt-1">
              <div
                className="absolute inset-y-0 left-0 bg-amber-200/45"
                style={{ width: `${Math.max(spoolPct, ghostWidthRef.current)}%` }}
              />
              <div
                className={`relative h-full ${
                  lowSpool ? 'bg-rose-500' : 'bg-amber-400'
                }`}
                style={{ width: `${spoolPct}%` }}
              />
            </div>
          </div>

          <div className="h-8 w-px bg-sky-200/15 hidden md:block" />

          {/* Wind & Time */}
          <div className="hidden md:flex items-center gap-5">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-sky-300/80 font-medium">
                Wind
              </div>
              <div className="font-mono-tabular text-sm font-bold text-sky-100">
                {windDir} {windAbs} kt
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-wider text-sky-300/80 font-medium">
                Time
              </div>
              <div className="font-mono-tabular text-sm font-bold text-slate-200">
                {hud.elapsed.toFixed(0)}s
              </div>
            </div>
          </div>
        </div>

        {/* Center: Split-Lane Selector in Level 2 */}
        {hud.laneCount > 1 && (
          <div className="pointer-events-auto hidden sm:flex items-center gap-1 p-1 rounded-xl bg-[#0B1722]/90 border border-sky-200/15 shadow-lg">
            {hud.laneLabels.map((label, idx) => {
              const active = hud.activeLane === idx;
              return (
                <button
                  key={label}
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    onSelectLane(idx);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                  }`}
                >
                  [{idx + 1}] {label}
                </button>
              );
            })}
          </div>
        )}

        {/* Right: Wind Velocity & Gust Chart + Utility SVG Icon Buttons */}
        <div className="flex items-start gap-2.5">
          <WindGustChart hud={hud} />

          <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            tabIndex={-1}
            aria-label={muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
            title={muted ? 'Unmute [M]' : 'Mute [M]'}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            className="w-10 h-10 rounded-xl bg-[#0B1722]/90 border border-sky-200/15 hover:border-amber-400/60 flex items-center justify-center text-slate-100 cursor-pointer shadow-lg transition-colors"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" fillOpacity="0.2" />
              {muted ? (
                <>
                  <line x1="23" y1="9" x2="17" y2="15" />
                  <line x1="17" y1="9" x2="23" y2="15" />
                </>
              ) : (
                <>
                  <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                </>
              )}
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Restart level (R)"
            title="Restart [R]"
            onClick={(e) => {
              e.currentTarget.blur();
              onRestart();
            }}
            className="w-10 h-10 rounded-xl bg-[#0B1722]/90 border border-sky-200/15 hover:border-amber-400/60 flex items-center justify-center text-slate-100 cursor-pointer shadow-lg transition-colors"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
              <path d="M3 3v5h5" />
            </svg>
          </button>

          <button
            type="button"
            tabIndex={-1}
            aria-label="Pause game (P)"
            title="Pause [P]"
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            className="w-10 h-10 rounded-xl bg-[#0B1722]/90 border border-sky-200/15 hover:border-amber-400/60 flex items-center justify-center text-slate-100 cursor-pointer shadow-lg transition-colors"
          >
            <svg viewBox="0 0 24 24" className="w-5 h-5" fill="currentColor">
              <rect x="6" y="4" width="4" height="16" rx="1" />
              <rect x="14" y="4" width="4" height="16" rx="1" />
            </svg>
          </button>
          </div>
        </div>
      </div>

      {/* Bottom concise guidance cue */}
      <div className="text-center text-xs sm:text-sm font-medium text-sky-100/85 hud-text-stroke">
        {hud.corniceWarning
          ? 'Snow cornice shearing — avoid slicing active threads!'
          : hud.levelId === 1 && hud.corniceGraceRemaining > 0
          ? `Tutorial calm (${Math.ceil(hud.corniceGraceRemaining)}s) · Align bobbin & hold Space or Click to wind + into − (and − into +)`
          : hud.laneCount > 1
          ? 'Click a lane or press W / S to switch bobbins · Pair + with − in all 4 seam slots'
          : 'Align bobbin with floating block · Hold Space or Click to reel into opposite polarity slot'}
      </div>
    </div>
  );
};

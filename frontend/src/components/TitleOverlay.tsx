import React from 'react';
import {
  DAILY_CHALLENGE_LEVEL_ID,
} from '../game/dailyChallenge';
import { DailyScoreRecord } from '../game/dailyLeaderboard';
import { LEVELS } from '../game/levels';
import { LevelConfig } from '../game/types';

interface TitleOverlayProps {
  selectedLevel: number;
  bestTimes: Record<number, number>;
  dailyConfig: LevelConfig;
  dailyBestScore: number;
  dailyBestTime: number;
  dailyLeaderboard: DailyScoreRecord[];
  callsign: string;
  onChangeCallsign: (name: string) => void;
  onSelectLevel: (levelId: number) => void;
  onStart: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  selectedLevel,
  bestTimes,
  dailyConfig,
  dailyBestScore,
  dailyBestTime,
  dailyLeaderboard,
  callsign,
  onChangeCallsign,
  onSelectLevel,
  onStart,
}) => {
  const isDailySelected = selectedLevel === DAILY_CHALLENGE_LEVEL_ID;
  const startLabel = isDailySelected
    ? 'Start Daily Run'
    : `Start Level ${selectedLevel}`;

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-5 md:p-8 pointer-events-none overflow-y-auto">
      {/* Upper negative-space title lockup & primary controls */}
      <div className="max-w-2xl pointer-events-auto rounded-2xl bg-[#0B1722]/92 border border-sky-200/15 p-5 md:p-6 shadow-2xl">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          {/* Bespoke inline SVG crest & lockup */}
          <div className="flex items-center gap-3.5">
            <svg
              viewBox="0 0 64 64"
              className="w-12 h-12 shrink-0"
              aria-hidden="true"
            >
              <rect
                x="4"
                y="4"
                width="56"
                height="56"
                rx="14"
                fill="#102538"
                stroke="#38BDF8"
                strokeOpacity="0.45"
                strokeWidth="2"
              />
              <path
                d="M16 44 L32 22 L48 44 M16 22 L32 44 L48 22"
                fill="none"
                stroke="#FCD34D"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <circle
                cx="32"
                cy="32"
                r="11"
                fill="#D99B38"
                stroke="#FEF3C7"
                strokeWidth="2"
              />
              <circle cx="32" cy="32" r="3.5" fill="#0B1722" />
              <circle cx="15" cy="32" r="5" fill="#EA6A3B" />
              <circle cx="49" cy="32" r="5" fill="#22A7E8" />
            </svg>
            <div>
              <h1 className="font-display text-2xl md:text-3xl font-extrabold tracking-tight text-slate-50 leading-none">
                Crevasse Seam
              </h1>
              <p className="text-xs md:text-sm text-sky-200/80 mt-1">
                Wind tensioned thread &amp; pair opposite polarities (+ / −) before spools empty
              </p>
            </div>
          </div>

          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="px-6 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 active:translate-y-px text-slate-950 font-display font-bold text-sm md:text-base tracking-tight transition-colors cursor-pointer shadow-lg whitespace-nowrap shrink-0"
          >
            {startLabel}
          </button>
        </div>

        {/* Standard campaign levels */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-4">
          {LEVELS.map((lvl) => {
            const active = selectedLevel === lvl.id;
            const best = bestTimes[lvl.id];
            return (
              <button
                key={lvl.id}
                type="button"
                onClick={() => onSelectLevel(lvl.id)}
                className={`text-left px-3.5 py-2.5 rounded-xl border transition-colors cursor-pointer ${
                  active
                    ? 'bg-sky-950/90 border-amber-400 text-slate-50'
                    : 'bg-slate-900/75 border-slate-700/70 text-slate-300 hover:border-sky-400/50 hover:text-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display font-bold text-sm whitespace-nowrap">
                    Level {lvl.id}
                  </span>
                  {best !== undefined && (
                    <span className="font-mono-tabular text-xs text-emerald-300 whitespace-nowrap">
                      Best {best.toFixed(1)}s
                    </span>
                  )}
                </div>
                <div className="text-xs font-medium text-sky-200/90 mt-0.5 truncate">
                  {lvl.name}
                </div>
              </button>
            );
          })}
        </div>

        {/* Seeded Daily Challenge Card */}
        <div
          role="button"
          tabIndex={0}
          data-daily="true"
          onClick={() => onSelectLevel(DAILY_CHALLENGE_LEVEL_ID)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              onSelectLevel(DAILY_CHALLENGE_LEVEL_ID);
            }
          }}
          className={`mt-2.5 rounded-xl border p-3.5 transition-colors cursor-pointer ${
            isDailySelected
              ? 'bg-sky-950/90 border-amber-400 text-slate-50'
              : 'bg-slate-900/75 border-slate-700/70 text-slate-300 hover:border-sky-400/50 hover:text-white'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-display font-bold text-sm text-amber-300">
                Daily Challenge
              </span>
              <span className="font-mono-tabular text-[11px] px-1.5 py-0.5 rounded bg-sky-900/80 border border-sky-400/30 text-sky-200">
                {dailyConfig.dailyDateKey} · {dailyConfig.dailySeedCode}
              </span>
            </div>
            <div className="flex items-center gap-3 font-mono-tabular text-xs">
              {dailyBestScore > 0 ? (
                <>
                  <span className="text-emerald-300 font-semibold">
                    High {dailyBestScore} pts
                  </span>
                  {dailyBestTime > 0 && (
                    <span className="text-sky-200/80">
                      {dailyBestTime.toFixed(1)}s
                    </span>
                  )}
                </>
              ) : (
                <span className="text-slate-400">Unclaimed today</span>
              )}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mt-1.5">
            <div className="text-xs text-sky-200/90">
              <span className="font-semibold text-slate-100">{dailyConfig.name}</span>
              {' · '}Randomized wind gusts &amp; seeded dual-lane icefield
            </div>

            <label
              className="flex items-center gap-1.5 text-[11px] text-slate-300 shrink-0"
              onClick={(e) => e.stopPropagation()}
            >
              <span>Callsign</span>
              <input
                type="text"
                maxLength={24}
                value={callsign}
                onChange={(e) => onChangeCallsign(e.target.value)}
                onClick={(e) => e.stopPropagation()}
                placeholder="Alpine Climber"
                className="w-28 px-2 py-0.5 rounded bg-[#091521] border border-sky-300/25 text-slate-100 text-xs focus:outline-none focus:border-amber-400"
              />
            </label>
          </div>

          {dailyLeaderboard.length > 0 && (
            <div className="mt-2.5 pt-2 border-t border-sky-200/10 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
              <span className="uppercase tracking-wider text-sky-300/75 font-semibold">
                Top Runs:
              </span>
              {dailyLeaderboard.slice(0, 3).map((entry, idx) => (
                <span
                  key={entry.id}
                  className="font-mono-tabular text-slate-200"
                >
                  #{idx + 1} {entry.playerName}{' '}
                  <span className="text-amber-300 font-semibold">
                    {entry.score}
                  </span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Flat borderless inline control hint at bottom safe margin */}
      <div className="text-center text-xs md:text-sm text-sky-100/75 hud-text-stroke pt-2">
        A / D or Mouse Align Bobbin · Space or Click Cast &amp; Wind · W / S Switch Lane · R Restart · P Pause
      </div>
    </div>
  );
};

import React from 'react';
import { LEVELS } from '../game/levels';

interface TitleOverlayProps {
  selectedLevel: number;
  bestTimes: Record<number, number>;
  onSelectLevel: (levelId: number) => void;
  onStart: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  selectedLevel,
  bestTimes,
  onSelectLevel,
  onStart,
}) => {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-5 md:p-8 pointer-events-none">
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
            Start Level {selectedLevel}
          </button>
        </div>

        {/* Two playable level options */}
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
      </div>

      {/* Flat borderless inline control hint at bottom safe margin */}
      <div className="text-center text-xs md:text-sm text-sky-100/75 hud-text-stroke">
        A / D or Mouse Align Bobbin · Space or Click Cast &amp; Wind · W / S Switch Lane · R Restart · P Pause
      </div>
    </div>
  );
};

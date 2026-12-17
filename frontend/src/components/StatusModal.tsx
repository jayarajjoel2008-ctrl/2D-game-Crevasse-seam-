import React from 'react';
import { GamePhase, HudSnapshot } from '../game/types';

interface StatusModalProps {
  phase: GamePhase;
  hud: HudSnapshot;
  hasNextLevel: boolean;
  onResume: () => void;
  onRestart: () => void;
  onNextLevel: () => void;
  onBackToTitle: () => void;
}

export const StatusModal: React.FC<StatusModalProps> = ({
  phase,
  hud,
  hasNextLevel,
  onResume,
  onRestart,
  onNextLevel,
  onBackToTitle,
}) => {
  if (phase !== 'paused' && phase !== 'gameover') {
    return null;
  }

  const isVictory = phase === 'gameover' && hud.outcome === 'victory';
  const isDefeat = phase === 'gameover' && hud.outcome === 'defeat';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#071019]/75">
      <div className="w-full max-w-md rounded-2xl bg-[#0D1E2E] border border-sky-200/20 p-6 sm:p-7 shadow-2xl">
        <div className="text-xs font-semibold uppercase tracking-wider text-sky-300/80 mb-1">
          Level {hud.levelId} · {hud.levelName}
        </div>
        <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-50">
          {phase === 'paused'
            ? 'Expedition Paused'
            : isVictory
            ? 'Icefield Bridged'
            : 'Spools Emptied'}
        </h2>
        <p className="text-sm text-slate-300 mt-1.5">
          {phase === 'paused'
            ? 'Thread tension held steady. Resume whenever ready.'
            : hud.outcomeReason}
        </p>

        {/* Mastery / Progress Metrics */}
        <div className="grid grid-cols-3 gap-2.5 my-5">
          <div className="rounded-xl bg-[#091521] border border-sky-200/10 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Seams
            </div>
            <div className="font-mono-tabular text-lg font-bold text-slate-50 mt-0.5">
              {hud.lockedCount}/{hud.totalSlots}
            </div>
          </div>

          <div className="rounded-xl bg-[#091521] border border-sky-200/10 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              {isDefeat ? 'Shears' : 'Spool Left'}
            </div>
            <div
              className={`font-mono-tabular text-lg font-bold mt-0.5 ${
                isVictory ? 'text-emerald-300' : 'text-amber-300'
              }`}
            >
              {isDefeat ? hud.shearCount : `${Math.round(hud.spool)}m`}
            </div>
          </div>

          <div className="rounded-xl bg-[#091521] border border-sky-200/10 p-3">
            <div className="text-[11px] uppercase tracking-wider text-slate-400">
              Time
            </div>
            <div className="font-mono-tabular text-lg font-bold text-slate-50 mt-0.5">
              {hud.elapsed.toFixed(1)}s
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-2.5">
          {phase === 'paused' && (
            <button
              type="button"
              onClick={onResume}
              className="flex-1 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm cursor-pointer transition-colors"
            >
              Resume
            </button>
          )}

          {isVictory && hasNextLevel && (
            <button
              type="button"
              data-start="true"
              onClick={onNextLevel}
              className="flex-1 px-5 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 text-slate-950 font-display font-bold text-sm cursor-pointer transition-colors"
            >
              Next Level
            </button>
          )}

          {(isDefeat || (isVictory && !hasNextLevel)) && (
            <button
              type="button"
              data-start="true"
              onClick={onRestart}
              className="flex-1 px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-display font-bold text-sm cursor-pointer transition-colors"
            >
              {isVictory ? 'Play Again' : 'Try Again'}
            </button>
          )}

          {(phase === 'paused' || (isVictory && hasNextLevel)) && (
            <button
              type="button"
              onClick={onRestart}
              className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 font-semibold text-sm cursor-pointer transition-colors"
            >
              Restart
            </button>
          )}

          <button
            type="button"
            onClick={onBackToTitle}
            className="px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 font-semibold text-sm cursor-pointer transition-colors"
          >
            Title
          </button>
        </div>
      </div>
    </div>
  );
};

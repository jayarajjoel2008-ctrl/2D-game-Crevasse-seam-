import React from 'react';
import { DailyScoreRecord } from '../game/dailyLeaderboard';
import { GamePhase, HudSnapshot } from '../game/types';

interface StatusModalProps {
  phase: GamePhase;
  hud: HudSnapshot;
  hasNextLevel: boolean;
  isNewDailyBest: boolean;
  dailyRank: number | null;
  dailyLeaderboard: DailyScoreRecord[];
  onResume: () => void;
  onRestart: () => void;
  onNextLevel: () => void;
  onBackToTitle: () => void;
}

export const StatusModal: React.FC<StatusModalProps> = ({
  phase,
  hud,
  hasNextLevel,
  isNewDailyBest,
  dailyRank,
  dailyLeaderboard,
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
        <div className="flex items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wider text-sky-300/80 mb-1">
          <span>
            {hud.isDailyChallenge
              ? `Daily ${hud.dailyDateKey ?? ''} · ${hud.levelName}`
              : `Level ${hud.levelId} · ${hud.levelName}`}
          </span>
          {hud.isDailyChallenge && hud.dailySeedCode && (
            <span className="font-mono-tabular text-[10px] px-1.5 py-0.5 rounded bg-sky-950 border border-sky-400/30 text-sky-200">
              {hud.dailySeedCode}
            </span>
          )}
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

        {/* Competitive Daily Challenge Score Banner */}
        {hud.isDailyChallenge && phase === 'gameover' && (
          <div className="mt-4 rounded-xl bg-[#091521] border border-amber-400/30 px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] uppercase tracking-wider text-amber-300/80 font-semibold">
                Daily Challenge Score
              </div>
              <div
                className="font-mono-tabular text-2xl font-extrabold text-amber-300 leading-tight"
                data-testid="daily-score"
              >
                {hud.score} pts
              </div>
            </div>
            <div className="text-right">
              {isNewDailyBest && isVictory && (
                <div className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/40">
                  New Daily Record
                </div>
              )}
              {dailyRank !== null && isVictory && (
                <div className="text-xs font-mono-tabular text-sky-200 mt-1">
                  Board Rank #{dailyRank}
                </div>
              )}
            </div>
          </div>
        )}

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

        {/* Daily Leaderboard Standings */}
        {hud.isDailyChallenge && phase === 'gameover' && dailyLeaderboard.length > 0 && (
          <div className="mb-5 rounded-xl bg-[#091521] border border-sky-200/10 p-3">
            <div className="text-[10px] uppercase tracking-wider text-sky-300/80 font-semibold mb-1.5">
              Daily High Scores ({hud.dailyDateKey})
            </div>
            <div className="space-y-1">
              {dailyLeaderboard.slice(0, 4).map((entry, idx) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between text-xs font-mono-tabular"
                >
                  <span className="text-slate-200 truncate">
                    #{idx + 1} {entry.playerName}
                  </span>
                  <span className="text-amber-300 font-semibold shrink-0 ml-2">
                    {entry.score} pts · {entry.elapsed.toFixed(1)}s
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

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

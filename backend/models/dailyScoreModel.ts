export interface DailyScoreEntry {
  id: string;
  dateKey: string;
  playerName: string;
  score: number;
  elapsed: number;
  spoolRemaining: number;
  shearCount: number;
  createdAt: string;
}

export interface DailyScoreSubmission {
  dateKey: string;
  playerName: string;
  score: number;
  elapsed: number;
  spoolRemaining: number;
  shearCount: number;
}

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

export function getUtcDateKey(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Validates and normalizes an incoming daily challenge score payload.
 */
export function validateDailyScoreSubmission(
  raw: unknown
): { ok: true; value: DailyScoreSubmission } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const body = raw as Record<string, unknown>;
  const dateKey =
    typeof body.dateKey === 'string' && DATE_KEY_RE.test(body.dateKey)
      ? body.dateKey
      : getUtcDateKey();

  const rawName = typeof body.playerName === 'string' ? body.playerName.trim() : '';
  const playerName = rawName.replace(/\s+/g, ' ').slice(0, 24) || 'Alpine Climber';

  const score = Number(body.score);
  const elapsed = Number(body.elapsed);
  const spoolRemaining = Number(body.spoolRemaining ?? 0);
  const shearCount = Number(body.shearCount ?? 0);

  if (!Number.isFinite(score) || score < 0 || score > 20000) {
    return { ok: false, error: 'Invalid score value.' };
  }
  if (!Number.isFinite(elapsed) || elapsed <= 0 || elapsed > 3600) {
    return { ok: false, error: 'Invalid elapsed time.' };
  }
  if (!Number.isFinite(spoolRemaining) || spoolRemaining < 0 || spoolRemaining > 500) {
    return { ok: false, error: 'Invalid spoolRemaining value.' };
  }
  if (!Number.isFinite(shearCount) || shearCount < 0 || shearCount > 200) {
    return { ok: false, error: 'Invalid shearCount value.' };
  }

  return {
    ok: true,
    value: {
      dateKey,
      playerName,
      score: Math.round(score),
      elapsed: Number(elapsed.toFixed(2)),
      spoolRemaining: Number(spoolRemaining.toFixed(1)),
      shearCount: Math.round(shearCount),
    },
  };
}

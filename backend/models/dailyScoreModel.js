const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function getUtcDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

/**
 * Validates and normalizes an incoming Daily Challenge score submission.
 */
function validateDailyScoreSubmission(raw) {
  if (!raw || typeof raw !== 'object') {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }

  const dateKey =
    typeof raw.dateKey === 'string' && DATE_KEY_RE.test(raw.dateKey)
      ? raw.dateKey
      : getUtcDateKey();

  const rawName = typeof raw.playerName === 'string' ? raw.playerName.trim() : '';
  const playerName =
    rawName.replace(/\s+/g, ' ').slice(0, 24) || 'Alpine Climber';

  const score = Number(raw.score);
  const elapsed = Number(raw.elapsed);
  const spoolRemaining = Number(raw.spoolRemaining ?? 0);
  const shearCount = Number(raw.shearCount ?? 0);

  if (!Number.isFinite(score) || score < 0 || score > 20000) {
    return { ok: false, error: 'Invalid score value.' };
  }
  if (!Number.isFinite(elapsed) || elapsed <= 0 || elapsed > 3600) {
    return { ok: false, error: 'Invalid elapsed time.' };
  }
  if (
    !Number.isFinite(spoolRemaining) ||
    spoolRemaining < 0 ||
    spoolRemaining > 500
  ) {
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

module.exports = {
  DATE_KEY_RE,
  getUtcDateKey,
  validateDailyScoreSubmission,
};

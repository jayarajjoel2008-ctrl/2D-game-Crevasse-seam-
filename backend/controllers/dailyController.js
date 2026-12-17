const { dailyScoreStore } = require('../database/dailyStore');
const {
  DATE_KEY_RE,
  getUtcDateKey,
  validateDailyScoreSubmission,
} = require('../models/dailyScoreModel');
const { sendJson } = require('./healthController');

function getDailyLeaderboard(_req, res, url, store = dailyScoreStore) {
  const queryDate = url.searchParams.get('date') || '';
  const dateKey = DATE_KEY_RE.test(queryDate) ? queryDate : getUtcDateKey();

  sendJson(res, 200, {
    dateKey,
    scores: store.getScores(dateKey),
  });
}

function submitDailyScore(_req, res, body, store = dailyScoreStore) {
  const parsed = validateDailyScoreSubmission(body);
  if (!parsed.ok) {
    sendJson(res, 400, { error: parsed.error });
    return;
  }

  const result = store.addScore(parsed.value);
  sendJson(res, 201, {
    dateKey: parsed.value.dateKey,
    ...result,
  });
}

module.exports = {
  getDailyLeaderboard,
  submitDailyScore,
};

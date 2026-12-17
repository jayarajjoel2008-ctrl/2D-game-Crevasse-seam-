const { getHealth, sendJson } = require('../controllers/healthController');
const {
  getDailyLeaderboard,
  submitDailyScore,
} = require('../controllers/dailyController');

async function handleApiRequest(req, res, url, readJsonBody, store) {
  const pathname = url.pathname;

  if (req.method === 'GET' && pathname === '/api/health') {
    getHealth(req, res);
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/daily') {
    getDailyLeaderboard(req, res, url, store);
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/daily/scores') {
    try {
      const body = await readJsonBody(req);
      submitDailyScore(req, res, body, store);
    } catch (err) {
      sendJson(res, 400, {
        error: err instanceof Error ? err.message : 'Invalid JSON body.',
      });
    }
    return true;
  }

  if (pathname.startsWith('/api/')) {
    sendJson(res, 404, { error: 'API route not found.' });
    return true;
  }

  return false;
}

module.exports = {
  handleApiRequest,
};

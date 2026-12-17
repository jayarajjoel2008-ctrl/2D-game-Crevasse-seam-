function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
  });
  res.end(body);
}

function getHealth(_req, res) {
  sendJson(res, 200, {
    status: 'ok',
    service: 'crevasse-seam-backend',
    timestamp: new Date().toISOString(),
  });
}

module.exports = {
  sendJson,
  getHealth,
};

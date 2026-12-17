const http = require('node:http');
const { createRequestHandler } = require('./server');

const port = Number(process.env.PORT || 3000);
const server = http.createServer(createRequestHandler());

server.listen(port, () => {
  console.log(`Crevasse Seam server running at http://localhost:${port}`);
});

// A server that needs its port for itself.
const server = require('node:http').createServer((request, response) => response.end('orbit'));
server.on('error', () => {
  console.log('the port is taken');
  process.exit(1);
});
server.listen(8123, '127.0.0.1', () => {
  console.log('orbit on http://localhost:8123');
  setInterval(() => {
    server.ticks = (server.ticks ?? 0) + 1; // stop here
  }, 20);
});

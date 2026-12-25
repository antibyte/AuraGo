import http from 'node:http';

http.createServer((request, response) => {
    const answer = { path: request.url, at: Date.now() };
    response.end(JSON.stringify(answer));
}).listen(8080, () => console.log('orbit on http://localhost:8080'));

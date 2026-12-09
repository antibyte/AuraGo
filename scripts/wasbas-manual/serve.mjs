// Local web server of the handbook build (Part 0 §9.1, §9.5). It binds 127.0.0.1 on a free port and serves, for GET
// and HEAD only:
//   - pages registered in memory with setPage;
//   - /wasbas-manual/<file> from ctx.outputs when the build has rendered that file, so the PDF shows the
//     screenshots of the same build;
//   - /__wbm/ = scripts/wasbas-manual/, /__assets/ = documentation/wasbas-manual/assets/,
//     /__tmp/ = ctx.tmpDir and / = ui/.
// Paths with "." or ".." segments, backslashes or NUL are refused, and nothing outside a mount is served.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const TEXT = 'text/plain; charset=utf-8';
const OUTPUT_PREFIX = '/wasbas-manual/';
const TYPES = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.txt', TEXT],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.gif', 'image/gif'],
  ['.webp', 'image/webp'],
  ['.bmp', 'image/bmp'],
  ['.woff2', 'font/woff2'],
  ['.woff', 'font/woff'],
  ['.ttf', 'font/ttf'],
  ['.wasm', 'application/wasm'],
  ['.wav', 'audio/wav'],
  ['.ogg', 'audio/ogg'],
  ['.mp3', 'audio/mpeg'],
  ['.pdf', 'application/pdf'],
]);

// startServer(ctx) needs ctx.root, ctx.tmpDir and (optionally) ctx.outputs. It returns
// {origin, setPage(urlPath, body, type), close()}.
export async function startServer(ctx) {
  if (!ctx || !ctx.root || !ctx.tmpDir) throw new Error('serve: ctx.root and ctx.tmpDir are required');
  const root = path.resolve(ctx.root);
  const mounts = [
    ['/__wbm/', path.join(root, 'scripts', 'wasbas-manual')],
    ['/__assets/', path.join(root, 'documentation', 'wasbas-manual', 'assets')],
    ['/__tmp/', path.resolve(ctx.tmpDir)],
    ['/', path.join(root, 'ui')],
  ];
  const pages = new Map();

  function send(res, status, type, body, headOnly) {
    res.writeHead(status, {'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': 'no-store'});
    res.end(headOnly ? undefined : body);
  }

  function fail(res, status, headOnly) {
    send(res, status, TEXT, Buffer.from(String(status)), headOnly);
  }

  function handle(req, res) {
    const headOnly = req.method === 'HEAD';
    if (req.method !== 'GET' && !headOnly) return fail(res, 405, false);
    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    } catch {
      return fail(res, 400, headOnly);
    }
    const page = pages.get(pathname);
    if (page) return send(res, 200, page.type, page.body, headOnly);
    if (pathname.includes('\0') || pathname.includes('\\') || pathname.split('/').some((s) => s === '.' || s === '..')) {
      return fail(res, 400, headOnly);
    }
    const type = TYPES.get(path.extname(pathname).toLowerCase()) || 'application/octet-stream';
    if (pathname.startsWith(OUTPUT_PREFIX) && ctx.outputs instanceof Map) {
      const value = ctx.outputs.get(pathname.slice(OUTPUT_PREFIX.length));
      if (value !== undefined) {
        return send(res, 200, type, Buffer.isBuffer(value) ? value : Buffer.from(String(value), 'utf8'), headOnly);
      }
    }
    for (const [prefix, base] of mounts) {
      if (!pathname.startsWith(prefix)) continue;
      const file = path.resolve(base, pathname.slice(prefix.length));
      if (!file.startsWith(base + path.sep)) return fail(res, 404, headOnly);
      let stat;
      try {
        stat = fs.statSync(file);
      } catch {
        return fail(res, 404, headOnly);
      }
      if (!stat.isFile()) return fail(res, 404, headOnly);
      return send(res, 200, type, fs.readFileSync(file), headOnly);
    }
    return fail(res, 404, headOnly);
  }

  const server = http.createServer((req, res) => {
    try {
      handle(req, res);
    } catch {
      if (!res.headersSent) fail(res, 500, false);
      else res.destroy();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  return {
    origin: 'http://127.0.0.1:' + server.address().port,
    // setPage serves body (a string or Buffer) at urlPath, for example '/__book/print.html', until close.
    setPage(urlPath, body, type = 'text/html; charset=utf-8') {
      pages.set(urlPath, {body: Buffer.isBuffer(body) ? body : Buffer.from(String(body), 'utf8'), type});
    },
    close() {
      return new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      });
    },
  };
}

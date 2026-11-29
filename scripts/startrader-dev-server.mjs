#!/usr/bin/env node
// StarTrader dev server: runs the game without the desktop shell and without Go.
//
//   node scripts/startrader-dev-server.mjs [port] [--real-strudel|--blocked]     default port 8794 (PORT also read), 127.0.0.1 only
//                                             --blocked: the stub frame behaves like a browser that blocks autoplay (shows its button)
//
//   GET /harness, /harness/                   the harness page (ui/testdata/startrader-harness.html)
//   GET /harness/modules.json                 { modules: [{ path, exists }] }: vendor files, then the game modules
//   GET /api/desktop/startrader/strudel       stub frame (default) or the real frame document with the route CSP
//   GET /lang/startrader/<code>.json          the shipped file; when it is not generated yet, an in-memory build that
//                                             fills missing keys with English (development only, header X-Startrader-Dev-Fill)
//   GET anything else                         a static file from <worktree>/ui
//
// Page query: seed, scenario, screen, view (3d|2d), quality (auto|low|medium|high|ultra), lang (2 letters), w, h, run=<js>.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from './startrader-i18n.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');
const UI_DIR = path.join(ROOT, 'ui');
const MODULES_FILE = path.join(ROOT, 'assets', 'startrader', 'modules.json');
const HARNESS_FILE = path.join(UI_DIR, 'testdata', 'startrader-harness.html');
export const STRUDEL_PATH = '/api/desktop/startrader/strudel';

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.glb': 'model/gltf-binary',
    '.wasm': 'application/wasm'
};

// The page of the stub frame: same protocol as strudel-player.js, no audio. Served without a CSP so the inline script runs.
const STUB_FRAME = `<!doctype html><html><head><meta charset="utf-8"><meta name="startrader-parent" content="__ORIGIN__"></head><body style="margin:0;background:transparent"><script>
(function () {
    var meta = document.querySelector('meta[name="startrader-parent"]');
    var origin = meta ? meta.content : '*';
    var BLOCKED = __BLOCKED__;
    var button = null;
    var last = 0;
    function send(type, request, message) {
        var msg = { startrader: 1, type: type, request: request };
        if (message) msg.message = message;
        parent.postMessage(msg, origin);
    }
    addEventListener('message', function (event) {
        var data = event.data;
        if (event.source !== parent || !data || data.startrader !== 1) return;
        if (data.type !== 'play') return;
        if (!BLOCKED) { send('playing', data.request); return; }
        // autoplay blocked: show a button and answer 'sound' until it is pressed, like the real frame
        last = data.request;
        if (!button) {
            button = document.createElement('button');
            button.type = 'button';
            button.textContent = data.label || 'Sound';
            button.style.cssText = 'width:100%;height:100%;min-height:36px;border:0;border-radius:8px;background:#e0752d;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer';
            button.onclick = function () { BLOCKED = false; button.hidden = true; send('playing', last); };
            document.body.appendChild(button);
        }
        button.hidden = false;
        send('sound', data.request);
    });
    send('ready', 0, 'gain:native');
})();
</script></body></html>`;

function realFrameCsp(origin) {
    return "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-eval' " + origin + '/js/vendor/strudel/strudel.js ' + origin
        + "/js/desktop/apps/startrader/strudel-player.js blob:; worker-src blob:; connect-src 'none'; style-src 'unsafe-inline'; "
        + "frame-ancestors 'self'; form-action 'none'; base-uri 'none'; object-src 'none'";
}

function escapeAttr(text) {
    return text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function realFrameHtml(origin, version) {
    const o = escapeAttr(origin);
    const v = encodeURIComponent(version);
    return '<!doctype html><html><head><meta charset="utf-8"><meta name="startrader-parent" content="' + o + '"></head>'
        + '<body style="margin:0;background:transparent"><button id="sound" type="button" style="width:100%;height:100%;min-height:36px;'
        + 'border:0;border-radius:8px;background:#e0752d;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer" hidden>▶</button>'
        + '<script src="' + o + '/js/vendor/strudel/strudel.js?v=' + v + '"></script>'
        + '<script src="' + o + '/js/desktop/apps/startrader/strudel-player.js?v=' + v + '"></script></body></html>';
}

export function readModuleManifest() {
    return JSON.parse(fs.readFileSync(MODULES_FILE, 'utf8'));
}

export function moduleList() {
    const manifest = readModuleManifest();
    const paths = (manifest.vendor || []).concat((manifest.modules || []).map((m) => manifest.base + m.file));
    return paths.map((p) => ({ path: p, exists: fs.existsSync(path.join(UI_DIR, p.replace(/^\//, ''))) }));
}

function send(res, status, headers, body, head) {
    res.writeHead(status, Object.assign({ 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' }, headers));
    res.end(head ? undefined : body);
}

function sendText(res, status, text, head) {
    send(res, status, { 'Content-Type': 'text/plain; charset=utf-8' }, text, head);
}

// Resolves a URL path below ui/. Returns null when it would leave the folder.
function resolveStatic(pathname) {
    let decoded;
    try { decoded = decodeURIComponent(pathname); } catch { return null; }
    if (decoded.includes('\0')) return null;
    const full = path.resolve(UI_DIR, '.' + decoded);
    if (full !== UI_DIR && !full.startsWith(UI_DIR + path.sep)) return null;
    return full;
}

export function createServer({ port, realStrudel = false, blocked = false } = {}) {
    const origin = 'http://127.0.0.1:' + port;
    const version = 'dev' + Date.now();
    const allowedHosts = new Set(['127.0.0.1:' + port, 'localhost:' + port]);
    return http.createServer((req, res) => {
        const head = req.method === 'HEAD';
        // Only requests addressed to this machine's own names are answered (a page of another site cannot reach the server
        // through a rebound name).
        if (!allowedHosts.has(String(req.headers.host || '').toLowerCase())) {
            sendText(res, 403, 'Forbidden host', head);
            return;
        }
        if (req.method !== 'GET' && !head) {
            res.setHeader('Allow', 'GET, HEAD');
            sendText(res, 405, 'Method not allowed');
            return;
        }
        let url;
        try { url = new URL(req.url, origin); } catch { sendText(res, 400, 'Bad request'); return; }
        const pathname = url.pathname;

        if (pathname === '/harness' || pathname === '/harness/') {
            fs.readFile(HARNESS_FILE, (err, data) => {
                if (err) sendText(res, 404, 'harness page missing', head);
                else send(res, 200, { 'Content-Type': MIME['.html'] }, data, head);
            });
            return;
        }
        if (pathname === '/harness/modules.json') {
            try {
                send(res, 200, { 'Content-Type': MIME['.json'] }, JSON.stringify({ modules: moduleList() }), head);
            } catch (err) {
                sendText(res, 500, 'modules.json: ' + err.message, head);
            }
            return;
        }
        if (pathname === STRUDEL_PATH) {
            if (realStrudel) {
                send(res, 200, {
                    'Content-Type': MIME['.html'],
                    'Content-Security-Policy': realFrameCsp(origin),
                    'X-Frame-Options': 'SAMEORIGIN',
                    'Referrer-Policy': 'no-referrer'
                }, realFrameHtml(origin, version), head);
            } else {
                send(res, 200, { 'Content-Type': MIME['.html'], 'X-Frame-Options': 'SAMEORIGIN' }, STUB_FRAME.replace('__ORIGIN__', escapeAttr(origin)).replace('__BLOCKED__', blocked ? 'true' : 'false'), head);
            }
            return;
        }

        const full = resolveStatic(pathname);
        if (full === null) { sendText(res, 403, 'Forbidden', head); return; }
        fs.stat(full, (err, stat) => {
            if (!err && stat.isFile()) {
                fs.readFile(full, (readErr, data) => {
                    if (readErr) sendText(res, 500, 'read failed', head);
                    else send(res, 200, { 'Content-Type': MIME[path.extname(full).toLowerCase()] || 'application/octet-stream' }, data, head);
                });
                return;
            }
            const lang = /^\/lang\/startrader\/([a-z]{2})\.json$/.exec(pathname);
            if (lang) {
                try {
                    const built = build(ROOT, { fill: true }).files.get(lang[1]);
                    if (built) {
                        send(res, 200, { 'Content-Type': MIME['.json'], 'X-Startrader-Dev-Fill': '1' }, built, head);
                        return;
                    }
                } catch (buildErr) {
                    sendText(res, 500, 'i18n build failed: ' + buildErr.message, head);
                    return;
                }
            }
            sendText(res, 404, 'Not found', head);
        });
    });
}

function main(argv) {
    const args = argv.filter((a) => !a.startsWith('--'));
    const realStrudel = argv.includes('--real-strudel');
    const blocked = argv.includes('--blocked');
    const port = Number(args[0] || process.env.PORT || 8794);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        console.error('invalid port: ' + (args[0] || process.env.PORT));
        process.exitCode = 1;
        return;
    }
    const server = createServer({ port, realStrudel, blocked });
    server.on('error', (err) => {
        console.error('startrader dev server: ' + err.message);
        process.exitCode = 1;
    });
    server.listen(port, '127.0.0.1', () => {
        console.log('StarTrader dev server on http://127.0.0.1:' + port + '/harness' + (realStrudel ? ' (real Strudel frame)' : (blocked ? ' (stub music frame, autoplay blocked until its button is pressed)' : ' (stub music frame)')));
        console.log('query: seed, scenario, screen, view=3d|2d, quality, lang, w, h, run=<js>');
    });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));

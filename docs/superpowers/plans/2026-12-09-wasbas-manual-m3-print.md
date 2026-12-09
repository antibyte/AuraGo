# WasBas Handbook — Part M3: Screenshots, the print book and the PDF

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render a screenshot of every graphics example with the real WasBas browser runtime, then print the handbook as a professionally typeset A4 book PDF. The book has a cover, half title, colophon, contents with leader dots, part pages, chapter openers on right-hand pages, running heads, folios, part-colour thumb tabs, a two-column generated index and a last page. The page pass of Part 0 §9.4 places the openers and fills the page numbers, and the PDF checks itself. M3 then wires both stages into the `build.mjs` hook of Part 0 §5.3 and commits the fixture's screenshot, the PDF and `build.json`.

**Architecture:**
- **Chrome and server.** `chrome.mjs` is the only module that talks to Chrome. It finds Chrome as H-6 says, starts it headless with its own temporary profile and `--remote-debugging-port=0`, and speaks CDP over Node's built-in `WebSocket` with flat sessions, as `probe-pdf.mjs` does. When it stops, it stops only its own child: on Windows with `taskkill /pid <pid> /T /F`. `serve.mjs` is a 127.0.0.1 static server. It has the §9.5 mounts plus pages held in memory, and it serves an overlay of `ctx.outputs` at `/wasbas-manual/`, so the PDF shows screenshots rendered in the same build.
- **Screenshots (H-17).** `screenshots.mjs` compiles each missing graphics example with `wasbas-dev build --profile release` and runs it in `shot.html`. That page drives `WasBasRuntime.createRunnerSession` with a virtual clock that moves only when nothing else can happen. Frames come exactly 1/60 s apart. The canvas device uses the virtual clock, the audio device is silent, keys and Input lines are typed, and assets come from `/__assets/`. A `WasBasRuntime.modules.wbmShot` installer sets `host.maxFrames`, so the run ends exactly as the Go example test's `MaxFrames` run does: `done`, or the frame limit with frame N on the canvas.
- **Print book.** `print-html.mjs` builds one HTML document from `ctx.toc`, the chapter fragments in `ctx.outputs` and `ctx.index`, plus a generated `<style>` with self-contained `@page ch-<id>:right|:left` rules (running head, folio, part tab) and `@page ch-<id>-open`.
  - `print.css` is the book design. The print HTML imports M2's `wasbas-manual-content.css` into the cascade layer `content`, so every print rule wins without `!important`.
  - Two in-page functions (`pagePrepare`, `pageApply`) are sent as source. `pagePrepare` loads the fonts, decodes the images, turns `h4`–`h6` into labels so they stay out of the outline, and links inline code that names an indexed element. It returns the h1–h3 headings in document order. `pageApply` inserts blank pages and fills the page numbers and index locators.
- **Page pass.** `pages.mjs` is pure page arithmetic (outline zip, blank-page planning, page shifting, locator formatting), pinned by `pages.test.mjs`. `pdf.mjs` prints, reads the outline, links and named destinations back with pdf.js, plans and applies, and repeats until a print confirms its own numbers (at most three prints). It then verifies the outline, the page count, embedded fonts and the title.
  - Besides chapter openers (§9.4), the plan also starts Contents, every part page and the Index on a right-hand page, and makes the last page even.

**Tech Stack:**
- Node ≥ 22 ES modules (`node:http`, `node:child_process`, global `WebSocket`, `node:test`).
- `pdfjs-dist` 6.4.299 (`pdfjs-dist/legacy/build/pdf.mjs`).
- The installed Chrome over the DevTools protocol, using CSS Paged Media: named pages, margin boxes, `generateDocumentOutline`.
- The WasBas browser runtime `ui/js/wasbas/runtime/*.js` and `cmd/wasbas-dev`.
- No new dependency, no external URL.

**Files:**
- `scripts/wasbas-manual/chrome.mjs` (create): finds and launches headless Chrome, CDP client, page helpers, clean shutdown of its own child.
- `scripts/wasbas-manual/serve.mjs` (create): local static server (ui/, `/__wbm/`, `/__assets/`, `/__tmp/`, in-memory pages, `ctx.outputs` overlay).
- `scripts/wasbas-manual/shot.html` (create): in-browser screenshot harness (H-17).
- `scripts/wasbas-manual/screenshots.mjs` (create): `renderScreenshots(ctx)` stage.
- `scripts/wasbas-manual/print.css` (create): print design (pages, typography, cover, contents, openers, index).
- `scripts/wasbas-manual/print-html.mjs` (create): print book HTML, generated `@page` CSS, index model, in-page `pagePrepare` and `pageApply`.
- `scripts/wasbas-manual/pages.mjs` (create): pure page arithmetic of the page pass.
- `scripts/wasbas-manual/pages.test.mjs` (create): `node:test` unit test for blank-page insertion and the outline zip.
- `scripts/wasbas-manual/pdf.mjs` (create): `renderPdf(ctx)` stage (passes, measuring, verification).
- `scripts/wasbas-manual/build.mjs` (modify): only the M3 hook line of Part 0 §5.3.
- `ui/wasbas-manual/build.json` (modify): refreshed `sourceHash` in every task; `images` and `pdf` after the full build in M3-4.
- `ui/wasbas-manual/img/ex-<hash>.png` (create, generated in M3-4): the fixture's screenshot.
- `ui/wasbas-manual/wasbas-handbook.pdf` (create, generated in M3-4): the book.

---

## Part 0 change requests

**CR-M3-1: how a stage reports a build error.**
- **Evidence:** Part 0 §5.1 fixes the printed form `wasbas-manual: <file>:<line>: <message>`. §5.3 fixes only the stage signatures. The mechanism by which a stage hands an error to `build.mjs` is open.
- **Proposed change (add to §5.2):** "A stage reports a build error by throwing an `Error` whose message is the text after `wasbas-manual: ` (`<file>:<line>: <message>` when there is a source position, else `<area>: <message>`). `build.mjs` catches an error thrown by any stage, prints `wasbas-manual: ` + `err.message` and exits 1 without writing outputs."
- **Why:** M3 throws messages such as `en/90-fixture.md:88: screenshot of fixture-4 failed: …` and `pdf: outline entry 14 does not match the HTML headings: …`.

**CR-M3-2: `build.json` after a full build.**
- **Evidence:** §6 and §10.2 need `images` (SHA-256 of every screenshot) and `pdf` `{sha256, pages}`. These are written by M1's `writeBuildInfo`, but `renderPdf` returns `{pages, bytes}` only to the hook (§5.3).
- **Proposed change (add to §5.3):** "The M3 hook stores the return value of `renderPdf` as `ctx.pdfInfo = {pages, bytes}`. In a full build, `writeBuildInfo` writes:
  - `images`: for every distinct `image` of a graphics example, the SHA-256 of its bytes from `ctx.outputs` when the stage rendered it this build, else of the committed file in `outDir`, keys sorted.
  - `pdf`: `{sha256: SHA-256 of ctx.outputs.get('wasbas-handbook.pdf'), pages: ctx.pdfInfo.pages}`.

  `--html-only` and `--check` keep both fields as committed (§5.2, unchanged)."
- **Why:** The hook below sets `ctx.pdfInfo`, and M3-4's freshness test run depends on these fields.

**CR-M3-3: the content CSS inside the print HTML.**
- **Proposed rule:** The print HTML loads `ui/css/wasbas-manual-content.css` as `<style>@import url("/css/wasbas-manual-content.css") layer(content);</style>` before M3's `print.css`, so unlayered print rules win over it without `!important`. M2's content CSS therefore declares no `@page` rules and does not use `!important` for layout or colour that print overrides, because an `!important` inside a layer beats unlayered rules.
- **Why:** §3 says M3 adds print rules only in its own file, and the print book must look different from the window without editing M2's CSS.

**CR-M3-4: `build.json` in M3-1 to M3-3.**
- **Evidence:** §10.2 hashes every `*.mjs`, `*.css` and `*.html` file directly in `scripts/wasbas-manual/`, so each M3 task that adds one makes `fresh_test.go` fail.
- **Proposed rule:** Every M3 task therefore runs `node scripts/wasbas-manual/build.mjs --html-only` and commits the refreshed `ui/wasbas-manual/build.json` (only its `sourceHash` changes) together with its files. §3 lists generated outputs under M4. This note makes the M3 exception explicit.

### Task M3-1: Chrome DevTools helper and local build server

**Files:**
- Create: `scripts/wasbas-manual/chrome.mjs`
- Create: `scripts/wasbas-manual/serve.mjs`
- Modify: `ui/wasbas-manual/build.json` (refreshed `sourceHash`)
- Test: smoke run in Step 3 (no test file; Part 0 §13 lists none for this task)

- [ ] **Step 1: Write the Chrome helper**

File: `scripts/wasbas-manual/chrome.mjs`
```js
// Headless Chrome for the handbook build (Part 0 H-6, H-7). launchChrome finds Chrome the way
// scripts/test-storymaker-raster-browser.mjs does (CHROME_BIN, then the standard install paths), starts it headless
// with its own temporary profile and --remote-debugging-port=0, and speaks the DevTools protocol over Node's
// built-in WebSocket with flat sessions, like C:/disposable/wasbas/manual/probe-pdf.mjs. close() stops only this
// child: on Windows its process tree by PID (Browser.close can orphan helper processes there), elsewhere with
// Browser.close and, failing that, a kill of the child. The temporary profile is removed afterwards.
import {spawn, spawnSync} from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CALL_TIMEOUT_MS = 120000;
const PRINT_TIMEOUT_MS = 600000;
const START_TIMEOUT_MS = 30000;
const EXIT_TIMEOUT_MS = 5000;
const READ_CHUNK_BYTES = 1 << 20;
const STDERR_KEEP = 4000;

const INSTALL_PATHS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
];

const CHROME_ARGS = [
  '--headless=new',
  '--no-first-run',
  '--no-default-browser-check',
  '--disable-gpu',
  '--disable-extensions',
  '--disable-background-networking',
  '--disable-component-update',
  '--disable-default-apps',
  '--disable-sync',
  '--mute-audio',
  '--hide-scrollbars',
  '--force-color-profile=srgb',
  '--remote-debugging-port=0',
];

// findChrome returns the browser executable: CHROME_BIN when set, else the first standard path that exists.
export function findChrome() {
  const found = [process.env.CHROME_BIN, ...INSTALL_PATHS].filter(Boolean).find((p) => fs.existsSync(p));
  if (!found) throw new Error('chrome: no Chrome or Edge found; set CHROME_BIN to the browser executable');
  return found;
}

// waitForEndpoint reads the DevTools WebSocket URL from the child's stderr. The stderr listener stays attached
// afterwards, so the pipe keeps draining while the browser runs.
function waitForEndpoint(child) {
  return new Promise((resolve, reject) => {
    let text = '';
    let settled = false;
    let timer = null;
    const finish = (err, url) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (err) reject(err);
      else resolve(url);
    };
    timer = setTimeout(() => {
      finish(new Error('chrome: no DevTools endpoint after ' + START_TIMEOUT_MS / 1000 + ' s: ' + text.trim().slice(-400)));
    }, START_TIMEOUT_MS);
    child.once('error', (err) => finish(new Error('chrome: cannot start: ' + err.message)));
    child.once('exit', (code) => {
      finish(new Error('chrome: exited with code ' + code + ' before DevTools was ready: ' + text.trim().slice(-400)));
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk) => {
      text = (text + chunk).slice(-STDERR_KEEP);
      const match = /DevTools listening on (ws:\/\/\S+)/.exec(text);
      if (match) finish(null, match[1]);
    });
  });
}

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const onOpen = () => {
      ws.removeEventListener('error', onError);
      resolve(ws);
    };
    const onError = () => {
      ws.removeEventListener('open', onOpen);
      reject(new Error('chrome: cannot connect to ' + url));
    };
    ws.addEventListener('open', onOpen, {once: true});
    ws.addEventListener('error', onError, {once: true});
  });
}

// launchChrome starts a browser and returns {call(method, params, timeoutMs), newPage(), close()}.
// options.log receives notes such as a deferred profile cleanup.
export async function launchChrome(options = {}) {
  const log = typeof options.log === 'function' ? options.log : () => {};
  const bin = findChrome();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'wbm-chrome-'));
  const child = spawn(bin, [...CHROME_ARGS, '--user-data-dir=' + profile, 'about:blank'], {
    windowsHide: true,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  child.on('error', () => {});
  // killTree stops this child (and on Windows its process tree) and nothing else.
  const killTree = () => {
    if (child.exitCode !== null || child.signalCode !== null || !child.pid) return;
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], {windowsHide: true, stdio: 'ignore'});
    } else {
      child.kill('SIGKILL');
    }
  };
  process.on('exit', killTree);

  let ws = null;
  let seq = 0;
  let closed = false;
  const pending = new Map();
  const listeners = new Set();

  function call(method, params = {}, sessionId = undefined, timeoutMs = CALL_TIMEOUT_MS) {
    return new Promise((resolve, reject) => {
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        reject(new Error('cdp: no connection for ' + method));
        return;
      }
      const id = ++seq;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(new Error('cdp: ' + method + ' timed out after ' + Math.round(timeoutMs / 1000) + ' s'));
      }, timeoutMs);
      pending.set(id, {method, resolve, reject, timer});
      const message = {id, method, params};
      if (sessionId) message.sessionId = sessionId;
      ws.send(JSON.stringify(message));
    });
  }

  function onMessage(event) {
    let msg;
    try {
      msg = JSON.parse(typeof event.data === 'string' ? event.data : String(event.data));
    } catch {
      return;
    }
    if (msg.id !== undefined) {
      const entry = pending.get(msg.id);
      if (!entry) return;
      pending.delete(msg.id);
      clearTimeout(entry.timer);
      if (msg.error) entry.reject(new Error('cdp: ' + entry.method + ': ' + msg.error.message));
      else entry.resolve(msg.result || {});
      return;
    }
    if (msg.method) for (const fn of listeners) fn(msg);
  }

  function onClose() {
    for (const entry of pending.values()) {
      clearTimeout(entry.timer);
      entry.reject(new Error('cdp: the connection closed during ' + entry.method));
    }
    pending.clear();
  }

  async function close() {
    if (closed) return;
    closed = true;
    if (process.platform === 'win32') killTree();
    else if (ws && ws.readyState === WebSocket.OPEN) await call('Browser.close', {}, undefined, EXIT_TIMEOUT_MS).catch(() => {});
    if (ws) {
      try {
        ws.close();
      } catch {
        // Already closed.
      }
    }
    if (child.exitCode === null && child.signalCode === null) {
      await new Promise((resolve) => {
        const timer = setTimeout(() => {
          killTree();
          resolve();
        }, EXIT_TIMEOUT_MS);
        child.once('exit', () => {
          clearTimeout(timer);
          resolve();
        });
      });
    }
    process.removeListener('exit', killTree);
    try {
      fs.rmSync(profile, {recursive: true, force: true, maxRetries: 50, retryDelay: 200});
    } catch (err) {
      // Windows scanners can hold profile files for a while after Chrome exits; the directory is in the temp folder.
      if (!(process.platform === 'win32' && ['EPERM', 'EBUSY', 'EACCES'].includes(err.code))) throw err;
      log('chrome: profile cleanup deferred: ' + profile);
    }
  }

  try {
    ws = await connect(await waitForEndpoint(child));
  } catch (err) {
    await close();
    throw err;
  }
  ws.addEventListener('message', onMessage);
  ws.addEventListener('close', onClose);

  // newPage opens a tab and returns {errors, call, navigate, evaluate, setViewport, printPdf, close}. errors
  // collects the first line of every uncaught page exception.
  async function newPage() {
    const {targetId} = await call('Target.createTarget', {url: 'about:blank'});
    const {sessionId} = await call('Target.attachToTarget', {targetId, flatten: true});
    const errors = [];
    const waiters = new Set();
    const onEvent = (msg) => {
      if (msg.sessionId !== sessionId) return;
      if (msg.method === 'Runtime.exceptionThrown') {
        const details = (msg.params && msg.params.exceptionDetails) || {};
        errors.push(String((details.exception && details.exception.description) || details.text || 'exception').split('\n')[0]);
      }
      for (const waiter of [...waiters]) {
        if (waiter.method !== msg.method) continue;
        waiters.delete(waiter);
        clearTimeout(waiter.timer);
        waiter.resolve(msg.params || {});
      }
    };
    listeners.add(onEvent);
    const waitFor = (method, timeoutMs) => {
      const waiter = {method, timer: null, resolve: null};
      const promise = new Promise((resolve, reject) => {
        waiter.resolve = resolve;
        waiter.timer = setTimeout(() => {
          waiters.delete(waiter);
          reject(new Error('chrome: ' + method + ' did not arrive within ' + Math.round(timeoutMs / 1000) + ' s'));
        }, timeoutMs);
      });
      waiters.add(waiter);
      const cancel = () => {
        waiters.delete(waiter);
        clearTimeout(waiter.timer);
      };
      return {promise, cancel};
    };
    const send = (method, params, timeoutMs) => call(method, params, sessionId, timeoutMs);
    await send('Page.enable', {});
    await send('Runtime.enable', {});
    return {
      errors,
      call: send,
      // navigate opens url and waits for its load event.
      async navigate(url, timeoutMs = CALL_TIMEOUT_MS) {
        const loaded = waitFor('Page.loadEventFired', timeoutMs);
        try {
          const result = await send('Page.navigate', {url}, timeoutMs);
          if (result.errorText) throw new Error('chrome: cannot open ' + url + ': ' + result.errorText);
          await loaded.promise;
        } catch (err) {
          loaded.cancel();
          throw err;
        }
      },
      // evaluate runs an expression in the page, awaits a returned promise and returns the value as JSON data.
      // An exception or a rejected promise throws with its first line.
      async evaluate(expression, timeoutMs = CALL_TIMEOUT_MS) {
        const result = await send('Runtime.evaluate', {expression, awaitPromise: true, returnByValue: true}, timeoutMs);
        if (result.exceptionDetails) {
          const details = result.exceptionDetails;
          const text = (details.exception && (details.exception.description || details.exception.value)) || details.text || 'evaluation failed';
          throw new Error(String(text).split('\n')[0]);
        }
        return result.result ? result.result.value : undefined;
      },
      setViewport(width, height) {
        return send('Emulation.setDeviceMetricsOverride', {width, height, deviceScaleFactor: 1, mobile: false});
      },
      // printPdf prints with the CSS page size and margins, backgrounds, a tagged structure and the document
      // outline, and returns the PDF bytes (streamed, so a large book never travels as one message).
      async printPdf(timeoutMs = PRINT_TIMEOUT_MS) {
        const {stream} = await send('Page.printToPDF', {
          printBackground: true,
          preferCSSPageSize: true,
          displayHeaderFooter: false,
          generateDocumentOutline: true,
          generateTaggedPDF: true,
          transferMode: 'ReturnAsStream',
        }, timeoutMs);
        if (!stream) throw new Error('chrome: printToPDF returned no stream');
        const chunks = [];
        try {
          for (;;) {
            const part = await send('IO.read', {handle: stream, size: READ_CHUNK_BYTES}, timeoutMs);
            chunks.push(Buffer.from(part.data || '', part.base64Encoded ? 'base64' : 'latin1'));
            if (part.eof) break;
          }
        } finally {
          await send('IO.close', {handle: stream}).catch(() => {});
        }
        return Buffer.concat(chunks);
      },
      async close() {
        listeners.delete(onEvent);
        await call('Target.closeTarget', {targetId}).catch(() => {});
      },
    };
  }

  return {
    call: (method, params, timeoutMs) => call(method, params, undefined, timeoutMs),
    newPage,
    close,
  };
}
```

- [ ] **Step 2: Write the local server**

File: `scripts/wasbas-manual/serve.mjs`
```js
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
```

- [ ] **Step 3: Check the syntax and smoke-test Chrome and the server together**

```bash
node --check scripts/wasbas-manual/chrome.mjs && node --check scripts/wasbas-manual/serve.mjs && echo syntax-ok
```
Expected: `syntax-ok`

```bash
node --input-type=module -e '
import os from "node:os";
import {launchChrome} from "./scripts/wasbas-manual/chrome.mjs";
import {startServer} from "./scripts/wasbas-manual/serve.mjs";
const server = await startServer({root: process.cwd(), tmpDir: os.tmpdir(), outputs: new Map([["toc.json", "{}"]])});
const browser = await launchChrome({log: console.log});
try {
  const page = await browser.newPage();
  await page.navigate(server.origin + "/fonts/jetbrains-mono.css");
  const sum = await page.evaluate("Promise.resolve(1 + 1)");
  const css = (await fetch(server.origin + "/fonts/jetbrains-mono.css")).status;
  const mem = await (await fetch(server.origin + "/wasbas-manual/toc.json")).text();
  const bad = (await fetch(server.origin + "/__wbm/..%2Fbuild.mjs")).status;
  console.log(JSON.stringify({sum, css, mem, bad}));
} finally {
  await browser.close();
  await server.close();
}
'
```
Expected: one line `{"sum":2,"css":200,"mem":"{}","bad":400}`, exit 0. On Windows a line `chrome: profile cleanup deferred: …` may come before it. If you see `chrome: no Chrome or Edge found`, set `CHROME_BIN` and run again. If Chrome cannot start at all, see Part 0 §16 (Chrome sandbox): the probe started Chrome from Node in the plain Bash tool.

- [ ] **Step 4: Refresh `build.json` (CR-M3-4) and run the Go freshness test**

```bash
node scripts/wasbas-manual/build.mjs --html-only && git status --short ui/wasbas-manual
```
Expected: exit 0. The status lists exactly ` M ui/wasbas-manual/build.json`; only `sourceHash` changed, because the two new `.mjs` files are hashed (§10.2).

```bash
go test ./internal/wasbas/manual/... -count=1
```
Expected: `ok` for `aurago/internal/wasbas/manual` (and `ok` or `no test files` for `manualdata`).

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas-manual): headless Chrome helper and local build server" -- scripts/wasbas-manual/chrome.mjs scripts/wasbas-manual/serve.mjs ui/wasbas-manual/build.json
```
Expected: detect-changes lists the two new files (partial results are expected here). The commit contains exactly the three paths.

### Task M3-2: Screenshots of graphics examples with the real runtime

**Files:**
- Create: `scripts/wasbas-manual/shot.html`
- Create: `scripts/wasbas-manual/screenshots.mjs`
- Modify: `ui/wasbas-manual/build.json` (refreshed `sourceHash`)
- Test: smoke run in Step 4 (no test file; Part 0 §13 lists none for this task)

- [ ] **Step 1: Write the in-browser harness (H-17)**

File: `scripts/wasbas-manual/shot.html`
```html
<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>WasBas Handbook screenshot harness</title>
<style>
html, body { margin: 0; background: #000000; }
canvas { display: block; }
</style>
<script src="/js/wasbas/runtime/core.js"></script>
<script src="/js/wasbas/runtime/console.js"></script>
<script src="/js/wasbas/runtime/gfx2d.js"></script>
<script src="/js/wasbas/runtime/input.js"></script>
<script src="/js/wasbas/runtime/audio.js"></script>
<script src="/js/wasbas/runtime/screen-view.js"></script>
<script src="/js/wasbas/runtime/runner.js"></script>
</head>
<body>
<script>
// Screenshot harness of the handbook build (Part 0 H-17, §9.5). screenshots.mjs opens this page through serve.mjs
// and calls wbmShot.run(spec) once per graphics example; spec is {wasm, map, frames, stdin, keys, assets}.
// The harness drives WasBasRuntime.createRunnerSession with its own env:
//   - a virtual clock that moves only when no tick, fetch or decode is pending;
//   - frames exactly 1/60 s apart;
//   - a canvas device whose clock is the virtual one, and a silent audio device;
//   - the example's keys typed when the run starts, and its Input lines typed when the runner asks;
//   - assets fetched from /__assets/.
// The wbmShot installer sets host.maxFrames, so Flip number frames + 1 ends the run with the frame limit and the
// canvas keeps frame number frames. That is the picture the Go example test's MaxFrames run ends on. runner.js's
// own boot() does nothing here: the page has no #wb-screen and no parent window.
(function () {
  'use strict';

  const R = globalThis.WasBasRuntime;
  const FRAME_MS = 1000 / 60;
  const RUN_LIMIT_MS = 60000;
  const NOON_SECONDS = 12 * 3600;
  const KEYS_MAX = 64;
  const RUN_ID = 'wbm-shot';
  // The keydown keys that produce the QB key codes of screen-view.js NAMED_KEYS, so a keys string can be typed.
  const NAMED = new Map([[13, 'Enter'], [27, 'Escape'], [8, 'Backspace'], [9, 'Tab']]);
  const EXTENDED = new Map([['H', 'ArrowUp'], ['P', 'ArrowDown'], ['K', 'ArrowLeft'], ['M', 'ArrowRight'], ['G', 'Home'], ['O', 'End'], ['I', 'PageUp'], ['Q', 'PageDown'], ['S', 'Delete'], ['R', 'Insert']]);
  for (let i = 1; i <= 10; i++) {
    // F5 is the runner's own shortcut and never reaches the program.
    if (i !== 5) EXTENDED.set(String.fromCharCode(58 + i), 'F' + i);
  }

  let current = null;

  // The runner's createHost call passes no maxFrames. This installer runs inside it, after the runtime's own
  // modules, and sets the limit of the run being shot.
  R.modules.wbmShot = function (host) {
    if (!current || current.host) return;
    current.host = host;
    host.maxFrames = current.frames;
  };

  // keyEvents turns a keys string (the format of interp.Options.Keys) into keydown events for session.keydown.
  function keyEvents(text) {
    const events = [];
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      if (code === 0) {
        const name = EXTENDED.get(text.charAt(i + 1));
        if (!name) throw new Error('unsupported extended key at position ' + i);
        events.push({ key: name });
        i++;
      } else if (NAMED.has(code)) {
        events.push({ key: NAMED.get(code) });
      } else if (code >= 32 && code !== 127) {
        events.push({ key: text.charAt(i) });
      } else {
        throw new Error('unsupported key code ' + code);
      }
    }
    return events;
  }

  const channel = new MessageChannel();
  const macrotasks = [];
  channel.port1.onmessage = function () {
    const resolve = macrotasks.shift();
    if (resolve) resolve();
  };

  // macrotask lets every pending promise job run before the driver decides to move the clock.
  function macrotask() {
    return new Promise(function (resolve) {
      macrotasks.push(resolve);
      channel.port2.postMessage(0);
    });
  }

  function sleep(ms) {
    return new Promise(function (resolve) {
      setTimeout(resolve, ms);
    });
  }

  async function fetchOk(url) {
    const res = await fetch(url, { cache: 'no-store' });
    if (!res.ok) throw new Error('cannot load ' + url + ' (HTTP ' + res.status + ')');
    return res;
  }

  function removeFrom(list, entry) {
    return function () {
      const i = list.indexOf(entry);
      if (i >= 0) list.splice(i, 1);
    };
  }

  async function shoot(spec) {
    const frames = spec.frames | 0;
    if (frames < 1 || frames > 600) throw new Error('frames must be 1 to 600, got ' + spec.frames);
    const keys = keyEvents(String(spec.keys || ''));
    if (keys.length > KEYS_MAX) throw new Error('more than ' + KEYS_MAX + ' keys');
    const lines = (Array.isArray(spec.stdin) ? spec.stdin : []).map(function (line) {
      return keyEvents(String(line)).concat([{ key: 'Enter' }]);
    });
    const wasm = await (await fetchOk(spec.wasm)).arrayBuffer();
    const debugMap = await (await fetchOk(spec.map)).json();

    const clock = { now: 0 };
    const ticks = [];
    const frameQueue = [];
    const timers = [];
    let timerSeq = 0;
    let busy = 0;
    let exit = null;
    let failure = '';
    let nextLine = 0;
    let session = null;

    const canvas = document.createElement('canvas');
    document.body.appendChild(canvas);
    const device = R.createCanvasDevice(canvas);
    const decodeImage = device.decodeImage;
    device.now = function () {
      return clock.now;
    };
    device.decodeImage = function (bytes) {
      busy++;
      let promise;
      try {
        promise = Promise.resolve(decodeImage(bytes));
      } catch (err) {
        promise = Promise.reject(err);
      }
      return promise.finally(function () {
        busy--;
      });
    };
    const audio = {
      start: function () {},
      blocked: function () {
        return false;
      },
      resume: function () {},
      decodeSound: function () {
        return Promise.resolve(null);
      },
      play: function () {},
      stopOwner: function () {},
      tone: function () {},
      reset: function () {},
    };

    function type(events) {
      for (const event of events) session.keydown(event);
    }

    // answerAsset replies to wb:asset-request with the file under spec.assets ("assets/a/b.png" → a/b.png).
    function answerAsset(msg) {
      const reply = { type: 'wb:asset', runId: msg.runId, reqId: msg.reqId, ok: false, bytes: null, error: 'not_found' };
      const rel = String(msg.path || '').slice('assets/'.length);
      busy++;
      fetch(spec.assets + rel.split('/').map(encodeURIComponent).join('/'), { cache: 'no-store' }).then(function (res) {
        return res.ok ? res.arrayBuffer() : null;
      }).then(function (bytes) {
        if (bytes) {
          reply.ok = true;
          reply.bytes = bytes;
          reply.error = null;
        }
      }, function () {
        reply.error = 'network';
      }).then(function () {
        session.handle(reply);
      }).finally(function () {
        busy--;
      });
    }

    function onMessage(msg) {
      if (!msg || typeof msg.type !== 'string') return;
      if (msg.type === 'wb:started') {
        if (keys.length > 0) env.tick(function () {
          type(keys);
        });
      } else if (msg.type === 'wb:status' && msg.state === 'input') {
        if (nextLine >= lines.length) {
          failure = 'the program asks for more Input lines than the example gives (' + lines.length + ')';
          return;
        }
        const events = lines[nextLine++];
        env.tick(function () {
          type(events);
        });
      } else if (msg.type === 'wb:status' && msg.state === 'waiting_key') {
        failure = 'the program waits for a key press (Sleep without a duration)';
      } else if (msg.type === 'wb:asset-request') {
        answerAsset(msg);
      } else if (msg.type === 'wb:exit') {
        exit = msg;
      }
    }

    const env = {
      post: onMessage,
      view: null,
      now: function () {
        return clock.now;
      },
      localSeconds: function () {
        return NOON_SECONDS + clock.now / 1000;
      },
      tick: function (fn) {
        const entry = { fn: fn };
        ticks.push(entry);
        return removeFrom(ticks, entry);
      },
      frame: function (fn) {
        const entry = { fn: fn };
        frameQueue.push(entry);
        return removeFrom(frameQueue, entry);
      },
      wait: function (ms, fn) {
        const entry = { at: clock.now + Math.max(0, Number(ms) || 0), seq: ++timerSeq, fn: fn };
        timers.push(entry);
        return removeFrom(timers, entry);
      },
      focus: function () {},
      instantiate: function (bytes, imports) {
        busy++;
        return WebAssembly.compile(bytes).then(function (module) {
          return WebAssembly.instantiate(module, imports);
        }).finally(function () {
          busy--;
        });
      },
      gfxDevice: device,
      audioDevice: audio,
      gamepads: function () {
        return [];
      },
      showCanvas: function () {},
    };

    // drive runs ticks first, then lets promise jobs settle, waits while a fetch, compile or decode is pending,
    // and only then moves the clock to the next frame boundary or the earliest timer, whichever comes first.
    async function drive() {
      const deadline = performance.now() + RUN_LIMIT_MS;
      while (!exit && !failure) {
        if (performance.now() > deadline) throw new Error('the run did not finish within ' + RUN_LIMIT_MS / 1000 + ' s of real time');
        if (ticks.length > 0) {
          ticks.shift().fn();
          continue;
        }
        await macrotask();
        if (exit || failure || ticks.length > 0) continue;
        if (busy > 0) {
          await sleep(1);
          continue;
        }
        let timer = null;
        for (const t of timers) {
          if (!timer || t.at < timer.at || (t.at === timer.at && t.seq < timer.seq)) timer = t;
        }
        const nextFrame = frameQueue.length > 0 ? (Math.floor(clock.now / FRAME_MS + 1e-9) + 1) * FRAME_MS : Infinity;
        const nextTimer = timer ? timer.at : Infinity;
        if (nextFrame === Infinity && nextTimer === Infinity) {
          throw new Error('the program waits for something the example does not give (input or a key)');
        }
        if (nextFrame <= nextTimer) {
          clock.now = nextFrame;
          const due = frameQueue.splice(0, frameQueue.length);
          for (const entry of due) entry.fn();
        } else {
          clock.now = Math.max(clock.now, nextTimer);
          timers.splice(timers.indexOf(timer), 1);
          timer.fn();
        }
      }
    }

    current = { frames: frames, host: null };
    const shot = current;
    session = R.createRunnerSession(env);
    try {
      const started = session.handle({ type: 'wb:run', runId: RUN_ID, wasm: wasm, debugMap: debugMap, profile: 'release' });
      if (started && typeof started.catch === 'function') {
        started.catch(function (err) {
          failure = 'runner: ' + (err && err.message ? err.message : String(err));
        });
      }
      await drive();
      if (failure) throw new Error(failure);
      const host = shot.host;
      const g = host ? host.gfx : null;
      const limit = exit.status === 'trap' && /^WasBasFrameLimit/.test(String(exit.detail || ''));
      if (exit.status === 'error' && exit.error) {
        throw new Error('runtime error ' + exit.error.number + ' (' + exit.error.message + ') at line ' + exit.error.line);
      }
      if (exit.status !== 'done' && !limit) {
        throw new Error('the run ended with status ' + exit.status + (exit.detail ? ': ' + exit.detail : ''));
      }
      if (!g || !g.open) throw new Error('the program never opened the graphics screen');
      if (limit && g.frames !== frames) throw new Error('the frame limit hit after frame ' + g.frames + ' instead of ' + frames);
      const url = canvas.toDataURL('image/png');
      return {
        ok: true,
        png: url.slice(url.indexOf(',') + 1),
        width: canvas.width,
        height: canvas.height,
        frames: g.frames,
        status: limit ? 'frame_limit' : 'done',
      };
    } finally {
      current = null;
      if (!exit) session.handle({ type: 'wb:stop', runId: RUN_ID });
      canvas.remove();
    }
  }

  // run never throws: a failure comes back as {ok: false, error}.
  async function run(spec) {
    try {
      return await shoot(spec || {});
    } catch (err) {
      return { ok: false, error: err && err.message ? err.message : String(err) };
    }
  }

  globalThis.wbmShot = { run: run };
})();
</script>
</body>
</html>
```

- [ ] **Step 2: Write the screenshot stage**

File: `scripts/wasbas-manual/screenshots.mjs`
```js
// Screenshot stage of the handbook build (Part 0 §5.3, §9.5, H-17). Every graphics example whose
// img/ex-<hash>.png is not in ui/wasbas-manual yet is written to ctx.tmpDir, compiled with
// `<ctx.wasbasDev> build --profile release`, and run by shot.html in headless Chrome for exactly its frames. The
// canvas is stored in ctx.outputs as a PNG at the canvas size. Existing files are kept, because the image name
// hashes the files and the frame count. Errors are thrown as "<source>:<line>: <message>" (CR-M3-1).
import {execFile} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import {launchChrome} from './chrome.mjs';
import {startServer} from './serve.mjs';

const IMAGE_RE = /^img\/ex-[0-9a-f]{16}\.png$/;
const FILE_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*\.bas$/;
const SHOT_TIMEOUT_MS = 120000;
const COMPILE_TIMEOUT_MS = 120000;
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function examplesOf(ctx) {
  const examples = ctx.examples;
  if (Array.isArray(examples)) return examples;
  return examples && Array.isArray(examples.examples) ? examples.examples : [];
}

function where(example) {
  return (example.source || '?') + ':' + (example.line || 0);
}

function compile(ctx, example, projectDir, wasmPath, mapPath) {
  const args = ['build', '--profile', 'release', '-o', wasmPath, '--map', mapPath, projectDir];
  return new Promise((resolve, reject) => {
    execFile(ctx.wasbasDev, args, {windowsHide: true, timeout: COMPILE_TIMEOUT_MS, maxBuffer: 16 * 1024 * 1024}, (err, stdout, stderr) => {
      if (err) {
        reject(new Error(where(example) + ': example ' + example.id + ' does not compile for its screenshot: ' + String(stderr || err.message).trim()));
      } else {
        resolve();
      }
    });
  });
}

// renderScreenshots(ctx) → {rendered, kept}. It starts Chrome only when at least one image is missing.
export async function renderScreenshots(ctx) {
  const todo = [];
  const seen = new Set();
  let kept = 0;
  for (const example of examplesOf(ctx)) {
    if (example.mode !== 'graphics') continue;
    if (typeof example.image !== 'string' || !IMAGE_RE.test(example.image)) {
      throw new Error(where(example) + ': graphics example ' + example.id + ' has no image name of the form img/ex-<16 hex digits>.png');
    }
    if (seen.has(example.image)) continue;
    seen.add(example.image);
    if (fs.existsSync(path.join(ctx.outDir, example.image))) kept++;
    else todo.push(example);
  }
  if (todo.length === 0) return {rendered: 0, kept};
  if (!ctx.wasbasDev) throw new Error('screenshots: ctx.wasbasDev is not set');

  const server = await startServer(ctx);
  let browser = null;
  try {
    browser = await launchChrome({log: ctx.log});
    const page = await browser.newPage();
    await page.navigate(server.origin + '/__wbm/shot.html');
    const ready = await page.evaluate('typeof globalThis.wbmShot === "object" && typeof globalThis.WasBasRuntime === "object" && typeof globalThis.WasBasRuntime.createRunnerSession === "function"');
    if (ready !== true) {
      throw new Error('screenshots: shot.html did not load the WasBas runtime' + (page.errors.length ? ': ' + page.errors[0] : ''));
    }
    for (let n = 0; n < todo.length; n++) {
      const example = todo[n];
      const files = Array.isArray(example.files) ? example.files : [];
      if (files.length === 0) throw new Error(where(example) + ': graphics example ' + example.id + ' has no files');
      const dir = path.join(ctx.tmpDir, 'shots', String(n + 1));
      const project = path.join(dir, 'project');
      fs.mkdirSync(project, {recursive: true});
      for (const file of files) {
        if (typeof file.name !== 'string' || !FILE_RE.test(file.name)) {
          throw new Error(where(example) + ': example ' + example.id + ' has a bad file name ' + JSON.stringify(file.name));
        }
        fs.writeFileSync(path.join(project, file.name), String(file.text), 'utf8');
      }
      await compile(ctx, example, project, path.join(dir, 'prog.wasm'), path.join(dir, 'prog.map.json'));
      const base = '/__tmp/shots/' + (n + 1) + '/';
      const spec = {
        wasm: base + 'prog.wasm',
        map: base + 'prog.map.json',
        frames: example.frames > 0 ? example.frames : 1,
        stdin: typeof example.stdin === 'string' && example.stdin !== '' ? example.stdin.split('\n') : [],
        keys: typeof example.keys === 'string' ? example.keys : '',
        assets: '/__assets/',
      };
      const result = await page.evaluate('globalThis.wbmShot.run(' + JSON.stringify(spec) + ')', SHOT_TIMEOUT_MS);
      if (!result || result.ok !== true) {
        throw new Error(where(example) + ': screenshot of ' + example.id + ' failed: ' + (result && result.error ? result.error : 'no result'));
      }
      const png = Buffer.from(String(result.png), 'base64');
      if (png.length <= PNG_SIGNATURE.length || !png.subarray(0, PNG_SIGNATURE.length).equals(PNG_SIGNATURE)) {
        throw new Error(where(example) + ': screenshot of ' + example.id + ' is not a PNG');
      }
      ctx.outputs.set(example.image, png);
      ctx.log('screenshot ' + example.image + ': ' + example.id + ', ' + result.width + 'x' + result.height + ', ' + result.status + ' after ' + result.frames + ' frames');
    }
    return {rendered: todo.length, kept};
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}
```

- [ ] **Step 3: Check the syntax and build a scratch wasbas-dev**

```bash
node --check scripts/wasbas-manual/screenshots.mjs && echo syntax-ok
mkdir -p C:/disposable/wasbas/manual/m3 && go build -o C:/disposable/wasbas/manual/m3/wasbas-dev.exe ./cmd/wasbas-dev && echo dev-ok
```
Expected: `syntax-ok`, then `dev-ok`. Build only this package, never `go build ./...`.

- [ ] **Step 4: Smoke-test one screenshot (frame limit after frame 12 of a 30-frame animation)**

```bash
WBM_DEV=C:/disposable/wasbas/manual/m3/wasbas-dev.exe node --input-type=module -e '
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {renderScreenshots} from "./scripts/wasbas-manual/screenshots.mjs";
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "wbm-shot-smoke-"));
const text = "Screen 320, 180\nDim frame As Integer\nFor frame = 1 To 30\n    Cls RGB(16, 24, 48)\n    Circle 160, 90, frame * 2, RGB(255, 200, 0)\n    Flip\nNext\n";
const image = "img/ex-00000000000000aa.png";
const ctx = {root: process.cwd(), outDir: path.join(tmpDir, "out"), tmpDir, wasbasDev: process.env.WBM_DEV, outputs: new Map(), log: () => {},
  examples: {version: 1, examples: [{id: "smoke-1", chapter: "smoke", source: "smoke.md", line: 1, title: "Smoke", files: [{name: "main.bas", text}], mode: "graphics", stdin: "", keys: "", frames: 12, output: null, error: "", runtimeError: 0, image}]}};
try {
  const result = await renderScreenshots(ctx);
  const png = ctx.outputs.get(image);
  fs.writeFileSync("C:/disposable/wasbas/manual/m3/smoke.png", png);
  console.log(JSON.stringify({...result, png: png.length > 500, width: png.readUInt32BE(16), height: png.readUInt32BE(20)}));
} finally {
  fs.rmSync(tmpDir, {recursive: true, force: true});
}
'
```
Expected: one line `{"rendered":1,"kept":0,"png":true,"width":320,"height":180}`, possibly preceded by `chrome: profile cleanup deferred: …`.

Then look at `C:/disposable/wasbas/manual/m3/smoke.png` with the Read tool.
Expected: a 320×180 dark blue picture with one yellow disc of radius 24 px in the centre. That is frame 12 (radius `12 * 2`), not frame 30 (radius 60), which proves the frame limit of H-17.

- [ ] **Step 5: Refresh `build.json` (CR-M3-4) and run the Go freshness test**

```bash
node scripts/wasbas-manual/build.mjs --html-only && git status --short ui/wasbas-manual
```
Expected: exit 0; exactly ` M ui/wasbas-manual/build.json`.

```bash
go test ./internal/wasbas/manual/... -count=1
```
Expected: `ok` for `aurago/internal/wasbas/manual`.

- [ ] **Step 6: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas-manual): screenshots of graphics examples with the real runtime" -- scripts/wasbas-manual/shot.html scripts/wasbas-manual/screenshots.mjs ui/wasbas-manual/build.json
```
Expected: the commit contains exactly the three paths.

### Task M3-3: Print book HTML and print design

**Files:**
- Create: `scripts/wasbas-manual/print.css`
- Create: `scripts/wasbas-manual/print-html.mjs`
- Modify: `ui/wasbas-manual/build.json` (refreshed `sourceHash`)
- Test: smoke run in Step 3 (no test file; Part 0 §13 lists none for this task; the full print is checked in M3-4)

- [ ] **Step 1: Write the print design**

File: `scripts/wasbas-manual/print.css`
```css
/* WasBas Handbook print design (Part 0 §7, §9.2, §9.3).
   print-html.mjs links this file after it imports ui/css/wasbas-manual-content.css into the cascade layer
   "content", so every rule here wins over the window styles without !important (CR-M3-3).
   print-html.mjs also generates the per-chapter @page rules: running head, folio and part tab on
   ch-<id>:right and ch-<id>:left, and no margin boxes on ch-<id>-open.
   Colours are the light tokens of §7.2. Variables of this file only start with --wbp-.
   Headings h1-h3 get no generated content, because Chrome copies their text into the PDF outline, which pdf.mjs
   compares with the HTML. */

/* ---- Pages ------------------------------------------------------------------------------------------------ */

@page {
  size: A4;
  margin: 20mm 18mm 22mm 22mm;
}

@page wbm-cover {
  margin: 0;
}

@page wbm-part {
  margin: 0;
}

@page wbm-last {
  margin: 0;
}

@page wbm-blank {
  margin: 20mm 18mm 22mm 22mm;
}

@page wbm-plain {
  margin: 20mm 18mm 22mm 22mm;
}

@page wbm-toc:right {
  margin: 20mm 18mm 22mm 22mm;
  @bottom-right {
    content: counter(page);
    font: 600 8.5pt/1 Inter, system-ui, sans-serif;
    color: #1b1d21;
    text-align: right;
    vertical-align: top;
    padding-top: 8mm;
  }
}

@page wbm-toc:left {
  margin: 20mm 22mm 22mm 18mm;
  @bottom-left {
    content: counter(page);
    font: 600 8.5pt/1 Inter, system-ui, sans-serif;
    color: #1b1d21;
    text-align: left;
    vertical-align: top;
    padding-top: 8mm;
  }
}

@page wbm-index:right {
  margin: 20mm 18mm 22mm 22mm;
  @top-right {
    content: "Index";
    font: 500 7.5pt/1.2 Inter, system-ui, sans-serif;
    color: #565c66;
    letter-spacing: 0.02em;
    text-align: right;
    vertical-align: bottom;
    padding-bottom: 7mm;
  }
  @bottom-right {
    content: counter(page);
    font: 600 8.5pt/1 Inter, system-ui, sans-serif;
    color: #1b1d21;
    text-align: right;
    vertical-align: top;
    padding-top: 8mm;
  }
}

@page wbm-index:left {
  margin: 20mm 22mm 22mm 18mm;
  @top-left {
    content: "Index";
    font: 500 7.5pt/1.2 Inter, system-ui, sans-serif;
    color: #565c66;
    letter-spacing: 0.02em;
    text-align: left;
    vertical-align: bottom;
    padding-bottom: 7mm;
  }
  @bottom-left {
    content: counter(page);
    font: 600 8.5pt/1 Inter, system-ui, sans-serif;
    color: #1b1d21;
    text-align: left;
    vertical-align: top;
    padding-top: 8mm;
  }
}

/* ---- Document --------------------------------------------------------------------------------------------- */

html.wbm-print,
html.wbm-print .wbm-root {
  --wbm-bg: #ffffff;
  --wbm-surface: #f5f6f8;
  --wbm-text: #1b1d21;
  --wbm-text-2: #565c66;
  --wbm-border: #e1e4e9;
  --wbm-accent: #2f6fde;
  --wbm-accent-bg: #eaf1fd;
  --wbm-tip: #16774f;
  --wbm-tip-bg: #e6f4ed;
  --wbm-warn: #985a00;
  --wbm-warn-bg: #fdf2df;
  --wbm-qb: #5a4ab5;
  --wbm-qb-bg: #efedfb;
  --wbm-error: #b42318;
  --wbm-error-bg: #fdecea;
  --wbm-hl-kw: #8a3ab9;
  --wbm-hl-type: #0b7a83;
  --wbm-hl-fn: #1f5fbf;
  --wbm-hl-str: #b4501a;
  --wbm-hl-num: #9a3d8c;
  --wbm-hl-com: #6b7280;
  --wbp-ink: #111318;
  --wbp-leader: #a3a9b3;
  --wbp-code-bg: #fbfbfc;
  --wbp-cover-accent: #79a8ff;
}

html.wbm-print {
  background: #ffffff;
  -webkit-print-color-adjust: exact;
  print-color-adjust: exact;
}

html.wbm-print,
html.wbm-print body {
  margin: 0;
  padding: 0;
}

.wbm-print .wbm-root {
  display: block;
  position: static;
  width: auto;
  max-width: none;
  height: auto;
  min-height: 0;
  overflow: visible;
  background: #ffffff;
  color: var(--wbm-text);
  font-family: Inter, system-ui, sans-serif;
  font-size: 10pt;
  font-weight: 400;
  line-height: 14.5pt;
  font-kerning: normal;
  font-feature-settings: "kern" 1, "liga" 1, "calt" 1;
  text-rendering: optimizeLegibility;
  -webkit-font-smoothing: antialiased;
}

/* Every page sequence (cover, blank, half title, colophon, contents, part, opener, chapter, index, last) is a
   direct child of body and starts a new page. */
.wbm-print .wbm-root > * {
  break-before: page;
}

.wbm-print .wbm-blank {
  page: wbm-blank;
  height: 120mm;
}

/* The "Part I · " and "Chapter 7 · " prefixes of h1 must reach the PDF outline. Chrome builds the outline from
   painted text and drops clipped or hidden text, so the prefix is painted transparent in a zero-width box. */
.wbm-print .wbm-vh {
  display: inline-block;
  width: 0;
  overflow: visible;
  color: transparent;
  white-space: pre;
}

.wbm-print button,
.wbm-print .wbm-btn,
.wbm-print .wbm-example-actions {
  display: none;
}

/* The content sheet (layer "content") sizes these for the window; print keeps its own scale. */
.wbm-print .wbm-chapter {
  font-size: inherit;
  line-height: inherit;
}

.wbm-print .wbm-example-head {
  gap: 0;
  min-height: 0;
}

.wbm-print .wbm-example-title {
  overflow: visible;
  font-size: inherit;
  white-space: normal;
}

.wbm-print .wbm-chapter-body :not(pre) > code {
  border: 0;
}

.wbm-print .wbm-chapter-body th {
  font-size: inherit;
}

.wbm-print h1::before,
.wbm-print h1::after,
.wbm-print h2::before,
.wbm-print h2::after,
.wbm-print h3::before,
.wbm-print h3::after,
.wbm-print [data-h]::before,
.wbm-print [data-h]::after {
  content: none;
}

/* ---- Cover and last page ---------------------------------------------------------------------------------- */

.wbm-print .wbm-cover,
.wbm-print .wbm-last {
  position: relative;
  height: 296.5mm;
  overflow: hidden;
  background: var(--wbp-ink);
  color: #ffffff;
}

.wbm-print .wbm-cover-stripes,
.wbm-print .wbm-last-stripes {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 12mm;
  display: flex;
  flex-direction: column;
}

.wbm-print .wbm-cover-stripes {
  left: 0;
}

.wbm-print .wbm-last-stripes {
  right: 0;
}

.wbm-print .wbm-cover-stripes span,
.wbm-print .wbm-last-stripes span {
  flex: 1 1 0;
}

.wbm-print .wbm-cover-mark {
  position: absolute;
  left: 30mm;
  top: 32mm;
  width: 24mm;
  height: 24mm;
}

.wbm-print .wbm-cover-kicker {
  position: absolute;
  left: 30mm;
  top: 68mm;
  margin: 0;
  font-size: 8.5pt;
  line-height: 1;
  font-weight: 600;
  letter-spacing: 0.26em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.62);
}

.wbm-print .wbm-cover-title {
  position: absolute;
  left: 30mm;
  right: 20mm;
  top: 80mm;
  margin: 0;
  font-size: 54pt;
  line-height: 56pt;
  font-weight: 600;
  letter-spacing: -0.03em;
  color: #ffffff;
}

.wbm-print .wbm-cover-title span {
  color: var(--wbp-cover-accent);
}

.wbm-print .wbm-cover-rule {
  position: absolute;
  left: 30mm;
  top: 128mm;
  width: 36mm;
  height: 1.2mm;
  background: var(--wbp-cover-accent);
}

.wbm-print .wbm-cover-subtitle {
  position: absolute;
  left: 30mm;
  right: 34mm;
  top: 136mm;
  margin: 0;
  font-size: 15pt;
  line-height: 21pt;
  color: rgba(255, 255, 255, 0.84);
}

.wbm-print .wbm-cover-code {
  position: absolute;
  left: 30mm;
  right: 14mm;
  top: 184mm;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 9.5pt;
  line-height: 15pt;
  white-space: pre;
  color: rgba(255, 255, 255, 0.2);
}

.wbm-print .wbm-cover-foot {
  position: absolute;
  left: 30mm;
  right: 20mm;
  bottom: 18mm;
  margin: 0;
  display: flex;
  justify-content: space-between;
  font-size: 9pt;
  line-height: 1;
  font-weight: 500;
  letter-spacing: 0.06em;
  color: rgba(255, 255, 255, 0.72);
}

.wbm-print .wbm-last-inner {
  position: absolute;
  left: 18mm;
  right: 34mm;
  bottom: 34mm;
  text-align: center;
}

.wbm-print .wbm-last-mark {
  display: block;
  width: 16mm;
  height: 16mm;
  margin: 0 auto 6mm;
}

.wbm-print .wbm-last-title {
  margin: 0 0 2mm;
  font-size: 12pt;
  line-height: 16pt;
  font-weight: 600;
}

.wbm-print .wbm-last-line {
  margin: 0;
  font-size: 8.5pt;
  line-height: 13pt;
  color: rgba(255, 255, 255, 0.64);
}

/* ---- Half title and colophon ------------------------------------------------------------------------------ */

.wbm-print .wbm-halftitle {
  padding-top: 74mm;
  text-align: center;
}

.wbm-print .wbm-halftitle-title {
  margin: 0;
  font-size: 22pt;
  line-height: 28pt;
  font-weight: 600;
  letter-spacing: -0.015em;
}

.wbm-print .wbm-halftitle-rule {
  width: 16mm;
  height: 0.8mm;
  margin: 7mm auto 0;
  background: var(--wbm-accent);
}

.wbm-print .wbm-colophon {
  height: 250mm;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
}

.wbm-print .wbm-colophon p {
  max-width: 120mm;
  margin: 0 0 2.6mm;
  font-size: 8pt;
  line-height: 12pt;
  color: var(--wbm-text-2);
  text-align: left;
}

.wbm-print .wbm-colophon .wbm-colophon-title {
  margin-bottom: 1mm;
  font-size: 9pt;
  font-weight: 600;
  color: var(--wbm-text);
}

/* ---- Contents --------------------------------------------------------------------------------------------- */

.wbm-print .wbm-toc > h1,
.wbm-print .wbm-index > h1 {
  margin: 8mm 0 3mm;
  font-size: 26pt;
  line-height: 30pt;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--wbm-text);
}

.wbm-print .wbm-title-rule {
  width: 16mm;
  height: 0.9mm;
  margin: 0 0 10mm;
  background: var(--wbm-accent);
}

.wbm-print .wbm-toc-part {
  margin: 0 0 6mm;
}

.wbm-print .wbm-toc-row {
  margin: 0;
  text-align: left;
}

.wbm-print .wbm-toc-row a,
.wbm-print .wbm-mini-toc a {
  display: flex;
  align-items: last baseline;
  color: inherit;
  text-decoration: none;
}

.wbm-print .wbm-toc-num {
  flex: 0 0 9mm;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: var(--wbm-part, var(--wbm-accent));
}

.wbm-print .wbm-toc-title {
  flex: 0 1 auto;
  min-width: 0;
}

/* Leader dots: the dots run right to left from the page number, so they line up from row to row. */
.wbm-print .wbm-toc-leader {
  flex: 1 1 0;
  min-width: 8mm;
  margin: 0 2mm;
  overflow: hidden;
  white-space: nowrap;
  direction: rtl;
  font-weight: 400;
  color: var(--wbp-leader);
}

.wbm-print .wbm-toc-leader::before {
  content: "......................................................................................................................................................";
  letter-spacing: 2.4pt;
}

.wbm-print .wbm-pn {
  flex: 0 0 9mm;
  text-align: right;
  font-variant-numeric: tabular-nums;
}

.wbm-print .wbm-toc-partrow {
  margin-bottom: 3mm;
  padding-bottom: 1.4mm;
  border-bottom: 0.6pt solid var(--wbm-part, var(--wbm-accent));
  font-size: 8pt;
  line-height: 12pt;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--wbm-part, var(--wbm-accent));
}

.wbm-print .wbm-toc-partrow .wbm-toc-num {
  flex: 0 0 auto;
  margin-right: 3mm;
  color: inherit;
}

.wbm-print .wbm-toc-partrow .wbm-toc-leader {
  visibility: hidden;
}

.wbm-print .wbm-toc-chapter {
  margin: 0 0 3.4mm;
  break-inside: avoid;
}

.wbm-print .wbm-toc-chrow {
  font-size: 10.5pt;
  line-height: 15pt;
  font-weight: 600;
  color: var(--wbm-text);
}

.wbm-print .wbm-toc-summary {
  margin: 0.4mm 20mm 1mm 9mm;
  font-size: 8.5pt;
  line-height: 12pt;
  color: var(--wbm-text-2);
  text-align: left;
}

.wbm-print .wbm-toc-secrow {
  margin-left: 9mm;
  font-size: 9pt;
  line-height: 13.5pt;
  color: var(--wbm-text-2);
}

.wbm-print .wbm-toc-indexrow {
  margin-top: 6mm;
}

/* ---- Part pages ------------------------------------------------------------------------------------------- */

.wbm-print .wbm-part {
  position: relative;
  height: 296.5mm;
  overflow: hidden;
  background: var(--wbm-part, var(--wbm-accent));
  color: #ffffff;
}

.wbm-print .wbm-part-inner {
  position: absolute;
  left: 22mm;
  right: 18mm;
  top: 86mm;
}

.wbm-print .wbm-part-numeral {
  margin: 0 0 6mm;
  font-size: 11pt;
  line-height: 1;
  font-weight: 600;
  letter-spacing: 0.3em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.78);
}

.wbm-print .wbm-part h1 {
  margin: 0;
  font-size: 40pt;
  line-height: 44pt;
  font-weight: 600;
  letter-spacing: -0.025em;
  color: #ffffff;
}

.wbm-print .wbm-part-chapters {
  list-style: none;
  margin: 14mm 0 0;
  padding: 8mm 0 0;
  border-top: 0.8pt solid rgba(255, 255, 255, 0.5);
  font-size: 10.5pt;
  line-height: 17pt;
  color: rgba(255, 255, 255, 0.95);
}

.wbm-print .wbm-part-chapters-2col {
  column-count: 2;
  column-gap: 10mm;
}

.wbm-print .wbm-part-chapters li {
  display: flex;
  break-inside: avoid;
}

.wbm-print .wbm-part-ch-num {
  flex: 0 0 9mm;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  color: rgba(255, 255, 255, 0.7);
}

/* ---- Chapter openers -------------------------------------------------------------------------------------- */

.wbm-print .wbm-opener {
  position: relative;
  height: 296.5mm;
  overflow: hidden;
  background: #ffffff;
}

.wbm-print .wbm-opener-band {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  height: 88mm;
  background: var(--wbm-part, var(--wbm-accent));
  color: #ffffff;
}

.wbm-print .wbm-opener-kind {
  position: absolute;
  left: 22mm;
  top: 22mm;
  margin: 0;
  font-size: 9pt;
  line-height: 1;
  font-weight: 600;
  letter-spacing: 0.28em;
  text-transform: uppercase;
  color: rgba(255, 255, 255, 0.85);
}

.wbm-print .wbm-opener-part {
  position: absolute;
  right: 18mm;
  top: 22mm;
  margin: 0;
  font-size: 7.5pt;
  line-height: 1;
  font-weight: 600;
  letter-spacing: 0.16em;
  text-transform: uppercase;
  text-align: right;
  color: rgba(255, 255, 255, 0.78);
}

.wbm-print .wbm-opener-glyph {
  position: absolute;
  left: 20mm;
  bottom: 6mm;
  margin: 0;
  font-size: 120pt;
  line-height: 1;
  font-weight: 600;
  letter-spacing: -0.04em;
  color: #ffffff;
}

.wbm-print .wbm-opener-body {
  position: absolute;
  left: 22mm;
  right: 18mm;
  top: 104mm;
}

.wbm-print .wbm-opener h1 {
  margin: 0;
  font-size: 30pt;
  line-height: 35pt;
  font-weight: 600;
  letter-spacing: -0.022em;
  color: var(--wbm-text);
}

.wbm-print .wbm-opener-rule {
  width: 22mm;
  height: 1.1mm;
  margin: 7mm 0 0;
  background: var(--wbm-part, var(--wbm-accent));
}

.wbm-print .wbm-opener-summary {
  max-width: 140mm;
  margin: 6mm 0 0;
  font-size: 12.5pt;
  line-height: 18pt;
  color: var(--wbm-text-2);
  text-align: left;
}

.wbm-print .wbm-opener-toc {
  margin-top: 13mm;
}

.wbm-print .wbm-opener-toc-title {
  margin: 0 0 2.6mm;
  padding-bottom: 1.6mm;
  border-bottom: 0.6pt solid var(--wbm-border);
  font-size: 7.5pt;
  line-height: 1;
  font-weight: 600;
  letter-spacing: 0.18em;
  text-transform: uppercase;
  color: var(--wbm-part, var(--wbm-accent));
}

.wbm-print .wbm-mini-toc {
  list-style: none;
  margin: 0;
  padding: 0;
  font-size: 9.5pt;
  line-height: 15pt;
  color: var(--wbm-text);
}

.wbm-print .wbm-mini-toc li {
  break-inside: avoid;
}

.wbm-print .wbm-mini-toc-2col {
  column-count: 2;
  column-gap: 10mm;
  font-size: 8.5pt;
  line-height: 13pt;
}

.wbm-print .wbm-mini-toc .wbm-pn,
.wbm-print .wbm-toc-secrow .wbm-pn {
  color: var(--wbm-text-2);
}

/* ---- Chapter text ----------------------------------------------------------------------------------------- */

.wbm-print .wbm-chapter-body .wbm-chapter {
  display: block;
  max-width: none;
  margin: 0;
  padding: 0;
}

.wbm-print .wbm-chapter-body .wbm-chapter > :first-child {
  margin-top: 0;
}

.wbm-print .wbm-chapter-body p,
.wbm-print .wbm-chapter-body li {
  text-align: justify;
  hyphens: manual;
  orphans: 2;
  widows: 2;
}

.wbm-print .wbm-chapter-body p {
  margin: 0 0 2.4mm;
}

.wbm-print .wbm-chapter-body strong {
  font-weight: 600;
}

.wbm-print .wbm-chapter-body h2 {
  margin: 7.5mm 0 2.6mm;
  font-size: 15pt;
  line-height: 19pt;
  font-weight: 600;
  letter-spacing: -0.012em;
  color: var(--wbm-text);
  break-after: avoid;
  break-inside: avoid;
}

.wbm-print .wbm-chapter-body h3 {
  margin: 5mm 0 1.8mm;
  font-size: 12pt;
  line-height: 16pt;
  font-weight: 600;
  letter-spacing: -0.006em;
  color: var(--wbm-text);
  break-after: avoid;
  break-inside: avoid;
}

.wbm-print .wbm-chapter-body h2 code,
.wbm-print .wbm-chapter-body h3 code {
  padding: 0;
  background: none;
  font-size: 0.9em;
}

/* h4-h6 of the fragments arrive as p[data-h] (print-html.mjs) and print as small caps labels. */
.wbm-print .wbm-chapter-body [data-h] {
  margin: 4.2mm 0 1.2mm;
  font-size: 7.8pt;
  line-height: 11pt;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  text-align: left;
  color: var(--wbm-text-2);
  break-after: avoid;
}

.wbm-print .wbm-chapter-body ul,
.wbm-print .wbm-chapter-body ol {
  margin: 0 0 2.4mm;
  padding-left: 5.5mm;
}

.wbm-print .wbm-chapter-body li {
  margin: 0 0 0.8mm;
}

.wbm-print .wbm-chapter-body li > p {
  margin: 0 0 0.8mm;
}

.wbm-print .wbm-chapter-body ul > li::marker {
  color: var(--wbm-part, var(--wbm-accent));
}

.wbm-print .wbm-chapter-body a {
  color: inherit;
  text-decoration: none;
}

.wbm-print .wbm-chapter-body a.wbm-xref {
  color: var(--wbm-accent);
}

.wbm-print .wbm-chapter-body code {
  padding: 0.15pt 1.6pt;
  border-radius: 1.2pt;
  background: var(--wbm-surface);
  color: var(--wbm-text);
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 8.8pt;
  font-weight: 400;
}

.wbm-print .wbm-chapter-body blockquote {
  margin: 3mm 0;
  padding: 0 0 0 4mm;
  border-left: 0.6mm solid var(--wbm-border);
  color: var(--wbm-text-2);
}

.wbm-print .wbm-chapter-body hr {
  margin: 5mm 0;
  border: 0;
  border-top: 0.6pt solid var(--wbm-border);
}

.wbm-print .wbm-chapter-body pre {
  margin: 3mm 0 3.6mm;
  padding: 2.6mm 3.2mm;
  background: var(--wbm-surface);
  color: var(--wbm-text);
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 8.6pt;
  line-height: 12pt;
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  tab-size: 4;
  break-inside: avoid;
}

.wbm-print .wbm-chapter-body pre code {
  padding: 0;
  border-radius: 0;
  background: none;
  color: inherit;
  font-size: inherit;
}

/* ---- Examples --------------------------------------------------------------------------------------------- */

.wbm-print .wbm-chapter-body figure.wbm-example {
  margin: 3.4mm 0 4mm;
  border: 0.6pt solid var(--wbm-border);
  border-radius: 1.6mm;
  overflow: hidden;
  background: #ffffff;
  break-inside: avoid;
}

.wbm-print .wbm-chapter-body figure.wbm-example.wbm-long {
  overflow: visible;
  break-inside: auto;
}

.wbm-print .wbm-chapter-body figure.wbm-example[data-mode="error"] {
  border-left: 0.9mm solid var(--wbm-error);
}

.wbm-print .wbm-example-head {
  display: flex;
  align-items: baseline;
  margin: 0;
  padding: 1.6mm 3.2mm;
  border-bottom: 0.6pt solid var(--wbm-border);
  background: var(--wbm-surface);
  font-size: 7.8pt;
  line-height: 10pt;
}

.wbm-print .wbm-example-title {
  font-weight: 600;
  letter-spacing: 0.01em;
  color: var(--wbm-text-2);
}

.wbm-print .wbm-chapter-body pre.wbm-code {
  margin: 0;
  padding: 2.6mm 3.2mm;
  background: var(--wbp-code-bg);
  break-inside: auto;
}

.wbm-print .wbm-chapter-body p.wbm-file-name {
  margin: 0;
  padding: 1.6mm 3.2mm 0;
  background: var(--wbp-code-bg);
  color: var(--wbm-text-2);
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 7.4pt;
  line-height: 10pt;
  font-weight: 600;
  text-align: left;
}

.wbm-print .wbm-chapter-body pre.wbm-code + p.wbm-file-name {
  border-top: 0.6pt solid var(--wbm-border);
}

.wbm-print .wbm-chapter-body pre.wbm-output {
  margin: 0;
  padding: 2.2mm 3.2mm 2.6mm;
  border-top: 0.6pt dashed var(--wbm-border);
  background: #ffffff;
  color: #2b2f36;
  break-inside: auto;
}

.wbm-print .wbm-chapter-body pre.wbm-output::before {
  content: "Output";
  display: block;
  margin-bottom: 1mm;
  font: 600 6.8pt/9pt Inter, system-ui, sans-serif;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--wbm-text-2);
}

.wbm-print .wbm-chapter-body img.wbm-shot {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 3mm auto;
  border: 0.6pt solid var(--wbm-border);
  border-radius: 0.8mm;
}

.wbm-print .wbm-chapter-body p.wbm-error-note {
  margin: 0;
  padding: 2mm 3.2mm;
  border-top: 0.6pt solid var(--wbm-border);
  background: var(--wbm-error-bg);
  color: var(--wbm-error);
  font-size: 8.2pt;
  line-height: 11.5pt;
  text-align: left;
}

.wbm-print .hl-kw {
  color: var(--wbm-hl-kw);
  font-weight: 600;
}

.wbm-print .hl-type {
  color: var(--wbm-hl-type);
}

.wbm-print .hl-fn {
  color: var(--wbm-hl-fn);
}

.wbm-print .hl-str {
  color: var(--wbm-hl-str);
}

.wbm-print .hl-num {
  color: var(--wbm-hl-num);
}

.wbm-print .hl-com {
  color: var(--wbm-hl-com);
  font-style: italic;
}

.wbm-print .hl-op {
  color: var(--wbm-text);
}

/* ---- Syntax boxes, callouts, tables, directives, entries, figures ----------------------------------------- */

.wbm-print .wbm-chapter-body pre.wbm-syntax {
  margin: 3mm 0 3.6mm;
  padding: 2.6mm 3.4mm;
  border-left: 0.9mm solid var(--wbm-part, var(--wbm-accent));
  background: var(--wbm-surface);
  font-size: 8.8pt;
  line-height: 12.5pt;
}

.wbm-print .wbm-chapter-body pre.wbm-syntax.wbm-long {
  break-inside: auto;
}

.wbm-print .wbm-chapter-body pre.wbm-syntax var {
  font-family: inherit;
  font-style: italic;
  color: var(--wbm-hl-type);
}

.wbm-print .wbm-chapter-body pre.wbm-syntax .wbm-opt {
  color: var(--wbm-text-2);
}

/* Plain preformatted text (```text fences, CR-M1-3): framed like a code block, not highlighted. */
.wbm-print .wbm-chapter-body pre.wbm-text {
  margin: 3mm 0 3.6mm;
  padding: 2.6mm 3.4mm;
  border: 0.6pt solid var(--wbm-border);
  border-radius: 0.8mm;
  background: var(--wbm-surface);
  font: 400 8.6pt/12pt 'JetBrains Mono', ui-monospace, monospace;
  white-space: pre-wrap;
  break-inside: avoid;
}

.wbm-print .wbm-chapter-body aside.wbm-callout {
  margin: 3.4mm 0 4mm;
  padding: 2.4mm 3.6mm 2.6mm;
  border-left: 0.9mm solid var(--wbm-accent);
  border-radius: 0 1.2mm 1.2mm 0;
  background: var(--wbm-accent-bg);
  font-size: 9.2pt;
  line-height: 13.4pt;
  break-inside: avoid;
}

.wbm-print .wbm-chapter-body aside.wbm-callout p {
  margin: 0 0 1.4mm;
}

.wbm-print .wbm-chapter-body aside.wbm-callout > :last-child {
  margin-bottom: 0;
}

.wbm-print .wbm-chapter-body aside.wbm-callout p.wbm-callout-title {
  margin: 0 0 1mm;
  font-size: 7.4pt;
  line-height: 10pt;
  font-weight: 600;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  text-align: left;
  color: var(--wbm-accent);
}

.wbm-print .wbm-chapter-body aside.wbm-callout-tip {
  border-left-color: var(--wbm-tip);
  background: var(--wbm-tip-bg);
}

.wbm-print .wbm-chapter-body aside.wbm-callout-tip p.wbm-callout-title {
  color: var(--wbm-tip);
}

.wbm-print .wbm-chapter-body aside.wbm-callout-warning {
  border-left-color: var(--wbm-warn);
  background: var(--wbm-warn-bg);
}

.wbm-print .wbm-chapter-body aside.wbm-callout-warning p.wbm-callout-title {
  color: var(--wbm-warn);
}

.wbm-print .wbm-chapter-body aside.wbm-callout-qbasic {
  border-left-color: var(--wbm-qb);
  background: var(--wbm-qb-bg);
}

.wbm-print .wbm-chapter-body aside.wbm-callout-qbasic p.wbm-callout-title {
  color: var(--wbm-qb);
}

.wbm-print .wbm-chapter-body .wbm-table-wrap {
  margin: 3mm 0 4mm;
  overflow: visible;
  break-inside: avoid;
}

.wbm-print .wbm-chapter-body .wbm-table-wrap.wbm-long {
  break-inside: auto;
}

.wbm-print .wbm-chapter-body table.wbm-table,
.wbm-print .wbm-chapter-body table.wbm-sig-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 8.8pt;
  line-height: 12pt;
}

.wbm-print .wbm-chapter-body thead {
  display: table-header-group;
}

.wbm-print .wbm-chapter-body tr {
  break-inside: avoid;
}

.wbm-print .wbm-chapter-body th {
  padding: 1.4mm 2.4mm 1.4mm 0;
  border-bottom: 0.9pt solid var(--wbm-text);
  font-weight: 600;
  text-align: left;
  vertical-align: bottom;
}

.wbm-print .wbm-chapter-body td {
  padding: 1.3mm 2.4mm 1.3mm 0;
  border-bottom: 0.5pt solid var(--wbm-border);
  text-align: left;
  vertical-align: top;
}

.wbm-print .wbm-chapter-body td p {
  margin: 0;
  text-align: left;
}

.wbm-print .wbm-chapter-body .wbm-sig,
.wbm-print .wbm-chapter-body .wbm-diag,
.wbm-print .wbm-chapter-body .wbm-rt {
  margin: 2mm 0 3.6mm;
  padding: 2.4mm 3.4mm;
  border-radius: 1.2mm;
  break-inside: avoid;
}

.wbm-print .wbm-chapter-body .wbm-sig {
  background: var(--wbm-surface);
}

.wbm-print .wbm-chapter-body .wbm-diag,
.wbm-print .wbm-chapter-body .wbm-rt {
  border: 0.6pt solid var(--wbm-border);
}

.wbm-print .wbm-chapter-body .wbm-sig code {
  background: none;
  padding: 0;
}

.wbm-print .wbm-chapter-body p.wbm-kind {
  margin: 0 0 1.4mm;
  font-size: 7.6pt;
  line-height: 10pt;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  text-align: left;
  color: var(--wbm-part, var(--wbm-accent));
}

.wbm-print .wbm-chapter-body code.wbm-code-badge {
  padding: 0.4mm 1.6mm;
  border-radius: 0.8mm;
  background: var(--wbm-error-bg);
  color: var(--wbm-error);
  font-weight: 600;
}

.wbm-print .wbm-chapter-body .wbm-severity {
  margin-left: 2.4mm;
  font-size: 7.4pt;
  font-weight: 600;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  color: var(--wbm-text-2);
}

.wbm-print .wbm-chapter-body p.wbm-template {
  margin: 1.6mm 0 0;
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 8.6pt;
  line-height: 12pt;
  text-align: left;
}

.wbm-print .wbm-chapter-body section.wbm-entry {
  margin: 6mm 0 0;
  padding-top: 3.6mm;
  border-top: 0.6pt solid var(--wbm-border);
}

.wbm-print .wbm-chapter-body section.wbm-entry > h2,
.wbm-print .wbm-chapter-body section.wbm-entry > h3 {
  margin-top: 0;
}

.wbm-print .wbm-chapter-body img.wbm-figure {
  display: block;
  max-width: 100%;
  height: auto;
  margin: 3mm auto 4mm;
  break-inside: avoid;
}

/* ---- Index ------------------------------------------------------------------------------------------------ */

.wbm-print .wbm-ix-cols {
  column-count: 2;
  column-gap: 9mm;
  font-size: 8.6pt;
  line-height: 12pt;
}

.wbm-print .wbm-ix-group {
  margin: 0 0 4mm;
}

.wbm-print .wbm-ix-letter {
  margin: 0 0 1.4mm;
  padding-bottom: 0.8mm;
  border-bottom: 0.5pt solid var(--wbm-border);
  font-size: 11pt;
  line-height: 14pt;
  font-weight: 600;
  text-align: left;
  color: var(--wbm-accent);
  break-after: avoid;
}

.wbm-print .wbm-ix-entry {
  margin: 0;
  padding-left: 5mm;
  text-indent: -5mm;
  text-align: left;
  break-inside: avoid;
}

.wbm-print .wbm-ix-sub {
  padding-left: 9mm;
}

.wbm-print .wbm-ix-entry code {
  font-family: 'JetBrains Mono', ui-monospace, monospace;
  font-size: 8.2pt;
  color: var(--wbm-text);
}

.wbm-print .wbm-ix-locs {
  font-variant-numeric: tabular-nums;
  color: var(--wbm-text-2);
}

.wbm-print .wbm-ix-primary {
  font-weight: 600;
  text-decoration: none;
  color: var(--wbm-text);
}

.wbm-print .wbm-ix-see {
  color: var(--wbm-text-2);
}
```

- [ ] **Step 2: Write the print book builder and the in-page functions**

File: `scripts/wasbas-manual/print-html.mjs`
```js
// Print book of the WasBas Handbook (Part 0 §9.1–§9.3). buildPrintHtml(ctx) builds one HTML document for Chrome
// from ctx.toc, the chapter fragments (ctx.outputs 'chapters/<id>.html', else the committed files) and ctx.index.
// The document holds, in order: cover, blank, half title, colophon and contents; then per part a part page,
// followed by each chapter's opener page and body; then the index and a last page.
// Every page sequence has a named page: print.css, plus the generated <style> with the running head, folio and
// part tab of every chapter. The chapter fragments are trusted build output (H-12); every other text is escaped
// here. pagePrepare and pageApply run inside the page: pdf.mjs sends their source through inPageCall, so they use
// nothing from this module.
import fs from 'node:fs';
import path from 'node:path';

export const LAST_KEY = 'wbm-last';
export const PRINT_PATH = '/__book/print.html';
const MM_PX = 96 / 25.4;
// pagePrepare measures the screen layout at the width of the print text column (170 mm).
export const VIEW_WIDTH_PX = Math.round(170 * MM_PX);
export const VIEW_HEIGHT_PX = Math.round(255 * MM_PX);
const LONG_FIGURE_PX = Math.round(0.45 * 255 * MM_PX);
const MID = ' ' + String.fromCodePoint(0x00b7) + ' ';
const COPYRIGHT = String.fromCodePoint(0x00a9);
const MARGIN = {top: 20, bottom: 22, inner: 22, outer: 18};
const TAB = {width: 6, height: 16, first: 8, step: 20};
const HEAD_COLOR = '#565c66';
const FOLIO_COLOR = '#1b1d21';
const BOX_FONT = 'Inter, system-ui, sans-serif';
const NON_TUTORIAL_PARTS = new Set(['reference', 'appendix']);
const MINI_TOC_ONE_COLUMN = 14;
const MINI_TOC_TWO_COLUMNS = 40;
const PART_LIST_ONE_COLUMN = 12;
const ID_RE = /^[a-z0-9][a-z0-9-]*$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const MARK_SRC = '/img/desktop-icons/wasbas.svg';
const COVER_CODE = [
  "' Eight circles, each further right, larger and warmer",
  'Screen 640, 360',
  'Cls RGB(20, 24, 40)',
  'Dim i As Integer',
  'For i = 1 To 8',
  '    Circle i * 72 - 4, 180, 6 + i * 3, RGB(60 + i * 24, 140, 255 - i * 20)',
  'Next',
  'Flip',
].join('\n');

function esc(value) {
  return String(value).replace(/[&<>"']/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'})[c]);
}

function cssString(value) {
  return '"' + String(value).replace(/[\\"]/g, (c) => '\\' + c).replace(/[\r\n\f]/g, ' ') + '"';
}

const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
const compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const sortKey = (term) => String(term).toLowerCase().replace(/^[^a-z0-9]+/, '');
const termKey = (term) => String(term).toLowerCase().replace(/\$$/, '');
const byTerm = (a, b) => compare(sortKey(a.term), sortKey(b.term)) || compare(a.term, b.term);

// ---- Model ------------------------------------------------------------------------------------------------------

function chapterModel(part, chapter) {
  const id = String(chapter.id);
  if (!ID_RE.test(id)) throw new Error('print: bad chapter id ' + JSON.stringify(chapter.id));
  const label = String(chapter.label || '');
  const title = String(chapter.title || '');
  const numeric = /^\d+$/.test(label);
  const space = label.lastIndexOf(' ');
  const plain = !label || title.toLowerCase().startsWith(label.toLowerCase());
  return {
    id,
    label,
    title,
    summary: String(chapter.summary || ''),
    file: String(chapter.file || ''),
    // "Chapter" + "7", "Reference" + "F", "Appendix" + "A".
    kind: numeric ? 'Chapter' : space < 0 ? label : label.slice(0, space),
    glyph: numeric || space < 0 ? label : label.slice(space + 1),
    // The running head; the hidden prefix makes the outline entry read "Chapter 7 · Repeating things".
    head: numeric || !plain ? label + MID + title : title,
    prefix: numeric ? 'Chapter ' + label + MID : plain ? '' : label + MID,
    sections: (Array.isArray(chapter.sections) ? chapter.sections : []).filter((s) => s && s.level === 2 && ID_RE.test(String(s.id))),
    part,
  };
}

function bookModel(ctx) {
  const toc = ctx.toc;
  if (!toc || !Array.isArray(toc.parts)) throw new Error('print: ctx.toc is not set');
  const parts = [];
  toc.parts.forEach((part, partIndex) => {
    const chapters = Array.isArray(part.chapters) ? part.chapters : [];
    if (chapters.length === 0) return;
    if (!ID_RE.test(String(part.id))) throw new Error('print: bad part id ' + JSON.stringify(part.id));
    if (!COLOR_RE.test(String(part.color))) throw new Error('print: part ' + part.id + ' has a bad color ' + JSON.stringify(part.color));
    const label = part.numeral ? 'Part ' + part.numeral : '';
    const title = String(part.title || '');
    const model = {
      id: part.id,
      key: 'wbm-part-' + part.id,
      label,
      title,
      line: label ? label + MID + title : title,
      color: part.color,
      partIndex,
      tutorial: !NON_TUTORIAL_PARTS.has(part.id),
      chapters: [],
    };
    for (const chapter of chapters) model.chapters.push(chapterModel(model, chapter));
    parts.push(model);
  });
  if (parts.length === 0) throw new Error('print: the manual has no chapters');
  return parts;
}

function canonicalNames(reference) {
  const names = new Map();
  const add = (name) => {
    if (typeof name === 'string' && name !== '' && !names.has(name.toLowerCase())) names.set(name.toLowerCase(), name);
  };
  if (reference && typeof reference === 'object') {
    for (const keyword of reference.keywords || []) add(keyword);
    for (const type of reference.types || []) add(type);
    for (const builtin of reference.builtins || []) {
      add(builtin.name);
      for (const alias of builtin.aliases || []) add(alias);
    }
  }
  return names;
}

// indexModel builds the book index from index.json:
//   - ref- anchors become entries (the entry title, set in code), cls-<class> anchors become entries with their
//     members (cls-<class>-<member>) as subentries;
//   - names that point to a ref- entry under another word ("Each" → "For … Next") become "see" entries;
//   - the groups "Compile errors" (wb-) and "Runtime errors" (rt-) close the index.
function indexModel(ctx) {
  const index = ctx.index && typeof ctx.index === 'object' ? ctx.index : {};
  const anchors = index.anchors && typeof index.anchors === 'object' ? index.anchors : {};
  const names = index.names && typeof index.names === 'object' ? index.names : {};
  const titleOf = (anchor) => String((anchors[anchor] && anchors[anchor].title) || anchor);
  const main = [];
  const classes = new Map();
  const compileErrors = [];
  const runtimeErrors = [];
  const keys = Object.keys(anchors).sort();
  for (const anchor of keys) {
    let m;
    // Automatic anchors inside an entry (ref-for--example, wb-1020--fix; Part 0 4.5) are not index entries.
    if (anchor.includes('--')) continue;
    if (anchor.startsWith('ref-')) {
      main.push({term: titleOf(anchor), code: true, anchor, subs: []});
    } else if ((m = /^wb-(\d+)$/.exec(anchor))) {
      compileErrors.push({term: titleOf(anchor), code: true, anchor, n: Number(m[1])});
    } else if ((m = /^rt-(\d+)$/.exec(anchor))) {
      runtimeErrors.push({term: titleOf(anchor), code: false, anchor, n: Number(m[1])});
    } else if ((m = /^cls-([^-]+)$/.exec(anchor))) {
      const entry = {term: titleOf(anchor), code: true, anchor, subs: []};
      main.push(entry);
      classes.set(m[1], entry);
    }
  }
  for (const anchor of keys) {
    if (anchor.includes('--')) continue;
    const m = /^cls-([^-]+)-(.+)$/.exec(anchor);
    if (!m) continue;
    const title = titleOf(anchor);
    const parent = classes.get(m[1]);
    if (parent) parent.subs.push({term: title.slice(title.lastIndexOf('.') + 1), code: true, anchor});
    else main.push({term: title, code: true, anchor, subs: []});
  }
  const canon = canonicalNames(ctx.reference);
  const taken = new Set(main.map((entry) => termKey(entry.term)));
  for (const name of Object.keys(names).sort()) {
    const anchor = names[name];
    if (typeof anchor !== 'string' || !anchor.startsWith('ref-') || !own(anchors, anchor)) continue;
    const title = titleOf(anchor);
    const display = canon.get(name) || name.charAt(0).toUpperCase() + name.slice(1);
    const key = termKey(display);
    if (key === termKey(title.split(/[\s,(]/)[0]) || taken.has(key)) continue;
    taken.add(key);
    main.push({term: display, code: true, see: title});
  }
  main.sort(byTerm);
  for (const entry of main) if (entry.subs) entry.subs.sort(byTerm);
  const groups = [];
  for (const entry of main) {
    const first = sortKey(entry.term).charAt(0).toUpperCase();
    const title = first >= 'A' && first <= 'Z' ? first : 'Symbols';
    if (!groups.length || groups[groups.length - 1].title !== title) groups.push({title, entries: []});
    groups[groups.length - 1].entries.push(entry);
  }
  compileErrors.sort((a, b) => a.n - b.n);
  runtimeErrors.sort((a, b) => a.n - b.n);
  if (compileErrors.length) groups.push({title: 'Compile errors', entries: compileErrors});
  if (runtimeErrors.length) groups.push({title: 'Runtime errors', entries: runtimeErrors});
  const used = [];
  for (const group of groups) {
    for (const entry of group.entries) {
      if (entry.anchor) used.push(entry.anchor);
      for (const sub of entry.subs || []) used.push(sub.anchor);
    }
  }
  return {groups, anchors: used};
}

// ---- HTML -------------------------------------------------------------------------------------------------------

function tocLink(id, num, title, pn) {
  pn.add(id);
  return '<a href="#' + esc(id) + '">'
    + (num === null ? '' : '<span class="wbm-toc-num">' + esc(num) + '</span>')
    + '<span class="wbm-toc-title">' + esc(title) + '</span>'
    + '<span class="wbm-toc-leader"></span>'
    + '<span class="wbm-pn" data-pn="' + esc(id) + '">0</span></a>';
}

function stripes(className, colors) {
  return '<div class="' + className + '" aria-hidden="true">'
    + colors.map((color) => '<span style="background: ' + color + '"></span>').join('') + '</div>';
}

function coverHtml(toc, colors) {
  const words = String(toc.title || '').split(' ');
  const first = words.shift();
  const rest = words.join(' ');
  return '<section class="wbm-cover" style="page: wbm-cover">'
    + stripes('wbm-cover-stripes', colors)
    + '<img class="wbm-cover-mark" src="' + MARK_SRC + '" alt="">'
    + '<p class="wbm-cover-kicker">BASIC for the AuraGo desktop</p>'
    + '<p class="wbm-cover-title">' + esc(first) + (rest ? '<br><span>' + esc(rest) + '</span>' : '') + '</p>'
    + '<div class="wbm-cover-rule"></div>'
    + '<p class="wbm-cover-subtitle">' + esc(toc.subtitle || '') + '</p>'
    + '<pre class="wbm-cover-code" aria-hidden="true">' + esc(COVER_CODE) + '</pre>'
    + '<p class="wbm-cover-foot"><span>' + esc(toc.edition || '') + '</span><span>AuraGo</span></p>'
    + '</section>\n'
    + '<div class="wbm-blank" aria-hidden="true" style="page: wbm-blank"></div>\n';
}

function halfTitleHtml(toc) {
  return '<section class="wbm-halftitle" style="page: wbm-plain"><p class="wbm-halftitle-title">' + esc(toc.title || '')
    + '</p><div class="wbm-halftitle-rule"></div></section>\n';
}

function colophonHtml(toc) {
  const date = new Date().toISOString().slice(0, 10);
  const lines = [
    ['wbm-colophon-title', toc.title || ''],
    ['', toc.subtitle || ''],
    ['', (toc.edition || '') + '. Describes the language version ' + (toc.language || '') + '.'],
    ['', 'Built on ' + date + ' from the Markdown sources in documentation/wasbas-manual.'],
    ['', 'Every example in this book was compiled and run by the build and its tests. The screenshots come from the WasBas runtime itself.'],
    ['', 'Set in Inter and JetBrains Mono, both under the SIL Open Font License 1.1.'],
    ['', COPYRIGHT + ' ' + date.slice(0, 4) + ' AuraGo'],
  ];
  return '<section class="wbm-colophon" style="page: wbm-plain">'
    + lines.map(([cls, text]) => '<p' + (cls ? ' class="' + cls + '"' : '') + '>' + esc(text) + '</p>').join('')
    + '</section>\n';
}

function tocHtml(parts, hasIndex, pn) {
  let html = '<section class="wbm-toc" data-blank="wbm-contents" style="page: wbm-toc">\n'
    + '<h1 id="wbm-contents">Contents</h1>\n<div class="wbm-title-rule"></div>\n';
  for (const part of parts) {
    html += '<div class="wbm-toc-part" style="--wbm-part: ' + part.color + '">\n'
      + '<p class="wbm-toc-row wbm-toc-partrow">' + tocLink(part.key, part.label || null, part.title, pn) + '</p>\n';
    for (const ch of part.chapters) {
      html += '<div class="wbm-toc-chapter"><p class="wbm-toc-row wbm-toc-chrow">' + tocLink(ch.id, ch.glyph, ch.title, pn) + '</p>';
      if (ch.summary) html += '<p class="wbm-toc-summary">' + esc(ch.summary) + '</p>';
      if (part.tutorial) {
        for (const s of ch.sections) html += '<p class="wbm-toc-row wbm-toc-secrow">' + tocLink(s.id, null, s.title, pn) + '</p>';
      }
      html += '</div>\n';
    }
    html += '</div>\n';
  }
  if (hasIndex) html += '<p class="wbm-toc-row wbm-toc-chrow wbm-toc-indexrow">' + tocLink('wbm-index', '', 'Index', pn) + '</p>\n';
  return html + '</section>\n';
}

function partHtml(part) {
  const listClass = part.chapters.length > PART_LIST_ONE_COLUMN ? 'wbm-part-chapters wbm-part-chapters-2col' : 'wbm-part-chapters';
  return '<section class="wbm-part" data-blank="' + part.key + '" style="page: wbm-part; --wbm-part: ' + part.color + '">\n'
    + '<div class="wbm-part-inner">'
    + (part.label ? '<p class="wbm-part-numeral">' + esc(part.label) + '</p>' : '')
    + '<h1 id="' + part.key + '">' + (part.label ? '<span class="wbm-vh">' + esc(part.label + MID) + '</span>' : '') + esc(part.title) + '</h1>'
    + '<ol class="' + listClass + '">'
    + part.chapters.map((ch) => '<li><span class="wbm-part-ch-num">' + esc(ch.glyph) + '</span><span>' + esc(ch.title) + '</span></li>').join('')
    + '</ol></div>\n</section>\n';
}

function miniToc(ch, pn) {
  const rows = ch.sections;
  if (rows.length === 0 || rows.length > MINI_TOC_TWO_COLUMNS) return '';
  const listClass = rows.length > MINI_TOC_ONE_COLUMN ? 'wbm-mini-toc wbm-mini-toc-2col' : 'wbm-mini-toc';
  return '<div class="wbm-opener-toc"><p class="wbm-opener-toc-title">In this chapter</p><ol class="' + listClass + '">'
    + rows.map((s) => '<li>' + tocLink(s.id, null, s.title, pn) + '</li>').join('') + '</ol></div>';
}

function openerHtml(ch, pn) {
  return '<section class="wbm-opener" data-blank="' + ch.id + '" style="page: ch-' + ch.id + '-open; --wbm-part: ' + ch.part.color + '">\n'
    + '<div class="wbm-opener-band"><p class="wbm-opener-kind">' + esc(ch.kind) + '</p>'
    + '<p class="wbm-opener-part">' + esc(ch.part.line) + '</p>'
    + '<p class="wbm-opener-glyph">' + esc(ch.glyph) + '</p></div>\n'
    + '<div class="wbm-opener-body"><h1 id="' + ch.id + '">' + (ch.prefix ? '<span class="wbm-vh">' + esc(ch.prefix) + '</span>' : '') + esc(ch.title) + '</h1>'
    + '<div class="wbm-opener-rule"></div>'
    + (ch.summary ? '<p class="wbm-opener-summary">' + esc(ch.summary) + '</p>' : '')
    + miniToc(ch, pn)
    + '</div>\n</section>\n';
}

// chapterFragment returns a chapter fragment without its header (the opener page shows label, title and
// summary, and keeps the chapter id), with h4-h6 turned into p[data-h] so the PDF outline holds h1-h3 only.
// markdown-it runs with html: false, so a literal "<h4" never occurs in fragment text.
function chapterFragment(ctx, ch) {
  if (!/^chapters\/[a-z0-9][a-z0-9-]*\.html$/.test(ch.file)) {
    throw new Error('print: chapter ' + ch.id + ' has a bad file ' + JSON.stringify(ch.file));
  }
  let html = ctx.outputs instanceof Map && ctx.outputs.has(ch.file)
    ? ctx.outputs.get(ch.file)
    : fs.readFileSync(path.join(ctx.outDir, ch.file), 'utf8');
  if (Buffer.isBuffer(html)) html = html.toString('utf8');
  const head = /<header class="wbm-chapter-head">[\s\S]*?<\/header>\n?/;
  if (!head.test(html)) throw new Error('print: ' + ch.file + ' has no header.wbm-chapter-head');
  return String(html).replace(head, '').replace(/<h([4-6])(?=[\s>])/g, '<p data-h="$1"').replace(/<\/h[4-6]>/g, '</p>');
}

function bodyHtml(ctx, ch) {
  return '<div class="wbm-chapter-body" data-chapter="' + ch.id + '" style="page: ch-' + ch.id + '; --wbm-part: ' + ch.part.color + '">\n'
    + chapterFragment(ctx, ch) + '\n</div>\n';
}

function indexEntryHtml(entry, sub) {
  const term = entry.code ? '<code>' + esc(entry.term) + '</code>' : esc(entry.term);
  let html = '<p class="wbm-ix-entry' + (sub ? ' wbm-ix-sub' : '') + '"><span class="wbm-ix-term">' + term + '</span>, ';
  if (entry.see) {
    html += '<span class="wbm-ix-see">see</span> <code>' + esc(entry.see) + '</code>';
  } else {
    // The placeholder link already makes Chrome emit a named destination for the anchor in the first print.
    html += '<span class="wbm-ix-locs" data-loc="' + esc(entry.anchor) + '"><a class="wbm-ix-primary" href="#' + esc(entry.anchor) + '">0</a></span>';
  }
  return html + '</p>';
}

function indexHtml(model) {
  let html = '<section class="wbm-index" data-blank="wbm-index" style="page: wbm-index">\n'
    + '<h1 id="wbm-index">Index</h1>\n<div class="wbm-title-rule"></div>\n<div class="wbm-ix-cols">\n';
  for (const group of model.groups) {
    html += '<div class="wbm-ix-group"><p class="wbm-ix-letter">' + esc(group.title) + '</p>';
    for (const entry of group.entries) {
      html += indexEntryHtml(entry, false);
      for (const sub of entry.subs || []) html += indexEntryHtml(sub, true);
    }
    html += '</div>\n';
  }
  return html + '</div>\n</section>\n';
}

function lastHtml(toc, colors) {
  return '<section class="wbm-last" data-blank="' + LAST_KEY + '" style="page: wbm-last">'
    + stripes('wbm-last-stripes', colors)
    + '<div class="wbm-last-inner"><img class="wbm-last-mark" src="' + MARK_SRC + '" alt="">'
    + '<p class="wbm-last-title">' + esc(toc.title || '') + '</p>'
    + '<p class="wbm-last-line">' + esc(toc.subtitle || '') + '</p>'
    + '<p class="wbm-last-line">' + esc([toc.edition, toc.language].filter(Boolean).join(MID)) + '</p>'
    + '</div></section>\n';
}

// pageCss writes the named pages of §9.3 for every chapter, as self-contained rules, because Chrome accepts one page
// name plus one pseudo-class per selector:
//   - ch-<id>:right and ch-<id>:left carry mirrored margins, the running head in the outer top box, the folio in
//     the outer bottom box, and the part tab in the outer margin (one vertical slot per part);
//   - ch-<id>-open has no margins and no boxes.
function pageCss(parts) {
  const rules = [];
  for (const part of parts) {
    const tabTop = TAB.first + part.partIndex * TAB.step;
    for (const ch of part.chapters) {
      const name = 'ch-' + ch.id;
      for (const side of ['right', 'left']) {
        const margin = side === 'right'
          ? MARGIN.top + 'mm ' + MARGIN.outer + 'mm ' + MARGIN.bottom + 'mm ' + MARGIN.inner + 'mm'
          : MARGIN.top + 'mm ' + MARGIN.inner + 'mm ' + MARGIN.bottom + 'mm ' + MARGIN.outer + 'mm';
        const inward = side === 'right' ? 'margin-left' : 'margin-right';
        rules.push('@page ' + name + ':' + side + ' {\n'
          + '  margin: ' + margin + ';\n'
          + '  @top-' + side + ' { content: ' + cssString(ch.head) + '; font: 500 7.5pt/1.2 ' + BOX_FONT + '; color: ' + HEAD_COLOR
          + '; letter-spacing: 0.02em; text-align: ' + side + '; vertical-align: bottom; padding-bottom: 7mm; }\n'
          + '  @bottom-' + side + ' { content: counter(page); font: 600 8.5pt/1 ' + BOX_FONT + '; color: ' + FOLIO_COLOR
          + '; font-variant-numeric: tabular-nums; text-align: ' + side + '; vertical-align: top; padding-top: 8mm; }\n'
          + '  @' + side + '-top { content: ' + cssString(ch.glyph) + '; background: ' + part.color + '; color: #ffffff; font: 600 7.5pt/1 ' + BOX_FONT
          + '; text-align: center; vertical-align: middle; height: ' + TAB.height + 'mm; margin-top: ' + tabTop + 'mm; '
          + inward + ': ' + (MARGIN.outer - TAB.width) + 'mm; }\n'
          + '}');
      }
      rules.push('@page ' + name + '-open {\n  margin: 0;\n}');
    }
  }
  return rules.join('\n') + '\n';
}

// buildPrintHtml(ctx) → {html, title, parity, pnAnchors, indexAnchors, tutorialChapterIds, prepareData}.
//   - parity: the keys (heading ids) whose page must be odd. The last page (LAST_KEY) must be even; pdf.mjs adds it.
//   - pnAnchors: every id whose page number the contents or an opener shows.
//   - indexAnchors: every anchor with index locators.
//   - prepareData: the argument of pagePrepare.
export function buildPrintHtml(ctx) {
  const toc = ctx.toc || {};
  const title = String(toc.title || '');
  const parts = bookModel(ctx);
  const index = indexModel(ctx);
  const hasIndex = index.anchors.length > 0;
  const colors = (Array.isArray(toc.parts) ? toc.parts : []).map((p) => String(p.color)).filter((c) => COLOR_RE.test(c));
  const pn = new Set();
  const parity = {'wbm-contents': 'odd'};
  const tutorialChapterIds = [];
  let body = coverHtml(toc, colors) + halfTitleHtml(toc) + colophonHtml(toc) + tocHtml(parts, hasIndex, pn);
  for (const part of parts) {
    parity[part.key] = 'odd';
    body += partHtml(part);
    for (const ch of part.chapters) {
      parity[ch.id] = 'odd';
      if (part.tutorial) tutorialChapterIds.push(ch.id);
      body += openerHtml(ch, pn) + bodyHtml(ctx, ch);
    }
  }
  if (hasIndex) {
    parity['wbm-index'] = 'odd';
    body += indexHtml(index);
  }
  body += lastHtml(toc, colors);
  const html = '<!doctype html>\n<html lang="en" class="wbm-print">\n<head>\n<meta charset="utf-8">\n'
    + '<title>' + esc(title) + '</title>\n'
    + '<link rel="stylesheet" href="/fonts/fonts.css">\n'
    + '<link rel="stylesheet" href="/fonts/jetbrains-mono.css">\n'
    + '<style>@import url("/css/wasbas-manual-content.css") layer(content);</style>\n'
    + '<link rel="stylesheet" href="/__wbm/print.css">\n'
    + '<style>\n' + pageCss(parts) + '</style>\n'
    + '</head>\n<body class="wbm-root" data-scheme="light">\n' + body + '</body>\n</html>\n';
  const anchors = ctx.index && ctx.index.anchors && typeof ctx.index.anchors === 'object' ? ctx.index.anchors : {};
  const names = {};
  for (const [name, anchor] of Object.entries(ctx.index && ctx.index.names ? ctx.index.names : {})) {
    if (typeof anchor === 'string' && own(anchors, anchor)) names[name] = anchor;
  }
  return {
    html,
    title,
    parity,
    pnAnchors: [...pn],
    indexAnchors: index.anchors,
    tutorialChapterIds,
    prepareData: {names, indexAnchors: index.anchors, longFigurePx: LONG_FIGURE_PX},
  };
}

// inPageCall returns the expression that calls an in-page function (pagePrepare, pageApply) with arg as JSON.
export function inPageCall(fn, arg) {
  return '(' + fn.toString() + ')(' + JSON.stringify(arg) + ')';
}

// ---- In-page functions (run in Chrome, self-contained) ------------------------------------------------------------

// pagePrepare runs in the print page before the first print. It:
//   - waits for the fonts of §7.1;
//   - links inline code that names an indexed element (index.json names) to that element, so the PDF has a
//     link annotation wherever a term is used;
//   - loads every image and sizes screenshots for print (640 px = 110 mm);
//   - marks boxes taller than 45 % of the text area, so they may break across pages;
//   - checks that ids are unique.
// It returns the h1-h3 headings in document order, the nearest heading before every index anchor, and counts.
export async function pagePrepare(data) {
  const fail = (message) => {
    throw new Error('print: ' + message);
  };
  const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  const faces = ['400 10pt Inter', '500 10pt Inter', '600 10pt Inter', '400 10pt "JetBrains Mono"', '600 10pt "JetBrains Mono"'];
  for (const face of faces) {
    const loaded = await document.fonts.load(face, 'AaBb09');
    if (!loaded || loaded.length === 0) fail('the font ' + face + ' did not load');
  }
  await document.fonts.ready;
  const names = data.names || {};
  const skip = 'pre, a, h1, h2, h3, [data-h], figcaption, .wbm-sig, .wbm-diag, .wbm-rt';
  let irefs = 0;
  for (const code of Array.from(document.querySelectorAll('.wbm-chapter-body code'))) {
    if (code.closest(skip)) continue;
    const key = code.textContent.trim().toLowerCase();
    if (!has(names, key)) continue;
    const anchor = names[key];
    if (!document.getElementById(anchor)) continue;
    const owner = code.closest('[data-anchor]');
    if (owner && owner.getAttribute('data-anchor') === anchor) continue;
    const link = document.createElement('a');
    link.className = 'wbm-iref';
    link.setAttribute('href', '#' + anchor);
    code.replaceWith(link);
    link.appendChild(code);
    irefs++;
  }
  const images = Array.from(document.images);
  for (const img of images) img.loading = 'eager';
  for (const img of images) {
    try {
      await img.decode();
    } catch (err) {
      fail('the image ' + img.getAttribute('src') + ' did not load');
    }
    if (img.classList.contains('wbm-shot')) {
      img.style.width = Math.min(110, (img.naturalWidth * 110) / 640).toFixed(2) + 'mm';
      img.style.height = 'auto';
    }
  }
  let long = 0;
  for (const box of document.querySelectorAll('.wbm-chapter-body figure.wbm-example, .wbm-chapter-body .wbm-table-wrap, .wbm-chapter-body pre.wbm-syntax')) {
    if (box.getBoundingClientRect().height > data.longFigurePx) {
      box.classList.add('wbm-long');
      long++;
    }
  }
  const ids = new Set();
  for (const el of document.querySelectorAll('[id]')) {
    if (ids.has(el.id)) fail('the id ' + el.id + ' occurs twice');
    ids.add(el.id);
  }
  const wanted = new Set(data.indexAnchors || []);
  const headings = [];
  const anchorHeadings = {};
  let last = '';
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT);
  for (let el = walker.nextNode(); el; el = walker.nextNode()) {
    if (el.tagName === 'H1' || el.tagName === 'H2' || el.tagName === 'H3') {
      if (!el.id) fail('a heading has no id: ' + el.textContent.trim().slice(0, 80));
      headings.push({id: el.id, text: el.textContent, level: Number(el.tagName.charAt(1))});
      last = el.id;
    }
    if (el.id && wanted.has(el.id)) anchorHeadings[el.id] = last;
  }
  for (const anchor of wanted) {
    if (!has(anchorHeadings, anchor)) fail('the index anchor ' + anchor + ' is not in the book');
  }
  return {headings, anchorHeadings, irefs, long};
}

// pageApply runs in the print page before every later print. plan is {blanks, numbers, locators} from pdf.mjs.
// It moves the inserted blank pages: a blank goes right before the element whose data-blank is a key of
// plan.blanks. It writes the page numbers of [data-pn], and the locators of [data-loc] (tokens {text, primary};
// the primary page as a bold link to the entry).
export function pageApply(plan) {
  const fail = (message) => {
    throw new Error('print: ' + message);
  };
  const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);
  for (const el of Array.from(document.querySelectorAll('.wbm-blank[data-inserted]'))) el.remove();
  const targets = new Map();
  for (const el of document.querySelectorAll('[data-blank]')) targets.set(el.getAttribute('data-blank'), el);
  for (const key of plan.blanks) {
    const target = targets.get(key);
    if (!target) fail('there is no page start for ' + key);
    const blank = document.createElement('div');
    blank.className = 'wbm-blank';
    blank.setAttribute('data-inserted', '');
    blank.setAttribute('aria-hidden', 'true');
    target.before(blank);
  }
  for (const el of document.querySelectorAll('[data-pn]')) {
    const key = el.getAttribute('data-pn');
    if (!has(plan.numbers, key)) fail('there is no page number for ' + key);
    el.textContent = plan.numbers[key];
  }
  for (const el of document.querySelectorAll('[data-loc]')) {
    const key = el.getAttribute('data-loc');
    if (!has(plan.locators, key)) fail('there are no index pages for ' + key);
    el.textContent = '';
    plan.locators[key].forEach((token, i) => {
      if (i > 0) el.appendChild(document.createTextNode(', '));
      if (token.primary) {
        const link = document.createElement('a');
        link.className = 'wbm-ix-primary';
        link.setAttribute('href', '#' + key);
        link.textContent = token.text;
        el.appendChild(link);
      } else {
        el.appendChild(document.createTextNode(token.text));
      }
    });
  }
  return {blanks: plan.blanks.length};
}
```

- [ ] **Step 3: Check the syntax and build the print HTML from the committed fixture outputs**

```bash
node --check scripts/wasbas-manual/print-html.mjs && echo syntax-ok
```
Expected: `syntax-ok`

```bash
node --input-type=module -e '
import fs from "node:fs";
import {buildPrintHtml, inPageCall, pagePrepare, pageApply} from "./scripts/wasbas-manual/print-html.mjs";
const out = "ui/wasbas-manual";
const read = (name) => JSON.parse(fs.readFileSync(out + "/" + name, "utf8"));
const ctx = {root: process.cwd(), outDir: out, outputs: new Map(), toc: read("toc.json"), index: read("index.json"), examples: read("examples.json"), reference: null, log: () => {}};
const book = buildPrintHtml(ctx);
new Function("return " + inPageCall(pagePrepare, book.prepareData));
new Function("return " + inPageCall(pageApply, {blanks: [], numbers: {}, locators: {}}));
const count = (re) => (book.html.match(re) || []).length;
console.log(JSON.stringify({openers: count(/<section class="wbm-opener"/g), bodies: count(/<div class="wbm-chapter-body"/g), pageRules: count(/@page ch-/g), headers: count(/wbm-chapter-head/g), pn: book.pnAnchors.length > 0, index: book.indexAnchors.length > 0, parity: Object.keys(book.parity)}));
'
```
Expected: `{"openers":1,"bodies":1,"pageRules":3,"headers":0,"pn":true,"index":true,"parity":["wbm-contents","wbm-part-start","fixture","wbm-index"]}`. This matches M1's fixture of Part 0 §13: one chapter `fixture` in part `start`, with anchors of every reserved form. The two `new Function` lines prove that the in-page functions survive serialization. The real print is checked in M3-4.

- [ ] **Step 4: Refresh `build.json` (CR-M3-4) and run the Go freshness test**

```bash
node scripts/wasbas-manual/build.mjs --html-only && git status --short ui/wasbas-manual
```
Expected: exit 0; exactly ` M ui/wasbas-manual/build.json`.

```bash
go test ./internal/wasbas/manual/... -count=1
```
Expected: `ok` for `aurago/internal/wasbas/manual`.

- [ ] **Step 5: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas-manual): print book HTML and print design" -- scripts/wasbas-manual/print.css scripts/wasbas-manual/print-html.mjs ui/wasbas-manual/build.json
```
Expected: the commit contains exactly the three paths.

### Task M3-4: PDF page pass, outline check and the build hook

**Files:**
- Create: `scripts/wasbas-manual/pages.mjs`
- Create: `scripts/wasbas-manual/pdf.mjs`
- Modify: `scripts/wasbas-manual/build.mjs` (only the M3 hook line of Part 0 §5.3)
- Modify: `ui/wasbas-manual/build.json` (full build: `sourceHash`, `images`, `pdf`)
- Create (generated): `ui/wasbas-manual/img/ex-<hash>.png` (the fixture's screenshot), `ui/wasbas-manual/wasbas-handbook.pdf`
- Test: `scripts/wasbas-manual/pages.test.mjs` (Part 0 §13: blank-page insertion and the outline zip on fixed input)

- [ ] **Step 1: Write the failing unit test**

File: `scripts/wasbas-manual/pages.test.mjs`
```js
// Unit test of the PDF page pass arithmetic (Part 0 §13, M3): blank-page insertion and the outline-to-heading zip
// on fixed input.
import assert from 'node:assert/strict';
import test from 'node:test';
import {pageShifter, planPages, zipOutline} from './pages.mjs';

const MID = String.fromCodePoint(0x00b7);
const SHY = String.fromCodePoint(0x00ad);

function item(key, page, parity = '', blank = false) {
  return {key, page, parity, blank};
}

test('blank pages: right-hand starts, an even last page, a stable re-plan, a dropped blank', () => {
  // First print, no blank pages yet. Contents 5, part page 7, an opener on the even page 8, one of its sections 9,
  // the next part page 14, an opener on 15, the index on 20 and the last page 23.
  const first = [
    item('wbm-contents', 5, 'odd'),
    item('wbm-part-start', 7, 'odd'),
    item('loops', 8, 'odd'),
    item('loops--for', 9),
    item('wbm-part-reference', 14, 'odd'),
    item('reference-f', 15, 'odd'),
    item('wbm-index', 20, 'odd'),
    item('wbm-last', 23, 'even'),
  ];
  const plan = planPages(first);
  assert.deepEqual([...plan.blanks], ['loops', 'reference-f', 'wbm-index']);
  assert.deepEqual(Object.fromEntries(plan.pages), {
    'wbm-contents': 5,
    'wbm-part-start': 7,
    'loops': 9,
    'loops--for': 10,
    'wbm-part-reference': 15,
    'reference-f': 17,
    'wbm-index': 23,
    'wbm-last': 26,
  });
  // Pages between the items move with the item before them.
  assert.deepEqual([3, 12, 18, 21].map(pageShifter(first, plan)), [3, 13, 20, 24]);

  // The print with those blank pages measures the planned pages, and planning again changes nothing.
  const second = first.map((it) => item(it.key, plan.pages.get(it.key), it.parity, plan.blanks.has(it.key)));
  const again = planPages(second);
  assert.deepEqual([...again.blanks], [...plan.blanks]);
  assert.deepEqual(again.pages, plan.pages);

  // When the index starts one page earlier, its blank page is no longer needed and the last page follows.
  const third = second.map((it) => {
    if (it.key === 'wbm-index') return item(it.key, 22, 'odd', true);
    if (it.key === 'wbm-last') return item(it.key, 25, 'even');
    return it;
  });
  const dropped = planPages(third);
  assert.deepEqual([...dropped.blanks], ['loops', 'reference-f']);
  assert.equal(dropped.pages.get('wbm-index'), 21);
  assert.equal(dropped.pages.get('wbm-last'), 24);
});

test('outline zip: titles match after normalization, a mismatch names the entry', () => {
  const headings = [
    {id: 'wbm-contents', text: 'Contents'},
    {id: 'loops', text: 'Chapter 7 ' + MID + ' Repeating things'},
    {id: 'loops--for', text: 'For  loops'},
  ];
  const outline = [
    {title: 'Contents', page: 5},
    {title: 'chapter 7 ' + MID + ' repeat' + SHY + 'ing things', page: 9},
    {title: 'For loops ', page: 10},
  ];
  assert.deepEqual(Object.fromEntries(zipOutline(outline, headings)), {'wbm-contents': 5, 'loops': 9, 'loops--for': 10});
  assert.throws(() => zipOutline([outline[0], {title: 'While loops', page: 10}], headings.slice(0, 2)), /outline entry 2 does not match/);
  assert.throws(() => zipOutline(outline.slice(0, 2), headings), /outline entry 3 .*2 outline entries, 3 headings/);
});
```

- [ ] **Step 2: Run the test and see it fail**

```bash
node --test scripts/wasbas-manual/pages.test.mjs
```
Expected: exit code 1. The output reports `ERR_MODULE_NOT_FOUND` for `scripts/wasbas-manual/pages.mjs`.

- [ ] **Step 3: Write the page arithmetic**

File: `scripts/wasbas-manual/pages.mjs`
```js
// Page arithmetic of the handbook's PDF page pass (Part 0 §9.4). Pure functions: pdf.mjs feeds them what it reads
// back from each print, and pages.test.mjs pins them on fixed input.

const INVISIBLE = new Set([0x00ad, 0x200b, 0x200c, 0x200d, 0x2060, 0xfeff]);
const EN_DASH = String.fromCodePoint(0x2013);
export const MAX_LOCATOR_TOKENS = 12;

// normalizeTitle makes an outline title and a heading text comparable: NFC, no whitespace, no soft hyphen or
// zero-width characters, lower case (Part 0 §16: the zip compares whitespace-normalized text).
export function normalizeTitle(text) {
  let out = '';
  for (const ch of String(text === null || text === undefined ? '' : text).normalize('NFC')) {
    if (INVISIBLE.has(ch.codePointAt(0)) || /\s/.test(ch)) continue;
    out += ch;
  }
  return out.toLowerCase();
}

// zipOutline pairs the flattened PDF outline ({title, page}, document order) with the HTML headings ({id, text},
// document order) and returns a Map id → page. A different count or a title mismatch throws. The message names
// the first entry that differs.
export function zipOutline(outline, headings) {
  const pages = new Map();
  const n = Math.max(outline.length, headings.length);
  for (let i = 0; i < n; i++) {
    const entry = outline[i];
    const heading = headings[i];
    if (!entry || !heading || normalizeTitle(entry.title) !== normalizeTitle(heading.text)) {
      throw new Error('pdf: outline entry ' + (i + 1) + ' does not match the HTML headings: PDF '
        + (entry ? JSON.stringify(entry.title) : 'none') + ', HTML '
        + (heading ? JSON.stringify(heading.text) + ' (#' + heading.id + ')' : 'none')
        + ' (' + outline.length + ' outline entries, ' + headings.length + ' headings)');
    }
    if (!Number.isInteger(entry.page) || entry.page < 1) {
      throw new Error('pdf: outline entry ' + JSON.stringify(entry.title) + ' has no page');
    }
    pages.set(heading.id, entry.page);
  }
  return pages;
}

// planPages decides the blank pages.
//   - items, in document order, are {key, page, parity, blank}. page was measured in a print that had a blank
//     page right before exactly the items with blank true. parity is 'odd', 'even' or ''.
//   - Every item with a parity must land on such a page. A blank page right before an item fixes a wrong one and
//     shifts every later page by one.
// Returns {pages: Map key → final page, blanks: Set of keys that get a blank page before them}.
export function planPages(items) {
  const pages = new Map();
  const blanks = new Set();
  let removed = 0;
  let shift = 0;
  let lastBase = 0;
  for (const item of items) {
    if (!Number.isInteger(item.page) || item.page < 1) throw new Error('pages: ' + item.key + ' has no page');
    if (item.blank) removed++;
    const base = item.page - removed;
    if (base < lastBase) throw new Error('pages: ' + item.key + ' starts before the item in front of it');
    lastBase = base;
    let page = base + shift;
    if ((item.parity === 'odd' && page % 2 === 0) || (item.parity === 'even' && page % 2 === 1)) {
      shift++;
      page++;
      blanks.add(item.key);
    }
    pages.set(item.key, page);
  }
  return {pages, blanks};
}

// pageShifter maps any page of the measured print to its final page. A page takes the shift of the last item that
// starts on or before it; pages before the first item keep their number.
export function pageShifter(items, plan) {
  const marks = items.map((item) => ({page: item.page, offset: plan.pages.get(item.key) - item.page}));
  return (page) => {
    let offset = 0;
    for (const mark of marks) {
      if (mark.page > page) break;
      offset = mark.offset;
    }
    return page + offset;
  };
}

// formatLocators turns an index entry's pages into tokens {text, primary}, in ascending order:
//   - runs of consecutive secondary pages become ranges ("12–14");
//   - the primary page (the entry itself) stays its own token with primary true;
//   - at most MAX_LOCATOR_TOKENS tokens, and the primary page always stays.
export function formatLocators(primary, pages) {
  const rest = [...new Set(pages)].filter((p) => Number.isInteger(p) && p > 0 && p !== primary).sort((a, b) => a - b);
  const runs = [];
  for (const page of rest) {
    const run = runs[runs.length - 1];
    if (run && page === run.to + 1) run.to = page;
    else runs.push({from: page, to: page});
  }
  const tokens = runs.slice(0, MAX_LOCATOR_TOKENS - 1).map((run) => ({
    at: run.from,
    text: run.from === run.to ? String(run.from) : run.from + EN_DASH + run.to,
    primary: false,
  }));
  tokens.push({at: primary, text: String(primary), primary: true});
  tokens.sort((a, b) => a.at - b.at);
  return tokens.map((token) => ({text: token.text, primary: token.primary}));
}
```

- [ ] **Step 4: Run the test and see it pass**

```bash
node --test scripts/wasbas-manual/pages.test.mjs
```
Expected: exit 0, `# pass 2`, `# fail 0`.

- [ ] **Step 5: Write the PDF stage**

File: `scripts/wasbas-manual/pdf.mjs`
```js
// PDF stage of the handbook build (Part 0 §5.3, §9.4, H-7, H-8). renderPdf builds the print HTML (print-html.mjs),
// serves it with serve.mjs, prepares it in headless Chrome (pagePrepare) and runs the page pass:
//   1. print with the document outline;
//   2. read the outline, the named destinations and the link annotations back with pdf.js;
//   3. zip the outline with the HTML headings and plan the blank pages (Contents, part pages, chapter openers and
//      the index on right-hand pages, an even last page) and the page numbers of the contents, the openers and
//      the index;
//   4. apply the plan in the page (pageApply) and print again.
// It stops when a print confirms the plan it was made with (at most three prints) and fails otherwise. The final
// PDF is checked: outline present, 1-1000 pages, every font embedded, metadata title = toc.json title. Page
// numbers are the viewer's page numbers from the cover on (H-8).
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import {launchChrome} from './chrome.mjs';
import {formatLocators, pageShifter, planPages, zipOutline} from './pages.mjs';
import {LAST_KEY, PRINT_PATH, VIEW_HEIGHT_PX, VIEW_WIDTH_PX, buildPrintHtml, inPageCall, pageApply, pagePrepare} from './print-html.mjs';
import {startServer} from './serve.mjs';

const MAX_PRINTS = 3;
const MAX_PAGES = 1000;
const PREPARE_TIMEOUT_MS = 180000;
const APPLY_TIMEOUT_MS = 60000;
const FONT_TIMEOUT_MS = 20000;

function openPdf(bytes) {
  return pdfjs.getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: false,
    fontExtraProperties: true,
    isEvalSupported: false,
    verbosity: 0,
  }).promise;
}

// destPage returns the 1-based page of a destination (a name or an explicit array), or 0.
async function destPage(doc, dest) {
  const explicit = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
  if (!Array.isArray(explicit) || explicit[0] === null || explicit[0] === undefined) return 0;
  if (Number.isInteger(explicit[0])) return explicit[0] + 1;
  return (await doc.getPageIndex(explicit[0])) + 1;
}

// measure reads a print back. It returns:
//   - numPages;
//   - the outline flattened in document order ({title, page});
//   - the page of every named destination among anchors;
//   - every link annotation to a named destination ({page, anchor}).
async function measure(bytes, anchors) {
  const doc = await openPdf(bytes);
  try {
    const outline = [];
    const walk = async (items) => {
      for (const item of items || []) {
        outline.push({title: String(item.title || ''), page: await destPage(doc, item.dest)});
        await walk(item.items);
      }
    };
    await walk(await doc.getOutline());
    const named = (await doc.getDestinations()) || {};
    const dests = new Map();
    for (const anchor of anchors) {
      if (!Object.prototype.hasOwnProperty.call(named, anchor)) continue;
      const page = await destPage(doc, named[anchor]);
      if (page > 0) dests.set(anchor, page);
    }
    const links = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      for (const annotation of await page.getAnnotations()) {
        if (annotation.subtype === 'Link' && typeof annotation.dest === 'string') links.push({page: n, anchor: annotation.dest});
      }
      page.cleanup();
    }
    return {numPages: doc.numPages, outline, dests, links};
  } finally {
    await doc.loadingTask.destroy();
  }
}

// planBook turns a measured print into the plan for the next print: {blanks, numbers, locators}. applied is the
// plan the measured print was made with.
//   - An index entry's primary page is its heading's page, else its named destination, else the page of the
//     nearest heading before it.
//   - Its secondary pages are the links to it from the body pages of Part I-IV chapters.
function planBook(book, prepared, measured, applied) {
  const headingPages = zipOutline(measured.outline, prepared.headings);
  const before = new Set(applied.blanks);
  const items = prepared.headings.map((h) => ({key: h.id, page: headingPages.get(h.id), parity: book.parity[h.id] || '', blank: before.has(h.id)}));
  items.push({key: LAST_KEY, page: measured.numPages, parity: 'even', blank: before.has(LAST_KEY)});
  const plan = planPages(items);
  const shift = pageShifter(items, plan);
  const numbers = {};
  for (const id of book.pnAnchors) {
    const page = plan.pages.get(id);
    if (!page) throw new Error('pdf: there is no page for #' + id);
    numbers[id] = String(page);
  }
  const starts = items.filter((it) => it.parity === 'odd');
  const tutorial = new Set(book.tutorialChapterIds);
  const indexed = new Set(book.indexAnchors);
  const mentions = new Map();
  for (const link of measured.links) {
    if (!indexed.has(link.anchor)) continue;
    let start = null;
    for (const s of starts) {
      if (s.page > link.page) break;
      start = s;
    }
    if (!start || !tutorial.has(start.key) || link.page === start.page) continue;
    if (!mentions.has(link.anchor)) mentions.set(link.anchor, []);
    mentions.get(link.anchor).push(shift(link.page));
  }
  const locators = {};
  for (const anchor of book.indexAnchors) {
    let primary = plan.pages.get(anchor);
    if (!primary && measured.dests.has(anchor)) primary = shift(measured.dests.get(anchor));
    if (!primary) primary = plan.pages.get(prepared.anchorHeadings[anchor]);
    if (!primary) throw new Error('pdf: there is no page for the index entry #' + anchor);
    locators[anchor] = formatLocators(primary, mentions.get(anchor) || []);
  }
  return {blanks: [...plan.blanks].sort(), numbers, locators};
}

function planText(plan) {
  return JSON.stringify({blanks: plan.blanks, numbers: plan.numbers, locators: plan.locators});
}

function planDiff(a, b) {
  const out = [];
  if (JSON.stringify(a.blanks) !== JSON.stringify(b.blanks)) out.push('blank pages before [' + a.blanks.join(', ') + '] then [' + b.blanks.join(', ') + ']');
  for (const key of Object.keys(b.numbers)) {
    if (a.numbers[key] !== b.numbers[key]) out.push('#' + key + ' ' + a.numbers[key] + ' then ' + b.numbers[key]);
  }
  for (const key of Object.keys(b.locators)) {
    if (JSON.stringify(a.locators[key]) !== JSON.stringify(b.locators[key])) out.push('index #' + key);
  }
  return out.slice(0, 8).join('; ');
}

function fontObject(page, id) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('pdf: the font ' + id + ' did not load')), FONT_TIMEOUT_MS);
    page.commonObjs.get(id, (font) => {
      clearTimeout(timer);
      resolve(font);
    });
  });
}

// verify is §9.4 step 5. A font counts as embedded when pdf.js found its font file, or when it is a Type 3 font
// (glyph outlines in the PDF itself). A failed font load reaches commonObjs as an error string.
async function verify(bytes, title) {
  const doc = await openPdf(bytes);
  try {
    const outline = await doc.getOutline();
    if (!Array.isArray(outline) || outline.length === 0) throw new Error('pdf: the PDF has no outline');
    if (doc.numPages < 1 || doc.numPages > MAX_PAGES) throw new Error('pdf: ' + doc.numPages + ' pages is outside 1 to ' + MAX_PAGES);
    const meta = await doc.getMetadata();
    const got = meta && meta.info ? meta.info.Title : undefined;
    if (got !== title) throw new Error('pdf: the metadata title is ' + JSON.stringify(got) + ', expected ' + JSON.stringify(title));
    const fonts = new Map();
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const ops = await page.getOperatorList();
      for (let i = 0; i < ops.fnArray.length; i++) {
        if (ops.fnArray[i] !== pdfjs.OPS.setFont) continue;
        const id = ops.argsArray[i][0];
        if (!fonts.has(id)) fonts.set(id, await fontObject(page, id));
      }
      page.cleanup();
    }
    if (fonts.size === 0) throw new Error('pdf: the PDF uses no fonts');
    const missing = [...fonts]
      .filter(([, font]) => !font || typeof font !== 'object' || !(font.isType3Font || !font.missingFile))
      .map(([id]) => id);
    if (missing.length) throw new Error('pdf: fonts not embedded: ' + missing.join(', '));
    return {fonts: fonts.size, type3: [...fonts.values()].filter((font) => font.isType3Font).length};
  } finally {
    await doc.loadingTask.destroy();
  }
}

// baseFontNames lists the BaseFont names in the PDF's font dictionaries, without subset prefix, for the log.
function baseFontNames(bytes) {
  const names = new Set();
  for (const m of bytes.toString('latin1').matchAll(/\/BaseFont\s*\/([A-Za-z0-9+_.#-]+)/g)) names.add(m[1].replace(/^[A-Z]{6}\+/, ''));
  return [...names].sort();
}

// renderPdf(ctx) writes ctx.outputs 'wasbas-handbook.pdf' and returns {pages, bytes}.
export async function renderPdf(ctx) {
  const book = buildPrintHtml(ctx);
  const server = await startServer(ctx);
  let browser = null;
  try {
    server.setPage(PRINT_PATH, book.html);
    browser = await launchChrome({log: ctx.log});
    const page = await browser.newPage();
    await page.setViewport(VIEW_WIDTH_PX, VIEW_HEIGHT_PX);
    await page.navigate(server.origin + PRINT_PATH);
    const prepared = await page.evaluate(inPageCall(pagePrepare, book.prepareData), PREPARE_TIMEOUT_MS);
    let applied = {blanks: [], numbers: {}, locators: {}};
    let final = null;
    for (let print = 1; print <= MAX_PRINTS; print++) {
      if (print > 1) await page.evaluate(inPageCall(pageApply, applied), APPLY_TIMEOUT_MS);
      const bytes = await page.printPdf();
      const measured = await measure(bytes, book.indexAnchors);
      const next = planBook(book, prepared, measured, applied);
      ctx.log('pdf: print ' + print + ': ' + measured.numPages + ' pages, ' + next.blanks.length + ' blank pages planned');
      if (print > 1 && planText(next) === planText(applied)) {
        final = {bytes, measured};
        break;
      }
      if (print === MAX_PRINTS) {
        throw new Error('pdf: the page numbers did not settle after ' + MAX_PRINTS + ' prints: ' + planDiff(applied, next));
      }
      applied = next;
    }
    if (book.indexAnchors.length > 0 && final.measured.links.length === 0) {
      ctx.log('pdf: the PDF has no links to named destinations; the index lists the entry pages only');
    }
    const checked = await verify(final.bytes, book.title);
    ctx.log('pdf: ' + checked.fonts + ' fonts embedded (' + checked.type3 + ' as Type 3): ' + (baseFontNames(final.bytes).join(', ') || 'no BaseFont names'));
    if (page.errors.length) throw new Error('pdf: the print page threw: ' + page.errors[0]);
    ctx.outputs.set('wasbas-handbook.pdf', final.bytes);
    return {pages: final.measured.numPages, bytes: final.bytes.length};
  } finally {
    if (browser) await browser.close();
    await server.close();
  }
}
```

- [ ] **Step 6: Check the syntax**

```bash
node --check scripts/wasbas-manual/pages.mjs && node --check scripts/wasbas-manual/pdf.mjs && echo syntax-ok
```
Expected: `syntax-ok`

- [ ] **Step 7: Impact analysis of the function that holds the hook**

```bash
grep -n "M3 stages: screenshots and PDF" scripts/wasbas-manual/build.mjs
fn=$(awk '/^(export )?(async )?function [A-Za-z0-9_]+/ { match($0, /function [A-Za-z0-9_]+/); name = substr($0, RSTART + 9, RLENGTH - 9) } /M3 stages: screenshots and PDF/ { print name; exit }' scripts/wasbas-manual/build.mjs); echo "enclosing function: ${fn:-top level}"; if [ -n "$fn" ]; then node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$fn" --direction upstream --repo .; fi
```
Expected:
- `grep` prints exactly one line.
- awk names the function that holds the hook (for example `main`), or `top level` when the hook is module code. Top-level code needs no impact run.
- The impact result is LOW or UNKNOWN: `build.mjs` is M1's new script, and only the npm scripts call it.

What to do with each impact result:
- CRITICAL: stop and report.
- HIGH: record it, then confirm the callers and go on.
- UNKNOWN: confirm the callers and go on.

To confirm the callers:
```bash
git grep -n "wasbas-manual/build.mjs" -- package.json scripts
```
Expected: only the `build:wasbas-manual` script in `package.json` (and comments in `scripts/wasbas-manual/`).

- [ ] **Step 8: Replace the M3 hook line in `build.mjs`**

Edit: `scripts/wasbas-manual/build.mjs`
Old:
```js
    // M3 stages: screenshots and PDF.
```
New:
```js
    // M3 stages (Part 0 §5.3), loaded only for a full build, so --html-only and --check never start Chrome or pdf.js.
    const {renderScreenshots} = await import('./screenshots.mjs');
    const {renderPdf} = await import('./pdf.mjs');
    const shots = await renderScreenshots(ctx);
    ctx.log(`screenshots: ${shots.rendered} rendered, ${shots.kept} kept`);
    ctx.pdfInfo = await renderPdf(ctx);
    ctx.log(`pdf: ${ctx.pdfInfo.pages} pages, ${ctx.pdfInfo.bytes} bytes`);
```
`ctx.pdfInfo` is the hand-over of CR-M3-2: M1's `writeBuildInfo` writes `pdf.pages` from it.

- [ ] **Step 9: Run the Node unit tests**

```bash
npm run test:wasbas-manual
```
Expected: exit 0. Both test files of the glob run: M1's `markdown.test.mjs` and `pages.test.mjs`. The output ends with `# fail 0`.

- [ ] **Step 10: Run the full build**

```bash
npm run build:wasbas-manual
```
Expected: exit 0 and, among M1's lines, in this order:
- `wasbas-manual: screenshot img/ex-<16 hex>.png: fixture-<n>, 640x360, …`: the fixture's `graphics frames=3` example. The size is whatever its `Screen` sets, and the run ends with `frame_limit after 3 frames` or `done after …`.
- `wasbas-manual: screenshots: 1 rendered, 0 kept`
- `wasbas-manual: pdf: print 1: …`, `wasbas-manual: pdf: print 2: …`, possibly `print 3`. Print 2 or print 3 settles.
- `wasbas-manual: pdf: <k> fonts embedded (…): <names>`
- `wasbas-manual: pdf: <N> pages, <M> bytes`, where N is even (about 16 for the fixture alone: cover, blank, half title, colophon, contents, part page, opener, body pages, index, last page, with blank pages so every start is on an odd page).

If the build stops with `pdf: outline entry … does not match the HTML headings`, the message shows both titles. Report it to the coordinator; it is a dry-run finding, not something to work around.

- [ ] **Step 11: Look at the book**

Read `ui/wasbas-manual/wasbas-handbook.pdf` with the Read tool (all pages; it is short).

Expected:
- Front matter:
  - Page 1: a dark cover with the part colour stripes on the left, the WasBas mark, "WasBas" and "Handbook", the subtitle, a faint code block and the edition.
  - Page 2: blank.
  - Page 3: the half title.
  - Page 4: the colophon at the foot.
  - Page 5: "Contents" with leader dots and real page numbers (no "0").
- Part I: a full-colour part page "Part I · Getting started" on an odd page. Then the fixture's opener on an odd page: green band, "CHAPTER", a big "90", the title "Fixture" and "In this chapter" with page numbers.
- Body pages:
  - The running head "90 · Fixture" in the outer top corner, and the folio in the outer bottom corner.
  - A green tab with "90" at the outer edge.
  - No running head on the opener.
  - Justified Inter text, code in JetBrains Mono, a framed example with an "Output" block and the screenshot.
- Index and back:
  - "Index" on an odd page, in two columns, with bold entry pages.
  - A dark last page on an even page.
- Every number in the contents equals the page index the viewer shows (H-8).

- [ ] **Step 12: Run the Go tests and the freshness check**

```bash
go test ./internal/wasbas/manual/... ./cmd/wasbas-dev -count=1
```
Expected: `ok` for each package. `fresh_test.go` checks the SHA-256 of the PDF and of the screenshot against `build.json` (CR-M3-2).

```bash
node scripts/wasbas-manual/build.mjs --check
```
Expected: exit 0 with M1's "up to date" message.

```bash
git status --short ui/wasbas-manual && node -e 'const b = require("./ui/wasbas-manual/build.json"); console.log(Object.keys(b.images).length, b.pdf.pages, b.pdf.sha256.length)'
```
Expected: exactly three entries: ` M ui/wasbas-manual/build.json`, `?? ui/wasbas-manual/img/ex-<16 hex>.png` and `?? ui/wasbas-manual/wasbas-handbook.pdf`. The `node` line prints `1 <N> 64`, with N the page count from Step 10.

- [ ] **Step 13: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas-manual): PDF page pass, outline check and the build hook" -- scripts/wasbas-manual/pages.mjs scripts/wasbas-manual/pages.test.mjs scripts/wasbas-manual/pdf.mjs scripts/wasbas-manual/build.mjs ui/wasbas-manual/build.json ui/wasbas-manual/wasbas-handbook.pdf ui/wasbas-manual/img/ex-*.png
```
Expected: detect-changes lists the new files and the changed function of `build.mjs` (partial results are expected here). The glob expands to the one fixture screenshot. The commit contains exactly these seven paths.

## Self-review

**Spec coverage (Part 0, M3 rows):**
- **§5.3 hook.** M3 replaces exactly the marker line. `renderScreenshots(ctx)` returns `{rendered, kept}`, writes only missing `img/ex-<h>.png` and keeps existing files. `renderPdf(ctx)` writes `wasbas-handbook.pdf` and returns `{pages, bytes}`.
- **§9.1 print HTML.** It holds cover, half title, colophon, contents, the chapters with their openers, the index and a last page. It links `/fonts/fonts.css`, `/fonts/jetbrains-mono.css`, M2's content CSS (as a layer, CR-M3-3) and `print.css`, all through serve.mjs.
- **§9.2 page geometry and type.** A4. Margins are 20/22 mm top and bottom, inner 22 mm and outer 18 mm, mirrored on right and left pages. Body is Inter 10/14.5 pt, h2 15 pt, h3 12 pt, code 8.6/12 pt JetBrains Mono, justified, `hyphens: manual`.
- **§9.3 named pages.** Each chapter has `ch-<id>` (as `:right` and `:left` rules) with the running head in the outer top box, `counter(page)` in the outer bottom box and a part-colour tab. `ch-<id>-open` has no boxes. Front matter, contents, part pages, index and last page have their own named pages.
- **§9.4 page pass.** The steps:
  1. A print with the outline.
  2. pdf.js reads the outline, which is zipped with the h1–h3 headings; a mismatch is an error.
  3. Blank pages go before even openers, with an accumulating shift (`planPages`, `pageShifter`). Contents and index numbers are filled.
  4. The book is reprinted until a print confirms its numbers, and fails after three prints.
  5. Verification: outline, 1–1000 pages, embedded fonts via `getOperatorList`, and the metadata title.

  Beyond §9.4, Contents, part pages and the index also start on odd pages, and the last page is even.
- **§9.5 screenshots.** The build compiles with `wasbas-dev build --profile release -o … --map …`. serve.mjs has the four mounts. The harness loads the scripts in runner order and drives `createRunnerSession` with its own `now`, `frame`, `tick` and `wait`, a canvas device, silent audio and assets from `/__assets/`. The build reads the picture with `canvas.toDataURL` at canvas size, and the print scales 640 px to 110 mm.
- **H-6 and H-7 (Chrome).** Chrome is found via `CHROME_BIN` or the standard paths. It gets its own temporary profile and `--remote-debugging-port=0`, and only its own child is stopped (`taskkill /pid … /T /F` on Windows).
- **H-8 page numbers.** `counter(page)` counts from the cover with no reset.
- **H-17 runtime.** The harness follows it, as described under §9.5.
- **Tests and freshness.** The only test file is `pages.test.mjs` (§13). Each task refreshes `build.json` (§10.2, CR-M3-4).
- **Assets.** No external URL or asset (H-5).

**Placeholder scan:** No `…` or TODO in code. Two values are found at execution time by commands:
- the function that holds the hook (Step 7, awk);
- the fixture screenshot's file name (the `ex-*.png` glob in the commit).

**Type consistency:**
- **print-html.mjs and pdf.mjs.** `buildPrintHtml` returns `{html, title, parity, pnAnchors, indexAnchors, tutorialChapterIds, prepareData}`, and pdf.mjs uses exactly these.
- **pagePrepare.** It returns `{headings: [{id, text, level}], anchorHeadings, irefs, long}`. `zipOutline` reads `id` and `text`.
- **Plans.** A plan is `{blanks: string[], numbers: {id: string}, locators: {anchor: [{text, primary}]}}`. `formatLocators` produces the locator tokens and `pageApply` consumes them.
- **Shared constants.** `LAST_KEY` (`wbm-last`) is both the `data-blank` key of the last page and the synthetic even item. `data-blank` keys equal the h1 ids (`wbm-contents`, `wbm-part-<id>`, chapter id, `wbm-index`).
- **Chrome page API.** `navigate`, `evaluate`, `setViewport`, `printPdf` and `errors` are used the same way in screenshots.mjs and pdf.mjs.
- **serve.mjs.** It exposes `{origin, setPage, close}`.
- **Hand-over to M1.** `ctx.pdfInfo` is set in the hook (CR-M3-2).

**Rules:**
- No backslash-u in any JS: `String.fromCodePoint` is used for the middle dot, ©, the en dash, the soft hyphen and the invisibles.
- All JS files are well under 1100 lines.
- Only Node built-ins and `pdfjs-dist` are used.
- English identifiers throughout.
- Commands are scoped: no `go build ./...`, and no repo-wide `go test`.

**Known risks for the dry run:**
- **Outline titles.** Chrome's outline titles must equal the heading text, including the visually hidden "Chapter 7 · " prefix. The zip error names the first difference.
- **Part tab position.** If Chrome ignores margins on margin boxes, the part tab sits at the top of the outer margin instead of in its part slot. This is cosmetic.
- **Named destinations.** If Chrome emits no named destinations, the index falls back to heading pages and lists entry pages only; a log line says so.
- **Type 3 fonts.** Variable Inter may be embedded as Type 3 fonts, which the check accepts.

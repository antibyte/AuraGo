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

// WasBas runner (P2 Part 0 §6.2, §6.3, §7.3). Browser-only classic script of the runner iframe
// (/api/desktop/wasbas/runner, opaque origin), loaded after core.js, console.js and screen-view.js.
// createRunnerSession(env) is the message protocol and the driver. It instantiates the module and drives
// wb_main / wb_resume like scripts/wasbas/node-host.mjs:runModule, but with real waiting: slices yield after
// 8 ms through a MessageChannel tick, Sleep ms waits ms real milliseconds, Sleep without a duration (or with a
// negative one) waits for a key without consuming it, and Input runs the in-console line editor. It keeps the
// InKey queue, overrides wb.timer and wb.inkey, renders at most once per animation frame and always before
// wb:exit, and maps exceptions like node-host. Every browser API comes through env, so
// scripts/wasbas/test-runner-unit.mjs drives a session in Node; boot() wires env to the page.
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});

  const SLICE_MS = 8;
  const SLEEP_STATUS_MS = 200;
  const STDOUT_FLUSH_MS = 100;
  const KEY_QUEUE_MAX = 64;
  const INPUT_MAX = 255;
  const RUN_ID_MAX = 64;
  const DETAIL_MAX = 2000;
  const WASM_MAX_BYTES = 64 * 1024 * 1024;
  const FUEL_MAX = 1000000000;
  const PROFILES = ['debug', 'ide', 'release'];

  // STREAM_KEEP bounds the stdout a run holds between flushes. A Release run has no fuel checks, so a loop that never
  // yields is never flushed (P2-16); past 2 × STREAM_KEEP code units the stream keeps only the last STREAM_KEEP, the
  // most the IDE console shows anyway (wasbas-console.js MAX_CHARS).
  const STREAM_KEEP = 200000;

  // boundStream wraps screen.print so the undrained stream stays within 2 × STREAM_KEEP code units; a cut inside a
  // surrogate pair moves one unit forward, like the console's trimFront. flushStdout resets screen.pendingUnits.
  function boundStream(screen) {
    if (!screen || typeof screen.print !== 'function') return;
    const print = screen.print;
    screen.pendingUnits = 0;
    screen.print = function (value) {
      const text = String(value);
      print(text);
      screen.pendingUnits += text.length;
      if (screen.pendingUnits <= 2 * STREAM_KEEP) return;
      const joined = screen.stream.join('');
      let cut = joined.length - STREAM_KEEP;
      const c = joined.charCodeAt(cut);
      if (c >= 0xdc00 && c <= 0xdfff) cut++;
      const kept = joined.slice(cut);
      screen.stream.length = 0;
      screen.stream.push(kept);
      screen.pendingUnits = kept.length;
    };
  }

  function isPlainObject(value) {
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  function isArrayBuffer(value) {
    return Object.prototype.toString.call(value) === '[object ArrayBuffer]';
  }

  // checkRunnerMessage returns a cleaned copy of an IDE message (wb:run, wb:stop, wb:focus; Part 0 §6.2) or
  // null. wb:run needs a non-empty ArrayBuffer; profile, fuel and debugMap fall back to safe defaults.
  function checkRunnerMessage(msg) {
    if (!isPlainObject(msg) || typeof msg.type !== 'string') return null;
    if (typeof msg.runId !== 'string' || msg.runId.length === 0 || msg.runId.length > RUN_ID_MAX) return null;
    if (msg.type === 'wb:stop' || msg.type === 'wb:focus') return { type: msg.type, runId: msg.runId };
    if (msg.type !== 'wb:run') return null;
    if (!isArrayBuffer(msg.wasm) || msg.wasm.byteLength === 0 || msg.wasm.byteLength > WASM_MAX_BYTES) return null;
    return {
      type: 'wb:run',
      runId: msg.runId,
      wasm: msg.wasm,
      debugMap: isPlainObject(msg.debugMap) ? msg.debugMap : {},
      profile: PROFILES.indexOf(msg.profile) >= 0 ? msg.profile : 'ide',
      fuel: Number.isInteger(msg.fuel) && msg.fuel >= 1 && msg.fuel <= FUEL_MAX ? msg.fuel : R.DEFAULT_FUEL,
    };
  }

  function intOr0(value) {
    return Number.isInteger(value) ? value : 0;
  }

  // errorPosition maps a statement id through the debug map: stmts[stmt] = [file, line, col, endLine, endCol]
  // and files[file] is the file name. An unknown id (a stack overflow uses -1) gives line 0, col 0, file ''.
  function errorPosition(debugMap, stmt) {
    const map = isPlainObject(debugMap) ? debugMap : {};
    const stmts = Array.isArray(map.stmts) ? map.stmts : [];
    const files = Array.isArray(map.files) ? map.files : [];
    const entry = Number.isInteger(stmt) && stmt >= 0 && stmt < stmts.length ? stmts[stmt] : null;
    if (!Array.isArray(entry)) return { line: 0, col: 0, file: '' };
    const file = Number.isInteger(entry[0]) && typeof files[entry[0]] === 'string' ? files[entry[0]] : '';
    return { line: intOr0(entry[1]), col: intOr0(entry[2]), file: file };
  }

  function errorText(err) {
    const text = err && typeof err.message === 'string' ? (err.name ? err.name + ': ' : '') + err.message : String(err);
    return text.slice(0, DETAIL_MAX);
  }

  function runtimeError(number, stmt, debugMap) {
    const pos = errorPosition(debugMap, stmt);
    return { number: number, message: R.runtimeMessage(number), line: pos.line, col: pos.col, file: pos.file };
  }

  // runnerExitInfo maps an exception out of wb_main / wb_resume to {status, exitCode, error, detail} like the
  // node-host classify: WasBasExit → done, WasBasRuntimeError → error, WasBasStop → stopped, a stack overflow
  // (RangeError; Firefox: InternalError "too much recursion") → error 28, anything else → trap.
  function runnerExitInfo(err, debugMap) {
    if (err instanceof R.WasBasExit) return { status: 'done', exitCode: err.code | 0, error: null, detail: '' };
    if (err instanceof R.WasBasRuntimeError) return { status: 'error', exitCode: 0, error: runtimeError(err.number, err.stmt, debugMap), detail: '' };
    if (err instanceof R.WasBasStop) return { status: 'stopped', exitCode: 0, error: null, detail: '' };
    if (err instanceof RangeError || (err && err.name === 'InternalError' && /recursion/i.test(String(err.message)))) {
      return { status: 'error', exitCode: 0, error: runtimeError(28, -1, debugMap), detail: '' };
    }
    return { status: 'trap', exitCode: 0, error: null, detail: errorText(err) };
  }

  function defaultInstantiate(bytes, imports) {
    return WebAssembly.compile(bytes).then(function (module) {
      return WebAssembly.instantiate(module, imports);
    });
  }

  // createRunnerSession(env) → {ready(), handle(msg) → Promise|undefined, keydown(event) → boolean}.
  // env: post(msg); view {render(screen, inputState)}; now() in ms; localSeconds(); tick(fn), frame(fn) and
  // wait(ms, fn), each returning a cancel function; focus(); instantiate(bytes, imports) → Promise of an
  // object with exports (optional; WebAssembly by default). keydown returns true when the key was used and
  // its default action must be prevented.
  function createRunnerSession(env) {
    const instantiate = typeof env.instantiate === 'function' ? env.instantiate : defaultInstantiate;
    let run = null;
    let lastRunId = '';
    let keys = '';
    let frameCancel = null;

    function post(msg) {
      try {
        env.post(msg);
      } catch (err) {
        // The parent window is gone; nobody is left to tell.
      }
    }

    // flushStdout sends the text printed since the last flush. The browser drains the stream, so its memory
    // stays bounded; screen.stdout() therefore means nothing in the runner.
    function flushStdout(r) {
      const screen = r.host.console;
      r.lastFlush = env.now();
      if (!screen || screen.stream.length === 0) return;
      const text = screen.stream.join('');
      screen.stream.length = 0;
      screen.pendingUnits = 0;
      if (text) post({ type: 'wb:stdout', runId: r.id, text: text });
    }

    function cancelFrame() {
      if (!frameCancel) return;
      const cancel = frameCancel;
      frameCancel = null;
      cancel();
    }

    function renderNow(r) {
      cancelFrame();
      if (!env.view || !r.host.console) return;
      try {
        env.view.render(r.host.console, r.input ? { text: r.input.text, cursor: r.input.cursor } : null);
      } catch (err) {
        console.error('wasbas runner: render failed', err);
      }
    }

    // requestFrame renders the current run and flushes its stdout on the next animation frame.
    function requestFrame() {
      if (frameCancel) return;
      frameCancel = env.frame(function () {
        frameCancel = null;
        const r = run;
        if (!r || r.ended) return;
        renderNow(r);
        flushStdout(r);
      });
    }

    function setState(r, state) {
      if (r.state === state) return;
      r.state = state;
      flushStdout(r);
      post({ type: 'wb:status', runId: r.id, state: state });
    }

    function cancelPending(r) {
      r.waitingKey = false;
      if (!r.cancel) return;
      const cancel = r.cancel;
      r.cancel = null;
      cancel();
    }

    function finish(r, info) {
      if (r.ended) return;
      r.ended = true;
      cancelPending(r);
      r.input = null;
      renderNow(r);
      flushStdout(r);
      post({ type: 'wb:exit', runId: r.id, status: info.status, exitCode: info.exitCode | 0, error: info.error || null, detail: info.detail || '' });
    }

    // drop ends a run without wb:exit: a new wb:run replaces it silently.
    function drop(r) {
      if (!r || r.ended) return;
      r.ended = true;
      cancelPending(r);
      r.host.requestStop();
    }

    function takeKey() {
      if (keys.length === 0) return '';
      const unit = keys.charAt(0);
      keys = keys.slice(1);
      return unit;
    }

    function step(r, call) {
      if (run !== r || r.ended) return;
      let status;
      try {
        status = call();
      } catch (err) {
        finish(r, runnerExitInfo(err, r.debugMap));
        return;
      }
      if (r.ended) return;
      if (status !== 1) {
        finish(r, { status: 'done', exitCode: 0 });
        return;
      }
      suspend(r);
    }

    // suspend carries out the pending request with real waiting (Part 0 §6.3). Sleeps shorter than
    // SLEEP_STATUS_MS keep the state running, so an animation loop does not flood the IDE with status changes.
    function suspend(r) {
      const request = r.host.pending || { kind: 'slice' };
      requestFrame();
      if (env.now() - r.lastFlush >= STDOUT_FLUSH_MS) flushStdout(r);
      if (request.kind === 'sleep' && request.ms >= 0) {
        if (request.ms >= SLEEP_STATUS_MS) setState(r, 'sleeping');
        r.cancel = env.wait(request.ms, function () {
          r.cancel = null;
          resume(r);
        });
      } else if (request.kind === 'sleep') {
        setState(r, 'waiting_key');
        r.waitingKey = true;
      } else if (request.kind === 'input') {
        r.input = { text: '', cursor: 0 };
        setState(r, 'input');
      } else {
        r.cancel = env.tick(function () {
          r.cancel = null;
          resume(r);
        });
      }
    }

    // resume continues the program. An Input line is pushed into host.stdin, so host.perform() does the P1
    // echo (print line + "\n") and stores the result exactly as the headless host does.
    function resume(r, line) {
      if (run !== r || r.ended) return;
      setState(r, 'running');
      r.lastYield = env.now();
      const host = r.host;
      step(r, function () {
        if (line !== undefined) host.stdin.push(line);
        host.perform();
        host.refillFuel();
        return host.exports.wb_resume();
      });
    }

    async function start(msg) {
      drop(run);
      cancelFrame();
      keys = '';
      const now = env.now();
      const r = { id: msg.runId, host: null, debugMap: msg.debugMap, state: 'running', ended: false, cancel: null, waitingKey: false, input: null, lastYield: now, lastFlush: now };
      const host = R.createHost({
        fuel: msg.fuel,
        sliceSuspends: function () {
          return env.now() - r.lastYield >= SLICE_MS;
        },
      });
      boundStream(host.console);
      host.wb.timer = function () {
        return env.localSeconds();
      };
      host.wb.inkey = function () {
        return host.writeStr(takeKey());
      };
      r.host = host;
      run = r;
      lastRunId = r.id;
      post({ type: 'wb:started', runId: r.id });
      if (env.focus) env.focus();
      requestFrame();
      let instance;
      try {
        instance = await instantiate(msg.wasm, { wb: host.wb });
      } catch (err) {
        finish(r, { status: 'trap', detail: ('instantiate: ' + (err && err.message ? err.message : String(err))).slice(0, DETAIL_MAX) });
        return;
      }
      if (run !== r || r.ended) return;
      r.lastYield = env.now();
      step(r, function () {
        const ex = instance.exports;
        host.bind(ex);
        if (typeof ex.wb_abi_version === 'function' && ex.wb_abi_version() !== R.ABI_VERSION) {
          throw new Error('module ABI version ' + ex.wb_abi_version() + ', runtime ' + R.ABI_VERSION);
        }
        host.refillFuel();
        return ex.wb_main();
      });
    }

    function handle(raw) {
      const msg = checkRunnerMessage(raw);
      if (!msg) return undefined;
      if (msg.type === 'wb:run') return start(msg);
      if (msg.type === 'wb:stop') {
        const r = run;
        if (r && r.id === msg.runId && !r.ended) {
          r.host.requestStop();
          finish(r, { status: 'stopped' });
        }
        return undefined;
      }
      if (env.focus) env.focus();
      return undefined;
    }

    // keydown: F5 and Shift+F5 go to the IDE (wb:key-shortcut with the last run id, '' before the first run);
    // while Input is pending the line editor takes the key; otherwise a readable key joins the InKey queue
    // (at most KEY_QUEUE_MAX code units, older ones dropped) and wakes a Sleep that waits for a key.
    function keydown(event) {
      if (!event || typeof event.key !== 'string') return false;
      if (event.key === 'F5' && !event.ctrlKey && !event.altKey && !event.metaKey) {
        post({ type: 'wb:key-shortcut', runId: lastRunId, key: event.shiftKey ? 'Shift+F5' : 'F5' });
        return true;
      }
      const r = run;
      if (!r || r.ended) return false;
      if (r.input) {
        const result = R.lineEditKey(r.input, event, INPUT_MAX);
        if (!result.handled) return false;
        if (result.submit) {
          const line = result.state.text;
          r.input = null;
          resume(r, line);
        } else {
          r.input = result.state;
          requestFrame();
        }
        return true;
      }
      const units = R.keyCodeUnits(event);
      if (!units) return false;
      keys = (keys + units).slice(-KEY_QUEUE_MAX);
      if (r.waitingKey) {
        r.waitingKey = false;
        resume(r);
      }
      return true;
    }

    function ready() {
      post({ type: 'wb:ready' });
    }

    return { ready: ready, handle: handle, keydown: keydown };
  }

  // localSeconds is Timer in the browser: real local seconds since midnight (P2-9).
  function localSeconds() {
    const d = new Date();
    return d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds() + d.getMilliseconds() / 1000;
  }

  // boot wires a session to the runner page: messages only from window.parent (an opaque origin cannot check
  // the sender's origin), replies to the origin in data-wb-parent, keys from the document.
  function boot() {
    const element = document.getElementById('wb-screen');
    const parentOrigin = document.documentElement.dataset.wbParent || '';
    if (!element || !parentOrigin || window.parent === window) return;
    const channel = new MessageChannel();
    let tickFn = null;
    channel.port1.onmessage = function () {
      const fn = tickFn;
      tickFn = null;
      if (fn) fn();
    };
    const focusScreen = function () {
      element.focus({ preventScroll: true });
    };
    const session = createRunnerSession({
      post: function (msg) {
        window.parent.postMessage(msg, parentOrigin);
      },
      view: R.createScreenView(element),
      now: function () {
        return performance.now();
      },
      localSeconds: localSeconds,
      tick: function (fn) {
        tickFn = fn;
        channel.port2.postMessage(0);
        return function () {
          if (tickFn === fn) tickFn = null;
        };
      },
      frame: function (fn) {
        const id = requestAnimationFrame(fn);
        return function () {
          cancelAnimationFrame(id);
        };
      },
      wait: function (ms, fn) {
        const id = setTimeout(fn, ms);
        return function () {
          clearTimeout(id);
        };
      },
      focus: focusScreen,
    });
    window.addEventListener('message', function (event) {
      if (event.source !== window.parent) return;
      session.handle(event.data);
    });
    document.addEventListener('keydown', function (event) {
      if (session.keydown(event)) event.preventDefault();
    });
    element.addEventListener('pointerdown', focusScreen);
    session.ready();
  }

  R.checkRunnerMessage = checkRunnerMessage;
  R.runnerExitInfo = runnerExitInfo;
  R.createRunnerSession = createRunnerSession;
  R.STREAM_KEEP = STREAM_KEEP;
  // The runner page loads this script in <head>, before #wb-screen exists, so boot waits for the parsed document.
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof document.getElementById === 'function') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
    else boot();
  }
})();

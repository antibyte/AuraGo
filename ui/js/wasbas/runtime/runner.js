// WasBas runner (P2 Part 0 §6.2, §6.3, §7.3; P3 Part 0 §6.1, §7.10). Browser-only classic script of the runner
// iframe (/api/desktop/wasbas/runner, opaque origin), loaded after core.js, console.js, gfx2d.js, gfx-webgl.js,
// input.js, audio.js, qb-screen.js, storage.js, gui.js and screen-view.js. P5b: boot draws the graphics canvas with WebGL2 when it can.
// createRunnerSession(env) is the message protocol and the driver. It instantiates the module and drives
// wb_main / wb_resume like scripts/wasbas/node-host.mjs:runModule, but with real waiting: slices yield after
// 8 ms through a MessageChannel tick, Sleep ms waits ms real milliseconds, Sleep without a duration (or with a
// negative one) waits for a key without consuming it, and Input runs the in-console line editor. It keeps the
// InKey queue, overrides wb.timer and wb.inkey, renders at most once per animation frame and always before
// wb:exit, and maps exceptions like node-host. Every browser API comes through env, so
// scripts/wasbas/test-runner-unit.mjs drives a session in Node; boot() wires env to the page.
// P3: Flip waits for an animation frame (and SetFPS), advances the frame and presents the back buffer; LoadImage
// and LoadSound ask the IDE for the asset (wb:asset-request / wb:asset, 30 s timeout) and decode it; key, pointer
// and wheel events feed host.input; a suspended audio context is reported once per run with wb:audio-blocked.
// P6: a module that imports wb_g3d or wb_phys first loads the 3D runtime files and vendor bundles it needs (start, boot).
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
  const ASSET_TIMEOUT_MS = 30000;
  const ASSET_REQ_MAX = 2147483647;
  const DEVICE_STATES = ['on', 'off', 'denied', 'unavailable'];
  const MIC_CHUNK_MAX = 4800;
  const CAM_SIDE_MAX = 2048;
  const SEQ_MAX = 2147483647; // sequence numbers of wb:mic, wb:cam and wb:levels (the acks echo them)
  const ASSET_MAX_BYTES = 16 * 1024 * 1024;
  const ASSET_ERRORS = ['not_found', 'too_large', 'bad_path', 'no_project', 'network'];
  // STORE_POST_MS is the shortest time between two wb:store posts at yields (P4c Part K, J.10).
  const STORE_POST_MS = 500;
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
  // checkAssetMessage rebuilds a wb:asset reply (P3 Part 0 §6.1) with exactly its fields, or returns null:
  // reqId 1…2147483647, ok a boolean, bytes an ArrayBuffer of at most 16 MiB or null, error null or a known code.
  function checkAssetMessage(msg) {
    if (!Number.isInteger(msg.reqId) || msg.reqId < 1 || msg.reqId > ASSET_REQ_MAX || typeof msg.ok !== 'boolean') return null;
    if (msg.bytes !== null && !(isArrayBuffer(msg.bytes) && msg.bytes.byteLength <= ASSET_MAX_BYTES)) return null;
    if (msg.error !== null && ASSET_ERRORS.indexOf(msg.error) < 0) return null;
    return { type: 'wb:asset', runId: msg.runId, reqId: msg.reqId, ok: msg.ok, bytes: msg.bytes, error: msg.error };
  }

  const validSeq = (n) => Number.isInteger(n) && n >= 1 && n <= SEQ_MAX;
  // Only 1..8 complete numeric layers can reach the dedicated effect preview.
  function checkRunnerMessage(msg) {
    if (!isPlainObject(msg) || typeof msg.type !== 'string') return null;
    if (typeof msg.runId !== 'string' || msg.runId.length === 0 || msg.runId.length > RUN_ID_MAX) return null;
    const fx = msg.effectValues;
    if (msg.type === 'wb:effect-values' || (msg.type === 'wb:run' && fx !== undefined)) {
      if (!Array.isArray(fx) || !fx.length || fx.length > 96 || fx.length % 12 || ![...fx].every(n => Number.isFinite(n) && Math.abs(n) <= 2147483648)) return null;
      if (msg.type === 'wb:effect-values') return { type: msg.type, runId: msg.runId, effectValues: fx.slice() };
    }
    if (msg.type === 'wb:download-result') return WasBasForms.downloadResultMessage(msg);
    if (msg.type === 'wb:stop' || msg.type === 'wb:focus') return { type: msg.type, runId: msg.runId };
    if (msg.type === 'wb:asset') return checkAssetMessage(msg);
    if (/^wb:(ai|tts)-/.test(msg.type)) return msg; // ai.js and tts.js check the fields
    if ((msg.type === 'wb:net-result' || msg.type === 'wb:host-result') && isPlainObject(msg.result) && Number.isInteger(msg.result.id)) {
      return { type: msg.type, runId: msg.runId, result: msg.result };
    }
    if (msg.type === 'wb:device' && (msg.kind === 'mic' || msg.kind === 'cam') && DEVICE_STATES.indexOf(msg.state) >= 0) {
      return { type: msg.type, runId: msg.runId, kind: msg.kind, state: msg.state };
    }
    if (msg.type === 'wb:mic') {
      const samples = msg.samples;
      if (!(samples instanceof Float32Array) || samples.length < 1 || samples.length > MIC_CHUNK_MAX || !validSeq(msg.seq)) return null;
      return { type: msg.type, runId: msg.runId, samples: samples, seq: msg.seq };
    }
    if (msg.type === 'wb:cam') {
      const frame = msg.frame;
      const ok = frame && typeof frame === 'object' && Number.isInteger(msg.width) && Number.isInteger(msg.height) && validSeq(msg.seq) &&
        msg.width >= 1 && msg.width <= CAM_SIDE_MAX && msg.height >= 1 && msg.height <= CAM_SIDE_MAX &&
        frame.width === msg.width && frame.height === msg.height && (typeof ImageBitmap !== 'function' || frame instanceof ImageBitmap); // exact size, real bitmap
      if (!ok) {
        if (frame && typeof frame.close === 'function') frame.close();
        return null;
      }
      return { type: msg.type, runId: msg.runId, frame: frame, width: msg.width, height: msg.height, seq: msg.seq };
    }
    if (msg.type === 'wb:levels') {
      const levels = msg.levels;
      if (levels !== null) {
        if (!Array.isArray(levels) || levels.length !== 4) return null;
        for (const x of levels) if (!Number.isFinite(x) || x < 0 || x > 1) return null;
      }
      return validSeq(msg.seq) ? { type: msg.type, runId: msg.runId, levels: levels && levels.slice(), seq: msg.seq } : null;
    }
    if (msg.type !== 'wb:run') return null;
    if (!isArrayBuffer(msg.wasm) || msg.wasm.byteLength === 0 || msg.wasm.byteLength > WASM_MAX_BYTES) return null;
    return {
      type: 'wb:run',
      runId: msg.runId,
      wasm: msg.wasm, ...(fx ? { effectValues: fx.slice() } : {}),
      debugMap: isPlainObject(msg.debugMap) ? msg.debugMap : {},
      profile: PROFILES.indexOf(msg.profile) >= 0 ? msg.profile : 'ide',
      fuel: Number.isInteger(msg.fuel) && msg.fuel >= 1 && msg.fuel <= FUEL_MAX ? msg.fuel : R.DEFAULT_FUEL,
      ...(isPlainObject(msg.hostInfo) ? { hostInfo: msg.hostInfo } : {}),
      store: isPlainObject(msg.store) && msg.store.version === 1 ? msg.store : null,
      ...(typeof MessagePort === 'function' && msg.devicePort instanceof MessagePort ? { devicePort: msg.devicePort } : {}),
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
  // runtimeError positions error number at stmt. An uncaught exception (error 1000) carries its message as
  // detail: error.message becomes "Unhandled exception: <detail>" and error.detail holds it, clipped to
  // DETAIL_MAX (P4a Part 0 section 9.2, Part E change request 8). Other errors keep their shape.
  function runtimeError(number, stmt, debugMap, detail) {
    const pos = errorPosition(debugMap, stmt);
    const error = { number: number, message: R.runtimeMessage(number), line: pos.line, col: pos.col, file: pos.file };
    if (typeof detail === 'string' && detail) {
      error.detail = detail.slice(0, DETAIL_MAX);
      error.message += ': ' + error.detail;
    }
    return error;
  }
  // runnerExitInfo maps an exception out of wb_main / wb_resume to {status, exitCode, error, detail} like the
  // node-host classify: WasBasExit → done, WasBasRuntimeError → error, WasBasStop → stopped, a stack overflow
  // (RangeError; Firefox: InternalError "too much recursion") → error 28, anything else → trap.
  function runnerExitInfo(err, debugMap) {
    if (err instanceof R.WasBasExit) return { status: 'done', exitCode: err.code | 0, error: null, detail: '' };
    if (err instanceof R.WasBasRuntimeError) return { status: 'error', exitCode: 0, error: runtimeError(err.number, err.stmt, debugMap, err.detail), detail: '' };
    if (err instanceof R.WasBasStop) return { status: 'stopped', exitCode: 0, error: null, detail: '' };
    if (err instanceof RangeError || (err && err.name === 'InternalError' && /recursion/i.test(String(err.message)))) {
      return { status: 'error', exitCode: 0, error: runtimeError(28, -1, debugMap), detail: '' };
    }
    return { status: 'trap', exitCode: 0, error: null, detail: errorText(err) };
  }
  // canvasPoint maps client coordinates to screen pixels. The canvas fills its box with object-fit: contain, so
  // the picture is the largest w × h rectangle centred in rect.
  function canvasPoint(rect, w, h, clientX, clientY) {
    if (!rect || !(rect.width > 0) || !(rect.height > 0) || !(w > 0) || !(h > 0)) return { x: 0, y: 0 };
    const scale = Math.min(rect.width / w, rect.height / h);
    const left = rect.left + (rect.width - w * scale) / 2;
    const top = rect.top + (rect.height - h * scale) / 2;
    return { x: (clientX - left) / scale, y: (clientY - top) / scale };
  }

  function defaultInstantiate(bytes, imports) {
    // A program with threads hands over the module it compiled for wb_par.
    return (bytes instanceof WebAssembly.Module ? Promise.resolve(bytes) : WebAssembly.compile(bytes)).then(function (module) {
      return WebAssembly.instantiate(module, imports);
    });
  }
  // createRunnerSession(env) → {ready(), handle(msg) → Promise|undefined, keydown(event) → boolean, keyup(event),
  // blur(), pointer(kind, event, rect), wheel(event)}.
  // env: post(msg); view {render(screen, inputState)}; now() in ms; localSeconds(); tick(fn), frame(fn) and
  // wait(ms, fn), each returning a cancel function; focus(); instantiate(bytes, imports) → Promise of an
  // object with exports (optional; WebAssembly by default). keydown returns true when the key was used and
  // its default action must be prevented. P3 adds optional env fields: gfxDevice (R.createCanvasDevice),
  // audioDevice (R.createAudioDevice), gamepads() and showCanvas(visible). pointer's kind is 'down', 'move',
  // 'up' or 'cancel'; rect is the canvas's client rect. P6: env.loadScripts(list) loads the on-demand scripts
  // ({dir, file} of R.scriptsFor) and rejects with an Error whose message is the file that failed.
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
      const screen = r.host ? r.host.console : null;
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
    // showGraphics shows the canvas once the program has opened the graphics screen (P3-4) and, until the first
    // Flip, presents the back buffer (P3-5). While a Flip waits it does not present: that Flip presents itself.
    function showGraphics(r) {
      const g = r.host.gfx;
      if (!g || !g.open) return;
      if (!r.canvasShown) {
        r.canvasShown = true;
        if (env.showCanvas) env.showCanvas(true);
      }
      if (!r.flipped && !r.flipping && env.gfxDevice) env.gfxDevice.present();
    }
    // qbFlush calls the wb_qb_flush export (P4c Part 0 section 8.5), which presents the QB framebuffer when it
    // changed: from requestFrame at most once per animation frame while the program yields, until the first Flip
    // (CR-G4), and from finish unless the run trapped. It returns '' or, when the flush threw, the trap detail.
    function qbFlush(r) {
      const ex = r.host.exports;
      if (!ex || typeof ex.wb_qb_flush !== 'function') return '';
      try {
        ex.wb_qb_flush();
      } catch (err) {
        return ('wb_qb_flush: ' + errorText(err)).slice(0, DETAIL_MAX);
      }
      return '';
    }

    // showQb shows the QB canvas through the optional env.showQb(visible) while host.qbScreen is in a graphics
    // mode (P4c Part G), and the console after SCREEN 0. A pending Input shows the console too, so its line
    // editor stays usable; the canvas returns with the next render after Enter. start hands the optional
    // env.qbDevice (R.createQbDevice) to qb-screen.js.
    function showQb(r) {
      const qb = r.host.qbScreen;
      const visible = !!qb && qb.w > 0 && !r.input;
      if (visible === (r.qbShown === true)) return;
      r.qbShown = visible;
      if (env.showQb) env.showQb(visible);
    }

    function renderNow(r) {
      cancelFrame();
      showGraphics(r);
      showQb(r);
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
        const qbError = r.flipped ? '' : qbFlush(r);
        if (qbError) {
          finish(r, { status: 'trap', detail: qbError });
          return;
        }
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

    // checkAudio posts wb:audio-blocked once per run when the program used sound and the audio context is still
    // suspended (P3-18).
    function checkAudio(r) {
      if (r.audioPosted || !r.host.snd || !r.host.snd.used || !env.audioDevice || !env.audioDevice.blocked()) return;
      r.audioPosted = true;
      post({ type: 'wb:audio-blocked', runId: r.id });
    }

    // postStore posts wb:store with a snapshot of the committed store (P4c Part K, J.10) when it changed since the
    // last post: at a yield at most every STORE_POST_MS, at exit (force) always. The IDE saves it.
    function postStore(r, force) {
      const storage = r.host ? r.host.storage : null;
      if (!storage || storage.changes === r.storeChanges) return;
      const now = env.now();
      if (!force && now - r.storeAt < STORE_POST_MS) return;
      r.storeChanges = storage.changes;
      r.storeAt = now;
      post({ type: 'wb:store', runId: r.id, store: storage.snapshot() });
    }

    // finish ends a run with wb:exit. Any end except done also silences the run's sounds and queued tones; done stops
    // only the looping voices, so one-shot sounds and tones play out. A run that ends while its on-demand scripts load
    // has no host yet (P6 Part 0 §4.3) and only says wb:exit.
    function finish(r, info) {
      if (r.ended) return;
      r.ended = true;
      if (!r.host) {
        cancelPending(r);
        post({ type: 'wb:exit', runId: r.id, status: info.status, exitCode: info.exitCode | 0, error: info.error || null, detail: info.detail || '' });
        return;
      }
      const qbError = info.status === 'trap' ? '' : qbFlush(r);
      if (qbError) info = { status: 'trap', detail: qbError };
      cancelPending(r);
      const threads = parStop(r);
      r.input = null;
      renderNow(r);
      flushStdout(r);
      checkAudio(r);
      if (env.audioDevice) {
        if (info.status !== 'done') env.audioDevice.reset();
        else if (typeof env.audioDevice.stopLooped === 'function') env.audioDevice.stopLooped();
      }
      // Every end commits open files (CLOSE 0, P4b-30) and sends a changed store before wb:exit (CR-J8).
      if (r.host && r.host.storage) r.host.storage.closeAll();
      disposeG3d(r);
      if (r.host.gui) r.host.gui.dispose();
      postStore(r, true);
      const exit = { type: 'wb:exit', runId: r.id, status: info.status, exitCode: info.exitCode | 0, error: info.error || null, detail: info.detail || '' };
      if (threads > 0) exit.threads = threads;
      post(exit);
    }

    // parStop ends the worker instances of a run (par.js) and returns how many threads were still running (C11).
    function parStop(r) {
      const host = r.host;
      const running = host && host.parStat ? Math.min(Math.max(host.parStat.running | 0, 0), 1000000) : 0;
      if (host && host.parDispose) host.parDispose();
      return running;
    }

    // disposeG3d frees the run's Rapier world (P6 Part D, change request D2) and the GPU resources of its real 3D scene
    // (P6 Part 0 §7.2) when the run ends and when a new run drops it. A run can have a world without a scene, and a
    // disposed world ignores a second dispose. A failure here never keeps the run from ending.
    function disposeG3d(r) {
      const phys = r.host ? r.host.phys : null;
      if (phys && phys.sim) {
        try {
          phys.sim.dispose();
        } catch (err) {
          console.warn('wasbas: freeing the physics world failed', err);
        }
      }
      const g = r.host ? r.host.g3d : null;
      if (!g || g.model || !R.g3dRender) return;
      try {
        R.g3dRender.dispose(g);
      } catch (err) {
        console.warn('wasbas: freeing the 3D scene failed', err);
      }
    }

    // drop ends a run without wb:exit: a new wb:run replaces it silently.
    function drop(r) {
      if (!r || r.ended) return;
      r.ended = true;
      cancelPending(r);
      if (r.host) {
        r.host.requestStop();
        parStop(r);
        if (r.host.gui) r.host.gui.dispose();
        disposeG3d(r);
      }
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
      checkAudio(r);
      postStore(r, false);
      if (request.kind === 'flip' || request.kind === 'asset') {
        // The runner performs these itself (P3 Part 0 §7.10), so host.perform() in resume finds nothing to do.
        r.host.pending = null;
        if (request.kind === 'flip') waitFlip(r);
        else requestAsset(r, request);
      } else if (request.kind === 'sleep' && request.ms >= 0) {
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
      } else if (['mic', 'cam', 'ai', 'tts'].includes(request.kind) && r.host.awaiters && typeof r.host.awaiters[request.kind] === 'function') {
        // A device request waits for the consent bar or the recording (mic.js, cam.js). The awaiter stores the answer
        // in host.result.i32; a synchronous answer resumes on the next tick, so a loop cannot grow the stack.
        r.host.pending = null;
        awaitDevice(r, request);
      } else if (request.kind === 'par' && r.host.parAwait) {
        // Worker messages wake the run (par.js); block 0 waits one tick.
        r.cancel = r.host.parAwait(request, env.tick, function () {
          r.cancel = null;
          resume(r);
        });
      } else {
        r.cancel = env.tick(function () {
          r.cancel = null;
          resume(r);
        });
      }
    }

    function awaitDevice(r, request) {
      let sync = true;
      let fired = false;
      const wake = function () {
        r.cancel = null;
        resume(r);
      };
      r.cancel = function () {
        fired = true;
      };
      r.host.awaiters[request.kind](request, function () {
        if (fired) return;
        fired = true;
        if (sync) r.cancel = env.tick(wake);
        else wake();
      });
      sync = false;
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

    // waitFlip waits for the next animation frame and, with SetFPS n > 0, until 1000/n − 1 ms have passed since
    // the last present (P3 Part 0 §7.10).
    function waitFlip(r) {
      r.flipping = true;
      r.cancel = env.frame(function () {
        r.cancel = null;
        const now = env.now();
        const fps = r.host.gfx ? r.host.gfx.fps : 0;
        if (fps > 0 && r.lastPresent !== null && now - r.lastPresent < 1000 / fps - 1) {
          waitFlip(r);
          return;
        }
        flipNow(r, now);
      });
    }

    // flipNow completes a Flip: the frame advance of P3 §7.5, one present, then the program continues.
    function flipNow(r, now) {
      r.flipping = false;
      try {
        r.host.performers.flip(now);
      } catch (err) {
        finish(r, runnerExitInfo(err, r.debugMap));
        return;
      }
      r.flipped = true;
      r.lastPresent = now;
      showGraphics(r);
      // A QB frame sync (WAIT &H3DA, 8; CR-G4) also Flips; only an open gfx2d screen has a back buffer to show.
      if (env.gfxDevice && r.host.gfx && r.host.gfx.open) env.gfxDevice.present();
      resume(r);
    }

    // requestAsset asks the IDE for an asset (wb:asset-request). The matching wb:asset reply, the 30 s timeout or
    // Stop ends the wait; a wait of SLEEP_STATUS_MS or more shows the state loading.
    function requestAsset(r, request) {
      const reqId = r.assetSeq >= ASSET_REQ_MAX ? 1 : r.assetSeq + 1;
      r.assetSeq = reqId;
      r.asset = { reqId: reqId, request: request };
      const status = env.wait(SLEEP_STATUS_MS, function () {
        if (r.asset && r.asset.reqId === reqId) setState(r, 'loading');
      });
      const timeout = env.wait(ASSET_TIMEOUT_MS, function () {
        assetReply(r, reqId, null);
      });
      r.cancel = function () {
        status();
        timeout();
      };
      post({ type: 'wb:asset-request', runId: r.id, reqId: reqId, path: request.path });
    }

    // decodeAsset decodes the bytes of a wb:asset reply. kind is the decoder a host module registered for the type in
    // host.assetKinds (P6 Part 0 §4.3: gfx3d.js's mesh and texture), called with the runner env; images and sounds
    // keep their devices.
    function decodeAsset(kind, type, bytes) {
      return new Promise(function (resolve) {
        if (kind) {
          resolve(kind.decode(bytes, env));
        } else if (type === 'image') {
          if (!env.gfxDevice) throw new Error('no canvas device');
          resolve(env.gfxDevice.decodeImage(bytes));
        } else {
          resolve(env.audioDevice ? env.audioDevice.decodeSound(bytes) : null);
        }
      });
    }

    // assetReply ends the wait for reqId with a wb:asset reply, or with null after the timeout. It decodes the
    // bytes and resumes with the new handle in host.result.i32, or with error 53 (7 for too many images) in
    // host.result.error, which the res_i32 fetch raises (P3 §7.7). P6: a type in host.assetKinds decodes and adds
    // itself; a WasBasRuntimeError from it keeps its number and detail (73 with its reason), any other failure is 53.
    function assetReply(r, reqId, msg) {
      if (run !== r || r.ended || !r.asset || r.asset.reqId !== reqId) return;
      const request = r.asset.request;
      r.asset = null;
      cancelPending(r);
      const host = r.host;
      const kinds = host.assetKinds;
      const kind = kinds && Object.prototype.hasOwnProperty.call(kinds, request.type) ? kinds[request.type] : null;
      const fail = function (err) {
        const known = err instanceof R.WasBasRuntimeError;
        host.result.error = { number: known ? err.number : 53, stmt: request.stmt, detail: known ? String(err.detail || '').slice(0, 200) : '' };
        resume(r);
      };
      if (!msg || !msg.ok || !msg.bytes) {
        fail(null);
        return;
      }
      // A sound's 16 kHz PCM (plan C6) is computed before decodeAudioData detaches the bytes.
      let pcm = null;
      if (!kind && request.type !== 'image') {
        try {
          pcm = R.wav16k(msg.bytes);
        } catch (err) {
          pcm = null;
        }
      }
      decodeAsset(kind, request.type, msg.bytes).then(function (decoded) {
        if (run !== r || r.ended) return;
        try {
          if (kind) host.result.i32 = kind.add(decoded, request.stmt);
          else host.result.i32 = request.type === 'image' ? host.gfx.addImage(decoded.width, decoded.height, decoded.data, request.stmt) : host.snd.addSound(decoded, pcm);
        } catch (err) {
          fail(err);
          return;
        }
        resume(r);
      }, function (err) {
        if (run === r && !r.ended) fail(err);
      });
    }

    // loadScripts loads on-demand scripts through env.loadScripts (boot); an env without it fails on the first file.
    function loadScripts(list) {
      return typeof env.loadScripts === 'function' ? env.loadScripts(list) : Promise.reject(new Error(list[0].file));
    }

    async function start(msg) {
      // Device traffic (wb:device, wb:mic, wb:cam, wb:levels) arrives on this private port, not on window.
      if (msg.devicePort) msg.devicePort.onmessage = (event) => handle(event.data);
      drop(run);
      cancelFrame();
      keys = '';
      const now = env.now();
      const r = {
        id: msg.runId, host: null, debugMap: msg.debugMap, state: 'running', ended: false, cancel: null, waitingKey: false, input: null, lastYield: now, lastFlush: now,
        flipping: false, flipped: false, lastPresent: null, canvasShown: false, asset: null, assetSeq: 0, audioPosted: false,
        effectValues: msg.effectValues, storeChanges: 0, storeAt: now - STORE_POST_MS,
      };
      if (env.showCanvas) env.showCanvas(false);
      if (env.showQb) env.showQb(false);
      if (env.audioDevice) env.audioDevice.reset();
      run = r;
      lastRunId = r.id;
      post({ type: 'wb:started', runId: r.id });
      if (!r.effectValues && env.focus) env.focus();
      // P6 (P6 Part 0 §4.3): a module that imports wb_g3d or wb_phys first loads the runtime files and vendor bundles
      // that R.ON_DEMAND lists for it, in state loading. Console and 2D modules need none and start as before. r.host
      // stays null until the load ends; a wb:stop or a new wb:run in between ends this run.
      // A wb_phys module whose scripts an earlier run loaded still awaits R.initVendor, so a Rapier init that failed
      // then is tried again; only a load shows the state loading.
      const modules = R.importModules(msg.wasm) || [];
      const need = R.scriptsFor(modules, true);
      if (need.length > 0 || modules.indexOf('wb_phys') >= 0) {
        if (need.length > 0) setState(r, 'loading');
        let failed = '';
        try {
          if (need.length > 0) await loadScripts(need);
          await R.initVendor();
        } catch (err) {
          failed = err && err.message ? err.message : String(err);
        }
        if (run !== r || r.ended) return;
        if (failed) {
          finish(r, { status: 'trap', detail: ('load: ' + failed).slice(0, DETAIL_MAX) });
          return;
        }
        setState(r, 'running');
      }
      // wb_par, wb_ai and wb_tts modules are compiled here: par.js shares the Module, ai.js and tts.js read its imports.
      let wasmModule = null;
      if (modules.indexOf('wb_par') >= 0 || modules.indexOf('wb_ai') >= 0 || modules.indexOf('wb_tts') >= 0) {
        try {
          wasmModule = await WebAssembly.compile(msg.wasm);
        } catch (err) {
          wasmModule = null;
        }
        if (run !== r || r.ended) return;
      }
      let host;
      try {
        host = R.createHost({
          wasmModule: wasmModule,
          scriptBase: env.scriptBase || '',
          fuel: msg.fuel,
          sliceSuspends: function () {
            return env.now() - r.lastYield >= SLICE_MS;
          },
          recordCommands: false,
          gfxDevice: env.gfxDevice || null,
          guiCanvas: env.guiCanvas || null,
          hostInfo: msg.hostInfo,
          hostRequest: request => post({ type:'wb:host', runId:r.id, request }),
          network: request => post({ type:'wb:net', runId:r.id, request }),
          qbDevice: env.qbDevice || null,
          audioDevice: env.audioDevice || null,
          gamepads: env.gamepads || null,
          store: msg.store, effectValues: r.effectValues ? () => r.effectValues.join(' ') : null,
          device: msg => post({ ...msg, runId: r.id }),
        });
      } catch (err) {
        // run is already r and wb:started was posted, so a failing installer must end the run (P6 Part A security review).
        finish(r, { status: 'trap', detail: ('createHost: ' + errorText(err)).slice(0, DETAIL_MAX) });
        return;
      }
      boundStream(host.console);
      host.downloadText = (name, format, text) => post({ type:'wb:download', runId:r.id, name, format, text });
      if (wasmModule) {
        host.onParStat = function (stat) {
          post({ type: 'wb:threads', runId: r.id, running: Math.min(Math.max(stat.running | 0, 0), 1000000), total: Math.min(Math.max(stat.total | 0, 0), 1000000), mode: host.parMode === 'workers' ? 'workers' : 'inline' });
        };
      }
      host.wb.timer = () => env.localSeconds();
      host.wb.inkey = () => host.writeStr(takeKey());
      r.host = host;
      requestFrame();
      let instance;
      try {
        instance = await instantiate(wasmModule || msg.wasm, host.imports);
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
      if (msg.type === 'wb:effect-values') {
        if (run?.effectValues && !run.ended && run.id === msg.runId) run.effectValues = msg.effectValues;
        return undefined;
      }
      if (msg.type === 'wb:host-result') {
        if (run && run.id === msg.runId && !run.ended) {
          if (msg.result.id < 0) run.host?.speechReply?.(msg.result);
          else run.host?.serviceReply?.(msg.result);
        }
        return undefined;
      }
      if (msg.type === 'wb:net-result') {
        if (run && run.id === msg.runId && !run.ended) run.host?.networkReply?.(msg.result);
        return undefined;
      }
      if (/^wb:(ai|tts)-/.test(msg.type)) {
        if (run && run.id === msg.runId && !run.ended) run.host?.[msg.type.startsWith('wb:ai-') ? 'aiDev' : 'ttsDev']?.message(msg);
        return undefined;
      }
      if (msg.type === 'wb:levels') {
        const r = run;
        if (r && r.id === msg.runId && !r.ended) {
          if (r.host && r.host.snd) r.host.snd.mic = msg.levels;
          post({ type: 'wb:mic-ack', runId: r.id, seq: msg.seq });
        }
        return undefined;
      }
      if (msg.type === 'wb:download-result') {
        if (run && run.id === msg.runId && !run.ended) run.host?.gui?.downloadResult(msg.name, msg.ok);
        return undefined;
      }
      if (msg.type === 'wb:device' || msg.type === 'wb:mic' || msg.type === 'wb:cam') {
        const r = run;
        const live = r && r.id === msg.runId && !r.ended && r.host;
        if (msg.type === 'wb:cam') {
          if (live && r.host.camDev) r.host.camDev.frame(msg.frame, msg.width, msg.height, msg.seq); // cam.js acks the frame
          else if (typeof msg.frame.close === 'function') msg.frame.close();
        } else if (live) {
          const dev = msg.kind === 'cam' ? r.host.camDev : r.host.micDev;
          if (msg.type === 'wb:device') { if (dev) dev.state(msg.state); }
          else if (r.host.micDev) { r.host.micDev.push(msg.samples); post({ type: 'wb:mic-ack', runId: r.id, seq: msg.seq }); }
        }
        return undefined;
      }
      if (msg.type === 'wb:asset') {
        const r = run;
        if (r && r.id === msg.runId) assetReply(r, msg.reqId, msg);
        return undefined;
      }
      if (msg.type === 'wb:stop') {
        const r = run;
        if (r && r.id === msg.runId && !r.ended) {
          if (r.host) r.host.requestStop();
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
      gesture();
      // Native form controls own text editing and keyboard navigation. F5 remains a runner shortcut.
      if (event.target?.closest?.('.wbf-viewport') && event.target !== env.guiCanvas) return false;
      if (r.host && r.host.input && typeof event.code === 'string') r.host.input.keyDown(event.code);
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

    // gesture resumes a suspended audio context on a key or pointer press inside the runner (P3-18).
    function gesture() {
      if (env.audioDevice) env.audioDevice.resume();
    }

    function liveInput() {
      const r = run;
      return r && !r.ended && r.host && r.host.input ? r : null;
    }

    function keyup(event) {
      const r = liveInput();
      if (r && event && typeof event.code === 'string') r.host.input.keyUp(event.code);
    }

    function blur() {
      const r = liveInput();
      if (r) r.host.input.allUp();
    }

    // pointer feeds a pointer event on the canvas to host.input in screen pixels.
    function pointer(kind, event, rect) {
      const r = liveInput();
      if (!r || !event) return;
      if (kind === 'down') gesture();
      const g = r.host.gfx;
      const p = canvasPoint(rect, g ? g.width : 0, g ? g.height : 0, Number(event.clientX) || 0, Number(event.clientY) || 0);
      r.host.input.pointer(kind, event.pointerId | 0, event.isPrimary === true, String(event.pointerType || 'mouse'), p.x, p.y, event.button | 0);
    }

    function wheel(event) {
      const r = liveInput();
      if (r && event) r.host.input.wheel(Number(event.deltaY) || 0);
    }

    function ready() {
      post({ type: 'wb:ready' });
    }

    const preview = id => run && id === run.id ? (run.ended ? 'finished' : 'running') : '';
    return { preview, ready: ready, handle: handle, keydown: keydown, keyup: keyup, blur: blur, pointer: pointer, wheel: wheel };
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
    let canvas = document.createElement('canvas');
    canvas.className = 'wb-canvas';
    canvas.hidden = true;
    canvas.tabIndex = 0;
    element.after(canvas);
    // The QB screen (P4c Part G) has a canvas of its own, which .wb-qb shows at 4:3. At most one of the text grid,
    // the P3 canvas and the QB canvas is visible; the QB canvas comes first.
    const qbCanvas = document.createElement('canvas');
    qbCanvas.className = 'wb-qb';
    qbCanvas.hidden = true;
    qbCanvas.tabIndex = 0;
    canvas.after(qbCanvas);
    const shown = { gfx: false, qb: false };
    const focusScreen = function () {
      (shown.qb ? qbCanvas : shown.gfx ? canvas : element).focus({ preventScroll: true });
    };
    const layout = function () {
      const active = document.activeElement;
      const focused = active === canvas || active === qbCanvas || active === element;
      qbCanvas.hidden = !shown.qb;
      canvas.hidden = shown.qb || !shown.gfx;
      element.hidden = shown.qb || shown.gfx;
      if (focused) focusScreen();
    };
    // The graphics device (P5b-8): WebGL2, or Canvas2D when the browser gives no WebGL2 context. The runner page URL
    // may ask for one with ?gfx=auto|webgl2|2d (tests do; the IDE never sets it). A fallback puts a fresh canvas in
    // place of this one, so canvas is read back here, before the pointer listeners below are bound. data-gfx names
    // the device that runs.
    const gfx = R.createGfxDevice(canvas, new URLSearchParams(location.search).get('gfx') || 'auto');
    canvas = gfx.canvas;
    canvas.dataset.gfx = gfx.kind;
    // loadOnDemand is env.loadScripts (P6 Part 0 §4.3). It appends the listed scripts to <head> one after another and
    // resolves when all ran, or rejects with an Error naming the first file that failed. Only the fixed names of
    // R.ON_DEMAND load, from the two directories the CSP allows; nothing of the program reaches a URL. A script that
    // still loads for an earlier run is awaited, not added twice.
    const onDemand = new Set();
    for (const name of Object.keys(R.ON_DEMAND)) {
      for (const dir of ['vendor', 'runtime']) {
        for (const entry of R.ON_DEMAND[name][dir]) onDemand.add(dir + '/' + entry.file);
      }
    }
    const inFlight = new Map();
    // timedOut holds the keys whose script did not load within the time limit. Its element stays in <head>, so a late
    // execution cannot be followed by a second one from a retry: a later run gets the same failure until the late
    // load arrives (then the key counts as loaded, without a second execution).
    const timedOut = new Set();
    const loadOne = function (item) {
      const key = item.dir + '/' + item.file;
      if (R.loadedScripts.has(key)) return Promise.resolve();
      if (!onDemand.has(key)) return Promise.reject(new Error(String(item.file)));
      if (timedOut.has(key)) return Promise.reject(new Error(String(item.file)));
      if (!inFlight.has(key)) {
        inFlight.set(key, new Promise(function (resolve, reject) {
          const script = document.createElement('script');
          script.src = parentOrigin + (item.dir === 'vendor' ? '/js/vendor/wasbas/' : '/js/wasbas/runtime/') + item.file;
          const timer = setTimeout(function () {
            inFlight.delete(key);
            timedOut.add(key);
            reject(new Error(item.file));
          }, 30000);
          script.onload = function () {
            clearTimeout(timer);
            inFlight.delete(key);
            timedOut.delete(key);
            R.loadedScripts.add(key);
            resolve();
          };
          script.onerror = function () {
            clearTimeout(timer);
            inFlight.delete(key);
            script.remove();
            reject(new Error(item.file));
          };
          document.head.appendChild(script);
        }));
      }
      return inFlight.get(key);
    };
    const loadOnDemand = function (list) {
      return list.reduce(function (chain, item) {
        return chain.then(function () {
          return loadOne(item);
        });
      }, Promise.resolve());
    };
    const session = createRunnerSession({
      gfxDevice: gfx.device,
      guiCanvas: canvas,
      qbDevice: R.createQbDevice(qbCanvas),
      audioDevice: R.createAudioDevice(),
      gamepads: () => (navigator.getGamepads ? navigator.getGamepads() : []),
      showCanvas: function (visible) {
        shown.gfx = visible;
        layout();
      },
      showQb: function (visible) {
        shown.qb = visible;
        layout();
      },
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
      loadScripts: loadOnDemand,
      scriptBase: parentOrigin + '/js/wasbas/runtime/',
    });
    window.addEventListener('message', function (event) {
      if (event.source !== window.parent) return;
      session.handle(event.data);
    });
    document.addEventListener('keydown', function (event) {
      if (session.keydown(event)) event.preventDefault();
    });
    document.addEventListener('keyup', function (event) {
      session.keyup(event);
    });
    window.addEventListener('blur', function () {
      session.blur();
    });
    element.addEventListener('pointerdown', focusScreen);
    qbCanvas.addEventListener('pointerdown', focusScreen);
    const onPointer = function (kind) {
      return function (event) {
        if (kind === 'down') {
          focusScreen();
          try {
            canvas.setPointerCapture(event.pointerId);
          } catch (err) {
            // The pointer is already gone.
          }
        }
        session.pointer(kind, event, canvas.getBoundingClientRect());
        event.preventDefault();
      };
    };
    canvas.addEventListener('pointerdown', onPointer('down'));
    canvas.addEventListener('pointermove', onPointer('move'));
    canvas.addEventListener('pointerup', onPointer('up'));
    canvas.addEventListener('pointercancel', onPointer('cancel'));
    canvas.addEventListener('wheel', function (event) {
      session.wheel(event);
      event.preventDefault();
    }, { passive: false });
    canvas.addEventListener('contextmenu', function (event) {
      event.preventDefault();
    });
    R.installPreview?.(parentOrigin, session, () => gfx.device?.present());
    session.ready();
  }

  R.checkRunnerMessage = checkRunnerMessage;
  R.canvasPoint = canvasPoint;
  R.runnerExitInfo = runnerExitInfo;
  R.createRunnerSession = createRunnerSession;
  R.STREAM_KEEP = STREAM_KEEP;
  // The runner page loads this script in <head>, before #wb-screen exists, so boot waits for the parsed document.
  if (typeof window !== 'undefined' && typeof document !== 'undefined' && typeof document.getElementById === 'function') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
    else boot();
  }
})();

// WasBas IDE runner (P2 Part 0 §6.4). WasBasIDE.createRunner builds the project through POST /api/wasbas/build
// and runs the module in the sandboxed runner iframe (/api/desktop/wasbas/runner, sandbox="allow-scripts
// allow-pointer-lock", opaque origin). Messages follow §6.2: the IDE posts with targetOrigin '*' (the frame's
// origin is opaque) and accepts a message only when event.source is the frame's own window and the message fits
// a fixed schema; except wb:ready and wb:key-shortcut it must also carry the current runId. Stop waits 500 ms
// for wb:exit and otherwise replaces the iframe, because a Release build has no fuel checks and never yields.
// P4c Part K: run() loads the project's store (GET /api/wasbas/save) into wb:run and saves each wb:store of the
// run with PUT, one request at a time. Classic script; publishes WasBasIDE.createRunner.
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};

    const RUNNER_URL = '/api/desktop/wasbas/runner';
    const BUILD_URL = '/api/wasbas/build';
    const READY_TIMEOUT_MS = 10000;
    const STOP_FALLBACK_MS = 500;
    const RUN_FUEL = 1000000;
    const MAX_STDOUT = 1 << 20;
    const MAX_TEXT = 2000;
    const PROFILES = ['debug', 'ide', 'release'];
    const STATES = ['running', 'input', 'sleeping', 'waiting_key', 'loading'];
    // Assets (P3 Part 0 §6.1, §6.2): the route, the largest asset, the reqId range, the longest asset path and the
    // reply code of each failing HTTP status (any other status is "network").
    const ASSET_URL = '/api/wasbas/asset?path=';
    const ASSET_MAX_BYTES = 16 * 1024 * 1024;
    const REQ_ID_MAX = 2147483647;
    const ASSET_PATH_MAX = 240;
    const ASSET_ERRORS = { 400: 'bad_path', 404: 'not_found', 413: 'too_large' };
    const EXIT_STATUSES = ['done', 'error', 'stopped', 'trap'];
    const SHORTCUTS = ['F5', 'Shift+F5'];
    // The program store (P4c Part K): GET loads it before a run, PUT saves each wb:store of the run.
    const SAVE_URL = '/api/wasbas/save?root=';

    // Validate a tiny module containing i32.const 0, i32x4.splat and drop.
    // Omit the capability entirely for older or restricted engines.
    function supportsSIMD() {
        try {
            return WebAssembly.validate(new Uint8Array([
                0, 97, 115, 109, 1, 0, 0, 0, 1, 4, 1, 96, 0, 0, 3, 2, 1, 0,
                10, 9, 1, 7, 0, 65, 0, 253, 17, 26, 11
            ]));
        } catch {
            return false;
        }
    }

    // fill replaces {name} placeholders (the ECalc pattern) in case ctx.t leaves them in place.
    function fill(text, vars) {
        let out = String(text);
        for (const [name, value] of Object.entries(vars || {})) out = out.split('{' + name + '}').join(String(value));
        return out;
    }

    function isObject(value) {
        return value !== null && typeof value === 'object' && !Array.isArray(value);
    }

    function isInt(value) {
        return typeof value === 'number' && Number.isInteger(value);
    }

    function clip(value, max) {
        return typeof value === 'string' ? value.slice(0, max) : '';
    }

    // isStore accepts the JSON form of a program store, {version: 1, data: {...}, files: {...}} (P4c Part K). The
    // runner and the save route check every entry; this only keeps other shapes out of wb:run and PUT.
    function isStore(value) {
        return isObject(value) && value.version === 1 && isObject(value.data) && isObject(value.files);
    }

    // base64Buffer decodes BuildResponse.wasm_b64 into a fresh ArrayBuffer, which is transferred to the runner.
    function base64Buffer(b64) {
        const binary = atob(String(b64));
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
        return bytes.buffer;
    }

    // cleanError keeps the fields of a runtime error, and detail (the message of an uncaught exception, error 1000)
    // only when the runner sent one.
    function cleanError(raw) {
        if (!isObject(raw) || !isInt(raw.number)) return null;
        const error = {
            number: raw.number,
            message: clip(raw.message, 400),
            line: isInt(raw.line) ? raw.line : 0,
            col: isInt(raw.col) ? raw.col : 0,
            file: clip(raw.file, 240),
        };
        if (typeof raw.detail === 'string' && raw.detail) error.detail = clip(raw.detail, 400);
        return error;
    }

    // checkIncoming returns a cleaned copy of a runner message (Part 0 §6.2, §7.3) or null.
    function checkIncoming(msg) {
        if (!isObject(msg) || typeof msg.type !== 'string') return null;
        if (msg.type === 'wb:ready') return { type: 'wb:ready' };
        if (typeof msg.runId !== 'string') return null;
        const base = { type: msg.type, runId: msg.runId };
        switch (msg.type) {
            case 'wb:started':
                return base;
            case 'wb:stdout':
                return typeof msg.text === 'string' ? Object.assign(base, { text: msg.text.slice(0, MAX_STDOUT) }) : null;
            case 'wb:status':
                return STATES.indexOf(msg.state) >= 0 ? Object.assign(base, { state: msg.state }) : null;
            case 'wb:exit':
                if (EXIT_STATUSES.indexOf(msg.status) < 0) return null;
                return Object.assign(base, { status: msg.status, exitCode: isInt(msg.exitCode) ? msg.exitCode : 0, error: cleanError(msg.error), detail: clip(msg.detail, MAX_TEXT) });
            case 'wb:key-shortcut':
                return SHORTCUTS.indexOf(msg.key) >= 0 ? Object.assign(base, { key: msg.key }) : null;
            case 'wb:asset-request':
                if (!isInt(msg.reqId) || msg.reqId < 1 || msg.reqId > REQ_ID_MAX || typeof msg.path !== 'string') return null;
                return Object.assign(base, { reqId: msg.reqId, path: msg.path.slice(0, ASSET_PATH_MAX + 1) });
            case 'wb:audio-blocked':
                return base;
            case 'wb:store':
                return isStore(msg.store) ? Object.assign(base, { store: msg.store }) : null;
            default:
                return null;
        }
    }

    // exitInfo fills every field of the onExit payload (Part 0 §6.4).
    function exitInfo(fields) {
        return Object.assign({ status: 'stopped', exitCode: 0, error: null, detail: '', diagnostics: [], replaced: false, message: '' }, fields);
    }

    // buildSummary is the BuildResponse without the module bytes and the debug map (onBuild).
    function buildSummary(resp) {
        return {
            ok: resp.ok === true,
            profile: clip(resp.profile, 16),
            entry: clip(resp.entry, 240),
            diagnostics: Array.isArray(resp.diagnostics) ? resp.diagnostics : [],
            modules: Array.isArray(resp.modules) ? resp.modules : [],
            imports: Array.isArray(resp.imports) ? resp.imports : [],
            sizes: isObject(resp.sizes) ? resp.sizes : { code: 0, data: 0, total: 0 },
        };
    }

    // createRunner({host, api, t, onStdout, onStatus, onExit, onShortcut?, onBuild?, assetRoot?, onAudioBlocked?,
    // onStoreError?}) → {run, stop, restart, focus, fullscreen, isRunning, dispose} (Part 0 §6.4). The iframe is
    // created at once, so it loads while the user edits; run() waits at most READY_TIMEOUT_MS for its wb:ready.
    // assetRoot() names the project folder (WasBas/<name>) that asset requests read from and whose store a run loads
    // and saves (P4c Part K), or null. onAudioBlocked() fires once per run when the runner reports blocked sound
    // (P3 Part 0 §6.2); onStoreError() once per run when the store could not be loaded or saved.
    // The sandbox never gets a MediaStream, device list or permission API.
    // Only a trusted click in the desktop can opt the current run in.
    function microphone(button, t, send, failed) {
        let session = null;
        function state(value) {
            button.dataset.mic = value;
            button.setAttribute('aria-pressed', String(value === 'on'));
            button.title = t('wasbas.toolbar.mic_' + value);
            button.setAttribute('aria-label', button.title);
        }
        function stop() {
            const s = session;
            if (!s) return;
            session = null;
            clearInterval(s.timer);
            if (s.stream) for (const track of s.stream.getTracks()) track.stop();
            if (s.ctx) s.ctx.close().catch(() => {});
            state('off');
            send(null);
        }
        function watch(s, meter) {
            meter.fftSize = 1024;
            meter.smoothingTimeConstant = 0.55;
            meter.maxDecibels = -12;
            meter.minDecibels = -78;
            const wave = new Float32Array(meter.fftSize);
            const bins = new Uint8Array(meter.frequencyBinCount);
            s.timer = setInterval(() => {
                if (session !== s) return;
                if (document.hidden || !button.isConnected) return stop();
                meter.getFloatTimeDomainData(wave);
                meter.getByteFrequencyData(bins);
                let energy = 0;
                for (const x of wave) energy += x * x;
                const levels = [Math.min(255, Math.round(255 * Math.sqrt(energy / wave.length))), 0, 0, 0];
                for (let i = 1; i < bins.length; i++) {
                    const hz = i * s.ctx.sampleRate / meter.fftSize;
                    const band = hz < 250 ? 1 : hz < 2500 ? 2 : 3;
                    levels[band] = Math.max(levels[band], bins[i]);
                }
                send(levels.map(v => v / 255));
            }, 40);
        }
        async function toggle(event) {
            if (!event.isTrusted || button.hidden || document.hidden) return;
            if (session) return stop();
            const s = {};
            session = s;
            state('pending');
            try {
                s.ctx = new AudioContext();
                await s.ctx.resume();
                if (session !== s) return;
                const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
                if (session !== s) {
                    for (const track of stream.getTracks()) track.stop();
                    return;
                }
                s.stream = stream;
                for (const track of stream.getTracks()) {
                    track.addEventListener('ended', () => { if (session === s) stop(); });
                }
                const meter = s.ctx.createAnalyser();
                s.source = s.ctx.createMediaStreamSource(stream);
                s.source.connect(meter); // Never monitor the microphone on the speakers.
                watch(s, meter);
                state('on');
            } catch (_) {
                if (session === s) {
                    stop();
                    failed();
                }
            }
        }
        function hidden() { if (document.hidden) stop(); }
        button.hidden = true;
        state('off');
        button.addEventListener('click', toggle);
        window.addEventListener('pagehide', stop);
        document.addEventListener('visibilitychange', hidden);
        return {
            enable() { button.hidden = false; },
            reset() { button.hidden = true; stop(); },
            dispose() {
                stop();
                button.removeEventListener('click', toggle);
                window.removeEventListener('pagehide', stop);
                document.removeEventListener('visibilitychange', hidden);
            }
        };
    }

    function createRunner(options) {
        const o = options || {};
        const host = o.host;
        const api = o.api;
        const t = (key, vars) => fill(typeof o.t === 'function' ? o.t(key, vars) : key, vars);
        let frame = null;
        let ready = false;
        let readyWaiters = [];
        let disposed = false;
        let seq = 0;
        let runCount = 0;
        let currentRunId = '';
        let runAssets = null;
        let runAssetRoot = null; // project folder captured when the current run started, so a project switch cannot redirect its assets
        let lastRunId = '';
        let running = false;
        let building = false;
        let lastRequest = null;
        let stopping = null;
        let audioBlockedRunId = '';
        let runStoreRoot = null; // project folder whose store the current run mirrors, or null (no project, or the load failed)
        let kept = null; // {root, runId, store, saved}: the newest store a run posted, kept for the next run of that project
        let saving = false; // a PUT is in flight
        let storeErrorRunId = '';
        const mic = o.micButton && microphone(o.micButton, t, levels => {
            if (running) post({ type: 'wb:levels', runId: currentRunId, levels });
        }, () => emit('onMicError'));

        function emit(name, value) {
            const fn = o[name];
            if (typeof fn !== 'function') return;
            try {
                fn(value);
            } catch (err) {
                console.error('wasbas runner: ' + name + ' failed', err);
            }
        }

        function newFrame() {
            if (frame) frame.remove();
            ready = false;
            frame = document.createElement('iframe');
            frame.className = 'wb-runner-frame';
            frame.setAttribute('sandbox', 'allow-scripts allow-pointer-lock');
            frame.setAttribute('allow', 'autoplay; gamepad');
            frame.setAttribute('referrerpolicy', 'no-referrer');
            frame.setAttribute('title', t('desktop.app_wasbas'));
            if (o.embedded) frame.srcdoc = o.embedded.document;
            else frame.src = RUNNER_URL;
            host.appendChild(frame);
        }

        function post(msg, transfer) {
            if (disposed || !frame || !frame.contentWindow) return false;
            frame.contentWindow.postMessage(msg, '*', transfer || []);
            return true;
        }

        function settleReady(value) {
            const waiters = readyWaiters;
            readyWaiters = [];
            for (const waiter of waiters) {
                clearTimeout(waiter.timer);
                waiter.resolve(value);
            }
        }

        // waitReady resolves true once the current frame has said wb:ready, false after READY_TIMEOUT_MS.
        function waitReady() {
            if (ready) return Promise.resolve(true);
            return new Promise((resolve) => {
                const waiter = { resolve: resolve, timer: 0 };
                waiter.timer = setTimeout(() => {
                    readyWaiters = readyWaiters.filter((w) => w !== waiter);
                    resolve(false);
                }, READY_TIMEOUT_MS);
                readyWaiters.push(waiter);
            });
        }

        function endRun(fields) {
            if (mic) mic.reset();
            running = false;
            building = false;
            currentRunId = '';
            if (stopping) {
                const pending = stopping;
                stopping = null;
                clearTimeout(pending.timer);
                pending.resolve();
            }
            emit('onStatus', 'idle');
            emit('onExit', exitInfo(fields));
        }

        // requestErrorText is the onExit message for a failed build request: the network text when the server
        // was not reached (no HTTP status), else the server's message or error code.
        function requestErrorText(err) {
            if (!err || !err.status) return t('wasbas.run.network_error');
            const body = isObject(err.body) ? err.body : {};
            return clip(body.message, MAX_TEXT) || clip(body.error, MAX_TEXT) || clip(err.message, MAX_TEXT);
        }

        function onMessage(event) {
            if (disposed || !frame || !event || event.source !== frame.contentWindow) return;
            const msg = checkIncoming(event.data);
            if (!msg) return;
            if (msg.type === 'wb:ready') {
                ready = true;
                settleReady(true);
                if (running) endRun({ status: 'stopped', replaced: true });
                return;
            }
            if (msg.type === 'wb:key-shortcut') {
                if (msg.runId !== lastRunId) return;
                if (typeof o.onShortcut === 'function') emit('onShortcut', msg.key);
                else if (msg.key === 'F5') restart();
                else stop();
                return;
            }
            if (!running || msg.runId !== currentRunId) return;
            if (msg.type === 'wb:started') emit('onStatus', 'running');
            else if (msg.type === 'wb:stdout') {
                if (msg.text) emit('onStdout', msg.text);
            } else if (msg.type === 'wb:status') emit('onStatus', msg.state);
            else if (msg.type === 'wb:exit') endRun({ status: msg.status, exitCode: msg.exitCode, error: msg.error, detail: msg.detail });
            else if (msg.type === 'wb:asset-request') answerAsset(msg.runId, msg.reqId, msg.path).catch((err) => console.error('wasbas runner: asset reply failed', err));
            else if (msg.type === 'wb:audio-blocked' && audioBlockedRunId !== msg.runId) {
                audioBlockedRunId = msg.runId;
                emit('onAudioBlocked');
            } else if (msg.type === 'wb:store') keepStore(msg.runId, msg.store);
        }

        // assetRootNow asks the app for the project folder of asset requests. A missing or failing option means none.
        function assetRootNow() {
            if (typeof o.assetRoot !== 'function') return null;
            try {
                const root = o.assetRoot();
                return typeof root === 'string' && root ? root : null;
            } catch (err) {
                return null;
            }
        }

        // reportStoreError tells the app once per run that the store could not be loaded or saved.
        function reportStoreError(runId) {
            if (storeErrorRunId === runId) return;
            storeErrorRunId = runId;
            emit('onStoreError');
        }

        // loadStore returns what a new run of the project folder root starts with: {store, mirror, failed} (P4c Part
        // K). A copy that a run posted but the server has not taken (a PUT in flight or refused) is newer than the
        // saved file and wins; otherwise GET /api/wasbas/save answers. Without a project there is no saved store. A
        // failed load starts the run with an empty store that is not saved (mirror false), so a run never overwrites
        // a store it could not read.
        async function loadStore(root) {
            if (!root) return { store: null, mirror: false, failed: false };
            if (kept && kept.root === root && !kept.saved) return { store: kept.store, mirror: true, failed: false };
            try {
                const body = o.embedded
                    ? JSON.parse(localStorage.getItem(root) || '{"version":1,"data":{},"files":{}}')
                    : await api(SAVE_URL + encodeURIComponent(root));
                if (isStore(body)) return { store: body, mirror: true, failed: false };
            } catch (err) {
                // Reported once the run has its id.
            }
            return { store: null, mirror: false, failed: true };
        }

        // keepStore takes a wb:store of the current run: the newest copy replaces one that is not sent yet, and
        // saveStores sends one at a time, so the latest store wins (J.10).
        function keepStore(runId, store) {
            if (!runStoreRoot) return;
            kept = { root: runStoreRoot, runId: runId, store: store, saved: false };
            if (o.embedded) {
                try {
                    localStorage.setItem(runStoreRoot, JSON.stringify(store));
                    kept.saved = true;
                } catch (err) {
                    reportStoreError(runId);
                }
                return;
            }
            if (!saving) saveStores();
        }

        // saveStores PUTs kept until the newest copy is saved. It uses fetch, not api(): a 204 has no body, and api()
        // parses JSON for every URL that contains ".json", which a project name may. A refused PUT (413 for a store
        // whose JSON passes 8 MiB, 403 on a read-only desktop, 404 without the project folder) or a network error is
        // reported once per run; the copy stays unsaved, so the next run of the project starts from it and its next
        // wb:store tries again.
        async function saveStores() {
            saving = true;
            try {
                while (kept && !kept.saved) {
                    const item = kept;
                    let ok = false;
                    try {
                        const res = await fetch(SAVE_URL + encodeURIComponent(item.root), { method: 'PUT', credentials: 'same-origin', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item.store) });
                        ok = res.status === 204;
                    } catch (err) {
                        // A network error, or a store that JSON cannot encode: reported below.
                    }
                    if (!ok) reportStoreError(item.runId);
                    if (kept === item) {
                        item.saved = ok;
                        if (!ok) break;
                    }
                }
            } finally {
                saving = false;
            }
        }

        // answerAsset reads one asset of the current run through GET /api/wasbas/asset. It replies wb:asset with the
        // bytes in the transfer list (P3 Part 0 §6.1, §6.2): ok is true exactly when bytes is an ArrayBuffer. Nothing
        // is posted once the run has ended or another run has started.
        async function answerAsset(runId, reqId, path) {
            const reply = (bytes, error) => {
                if (!running || currentRunId !== runId) return;
                post({ type: 'wb:asset', runId: runId, reqId: reqId, ok: !!bytes, bytes: bytes, error: error }, bytes ? [bytes] : []);
            };
            const root = runAssetRoot;
            if (!root && !runAssets) return reply(null, 'no_project');
            if (!path || path.length > ASSET_PATH_MAX || path.indexOf('assets/') !== 0 || path.indexOf('\\') >= 0 || path.split('/').some((seg) => seg === '' || seg === '..' || seg === '.')) return reply(null, 'bad_path');
            if (runAssets) {
                const bytes = runAssets.get(path);
                // Each transfer detaches its buffer. Keep the original for reloads and restarts.
                return bytes ? reply(bytes.slice().buffer, null) : reply(null, 'not_found');
            }
            if (o.embedded) {
                const assets = o.embedded.assets;
                if (!Object.prototype.hasOwnProperty.call(assets, path)) return reply(null, 'not_found');
                return reply(base64Buffer(assets[path]), null);
            }
            let res;
            try {
                res = await fetch(ASSET_URL + encodeURIComponent(root + '/' + path), { credentials: 'same-origin', cache: 'no-store' });
            } catch (err) {
                return reply(null, 'network');
            }
            if (res.status !== 200) return reply(null, ASSET_ERRORS[res.status] || 'network');
            let bytes;
            try {
                bytes = await res.arrayBuffer();
            } catch (err) {
                return reply(null, 'network');
            }
            if (bytes.byteLength > ASSET_MAX_BYTES) return reply(null, 'too_large');
            reply(bytes, null);
        }

        // run builds request.files and posts the module to the runner. It resolves once the program is posted
        // (or the build failed); the program's end arrives through onExit.
        async function run(request) {
            if (disposed) return;
            const r = request || {};
            const req = {
                files: Array.isArray(r.files) ? r.files : [],
                assets: r.assets || null,
                entry: typeof r.entry === 'string' ? r.entry : '',
                profile: PROFILES.indexOf(r.profile) >= 0 ? r.profile : 'ide',
            };
            lastRequest = req;
            const root = assetRootNow(); // the project this run starts in, kept across the build
            if (running) await stop();
            if (disposed) return;
            const mine = ++seq;
            building = true;
            emit('onStatus', 'building');
            const payload = { files: req.files, profile: req.profile };
            if (req.profile === 'release' && supportsSIMD()) payload.simd = true;
            if (req.entry) payload.entry = req.entry;
            let resp;
            try {
                if (o.embedded) {
                    const build = payload.simd && o.embedded.simd || o.embedded.scalar;
                    resp = { ok: true, profile: 'release', imports: build.imports, wasm_b64: build.wasm_b64 };
                } else {
                    resp = await api(BUILD_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
                }
            } catch (err) {
                if (mine !== seq) return;
                const message = requestErrorText(err);
                endRun({ status: 'trap', detail: message, message: message });
                return;
            }
            if (mine !== seq) return;
            if (!isObject(resp) || resp.ok !== true || typeof resp.wasm_b64 !== 'string' || resp.wasm_b64 === '') {
                endRun({ status: 'build_failed', diagnostics: isObject(resp) && Array.isArray(resp.diagnostics) ? resp.diagnostics : [] });
                return;
            }
            emit('onBuild', buildSummary(resp));
            let wasm;
            try {
                wasm = base64Buffer(resp.wasm_b64);
            } catch (err) {
                endRun({ status: 'trap', detail: clip(String(err && err.message ? err.message : err), MAX_TEXT) });
                return;
            }
            const isReady = await waitReady();
            if (mine !== seq || disposed) return;
            if (!isReady) {
                newFrame();
                const message = t('wasbas.run.ready_timeout');
                endRun({ status: 'trap', detail: message, message: message });
                return;
            }
            const loaded = await loadStore(root);
            if (mine !== seq || disposed) return;
            building = false;
            runCount++;
            currentRunId = 'run-' + runCount + '-' + Math.random().toString(36).slice(2, 10);
            runAssetRoot = root;
            runAssets = req.assets;
            runStoreRoot = loaded.mirror ? root : null;
            lastRunId = currentRunId;
            running = true;
            if (mic && Array.isArray(resp.imports) && resp.imports.includes('wb_snd.mic_level')) mic.enable();
            const debugMap = isObject(resp.debug_map) ? resp.debug_map : {};
            const profile = PROFILES.indexOf(resp.profile) >= 0 ? resp.profile : req.profile;
            post({ type: 'wb:run', runId: currentRunId, wasm: wasm, debugMap: debugMap, profile: profile, fuel: RUN_FUEL, store: loaded.store }, [wasm]);
            if (loaded.failed) reportStoreError(currentRunId);
            focus();
        }

        // stop asks the runner to stop and resolves on its wb:exit, or after STOP_FALLBACK_MS by replacing the
        // iframe. During a build it drops the build answer.
        function stop() {
            if (disposed) return Promise.resolve();
            if (mic) mic.reset();
            if (stopping) return stopping.promise;
            if (!running) {
                if (building) {
                    seq++;
                    endRun({ status: 'stopped' });
                }
                return Promise.resolve();
            }
            const pending = { promise: null, resolve: null, timer: 0 };
            pending.promise = new Promise((resolve) => {
                pending.resolve = resolve;
            });
            pending.timer = setTimeout(() => {
                if (stopping !== pending) return;
                newFrame();
                endRun({ status: 'stopped', replaced: true });
            }, STOP_FALLBACK_MS);
            stopping = pending;
            post({ type: 'wb:stop', runId: currentRunId });
            return pending.promise;
        }

        async function restart() {
            if (disposed) return;
            await stop();
            if (lastRequest) await run(lastRequest);
        }

        function focus() {
            if (disposed || !frame) return;
            try {
                frame.focus();
            } catch (err) {
                // A detached frame cannot take focus.
            }
            if (ready) post({ type: 'wb:focus', runId: lastRunId || 'none' });
        }

        function fullscreen() {
            if (disposed || !frame || typeof frame.requestFullscreen !== 'function') return;
            try {
                Promise.resolve(frame.requestFullscreen()).then(() => focus(), () => {});
            } catch (err) {
                // Fullscreen is not allowed here; the runner stays in its pane.
            }
        }

        function dispose() {
            if (disposed) return;
            if (mic) mic.dispose();
            if (running) post({ type: 'wb:stop', runId: currentRunId });
            disposed = true;
            seq++;
            running = false;
            building = false;
            currentRunId = '';
            if (stopping) {
                clearTimeout(stopping.timer);
                stopping.resolve();
                stopping = null;
            }
            settleReady(false);
            window.removeEventListener('message', onMessage);
            if (frame) frame.remove();
            frame = null;
        }

        window.addEventListener('message', onMessage);
        newFrame();

        return {
            run: run,
            stop: stop,
            restart: restart,
            focus: focus,
            fullscreen: fullscreen,
            isRunning: () => running || building,
            dispose: dispose,
        };
    }

    IDE.supportsSIMD = supportsSIMD;
    IDE.createRunner = createRunner;
})();

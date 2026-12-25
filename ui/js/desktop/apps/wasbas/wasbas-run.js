// WasBas IDE builds via /api/wasbas/build and runs in an opaque sandbox. Check the
// frame, message schema and run ID. Stop replaces non-yielding frames after 500 ms.
// Store writes are serialized. Preview tests own a separate, revocable message port.
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};

    const RUNNER_URL = '/api/desktop/wasbas/runner';
    const BUILD_URL = '/api/wasbas/build';
    const READY_TIMEOUT_MS = 10000;
    const STOP_FALLBACK_MS = 500;
    const RUN_FUEL = 1000000;
    const MAX_STDOUT = 1 << 20;
    const THREADS_MAX = 1000000; // C11: running and total of wb:threads, threads of wb:exit
    const MAX_TEXT = 2000;
    const PROFILES = ['debug', 'ide', 'release'];
    const STATES = ['running', 'input', 'sleeping', 'waiting_key', 'loading'];
    // Assets (P3 Part 0 §6.1, §6.2): the route, the largest asset, the reqId range, the longest asset path and the
    // reply code of each failing HTTP status (any other status is "network").
    const ASSET_URL = '/api/wasbas/asset?path=';
    const ASSET_MAX_BYTES = 16 * 1024 * 1024;
    const REQ_ID_MAX = 2147483647;
    const SEQ_MAX = 2147483647; // wb:cam-ack and wb:mic-ack sequence numbers
    const ASSET_PATH_MAX = 240;
    const ASSET_ERRORS = { 400: 'bad_path', 404: 'not_found', 413: 'too_large' };
    const EXIT_STATUSES = ['done', 'error', 'stopped', 'trap'];
    const SHORTCUTS = ['F5', 'Shift+F5'];
    const DEVICE_KINDS = ['mic', 'cam'];
    const AI_STATES = ['loading', 'ready', 'failed'];
    const AI_MODEL_NAMES = ['needle3', 'whistle', 'mirage'];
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
            case 'wb:host':
            case 'wb:net':
                return isObject(msg.request) ? Object.assign(base, { request:msg.request }) : null;
            case 'wb:started':
                return base;
            case 'wb:stdout':
                return typeof msg.text === 'string' ? Object.assign(base, { text: msg.text.slice(0, MAX_STDOUT) }) : null;
            case 'wb:status':
                return STATES.indexOf(msg.state) >= 0 ? Object.assign(base, { state: msg.state }) : null;
            case 'wb:exit': {
                if (EXIT_STATUSES.indexOf(msg.status) < 0) return null;
                const exit = Object.assign(base, { status: msg.status, exitCode: isInt(msg.exitCode) ? msg.exitCode : 0, error: cleanError(msg.error), detail: clip(msg.detail, MAX_TEXT) });
                if (isInt(msg.threads) && msg.threads > 0 && msg.threads <= THREADS_MAX) exit.threads = msg.threads;
                return exit;
            }
            case 'wb:threads':
                if (!isInt(msg.running) || !isInt(msg.total) || msg.running < 0 || msg.total < 0 || msg.running > THREADS_MAX || msg.total > THREADS_MAX) return null;
                return Object.assign(base, { running: msg.running, total: msg.total, mode: msg.mode === 'workers' ? 'workers' : 'inline' });
            case 'wb:key-shortcut':
                return SHORTCUTS.indexOf(msg.key) >= 0 ? Object.assign(base, { key: msg.key }) : null;
            case 'wb:asset-request':
                if (!isInt(msg.reqId) || msg.reqId < 1 || msg.reqId > REQ_ID_MAX || typeof msg.path !== 'string') return null;
                return Object.assign(base, { reqId: msg.reqId, path: msg.path.slice(0, ASSET_PATH_MAX + 1) });
            case 'wb:audio-blocked':
                return base;
            case 'wb:cam-ack':
            case 'wb:mic-ack':
                return isInt(msg.seq) && msg.seq >= 1 && msg.seq <= SEQ_MAX ? Object.assign(base, { seq: msg.seq }) : null;
            case 'wb:ai-llm': {
                const { op, id, value, instruction, tokens, temperature } = msg;
                if (!Number.isSafeInteger(id) || id < 1) return null;
                if (op === 'cancel' || op === 'unload') return { ...base, op, id };
                if (op === 'load' && ['auto', 'hf', 'local'].includes(value)) return { ...base, op, id, value };
                if (op !== 'start' || typeof value !== 'string' || value.length > 8000 || !value.trim() ||
                    typeof instruction !== 'string' || instruction.length > 2000 ||
                    !isInt(tokens) || tokens < 1 || tokens > 1024 || !Number.isFinite(temperature) || temperature < 0 || temperature > 2) return null;
                return { ...base, op, id, value, instruction, tokens, temperature, json: msg.json === true };
            }
            case 'wb:tts-status':
                return AI_STATES.indexOf(msg.state) >= 0 && typeof msg.busy === 'boolean' ? Object.assign(base, { state: msg.state, busy: msg.busy }) : null;
            case 'wb:ai-status':
                if (AI_STATES.indexOf(msg.state) < 0 || typeof msg.busy !== 'boolean') return null;
                if (msg.name === undefined) return Object.assign(base, { state: msg.state, busy: msg.busy });
                return AI_MODEL_NAMES.indexOf(msg.name) >= 0 ? Object.assign(base, { state: msg.state, busy: msg.busy, name: msg.name }) : null;
            case 'wb:device-request':
            case 'wb:device-release': {
                if (DEVICE_KINDS.indexOf(msg.kind) < 0) return null;
                const device = Object.assign(base, { kind: msg.kind });
                if (msg.type === 'wb:device-request' && msg.kind === 'cam') {
                    if (!isInt(msg.width) || !isInt(msg.height) || msg.width < 16 || msg.width > 1280 || msg.height < 16 || msg.height > 960) return null;
                    device.width = msg.width;
                    device.height = msg.height;
                }
                return device;
            }
            case 'wb:store':
                return isStore(msg.store) ? Object.assign(base, { store: msg.store }) : null;
            case 'wb:download':
                return typeof msg.text === 'string' && (msg.format === 'p8'
                    ? msg.text.length <= 131072 && msg.text.startsWith('pico-8 cartridge // ') && !msg.text.includes('\0')
                    : ['json','csv'].includes(msg.format) && msg.text.length <= 16384) &&
                    typeof msg.name === 'string' && /^[a-z][a-z0-9_]{0,62}$/i.test(msg.name)
                    ? Object.assign(base, { name:msg.name, format:msg.format, text:msg.text }) : null;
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

    // createRunner({host, api, t, onStdout, onStatus, onExit, onThreads?, onShortcut?, onBuild?, assetRoot?, onAudioBlocked?,
    // onStoreError?, micButton?, camButton?, native?, onMicError?, onCamError?}) → {run, stop, restart, focus, fullscreen, isRunning, dispose} (Part 0 §6.4). The iframe is
    // created at once, so it loads while the user edits; run() waits at most READY_TIMEOUT_MS for its wb:ready.
    // assetRoot() names the project folder (WasBas/<name>) that asset requests read from and whose store a run loads
    // and saves (P4c Part K), or null. onAudioBlocked() fires once per run when the runner reports blocked sound
    // (P3 Part 0 §6.2); onStoreError() once per run when the store could not be loaded or saved.
    // The sandbox never gets a MediaStream, device list or permission API. wasbas-devices.js owns capture in the
    // parent: only a trusted click or a trusted Allow in the consent bar opens the microphone or the camera for the
    // current run, and the runner receives 16 kHz sound blocks and camera frames as messages (wb:mic, wb:cam).

    // The sandbox only requests actions. Validate and authorize before loading
    // the transport, with one permission per verb and origin for this run.
    function networkAccess(t, embedded, reply) {
        const jobs = new Map(), permissions = new Map();
        let transport, port, timer, dialog, ready = false, denied = false;
        const fail = (id, error) => {
            jobs.delete(id);
            reply({ id, state:'error', error });
        };
        function destroy() {
            clearTimeout(timer);
            port?.close();
            transport?.remove();
            transport = port = null;
            ready = false;
        }
        function connect() {
            if (transport) return;
            transport = document.createElement('iframe');
            // The standalone player's iframe rule overrides the UA [hidden] style.
            transport.hidden = true;
            transport.style.display = 'none';
            transport.setAttribute('sandbox', 'allow-scripts');
            transport.setAttribute('referrerpolicy', 'no-referrer');
            transport.setAttribute('aria-hidden', 'true');
            const channel = new MessageChannel();
            port = channel.port1;
            port.onmessage = ({ data }) => {
                if (port !== channel.port1) return;
                if (data.ready) {
                    clearTimeout(timer);
                    ready = true;
                    for (const job of jobs.values()) forward(job);
                } else if (jobs.get(data.id)?.started) {
                    if (['done','error','closed'].includes(data.state)) jobs.delete(data.id);
                    reply(data);
                }
            };
            transport.onload = () => {
                if (port === channel.port1) transport.contentWindow.postMessage('wb:transport', '*', [channel.port2]);
            };
            timer = setTimeout(() => {
                destroy();
                for (const job of jobs.values()) if (job.allowed) fail(job.id, 'Transport unavailable');
            }, 10000);
            if (embedded) transport.srcdoc = embedded.transport;
            else transport.src = RUNNER_URL + '?transport=1';
            document.body.appendChild(transport);
        }
        function forward(job) {
            if (!job.allowed || job.started) return;
            connect();
            if (!ready) return;
            job.started = true;
            port.postMessage(job);
            job.body = job.headers = null;
        }
        function prompt() {
            if (dialog) return;
            for (const job of jobs.values()) {
                if (job.allowed) continue;
                if (denied || permissions.size >= 32 && !permissions.has(job.key)) {
                    fail(job.id, 'Access denied');
                    continue;
                }
                if (permissions.has(job.key)) {
                    job.allowed = true;
                    forward(job);
                    continue;
                }
                const d = dialog = document.createElement('dialog');
                d.className = 'wb-network';
                d.setAttribute('aria-label', t('wasbas.network.title'));
                d.style.cssText = 'box-sizing:border-box;width:min(410px,92vw);margin:auto;padding:22px;border-radius:16px;border:1px solid #576781;background:#162034;color:#f3f6ff;box-shadow:0 20px 70px #0007;font:14px/1.5 system-ui';
                function add(tag, value) {
                    const el = document.createElement(tag);
                    el.textContent = value;
                    d.appendChild(el);
                    return el;
                }
                add('strong', t('wasbas.network.title')).style.fontSize = '18px';
                add('p', job.key).style.cssText = 'padding:10px;background:#0b1528;border-radius:8px;overflow-wrap:anywhere;font-family:monospace;color:#93e5ff';
                add('p', t('wasbas.network.scope'));
                if (job.method === 'WS') add('p', t('wasbas.network.cookies'));
                function decide(allow) {
                    if (dialog !== d) return;
                    d.remove();
                    dialog = null;
                    if (allow) permissions.set(job.key, true);
                    else denied = true;
                    prompt();
                }
                for (const allow of [false, true]) {
                    const button = add('button', t(allow ? 'wasbas.network.allow' : 'wasbas.network.deny'));
                    button.type = 'button';
                    button.style.cssText = 'margin:6px 6px 0 0;padding:9px 14px;font:inherit;border:0;border-radius:8px;cursor:pointer;' +
                        (allow ? 'background:#84e4ff;color:#0a2334' : 'background:#33425b;color:white');
                    button.onclick = event => { if (event.isTrusted) decide(allow); };
                }
                d.oncancel = () => decide(false);
                document.body.appendChild(d);
                d.showModal();
                return;
            }
        }
        function request(m) {
            const id = m.id;
            if (!Number.isSafeInteger(id) || id < 1) return;
            if (m.op === 'close') {
                if (jobs.get(id)?.started) port.postMessage({ op:'close', id });
                jobs.delete(id);
                if (dialog && ![...jobs.values()].some(j => !j.allowed)) {
                    dialog.remove();
                    dialog = null;
                }
                return;
            }
            if (m.op !== 'start') {
                if (!jobs.get(id)?.started) return;
                if (m.op === 'read') port.postMessage({ op:'read', id });
                if (m.op === 'send' && typeof m.text === 'string' && m.text.length <= 65536) {
                    port.postMessage({ op:'send', id, text:m.text });
                }
                return;
            }
            if (jobs.has(id)) return;
            const { method, body, timeout } = m;
            const socket = method === 'WS';
            if (jobs.size >= 16 || !['WS','GET','POST','PUT','PATCH','HEAD','DELETE','OPTIONS'].includes(method) ||
                typeof m.url !== 'string' || m.url.length > 4096 || typeof m.headers !== 'string' || m.headers.length > 16384 ||
                typeof body !== 'string' || body.length > 1048576 || new TextEncoder().encode(body).length > 1048576 ||
                (body && ['GET','HEAD','WS'].includes(method)) ||
                !Number.isInteger(timeout) || timeout < 1 || timeout > 120000) return fail(id, 'Invalid request');
            let url, headers;
            try {
                url = new URL(m.url);
                const local = ['127.0.0.1','localhost'].includes(url.hostname);
                if (url.username || url.password || url.hash || url.host === location.host ||
                    (url.protocol !== (socket ? 'wss:' : 'https:') && !(local && url.protocol === (socket ? 'ws:' : 'http:')))) {
                    return fail(id, 'URL not allowed');
                }
                const obj = JSON.parse(m.headers || '{}');
                if (!isObject(obj) || Array.isArray(obj)) return fail(id, 'Invalid headers');
                headers = [];
                for (const [k,v] of Object.entries(obj)) {
                    if (!/^(accept|accept-language|content-type|if-none-match|if-modified-since|authorization|x-[a-z0-9-]+)$/i.test(k) ||
                        /^x-(?:http-method|method-override|http-method-override)$/i.test(k) ||
                        typeof v !== 'string' || /[\r\n\0]/.test(v)) return fail(id, 'Invalid header');
                    headers.push([k,v]);
                }
            } catch { return fail(id, 'Invalid URL or headers'); }
            const key = (socket ? 'WebSocket' : method) + '  ' + url.origin;
            jobs.set(id, { op:'start', id, method, url:url.href, headers, body, timeout, key });
            prompt();
        }
        return { request, dispose() {
            jobs.clear();
            dialog?.remove();
            destroy();
        } };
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
        let previewId = '';
        let previewSession;
        function invalidatePreview() { previewId = ''; previewSession?.abort(); previewSession = null; }
        function openPreview(id, controller, port) {
            if (disposed || !id || id !== previewId || stopping || building || o.embedded || o.installed) return false;
            previewSession?.abort();
            previewSession = controller;
            return post({ type:'wb:preview', runId:id }, [port]);
        }
        let running = false;
        let building = false;
        let buildController = null;
        // A per-window cache partition for deployments without login. It grants no permissions.
        const clientBytes = globalThis.crypto?.getRandomValues?.(new Uint8Array(16));
        const buildClient = clientBytes && Array.from(clientBytes, b => b.toString(16).padStart(2, '0')).join('');
        let lastRequest = null;
        let stopping = null;
        let network = null;
        // The parent alone knows the run token, project root and CSRF secret.
        let service = null;
        const serviceJobs = new Map();
        async function serviceRequest(msg) {
            const { id, op, args } = msg.request;
            if (!service || !Number.isSafeInteger(id) || !id || stopping) return;
            if (op === 'cancel') { serviceJobs.get(id)?.abort(); return; }
            if (!service.imports.has(op === 'speech' ? 'wb_speech.speak' : 'wb_host.' + op) ||
                !Array.isArray(args) || args.length > 4 || !args.every(a => typeof a === 'string' && a.length <= 1500000) ||
                serviceJobs.has(id) || serviceJobs.size >= 33) return;
            const controller = new AbortController();
            serviceJobs.set(id, controller);
            const { token } = service;
            const headers = { 'Content-Type': 'application/json' };
            const options = { method: 'POST', headers, signal: controller.signal, body: JSON.stringify({ op, args }) };
            let reply;
            try {
                if (o.embedded) {
                    headers['X-WasBas-CSRF'] = token;
                    const res = await fetch('/wb/call', options);
                    reply = res.ok ? await res.json() : { error: 'denied' };
                } else {
                    options.body = JSON.stringify({ op, args, token });
                    reply = await api('/api/wasbas/host/call', options);
                }
            } catch { reply = { error: 'request_failed' }; }
            if (serviceJobs.get(id) !== controller) return;
            serviceJobs.delete(id);
            if (running && currentRunId === msg.runId && !controller.signal.aborted) {
                post({ type:'wb:host-result', runId:msg.runId, result:{ id, error:reply.error, value:reply.value } });
            }
        }
        function release(token) {
            if (token && !o.embedded) api('/api/wasbas/host/close', { method:'POST',
                headers:{ 'Content-Type':'application/json' }, body:JSON.stringify({ token }) }).catch(() => {});
        }
        function closeNetwork() {
            for (const job of serviceJobs.values()) job.abort();
            serviceJobs.clear();
            release(service?.token);
            service = null;
            network?.dispose();
            network = null;
        }
        let audioBlockedRunId = '';
        let runStoreRoot = null; // project folder whose store the current run mirrors, or null (no project, or the load failed)
        let kept = null; // {root, runId, store, saved}: the newest store a run posted, kept for the next run of that project
        let saving = false; // a PUT is in flight
        let storeErrorRunId = '';
        const devices = IDE.createDevices({
            host, t, micButton: o.micButton, camButton: o.camButton, native: !!o.native,
            hostReach: !o.embedded || !!o.embedded.backend, // an export without a server backend has no wb_host path
            send: (msg, transfer) => running && postDevice(Object.assign({}, msg, { runId: currentRunId }), transfer),
            levels: (levels, seq) => {
                if (running) postDevice({ type: 'wb:levels', runId: currentRunId, levels, seq });
            },
            stopping: () => !!stopping,
            onMicError: () => emit('onMicError'),
            onCamError: () => emit('onCamError'),
            focus: () => frame && frame.focus(),
        });

        // The model source (wasbas-models.js) starts on the first wb:ai-status of a run and sources the engine and the
        // models for the host imports of that build. Without a model line the ask is answered "not now".
        const modelLine = o.modelStatus || { show() {}, clear() {}, ask: () => Promise.resolve(false) };
        const models = IDE.createModelSource ? IDE.createModelSource({ api, t, status: modelLine, ...(o.modelSource || {}) }) : null;
        let runImports = [];
        let aiRunId = '';
        let taskLoads = null;
        let llm = null;
        let llmSerial = 0;
        function stopLLM() {
            llmSerial++;
            llm?.dispose();
            llm = null;
        }
        async function llmRequest(msg) {
            if (!runImports.includes('wb_ai.llm') || stopping || msg.id <= llmSerial) return;
            llmSerial = msg.id;
            const active = () => running && !disposed && !stopping && currentRunId === msg.runId;
            const reply = (id, fields) => {
                if (active() && id === llmSerial) post({ type: 'wb:ai-llm', runId: msg.runId, id, ...fields });
            };
            try {
                // The task models share this consent bar. Let an existing question finish first.
                if (msg.op === 'load' && taskLoads) await taskLoads;
                if (!active() || msg.id !== llmSerial) return;
                if (!IDE.createLLM && !o.embedded) await import('/js/desktop/apps/wasbas/wasbas-llm.js');
                if (!active() || msg.id !== llmSerial) return;
                llm ||= IDE.createLLM(modelLine, reply);
                llm.request(msg);
            } catch {
                reply(msg.id, { done: true, error: 'no engine' });
            }
        }
        // The speech source (wasbas-speech.js, imported on demand) starts on the first wb:tts-status of a run and hands
        // the runner the voices, the engine and the Phonon model. The model line names it phonon.
        let speech = null;
        let ttsRunId = '';
        async function ttsStatus(msg) {
            if (stopping) return; // nothing new starts while the run ends
            if (msg.state === 'ready') modelLine.show(msg.busy ? 'working' : 'ready', { name: 'phonon' });
            else if (msg.state === 'failed') modelLine.show('failed', { name: 'phonon' });
            if (ttsRunId === msg.runId) return;
            ttsRunId = msg.runId;
            const reply = (m, transfer) => {
                if (running && !stopping && currentRunId === msg.runId) post(Object.assign({}, m, { runId: msg.runId }), transfer);
            };
            try {
                if (!IDE.createSpeechSource && !o.embedded) await import('/js/desktop/apps/wasbas/wasbas-speech.js');
                if (!running || currentRunId !== msg.runId) return;
                speech ||= IDE.createSpeechSource({ status: modelLine });
                speech.start(msg.runId, reply);
            } catch {
                reply({ type: 'wb:tts-model', error: 'missing' });
            }
        }
        // Without a model source every model the program needs is answered "no engine", so its jobs end in state 4.
        const AI_IMPORT_MODEL = { 'wb_ai.complete': 'needle3', 'wb_ai.embed': 'needle3', 'wb_ai.transcribe': 'whistle', 'wb_ai.describe': 'mirage' };
        function aiStatus(msg) {
            if (stopping) return; // nothing new starts while the run ends
            if (!models) {
                if (aiRunId === msg.runId) return;
                aiRunId = msg.runId;
                const need = new Set(runImports.map(name => AI_IMPORT_MODEL[name]));
                for (const name of AI_MODEL_NAMES) {
                    if (!need.has(name)) continue;
                    if (running && currentRunId === msg.runId) post({ type: 'wb:ai-model', name, error: 'no engine', runId: msg.runId });
                    modelLine.show('failed', { name });
                }
                return;
            }
            if (aiRunId !== msg.runId) {
                aiRunId = msg.runId;
                taskLoads = models.start(runImports, msg.runId, (m, transfer) => {
                    if (running && currentRunId === msg.runId) post(Object.assign({}, m, { runId: msg.runId }), transfer);
                });
            }
            const name = msg.name || IDE.modelsUtil.requiredModels(runImports)[0];
            if (msg.state === 'ready') modelLine.show(msg.busy ? 'working' : 'ready', { name });
            else if (msg.state === 'failed') modelLine.show('failed', { name });
        }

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
            invalidatePreview();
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

        // Live microphone and camera data goes over a private MessageChannel whose far end is handed to the runner
        // with wb:run, never through postMessage(…, '*'): a document that replaced the runner could not read it.
        let devicePort = null;
        function postDevice(msg, transfer) {
            if (disposed || !devicePort) return false;
            devicePort.postMessage(msg, transfer || []);
            return true;
        }
        function closeDevicePort() {
            if (devicePort) devicePort.close();
            devicePort = null;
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
            if (fields.status !== 'done') invalidatePreview();
            closeNetwork();
            devices.reset();
            closeDevicePort();
            if (models) models.stop();
            stopLLM();
            speech?.stop();
            modelLine.clear();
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

        let downloadDialog = null;
        function offerDownload(msg) {
            if (downloadDialog?.isConnected) {
                post({ type:'wb:download-result', runId:msg.runId, name:msg.name, ok:false });
                return;
            }
            const dialog = downloadDialog = document.createElement('dialog');
            dialog.className = 'wb-download-dialog';
            const title = document.createElement('p');
            title.textContent = t('wasbas.export.download') + ' · export.' + msg.format;
            const save = document.createElement('button'), cancel = document.createElement('button');
            save.textContent = t('wasbas.export.download');
            cancel.textContent = t('wasbas.export.cancel');
            save.onclick = () => {
                const url = URL.createObjectURL(new Blob([msg.text], { type:'text/plain;charset=utf-8' }));
                const link = document.createElement('a');
                link.href = url; link.download = 'export.' + msg.format;
                document.body.append(link); link.click(); link.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
                dialog.close('saved');
            };
            cancel.onclick = () => dialog.close();
            dialog.onclose = () => {
                if (running && currentRunId === msg.runId) post({ type:'wb:download-result', runId:msg.runId, name:msg.name, ok:dialog.returnValue === 'saved' });
                dialog.remove();
                downloadDialog = null;
            };
            dialog.append(title, save, cancel);
            document.body.append(dialog);
            dialog.showModal();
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
            if (msg.type === 'wb:download') {
                if (!stopping) offerDownload(msg);
                return;
            }
            if (msg.type === 'wb:host') { serviceRequest(msg); return; }
            if (msg.type === 'wb:net') {
                if (stopping) return;
                network ||= networkAccess(t, o.embedded, result => {
                    if (running && currentRunId === msg.runId) post({ type:'wb:net-result', runId:msg.runId, result });
                });
                network.request(msg.request);
            } else if (msg.type === 'wb:started') {
                previewId = currentRunId;
                emit('onStatus', 'running');
            }
            else if (msg.type === 'wb:stdout') {
                if (msg.text) emit('onStdout', msg.text);
            } else if (msg.type === 'wb:status') emit('onStatus', msg.state);
            else if (msg.type === 'wb:threads') emit('onThreads', { running: msg.running, total: msg.total, mode: msg.mode });
            else if (msg.type === 'wb:exit') endRun(Object.assign({ status: msg.status, exitCode: msg.exitCode, error: msg.error, detail: msg.detail }, msg.threads ? { threads: msg.threads } : {}));
            else if (msg.type === 'wb:device-request') {
                if (!stopping) devices.request(msg); // like wb:net: nothing new starts while the run ends
            } else if (msg.type === 'wb:device-release') {
                if (!stopping) devices.release(msg.kind);
            } else if (msg.type === 'wb:cam-ack') devices.ack(msg.seq);
            else if (msg.type === 'wb:mic-ack') devices.ackStream(msg.seq);
            else if (msg.type === 'wb:ai-status') aiStatus(msg);
            else if (msg.type === 'wb:tts-status') ttsStatus(msg);
            else if (msg.type === 'wb:ai-llm') llmRequest(msg);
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
            if (o.installed || o.embedded) {
                const assets = o.installed ? o.installed.client.assets : o.embedded.assets;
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
            invalidatePreview();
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
            buildController?.abort();
            building = true;
            emit('onStatus', 'building');
            const payload = { files: req.files.filter(file => !file.path?.startsWith('server/')), profile: req.profile };
            if (req.profile === 'release' && supportsSIMD()) payload.simd = true;
            if (req.entry) payload.entry = req.entry;
            let resp;
            try {
                if (o.installed) {
                    const { imports, wasm_b64 } = o.installed.client;
                    resp = { ok: true, profile: 'ide', imports, wasm_b64 };
                } else if (o.embedded) {
                    const build = payload.simd && o.embedded.simd || o.embedded.scalar;
                    resp = { ok: true, profile: 'release', imports: build.imports, wasm_b64: build.wasm_b64 };
                } else {
                    const ctl = new AbortController();
                    buildController = ctl;
                    const headers = { 'Content-Type': 'application/json' };
                    if (buildClient) headers['X-WasBas-Client'] = buildClient;
                    try {
                        resp = await api(BUILD_URL, { method: 'POST', headers, body: JSON.stringify(payload), signal: ctl.signal });
                    } finally {
                        if (buildController === ctl) buildController = null;
                    }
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
            let hostInfo = o.embedded ? { mode:'html', capabilities:[] } : undefined;
            const imports = new Set(resp.imports || []);
            if (o.embedded?.backend || (!o.embedded && [...imports].some(i => /^(wb_host|wb_speech)\./.test(i)))) {
                try {
                    const { token, ...info } = o.embedded ? await (await fetch('/wb/info')).json()
                        : await api('/api/wasbas/host/open', { method:'POST', headers:{ 'Content-Type':'application/json' },
                            body:JSON.stringify(o.installed ? { app:o.installed.id, revision:o.installed.revision }
                                : { root:root || '', files:req.files, tools:o.agentTools?.() || [] }) });
                    if (mine !== seq || disposed) { release(token); return; }
                    if (!token) throw new Error('unavailable');
                    service = { token, imports };
                    hostInfo = info;
                } catch (error) {
                    if (mine !== seq || disposed) return;
                    endRun({ status:'trap', detail:requestErrorText(error) });
                    return;
                }
            }
            building = false;
            runCount++;
            currentRunId = 'run-' + runCount + '-' + Math.random().toString(36).slice(2, 10);
            runAssetRoot = root;
            runAssets = req.assets;
            runStoreRoot = loaded.mirror ? root : null;
            lastRunId = currentRunId;
            running = true;
            devices.enable(resp.imports, !!hostInfo && hostInfo.mode === 'aurago' && Array.isArray(hostInfo.capabilities) && hostInfo.capabilities.includes('speech')); // speech goes to the server
            runImports = Array.isArray(resp.imports) ? resp.imports : [];
            aiRunId = '';
            ttsRunId = '';
            taskLoads = null;
            llmSerial = 0;
            modelLine.clear();
            const debugMap = isObject(resp.debug_map) ? resp.debug_map : {};
            const profile = PROFILES.indexOf(resp.profile) >= 0 ? resp.profile : req.profile;
            closeDevicePort();
            const channel = typeof MessageChannel === 'function' ? new MessageChannel() : null;
            devicePort = channel && channel.port1;
            post({ type: 'wb:run', runId: currentRunId, wasm: wasm, debugMap: debugMap, profile: profile, fuel: RUN_FUEL, ...(hostInfo ? { hostInfo } : {}), store: loaded.store, ...(o.effectValues ? { effectValues: o.effectValues() } : {}), ...(channel ? { devicePort: channel.port2 } : {}) }, channel ? [wasm, channel.port2] : [wasm]);
            if (loaded.failed) reportStoreError(currentRunId);
            if (!o.effectValues) focus();
        }

        // stop asks the runner to stop and resolves on its wb:exit, or after STOP_FALLBACK_MS by replacing the
        // iframe. During a build it aborts the request and ignores late answers.
        function stop() {
            invalidatePreview();
            closeNetwork();
            if (disposed) return Promise.resolve();
            devices.reset();
            if (models) models.stop();
            stopLLM();
            speech?.stop();
            if (stopping) return stopping.promise;
            if (!running) {
                if (building) {
                    seq++;
                    buildController?.abort();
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
            invalidatePreview();
            if (disposed) return;
            closeNetwork();
            devices.dispose();
            if (models) models.stop();
            stopLLM();
            speech?.stop();
            if (running) post({ type: 'wb:stop', runId: currentRunId });
            disposed = true;
            seq++;
            buildController?.abort();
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
            updateEffect() {
                if (running && o.effectValues) post({ type: 'wb:effect-values', runId: currentRunId, effectValues: o.effectValues() });
            },
            isRunning: () => running || building,
            previewId: () => previewId,
            openPreview,
            dispose: dispose,
        };
    }

    IDE.supportsSIMD = supportsSIMD;
    IDE.createRunner = createRunner;

    // createThreadStatus(root, node, t) shows "Threads: running/total" in the status bar node while threads run (C11)
    // and marks the app root with the mode that runs them. show(info) takes a wb:threads payload; sync(state) follows
    // the run state: idle and building clear the threads at once, any other state shows the last payload again. A
    // program that runs one Parallel For per frame drops to zero running threads between the loops, so the last
    // "Threads" text stays THREADS_HOLD_MS after the count reaches zero and a new non-zero count cancels the fallback.
    function createThreadStatus(root, node, t) {
        const THREADS_HOLD_MS = 500;
        let last = null;
        let held = '';
        let timer = 0;
        function plain() {
            node.textContent = t('wasbas.run.' + node.dataset.state);
        }
        function show(info) {
            last = info;
            if (!info) {
                clearTimeout(timer);
                timer = 0;
                held = '';
                delete root.dataset.threadsMode;
            } else if (info.running > 0 && node.dataset.state === 'running') {
                clearTimeout(timer);
                timer = 0;
                held = t('wasbas.run.threads', { running: info.running, total: info.total });
                node.textContent = held;
                root.dataset.threadsMode = info.mode;
            } else if (held && node.dataset.state === 'running') {
                node.textContent = held;
                if (!timer) timer = setTimeout(() => {
                    timer = 0;
                    held = '';
                    plain();
                }, THREADS_HOLD_MS);
            } else {
                plain();
            }
        }
        return { show, sync: value => show(value === 'idle' || value === 'building' ? null : last) };
    }
    IDE.createThreadStatus = createThreadStatus;
})();

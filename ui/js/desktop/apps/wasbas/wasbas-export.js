// Build a standalone player from a snapshot of the editor. Program strings are always data.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const MiB = 1024 * 1024;
    const RUNTIME = '/js/wasbas/runtime/';
    const VENDOR = '/js/vendor/wasbas/';
    const BASE = ['core', 'console', 'gfx2d', 'gfx-webgl', 'input', 'audio', 'qb-screen', 'storage', 'screen-view'];
    const RUN_LABELS = ['idle', 'building', 'running', 'sleeping', 'input', 'waiting_key', 'loading',
        'done', 'stopped', 'error', 'trap', 'ready_timeout', 'audio_blocked', 'store_failed', 'mic_failed', 'cam_failed', 'threads', 'threads_stopped'];
    const TOOL_LABELS = ['restart', 'stop', 'fullscreen', 'mic', 'mic_off', 'mic_on', 'mic_pending', 'cam', 'cam_off', 'cam_on', 'cam_pending'];
    const CONSENT_LABELS = ['mic', 'cam', 'send', 'allow', 'deny'];
    const MODEL_LABELS = ['ask', 'download', 'not_now', 'progress', 'checking', 'ready', 'working', 'failed', 'offline', 'declined',
        'remote_notice', 'remote_offline', 'no_cache'];
    const mb = n => Math.round(n / 1048576) + ' MB';
    const POLICY = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; " +
        "frame-src about:; connect-src data: blob:; media-src data: blob:; img-src data: blob:; base-uri 'none'; form-action 'none'";
    // Only programs with threads or AI models may start blob: Workers; every other export keeps POLICY unchanged.
    const policyFor = threads => threads ? POLICY.replace('base-uri', 'worker-src blob:; base-uri') : POLICY;
    // The model line of an AI export is a pill in the top bar (the desktop look, with fixed colours): the player puts it
    // right after the run status, inside the header (inside the summary of a native page). Only AI exports carry this.
    const MODEL_LINE_STYLE = [
        '.wb-model-status { --wb-line: #3a485e; --wb-ok: #7fdca4; --wb-warn: #ffd08a; --wb-err: #ff9d9d; --wb-info: #9dcaff; position: relative; display: inline-block; box-sizing: content-box; flex: 0 1 auto; width: 250px; max-width: 28vw; min-width: 0; height: 22px; margin-inline-start: .45rem; padding: 0 9px 0 22px; overflow: hidden; vertical-align: middle; border: 1px solid var(--wb-line); border-radius: 999px; background: color-mix(in srgb, #abbcd2 7%, transparent); color: #abbcd2; font-size: 12px; line-height: 20px; text-overflow: ellipsis; white-space: nowrap; }',
        '.wb-model-status[hidden] { display: none; }',
        '.wb-model-status::before { content: ""; position: absolute; left: 9px; top: 50%; width: 7px; height: 7px; margin-top: -3.5px; border-radius: 50%; background: currentColor; }',
        '.wb-model-status[data-state="progress"] { color: #edf2fb; border-color: color-mix(in srgb, var(--wb-info) 35%, var(--wb-line)); }',
        '.wb-model-status[data-state="progress"]::before { background: var(--wb-info); }',
        '.wb-model-status[data-state="progress"]::after { content: ""; position: absolute; left: 0; bottom: 0; width: var(--wb-model-pct, 0%); height: 2px; background: var(--wb-info); }',
        '.wb-model-status[data-state="ready"] { color: var(--wb-ok); border-color: color-mix(in srgb, var(--wb-ok) 40%, var(--wb-line)); background: color-mix(in srgb, var(--wb-ok) 9%, transparent); }',
        '.wb-model-status[data-state="working"]::before { box-shadow: 0 0 0 3px color-mix(in srgb, currentColor 28%, transparent); }',
        '.wb-model-status[data-state="working"] { color: var(--wb-info); border-color: color-mix(in srgb, var(--wb-info) 45%, var(--wb-line)); background: color-mix(in srgb, var(--wb-info) 14%, transparent); }',
        '.wb-model-status[data-state="failed"] { color: var(--wb-err); border-color: color-mix(in srgb, var(--wb-err) 40%, var(--wb-line)); background: color-mix(in srgb, var(--wb-err) 9%, transparent); }',
        '.wb-model-status[data-state="offline"] { color: var(--wb-warn); border-color: color-mix(in srgb, var(--wb-warn) 40%, var(--wb-line)); background: color-mix(in srgb, var(--wb-warn) 9%, transparent); }',
        '.wb-model-status[data-state="declined"] { border-style: dashed; }',
        '.wb-model-status[data-state="declined"]::before { background: transparent; box-shadow: inset 0 0 0 1.5px currentColor; }',
        '.native .wb-model-status { max-width: 60vw; }',
        '@media (max-width: 680px) { header .wb-model-status { flex: 1 1 100%; width: auto; max-width: none; margin-inline-start: 0; } }',
        '@media (prefers-reduced-motion: no-preference) { .wb-model-status[data-state="progress"]::after { transition: width .3s ease; } }'
    ].join('\n');
    const PLAYER_MODEL_ANCHOR = 'createModelStatus(document.body, notice, t)';
    // An export with speech shows the model line too: it rewrites this one condition of standalone.js, and every other
    // export keeps the player text unchanged (speech P3).
    const PLAYER_SPEECH_ANCHOR = '(ai || window.WasBasIDE.createLLM)';

    // The server still authorizes each operation independently. This list is
    // advisory and never grants permissions to a downloaded program.
    const HOST_COMMANDS = {
        AgentAsk: 'agent',
        Decide: 'decisions',
        FileRead: 'files.read',
        FileWrite: 'files.write',
        FileAppend: 'files.write',
        FileExists: 'files.read',
        FileList: 'files.read',
        FileDelete: 'files.delete',
        FolderCreate: 'files.write',
        FileReadBytes: 'files.read',
        FileWriteBytes: 'files.write',
        DbOpen: 'database.open',
        DbClose: 'database.open',
        DbCreateTable: 'database.create',
        DbInsert: 'database.insert',
        DbSelect: 'database.read',
        DbUpdate: 'database.update',
        DbDelete: 'database.delete',
        DbQuery: 'database.named_queries',
        DocxCreate: 'docx',
        XlsxCreate: 'xlsx',
        PdfCreate: 'pdf',
        ServerCall: 'server',
        ServiceRequest: 'network.https',
        ServiceSocketOpen: 'network.wss',
        ServiceSocketSend: 'network.wss',
        ServiceSocketReceive: 'network.wss',
        ServiceSocketClose: 'network.wss',
        ChannelOpen: 'channels',
        ChannelSend: 'channels',
        ChannelReceive: 'channels',
        ChannelBroadcast: 'channels.broadcast',
        ChannelClose: 'channels'
    };
    function requestedServices(files, backend) {
        const source = files.filter(f => /\.bas$/i.test(f.path)).map(f => f.text).join('\n');
        const requested = new Set();
        const unavailable = new Set();
        for (const [command, grant] of Object.entries(HOST_COMMANDS)) {
            if (!new RegExp('\\b' + command + '\\s*\\(', 'i').test(source)) continue;
            if (!backend || ['docx','xlsx','pdf'].includes(grant)) unavailable.add(command);
            else requested.add(grant);
        }
        if (backend) {
            const manifest = files.find(f => f.path === 'wasbas.json');
            if (manifest) {
                try {
                    const actions = JSON.parse(manifest.text).backend?.actions || {};
                    for (const action of Object.values(actions)) {
                        for (const grant of action.grants || []) requested.add(grant);
                    }
                } catch { unavailable.add('wasbas.json'); }
            }
        }
        return { requested:[...requested].sort(), unavailable:[...unavailable] };
    }

    function filename(value) {
        const name = String(value).replace(/[<>:"/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '_')
            .trim().replace(/\.(?:html?|bas)$/i, '').slice(0, 100).replace(/[. ]+$/, '');
        return (/^(?:con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? '_' : '') + (name || 'WasBas') + '.html';
    }

    function appName(value) {
        const stem = filename(value.replace(/\.(?:zip|apk|exe|app)$/i, '')).slice(0, -5)
            .replace(/^\.+/, '').trim();
        const encoder = new TextEncoder();
        let name = '';
        // Match the native launchers' UTF-16 and UTF-8 limits without splitting a pair.
        let bytes = 0;
        for (const char of stem) {
            if (char.length === 1 && /[\ud800-\udfff]/.test(char)) continue;
            bytes += encoder.encode(char).length;
            if (name.length + char.length > 100 || bytes > 220) break;
            name += char;
        }
        return name.replace(/[. ]+$/, '') || 'WasBas';
    }

    function nativeTarget(target) {
        if (target.startsWith('windows_')) return ['.exe', 'EXE · Microsoft Edge WebView2'];
        if (target.startsWith('linux_')) return ['.zip', 'ZIP · GTK 3 + WebKitGTK 4.1'];
        if (target.startsWith('darwin_')) return ['.zip', 'ZIP · .app · WKWebView'];
        return ['.apk', 'APK · Android System WebView'];
    }

    function inline(text) {
        return '<script>' + text.replace(/<\/script/gi, '<\\/script') + '\n</script>';
    }

    async function read(url, signal) {
        const res = await fetch(url, { signal, credentials: 'same-origin', redirect: 'error' });
        if (!res.ok) throw new Error(url + ' (HTTP ' + res.status + ')');
        return res;
    }

    // The speech part of the exporter lives in wasbas-speech.js (speech P3), imported on first use as in the runner.
    async function speechExport() {
        if (!IDE.speechExport) await import('/js/desktop/apps/wasbas/wasbas-speech.js');
        return IDE.speechExport;
    }

    // Mirror the runner's import families. A 2D app needs neither Three.js nor the 3D engine.
    async function runtime(imports, signal, native, t) {
        const data = imports.some(name => name.startsWith('wb_data.'));
        const net = imports.some(name => name.startsWith('wb_net.'));
        const threads = imports.some(name => name.startsWith('wb_par.'));
        const forms = imports.some(name => name.startsWith('wb_gui.'));
        const physics = imports.some(name => name.startsWith('wb_phys.'));
        const geometry = physics || imports.some(name => name.startsWith('wb_g3d.'));
        const vendor = geometry ? ['three-core.iife', 'three-loaders.iife'] : [];
        const extra = geometry ? ['gfx3d-scene', 'gfx3d', 'gfx3d-render', 'gfx3d-assets', 'gfx3d-fx'] : [];
        const uses = module => imports.some(name => name.startsWith(module + '.'));
        if (uses('wb_fx')) extra.push('effects', 'distortions');
        if (uses('wb_synth') || uses('wb_midi')) extra.push('synth-dsp', 'synth');
        if (uses('wb_midi')) extra.push('midi');
        if (uses('wb_speech')) extra.push('speech');
        if (uses('wb_mic')) extra.push('mic');
        if (uses('wb_cam')) extra.push('cam');
        const speech = uses('wb_tts');
        if (speech) extra.push('tts');
        const llm = imports.includes('wb_ai.llm');
        const cactus = imports.some(name => name.startsWith('wb_ai.') && name !== 'wb_ai.llm');
        const ai = llm || cactus;
        if (ai) extra.push('ai');
        if (uses('wb_mod')) {
            vendor.push('openmpt.iife');
            extra.push('mod');
        }
        if (uses('wb_bfxr')) {
            vendor.push('bfxr.iife');
            extra.push('bfxr');
        }
        if (physics || uses('wb_phys2')) extra.push('physics-tools');
        if (uses('wb_phys2')) {
            vendor.push('rapier2d.iife');
            extra.push('physics2d');
        }
        if (physics) {
            vendor.push('rapier.iife');
            extra.push('physics');
        }
        async function source(url) {
            const res = await read(url, signal);
            const value = await res.text();
            if (!value.trim() || /^\s*<(?:!doctype|html)/i.test(value)) throw new Error(url);
            return value;
        }
        const raw = Object.create(null);
        async function script(name, folder, preload) {
            const file = name + '.js';
            const code = await source((folder === 'vendor' ? VENDOR : RUNTIME) + file);
            raw[folder + '/' + file] = code;
            const mark = preload ? '\n;WasBasRuntime.loadedScripts.add("' + folder + '/' + file + '");' : '';
            return inline(code + mark);
        }
        // The engine files are checked against their pins before they go into the page (the page checks again).
        async function engineFile(name, signal) {
            const pin = IDE.modelsUtil.MODELS.engine.files[name];
            const buf = await (await read(VENDOR + name, signal)).arrayBuffer();
            if (buf.byteLength !== pin.size || !await IDE.modelsUtil.verify(buf, pin.sha256)) {
                throw new Error(t('wasbas.models.failed', { name: 'cactus' }));
            }
            return buf;
        }
        const [css, scripts, devices, bridge, player, style, licenses, transport, engine, speechAssets] = await Promise.all([
            Promise.all([source('/css/wasbas-runner.css'), forms ? source('/css/wasbas-forms.css') : '']).then(parts => parts.join('\n')),
            Promise.all([
                ...BASE.map(name => script(name, 'runtime')),
                ...(uses('wb_host') ? [script('host', 'runtime')] : []),
                ...(forms ? [script('gui', 'runtime')] : []),
                ...(data ? [script('data', 'runtime')] : []),
                ...(net ? [script('net', 'runtime')] : []),
                ...vendor.map(name => script(name, 'vendor', true)),
                ...extra.map(name => script(name, 'runtime', true)),
                ...(threads ? [script('par', 'runtime', true)] : []),
                script('runner', 'runtime')
            ]),
            source('/js/desktop/apps/wasbas/wasbas-devices.js'),
            source('/js/desktop/apps/wasbas/wasbas-run.js'),
            source('/js/wasbas/standalone.js'),
            source('/css/wasbas-standalone.css'),
            vendor.length || llm ? source(VENDOR + 'LICENSES.txt') : '',
            net ? script('transport', 'runtime') : '',
            cactus ? Promise.all([engineFile('cactus.js', signal), engineFile('cactus.wasm', signal),
                source(RUNTIME + 'ai-worker.js'), source('/js/desktop/apps/wasbas/wasbas-models.js')]) : null,
            // Speech (P3): the worker script, wasbas-speech.js and both engines, each engine checked against its pin.
            speech ? speechExport().then(s => s.assets({ text: source, bytes: url => read(url, signal).then(res => res.arrayBuffer()) })) : null
        ]);
        let engineB64 = '';
        let aiWorkers = '';
        let modelsScript = '';
        let llmScript = '';
        if (llm) {
            const [glue, adapter, worker, wasm] = await Promise.all([
                source(VENDOR + 'wllama.iife.js'), source('/js/desktop/apps/wasbas/wasbas-llm.js'),
                source(VENDOR + 'gguf-download.iife.js'), read(VENDOR + 'wllama.wasm', signal).then(response => response.arrayBuffer())
            ]);
            if (!await IDE.modelsUtil.verify(wasm, '4479bbad00e1d88b434c846313ceac3e47b4fb96107e691546e78ea3d99f62f5')) throw new Error('wllama.wasm');
            llmScript = modelElement('wb-llm-wasm', await IDE.modelsUtil.toBase64(new Uint8Array(wasm))).join('') +
                inline(glue) + inline('WasBasIDE.llmDownloadSource = ' + JSON.stringify(worker) + ';') + inline(adapter);
            if (!cactus) modelsScript = await source('/js/desktop/apps/wasbas/wasbas-models.js');
        }
        if (cactus) {
            const [glue, wasm, worker, models] = engine;
            engineB64 = await IDE.modelsUtil.toBase64(new Uint8Array(wasm));
            modelsScript = models;
            // Not part of workerSources: par.js joins every value of that table into each thread worker (G1).
            aiWorkers = inline('WasBasRuntime.aiWorkerSources = ' + JSON.stringify([new TextDecoder().decode(glue), worker])
                .replace(/</g, '\x5cu003c') + ';');
        }
        // Speech needs the model line of wasbas-models.js and the worker text: tts.js reads R.ttsWorkerSource (no origin).
        if (speech && !modelsScript) modelsScript = await source('/js/desktop/apps/wasbas/wasbas-models.js');
        const speechWorker = speech ? inline('WasBasRuntime.ttsWorkerSource = ' + JSON.stringify(speechAssets.worker)
            .replace(/</g, '\x5cu003c') + ';') : '';
        // The Worker script is built from these texts (par.js workerSources: core, data, par); the page has no origin to load from.
        const workers = threads ? inline('WasBasRuntime.workerSources = ' + JSON.stringify(Object.fromEntries(
            [['core', 'runtime/core.js'], ['data', data && 'runtime/data.js'], ['par', 'runtime/par.js']]
                .filter(([, key]) => key).map(([name, key]) => [name, raw[key]]))).replace(/</g, '\x5cu003c') + ';') : '';
        const doc = '<!doctype html><html data-wb-parent="*"' + (native ? ' data-wb-native' : '') + '><head><meta charset="utf-8">' +
            '<meta http-equiv="Content-Security-Policy" content="' + policyFor(threads || ai || speech) + '"><style>' + css +
            '</style>' + scripts.join('') + workers + aiWorkers + speechWorker + '</head><body><div id="wb-screen" class="wb-screen" tabindex="0"></div></body></html>';
        // With speech the notice joins the licences and the page gets the model line (ai), as an AI export does.
        return { doc, devices, bridge, player, style, licenses: speech ? [licenses, speechAssets.licenses].filter(Boolean).join('\n\n') : licenses,
            transport, threads, ai: ai || speech, engineB64, modelsScript, llmScript, speech: speechAssets };
    }

    // A model element holds base64 text in a non-executing script element: the alphabet has no "<", so nothing can end
    // the element, and nothing ever evaluates or inserts the text as markup.
    function modelElement(id, text) {
        if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text)) throw new Error(id);
        return ['<script type="application/octet-stream" id="' + id + '">', text, '</script>'];
    }

    function application(title, lang, data, resources, t, esc, embedded = {}) {
        const labels = { 'desktop.app_wasbas': 'WasBas' };
        for (const key of RUN_LABELS) labels['wasbas.run.' + key] = t('wasbas.run.' + key);
        for (const key of TOOL_LABELS) labels['wasbas.toolbar.' + key] = t('wasbas.toolbar.' + key);
        const workers = resources.threads || resources.ai;
        let policy = resources.transport ? policyFor(workers).replace('connect-src data: blob:', 'connect-src data: blob: https: wss: http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*') : policyFor(workers);
        if (data.backend) {
            policy = policy.replace('connect-src data:', "connect-src 'self' data:");
            labels['wasbas.toolbar.logout'] = t('wasbas.export.logout');
        }
        // The GGUF picker offers the pinned Hugging Face model even in a standalone player.
        if ((resources.llmScript || data.models?.[0]?.mode === 'remote') && !resources.transport) {
            policy = policy.replace(/(connect-src [^;]*?blob:)/, (_, head) => head + ' ' + IDE.modelsUtil.REMOTE_HOSTS);
        }
        if (resources.llmScript) for (const key of ['local_gguf', 'open_gguf']) labels['wasbas.models.' + key] = t('wasbas.models.' + key);
        if (resources.ai) for (const key of MODEL_LABELS) labels['wasbas.models.' + key] = t('wasbas.models.' + key, { name: '{name}', size: '{size}', percent: '{percent}' });
        for (const key of CONSENT_LABELS) labels['wasbas.consent.' + key] = t('wasbas.consent.' + key);
        if (resources.transport) {
            for (const key of ['title','scope','cookies','allow','deny']) labels['wasbas.network.' + key] = t('wasbas.network.' + key);
        }
        const payload = JSON.stringify({
            transport: resources.transport,
            ...data, labels, document: resources.doc, licenses: resources.licenses,
            storage: 'wasbas.app.' + crypto.getRandomValues(new Uint32Array(4)).join('-')
        }).replace(/</g, '\\u003c');
        function button(id, action) {
            return '<button id="' + id + '"' + (id === 'mic' || id === 'cam' ? ' hidden' : '') + '>' + esc(labels['wasbas.toolbar.' + action]) + '</button>';
        }
        const controls = '<nav>' + button('mic', 'mic') + button('cam', 'cam') + button('restart', 'restart') +
            button('stop', 'stop') + button('full', 'fullscreen') + (data.backend ? button('logout', 'logout') : '') + '</nav>';
        const toolbar = data.native
            ? '<details><summary><span id="status"></span></summary>' + controls + '</details>'
            : '<header><strong>' + esc(title) + '</strong><span id="status"></span>' + controls + '</header>';
        let player = resources.player;
        if (resources.ai) {
            if (!player.includes(PLAYER_MODEL_ANCHOR)) throw new Error('model line anchor');
            player = player.replace(PLAYER_MODEL_ANCHOR, 'createModelStatus(document.body, status, t)');
        }
        // Speech (P3): the page side (wasbas-speech.js) starts before the player and points its sources at data.speech.
        let speechScript = '';
        if (resources.speech) {
            if (!player.includes(PLAYER_SPEECH_ANCHOR)) throw new Error('speech anchor');
            player = player.replace(PLAYER_SPEECH_ANCHOR, '(ai || !!data.speech || window.WasBasIDE.createLLM)');
            speechScript = inline(resources.speech.script + '\nWasBasIDE.speechExport.boot(document, ' + JSON.stringify({
                speech: data.speech, backend: data.backend === true, labels: IDE.speechExport.labels(t) }).replace(/</g, '\x5cu003c') + ');');
        }
        return new Blob([
            '<!doctype html><html lang="', esc(lang), '"><head><meta charset="utf-8">',
            '<meta name="viewport" content="width=device-width,initial-scale=1">',
            '<meta http-equiv="Content-Security-Policy" content="', policy, '">',
            '<title>', esc(title), '</title><style>', resources.style, resources.ai ? '\n' + MODEL_LINE_STYLE : '', '</style></head><body', data.native ? ' class="native"' : '', '>',
            '<!-- WasBas runtime · AuraGo · GPL-3.0 · https://github.com/antibyte/AuraGo -->',
            toolbar, '<div role="status" id="notice"></div><main id="stage"></main>',
            '<script type="application/json" id="package">', payload, '</script>',
            ...(resources.engineB64 ? modelElement('wb-engine', resources.engineB64) : []),
            ...Object.entries(resources.speech ? resources.speech.elements : {}).flatMap(([id, text]) => modelElement(id, text)),
            ...(resources.ai ? (data.models || []).filter(m => m.mode === 'embed' && typeof embedded[m.name] === 'string')
                .flatMap(m => modelElement('wb-model-' + m.name, embedded[m.name])) : []),
            inline(resources.devices), resources.ai ? inline(resources.modelsScript) : '', resources.llmScript, speechScript,
            inline(resources.bridge), inline(player), '</body></html>'
        ], { type: 'text/html;charset=utf-8' });
    }

    async function encodeAssets(root, selected, signal, t) {
        const assets = Object.create(null);
        let total = 0;
        for (const item of selected) {
            signal.throwIfAborted();
            const file = item.bytes ? new Blob([item.bytes]) :
                await (await read('/api/wasbas/asset?path=' + encodeURIComponent(root + '/' + item.path), signal)).blob();
            total += file.size;
            if (file.size > 16 * MiB || total > 64 * MiB) throw new Error(t('wasbas.export.limit'));
            assets[item.path] = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onerror = () => reject(reader.error);
                reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',') + 1));
                reader.readAsDataURL(file);
            });
        }
        return assets;
    }

    // Keep the original file, its metadata and any animation out of the installation.
    async function readLauncherIcon(file) {
        if (file.size > 5 * MiB || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) throw new Error();
        const bitmap = await createImageBitmap(file);
        const canvas = document.createElement('canvas');
        const size = 64;
        canvas.width = canvas.height = size;
        const ctx = canvas.getContext('2d');
        try {
            const scale = size / Math.max(bitmap.width, bitmap.height);
            const w = Math.max(1, Math.round(bitmap.width * scale));
            const h = Math.max(1, Math.round(bitmap.height * scale));
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(bitmap, Math.floor((size - w) / 2), Math.floor((size - h) / 2), w, h);
        } finally {
            bitmap.close();
        }
        const pixels = ctx.getImageData(0, 0, size, size).data;
        if (!pixels.some((value, i) => i % 4 === 3 && value)) throw new Error();
        return { src: canvas.toDataURL(), rgba: btoa(String.fromCharCode(...pixels)) };
    }

    function createExporter(host, { api, t, esc, lang, projects, desktop, onErrors, onSuccess }) {
        let active = null;
        function close() {
            if (!active) return;
            active.controller.abort();
            active.dialog.close();
            active.dialog.remove();
            active = null;
        }

        async function open({ title, files, root, gallery, projectAssets, install = false }) {
            if (active) return;
            const controller = new AbortController();
            const { signal } = controller;
            const dialog = document.createElement('dialog');
            active = { dialog, controller };
            dialog.className = install ? 'wb-export wb-install' : 'wb-export';
            dialog.dataset.wb = install ? 'install-dialog' : 'export-dialog';
            const word = key => esc(t('wasbas.export.' + key));
            const prefix = install ? 'wasbas.install.' : 'wasbas.export.';
            dialog.setAttribute('aria-label', t(prefix + 'title'));
            dialog.innerHTML = '<form><h2>' + esc(t(prefix + 'title')) + '</h2><p>' + esc(t(prefix + 'description')) + '</p>' +
                '<label class="wb-export-name">' + esc(t(prefix + 'name')) + '<input data-wb="filename" maxlength="105" required></label>' +
                (install ? '<div class="wb-install-icon"><img alt="" width="56" height="56" draggable="false">' +
                    '<input hidden type="file" accept="image/png,image/jpeg,image/webp" data-vd-picker="wasbas" data-vd-picker-path="Pictures">' +
                    '<div><button type="button" class="wb-btn" data-wb="choose-icon">' + esc(t('wasbas.install.choose_icon')) + '</button>' +
                    '<button type="button" class="wb-btn" data-wb="auto-icon" hidden>' + esc(t('wasbas.install.auto_icon')) + '</button>' +
                    '<small>PNG · JPEG · WebP · ≤ 5 MiB</small></div></div>' : '') +
                '<label class="wb-export-name">' + word('type') + '<select data-wb="type"><option value="html">' + word('html') + '</option>' +
                '<option value="native">' + word('native') + '</option>' +
                '<option value="backend">' + word('backend') + '</option></select></label>' +
                '<label class="wb-export-name" data-wb="target-row" hidden>' + word('target') +
                '<select data-wb="target">' + ['windows', 'linux', 'darwin'].flatMap(os => ['amd64','arm64'].map(cpu =>
                    '<option value="' + os + '_' + cpu + '">' + ({ windows:'Windows', linux:'Linux', darwin:'macOS' })[os] +
                    ' · ' + cpu.toUpperCase() + '</option>')).join('') + '</select></label>' +
                '<p data-wb="requirements" hidden></p><p data-wb="grants" hidden></p>' +
                '<fieldset hidden><legend>' + word('assets') + '</legend><div class="wb-asset-list"></div></fieldset>' +
                '<fieldset data-wb="models" hidden><legend>' + word('models') + '</legend>' +
                '<label class="wb-models-opt"><input type="radio" name="wb-models" value="embed" checked> ' + word('models_embed') + '</label>' +
                '<label class="wb-models-opt"><input type="radio" name="wb-models" value="remote"> ' + word('models_remote') + '</label>' +
                '<p data-wb="models-size"></p><p data-wb="models-note"></p></fieldset>' +
                (install ? '<p data-update hidden>' + esc(t('wasbas.install.replace')) + '</p>' +
                    '<label data-review class="wb-agent-consent" hidden><input type="checkbox"><span>' +
                    esc(t('wasbas.agent.risk')) + '<code></code></span></label>' : '') +
                '<p class="wb-progress" role="status"></p><div class="wb-actions">' +
                '<button type="button" class="wb-btn" data-wb="cancel-export">' + word('cancel') + '</button>' +
                '<button type="submit" class="wb-btn" data-wb="download" data-variant="primary" disabled>' + word('download') + '</button></div></form>';
            const find = selector => dialog.querySelector(selector);
            const name = find('input');
            name.value = filename(title);
            const mode = find('[data-wb="type"]');
            const target = find('[data-wb="target"]');
            const grants = find('[data-wb="grants"]');
            const requirements = find('[data-wb="requirements"]');
            const android = new Option('Android · APK', 'android');
            // The models the program needs, known from a quiet build that starts when the dialog opens (G3).
            let lastResult = null;
            let required = [];
            let blocked = false;
            let busy = false;
            let speechPart = null; // the speech part of wasbas-speech.js, once the build imports wb_tts
            mode.onchange = target.onchange = () => {
                const backend = mode.value === 'backend';
                const native = mode.value === 'native';
                if (native && !android.parentNode) target.add(android);
                if (!native) android.remove();
                find('[data-wb="target-row"]').hidden = !backend && !native;
                requirements.hidden = !native;
                const [ext, engine] = nativeTarget(target.value);
                requirements.textContent = native ? engine + ' · WasmGC. ' +
                    t('wasbas.export.' + (target.value === 'android' ? 'android' : 'system')) : '';
                const {requested,unavailable} = requestedServices(files,backend);
                grants.hidden = !backend && !unavailable.length;
                grants.textContent = [
                    backend ? t('wasbas.export.risk') : '',
                    requested.join(' · '),
                    unavailable.length ? t('wasbas.rt.73') + ' · ' + unavailable.join(', ') : ''
                ].filter(Boolean).join(' ');
                name.value = appName(name.value) + (native ? ext : backend ? '.zip' : '.html');
                if (lastResult) updateModels(lastResult);
            };
            if (install) {
                mode.closest('label').hidden = true;
                name.maxLength = 64;
                name.value = String(title || '').replace(/[\\/]/g, ' ').trim().slice(0, 64);
                find('[type=submit]').textContent = t('wasbas.install.action');
            } else mode.onchange();
            const status = find('[role=status]');
            const submit = find('[type=submit]');
            const setStatus = (message, failed = false) => {
                status.textContent = message;
                status.dataset.error = String(failed);
            };
            const failed = err => setStatus(t('wasbas.export.failed', { error: err.message || err.code || String(err) }), true);
            const modelStatus = IDE.createModelStatus(find('form'), status, t);
            const modelsBox = find('[data-wb="models"]');
            const modelsNote = find('[data-wb="models-note"]');
            const selectedBytes = () => assets.filter(item => item.box.checked).reduce((sum, item) => sum + item.size, 0);
            find('[data-wb="cancel-export"]').onclick = close;
            dialog.oncancel = event => { event.preventDefault(); close(); };
            dialog.onkeydown = event => {
                event.stopPropagation();
                if (event.key === 'F5' || (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') event.preventDefault();
            };
            host.appendChild(dialog);
            dialog.showModal();
            name.setSelectionRange(0, name.value.length - (install ? 0 : 5));
            setStatus(t('wasbas.run.loading'));
            let assets;
            try {
                assets = root ? await projects.listAssets(root) : projectAssets
                    ? Array.from(projectAssets, ([path, bytes]) => ({ path, bytes, size: bytes.byteLength }))
                    : IDE.projectUtil.exampleAssets(gallery)
                    .map(item => ({ path: 'assets/' + item.name, bytes: item.bytes, size: item.bytes.byteLength }));
                if (signal.aborted) return;
                // Bind imported files and their notices to every delivery format,
                // including a generated program that has never been saved.
                const paths = new Set(assets.map(asset => asset.path));
                const { catalogPath, licensePath } = IDE.projectUtil;
                for (const file of files) {
                    if (!/\.bas$/i.test(file.path) || /^server\//i.test(file.path) || !file.text.includes('assets/gm-')) continue;
                    IDE.lang.eachString(file.text, path => {
                        if (catalogPath.test(path) && !paths.has(path)) throw new Error(t('wasbas.assets.missing', { path }));
                    });
                }
                find('fieldset').hidden = !assets.length;
                for (const asset of assets) {
                    const row = document.createElement('label');
                    const box = document.createElement('input');
                    box.type = 'checkbox';
                    box.checked = true;
                    const imported = catalogPath.exec(asset.path);
                    if (imported) {
                        const notice = licensePath(imported[1]);
                        if (!paths.has(notice)) throw new Error(t('wasbas.assets.missing', { path: notice }));
                        box.disabled = true;
                    }
                    asset.box = box;
                    const size = document.createElement('small');
                    size.textContent = Math.ceil(asset.size / 1024).toLocaleString() + ' KiB';
                    row.append(box, asset.path, size);
                    find('.wb-asset-list').appendChild(row);
                }
                setStatus('');
                submit.disabled = blocked;
                find('.wb-asset-list').onchange = () => { if (lastResult) updateModels(lastResult); };
            } catch (err) {
                failed(err);
                return;
            }
            const early = compile(false, true).catch(() => null);
            early.then(result => {
                if (signal.aborted) return;
                lastResult = result;
                updateModels(result);
                ensureSpeech(result).catch(err => { if (!signal.aborted) failed(err); });
            });
            modelsBox.onchange = () => updateModels(lastResult);

            // Show which models the program needs, their size and what each kind of export does with them.
            function updateModels(result) {
                const util = IDE.modelsUtil;
                required = result ? util.requiredModels(result.imports) : [];
                modelsBox.hidden = required.length === 0;
                const was = blocked;
                blocked = false;
                modelsNote.dataset.error = 'false';
                modelsNote.textContent = '';
                if (required.length) {
                    const kind = install ? 'install' : mode.value;
                    const modes = util.modelModes(kind);
                    const radios = [...modelsBox.querySelectorAll('[name=wb-models]')];
                    for (const radio of radios) {
                        radio.closest('label').hidden = install;
                        radio.disabled = !modes.includes(radio.value);
                    }
                    if (!install && radios.find(radio => radio.checked)?.disabled) radios.find(radio => !radio.disabled).checked = true;
                    const chosen = install ? 'host' : radios.find(radio => radio.checked).value;
                    const estimate = util.embedEstimate(required, selectedBytes());
                    find('[data-wb="models-size"]').textContent = t('wasbas.export.models_size',
                        { names: required.join(', '), size: mb(util.modelSize(required)) });
                    if (install) modelsNote.textContent = t('wasbas.export.models_host');
                    else if (kind === 'native') {
                        blocked = estimate > util.NATIVE_MAX;
                        modelsNote.textContent = t('wasbas.export.models_embed_only') + ' ' +
                            t(blocked ? 'wasbas.export.models_too_big' : 'wasbas.export.models_total', { size: mb(estimate) });
                        modelsNote.dataset.error = String(blocked);
                    } else if (chosen === 'embed') modelsNote.textContent = t('wasbas.export.models_total', { size: mb(estimate) });
                }
                // The speech part adds its own totals and budget (speech P3).
                if (speechPart) {
                    const speaks = !install && !!result && result.imports.some(name => name.startsWith('wb_tts.'));
                    const embedModels = mode.value === 'native' || find('[name=wb-models]:checked')?.value === 'embed';
                    if (speaks) blocked = speechPart.update(mode.value, required, embedModels, selectedBytes()) || blocked;
                    else speechPart.hide();
                }
                if (blocked !== was && !install && !busy) submit.disabled = blocked;
            }

            // The speech part appears when the build imports wb_tts (speech P3); an installation has none, because the
            // installed app reads the speech files of this server itself.
            async function ensureSpeech(result) {
                if (install || speechPart || !result || !result.imports.some(name => name.startsWith('wb_tts.'))) return speechPart;
                const s = await speechExport();
                signal.throwIfAborted();
                speechPart ||= s.createPart({ anchor: modelsBox, t, esc, api, onChange: () => updateModels(lastResult) });
                updateModels(lastResult);
                await speechPart.load(signal);
                signal.throwIfAborted();
                updateModels(lastResult);
                return speechPart;
            }

            if (install) return prepareInstallation();

            function prepareInstallation() {
                const controls = find('fieldset');
                const picker = find('.wb-install-icon');
                const preview = picker.querySelector('img');
                const file = picker.querySelector('input');
                const choose = find('[data-wb="choose-icon"]');
                const auto = find('[data-wb="auto-icon"]');
                const update = find('[data-update]');
                const risk = find('[data-review]');
                const accept = risk.querySelector('input');
                let approval = '';
                let snapshot = null;
                let icon; // undefined preserves the installed icon, null switches back to automatic.
                function setBusy(busy) {
                    name.disabled = controls.disabled = accept.disabled = choose.disabled = auto.disabled = file.disabled = busy;
                    if (busy) submit.disabled = true;
                }
                function reset() {
                    approval = '';
                    snapshot = null;
                    const src = icon?.src || desktop.wasBasIconPreview(name.value.trim(), icon === null);
                    preview.src = src;
                    auto.hidden = !src.startsWith('data:image/png;');
                    submit.textContent = t('wasbas.install.action');
                    submit.disabled = !name.value.trim();
                    accept.checked = false;
                    update.hidden = risk.hidden = true;
                    setStatus('');
                }
                choose.onclick = () => file.click();
                auto.onclick = () => { icon = null; reset(); };
                file.onchange = async () => {
                    const selected = file.files[0];
                    if (!selected) return;
                    file.value = '';
                    setBusy(true);
                    setStatus(t('wasbas.run.loading'));
                    try {
                        icon = await readLauncherIcon(selected);
                        if (!signal.aborted) reset();
                    } catch {
                        if (signal.aborted) return;
                        reset();
                        setStatus(t('wasbas.install.invalid_icon'), true);
                    } finally {
                        if (!signal.aborted) setBusy(false);
                    }
                };
                name.oninput = controls.onchange = reset;
                accept.onchange = () => { submit.disabled = !accept.checked; };
                reset();
                find('form').onsubmit = async event => {
                    event.preventDefault();
                    if (submit.disabled || !risk.hidden && !accept.checked) return;
                    setBusy(true);
                    setStatus(t('wasbas.run.building'));
                    try {
                        snapshot ||= await encodeAssets(root, assets.filter(item => item.box.checked), signal, t);
                        signal.throwIfAborted();
                        const result = await api('/api/wasbas/install', {
                            method: 'POST', signal, headers: { 'Content-Type': 'application/json' },
                            body: JSON.stringify({ name: name.value.trim(), files, assets: snapshot, approval,
                                icon_rgba: icon === null ? '' : icon?.rgba })
                        });
                        signal.throwIfAborted();
                        if (result.diagnostics) {
                            close();
                            onErrors(result.diagnostics);
                            return;
                        }
                        if (result.approval) {
                            approval = result.approval;
                            accept.checked = false;
                            update.hidden = !result.update;
                            risk.hidden = !result.review.length;
                            risk.querySelector('code').textContent = result.review.join(' · ');
                            submit.textContent = t(result.update ? 'wasbas.install.update' : 'wasbas.install.action');
                            submit.disabled = !risk.hidden;
                            setBusy(false);
                            setStatus('');
                            (risk.hidden ? submit : accept).focus();
                            return;
                        }
                        if (!result.id) throw new Error();
                        // The registry has committed. A failed refresh must never repeat an install.
                        name.closest('label').hidden = picker.hidden = controls.hidden = update.hidden = risk.hidden = true;
                        find('p').hidden = true;
                        find('[data-wb="cancel-export"]').textContent = t('desktop.close');
                        submit.hidden = true;
                        setStatus(t(result.updated ? 'wasbas.install.updated' : result.shortcut ? 'wasbas.install.done' : 'wasbas.install.menu'));
                        try {
                            await desktop.loadBootstrap({ fresh: true });
                        } catch {
                            setStatus(t('wasbas.install.refresh'));
                            return;
                        }
                        if (signal.aborted) return;
                        submit.hidden = submit.disabled = false;
                        submit.textContent = t('wasbas.install.open');
                        find('form').onsubmit = e => {
                            e.preventDefault();
                            close();
                            desktop.openApp(result.id);
                        };
                        submit.focus();
                    } catch (err) {
                        if (signal.aborted) return;
                        setBusy(false);
                        reset();
                        let reason = 'wasbas.install.failed';
                        if (err.status === 403 || err.status === 401) reason = 'wasbas.install.disabled';
                        if (err.status === 413 || err.message === t('wasbas.export.limit')) reason = 'wasbas.install.limit';
                        if (err.status === 409) reason = 'wasbas.install.conflict';
                        if (err.status === 429) reason = 'wasbas.install.busy';
                        setStatus(t(reason), true);
                    }
                };
            }

            async function compile(vector, quiet) {
                const request = { profile: 'release', files:files.filter(file => !file.path.startsWith('server/')) };
                if (vector) request.simd = true;
                const result = await api('/api/wasbas/build', { method: 'POST', signal,
                    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) });
                signal.throwIfAborted();
                if (!result.ok || !result.wasm_b64) {
                    if (quiet) return null;
                    const diagnostics = result.diagnostics || [];
                    close();
                    onErrors(diagnostics);
                    return null;
                }
                return { wasm_b64: result.wasm_b64, imports: result.imports || [] };
            }

            find('form').onsubmit = async event => {
                event.preventDefault();
                if (submit.disabled) return;
                busy = true;
                submit.disabled = mode.disabled = target.disabled = name.disabled = find('fieldset').disabled = modelsBox.disabled = true;
                if (speechPart) speechPart.box.disabled = true;
                setStatus(t('wasbas.run.building'));
                let embedded = {};
                try {
                    const backend = mode.value === 'backend';
                    const native = mode.value === 'native';
                    const platform = target.value;
                    const selected = assets.filter(item => item.box.checked);
                    if (selected.some(item => item.size > 16 * MiB) || selected.reduce((sum, item) => sum + item.size, 0) > 64 * MiB) {
                        throw new Error(t('wasbas.export.limit'));
                    }
                    const scalar = (await early) || await compile(false);
                    if (!scalar) return;
                    // The dialog's model list is the one of this build; a second build may have just supplied it.
                    if (scalar !== lastResult) { lastResult = scalar; updateModels(scalar); }
                    const util = IDE.modelsUtil;
                    const need = util.requiredModels(scalar.imports);
                    const modelMode = !need.length ? '' : native ? 'embed' : find('[name=wb-models]:checked').value;
                    if (need.length && !util.modelModes(native ? 'native' : backend ? 'backend' : 'html').includes(modelMode)) {
                        throw new Error(t(native ? 'wasbas.export.models_declined_native' : 'wasbas.export.models_declined'));
                    }
                    if (native && need.length && util.embedEstimate(need, selectedBytes()) > util.NATIVE_MAX) {
                        throw new Error(t('wasbas.export.models_too_big', { size: mb(util.embedEstimate(need, selectedBytes())) }));
                    }
                    // A program that imports wb_tts exports with speech: the part must be ready and within its budget.
                    const part = await ensureSpeech(scalar);
                    if (part && part.update(mode.value, need, modelMode === 'embed', selectedBytes())) throw new Error(part.note());
                    const vector = IDE.supportsSIMD() ? await compile(true) : scalar;
                    if (!vector) return;
                    const simd = scalar.wasm_b64 === vector.wasm_b64 ? null : vector;
                    setStatus(t('wasbas.run.loading'));
                    const resources = await runtime(scalar.imports.concat(vector.imports), signal, native, t);
                    const encoded = await encodeAssets(root, selected, signal, t);
                    signal.throwIfAborted();
                    // Each model is sourced from this server's store (asked once, checked by size and SHA-256). The
                    // page gets the base64 text; a backend export only makes sure the server holds the file.
                    for (const model of need) {
                        if (modelMode !== 'embed') break;
                        const size = util.MODELS.models[model].size;
                        const got = await util.serverModel({ api, status: modelStatus, name: model, bytes: !backend, signal,
                            asked: new Map(), live: () => !signal.aborted,
                            progress: n => setStatus(t('wasbas.models.progress', { percent: Math.floor(100 * n / size) })) });
                        if (!got.ok) {
                            signal.throwIfAborted();
                            throw new Error(t(got.reason === 'declined' ? (native ? 'wasbas.export.models_declined_native' : 'wasbas.export.models_declined') : 'wasbas.models.failed', { name: model }));
                        }
                        if (!backend) embedded[model] = await util.toBase64(new Uint8Array(got.bytes));
                    }
                    const speech = part ? await part.collect({ backend, signal,
                        progress: (n, total) => setStatus(t('wasbas.models.progress', { percent: Math.floor(100 * n / total) })) }) : null;
                    if (speech) Object.assign(resources.speech.elements, speech.elements);
                    modelStatus.clear();
                    const models = need.map(model => ({ name: model, size: util.MODELS.models[model].size,
                        sha256: util.MODELS.models[model].sha256, mode: backend && modelMode === 'embed' ? 'host' : modelMode }));
                    setStatus(t('wasbas.run.loading'));
                    const link = document.createElement('a');
                    const title = appName(name.value);
                    link.download = title + (native ? nativeTarget(platform)[0] : backend ? '.zip' : '.html');
                    let file = application(title, lang, { scalar, simd, assets: encoded, ...(models.length ? { models } : {}),
                        ...(speech ? { speech: speech.payload } : {}),
                        ...(backend ? {backend:true} : native ? {native:true} : {}) }, resources, t, esc, embedded);
                    embedded = null; // the page is a Blob now; drop the large strings
                    if (resources.speech) resources.speech.elements = {};
                    if (native) {
                        const res = await fetch('/api/wasbas/export?format=native&target=' + encodeURIComponent(platform), {
                            method: 'POST', signal, body: file, credentials: 'same-origin', redirect: 'error',
                            headers: { 'X-WasBas-Name': encodeURIComponent(title) }
                        });
                        if (!res.ok) throw new Error(res.status === 403 ? t('wasbas.export.denied') : 'HTTP ' + res.status);
                        file = await res.blob();
                        const length = res.headers.get('Content-Length');
                        if (!file.size || (length && !res.headers.has('Content-Encoding') && file.size !== Number(length))) {
                            throw new Error(t('wasbas.run.network_error'));
                        }
                    } else if (backend) {
                        const form = new FormData();
                        form.append('files', JSON.stringify(files));
                        form.append('page', file, 'index.html');
                        if (modelMode === 'embed') form.append('models', JSON.stringify(need)); // after the page
                        if (speech) form.append('speech', JSON.stringify(speech.payload.voices.map(v => v.id))); // after the models
                        const res = await fetch('/api/wasbas/export?target=' + platform, { method:'POST', signal, body:form });
                        if (!res.ok) {
                            const body = await res.json().catch(() => ({}));
                            throw new Error(res.status === 409 && body.error === 'model_missing' ? (body.name === 'phonon' ?
                                t('wasbas.export.speech_missing') : t('wasbas.export.models_missing', { name: String(body.name || '') })) :
                                body.error || 'export_failed');
                        }
                        file = await res.blob();
                        setStatus('app.wbpack · SHA-256 ' + res.headers.get('X-WasBas-SHA256'));
                        mode.onchange();
                    }
                    signal.throwIfAborted();
                    const url = URL.createObjectURL(file);
                    try {
                        link.href = url;
                        link.click();
                    } finally {
                        setTimeout(() => URL.revokeObjectURL(url), 30000);
                    }
                    if (!backend) close();
                    onSuccess(link.download);
                } catch (err) {
                    if (signal.aborted) return;
                    failed(err);
                } finally {
                    busy = false;
                    modelStatus.clear();
                    modelsBox.disabled = find('fieldset').disabled = mode.disabled = target.disabled = name.disabled = false;
                    if (speechPart) speechPart.box.disabled = false;
                    submit.disabled = blocked;
                }
            };
        }
        return { open, dispose: close };
    }

    IDE.createServerPanel = function ({ api, root, t, esc, readonly, util, state, syncCurrent, findBuffer,
        syncButtons, notifyError, showBuffer, projectFiles, assetRoot, errorText, examples }) {
        let serverDialog = null;
        let enabledTools = [];
        async function openServerPanel() {
            if (serverDialog || state.disposed) return;
            syncCurrent();
            const p = state.project;
            const key = name => t('wasbas.export.' + name);
            const call = (action, data = {}) => api('/api/wasbas/host/' + action, {
                method:'POST', headers:{ 'Content-Type':'application/json' }, body:JSON.stringify(data)
            });
            const manifest = findBuffer('wasbas.json');
            let config;
            try { config = JSON.parse(manifest?.text || util.MANIFEST_TEXT); }
            catch { notifyError('wasbas.json · ' + key('invalid')); return; }
            const backend = config.backend || {};
            const dialog = serverDialog = document.createElement('dialog');
            dialog.className = 'wb-export wb-services';
            dialog.setAttribute('aria-label', key('server'));
            const label = name => esc(key(name));
            const btn = (id, name) => '<button class="wb-btn" type="button" data-service="' + id + '">' + label(name) + '</button>';
            const area = (id, title) => '<label>' + esc(title) + '<textarea spellcheck="false" data-service="' + id + '" rows="6"></textarea></label>';
            const field = (id,title) => '<input data-service="' + id + '" aria-label="' + esc(title) + '" placeholder="' + esc(title) + '">';
            dialog.innerHTML = '<form><h2>' + label('server') + '</h2><p data-service="caps"></p>' +
                '<div class="wb-actions"><select aria-label="' + label('examples') + '" data-service="apps"></select>' +
                btn('example','examples') + '</div><section>' +
                '<details open><summary>' + label('routes') + '</summary>' + area('routes','/api/ · /hooks/') +
                '<div class="wb-actions">' + btn('source','source') + field('action','ServerCall') + btn('preview','preview') +
                '</div>' + area('payload','JSON') + '</details>' +
                '<details><summary>SQLite</summary>' + area('tables',key('tables')) + area('queries',key('queries')) +
                '<div class="wb-actions">' + field('database','DbOpen') + field('table','DbSelect') + btn('read','read') + '</div></details>' +
                '<details><summary>AgentAsk</summary><p>' + label('tools') + '</p>' +
                ['web_search','system_metrics'].map(tool => '<label><input type="checkbox" value="' + tool + '"' +
                    (enabledTools.includes(tool) ? ' checked' : '') + '> ' + tool + '</label>').join('') +
                '</details></section><div class="wb-results" role="status"></div><div class="wb-actions">' +
                btn('cancel','cancel') + btn('apply','apply') + '</div></form>';
            const get = id => dialog.querySelector('[data-service="' + id + '"]');
            const output = dialog.querySelector('[role=status]');
            dialog.onclose = () => { dialog.remove(); if (serverDialog === dialog) serverDialog = null; };
            dialog.onkeydown = event => event.stopPropagation();
            dialog.querySelector('form').onsubmit = event => event.preventDefault();
            get('cancel').onclick = () => dialog.close();
            for (const id of ['routes','tables','queries']) {
                get(id).value = JSON.stringify(backend[id === 'routes' ? 'actions' : id] || {},null,2);
            }
            const first = Object.keys(backend.actions || {})[0] || '';
            get('action').value = first;
            get('payload').value = JSON.stringify(Object.fromEntries(Object.entries(backend.actions?.[first]?.fields || {})
                .map(([k,type]) => [k, ({number:0,string:'',boolean:false,array:[],object:{}})[type]])),null,2);
            const db = Object.keys(backend.tables || {})[0] || '';
            get('database').value = db;
            get('table').value = Object.keys(backend.tables?.[db] || {})[0] || '';
            const disabled = !p || p.single || readonly;
            dialog.querySelector('section').hidden = !p || !!p.single;
            get('apply').disabled = disabled;
            get('source').disabled = disabled && !findBuffer('server/api.bas');
            get('preview').disabled = disabled;
            get('read').disabled = !p;
            get('example').disabled = true;
            root.appendChild(dialog);
            dialog.showModal();
            const definition = () => {
                const value = { ...backend };
                for (const id of ['routes','tables','queries']) {
                    const v = JSON.parse(get(id).value);
                    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error(key('invalid'));
                    value[id === 'routes' ? 'actions' : id] = v;
                }
                return JSON.stringify({ ...config, backend:value }, null, 2) + '\n';
            };
            const tools = () => Array.from(dialog.querySelectorAll('input:checked'), el => el.value);
            function commitPanel() {
                const text = definition();
                if (manifest) manifest.text = text;
                else state.buffers.push({ path:'wasbas.json', text, saved:'', version:'' });
                enabledTools = tools();
                state.lastRunKey = '';
                syncButtons();
            }
            get('apply').onclick = () => {
                try { commitPanel(); dialog.close(); }
                catch { output.textContent = key('invalid'); }
            };
            get('source').onclick = () => {
                const path = 'server/api.bas';
                try { if (!disabled) commitPanel(); }
                catch { output.textContent = key('invalid'); return; }
                if (!findBuffer(path)) state.buffers.push({ path, version:'', saved:'',
                    text:'Function Hello(payload As String) As String\n    Return "{""ok"":true}"\nEnd Function\n' });
                dialog.close();
                showBuffer(path);
            };
            async function preview(isTable) {
                let token;
                output.textContent = '…';
                get('read').disabled = get('preview').disabled = true;
                try {
                    const files = projectFiles().files.filter(f => f.path !== 'wasbas.json');
                    files.unshift({ path:'wasbas.json', text:definition() });
                    ({token} = await call('open',{root:assetRoot() || '', files, tools:tools()}));
                    const op = isTable ? 'db_select' : 'server_call';
                    const args = isTable ? [get('database').value,get('table').value,'{}'] : [get('action').value,get('payload').value];
                    const result = await call('call',{token,op,args});
                    if (result.error) throw new Error(result.error);
                    output.textContent = result.value;
                    if (isTable) {
                        const rows = JSON.parse(result.value);
                        if (!rows.length) return;
                        const table = document.createElement('table');
                        const columns = Object.keys(rows[0]);
                        for (const row of [columns,...rows.map(v => columns.map(k => v[k]))]) {
                            const tr = table.insertRow();
                            for (const item of row) tr.insertCell().textContent = String(item);
                        }
                        output.replaceChildren(table);
                    }
                } catch (err) { output.textContent = errorText(err); }
                finally {
                    if (token) call('close',{token}).catch(() => {});
                    get('read').disabled = false;
                    get('preview').disabled = disabled;
                }
            }
            get('read').onclick = () => preview(true);
            get('preview').onclick = () => preview(false);
            try {
                const [info, apps] = await Promise.all([call('info'), examples.applications()]);
                get('caps').textContent = 'AuraGo · ' + (info.capabilities || []).join(' · ');
                for (const app of apps) get('apps').add(new Option(app.title, app.id));
                get('example').disabled = false;
                get('example').onclick = async () => {
                    const app = apps[get('apps').selectedIndex];
                    dialog.close();
                    await examples.openApplication(app);
                };
            } catch (err) { output.textContent = errorText(err); }
        }
        return {
            open: openServerPanel,
            tools: () => enabledTools.slice(),
            reset() { enabledTools = []; serverDialog?.close(); }
        };
    };

    IDE.createExporter = createExporter;
    IDE.exportUtil = { runtime, application }; // for scripts/wasbas/test-speech-export-unit.mjs
})();

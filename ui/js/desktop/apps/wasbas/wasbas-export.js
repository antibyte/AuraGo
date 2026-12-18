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
    const POLICY = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; " +
        "frame-src about:; connect-src data: blob:; media-src data: blob:; img-src data: blob:; base-uri 'none'; form-action 'none'";
    // Only programs with threads may start blob: Workers; every other export keeps POLICY unchanged.
    const policyFor = threads => threads ? POLICY.replace('base-uri', 'worker-src blob:; base-uri') : POLICY;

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

    // Mirror the runner's import families. A 2D app must not carry Three.js or Rapier.
    async function runtime(imports, signal, native) {
        const data = imports.some(name => name.startsWith('wb_data.'));
        const net = imports.some(name => name.startsWith('wb_net.'));
        const threads = imports.some(name => name.startsWith('wb_par.'));
        const forms = imports.some(name => name.startsWith('wb_gui.'));
        const physics = imports.some(name => name.startsWith('wb_phys.'));
        const geometry = physics || imports.some(name => name.startsWith('wb_g3d.'));
        const vendor = geometry ? ['three-core.iife', 'three-loaders.iife'] : [];
        const extra = geometry ? ['gfx3d-scene', 'gfx3d', 'gfx3d-render', 'gfx3d-assets', 'gfx3d-fx'] : [];
        const uses = module => imports.some(name => name.startsWith(module + '.'));
        if (uses('wb_synth') || uses('wb_midi')) extra.push('synth-dsp', 'synth');
        if (uses('wb_midi')) extra.push('midi');
        if (uses('wb_speech')) extra.push('speech');
        if (uses('wb_mic')) extra.push('mic');
        if (uses('wb_cam')) extra.push('cam');
        if (uses('wb_mod')) {
            vendor.push('openmpt.iife');
            extra.push('mod');
        }
        if (uses('wb_bfxr')) {
            vendor.push('bfxr.iife');
            extra.push('bfxr');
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
        const [css, scripts, devices, bridge, player, style, licenses, transport] = await Promise.all([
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
            vendor.length ? source(VENDOR + 'LICENSES.txt') : '',
            net ? script('transport', 'runtime') : ''
        ]);
        // The Worker script is built from these texts (par.js workerSources: core, data, par); the page has no origin to load from.
        const workers = threads ? inline('WasBasRuntime.workerSources = ' + JSON.stringify(Object.fromEntries(
            [['core', 'runtime/core.js'], ['data', data && 'runtime/data.js'], ['par', 'runtime/par.js']]
                .filter(([, key]) => key).map(([name, key]) => [name, raw[key]]))).replace(/</g, '\x5cu003c') + ';') : '';
        const doc = '<!doctype html><html data-wb-parent="*"' + (native ? ' data-wb-native' : '') + '><head><meta charset="utf-8">' +
            '<meta http-equiv="Content-Security-Policy" content="' + policyFor(threads) + '"><style>' + css +
            '</style>' + scripts.join('') + workers + '</head><body><div id="wb-screen" class="wb-screen" tabindex="0"></div></body></html>';
        return { doc, devices, bridge, player, style, licenses, transport, threads };
    }

    function application(title, lang, data, resources, t, esc) {
        const labels = { 'desktop.app_wasbas': 'WasBas' };
        for (const key of RUN_LABELS) labels['wasbas.run.' + key] = t('wasbas.run.' + key);
        for (const key of TOOL_LABELS) labels['wasbas.toolbar.' + key] = t('wasbas.toolbar.' + key);
        let policy = resources.transport ? policyFor(resources.threads).replace('connect-src data: blob:', 'connect-src data: blob: https: wss: http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*') : policyFor(resources.threads);
        if (data.backend) {
            policy = policy.replace('connect-src data:', "connect-src 'self' data:");
            labels['wasbas.toolbar.logout'] = t('wasbas.export.logout');
        }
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
        return new Blob([
            '<!doctype html><html lang="', esc(lang), '"><head><meta charset="utf-8">',
            '<meta name="viewport" content="width=device-width,initial-scale=1">',
            '<meta http-equiv="Content-Security-Policy" content="', policy, '">',
            '<title>', esc(title), '</title><style>', resources.style, '</style></head><body', data.native ? ' class="native"' : '', '>',
            '<!-- WasBas runtime · AuraGo · GPL-3.0 · https://github.com/antibyte/AuraGo -->',
            toolbar, '<div role="status" id="notice"></div><main id="stage"></main>',
            '<script type="application/json" id="package">', payload, '</script>',
            inline(resources.devices), inline(resources.bridge), inline(resources.player), '</body></html>'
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

        async function open({ title, files, root, gallery, install = false }) {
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
                assets = root ? await projects.listAssets(root) : IDE.projectUtil.exampleAssets(gallery)
                    .map(item => ({ path: 'assets/' + item.name, bytes: item.bytes, size: item.bytes.byteLength }));
                if (signal.aborted) return;
                find('fieldset').hidden = !assets.length;
                for (const asset of assets) {
                    const row = document.createElement('label');
                    const box = document.createElement('input');
                    box.type = 'checkbox';
                    box.checked = true;
                    asset.box = box;
                    const size = document.createElement('small');
                    size.textContent = Math.ceil(asset.size / 1024).toLocaleString() + ' KiB';
                    row.append(box, asset.path, size);
                    find('.wb-asset-list').appendChild(row);
                }
                setStatus('');
                submit.disabled = false;
            } catch (err) {
                failed(err);
                return;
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

            async function compile(vector) {
                const request = { profile: 'release', files:files.filter(file => !file.path.startsWith('server/')) };
                if (vector) request.simd = true;
                const result = await api('/api/wasbas/build', { method: 'POST', signal,
                    headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request) });
                signal.throwIfAborted();
                if (!result.ok || !result.wasm_b64) {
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
                submit.disabled = mode.disabled = target.disabled = name.disabled = find('fieldset').disabled = true;
                setStatus(t('wasbas.run.building'));
                try {
                    const backend = mode.value === 'backend';
                    const native = mode.value === 'native';
                    const platform = target.value;
                    const selected = assets.filter(item => item.box.checked);
                    if (selected.some(item => item.size > 16 * MiB) || selected.reduce((sum, item) => sum + item.size, 0) > 64 * MiB) {
                        throw new Error(t('wasbas.export.limit'));
                    }
                    const scalar = await compile(false);
                    if (!scalar) return;
                    // Stage 4 packs the models; until then a program that uses them cannot leave the IDE (§12).
                    if (scalar.imports.some(name => name.startsWith('wb_ai.'))) throw new Error(t('wasbas.export.ai_later'));
                    const vector = IDE.supportsSIMD() ? await compile(true) : scalar;
                    if (!vector) return;
                    const simd = scalar.wasm_b64 === vector.wasm_b64 ? null : vector;
                    setStatus(t('wasbas.run.loading'));
                    const resources = await runtime(scalar.imports.concat(vector.imports), signal, native);
                    const encoded = await encodeAssets(root, selected, signal, t);
                    signal.throwIfAborted();
                    const link = document.createElement('a');
                    const title = appName(name.value);
                    link.download = title + (native ? nativeTarget(platform)[0] : backend ? '.zip' : '.html');
                    let file = application(title, lang, { scalar, simd, assets: encoded,
                        ...(backend ? {backend:true} : native ? {native:true} : {}) }, resources, t, esc);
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
                        const res = await fetch('/api/wasbas/export?target=' + platform, { method:'POST', signal, body:form });
                        if (!res.ok) throw new Error((await res.json()).error || 'export_failed');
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
                    submit.disabled = mode.disabled = target.disabled = name.disabled = find('fieldset').disabled = false;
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
})();

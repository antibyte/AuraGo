// Build an offline HTML application from a snapshot of the editor. Program strings are always data.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;
    const MiB = 1024 * 1024;
    const RUNTIME = '/js/wasbas/runtime/';
    const VENDOR = '/js/vendor/wasbas/';
    const BASE = ['core', 'console', 'gfx2d', 'gfx-webgl', 'input', 'audio', 'qb-screen', 'storage', 'screen-view'];
    const RUN_LABELS = ['idle', 'building', 'running', 'sleeping', 'input', 'waiting_key', 'loading',
        'done', 'stopped', 'error', 'trap', 'ready_timeout', 'audio_blocked', 'store_failed', 'mic_failed'];
    const TOOL_LABELS = ['restart', 'stop', 'fullscreen', 'mic', 'mic_off', 'mic_on', 'mic_pending'];
    const POLICY = "default-src 'none'; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; " +
        "frame-src about:; connect-src data: blob:; media-src data: blob:; img-src data: blob:; base-uri 'none'; form-action 'none'";

    function filename(value) {
        const name = String(value).replace(/[<>:"/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '_')
            .trim().replace(/\.(?:html?|bas)$/i, '').slice(0, 100).replace(/[. ]+$/, '');
        return (/^(?:con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name) ? '_' : '') + (name || 'WasBas') + '.html';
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
    async function runtime(imports, signal) {
        const data = imports.some(name => name.startsWith('wb_data.'));
        const net = imports.some(name => name.startsWith('wb_net.'));
        const forms = imports.some(name => name.startsWith('wb_gui.'));
        const physics = imports.some(name => name.startsWith('wb_phys.'));
        const geometry = physics || imports.some(name => name.startsWith('wb_g3d.'));
        const vendor = geometry ? ['three-core.iife', 'three-loaders.iife'] : [];
        const extra = geometry ? ['gfx3d-scene', 'gfx3d', 'gfx3d-render', 'gfx3d-assets', 'gfx3d-fx'] : [];
        const uses = module => imports.some(name => name.startsWith(module + '.'));
        if (uses('wb_synth') || uses('wb_midi')) extra.push('synth-dsp', 'synth');
        if (uses('wb_midi')) extra.push('midi');
        if (uses('wb_speech')) extra.push('speech');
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
        async function script(name, folder, preload) {
            const file = name + '.js';
            const code = await source((folder === 'vendor' ? VENDOR : RUNTIME) + file);
            const mark = preload ? '\n;WasBasRuntime.loadedScripts.add("' + folder + '/' + file + '");' : '';
            return inline(code + mark);
        }
        const [css, scripts, bridge, player, style, licenses, transport] = await Promise.all([
            Promise.all([source('/css/wasbas-runner.css'), forms ? source('/css/wasbas-forms.css') : '']).then(parts => parts.join('\n')),
            Promise.all([
                ...BASE.map(name => script(name, 'runtime')),
                ...(forms ? [script('gui', 'runtime')] : []),
                ...(data ? [script('data', 'runtime')] : []),
                ...(net ? [script('net', 'runtime')] : []),
                ...vendor.map(name => script(name, 'vendor', true)),
                ...extra.map(name => script(name, 'runtime', true)),
                script('runner', 'runtime')
            ]),
            source('/js/desktop/apps/wasbas/wasbas-run.js'),
            source('/js/wasbas/standalone.js'),
            source('/css/wasbas-standalone.css'),
            vendor.length ? source(VENDOR + 'LICENSES.txt') : '',
            net ? script('transport', 'runtime') : ''
        ]);
        const doc = '<!doctype html><html data-wb-parent="*"><head><meta charset="utf-8">' +
            '<meta http-equiv="Content-Security-Policy" content="' + POLICY + '"><style>' + css +
            '</style>' + scripts.join('') + '</head><body><div id="wb-screen" class="wb-screen" tabindex="0"></div></body></html>';
        return { doc, bridge, player, style, licenses, transport };
    }

    function application(title, lang, data, resources, t, esc) {
        const labels = { 'desktop.app_wasbas': 'WasBas' };
        for (const key of RUN_LABELS) labels['wasbas.run.' + key] = t('wasbas.run.' + key);
        for (const key of TOOL_LABELS) labels['wasbas.toolbar.' + key] = t('wasbas.toolbar.' + key);
        const policy = resources.transport ? POLICY.replace('connect-src data: blob:', 'connect-src data: blob: https: wss: http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*') : POLICY;
        if (resources.transport) {
            for (const key of ['title','scope','cookies','allow','deny']) labels['wasbas.network.' + key] = t('wasbas.network.' + key);
        }
        const payload = JSON.stringify({
            transport: resources.transport,
            ...data, labels, document: resources.doc, licenses: resources.licenses,
            storage: 'wasbas.app.' + crypto.getRandomValues(new Uint32Array(4)).join('-')
        }).replace(/</g, '\\u003c');
        function button(id, action) {
            return '<button id="' + id + '"' + (id === 'mic' ? ' hidden' : '') + '>' + esc(labels['wasbas.toolbar.' + action]) + '</button>';
        }
        return new Blob([
            '<!doctype html><html lang="', esc(lang), '"><head><meta charset="utf-8">',
            '<meta name="viewport" content="width=device-width,initial-scale=1">',
            '<meta http-equiv="Content-Security-Policy" content="', policy, '">',
            '<title>', esc(title), '</title><style>', resources.style, '</style></head><body>',
            '<!-- WasBas runtime · AuraGo · GPL-3.0 · https://github.com/antibyte/AuraGo -->',
            '<header><strong>', esc(title), '</strong><span id="status"></span><nav>',
            button('mic', 'mic'), button('restart', 'restart'), button('stop', 'stop'), button('full', 'fullscreen'),
            '</nav></header><div role="status" id="notice"></div><main id="stage"></main>',
            '<script type="application/json" id="package">', payload, '</script>',
            inline(resources.bridge), inline(resources.player), '</body></html>'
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

    function createExporter(host, { api, t, esc, lang, projects, onErrors, onSuccess }) {
        let active = null;
        function close() {
            if (!active) return;
            active.controller.abort();
            active.dialog.close();
            active.dialog.remove();
            active = null;
        }

        async function open({ title, files, root, gallery }) {
            if (active) return;
            const controller = new AbortController();
            const { signal } = controller;
            const dialog = document.createElement('dialog');
            active = { dialog, controller };
            dialog.className = 'wb-export';
            dialog.dataset.wb = 'export-dialog';
            const word = key => esc(t('wasbas.export.' + key));
            dialog.setAttribute('aria-label', t('wasbas.export.title'));
            dialog.innerHTML = '<form><h2>' + word('title') + '</h2><p>' + word('description') + '</p>' +
                '<label class="wb-export-name">' + word('name') + '<input data-wb="filename" maxlength="105" required></label>' +
                '<fieldset hidden><legend>' + word('assets') + '</legend><div class="wb-asset-list"></div></fieldset>' +
                '<p class="wb-progress" role="status"></p><div class="wb-actions">' +
                '<button type="button" class="wb-btn" data-wb="cancel-export">' + word('cancel') + '</button>' +
                '<button type="submit" class="wb-btn" data-wb="download" data-variant="primary" disabled>' + word('download') + '</button></div></form>';
            const find = selector => dialog.querySelector(selector);
            const name = find('input');
            name.value = filename(title);
            const status = find('[role=status]');
            const submit = find('[type=submit]');
            const setStatus = (message, failed = false) => {
                status.textContent = message;
                status.dataset.error = String(failed);
            };
            const failed = err => setStatus(t('wasbas.export.failed', { error: err.message || err.code || String(err) }), true);
            find('[type=button]').onclick = close;
            dialog.oncancel = event => { event.preventDefault(); close(); };
            dialog.onkeydown = event => {
                event.stopPropagation();
                if (event.key === 'F5' || (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') event.preventDefault();
            };
            host.appendChild(dialog);
            dialog.showModal();
            name.setSelectionRange(0, name.value.length - 5);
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

            async function compile(vector) {
                const request = { profile: 'release', files };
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
                submit.disabled = name.disabled = find('fieldset').disabled = true;
                setStatus(t('wasbas.run.building'));
                try {
                    const selected = assets.filter(item => item.box.checked);
                    if (selected.some(item => item.size > 16 * MiB) || selected.reduce((sum, item) => sum + item.size, 0) > 64 * MiB) {
                        throw new Error(t('wasbas.export.limit'));
                    }
                    const scalar = await compile(false);
                    if (!scalar) return;
                    const vector = IDE.supportsSIMD() ? await compile(true) : scalar;
                    if (!vector) return;
                    const simd = scalar.wasm_b64 === vector.wasm_b64 ? null : vector;
                    setStatus(t('wasbas.run.loading'));
                    const resources = await runtime(scalar.imports.concat(vector.imports), signal);
                    const encoded = await encodeAssets(root, selected, signal, t);
                    signal.throwIfAborted();
                    const link = document.createElement('a');
                    link.download = filename(name.value);
                    const file = application(link.download.slice(0, -5), lang, { scalar, simd, assets: encoded }, resources, t, esc);
                    const url = URL.createObjectURL(file);
                    try {
                        link.href = url;
                        link.click();
                    } finally {
                        setTimeout(() => URL.revokeObjectURL(url), 30000);
                    }
                    close();
                    onSuccess(link.download);
                } catch (err) {
                    if (signal.aborted) return;
                    submit.disabled = name.disabled = find('fieldset').disabled = false;
                    failed(err);
                }
            };
        }
        return { open, dispose: close };
    }

    IDE.createExporter = createExporter;
})();

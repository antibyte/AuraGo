(function () {
    'use strict';

    const base = '/api/desktop/svg-magic/';
    const windows = new Map();
    const fileLimit = 16 * 1024 * 1024;

    function imageType(name) {
        if (/\.png$/i.test(name)) return 'image/png';
        if (/\.jpe?g$/i.test(name)) return 'image/jpeg';
        return '';
    }

    async function consumeResult(response, onPhase) {
        if (!response.ok) {
            const error = await response.json().catch(() => ({}));
            throw new Error(error.code || error.error || 'runtime_failed');
        }
        if (!response.body || !response.headers.get('Content-Type')?.startsWith('text/event-stream')) {
            throw new Error('runtime_failed');
        }
        const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
        let pending = '';
        try {
            for (;;) {
                const { value, done } = await reader.read();
                if (done) throw new Error('runtime_failed');
                pending += value;
                if (pending.length > 16 * 1024 * 1024) throw new Error('runtime_failed');
                let boundary;
                while ((boundary = /\r?\n\r?\n/.exec(pending))) {
                    const frame = pending.slice(0, boundary.index);
                    pending = pending.slice(boundary.index + boundary[0].length);
                    const event = /^event: (.+)$/m.exec(frame)?.[1]?.trim();
                    const json = /^data: (.+)$/m.exec(frame)?.[1];
                    if (!event || !json) continue;
                    const eventData = JSON.parse(json);
                    if (event === 'phase') onPhase(eventData.state);
                    if (event === 'failed') throw new Error(eventData.error);
                    if (event === 'result' && typeof eventData.svg === 'string') return eventData.svg;
                }
            }
        } finally {
            await reader.cancel().catch(() => {});
            reader.releaseLock();
        }
    }

    function dispose(id) {
        const windowState = windows.get(id);
        if (!windowState) return;
        windows.delete(id);
        windowState.dispose();
    }

    function render(host, id, context) {
        dispose(id);
        if (!host) return;
        const life = new AbortController();
        const t = key => context.t('svg_magic.' + key);
        const root = document.createElement('section');
        root.className = 'svg-magic';
        host.replaceChildren(root);

        const toolbar = document.createElement('div');
        toolbar.className = 'svg-magic-toolbar';
        root.append(toolbar);
        function button(label, action, parent = toolbar) {
            const element = document.createElement('button');
            element.type = 'button';
            element.className = 'vd-btn';
            element.textContent = t(label);
            element.addEventListener('click', action);
            parent.append(element);
            return element;
        }

        const local = document.createElement('input');
        local.type = 'file';
        local.accept = 'image/png,image/jpeg,.png,.jpg,.jpeg';
        local.hidden = true;
        root.append(local);
        let source = null;
        let svg = '';
        let sourceURL = '';
        let svgURL = '';
        let active = null;
        let runtime = null;
        let pollTimer = null;
        let statusRequest = 0;
        let choosing = false;
        let saving = false;

        const open = button('open', () => local.click());
        const workspace = button('workspace', chooseWorkspace);
        const convert = button('convert', generate);
        convert.classList.add('svg-magic-primary');
        const cancel = button('cancel', () => active?.abort());
        const download = button('download', () => {
            if (!svgURL) return;
            const link = document.createElement('a');
            link.href = svgURL;
            link.download = filename();
            link.click();
        });
        const save = button('save', saveWorkspace);

        const info = document.createElement('div');
        info.className = 'svg-magic-info';
        const status = document.createElement('span');
        status.setAttribute('role', 'status');
        const diagnostics = document.createElement('p');
        diagnostics.className = 'svg-magic-diagnostics';
        diagnostics.hidden = true;
        const config = document.createElement('a');
        config.href = '/config?section=svg_generator';
        config.target = '_blank';
        config.rel = 'noopener';
        config.textContent = t('configure');
        const refresh = button('refresh', () => refreshStatus(), info);
        info.prepend(status, config);
        info.append(diagnostics);
        root.append(info);

        const previews = document.createElement('div');
        previews.className = 'svg-magic-previews';
        root.append(previews);
        function panel(label, empty) {
            const figure = document.createElement('figure');
            const title = document.createElement('figcaption');
            title.textContent = t(label);
            const surface = document.createElement('div');
            surface.className = 'svg-magic-surface';
            const image = document.createElement('img');
            image.alt = t(label);
            image.hidden = true;
            const placeholder = document.createElement('span');
            placeholder.textContent = t(empty);
            surface.append(image, placeholder);
            figure.append(title, surface);
            previews.append(figure);
            return { image, placeholder };
        }
        const original = panel('original', 'drop');
        const result = panel('result', 'empty_result');

        function feedback(code) {
            const key = 'state.' + (code || 'runtime_failed');
            const label = t(key);
            status.textContent = label === 'svg_magic.' + key ? context.t('svg_magic.state.runtime_failed') : label;
            diagnostics.hidden = true;
        }

        function showStatus(view) {
            if (status.textContent !== view.title) status.textContent = view.title;
            diagnostics.textContent = [view.detail, view.error, view.progress?.label, view.retry,
                runtime?.state !== 'ready' ? view.gpu : ''].filter(Boolean).join(' · ');
            diagnostics.hidden = !diagnostics.textContent;
        }

        function controls() {
            const readonly = runtime ? runtime.readonly : context.readonly;
            const busy = !!active;
            open.disabled = busy;
            workspace.disabled = busy;
            convert.disabled = busy || !source || readonly || !runtime?.enabled ||
                !runtime.desktop_enabled || runtime.state !== 'ready';
            cancel.hidden = !busy;
            save.disabled = !svg || readonly || busy || saving;
            download.disabled = !svg || busy;
            config.hidden = runtime?.enabled && runtime?.desktop_enabled && runtime?.state !== 'setup_failed';
            refresh.hidden = busy;
        }

        function resetResult() {
            if (svgURL) URL.revokeObjectURL(svgURL);
            svgURL = '';
            svg = '';
            result.image.removeAttribute('src');
            result.image.hidden = true;
            result.placeholder.hidden = false;
        }

        function setSource(file, path = '') {
            if (active || life.signal.aborted) return;
            const name = file?.name || path.split(/[\\/]/).pop() || '';
            const type = imageType(name);
            if (!type || (file && (file.size < 1 || file.size > fileLimit))) {
                feedback('invalid_image');
                return;
            }
            if (sourceURL) URL.revokeObjectURL(sourceURL);
            sourceURL = file ? URL.createObjectURL(file) : '';
            original.image.src = sourceURL || '/api/desktop/preview?path=' + encodeURIComponent(path);
            original.image.hidden = false;
            original.placeholder.hidden = true;
            source = { file, path, type, name };
            resetResult();
            if (runtime) showStatus(window.AuraSVGMagicStatus.describe(runtime, context.t));
            controls();
        }

        async function chooseWorkspace() {
            if (choosing) return;
            choosing = true;
            try {
                const picked = await context.openFileDialog({
                    title: t('workspace'), signal: life.signal,
                    filters: [{ label: 'PNG / JPEG', extensions: ['png', 'jpg', 'jpeg'] }]
                });
                if (picked?.path) setSource(null, picked.path);
            } catch (_) {
                if (!life.signal.aborted) feedback('invalid_image');
            } finally { choosing = false; }
        }

        async function refreshStatus(updateText = true) {
            clearTimeout(pollTimer);
            const request = ++statusRequest;
            try {
                const signal = AbortSignal.any([life.signal, AbortSignal.timeout(6000)]);
                const response = await context.api(base + 'status', { signal });
                if (life.signal.aborted || request !== statusRequest) return;
                if (typeof response?.enabled !== 'boolean') throw new Error('Invalid SVG status response');
                runtime = response;
                if (updateText && !active && !svg) {
                    showStatus(window.AuraSVGMagicStatus.describe(runtime, context.t));
                }
                if (runtime.enabled && runtime.desktop_enabled && !runtime.readonly && runtime.state !== 'ready') {
                    pollTimer = setTimeout(refreshStatus, 1500);
                }
            } catch (error) {
                if (!life.signal.aborted && request === statusRequest) {
                    runtime = null;
                    if (updateText && !active && !svg) {
                        showStatus({ title: window.AuraSVGMagicStatus.requestError(context.t, error.status, error.body?.error) });
                    }
                    pollTimer = setTimeout(refreshStatus, 3000);
                }
            } finally { controls(); }
        }

        async function generate() {
            if (!source || active || convert.disabled) return;
            active = new AbortController();
            const job = active;
            resetResult();
            feedback('preparing');
            controls();
            const { file, path, type } = source;
            let completion = '';
            try {
                const response = await fetch(base + 'convert', {
                    method: 'POST', credentials: 'same-origin', signal: job.signal,
                    headers: { 'Content-Type': file ? type : 'application/json' },
                    body: file || JSON.stringify({ path })
                });
                const value = await consumeResult(response, feedback);
                if (life.signal.aborted || job.signal.aborted) return;
                svg = value;
                svgURL = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
                result.image.src = svgURL;
                result.image.hidden = false;
                result.placeholder.hidden = true;
                completion = 'complete';
            } catch (error) {
                completion = job.signal.aborted ? 'cancelled' : error.message;
            } finally {
                if (active === job) active = null;
                if (!life.signal.aborted) {
                    if (completion) feedback(completion);
                    const memoryBlocked = completion === 'vram_busy' || completion === 'vram_low';
                    if (memoryBlocked) runtime = null;
                    controls();
                    refreshStatus(memoryBlocked);
                }
            }
        }

        function filename() {
            const stem = String(source?.name || 'image').replace(/\.[^.]+$/, '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '_');
            return (stem.slice(0, 100) || 'image') + '.svg';
        }

        async function saveWorkspace() {
            if (save.disabled) return;
            saving = true;
            controls();
            try {
                const saved = await context.saveFileDialog({
                    title: t('save'), defaultName: filename(), content: svg, initialPath: 'Documents',
                    filters: [{ label: 'SVG', extensions: ['svg'] }], signal: life.signal
                });
                if (saved?.path) feedback('saved');
            } catch (_) {
                if (!life.signal.aborted) feedback('save_failed');
            } finally {
                saving = false;
                controls();
            }
        }

        local.addEventListener('change', () => {
            if (local.files.length === 1) setSource(local.files[0]);
            local.value = '';
        });
        root.addEventListener('dragover', event => {
            if (Array.from(event.dataTransfer?.types || []).includes('Files')) event.preventDefault();
        });
        root.addEventListener('drop', event => {
            if (!event.dataTransfer?.files?.length) return;
            event.preventDefault();
            if (event.dataTransfer.files.length === 1) setSource(event.dataTransfer.files[0]);
            else feedback('invalid_image');
        });
        window.addEventListener('aurago:desktop-policy', () => refreshStatus(), { signal: life.signal });
        windows.set(id, {
            dispose() {
                life.abort();
                active?.abort();
                clearTimeout(pollTimer);
                if (sourceURL) URL.revokeObjectURL(sourceURL);
                resetResult();
            }
        });
        if (context.path) setSource(null, context.path);
        feedback('checking');
        controls();
        refreshStatus();
    }

    window.SVGMagicApp = { render, dispose };
})();

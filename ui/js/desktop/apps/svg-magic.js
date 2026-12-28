(function () {
    'use strict';

    const base = '/api/desktop/svg-magic/';
    const windows = new Map();
    const fileLimit = 16 * 1024 * 1024;
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const phases = ['preparing', 'starting', 'generating', 'validating'];
    const zoomLevels = [1, 2, 3, 4];
    const backgrounds = ['checker', 'light', 'dark'];
    const setupStates = new Set(['runtime_missing', 'model_missing', 'installing', 'freeing_vram', 'waiting_for_vram']);
    const busyStates = new Set(['checking']);
    const successStates = new Set(['complete', 'saved', 'copied']);
    const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
    const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 0 });

    // Stroke icons on a 16×16 grid. They carry no text, so a button's label stays its only text content.
    const icons = {
        open: ['M2 3.75A1.75 1.75 0 0 1 3.75 2h8.5A1.75 1.75 0 0 1 14 3.75v8.5A1.75 1.75 0 0 1 12.25 14h-8.5A1.75 1.75 0 0 1 2 12.25z', 'M2.25 11.75 5.5 8.5l2.5 2.5 2.25-3 3.5 4.75', 'M5.25 5.75h.01'],
        workspace: ['M1.75 4.5A1.5 1.5 0 0 1 3.25 3h2.6l1.5 1.75h5.4a1.5 1.5 0 0 1 1.5 1.5v5.5a1.5 1.5 0 0 1-1.5 1.5h-9.5a1.5 1.5 0 0 1-1.5-1.5z'],
        convert: ['M6.5 1.75 7.7 5.3l3.55 1.2-3.55 1.2-1.2 3.55-1.2-3.55L1.75 6.5 5.3 5.3z', 'M12.25 9.25l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z'],
        cancel: ['M8 1.75a6.25 6.25 0 1 0 0 12.5 6.25 6.25 0 0 0 0-12.5z', 'M5.75 5.75h4.5v4.5h-4.5z'],
        download: ['M8 2.25v7.5', 'M4.75 6.75 8 10l3.25-3.25', 'M2.75 13.5h10.5'],
        save: ['M3.25 2.25h7.4l2.85 2.85v7.65a1 1 0 0 1-1 1H3.25a1 1 0 0 1-1-1v-9.5a1 1 0 0 1 1-1z', 'M5.5 2.25v3h4.5v-3', 'M5 13.75v-4h6v4'],
        copy: ['M5.75 5.75h6.5a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-6.5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1z', 'M10.75 5.75V3.75a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2'],
        zoomIn: ['M7 2.25a4.75 4.75 0 1 0 0 9.5 4.75 4.75 0 0 0 0-9.5z', 'M10.5 10.5l3.25 3.25', 'M7 4.75v4.5M4.75 7h4.5'],
        zoomOut: ['M7 2.25a4.75 4.75 0 1 0 0 9.5 4.75 4.75 0 0 0 0-9.5z', 'M10.5 10.5l3.25 3.25', 'M4.75 7h4.5'],
        compare: ['M2.25 3.75A1.5 1.5 0 0 1 3.75 2.25h8.5a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5h-8.5a1.5 1.5 0 0 1-1.5-1.5z', 'M8 2.25v11.5', 'M5.75 6 4.25 8l1.5 2', 'M10.25 6l1.5 2-1.5 2'],
        refresh: ['M13.25 8a5.25 5.25 0 1 1-1.55-3.72', 'M13.5 1.75v2.75h-2.75'],
        alert: ['M8 2.25 14.25 13.5H1.75z', 'M8 6.5v3', 'M8 11.5h.01'],
        arrow: ['M3 8h9.5', 'M8.75 4.25 12.5 8l-3.75 3.75']
    };

    function icon(name, className = 'svg-magic-icon') {
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 16 16');
        svg.setAttribute('class', className);
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        for (const d of icons[name] || []) {
            const path = document.createElementNS(SVG_NS, 'path');
            path.setAttribute('d', d);
            svg.append(path);
        }
        return svg;
    }

    // The app motif: a bezier curve between two anchors with a sparkle. Ghost leaves the curve undrawn.
    function art(ghost) {
        const svg = document.createElementNS(SVG_NS, 'svg');
        svg.setAttribute('viewBox', '0 0 72 72');
        svg.setAttribute('class', ghost ? 'svg-magic-art is-ghost' : 'svg-magic-art');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        const shapes = [
            ['rect', { x: 8, y: 8, width: 56, height: 56, rx: 12, class: 'svg-magic-art-frame' }],
            ['path', { d: 'M20 50C20 26 42 46 52 22', class: 'svg-magic-art-path' }],
            ['path', { d: 'M20 50V33M52 22H35', class: 'svg-magic-art-handle' }],
            ['rect', { x: 16.5, y: 46.5, width: 7, height: 7, class: 'svg-magic-art-anchor' }],
            ['rect', { x: 48.5, y: 18.5, width: 7, height: 7, class: 'svg-magic-art-anchor' }],
            ['path', { d: 'M53 43l1.7 4.3L59 49l-4.3 1.7L53 55l-1.7-4.3L47 49l4.3-1.7z', class: 'svg-magic-art-spark' }]
        ];
        for (const [tag, attributes] of shapes) {
            const shape = document.createElementNS(SVG_NS, tag);
            for (const [key, value] of Object.entries(attributes)) shape.setAttribute(key, value);
            svg.append(shape);
        }
        return svg;
    }

    function fmtBytes(bytes) {
        if (!Number.isFinite(bytes) || bytes < 1) return '';
        if (bytes < 1024) return Math.round(bytes) + ' B';
        if (bytes < 1048576) return number.format(bytes / 1024) + ' KB';
        return number.format(bytes / 1048576) + ' MB';
    }

    function imageType(name) {
        if (/\.png$/i.test(name)) return 'image/png';
        if (/\.jpe?g$/i.test(name)) return 'image/jpeg';
        return '';
    }

    async function consumeResult(response, onPhase, onPreview) {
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
                    if (event === 'preview' && typeof eventData.svg === 'string' && eventData.svg) onPreview(eventData.svg);
                    if (event === 'failed') throw new Error(eventData.error);
                    if (event === 'result' && typeof eventData.svg === 'string' && eventData.svg) return eventData.svg;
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
        const signal = life.signal;
        const t = key => context.t('svg_magic.' + key);
        const listen = (target, type, handler, options) => target.addEventListener(type, handler, { signal, ...options });

        const root = document.createElement('section');
        root.className = 'svg-magic';
        root.tabIndex = -1;
        root.dataset.state = 'idle';
        root.dataset.bg = 'checker';
        root.dataset.compare = 'off';
        host.replaceChildren(root);

        let source = null;
        let svg = '';
        let sourceURL = '';
        let svgURL = '';
        let active = null;
        let runtime = null;
        let pollTimer = null;
        let tickTimer = null;
        let statusRequest = 0;
        let choosing = false;
        let saving = false;
        let comparing = false;
        let zoom = 1;
        let split = 50;
        let dragDepth = 0;
        let startedAt = 0;
        const sharedScroll = new WeakMap();

        function button(parent, label, iconName, action, optional = false) {
            const element = document.createElement('button');
            element.type = 'button';
            element.className = 'svg-magic-btn';
            const text = document.createElement('span');
            text.className = optional ? 'svg-magic-btn-text svg-magic-optional' : 'svg-magic-btn-text';
            text.textContent = t(label);
            element.append(icon(iconName), text);
            element.addEventListener('click', action);
            parent.append(element);
            return element;
        }

        function iconButton(label, iconName, action, className = 'svg-magic-tool') {
            const element = document.createElement('button');
            element.type = 'button';
            element.className = className;
            element.title = t(label);
            element.setAttribute('aria-label', t(label));
            element.append(icon(iconName));
            element.addEventListener('click', action);
            return element;
        }

        function group(name) {
            const element = document.createElement('div');
            element.className = 'svg-magic-group svg-magic-group-' + name;
            return element;
        }

        function separator() {
            const element = document.createElement('span');
            element.className = 'svg-magic-tools-sep';
            element.setAttribute('aria-hidden', 'true');
            return element;
        }

        // Status capsule: runtime state, diagnostics and the setup download progress.
        const statusBar = document.createElement('header');
        statusBar.className = 'svg-magic-status';
        const dot = document.createElement('span');
        dot.className = 'svg-magic-status-dot';
        dot.setAttribute('aria-hidden', 'true');
        const statusBody = document.createElement('div');
        statusBody.className = 'svg-magic-status-body';
        const status = document.createElement('span');
        status.className = 'svg-magic-status-title';
        status.setAttribute('role', 'status');
        const conversionNote = document.createElement('p');
        conversionNote.className = 'svg-magic-conversion-note';
        conversionNote.setAttribute('role', 'note');
        conversionNote.textContent = t('conversion_notice');
        const diagnostics = document.createElement('p');
        diagnostics.className = 'svg-magic-diagnostics';
        diagnostics.hidden = true;
        const progress = document.createElement('div');
        progress.className = 'svg-magic-progress';
        progress.hidden = true;
        const progressBar = document.createElement('span');
        progress.append(progressBar);
        statusBody.append(status, conversionNote, diagnostics, progress);
        const statusActions = document.createElement('div');
        statusActions.className = 'svg-magic-status-actions';
        const config = document.createElement('a');
        config.className = 'svg-magic-config';
        config.href = '/config?section=svg_generator';
        config.target = '_blank';
        config.rel = 'noopener';
        config.textContent = t('configure');
        const refresh = iconButton('refresh', 'refresh', () => refreshStatus(), 'svg-magic-tool svg-magic-tool-lg');
        statusActions.append(config, refresh);
        statusBar.append(dot, statusBody, statusActions);
        root.append(statusBar);

        // Stage: the source plate, the result plate, the connector between them and the compare divider.
        const previews = document.createElement('div');
        previews.className = 'svg-magic-previews';

        function plate(kind, label) {
            const figure = document.createElement('figure');
            figure.className = 'svg-magic-plate svg-magic-' + kind;
            const head = document.createElement('figcaption');
            head.className = 'svg-magic-plate-head';
            const name = document.createElement('span');
            name.className = 'svg-magic-plate-label';
            name.textContent = t(label);
            const meta = document.createElement('span');
            meta.className = 'svg-magic-meta';
            head.append(name, meta);
            const surface = document.createElement('div');
            surface.className = 'svg-magic-surface';
            surface.dataset.label = t(label);
            const view = document.createElement('div');
            view.className = 'svg-magic-view';
            view.hidden = true;
            const image = document.createElement('img');
            image.alt = t(label);
            image.hidden = true;
            view.append(image);
            surface.append(view);
            const foot = document.createElement('footer');
            foot.className = 'svg-magic-plate-foot';
            figure.append(head, surface, foot);
            previews.append(figure);
            return { surface, view, image, name, meta, foot };
        }

        const original = plate('source', 'original');
        const result = plate('result', 'result');

        const dropzone = document.createElement('button');
        dropzone.type = 'button';
        dropzone.className = 'svg-magic-dropzone';
        const dropText = document.createElement('span');
        dropText.className = 'svg-magic-dropzone-text';
        dropText.textContent = t('drop');
        const dropHint = document.createElement('span');
        dropHint.className = 'svg-magic-dropzone-hint';
        dropHint.textContent = t('drop_hint');
        dropzone.append(art(false), dropText, dropHint);
        original.surface.append(dropzone);

        const placeholder = document.createElement('div');
        placeholder.className = 'svg-magic-placeholder';
        const placeholderText = document.createElement('span');
        placeholderText.textContent = t('empty_result');
        placeholder.append(art(true), placeholderText);

        const pipeline = document.createElement('div');
        pipeline.className = 'svg-magic-pipeline';
        pipeline.hidden = true;
        const stepList = document.createElement('ol');
        stepList.className = 'svg-magic-steps';
        const steps = phases.map(() => {
            const item = document.createElement('li');
            item.className = 'svg-magic-step';
            item.dataset.state = 'pending';
            const marker = document.createElement('span');
            marker.className = 'svg-magic-step-dot';
            item.append(marker);
            stepList.append(item);
            return item;
        });
        const stepLabel = document.createElement('p');
        stepLabel.className = 'svg-magic-step-label';
        stepLabel.setAttribute('role', 'status');
        const timer = document.createElement('span');
        timer.className = 'svg-magic-timer';
        pipeline.append(stepList, stepLabel, timer);

        const failure = document.createElement('div');
        failure.className = 'svg-magic-failure';
        failure.hidden = true;
        const failureText = document.createElement('p');
        failureText.className = 'svg-magic-failure-text';
        failureText.setAttribute('role', 'status');
        failure.append(icon('alert', 'svg-magic-icon'), failureText);
        result.surface.append(placeholder, pipeline, failure);

        const bridge = document.createElement('div');
        bridge.className = 'svg-magic-bridge';
        bridge.setAttribute('aria-hidden', 'true');
        bridge.append(icon('arrow'));
        const divider = document.createElement('div');
        divider.className = 'svg-magic-divider';
        divider.tabIndex = 0;
        divider.setAttribute('role', 'slider');
        divider.setAttribute('aria-label', t('compare_position'));
        divider.setAttribute('aria-orientation', 'horizontal');
        divider.setAttribute('aria-valuemin', '0');
        divider.setAttribute('aria-valuemax', '100');
        divider.setAttribute('aria-valuenow', '50');
        const knob = document.createElement('span');
        knob.className = 'svg-magic-divider-knob';
        knob.append(icon('compare'));
        divider.append(knob);
        previews.append(bridge, divider);
        root.append(previews);

        // Plate footers: the backdrop applies to both plates, the result tools only to the vector.
        const backdrop = document.createElement('div');
        backdrop.className = 'svg-magic-tools';
        backdrop.setAttribute('role', 'group');
        backdrop.setAttribute('aria-label', t('background'));
        const backdropLabel = document.createElement('span');
        backdropLabel.className = 'svg-magic-tools-label';
        backdropLabel.textContent = t('background');
        backdrop.append(backdropLabel);
        const swatches = backgrounds.map(mode => {
            const swatch = document.createElement('button');
            swatch.type = 'button';
            swatch.className = 'svg-magic-tool svg-magic-swatch';
            swatch.dataset.bg = mode;
            swatch.title = t('background_' + mode);
            swatch.setAttribute('aria-label', t('background_' + mode));
            swatch.append(document.createElement('i'));
            swatch.addEventListener('click', () => setBackground(mode));
            backdrop.append(swatch);
            return swatch;
        });
        original.foot.append(backdrop);

        const tools = document.createElement('div');
        tools.className = 'svg-magic-tools';
        tools.setAttribute('role', 'toolbar');
        tools.setAttribute('aria-label', t('tools'));
        const compareButton = document.createElement('button');
        compareButton.type = 'button';
        compareButton.className = 'svg-magic-tool svg-magic-toggle';
        compareButton.setAttribute('aria-pressed', 'false');
        const compareText = document.createElement('span');
        compareText.textContent = t('compare');
        compareButton.append(icon('compare'), compareText);
        compareButton.addEventListener('click', () => setCompare(!comparing));
        const zoomOut = iconButton('zoom_out', 'zoomOut', () => stepZoom(-1));
        const zoomFit = document.createElement('button');
        zoomFit.type = 'button';
        zoomFit.className = 'svg-magic-tool svg-magic-zoom-fit';
        zoomFit.title = t('zoom_fit');
        zoomFit.setAttribute('aria-label', t('zoom_fit'));
        zoomFit.addEventListener('click', () => setZoom(1));
        const zoomIn = iconButton('zoom_in', 'zoomIn', () => stepZoom(1));
        const copy = iconButton('copy', 'copy', copySVG);
        tools.append(compareButton, separator(), zoomOut, zoomFit, zoomIn, separator(), copy);
        result.foot.append(tools);

        // Action bar: input on the left, the conversion in the middle, the export on the right.
        const toolbar = document.createElement('footer');
        toolbar.className = 'svg-magic-toolbar';
        const sourceGroup = group('source');
        const mainGroup = group('main');
        const resultGroup = group('result');
        toolbar.append(sourceGroup, mainGroup, resultGroup);
        const open = button(sourceGroup, 'open', 'open', () => local.click());
        open.title = 'Ctrl+O';
        const workspace = button(sourceGroup, 'workspace', 'workspace', chooseWorkspace);
        const convert = button(mainGroup, 'convert', 'convert', generate);
        convert.classList.add('svg-magic-primary');
        convert.title = 'Ctrl+Enter';
        const cancel = button(mainGroup, 'cancel', 'cancel', () => active?.abort());
        cancel.classList.add('svg-magic-cancel');
        cancel.title = 'Esc';
        cancel.hidden = true;
        const save = button(resultGroup, 'save', 'save', saveWorkspace);
        save.title = 'Ctrl+S';
        const download = button(resultGroup, 'download', 'download', () => {
            if (!svg || !svgURL || active) return;
            const link = document.createElement('a');
            link.href = svgURL;
            link.download = filename();
            link.click();
        }, true);
        download.title = t('download');
        root.append(toolbar);

        const veil = document.createElement('div');
        veil.className = 'svg-magic-dropveil';
        veil.setAttribute('aria-hidden', 'true');
        const veilText = document.createElement('span');
        veilText.textContent = t('drop');
        veil.append(icon('open'), veilText);
        root.append(veil);

        const local = document.createElement('input');
        local.type = 'file';
        local.accept = 'image/png,image/jpeg,.png,.jpg,.jpeg';
        local.hidden = true;
        local.dataset.vdPicker = 'svg-magic'; local.dataset.vdPickerPath = 'Pictures';
        root.append(local);

        function stateLabel(code) {
            const key = 'state.' + (code || 'runtime_failed');
            const label = t(key);
            return label === 'svg_magic.' + key ? context.t('svg_magic.state.runtime_failed') : label;
        }

        function feedback(code) {
            status.textContent = stateLabel(code);
            diagnostics.hidden = true;
            progress.hidden = true;
            root.dataset.state = successStates.has(code) ? 'ready' : busyStates.has(code) ? 'busy' : code === 'cancelled' ? 'idle' : 'error';
        }

        function showStatus(view) {
            if (status.textContent !== view.title) status.textContent = view.title;
            diagnostics.textContent = [view.detail, view.error, view.progress?.label, view.retry, view.gpu].filter(Boolean).join(' · ');
            diagnostics.hidden = !diagnostics.textContent;
            const total = Number(view.progress?.total) || 0;
            progress.hidden = total < 1;
            if (total > 0) progressBar.style.width = Math.min(100, 100 * (Number(view.progress.received) || 0) / total).toFixed(1) + '%';
        }

        function runtimeKind() {
            if (!runtime) return 'error';
            if (!runtime.enabled || !runtime.desktop_enabled || runtime.readonly) return 'off';
            if (window.AuraSVGMagicStatus.canConvert(runtime)) return 'ready';
            return setupStates.has(runtime.state) ? 'busy' : 'error';
        }

        function showRuntime() {
            if (!runtime) return;
            showStatus(window.AuraSVGMagicStatus.describe(runtime, context.t));
            root.dataset.state = runtimeKind();
        }

        function controls() {
            const readonly = runtime ? runtime.readonly : context.readonly;
            const busy = !!active;
            open.disabled = busy;
            workspace.disabled = busy;
            convert.disabled = busy || !source || !window.AuraSVGMagicStatus.canConvert(runtime);
            convert.classList.toggle('is-busy', busy);
            cancel.hidden = !busy;
            save.disabled = !svg || readonly || busy || saving;
            download.disabled = !svg || busy;
            config.hidden = runtime?.enabled && runtime?.desktop_enabled &&
                (runtime.state !== 'setup_failed' || window.AuraSVGMagicStatus.canConvert(runtime));
            refresh.hidden = busy;
            compareButton.disabled = !svg || busy;
            copy.disabled = !svg || busy;
            zoomOut.disabled = !svg || busy || zoom <= zoomLevels[0];
            zoomIn.disabled = !svg || busy || zoom >= zoomLevels[zoomLevels.length - 1];
            zoomFit.disabled = !svg || busy || zoom === 1;
        }

        function setBackground(mode) {
            root.dataset.bg = mode;
            for (const swatch of swatches) swatch.setAttribute('aria-pressed', String(swatch.dataset.bg === mode));
        }

        function setZoom(level) {
            zoom = level;
            root.style.setProperty('--svgm-zoom', String(level));
            zoomFit.textContent = percent.format(level);
            for (const view of [original.view, result.view]) {
                view.scrollLeft = (view.scrollWidth - view.clientWidth) / 2;
                view.scrollTop = (view.scrollHeight - view.clientHeight) / 2;
                noteScroll(view);
            }
            controls();
        }

        function stepZoom(direction) {
            const index = Math.min(zoomLevels.length - 1, Math.max(0, zoomLevels.indexOf(zoom) + direction));
            setZoom(zoomLevels[index]);
        }

        // The handle may reach into the window padding, but never past it: no scrollbar when it is dragged to an edge.
        function splitLimits() {
            const width = previews.clientWidth;
            if (width < 1) return [0, 100];
            const slack = Math.max(0, divider.offsetWidth / 2 - (root.clientWidth - width) / 2);
            const guard = Math.min(50, Math.ceil(10000 * slack / width) / 100);
            return [guard, 100 - guard];
        }

        function setSplit(value) {
            const [min, max] = splitLimits();
            split = Math.min(max, Math.max(min, value));
            previews.style.setProperty('--svgm-split', split.toFixed(2) + '%');
            divider.setAttribute('aria-valuemin', String(Math.round(min)));
            divider.setAttribute('aria-valuemax', String(Math.round(max)));
            divider.setAttribute('aria-valuenow', String(Math.round(split)));
        }

        function setCompare(on) {
            comparing = !!on && !!svg;
            root.dataset.compare = comparing ? 'on' : 'off';
            compareButton.setAttribute('aria-pressed', String(comparing));
            if (comparing) setSplit(split);
        }

        // Scroll events arrive a frame late, so a view only shares what changed since it last spoke.
        function noteScroll(view) {
            sharedScroll.set(view, { left: view.scrollLeft, top: view.scrollTop });
        }

        function syncScroll(from, to) {
            const noted = sharedScroll.get(from);
            if (noted && noted.left === from.scrollLeft && noted.top === from.scrollTop) return;
            noteScroll(from);
            if (to.scrollLeft !== from.scrollLeft) to.scrollLeft = from.scrollLeft;
            if (to.scrollTop !== from.scrollTop) to.scrollTop = from.scrollTop;
            noteScroll(to);
        }

        function setStep(state) {
            const waiting = state === 'freeing_vram' || state === 'waiting_for_vram';
            const index = phases.indexOf(waiting ? 'preparing' : state);
            if (index < 0) return;
            steps.forEach((item, position) => {
                item.dataset.state = position < index ? 'done' : position === index ? 'active' : 'pending';
            });
            stepLabel.textContent = stateLabel(state);
            const title = pipeline.hidden ? stepLabel.textContent :
                waiting ? context.t('svg_magic.setup.phase.gpu') : stateLabel('generating');
            if (status.textContent !== title) status.textContent = title;
        }

        function showPlate(view) {
            placeholder.hidden = view !== 'empty';
            pipeline.hidden = view !== 'working';
            failure.hidden = view !== 'failed';
            result.view.hidden = view !== 'result';
            result.image.hidden = view !== 'result';
        }

        // The result plate narrates the conversion; the status capsule keeps the runtime state.
        function showFailure(code) {
            failure.dataset.tone = code === 'cancelled' ? 'muted' : 'error';
            showPlate('failed');
            failureText.textContent = stateLabel(code);
        }

        function beginWork() {
            root.dataset.work = 'on';
            showRuntime();
            root.dataset.state = 'busy';
            startedAt = Date.now();
            pipeline.append(timer);
            timer.textContent = '00:00';
            showPlate('working');
            setStep('preparing');
            clearInterval(tickTimer);
            tickTimer = setInterval(() => {
                const seconds = Math.floor((Date.now() - startedAt) / 1000);
                timer.textContent = String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
            }, 1000);
        }

        function endWork() {
            delete root.dataset.work;
            clearInterval(tickTimer);
            tickTimer = null;
        }

        function setResultLabel(label) {
            result.name.textContent = label;
            result.image.alt = label;
            result.surface.dataset.label = label;
        }

        function resetResult() {
            if (svgURL) URL.revokeObjectURL(svgURL);
            svgURL = '';
            svg = '';
            setResultLabel(t('result'));
            result.image.removeAttribute('src');
            result.meta.textContent = '';
            showPlate('empty');
            setCompare(false);
            setZoom(1);
        }

        function showDrawing(value, final) {
            const previous = svgURL;
            const blob = new Blob([value], { type: 'image/svg+xml' });
            svgURL = URL.createObjectURL(blob);
            result.image.src = svgURL;
            if (previous) URL.revokeObjectURL(previous);
            if (!final && previous) return;

            setResultLabel(final ? t('result') : t('preview'));
            if (final) {
                result.meta.textContent = [filename(), fmtBytes(blob.size)].filter(Boolean).join(' · ');
            } else {
                result.meta.replaceChildren(timer);
                status.textContent = stepLabel.textContent;
            }
            showPlate('result');
        }

        function setSource(file, path = '') {
            if (active || signal.aborted) return;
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
            original.view.hidden = false;
            dropzone.hidden = true;
            original.meta.textContent = [name, file ? fmtBytes(file.size) : ''].filter(Boolean).join(' · ');
            source = { file, path, type, name };
            resetResult();
            showRuntime();
            controls();
        }

        async function chooseWorkspace() {
            if (choosing) return;
            choosing = true;
            try {
                const picked = await context.openFileDialog({
                    title: t('workspace'), signal,
                    filters: [{ label: 'PNG / JPEG', extensions: ['png', 'jpg', 'jpeg'] }]
                });
                if (picked?.path) setSource(null, picked.path);
            } catch (_) {
                if (!signal.aborted) feedback('invalid_image');
            } finally { choosing = false; }
        }

        async function refreshStatus(updateText = true) {
            clearTimeout(pollTimer);
            const request = ++statusRequest;
            try {
                const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(6000)]);
                const response = await context.api(base + 'status', { signal: requestSignal });
                if (signal.aborted || request !== statusRequest) return;
                if (typeof response?.enabled !== 'boolean') throw new Error('Invalid SVG status response');
                runtime = response;
                if (updateText && !active && !svgURL) showRuntime();
                if (runtime.enabled && runtime.desktop_enabled && !runtime.readonly && runtime.state !== 'ready') {
                    pollTimer = setTimeout(refreshStatus, 1500);
                }
            } catch (error) {
                if (!signal.aborted && request === statusRequest) {
                    runtime = null;
                    if (updateText && !active && !svgURL) {
                        showStatus({ title: window.AuraSVGMagicStatus.requestError(context.t, error.status, error.body?.error) });
                        root.dataset.state = 'error';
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
            beginWork();
            controls();
            const { file, path, type } = source;
            let completion = '';
            try {
                const response = await fetch(base + 'convert', {
                    method: 'POST', credentials: 'same-origin', signal: job.signal,
                    headers: { 'Content-Type': file ? type : 'application/json' },
                    body: file || JSON.stringify({ path })
                });
                const current = () => !signal.aborted && !job.signal.aborted && active === job;
                const value = await consumeResult(response, state => {
                    if (current()) setStep(state);
                }, draft => {
                    if (current()) showDrawing(draft, false);
                });
                if (!current()) {
                    completion = 'cancelled';
                    return;
                }
                showDrawing(value, true);
                svg = value;
                completion = 'complete';
            } catch (error) {
                completion = job.signal.aborted ? 'cancelled' : error.message;
            } finally {
                endWork();
                if (active === job) active = null;
                if (!signal.aborted) {
                    if (completion === 'cancelled') resetResult();
                    const memoryBlocked = completion === 'vram_busy' || completion === 'vram_low';
                    if (memoryBlocked) runtime = null;
                    if (svgURL) {
                        // Keep the last safe preview visible on an output limit or a failed final validation.
                        feedback(completion);
                    } else {
                        showFailure(completion);
                        if (!memoryBlocked) showRuntime();
                    }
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
                    filters: [{ label: 'SVG', extensions: ['svg'] }], signal
                });
                if (saved?.path) feedback('saved');
            } catch (_) {
                if (!signal.aborted) feedback('save_failed');
            } finally {
                saving = false;
                controls();
            }
        }

        function legacyCopy(text) {
            const focused = document.activeElement;
            const area = document.createElement('textarea');
            area.value = text;
            area.setAttribute('readonly', '');
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.append(area);
            area.select();
            let copied = false;
            try { copied = document.execCommand('copy'); } catch (_) { copied = false; }
            area.remove();
            if (focused && focused !== document.body && typeof focused.focus === 'function') focused.focus({ preventScroll: true });
            return copied;
        }

        async function copySVG() {
            if (!svg || copy.disabled) return;
            let copied = false;
            try {
                if (navigator.clipboard?.writeText) {
                    await navigator.clipboard.writeText(svg);
                    copied = true;
                }
            } catch (_) { copied = false; }
            if (!copied) copied = legacyCopy(svg);
            if (!signal.aborted) feedback(copied ? 'copied' : 'copy_failed');
        }

        const hasFiles = event => Array.from(event.dataTransfer?.types || []).includes('Files');

        listen(original.image, 'load', () => {
            const { naturalWidth: width, naturalHeight: height } = original.image;
            if (!source || !width || !height) return;
            original.meta.textContent = [source.name, width + ' × ' + height, source.file ? fmtBytes(source.file.size) : ''].filter(Boolean).join(' · ');
        });
        listen(local, 'change', () => {
            if (local.files.length === 1) setSource(local.files[0]);
            local.value = '';
        });
        listen(dropzone, 'click', () => {
            if (!open.disabled) local.click();
        });
        listen(root, 'dragenter', event => {
            if (!hasFiles(event)) return;
            event.preventDefault();
            dragDepth++;
            root.dataset.dragging = 'true';
        });
        listen(root, 'dragover', event => {
            if (!hasFiles(event)) return;
            event.preventDefault();
            if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
        });
        listen(root, 'dragleave', event => {
            if (!dragDepth) return;
            dragDepth = event.relatedTarget && root.contains(event.relatedTarget) ? dragDepth - 1 : 0;
            if (dragDepth < 1) delete root.dataset.dragging;
        });
        listen(root, 'drop', event => {
            event.preventDefault();
            dragDepth = 0;
            delete root.dataset.dragging;
            const files = event.dataTransfer?.files;
            if (!files?.length) return;
            if (files.length === 1) setSource(files[0]);
            else feedback('invalid_image');
        });
        listen(root, 'pointerdown', event => {
            if (!event.target.closest('button, a, input, [tabindex]')) root.focus({ preventScroll: true });
        });
        listen(root, 'keydown', event => {
            if (event.defaultPrevented || event.altKey) return;
            const key = event.key.toLowerCase();
            if (key === 'escape') {
                if (active) {
                    event.preventDefault();
                    active.abort();
                }
                return;
            }
            if (!(event.ctrlKey || event.metaKey) || event.shiftKey) return;
            if (key === 'enter') {
                event.preventDefault();
                generate();
            } else if (key === 's') {
                event.preventDefault();
                saveWorkspace();
            } else if (key === 'o') {
                event.preventDefault();
                if (!open.disabled) local.click();
            }
        });
        listen(divider, 'pointerdown', event => {
            if (event.button !== 0) return;
            divider.setPointerCapture(event.pointerId);
            splitFromPointer(event);
        });
        listen(divider, 'pointermove', event => {
            if (divider.hasPointerCapture(event.pointerId)) splitFromPointer(event);
        });
        listen(divider, 'keydown', event => {
            const step = event.shiftKey ? 10 : 2;
            const moves = { ArrowLeft: split - step, ArrowRight: split + step, Home: 0, End: 100 };
            if (!(event.key in moves)) return;
            event.preventDefault();
            setSplit(moves[event.key]);
        });
        listen(original.view, 'scroll', () => syncScroll(original.view, result.view), { passive: true });
        listen(result.view, 'scroll', () => syncScroll(result.view, original.view), { passive: true });
        listen(window, 'aurago:desktop-policy', () => refreshStatus());

        function splitFromPointer(event) {
            const rect = previews.getBoundingClientRect();
            if (rect.width > 0) setSplit(100 * (event.clientX - rect.left) / rect.width);
        }

        windows.set(id, {
            dispose() {
                life.abort();
                active?.abort();
                clearTimeout(pollTimer);
                endWork();
                if (sourceURL) URL.revokeObjectURL(sourceURL);
                resetResult();
            }
        });
        if (context.path) setSource(null, context.path);
        setBackground('checker');
        setZoom(1);
        feedback('checking');
        controls();
        refreshStatus();
    }

    window.SVGMagicApp = { render, dispose };
})();

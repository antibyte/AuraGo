(function () {
    'use strict';
    // The frame of Synth Studio: console, rail slot, work area, status line, popover menus, finish, app size,
    // MIDI panel and guided tour. synth-studio.js keeps the song logic and fills the values by their data hooks.
    const BAR = 1920;
    const FINISHES = ['graphite', 'walnut', 'silver'], FINISH_KEY = 'aurago:synth-studio:finish';
    // App width -> data-size. The first entry whose minimum is reached wins.
    const SIZES = [['wide', 1100], ['mid', 760], ['narrow', 520], ['phone', 0]];
    // App width -> data-console: one row with everything, one row without the extras, or two rows.
    const CONSOLES = [['full', 1396], ['compact', 1240], ['rows', 0]];
    const ROOTS = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
    const SCALES = ['major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'harmonic_minor', 'pentatonic_minor', 'hirajoshi'];
    const TOUR_STEPS = [{ panel: 'notes', key: 'tour_arrange' }, { panel: 'sound', key: 'tour_sound' }, { panel: 'performance', key: 'tour_performance' }, { key: 'tour_record' }, { key: 'tour_export' }];
    const TEXT_INPUT = 'input:not([type=range]):not([type=checkbox]):not([type=radio]),textarea,select';
    const roots = new Set();

    function savedFinish() {
        try { const value = localStorage.getItem(FINISH_KEY); if (FINISHES.includes(value)) return value; } catch (_) { /* private mode */ }
        return FINISHES[0];
    }
    function sizeFor(width) { return SIZES.find(([, min]) => width >= min)[0]; }
    function consoleFor(width) { return CONSOLES.find(([, min]) => width >= min)[0]; }

    function markFinish(root, value) {
        root.dataset.finish = value;
        root.querySelectorAll('[data-finish-choice]').forEach(item => item.setAttribute('aria-checked', String(item.dataset.finishChoice === value)));
    }
    // Sets the finish of every open instance and remembers it.
    function setFinish(value) {
        const finish = FINISHES.includes(value) ? value : FINISHES[0];
        try { localStorage.setItem(FINISH_KEY, finish); } catch (_) { /* private mode */ }
        for (const root of roots) {
            markFinish(root, finish);
            window.SynthStudioControls?.finish?.(root);
            root.dispatchEvent(new CustomEvent('ss-finish-change', { detail: { finish } }));
        }
    }

    // Popover behaviour for a button and its panel (a child of .ss-app): open, close, outside click, Escape,
    // focus return and, for menus, arrow keys. kind 'dialog' leaves the arrow keys to the fields inside.
    function menu(button, panel, { signal, kind = 'menu', onOpen, onClose } = {}) {
        panel.hidden = true;
        button.setAttribute('aria-haspopup', kind);
        button.setAttribute('aria-expanded', 'false');
        const items = () => [...panel.querySelectorAll(kind === 'menu' ? 'a[href],button' : 'select,input,button')].filter(el => !el.disabled && el.getClientRects().length);
        const isOpen = () => !panel.hidden;
        function place() {
            const app = panel.closest('.ss-app'), box = app.getBoundingClientRect(), from = button.getBoundingClientRect();
            panel.style.maxHeight = '';
            const below = Math.round(from.bottom - box.top + 6), room = Math.round(box.height - below - 8), above = Math.round(from.top - box.top - 14);
            // Without room below the button the panel stands on top of it.
            const up = panel.offsetHeight > room && above > room, top = up ? Math.max(8, Math.round(from.top - box.top - 6 - panel.offsetHeight)) : below;
            panel.style.top = top + 'px';
            panel.style.left = Math.round(Math.max(8, Math.min(from.left - box.left, box.width - panel.offsetWidth - 8))) + 'px';
            panel.style.maxHeight = Math.max(120, up ? above : room) + 'px';
        }
        function open(edge = 'first') {
            onOpen?.();
            panel.hidden = false;
            button.setAttribute('aria-expanded', 'true');
            place();
            const list = items();
            (edge === 'last' ? list[list.length - 1] : list[0])?.focus({ preventScroll: true });
        }
        function close(focus) {
            if (panel.hidden) return;
            panel.hidden = true;
            button.setAttribute('aria-expanded', 'false');
            if (focus && button.isConnected) button.focus({ preventScroll: true });
            onClose?.();
        }
        button.addEventListener('click', () => { if (isOpen()) close(true); else open(); }, { signal });
        button.addEventListener('keydown', e => {
            if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
            e.preventDefault(); e.stopPropagation();
            open(e.key === 'ArrowUp' ? 'last' : 'first');
        }, { signal });
        panel.addEventListener('keydown', e => {
            if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(true); return; }
            if (e.key === 'Tab' && kind === 'menu') { close(true); return; }
            // Space and Enter press the focused item; they must not reach the transport shortcuts of the app.
            if (e.key === ' ' || e.key === 'Enter') { e.stopPropagation(); return; }
            if (kind !== 'menu' || !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
            e.preventDefault(); e.stopPropagation();
            const list = items(), at = list.indexOf(document.activeElement);
            const next = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (at + (e.key === 'ArrowDown' ? 1 : list.length - 1)) % list.length;
            list[next]?.focus({ preventScroll: true });
        }, { signal });
        // Plain menu items close the menu; choices (radio, checkbox) stay so that they can be compared.
        panel.addEventListener('click', e => {
            const item = e.target.closest('button');
            if (kind === 'menu' && item && !['menuitemradio', 'menuitemcheckbox'].includes(item.getAttribute('role'))) close(true);
        }, { signal });
        document.addEventListener('pointerdown', e => { if (isOpen() && !panel.contains(e.target) && !button.contains(e.target)) close(false); }, { capture: true, signal });
        // An open panel follows its button when the window is resized.
        if (typeof ResizeObserver === 'function') {
            const observer = new ResizeObserver(() => { if (isOpen()) place(); });
            observer.observe(panel.closest('.ss-app'));
            signal?.addEventListener('abort', () => observer.disconnect(), { once: true });
        }
        return { open, close, isOpen, place };
    }
    // A menu that exists only while it is open; pick(item) gets the chosen entry. One at a time.
    let shown = null;
    function popup(button, content, { label, className = '', signal, pick }) {
        // The press that closes a menu also reaches the handler that opens it.
        if (shown?.button === button) return;
        shown?.drop();
        const life = new AbortController(), panel = document.createElement('div');
        const entry = {
            button,
            drop() {
                if (life.signal.aborted) return;
                life.abort();
                panel.remove();
                button.removeAttribute('aria-expanded');
                if (shown === entry) shown = null;
            }
        };
        panel.className = ('ss-menu ss-popup ' + className).trim();
        panel.setAttribute('role', 'menu');
        panel.setAttribute('aria-label', label);
        panel.innerHTML = content;
        button.closest('.ss-app').append(panel);
        const handle = menu(button, panel, { signal: life.signal, onClose: () => setTimeout(entry.drop) });
        panel.addEventListener('click', e => { const item = e.target.closest('[role=menuitem]'); if (item) pick(item); }, { signal: life.signal });
        signal?.addEventListener('abort', entry.drop, { once: true, signal: life.signal });
        shown = entry;
        handle.open();
    }

    // ------------------------------------------------------------------ markup
    function markup({ tr, esc, icon }) {
        const label = key => ' title="' + esc(tr(key)) + '" aria-label="' + esc(tr(key)) + '"';
        const key = (action, text, symbol, extra = '', classes = 'ss-key is-icon') => '<button type="button" class="' + classes + '" data-action="' + action + '"' + label(text) + extra + '>' + symbol + '</button>';
        const item = (action, symbol, text, note = '') => '<button type="button" role="menuitem" data-action="' + action + '">' + icon(symbol, 16) + '<span>' + esc(tr(text)) + '</span>' + (note ? '<kbd>' + (window.SynthStudioCurves?.keys?.(note) ?? note) + '</kbd>' : '') + '</button>';
        const cell = (name, caption, body) => '<div class="ss-lcd-cell ss-lcd-' + name + '"><span class="ss-lcd-cap">' + esc(tr(caption)) + '</span>' + body + '</div>';
        const number = (hook, text, min, max, value) => '<input ' + hook + ' type="number" inputmode="numeric" enterkeyhint="done" min="' + min + '"' + (max ? ' max="' + max + '"' : '') + ' value="' + value + '"' + label(text) + '>';
        const toggle = (hook, text, symbol) => '<label class="ss-lcd-toggle" title="' + esc(tr(text)) + '"><input ' + hook + ' type="checkbox" aria-label="' + esc(tr(text)) + '">' + icon(symbol, 16) + '</label>';
        const screw = side => '<i class="ss-screw is-' + side + '" aria-hidden="true"></i>';

        const consoleBar = '<header class="ss-header">' + screw('left') +
            '<div class="ss-con-left">' +
            '<div class="ss-brand"><span class="ss-brand-mark ss-glass" aria-hidden="true">' + icon('logo', 22) + '</span>' +
            '<div class="ss-brand-meta"><button type="button" class="ss-project-name" data-action="rename" data-project-name data-truncate></button>' +
            '<button type="button" class="ss-project-button" data-menu="project"' + label('project_menu') + '><span>' + esc(tr('project_menu')) + '</span>' + icon('chevron-down', 12) + '</button></div></div>' +
            '<div class="ss-con-group">' +
            key('save', 'save', icon('save') + '<i class="ss-led ss-save-led" data-dirty-dot aria-hidden="true"></i>') +
            key('undo', 'undo', icon('undo')) + key('redo', 'redo', icon('redo')) +
            '</div></div>' +
            '<div class="ss-transport">' +
            '<div class="ss-transport-buttons">' +
            key('play', 'play', icon('play'), '', 'ss-key is-primary ss-play') + key('pause', 'pause', icon('pause'), '', 'ss-key') +
            key('stop', 'stop', icon('stop'), '', 'ss-key') + key('record', 'record', icon('record'), ' aria-pressed="false"', 'ss-key is-danger ss-record') +
            '</div>' +
            '<div class="ss-display ss-glass">' +
            cell('position', 'lcd_position', '<output class="ss-position" data-position>001<small>.</small>1<small>.</small>1</output>') +
            cell('tempo', 'tempo', number('data-tempo', 'tempo', 40, 240, 120)) +
            cell('signature', 'lcd_signature', '<span class="ss-time-signature">4/4</span>') +
            cell('key', 'key', '<button type="button" class="ss-key-value" data-lcd="key" data-truncate></button>') +
            cell('loop', 'loop', '<span class="ss-loop-range">' + number('data-loop-start', 'loop_start', 1, 0, 1) + '<i aria-hidden="true">–</i>' + number('data-loop-end', 'loop_end', 2, 0, 5) + '</span>') +
            '<div class="ss-lcd-cell ss-lcd-toggles">' + toggle('data-loop', 'loop', 'loop') + toggle('data-metronome', 'metronome', 'metronome') + '</div>' +
            '<div class="ss-lcd-scope"><canvas class="ss-analyser" data-analyser role="button" tabindex="0"></canvas></div>' +
            '</div></div>' +
            '<div class="ss-con-right">' +
            '<div class="ss-con-meter">' +
            '<button type="button" class="ss-meter-box ss-glass" data-action="master" aria-expanded="false" aria-controls="ss-master-panel"' + label('fx_master') + '>' +
            '<span class="ss-meter" data-dir="h" data-channel="left"></span><span class="ss-meter" data-dir="h" data-channel="right"></span></button>' +
            '<div class="ss-cliplamp" data-transport-meters></div></div>' +
            '<label class="ss-con-master"><input type="range" data-console-master="volume" data-ss-kind="knob" data-ss-size="m" min="0" max="1.5" step="0.01" value="1"' + label('master_level') + '><output></output></label>' +
            key('library', 'library', icon('library'), ' aria-expanded="false"') +
            key('midi', 'midi_title', icon('midi') + '<i class="ss-led ss-midi-led" data-midi-led aria-hidden="true"></i>', ' aria-expanded="false" aria-controls="ss-midi-panel"', 'ss-key is-icon ss-midi-toggle') +
            '</div>' + screw('right') +
            '</header>';

        const projectMenu = '<div class="ss-menu ss-project-menu" data-menu-panel="project" role="menu" aria-label="' + esc(tr('project_menu')) + '">' +
            item('new', 'new', 'new') + item('open', 'open', 'open') + item('saveAs', 'saveas', 'save_as', 'Ctrl+Shift+S') + item('importMidi', 'import', 'import_midi') +
            '<hr><div class="ss-menu-title" aria-hidden="true">' + esc(tr('export')) + '</div>' +
            '<div role="group" data-export aria-label="' + esc(tr('export')) + '">' +
            [['wav', 'audio', 'WAV'], ['midi', 'midi', 'MIDI'], ['stems', 'mixer', tr('stems')]].map(([value, symbol, text]) => '<button type="button" role="menuitem" value="' + value + '">' + icon(symbol, 16) + '<span>' + esc(text) + '</span></button>').join('') +
            '</div><div class="ss-file-actions" role="none"></div>' +
            '<hr><div class="ss-menu-title" aria-hidden="true">' + esc(tr('demos')) + '</div>' +
            '<div role="group" data-demos aria-label="' + esc(tr('demos')) + '">' +
            item('demo', 'demo', 'demo_neon_sketch') +
            '<button type="button" role="menuitem" data-demo="velvet-horizon">' + icon('demo', 16) + '<span>' + esc(tr('demo_velvet_horizon')) + '</span></button>' +
            '<button type="button" role="menuitem" data-demo="solar-pulse">' + icon('demo', 16) + '<span>' + esc(tr('demo_solar_pulse')) + '</span></button>' +
            '</div>' +
            '<hr><div class="ss-menu-title" aria-hidden="true">' + esc(tr('finish')) + '</div>' +
            '<div role="group" aria-label="' + esc(tr('finish')) + '">' +
            FINISHES.map(value => '<button type="button" role="menuitemradio" data-finish-choice="' + value + '" aria-checked="false"><i class="ss-finish-chip" data-chip="' + value + '" aria-hidden="true"></i><span>' + esc(tr('finish_' + value)) + '</span></button>').join('') +
            '</div><hr>' + item('tour', 'tour', 'tour') +
            '</div>';

        const keyMenu = '<div class="ss-menu ss-harmony-menu" data-menu-panel="key" role="dialog" aria-label="' + esc(tr('key')) + '">' +
            '<label><span>' + esc(tr('key')) + '</span><select class="ss-field" data-harmony="root">' + ROOTS.map((name, i) => '<option value="' + i + '">' + name + '</option>').join('') + '</select></label>' +
            '<label><span>' + esc(tr('scale')) + '</span><select class="ss-field" data-harmony="scale">' + SCALES.map(name => '<option value="' + name + '">' + esc(tr(name)) + '</option>').join('') + '</select></label>' +
            '<label class="ss-harmony-snap"><input type="checkbox" data-harmony="snap"><span>' + esc(tr('scale_snap')) + '</span></label>' +
            '</div>';

        const midiPanel = '<section class="ss-midi-panel ss-plate" id="ss-midi-panel" data-midi-panel hidden aria-label="' + esc(tr('midi_title')) + '">' +
            '<header class="ss-drawer-head"><h3>' + esc(tr('midi_title')) + '</h3><button type="button" class="ss-key is-icon is-small" data-action="midi"' + label('close_editor') + '>' + icon('close', 14) + '</button></header>' +
            '<div class="ss-midi-body">' +
            '<button type="button" class="ss-key" data-action="connect">' + icon('midi', 16) + '<span>' + esc(tr('midi_connect')) + '</span></button>' +
            '<p class="ss-midi-state"><i class="ss-led" aria-hidden="true"></i><span data-midi-state role="status">' + esc(tr('disconnected')) + '</span></p>' +
            '<select class="ss-field" data-midi-input aria-label="' + esc(tr('midi_device')) + '"><option value="">' + esc(tr('midi_device')) + '</option></select>' +
            '<label class="ss-midi-row"><span>' + esc(tr('count_in')) + '</span><input data-count-in type="checkbox" checked></label>' +
            '<label class="ss-midi-row"><span>' + esc(tr('quantize')) + '</span><input data-record-quantize type="checkbox" checked></label>' +
            '<label class="ss-midi-row"><span>' + esc(tr('latency')) + '</span><span class="ss-field ss-midi-latency"><input data-latency type="number" inputmode="numeric" enterkeyhint="done" min="-200" max="200" step="1" value="0"><span aria-hidden="true">ms</span></span></label>' +
            '<button type="button" class="ss-key" data-action="importMidi">' + icon('import', 16) + '<span>' + esc(tr('import_midi')) + '</span></button>' +
            '</div></section>';

        const status = '<footer class="ss-footer">' +
            '<span class="ss-status-state"><i class="ss-status-dot" aria-hidden="true"></i><span data-save-state role="status" data-truncate></span></span>' +
            '<div class="ss-active-track" data-active-track>' +
            '<span class="ss-track-dot" data-global-track-dot aria-hidden="true"></span>' +
            '<select class="ss-field" data-global-track data-truncate' + label('active_track') + '></select>' +
            '<button type="button" class="ss-key is-mini is-icon" data-global-mute data-tone="amber"' + label('mute') + ' aria-pressed="false">M</button>' +
            '<button type="button" class="ss-key is-mini is-icon" data-global-solo' + label('solo') + ' aria-pressed="false">S</button>' +
            '</div>' +
            '<span class="ss-footer-hint" data-footer-hint></span><span class="ss-footer-count" data-footer-count></span></footer>';

        return '<div class="ss-app" tabindex="0" data-finish="' + savedFinish() + '">' + consoleBar +
            '<div class="ss-body"><aside class="ss-rail" data-modes-slot></aside>' +
            '<div class="ss-work" data-stage-area>' +
            '<div class="ss-workspace"><main class="ss-main"><div class="ss-editor-host" data-editor-host></div></main>' +
            '<section class="ss-master-panel ss-plate" id="ss-master-panel" data-master-panel hidden aria-label="' + esc(tr('fx_master')) + '"></section></div>' +
            '</div></div>' +
            '<aside class="ss-inspector" data-inspector></aside>' +
            '<aside class="ss-library ss-plate" data-library aria-label="' + esc(tr('library')) + '"></aside>' +
            midiPanel + status +
            '<div class="ss-notice" data-notice role="status" hidden></div>' +
            projectMenu + keyMenu +
            '<div class="ss-tour" data-tour hidden></div>' +
            '<input type="file" data-midi-file accept=".mid,.midi,audio/midi" hidden data-vd-picker="synth-studio" data-vd-picker-path="Music">' +
            '</div>';
    }

    // ------------------------------------------------------------------ behaviour
    function create(app) {
        const { root, find, tr, esc, signal } = app;
        const header = find('.ss-header');

        // Finish and size.
        roots.add(root);
        signal.addEventListener('abort', () => roots.delete(root), { once: true });
        markFinish(root, root.dataset.finish || savedFinish());
        // data-size follows the app width, data-console what is left inside the walnut cheeks.
        const mark = (name, value) => { if (root.dataset[name] !== value) root.dataset[name] = value; };
        const measure = (width, inner) => {
            if (width <= 0) return;
            mark('size', sizeFor(width));
            mark('console', consoleFor(inner));
        };
        root.dataset.size = 'wide';
        root.dataset.console = 'full';
        measure(root.offsetWidth, root.offsetWidth);
        if (typeof ResizeObserver === 'function') {
            const observer = new ResizeObserver(entries => { const box = entries[entries.length - 1]; measure(root.offsetWidth, box.contentRect.width); });
            observer.observe(root);
            signal.addEventListener('abort', () => observer.disconnect(), { once: true });
        }

        // Project menu and key popover.
        const projectMenu = menu(find('[data-menu=project]'), find('[data-menu-panel=project]'), { signal });
        const keyPanel = find('[data-menu-panel=key]'), keyButton = find('[data-lcd=key]');
        const harmonyField = name => keyPanel.querySelector('[data-harmony=' + name + ']');
        const keyMenu = menu(keyButton, keyPanel, { signal, kind: 'dialog' });
        find('[data-menu-panel=project]').addEventListener('click', e => {
            const choice = e.target.closest('[data-finish-choice]');
            if (choice) setFinish(choice.dataset.finishChoice);
        }, { signal });
        keyPanel.addEventListener('change', () => {
            app.mutate(p => { p.harmony = { root: Number(harmonyField('root').value), scale: harmonyField('scale').value, snap: harmonyField('snap').checked }; }, 'metadata');
        }, { signal });

        // Scope and stereo meter of the console.
        const canvas = find('[data-analyser]');
        const scope = window.SynthStudioTicker.scope(app, canvas);
        app.ticker.add(scope.draw, { root: canvas });
        app.ticker.add(window.SynthStudioTicker.meter(app, find('.ss-meter-box')), { root: find('.ss-meter-box') });
        canvas.addEventListener('click', () => scope.cycle(), { signal });
        canvas.addEventListener('keydown', e => {
            if (e.code !== 'Space' && e.key !== 'Enter') return;
            e.preventDefault(); e.stopPropagation(); scope.cycle();
        }, { signal });
        root.addEventListener('ss-finish-change', () => scope.repaint(), { signal });

        // Tempo and loop: drag a value up or down, one change (one undo step) on release.
        let scrubbing = null;
        header.addEventListener('pointerdown', e => {
            const input = e.target.closest('input[type=number]');
            if (!input || input.disabled || e.button !== 0 || e.pointerType === 'touch') return;
            scrubbing = { input, y: e.clientY, from: Number(input.value), moved: false, pointer: e.pointerId };
        }, { signal });
        header.addEventListener('pointermove', e => {
            if (!scrubbing || e.pointerId !== scrubbing.pointer) return;
            const travel = scrubbing.y - e.clientY, { input, from } = scrubbing;
            if (!scrubbing.moved && Math.abs(travel) < 4) return;
            if (!scrubbing.moved) { scrubbing.moved = true; input.setPointerCapture(e.pointerId); input.blur(); }
            const min = input.min === '' ? -Infinity : Number(input.min), max = input.max === '' ? Infinity : Number(input.max);
            input.value = Math.max(min, Math.min(max, from + Math.round(travel / (e.shiftKey ? 12 : 4))));
        }, { signal });
        const release = cancelled => {
            const drag = scrubbing; scrubbing = null;
            if (!drag?.moved) return;
            if (cancelled) drag.input.value = drag.from;
            else if (Number(drag.input.value) !== drag.from) drag.input.dispatchEvent(new Event('change', { bubbles: true }));
        };
        header.addEventListener('pointerup', () => release(false), { signal });
        header.addEventListener('pointercancel', () => release(true), { signal });

        // MIDI panel: a popover under its key.
        const midiPanel = find('[data-midi-panel]'), midiKey = header.querySelector('[data-action=midi]');
        const midiExpanded = () => midiKey.setAttribute('aria-expanded', String(!midiPanel.hidden));
        function toggleMidi(force) {
            const open = typeof force === 'boolean' ? force : midiPanel.hidden, focusInside = midiPanel.contains(document.activeElement);
            midiPanel.hidden = !open;
            midiExpanded();
            if (open) midiPanel.querySelector('[data-action=connect]').focus({ preventScroll: true });
            else if (focusInside) midiKey.focus({ preventScroll: true });
        }
        document.addEventListener('pointerdown', e => {
            if (!midiPanel.hidden && !midiPanel.contains(e.target) && !e.target.closest('[data-action=midi]')) toggleMidi(false);
        }, { signal });
        midiPanel.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); toggleMidi(false); } }, { signal });
        function renderMidi(inputs, state) {
            const select = find('[data-midi-input]'), value = select.value;
            select.innerHTML = '<option value="">' + esc(tr('midi_device')) + '</option>' + inputs.map(x => '<option value="' + esc(x.id) + '">' + esc(x.name) + '</option>').join('');
            if ([...select.options].some(o => o.value === value)) select.value = value;
            const status = ['connected', 'disconnected', 'unsupported', 'denied'].includes(state.status) ? state.status : 'disconnected';
            find('[data-midi-state]').textContent = tr(status);
            midiPanel.querySelector('.ss-midi-state .ss-led').classList.toggle('is-lit', status === 'connected');
        }

        // Guided tour.
        let tourIndex = -1, tourFrom = null;
        const overlay = find('[data-tour]');
        function renderTour() {
            if (tourIndex < 0) {
                const focusInside = overlay.contains(document.activeElement);
                overlay.hidden = true; overlay.innerHTML = '';
                if (focusInside) (tourFrom?.isConnected ? tourFrom : root).focus({ preventScroll: true });
                return;
            }
            const step = TOUR_STEPS[tourIndex];
            if (step.panel) app.panel(step.panel);
            overlay.hidden = false;
            const button = (action, text, symbol, disabled) => '<button type="button" class="ss-key is-icon" data-action="' + action + '" title="' + esc(tr(text)) + '" aria-label="' + esc(tr(text)) + '"' + (disabled ? ' disabled' : '') + '>' + app.icon(symbol) + '</button>';
            overlay.innerHTML = '<div class="ss-tour-card ss-plate" role="dialog" aria-label="' + esc(tr('tour')) + '"><span class="ss-tour-step ss-val">' + (tourIndex + 1) + ' / ' + TOUR_STEPS.length + '</span>' +
                '<p aria-live="polite">' + esc(tr(step.key)) + '</p><div class="ss-tour-actions">' +
                button('tourBack', 'tour_back', 'left', tourIndex === 0) + button('tourNext', 'tour_next', 'right', tourIndex === TOUR_STEPS.length - 1) +
                '<button type="button" class="ss-key" data-action="tourSkip">' + esc(tr(tourIndex === TOUR_STEPS.length - 1 ? 'tour_done' : 'tour_skip')) + '</button></div></div>';
        }
        function tour(move) {
            if (move === 'start') { tourFrom = document.activeElement; tourIndex = 0; }
            else if (move === 'skip') tourIndex = -1;
            else tourIndex = Math.max(0, Math.min(TOUR_STEPS.length - 1, tourIndex + (move === 'back' ? -1 : 1)));
            const direction = move === 'back' ? 'tourBack' : 'tourNext';
            renderTour();
            if (tourIndex < 0) return;
            const next = overlay.querySelector('[data-action=' + direction + ']:not(:disabled)') || overlay.querySelector('[data-action=tourSkip]');
            next.focus({ preventScroll: true });
        }
        overlay.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); tour('skip'); } }, { signal });

        // The hint of the status line: "Keys: effect · …" as keycaps. A part that does not fit wraps out of sight whole.
        let hintText = null;
        function hint(text) {
            if (text === hintText) return;
            hintText = text;
            // The status line lists keys only: a part without one is left out.
            find('[data-footer-hint]').innerHTML = String(text).split(' · ').map(part => {
                const found = /^([^:：]{1,24})[:：]\s*(.+)$/.exec(part);
                return found ? '<span><kbd>' + esc(found[1]) + '</kbd> ' + esc(found[2]) + '</span>' : '';
            }).join('');
        }

        // Console values that have no other owner.
        const master = find('[data-console-master]'), masterReadout = header.querySelector('.ss-con-master output');
        function showMaster(value) {
            const [text] = window.SynthStudioCurves.format('gain', value).split(/\s/);
            masterReadout.innerHTML = '<b>' + esc(text) + '</b><small>dB</small>';
        }
        function refresh() {
            const p = app.project(), blocked = app.blocked(), harmony = p.harmony || { root: 0, scale: 'major', snap: false };
            const name = ROOTS[harmony.root] || ROOTS[0];
            keyButton.textContent = name + ' ' + tr('scale_short_' + harmony.scale);
            keyButton.title = tr('key') + ': ' + name + ' ' + tr(harmony.scale);
            keyButton.setAttribute('aria-label', keyButton.title);
            keyButton.disabled = blocked;
            if (blocked) keyMenu.close(false);
            harmonyField('root').value = harmony.root;
            harmonyField('scale').value = harmony.scale;
            harmonyField('snap').checked = !!harmony.snap;
            const volume = p.master?.volume ?? app.model.MASTER_DEFAULTS?.volume ?? 1;
            if (master.value !== String(volume)) { master.value = volume; window.SynthStudioControls?.sync?.(header); }
            master.disabled = blocked;
            showMaster(volume);
        }

        // Shows the state of the song and of the app on console and status line.
        function status(state) {
            const p = app.project(), t = app.track(), blocked = app.blocked(), readonly = app.readonly();
            const all = selector => root.querySelectorAll(selector);
            const disable = (selector, off) => all(selector).forEach(el => el.disabled = off);
            const idle = state.ready && !state.busy && !state.loading;
            const name = find('[data-project-name]');
            name.textContent = name.title = p.name;
            name.disabled = blocked;
            const led = find('[data-dirty-dot]');
            led.classList.toggle('is-dirty', state.dirty);
            led.classList.toggle('is-saved', state.saved);
            const saveState = find('[data-save-state]');
            saveState.textContent = saveState.title = state.saveState;
            find('.ss-footer').dataset.state = state.failed ? 'error' : state.dirty ? 'dirty' : 'saved';
            const record = find('[data-action="record"]'), play = find('[data-action="play"]');
            record.classList.toggle('is-recording', state.recording);
            record.setAttribute('aria-pressed', String(state.recording));
            play.classList.toggle('is-active', state.playing);
            play.disabled = !idle;
            find('[data-tempo]').value = p.tempo;
            find('[data-loop]').checked = p.loop.enabled;
            find('[data-loop-start]').value = Math.floor(p.loop.start / BAR) + 1;
            find('[data-loop-end]').value = Math.floor(p.loop.end / BAR) + 1;
            for (const action of ['new', 'save', 'saveAs', 'demo', 'record', 'importMidi']) disable('[data-action="' + action + '"]', !idle || readonly);
            disable('[data-demo]', !idle || readonly);
            disable('[data-action="open"]', !idle);
            disable('[data-tempo],[data-loop],[data-loop-start],[data-loop-end]', blocked);
            find('[data-action="undo"]').disabled = blocked || !state.canUndo;
            find('[data-action="redo"]').disabled = blocked || !state.canRedo;
            disable('[data-export] button', state.exporting);
            disable('[data-insert],[data-apply-instrument]', blocked);
            activeTrack(p, t, blocked, idle);
            const count = app.presets;
            find('[data-footer-count]').textContent = (count.presets?.length || 0) + ' Synths · ' + (app.model.FX_TYPES?.length || 0) + ' FX · ' + (count.gm?.length || 0) + ' GM';
            refresh();
        }

        // The track switcher of the status line: the track the keys and the MIDI keyboard play.
        let trackOptions = '';
        function activeTrack(p, t, blocked, idle) {
            const box = find('[data-active-track]'), select = find('[data-global-track]');
            box.classList.toggle('is-empty', !p.tracks.length);
            if (p.tracks.length) {
                const options = p.tracks.map(item => '<option value="' + esc(item.id) + '"' + (item.id === t?.id ? ' selected' : '') + '>' + esc(item.name + ' · ' + app.instLabel(item)) + '</option>').join('');
                if (trackOptions !== options) { trackOptions = options; select.innerHTML = options; }
                if (t && select.value !== t.id) select.value = t.id;
                find('[data-global-track-dot]').style.setProperty('--ss-active-track-color', app.trackColor(p.tracks.findIndex(x => x.id === t?.id)));
                select.title = t ? t.name + ' · ' + app.instLabel(t) : tr('active_track');
            } else {
                trackOptions = '';
                select.innerHTML = '<option value="">' + esc(tr('tracks')) + ' (0)</option>';
            }
            select.disabled = !idle || !p.tracks.length;
            for (const [selector, key] of [['[data-global-mute]', 'mute'], ['[data-global-solo]', 'solo']]) {
                const toggle = find(selector);
                toggle.disabled = blocked || !t;
                toggle.setAttribute('aria-pressed', String(!!t?.[key]));
            }
        }

        return {
            status, refresh, hint, showMaster, toggleMidi, renderMidi, tour,
            projectMenu, keyMenu, scope,
            midiOpen: () => !midiPanel.hidden,
            tourOpen: () => tourIndex >= 0,
            dispose() { roots.delete(root); }
        };
    }

    window.SynthStudioShell = { create, markup, menu, popup, setFinish, finish: savedFinish, sizeFor, FINISHES, TEXT_INPUT };
})();

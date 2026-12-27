(function () {
    'use strict';
    const MODES = ['notes', 'sound', 'performance', 'mix', 'strudel', 'rb338', 'tracker', 'sid', 'speech'];
    const MODE_NAME = { notes: 'arrange', sound: 'sound', performance: 'perform', mix: 'mix', strudel: 'strudel', rb338: 'rb338', tracker: 'tracker', sid: 'sid', speech: 'speech' };
    const PERFORM_TABS = ['stage', 'compose'];
    // The rail: song views first, then the devices (the order on screen; Alt+1..9 keep the order of MODES).
    const RAIL = [['rail_song', ['notes', 'sound', 'performance', 'mix']], ['rail_devices', ['rb338', 'tracker', 'sid', 'speech', 'strudel']]];
    const RAIL_ORDER = RAIL.flatMap(([, names]) => names);
    const RAIL_ICON = { notes: 'arrange', sound: 'sound', performance: 'perform', mix: 'mixer', rb338: 'rb338', tracker: 'tracker', sid: 'sid', speech: 'speech', strudel: 'strudel' };
    const RAIL_LABEL = { notes: 'rail_arrange', sound: 'rail_sound', performance: 'rail_perform', mix: 'rail_mix' };

    // A saved panel can reopen during a real click or during passive session restore.
    // Only the latter needs to wait for input. Neither is evidence of blocked audio.
    function deferPanelAudio(opts) {
        return opts?.restored && !navigator.userActivation?.isActive;
    }

    function createPanelAudio(signal, changed) {
        let blocked = false, attempt = 0, timer, watched;
        function setBlocked(value) {
            if (blocked === value || signal.aborted) return;
            blocked = value;
            changed(value);
        }
        function reset() {
            attempt++;
            clearTimeout(timer);
            watched?.removeEventListener('statechange', stateChanged);
            watched = null;
            setBlocked(false);
        }
        function stateChanged() {
            if (watched?.state !== 'suspended') reset();
        }
        signal.addEventListener('abort', reset, { once: true });

        async function resume(context) {
            if (!context || context.state === 'closed' || signal.aborted) return;
            if (watched !== context) {
                reset();
                watched = context;
                context.addEventListener('statechange', stateChanged);
            }
            const id = ++attempt;
            clearTimeout(timer);
            // Some browsers leave resume() pending until the next gesture. Give normal
            // startup time to finish and ignore late answers after switching panels.
            const check = () => {
                if (id === attempt) setBlocked(context.state === 'suspended');
            };
            if (context.state === 'suspended') timer = setTimeout(check, 1000);
            try { await context.resume(); } catch (_) { /* check the live state below */ }
            if (id !== attempt) return;
            clearTimeout(timer);
            check();
        }
        return { resume, reset, get blocked() { return blocked; } };
    }

    function create(root, options) {
        const { tr, signal, icon, dock } = options, key = 'aurago:synth-studio:view:2';
        const LIMITS = { height: [160, 900] };
        let view = { panel: 'notes', height: 0, library: false, performTab: 'stage', noteExpanded: false };
        try {
            const saved = JSON.parse(localStorage.getItem(key));
            if (saved && typeof saved === 'object') view = { ...view, ...saved };
        } catch (_) { /* private mode */ }
        const clamp = (value, min, max) => Math.max(min, Math.min(max, Math.round(Number(value) || min)));
        view.height = Math.max(0, Math.min(LIMITS.height[1], Math.round(Number(view.height) || 0)));
        view.library = view.library === true;
        view.noteExpanded = view.noteExpanded === true;
        if (!MODES.includes(view.panel)) view.panel = 'notes';
        if (!PERFORM_TABS.includes(view.performTab)) view.performTab = 'stage';

        let hasClip = false, forcedMaster = false;

        const host = root.querySelector('[data-editor-host]'), note = host.querySelector('[data-note-editor]');
        const bar = document.createElement('nav');
        bar.className = 'ss-modes';
        bar.setAttribute('role', 'tablist');
        bar.setAttribute('aria-orientation', 'vertical');
        bar.setAttribute('aria-label', tr('modes'));
        for (const [group, names] of RAIL) {
            const heading = document.createElement('span');
            heading.className = 'ss-rail-group ss-eng';
            heading.setAttribute('role', 'presentation');
            heading.textContent = tr(group);
            bar.append(heading);
            for (const name of names) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'ss-key';
                button.dataset.workTab = name;
                button.dataset.mode = MODE_NAME[name];
                button.setAttribute('role', 'tab');
                button.title = tr('mode_' + MODE_NAME[name]) + ' (Alt+' + (MODES.indexOf(name) + 1) + ')';
                const mark = document.createElement('span');
                mark.className = 'ss-mode-mark';
                mark.setAttribute('aria-hidden', 'true');
                mark.innerHTML = icon(RAIL_ICON[name], 18);
                const label = document.createElement('span');
                label.className = 'ss-mode-label';
                label.textContent = tr(RAIL_LABEL[name] || 'mode_' + MODE_NAME[name]);
                button.append(mark, label);
                bar.append(button);
            }
        }
        root.querySelector('[data-modes-slot]').append(bar);

        const grip = document.createElement('div');
        grip.className = 'ss-workbench-grip';
        grip.tabIndex = 0;
        grip.setAttribute('role', 'separator');
        grip.setAttribute('aria-orientation', 'horizontal');
        grip.setAttribute('aria-label', tr('resize_layout'));
        grip.setAttribute('aria-valuemin', String(LIMITS.height[0]));
        grip.setAttribute('aria-valuemax', String(LIMITS.height[1]));
        host.insertBefore(grip, note);
        host.insertBefore(dock.element, note);
        dock.panel('notes').append(note);
        note.dataset.workPanel = 'notes';

        const sound = document.createElement('section');
        sound.className = 'ss-sound-workbench';
        sound.dataset.workPanel = 'sound';
        const soundBody = document.createElement('div');
        soundBody.className = 'ss-sound-body';
        const soundRail = document.createElement('aside');
        soundRail.className = 'ss-sound-rail';
        soundRail.dataset.soundRail = '';
        soundRail.setAttribute('aria-label', tr('tracks'));
        const inspector = root.querySelector('[data-inspector]');
        soundBody.append(soundRail, inspector);
        sound.append(soundBody);
        host.append(sound);

        const performance = document.createElement('section');
        performance.className = 'ss-performance-workbench';
        performance.dataset.workPanel = 'performance';
        const performBar = document.createElement('div');
        performBar.className = 'ss-perform-bar';
        const performTabs = document.createElement('div');
        performTabs.className = 'ss-perform-tabs';
        performTabs.setAttribute('role', 'tablist');
        performTabs.setAttribute('aria-label', tr('mode_perform'));
        for (const tabId of PERFORM_TABS) {
            const tabBtn = document.createElement('button');
            tabBtn.type = 'button';
            tabBtn.dataset.performTab = tabId;
            tabBtn.setAttribute('role', 'tab');
            tabBtn.textContent = tr(tabId === 'stage' ? 'perform_stage' : 'perform_compose');
            performTabs.append(tabBtn);
        }
        const performHarmony = document.createElement('div');
        performHarmony.className = 'ss-perform-harmony';
        performHarmony.dataset.performHarmony = '';
        performBar.append(performTabs, performHarmony);

        const performPanels = document.createElement('div');
        performPanels.className = 'ss-perform-panels';
        const performStage = document.createElement('div');
        performStage.className = 'ss-perform-panel ss-stage';
        performStage.dataset.performPanel = 'stage';
        const performCompose = document.createElement('div');
        performCompose.className = 'ss-perform-panel';
        performCompose.dataset.performPanel = 'compose';
        performPanels.append(performStage, performCompose);
        performance.append(performBar, performPanels);
        host.append(performance);

        const mixer = document.createElement('section');
        mixer.className = 'ss-mixer-workbench';
        mixer.dataset.workPanel = 'mix';
        host.append(mixer);

        const strudel = document.createElement('section');
        strudel.className = 'ss-strudel-workbench';
        strudel.dataset.workPanel = 'strudel';
        host.append(strudel);

        const stageArea = root.querySelector('[data-stage-area]');
        const rb338 = document.createElement('section');
        rb338.className = 'ss-rb338-workbench';
        rb338.dataset.rb338Panel = '';
        rb338.hidden = true;
        stageArea.append(rb338);
        let rbActive = false;
        const tracker = document.createElement('section');
        tracker.className = 'ss-tk-workbench';
        tracker.dataset.trackerPanel = '';
        tracker.hidden = true;
        stageArea.append(tracker);
        let tkActive = false;
        const sid = document.createElement('section');
        sid.className = 'ss-sd-workbench';
        sid.dataset.sidPanel = '';
        sid.hidden = true;
        stageArea.append(sid);
        let sdActive = false;
        const speech = document.createElement('section');
        speech.className = 'ss-rs-workbench';
        speech.dataset.speechPanel = '';
        speech.hidden = true;
        stageArea.append(speech);
        let spActive = false;

        const save = () => { try { localStorage.setItem(key, JSON.stringify(view)); } catch (_) { /* private mode */ } };

        function workbenchHeight() {
            const available = host.clientHeight || 0;
            const max = Math.max(LIMITS.height[0], available - 98);
            if (view.noteExpanded && view.panel === 'notes' && hasClip) return max;
            if (view.height > 0) return Math.min(view.height, max);
            // Arrange keeps its ruler row, five tracks and the song overview (44 + 320 + 30 + 8 of the grip) where the window allows.
            const share = Math.max(Math.min(available * 0.46, available - 402), Math.min(240, available - 212));
            // A narrow window needs a second tool row in the dock: there the dock gets the room, the tracks scroll.
            const floor = root.clientWidth < 520 ? available - 150 : share;
            return Math.round(Math.min(Math.max(share, floor, LIMITS.height[0]), max));
        }

        function applyLayout() {
            const height = workbenchHeight();
            root.style.setProperty('--ss-workbench-height', height + 'px');
            grip.setAttribute('aria-valuenow', String(height));
        }

        function render() {
            const mode = MODE_NAME[view.panel];
            root.dataset.mode = mode;
            root.classList.toggle('ss-library-open', view.library);
            root.classList.toggle('ss-has-clip', hasClip);
            root.classList.toggle('ss-note-expanded', view.noteExpanded);
            performance.dataset.activePerformTab = view.performTab;
            applyLayout();

            root.querySelectorAll('.ss-arrange-tools').forEach(tools => tools.hidden = view.panel !== 'notes');
            bar.querySelectorAll('button').forEach(b => {
                const on = b.dataset.workTab === view.panel;
                b.setAttribute('aria-selected', String(on));
                b.tabIndex = on ? 0 : -1;
            });

            performTabs.querySelectorAll('button').forEach(b => {
                const on = b.dataset.performTab === view.performTab;
                b.setAttribute('aria-selected', String(on));
                b.tabIndex = on ? 0 : -1;
            });
            performStage.hidden = view.performTab !== 'stage';
            performCompose.hidden = view.performTab !== 'compose';

            host.querySelectorAll('[data-work-panel]').forEach(p => {
                const shown = p.dataset.workPanel === view.panel && (p.dataset.workPanel !== 'notes' || hasClip);
                p.hidden = !shown;
                p.setAttribute('role', 'tabpanel');
            });
            dock.element.hidden = view.panel !== 'notes';
            dock.setShown(view.panel === 'notes');
            grip.hidden = !(view.panel === 'notes' && dock.open());

            const master = root.querySelector('[data-master-panel]');
            if (master) {
                if (view.panel === 'mix') {
                    master.classList.add('is-docked');
                    if (master.hidden) { master.hidden = false; forcedMaster = true; }
                    if (started && typeof options.onMix === 'function') options.onMix();
                } else {
                    master.classList.remove('is-docked');
                    if (forcedMaster) { master.hidden = true; forcedMaster = false; }
                }
                const toggle = root.querySelector('[data-action="master"]');
                if (toggle) toggle.setAttribute('aria-expanded', String(!master.hidden));
            }

            const rbOn = view.panel === 'rb338';
            rb338.hidden = !rbOn;
            if (rbOn !== rbActive) {
                rbActive = rbOn;
                if (started && typeof options.onRb338 === 'function') options.onRb338(rbOn);
            }
            const tkOn = view.panel === 'tracker';
            tracker.hidden = !tkOn;
            if (tkOn !== tkActive) {
                tkActive = tkOn;
                if (started && typeof options.onTracker === 'function') options.onTracker(tkOn);
            }
            const sdOn = view.panel === 'sid';
            sid.hidden = !sdOn;
            if (sdOn !== sdActive) {
                sdActive = sdOn;
                if (started && typeof options.onSid === 'function') options.onSid(sdOn);
            }
            const spOn = view.panel === 'speech';
            speech.hidden = !spOn;
            if (spOn !== spActive) {
                spActive = spOn;
                if (started && typeof options.onSpeech === 'function') options.onSpeech(spOn);
            }
            root.querySelectorAll('.ss-header [data-action="library"]').forEach(b => b.setAttribute('aria-expanded', String(view.library)));
        }

        function panel(name) {
            if (!MODES.includes(name)) return;
            view.panel = name;
            render();
            save();
            if (typeof options.onPanel === 'function') options.onPanel(name);
        }

        function performTab(name) {
            if (!PERFORM_TABS.includes(name)) return;
            view.performTab = name;
            render();
            save();
            if (typeof options.onPerformTab === 'function') options.onPerformTab(name);
        }

        bar.addEventListener('click', e => {
            const b = e.target.closest('[data-work-tab]');
            if (b) panel(b.dataset.workTab);
        }, { signal });

        bar.addEventListener('keydown', e => {
            if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
            e.preventDefault();
            e.stopPropagation();
            const count = RAIL_ORDER.length, at = Math.max(0, RAIL_ORDER.indexOf(view.panel));
            const forward = e.key === 'ArrowDown' || e.key === 'ArrowRight';
            const next = RAIL_ORDER[e.key === 'Home' ? 0 : e.key === 'End' ? count - 1 : (at + (forward ? 1 : count - 1)) % count];
            panel(next);
            bar.querySelector('[data-work-tab="' + next + '"]').focus();
        }, { signal });

        performTabs.addEventListener('click', e => {
            const b = e.target.closest('[data-perform-tab]');
            if (b) performTab(b.dataset.performTab);
        }, { signal });

        performTabs.addEventListener('keydown', e => {
            if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
            e.preventDefault();
            let i = PERFORM_TABS.indexOf(view.performTab);
            if (i < 0) i = 0;
            i = e.key === 'Home' ? 0 : e.key === 'End' ? PERFORM_TABS.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : PERFORM_TABS.length - 1)) % PERFORM_TABS.length;
            performTab(PERFORM_TABS[i]);
            performTabs.querySelector('[data-perform-tab="' + PERFORM_TABS[i] + '"]').focus();
        }, { signal });

        // Note-editor height grip: drag, arrow keys, double click = default.
        let drag = null;
        const setHeight = value => {
            view.noteExpanded = false;
            view.height = clamp(value, LIMITS.height[0], LIMITS.height[1]);
            render();
        };
        grip.addEventListener('pointerdown', e => {
            if (e.button !== 0) return;
            drag = { origin: e.clientY, value: workbenchHeight() };
            grip.setPointerCapture(e.pointerId);
            grip.classList.add('is-dragging');
            e.preventDefault();
        }, { signal });
        grip.addEventListener('pointermove', e => { if (drag) setHeight(drag.value - (e.clientY - drag.origin)); }, { signal });
        grip.addEventListener('pointerup', () => { if (!drag) return; drag = null; grip.classList.remove('is-dragging'); save(); }, { signal });
        grip.addEventListener('pointercancel', () => { if (!drag) return; setHeight(drag.value); drag = null; grip.classList.remove('is-dragging'); }, { signal });
        grip.addEventListener('dblclick', () => { view.noteExpanded = false; view.height = 0; render(); save(); }, { signal });
        grip.addEventListener('keydown', e => {
            if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return;
            e.preventDefault();
            setHeight(workbenchHeight() + (e.key === 'ArrowUp' ? 1 : -1) * 20 * (e.shiftKey ? 3 : 1));
            save();
        }, { signal });

        const welcome = document.createElement('div');
        welcome.className = 'ss-welcome';
        const styles = document.createElement('div'), starts = document.createElement('div');
        styles.className = 'ss-welcome-styles';
        starts.className = 'ss-welcome-starts';
        const welcomeKey = (name, text, style) => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = style ? 'ss-pad' : 'ss-key';
            button.innerHTML = icon(name, style ? 26 : 16);
            const label = document.createElement('span');
            label.textContent = text;
            button.append(label);
            (style ? styles : starts).append(button);
            return button;
        };
        const title = document.createElement('strong');
        title.textContent = tr('start_loop');
        welcome.append(title, styles, starts);
        for (const [name, symbol] of [['electronic', 'bolt'], ['chill', 'pad'], ['retro', 'sid']]) welcomeKey(symbol, tr('template_' + name), true).dataset.template = name;
        welcomeKey('plus', tr('add_track')).dataset.railAdd = '';
        welcomeKey('demo', tr('demo_neon_sketch')).dataset.action = 'demo';
        welcomeKey('demo', tr('demo_velvet_horizon')).dataset.demo = 'velvet-horizon';
        welcomeKey('demo', tr('demo_solar_pulse')).dataset.demo = 'solar-pulse';
        welcomeKey('import', tr('import_midi')).dataset.action = 'importMidi';
        for (const action of ['new', 'open']) welcomeKey(action, tr(action)).dataset.action = action;
        if (typeof options.onTour === 'function') welcomeKey('tour', tr('tour')).dataset.action = 'tour';
        root.querySelector('.ss-main').prepend(welcome);

        let started = false;
        render();
        started = true;
        dock.onChange(render);

        if (typeof ResizeObserver === 'function') {
            const observer = new ResizeObserver(() => applyLayout());
            observer.observe(host);
            if (signal && typeof signal.addEventListener === 'function') signal.addEventListener('abort', () => observer.disconnect(), { once: true });
        }

        return {
            panel,
            currentPanel: () => view.panel,
            performTab,
            getPerformTab: () => view.performTab,
            performance,
            performHarmony,
            performStage,
            performCompose,
            sound,
            soundRail,
            mixer,
            strudel,
            rb338,
            tracker,
            sid,
            speech,
            welcome,
            isRb338: () => rbActive,
            isTracker: () => tkActive,
            isSid: () => sdActive,
            isSpeech: () => spActive,
            setClip(value) { const next = !!value; if (next !== hasClip) { hasClip = next; render(); } },
            toggleLibrary(force) { view.library = typeof force === 'boolean' ? force : !view.library; render(); save(); },
            toggleNoteExpanded(force) { view.noteExpanded = typeof force === 'boolean' ? force : !view.noteExpanded; render(); save(); },
            isNoteExpanded: () => view.noteExpanded,
            refresh() {
                welcome.hidden = options.project().tracks.length > 0;
                welcome.querySelectorAll('[data-template],[data-demo]').forEach(b => b.disabled = options.blocked());
            }
        };
    }

    window.SynthStudioWorkspace = { create, deferPanelAudio, createPanelAudio };
})();

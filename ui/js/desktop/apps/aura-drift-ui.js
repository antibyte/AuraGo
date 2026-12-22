/* Aura Drift - menu shell: garage rail with tabs (career, mode, car, track, settings, controls), event card,
   loading view, pause, results and touch controls. The cards live in aura-drift-ui-cards.js, the career map,
   event card and results page in aura-drift-ui-career.js.
   Every visible string goes through the translator; a missing key falls back to a readable
   word instead of the raw key. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined && text !== null) node.textContent = String(text);
        return node;
    }

    function button(label, className, onClick) {
        const b = el('button', className, label);
        b.type = 'button';
        if (onClick) b.addEventListener('click', onClick);
        return b;
    }

    /* "aura_drift.settings.tab_mode" -> "Mode": only used when a key has no translation yet. */
    function humanize(key) {
        const parts = String(key).split('.');
        let last = parts.pop();
        if (/^(name|desc|tag|quirk|blurb|hint)$/.test(last) && parts.length) last = parts.pop();
        last = last.replace(/^tab_/, '').replace(/_/g, ' ');
        return last.charAt(0).toUpperCase() + last.slice(1);
    }

    function tr(t) {
        return function (key, fallback) {
            const value = t(key);
            if (typeof value === 'string' && value && value !== key) return value;
            return fallback === undefined ? humanize(key) : fallback;
        };
    }

    /* Resolves after the browser had the chance to paint: the loading bar moves between two build
       stages. A hidden tab draws no frames, so a timer backs the animation frame up. */
    function painted() {
        return new Promise(resolve => {
            let done = false;
            const go = () => { if (!done) { done = true; resolve(); } };
            requestAnimationFrame(() => window.setTimeout(go, 0));
            window.setTimeout(go, 80);
        });
    }
    /* A watcher that answers true when a pad button goes down. Buttons already held at its first call
       do not count: a driver waits for the start with the throttle down. */
    function padWatch() {
        let held = null;
        return () => {
            const pads = (navigator.getGamepads && navigator.getGamepads()) || [], now = [];
            for (const pad of pads) {
                if (pad && pad.connected) pad.buttons.forEach((b, i) => { if (b.pressed) now.push(pad.index * 64 + i); });
            }
            const fresh = held !== null && now.some(key => !held.includes(key));
            held = now;
            return fresh;
        };
    }

    AD.uiKit = { el: el, button: button, humanize: humanize, tr: tr, painted: painted, padWatch: padWatch };

    const ALL_TABS = ['career', 'mode', 'car', 'track', 'settings', 'controls'];
    const CAMERAS = ['chase', 'high', 'drone', 'bumper'];
    /* Key caps are universal; "+" and "/" are separators between caps. */
    const CONTROLS = [
        ['steer', '← → / A D'], ['throttle', '↑ / W'], ['brake_reverse', '↓ / S'],
        ['handbrake', 'Shift'], ['drift_turbo', 'Shift'], ['nitro', 'E / Ctrl'], ['fire', 'Space'],
        ['air_roll', 'A D'], ['air_flip', 'W S'], ['air_spin', 'Shift + A D'],
        ['camera', 'C'], ['look_back', 'Q / B'], ['horn', 'H'], ['rescue', 'T'], ['pause', 'P / Esc'], ['restart', 'R']
    ];

    AD.createUI = function (root, labels, callbacks, settings, t) {
        callbacks = callbacks || {};
        const L = tr(typeof t === 'function' ? t : (key => key));
        const C = AD.uiCards || {
            modeCard: (m, i, ctx) => button(ctx.modeName(m.id), 'agdrift-card agdrift-mode-card'),
            carCard: car => button(car.name, 'agdrift-card agdrift-car-card'),
            trackCard: track => button(track.name, 'agdrift-card agdrift-track-card'),
            liverySwatch: (car, i) => button(String(i + 1), 'agdrift-swatch'),
            roving: () => () => {}
        };
        const sound = kind => { if (typeof callbacks.onUi === 'function') callbacks.onUi(kind); };
        /* The career needs its own module and the progress object the shell owns. */
        const U = AD.uiCareer;
        const hasCareer = !!(U && AD.career && callbacks.career);
        const TABS = hasCareer ? ALL_TABS : ALL_TABS.slice(1);
        const modeNames = { quick: labels.quickRace, time_trial: labels.timeTrial, cup: labels.cup, daily: labels.daily };
        const modeName = id => modeNames[id] || L('aura_drift.mode.' + id + '.name');
        const ctx = { L: L, modeName: modeName };
        const trackCamera = C.createTrackCamera?.(root, L);
        const car0 = AD.carById(settings.car);
        const state = {
            tab: hasCareer ? 'career' : 'mode', mode: 'quick', car: car0.id, livery: Math.max(0, Math.min(3, settings.livery | 0)),
            track: AD.TRACKS[0].id, laps: AD.TRACKS[0].laps, rivals: 5
        };
        let bests = {};
        const syncs = [];
        const touchState = { left: 0, right: 0, throttle: 0, brake: 0, fire: 0, handbrake: 0, boost: 0 };

        const overlay = el('div', 'agdrift-overlay');
        const menu = el('div', 'agdrift-panel agdrift-menu');
        const pause = el('div', 'agdrift-panel agdrift-pause');
        const results = el('div', 'agdrift-panel agdrift-results');
        const loading = el('div', 'agdrift-panel agdrift-loading');
        const touch = el('div', 'agdrift-touch');
        /* Pointer-only affordances: keyboard users drive with the keys listed under Controls. */
        touch.setAttribute('aria-hidden', 'true');

        /* ---- menu rail ------------------------------------------------- */
        const rail = el('div', 'agdrift-rail');
        rail.appendChild(el('p', 'agdrift-sr-only', labels.controlsHint));
        const head = el('header', 'agdrift-head');
        const words = String(labels.title || 'Aura Drift').split(' ');
        const title = el('h1', 'agdrift-title');
        title.appendChild(el('span', 'agdrift-title-a', words.shift()));
        if (words.length) title.appendChild(el('span', 'agdrift-title-b', words.join(' ')));
        head.appendChild(title);
        head.appendChild(el('p', 'agdrift-subtitle', labels.subtitle));
        rail.appendChild(head);

        const tabsEl = el('div', 'agdrift-tabs');
        tabsEl.setAttribute('role', 'tablist');
        const tabButtons = TABS.map(id => {
            const b = button(L('aura_drift.settings.tab_' + id), 'agdrift-tab', () => showTab(id));
            b.setAttribute('role', 'tab');
            b.title = b.textContent;
            b.dataset.tab = id;
            tabsEl.appendChild(b);
            return b;
        });
        syncs.push(C.roving(tabsEl, '.agdrift-tab', true));
        rail.appendChild(tabsEl);

        const pagesEl = el('div', 'agdrift-pages');
        const pages = {};
        TABS.forEach(id => {
            const page = el('section', 'agdrift-page');
            page.setAttribute('role', 'tabpanel');
            page.dataset.page = id;
            page.setAttribute('aria-label', L('aura_drift.settings.tab_' + id));
            pages[id] = page;
            pagesEl.appendChild(page);
        });
        rail.appendChild(pagesEl);

        function group(className, label) {
            const g = el('div', className);
            g.setAttribute('role', 'group');
            g.setAttribute('aria-label', label);
            return g;
        }
        function row(labelText, control, className) {
            const r = el('label', 'agdrift-row' + (className ? ' ' + className : ''));
            r.appendChild(el('span', 'agdrift-row-label', labelText));
            r.appendChild(control);
            return r;
        }

        /* career page: the chapter map; the event card opens over the menu */
        function line(key, value) {
            const text = t(key);
            return typeof text === 'string' && text && text !== key ? AD.fmt(text, { value: value, n: value }) : humanize(key) + ': ' + value;
        }
        const reduced = () => root.classList.contains('is-reduced-motion') ||
            !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        function startEvent(event) {
            const config = AD.career.config(event);
            config.carId = state.car;
            config.livery = state.livery;
            settings.car = state.car;
            settings.livery = state.livery;
            callbacks.onStart(config);
        }
        const kit = {
            L: L, t: t, labels: labels, callbacks: callbacks, modeName: modeName, sound: sound, line: line, reduced: reduced,
            career: () => callbacks.career, startEvent: startEvent, openEvent: event => eventCard.open(event)
        };
        const careerPage = hasCareer ? U.createPage(kit) : null;
        const eventCard = hasCareer ? U.createEventCard(kit) : { node: null, open() {}, close() {} };
        if (careerPage) pages.career.appendChild(careerPage.node);

        /* mode page */
        const modeGrid = group('agdrift-grid agdrift-modes', L('aura_drift.settings.tab_mode'));
        const modeCards = AD.MODES.map((m, i) => {
            const card = C.modeCard(m, i, ctx);
            card.addEventListener('click', () => { state.mode = m.id; sound('move'); refresh(); });
            modeGrid.appendChild(card);
            return card;
        });
        syncs.push(C.roving(modeGrid, '.agdrift-mode-card', true));
        pages.mode.appendChild(modeGrid);
        const rivalsRow = el('div', 'agdrift-row agdrift-rivals');
        rivalsRow.appendChild(el('span', 'agdrift-row-label', L('aura_drift.rivals')));
        const rivalsGroup = group('agdrift-seg', L('aura_drift.rivals'));
        const rivalButtons = [1, 2, 3, 4, 5].map(n => {
            const b = button(String(n), 'agdrift-seg-btn', () => { state.rivals = n; sound('move'); refresh(); });
            rivalsGroup.appendChild(b);
            return b;
        });
        syncs.push(C.roving(rivalsGroup, '.agdrift-seg-btn', true));
        rivalsRow.appendChild(rivalsGroup);
        pages.mode.appendChild(rivalsRow);

        /* car page: a short list, the five bars of the selected car and its liveries */
        const carGrid = group('agdrift-grid agdrift-cars', L('aura_drift.settings.tab_car'));
        const carCards = AD.CARS.map(car => {
            const card = C.carCard(car, ctx);
            card.addEventListener('click', () => { state.car = car.id; sound('move'); refresh(); showcase(); });
            carGrid.appendChild(card);
            return card;
        });
        syncs.push(C.roving(carGrid, '.agdrift-car-card', true));
        pages.car.appendChild(carGrid);
        const carStats = C.carDetail ? C.carDetail(ctx) : null;
        if (carStats) pages.car.appendChild(carStats.node);
        const liveryRow = el('div', 'agdrift-row agdrift-liveries');
        liveryRow.appendChild(el('span', 'agdrift-row-label', L('aura_drift.settings.livery')));
        const liveryGroup = group('agdrift-seg agdrift-swatches', L('aura_drift.settings.livery'));
        const swatches = [0, 1, 2, 3].map(i => {
            const b = C.liverySwatch(car0, i, L('aura_drift.settings.livery') + ' ' + (i + 1));
            b.addEventListener('click', () => { state.livery = i; sound('move'); refresh(); showcase(); });
            liveryGroup.appendChild(b);
            return b;
        });
        syncs.push(C.roving(liveryGroup, '.agdrift-swatch', true));
        liveryRow.appendChild(liveryGroup);
        pages.car.appendChild(liveryRow);

        /* track page */
        const trackGrid = group('agdrift-grid agdrift-tracks', labels.track);
        const trackCards = AD.TRACKS.map(track => {
            const card = C.trackCard(track, ctx);
            card.addEventListener('click', () => {
                state.track = track.id;
                state.laps = track.laps;
                sound('move');
                refresh();
                showcase();
            });
            trackGrid.appendChild(card);
            return card;
        });
        syncs.push(C.roving(trackGrid, '.agdrift-track-card', true));
        pages.track.appendChild(trackGrid);
        const lapsSelect = el('select', 'agdrift-select agdrift-laps');
        for (const n of [1, 2, 3, 4, 5, 6]) {
            const o = el('option', null, String(n));
            o.value = String(n);
            lapsSelect.appendChild(o);
        }
        lapsSelect.addEventListener('change', () => { state.laps = Number(lapsSelect.value); });
        const lapsRow = row(labels.laps, lapsSelect, 'agdrift-laps-row');
        pages.track.appendChild(lapsRow);

        /* settings page */
        function addOption(select, value, text, selected) {
            const o = el('option', null, text);
            o.value = value;
            if (selected) o.selected = true;
            select.appendChild(o);
        }
        function changed() { if (typeof callbacks.onSettings === 'function') callbacks.onSettings(settings); }
        const qualitySelect = el('select', 'agdrift-select');
        [['auto', labels.auto], ['low', labels.low], ['medium', labels.medium], ['high', labels.high], ['ultra', labels.ultra]]
            .forEach(([value, text]) => addOption(qualitySelect, value, text, value === settings.quality));
        qualitySelect.addEventListener('change', () => { settings.quality = qualitySelect.value; changed(); });
        pages.settings.appendChild(row(labels.quality, qualitySelect));

        const cameraSelect = el('select', 'agdrift-select');
        CAMERAS.forEach(id => addOption(cameraSelect, id, L('aura_drift.settings.camera_' + id), id === settings.camera));
        cameraSelect.addEventListener('change', () => { settings.camera = cameraSelect.value; changed(); });
        pages.settings.appendChild(row(L('aura_drift.settings.camera'), cameraSelect));

        const volume = el('input', 'agdrift-range');
        volume.type = 'range'; volume.min = '0'; volume.max = '100';
        volume.value = String(Math.round(settings.volume * 100));
        const paintVolume = () => volume.style.setProperty('--p', volume.value + '%');
        paintVolume();
        volume.addEventListener('input', () => { paintVolume(); settings.volume = Number(volume.value) / 100; changed(); });
        pages.settings.appendChild(row(labels.sound, volume));

        /* The score has a trim of its own: the sound slider is the whole mix, this one is the
         * music alone. It starts where the score sits under the race and may go up to full. */
        const musicTrim = typeof settings.musicVolume === 'number'
            ? settings.musicVolume
            : (typeof AD.defaultSettings === 'function' ? AD.defaultSettings().musicVolume : 0.9);
        const music = el('input', 'agdrift-range');
        music.type = 'range'; music.min = '0'; music.max = '100';
        music.value = String(Math.round(musicTrim * 100));
        const paintMusic = () => music.style.setProperty('--p', music.value + '%');
        paintMusic();
        music.addEventListener('input', () => { paintMusic(); settings.musicVolume = Number(music.value) / 100; changed(); });
        pages.settings.appendChild(row(labels.music, music));

        function toggle(labelText, initial, onChange) {
            const r = el('label', 'agdrift-check');
            const input = el('input');
            input.type = 'checkbox'; input.checked = !!initial;
            input.addEventListener('change', () => onChange(input.checked));
            r.appendChild(input);
            const sw = el('span', 'agdrift-switch');
            sw.setAttribute('aria-hidden', 'true');
            r.appendChild(sw);
            r.appendChild(el('span', 'agdrift-row-label', labelText));
            pages.settings.appendChild(r);
        }
        toggle(labels.muted, settings.muted, v => { settings.muted = v; changed(); });
        toggle(labels.weaponsOff, !settings.weapons, v => { settings.weapons = !v; changed(); });
        toggle(labels.reducedMotion, settings.reducedMotion, v => { settings.reducedMotion = v; changed(); });
        toggle(labels.showGhost, settings.showGhost, v => { settings.showGhost = v; changed(); });
        /* The voice commentary (Underdog Woof) speaks the banter lines. */
        toggle(labels.voice, settings.voice !== false, v => { settings.voice = v; changed(); });
        pages.settings.appendChild(el('p', 'agdrift-note', L('aura_drift.voice_note')));
        /* The licence of the model asks for the credit with a link to its home. */
        const voiceCredit = el('p', 'agdrift-note');
        const creditLink = el('a', null, L('aura_drift.voice_credit'));
        const creditUrl = L('aura_drift.voice_credit_url');
        if (creditUrl && creditUrl.indexOf('underdog.ai') >= 0) {
            creditLink.href = creditUrl;
            creditLink.target = '_blank';
            creditLink.rel = 'noopener noreferrer';
        }
        voiceCredit.appendChild(creditLink);
        pages.settings.appendChild(voiceCredit);

        const resetLabel = L('aura_drift.settings.reset_bests');
        const resetBtn = button(resetLabel, 'agdrift-secondary agdrift-reset');
        resetBtn.disabled = !!callbacks.readonly;
        let armed = 0;
        resetBtn.addEventListener('click', () => {
            if (!armed) {
                resetBtn.textContent = resetLabel + ' ?';
                resetBtn.classList.add('is-armed');
                armed = window.setTimeout(disarm, 3500);
                return;
            }
            disarm();
            if (typeof callbacks.onResetBests === 'function') callbacks.onResetBests();
        });
        function disarm() {
            window.clearTimeout(armed);
            armed = 0;
            resetBtn.textContent = resetLabel;
            resetBtn.classList.remove('is-armed');
        }
        pages.settings.appendChild(resetBtn);
        const fallbackNote = el('p', 'agdrift-note', L('aura_drift.settings.fallback_note'));
        fallbackNote.hidden = true;
        pages.settings.appendChild(fallbackNote);
        const credits = L('aura_drift.settings.credits', '');
        if (credits) pages.settings.appendChild(el('p', 'agdrift-note', credits));

        /* controls page */
        const table = el('div', 'agdrift-controls');
        table.setAttribute('role', 'table');
        for (const [id, keys] of CONTROLS) {
            const r = el('div', 'agdrift-control');
            r.setAttribute('role', 'row');
            const caps = el('span', 'agdrift-caps');
            caps.setAttribute('role', 'cell');
            keys.split(' ').forEach(token => {
                caps.appendChild(el('span', token === '/' || token === '+' ? 'agdrift-cap-sep' : 'agdrift-cap', token));
            });
            const what = el('span', 'agdrift-control-what', L('aura_drift.controls.' + id));
            what.setAttribute('role', 'cell');
            r.append(caps, what);
            table.appendChild(r);
        }
        pages.controls.appendChild(table);
        if (AD.WEAPON_IDS && AD.WEAPONS) {
            pages.controls.appendChild(el('h3', 'agdrift-arsenal-title', L('aura_drift.controls.arsenal_title', 'Weapon Arsenal')));
            const arsenal = el('div', 'agdrift-arsenal-grid');
            for (const wid of AD.WEAPON_IDS) {
                const def = AD.WEAPONS[wid];
                if (!def) continue;
                const item = el('div', 'agdrift-arsenal-item');
                item.style.setProperty('--wcol', def.colour || '#9fd3ff');
                const icon = el('span', 'agdrift-arsenal-icon');
                icon.appendChild(AD.weaponIconNode(wid, 56));
                item.tabIndex = 0;
                const info = el('div', 'agdrift-arsenal-info');
                info.appendChild(el('strong', 'agdrift-arsenal-name', L(def.nameKey)));
                info.appendChild(el('span', 'agdrift-arsenal-hint', L(def.hintKey)));
                item.append(icon, info);
                arsenal.appendChild(item);
            }
            pages.controls.appendChild(arsenal);
        }

        /* footer: summary, start, catch-up disclosure (always visible) */
        const foot = el('footer', 'agdrift-foot');
        const summary = el('p', 'agdrift-summary');
        foot.appendChild(summary);
        const startBtn = button(labels.start, 'agdrift-primary', () => {
            sound('start');
            const rules = AD.modeRules(state.mode);
            const config = {
                mode: state.mode, trackId: state.track, laps: state.laps, carId: state.car, livery: state.livery
            };
            if (rules.opponents > 0) config.opponents = Math.max(1, Math.min(5, state.rivals));
            settings.car = state.car;
            settings.livery = state.livery;
            callbacks.onStart(config);
        });
        foot.appendChild(startBtn);
        foot.appendChild(el('p', 'agdrift-hint agdrift-nav-hint', L('aura_drift.nav_hint')));
        foot.appendChild(el('p', 'agdrift-hint agdrift-disclosure', labels.catchup));
        rail.appendChild(foot);

        /* stage: caption + interactive orbit/honk over the live garage */
        const stage = el('div', 'agdrift-stage');
        const spot = el('div', 'agdrift-spot');
        const spotTitle = el('p', 'agdrift-spot-title');
        const spotSub = el('p', 'agdrift-spot-sub');
        const spotBody = el('p', 'agdrift-spot-body');
        spot.append(spotTitle, spotSub, spotBody);
        const stageHint = el('p', 'agdrift-stage-hint', L('aura_drift.garage.hint'));
        stage.append(spot, stageHint);
        const stagePhoto = C.createStagePhoto ? C.createStagePhoto(stage) : null;
        let dragId = -1, dragLastX = 0, dragMoved = 0;
        stage.addEventListener('pointerdown', e => {
            if (e.button !== 0 || (stagePhoto && stagePhoto.on)) return;
            dragId = e.pointerId;
            dragLastX = e.clientX;
            dragMoved = 0;
            stage.classList.add('is-dragging');
            try { stage.setPointerCapture(e.pointerId); } catch (_) { /* optional */ }
        });
        stage.addEventListener('pointermove', e => {
            if (e.pointerId !== dragId) return;
            const dx = e.clientX - dragLastX;
            dragLastX = e.clientX;
            dragMoved += Math.abs(dx);
            if (Math.abs(dx) > 0 && typeof callbacks.onShowcaseOrbit === 'function') callbacks.onShowcaseOrbit(-dx * 0.008);
        });
        const finishDrag = e => {
            if (e.pointerId !== dragId) return;
            const clicked = dragMoved < 6;
            dragId = -1;
            stage.classList.remove('is-dragging');
            if (clicked && typeof callbacks.onShowcaseHonk === 'function') callbacks.onShowcaseHonk();
        };
        stage.addEventListener('pointerup', finishDrag);
        stage.addEventListener('pointercancel', finishDrag);
        menu.append(rail, stage);

        /* ---- state -> DOM ------------------------------------------------ */
        const carOf = () => AD.carById(state.car);
        const trackOf = () => AD.trackById(state.track);
        const biomeOf = () => (AD.BIOMES && AD.BIOMES[trackOf().biome]) || { accent: '#9fd3ff' };

        function showcase() {
            if (typeof callbacks.onShowcase === 'function') {
                callbacks.onShowcase({ carId: state.car, livery: state.livery, biomeId: trackOf().biome });
            }
        }

        function bestText(track) {
            const drift = bests['drift:' + track.id];
            if (state.mode === 'drift_attack') {
                return drift && isFinite(drift.score) ? labels.record + ' ' + Math.round(drift.score).toLocaleString(document.documentElement.lang || undefined) : '';
            }
            const best = bests[track.id];
            return best && isFinite(best.time) ? labels.record + ' ' + AD.formatTime(best.time) : '';
        }

        function press(node, on) {
            node.setAttribute('aria-pressed', on ? 'true' : 'false');
            node.classList.toggle('is-active', !!on);
        }

        function refresh() {
            const rules = AD.modeRules(state.mode);
            const freeTrack = state.mode !== 'cup' && state.mode !== 'daily';
            modeCards.forEach(card => press(card, card.dataset.mode === state.mode));
            rivalsRow.hidden = !(rules.opponents > 0);
            rivalButtons.forEach((b, i) => press(b, i + 1 === state.rivals));
            carCards.forEach(card => press(card, card.dataset.car === state.car));
            const car = carOf();
            if (carStats) carStats.update(car);
            swatches.forEach((b, i) => { b.style.setProperty('--sw', car.liveries[i] || car.colour); press(b, i === state.livery); });
            trackCards.forEach(card => {
                card.disabled = !freeTrack;
                press(card, card.dataset.track === state.track);
                const track = AD.trackById(card.dataset.track);
                card._best.textContent = bestText(track);
            });
            lapsSelect.value = String(state.laps);
            lapsSelect.disabled = state.mode !== 'quick';
            lapsRow.classList.toggle('is-off', lapsSelect.disabled);
            tabButtons.forEach(b => {
                const on = b.dataset.tab === state.tab;
                b.setAttribute('aria-selected', on ? 'true' : 'false');
                b.classList.toggle('is-active', on);
            });
            TABS.forEach(id => { pages[id].hidden = id !== state.tab; });
            menu.dataset.tab = state.tab;
            if (careerPage) careerPage.refresh();
            summary.textContent = [modeName(state.mode), car.name, state.mode === 'daily' ? labels.daily : trackOf().name].join('  ·  ');
            menu.style.setProperty('--acc', biomeOf().accent);
            menu.style.setProperty('--car', car.colour);
            caption();
            syncs.forEach(sync => sync());
        }

        function caption() {
            let head = '', sub = '', body = '';
            if (state.tab === 'car') {
                const car = carOf();
                head = car.name;
                sub = L('aura_drift.car.' + car.id + '.tag', '');
                body = L('aura_drift.car.' + car.id + '.quirk', '');
            } else if (state.tab === 'track') {
                const track = trackOf();
                head = track.name;
                sub = L('aura_drift.biome.' + track.biome);
                body = L('aura_drift.track.' + track.id + '.blurb', '');
            } else if (state.tab === 'mode') {
                head = modeName(state.mode);
                body = L('aura_drift.mode.' + state.mode + '.desc', '');
            }
            spotTitle.textContent = head;
            spotSub.textContent = sub;
            spotBody.textContent = body;
            spot.classList.toggle('is-empty', !head);
            if (stagePhoto) {
                stagePhoto.show(state.tab === 'track' ? trackOf() : null);
                stage.classList.toggle('has-photo', stagePhoto.on);
            }
        }

        function showTab(id) {
            if (state.tab === id) return;
            state.tab = id;
            sound('move');
            refresh();
        }

        /* ---- pause ------------------------------------------------------ */
        pause.setAttribute('role', 'dialog');
        pause.setAttribute('aria-label', labels.pause);
        pause.appendChild(el('div', 'agdrift-kicker', 'AURA DRIFT'));
        pause.appendChild(el('h2', 'agdrift-heading', labels.pause));
        const resumeBtn = button(labels.resume, 'agdrift-primary', () => { sound('confirm'); callbacks.onResume(); });
        pause.appendChild(resumeBtn);
        pause.appendChild(button(labels.restart, 'agdrift-secondary', () => { sound('confirm'); callbacks.onRestart(); }));
        pause.appendChild(button(labels.menu, 'agdrift-secondary', () => { sound('back'); callbacks.onQuit(); }));

        /* ---- loading ---------------------------------------------------- */
        const cancelBtn = button(labels.menu, 'agdrift-secondary', () => { sound('back'); if (callbacks.onCancel) callbacks.onCancel(); });
        const loader = C.createLoading ? C.createLoading(loading, { L: L, labels: labels, cancel: cancelBtn }) : null;
        if (!loader) loading.appendChild(cancelBtn);
        let leaveTimer = 0;

        /* ---- the fly-in over the grid: name of the event, any key skips it ---- */
        const flyin = el('div', 'agdrift-flyin');
        flyin.hidden = true;
        const flyKicker = el('p', 'agdrift-kicker');
        const flyName = el('p', 'agdrift-flyin-name');
        const flyMeta = el('p', 'agdrift-flyin-meta');
        const flyCard = el('div', 'agdrift-flyin-card');
        flyCard.append(flyKicker, flyName, flyMeta);
        flyin.append(flyCard, el('p', 'agdrift-flyin-skip', L('aura_drift.flyin_skip')));

        /* ---- results ---------------------------------------------------- */
        results.setAttribute('role', 'dialog');
        results.setAttribute('aria-label', labels.results);
        const resultBody = el('div', 'agdrift-result-body');
        const resultButtons = el('div', 'agdrift-result-buttons');
        /* Screen readers hear the outcome once, without walking through the whole page. */
        const announce = el('p', 'agdrift-sr-only');
        announce.setAttribute('aria-live', 'polite');
        announce.setAttribute('aria-atomic', 'true');
        results.append(resultBody, resultButtons);
        /* A short fade from black covers the cut from the race to the hall. */
        const curtain = el('div', 'agdrift-curtain');
        curtain.setAttribute('aria-hidden', 'true');
        let stopReveal = () => {};
        const celebration = typeof AD.createCelebration === 'function' ? AD.createCelebration(root) : null;

        function buildResults(result, info) {
            stopReveal();
            results.querySelector('.agdrift-photo')?.remove();
            if (U && typeof U.buildResults === 'function') stopReveal = U.buildResults(kit, resultBody, resultButtons, result, info);
            if (info.photo) resultButtons.before(info.photo);
        }

        /* ---- touch (8 buttons, 56 px) --------------------------------- */
        function touchButton(label, key, className, tap) {
            const b = button(label, 'agdrift-touch-btn ' + className);
            const set = value => { if (key) touchState[key] = value; b.classList.toggle('is-down', !!value); };
            b.addEventListener('pointerdown', e => {
                e.preventDefault();
                set(1);
                if (tap && typeof callbacks[tap] === 'function') callbacks[tap]();
                if (key) b.setPointerCapture(e.pointerId);
            });
            const up = e => { e.preventDefault(); set(0); };
            b.addEventListener('pointerup', up);
            b.addEventListener('pointercancel', () => set(0));
            b.addEventListener('lostpointercapture', () => set(0));
            return b;
        }
        const leftPad = el('div', 'agdrift-touch-pad agdrift-touch-steer');
        leftPad.appendChild(touchButton('◀', 'left', 'agdrift-left'));
        leftPad.appendChild(touchButton('▶', 'right', 'agdrift-right'));
        const rightPad = el('div', 'agdrift-touch-pad agdrift-touch-act');
        rightPad.appendChild(touchButton('◉', null, 'agdrift-cam', 'onCamera'));
        rightPad.appendChild(touchButton('⚡', 'boost', 'agdrift-boost'));
        rightPad.appendChild(touchButton('✦', 'fire', 'agdrift-fire'));
        rightPad.appendChild(touchButton('↺', 'handbrake', 'agdrift-hand'));
        rightPad.appendChild(touchButton('▼', 'brake', 'agdrift-brake'));
        rightPad.appendChild(touchButton('▲', 'throttle', 'agdrift-gas'));
        touch.append(leftPad, rightPad);

        overlay.append(curtain, menu, loading, flyin, pause, results, announce);
        if (eventCard.node) overlay.appendChild(eventCard.node);
        root.appendChild(touch);
        root.appendChild(overlay);

        /* ---- view switching --------------------------------------------- */
        function show(node, side) {
            menu.hidden = node !== menu;
            loading.hidden = node !== loading;
            pause.hidden = node !== pause;
            results.hidden = node !== results;
            flyin.hidden = node !== flyin;
            window.clearTimeout(leaveTimer);
            loading.classList.remove('is-leaving');
            if (node !== results) {
                if (celebration) celebration.stop();
                curtain.classList.remove('is-on');
                announce.textContent = '';
            }
            if (node !== menu) eventCard.close(false);
            overlay.hidden = false;
            touch.hidden = true;
            /* The rail views push the 3D scene to the right so the car stays visible. */
            root.classList.toggle('is-rail', !!side);
            root.dataset.view = node === menu ? 'menu' : node === loading ? 'loading' : node === pause ? 'pause' : node === flyin ? 'flyin' : 'results';
        }
        function focusFirst(node) {
            window.setTimeout(() => { try { node.focus({ preventScroll: true }); } catch (_) { /* detached */ } }, 30);
        }

        /* Gamepad: the menus answer D-pad, stick, A, B and the shoulder buttons. */
        root.addEventListener('pointerdown', () => root.classList.remove('is-pad'));
        const pad = U && typeof U.attachGamepad === 'function' ? U.attachGamepad(root, {
            used: () => root.classList.add('is-pad'),
            active: () => !overlay.hidden && (!menu.hidden || !results.hidden),
            focusFirst() {
                const target = !results.hidden ? resultButtons.firstChild
                    : (eventCard.node && !eventCard.node.hidden ? eventCard.node.querySelector('button') : (tabsEl.querySelector('.agdrift-tab.is-active') || tabsEl.firstChild));
                try { target && target.focus({ preventScroll: true }); } catch (_) { /* gone */ }
            },
            back() {
                if (eventCard.node && !eventCard.node.hidden) eventCard.close(true);
                else if (!results.hidden) { sound('back'); callbacks.onQuit(); }
                else if (state.tab !== TABS[0]) showTab(TABS[0]);
            },
            tab(dir) {
                if (menu.hidden || (eventCard.node && !eventCard.node.hidden)) return;
                showTab(TABS[(TABS.indexOf(state.tab) + dir + TABS.length) % TABS.length]);
            }
        }) : null;

        refresh();

        return {
            touch: touchState,
            trackCamera,
            showMenu(next) {
                trackCamera?.reset();
                bests = next || {};
                disarm();
                refresh();
                showcase();
                show(menu, true);
            },
            showLoading(info) { show(loading, false); if (loader) loader.open(info); focusFirst(cancelBtn); },
            progress(p, stage) { if (loader) loader.progress(p, stage); },
            /* info: { kicker, name, meta }; the race stays visible behind it. */
            showFlyin(info) {
                const leaving = !loading.hidden && !overlay.hidden;
                flyKicker.textContent = info.kicker;
                flyName.textContent = info.name;
                flyMeta.textContent = info.meta;
                show(flyin, false);
                if (leaving) this.fadeLoading();
            },
            /* The loading page fades over the first picture of the race. */
            fadeLoading() {
                if (reduced()) return;
                overlay.hidden = false;
                loading.hidden = false;
                loading.classList.add('is-leaving');
                leaveTimer = window.setTimeout(() => { loading.hidden = true; loading.classList.remove('is-leaving'); if (flyin.hidden && root.dataset.view === 'play') overlay.hidden = true; }, 520);
            },
            showPause() { show(pause, false); focusFirst(resumeBtn); },
            showResults(result, info) {
                info = info || {};
                buildResults(result, info);
                show(results, true);
                if (!reduced() && info.stage) { curtain.classList.remove('is-on'); void curtain.offsetWidth; curtain.classList.add('is-on'); }
                if (celebration) {
                    const place = result.dnf || !info.field || info.field < 2 ? 0 : result.position;
                    celebration.start({
                        podium: place >= 1 && place <= 3 || result.medal === 'gold' || !!info.record,
                        reduced: reduced()
                    });
                }
                const said = resultBody.dataset.say || '';
                window.setTimeout(() => { if (!results.hidden) announce.textContent = said; }, 150);
                focusFirst(resultButtons.firstChild);
            },
            hide() {
                const leaving = !loading.hidden && !overlay.hidden && !loading.classList.contains('is-leaving');
                if (!leaving) show(null, false);
                overlay.hidden = true; touch.hidden = false; root.classList.remove('is-rail'); root.dataset.view = 'play';
                if (leaving) this.fadeLoading();
            },
            setFallback(on) { fallbackNote.hidden = !on; },
            setBests(next) { bests = next || {}; refresh(); },
            destroy() { stopReveal(); window.clearTimeout(leaveTimer); if (celebration) celebration.dispose(); if (pad) pad.stop(); trackCamera?.reset(); disarm(); overlay.remove(); touch.remove(); root.classList.remove('is-rail'); }
        };
    };
})();

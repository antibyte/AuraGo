// Overlays that belong to a way of seeing: telescope, hover-pack read-out, tour card, walking aids (keys hint and
// movement pad), messages and the photo bar.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};

    const MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
    const WALKED_KEY = 'aurago.desktop.sysworld.walked', PAD_KEY = 'aurago.desktop.sysworld.pad';
    const HINT_MS = 7000, AFTER_STEP_MS = 1200;
    const stored = key => { try { return localStorage.getItem(key); } catch (_) { return null; } };
    const store = (key, value) => { try { localStorage.setItem(key, value); } catch (_) {} };

    // Walking aids. With a keyboard there is only a one-line hint, until the visitor has walked once. Touch, or the
    // switch in the help popover, brings a pad of round buttons; `sw-touch` follows what the visitor really uses.
    function createWalk(inst, shell, btn) {
        const L = inst.L, root = inst.root, { el } = NS.hudKit;
        const hint = el('div', 'sw-walk-hint sw-glass', L('sysworld.city.street_help')); hint.hidden = true; shell.append(hint);
        let walking = false, flying = false, walked = stored(WALKED_KEY) === '1', timer = 0, gone = 0, pad = stored(PAD_KEY) === 'on';
        const clear = () => { clearTimeout(timer); clearTimeout(gone); };
        const drop = () => { clear(); hint.hidden = true; };
        const fade = () => { clear(); hint.classList.add('sw-gone'); gone = setTimeout(() => { hint.hidden = true; }, 450); };
        const moved = () => {
            if (!walking || flying || walked) return;
            walked = true; store(WALKED_KEY, '1');
            if (!hint.hidden) { clear(); timer = setTimeout(fade, AFTER_STEP_MS); }
        };

        // A pad button holds its key while pressed and must not take focus from the canvas: that blur clears every key.
        const held = new Set();
        const release = key => { if (held.delete(key)) inst.city?.moveKey(key,false); };
        const keyOf = new Map();
        const holdKey = (button, key) => {
            keyOf.set(button, key);
            button.addEventListener('pointerdown', e => { e.preventDefault();button.setPointerCapture(e.pointerId); held.add(key); inst.city?.moveKey(key,true); moved(); });
            button.addEventListener('mousedown',e=>e.preventDefault());
            ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => button.addEventListener(type, () => release(key)));
        };
        const move = el('div', 'sw-pad sw-pad-move'), climb = el('div', 'sw-pad sw-pad-flight');
        const text = (key, fallback) => { const value = L(key); return value && value !== key ? value : fallback; };
        for (const [key, label] of [['KeyW', '↑'], ['KeyA', '←'], ['KeyS', '↓'], ['KeyD', '→']]) {
            const button = btn(key, label, ''); button.setAttribute('aria-label', L('sysworld.city.move') + ' ' + label);
            holdKey(button, key); move.append(button);
        }
        // Hover-pack climb and descend (Space and C for the scene), shown by CSS only while flying.
        for (const [key, action, symbol, name] of [['Space', 'flight-up', '▲', 'sysworld.city.flight_up'], ['KeyC', 'flight-down', '▼', 'sysworld.city.flight_down']]) {
            const button = btn(action, symbol, ''), text = L(name); button.classList.add('sw-flight-key'); button.title = text; button.setAttribute('aria-label', text);
            holdKey(button, key); climb.append(button);
        }
        // On the boat the two climb buttons give way to boost (held) and the change of view.
        const climbKeys = [...climb.children];
        const boost = btn('boat-boost', '»', ''), sight = btn('boat-view', 'V', '');
        for (const [button, name] of [[boost, text('sysworld.hook.boost', 'Boost')], [sight, text('sysworld.hook.view', 'Change view')]]) {
            button.classList.add('sw-flight-key'); button.title = name; button.setAttribute('aria-label', name); button.hidden = true; climb.append(button);
        }
        holdKey(boost, 'ShiftLeft');
        sight.addEventListener('mousedown', e => e.preventDefault()); sight.addEventListener('click', () => inst.city?.toggleView());
        shell.append(move, climb);
        // Whatever hides a button (mode, flight, a panel, the switch) also lets go of its key.
        const watch = new ResizeObserver(entries => { for (const { target } of entries) if (!target.offsetWidth) release(keyOf.get(target)); });
        for (const button of keyOf.keys()) watch.observe(button);

        const touch = on => root.classList.toggle('sw-touch', on);
        touch(matchMedia('(pointer: coarse)').matches);
        root.classList.toggle('sw-pad-on', pad);
        const pointer = e => {
            if (e.pointerType === 'touch') touch(true);
            else if (e.pointerType === 'mouse' && e.target.classList?.contains('sysworld-gl')) touch(false);
        };
        const key = e => {
            if (e.ctrlKey || e.metaKey || e.altKey || !e.target.classList?.contains('sysworld-gl')) return;
            if (MOVE_KEYS.includes(e.code)) { touch(false); moved(); }
        };
        root.addEventListener('pointerdown', pointer, true); root.addEventListener('keydown', key, true);
        return {
            mode(value) {
                const now = value === 'street';
                if (now === walking) return;
                walking = now; drop();
                if (now && !walked) { hint.classList.remove('sw-gone'); hint.hidden = false; timer = setTimeout(fade, HINT_MS); }
            },
            flight(on) {
                if (on === flying) return; flying = on;
                if (on) drop();
                // The buttons vanish with the flight: a key still held then must not carry into the next one.
                else for (const key of ['Space', 'KeyC', 'ShiftLeft']) release(key);
            },
            boat(on) {
                for (const button of climbKeys) button.hidden = on;
                boost.hidden = sight.hidden = !on;
            },
            pad: () => pad,
            setPad(on) { pad = !!on; store(PAD_KEY, pad ? 'on' : 'off'); root.classList.toggle('sw-pad-on', pad); },
            dispose() {
                clear(); watch.disconnect(); for (const one of [...held]) release(one);
                root.removeEventListener('pointerdown', pointer, true); root.removeEventListener('keydown', key, true);
                root.classList.remove('sw-touch', 'sw-pad-on');
            },
        };
    }

    // `api`: {btn, stateText, format, entity(id)} from the HUD core.
    NS.createOverlays = function (inst, shell, api) {
        const L = inst.L, root = inst.root, { el } = NS.hudKit, { btn, stateText, format, entity } = api;
        const firstRow = e => e?.rows?.find(r => r.value != null && r.value !== '');
        // Telescope view: lens, reticle and an AR tag for the district the reticle rests on.
        const scopeView = el('div', 'sw-scope'), scopeHead = el('div', 'sw-scope-head sw-glass'), scopeZoom = el('span'), scopeBearing = el('span');
        const scopeTag = el('div', 'sw-scope-tag sw-glass'), scopeTitle = el('strong'), scopeState = el('span', 'sw-scope-state'), scopeMetric = el('span', 'sw-muted'), scopeRange = el('span', 'sw-muted');
        scopeTitle.setAttribute('aria-live', 'polite'); scopeHead.append(el('strong', '', L('sysworld.city.scope')), scopeZoom, scopeBearing);
        scopeTag.append(scopeTitle, scopeState, scopeMetric, scopeRange); scopeView.hidden = true;
        scopeView.append(el('div', 'sw-scope-lens'), el('div', 'sw-scope-reticle'), scopeHead, scopeTag, el('div', 'sw-scope-hint sw-glass', L('sysworld.city.scope_hint'))); shell.append(scopeView);
        // Hover-pack readout: altitude, speed, controls. Only the landing note is a live region, so the
        // fast-changing numbers never flood a screen reader; the panel never takes focus or pointer input.
        const flightView = el('div', 'sw-flight sw-glass'), flightState = el('span', 'sw-flight-state'), flightAltitude = el('strong'), flightSpeed = el('strong'), flightStats = el('div', 'sw-flight-stats');
        flightView.hidden = true; flightView.setAttribute('role', 'group'); flightView.setAttribute('aria-label', L('sysworld.city.flight_title')); flightState.setAttribute('role', 'status');
        for (const [key, value] of [['sysworld.city.flight_altitude', flightAltitude], ['sysworld.city.flight_speed', flightSpeed]]) {
            const stat = el('span', 'sw-flight-stat'); stat.append(el('span', 'sw-muted', L(key)), value); flightStats.append(stat);
        }
        const flightHint = el('div', 'sw-flight-hint', L('sysworld.city.flight_hint')); let flightTimer = 0;
        flightView.append(el('strong', 'sw-flight-title', L('sysworld.city.flight_title')), flightStats, flightState, flightHint); shell.append(flightView);
        // Tour lower third: station, district, state and one key figure.
        // The race boat shares the read-out: its own words, no altitude.
        const words = (key, fallback) => { const value = L(key); return value && value !== key ? value : fallback; };
        const flightTitle = flightView.querySelector('.sw-flight-title'), altitudeStat = flightStats.firstChild;
        let craft = '';
        function dress(kind) {
            if (kind === craft) return; craft = kind;
            const boat = kind === 'boat';
            flightTitle.textContent = boat ? words('sysworld.hook.boat_title', 'Race boat') : L('sysworld.city.flight_title');
            flightHint.textContent = boat ? words('sysworld.hook.boat_hint', 'W/S throttle, A/D steer, Shift boost, V view, E dock') : L('sysworld.city.flight_hint');
            flightView.setAttribute('aria-label', flightTitle.textContent);
            altitudeStat.hidden = boat; walk.boat(boat);
        }
        const tour = el('div', 'sw-tour sw-glass'), tourStep = el('div', 'sw-eyebrow'), tourTitle = el('strong', 'sw-tour-title'), tourMeta = el('div', 'sw-tour-meta');
        const tourState = el('span', 'sw-state'), tourMetric = el('span', 'sw-muted'); tourMeta.append(tourState, tourMetric); tour.append(tourStep, tourTitle, tourMeta); tour.hidden = true; shell.append(tour);

        const walk = createWalk(inst, shell, btn);

        const message = el('div', 'sw-message sw-glass'), messageText = el('span'); message.setAttribute('role', 'status'); message.hidden = true;
        const retry = btn('retry', L('sysworld.hud.retry'), ''), dismiss = btn('message-close', L('desktop.close'), 'close');
        dismiss.classList.add('sw-icon-only'); retry.addEventListener('click', () => inst.retry?.()); dismiss.addEventListener('click', () => { message.hidden = true; });
        message.append(messageText, retry, dismiss); shell.append(message);

        const photoBar = el('div', 'sw-photo-bar sw-glass'); photoBar.hidden = true;
        const save = btn('photo-save', L('sysworld.city.photo_save'), 'photo'); save.addEventListener('click', () => inst.savePhoto());
        const leave = btn('photo-exit', L('sysworld.city.photo_exit'), 'close'); leave.addEventListener('click', () => inst.setPhoto(false));
        photoBar.append(el('span', 'sw-muted', L('sysworld.city.photo_hint')), save, leave); shell.append(photoBar);

        return {
            walk, tour, photoBar, dispose() { clearTimeout(flightTimer); walk.dispose(); },
            message(text, canRetry) { messageText.textContent = text; retry.hidden = !canRetry; message.hidden = !text; },
            tourAt(id) {
                const index = NS.districts.findIndex(d => d[0] === id); if (index < 0) return;
                const e = entity(id), row = firstRow(e);
                tourStep.textContent = L('sysworld.city.tour') + ' · ' + inst.ctx.t('sysworld.city.tour_step', { index: index + 1, total: NS.districts.length });
                tourTitle.textContent = L(NS.districts[index][1]);
                tourState.textContent = e ? stateText(e) : ''; tourState.dataset.state = e ? (e.stale ? 'stale' : e.state) : 'unknown';
                tourMetric.textContent = row ? L(row.key) + ' ' + format(row.value, row.format) : '';
                if (!inst.reducedMotion()) tour.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.2,.7,.2,1)' });
            },
            scope(view) {
                const on = !!view; if (scopeView.hidden === on) { scopeView.hidden = !on; root.classList.toggle('sw-scoping', on); }
                if (!on) return;
                const d = NS.districts.find(d => d[0] === view.target), e = d && entity(d[0]), row = firstRow(e);
                scopeZoom.textContent = view.zoom.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '×'; scopeBearing.textContent = view.bearing + '°';
                const title = d ? L(d[1]) : L('sysworld.city.scope_idle'); if (scopeTitle.textContent !== title) scopeTitle.textContent = title;
                scopeTag.classList.toggle('sw-idle', !d); scopeState.hidden = !e; scopeState.textContent = e ? stateText(e) : ''; scopeState.dataset.state = e ? (e.stale ? 'stale' : e.state) : 'unknown';
                scopeMetric.textContent = row ? L(row.key) + ' ' + format(row.value, row.format) : ''; scopeRange.textContent = d && view.distance ? view.distance.toLocaleString() + ' m' : '';
            },
            // Hover pack: `{altitude m, speed km/h, landing}` while flying, null once the ride has ended.
            flight(state) {
                const on = !!state; if (flightView.hidden === on) {
                    flightView.hidden = !on; root.classList.toggle('sw-flying', on); clearTimeout(flightTimer); flightHint.classList.remove('sw-gone');
                    if (on) flightTimer = setTimeout(() => flightHint.classList.add('sw-gone'), HINT_MS);
                }
                walk.flight(on);
                dress(on && state.kind === 'boat' ? 'boat' : '');
                if (!on) return;
                const boat = state.kind === 'boat';
                // The visit itself knows how long its one line of keys is worth showing.
                if (boat) { clearTimeout(flightTimer); flightHint.classList.toggle('sw-gone', !state.hint); }
                const altitude = boat ? '' : state.altitude.toLocaleString() + ' m', speed = Math.round(state.speed).toLocaleString() + ' km/h';
                const note = boat ? (state.current ? words('sysworld.hook.current', 'Strong current: it carries you back') : '') : state.landing ? L('sysworld.city.flight_landing') : '';
                if (flightAltitude.textContent !== altitude) flightAltitude.textContent = altitude;
                if (flightSpeed.textContent !== speed) flightSpeed.textContent = speed;
                if (flightState.textContent !== note) flightState.textContent = note;
            },
        };
    };
})();

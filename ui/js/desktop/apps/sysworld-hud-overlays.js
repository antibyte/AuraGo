// Overlays that belong to a way of seeing: telescope, hover-pack read-out, tour card, street help,
// messages and the photo bar.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};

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
        flightView.append(el('strong', 'sw-flight-title', L('sysworld.city.flight_title')), flightState, flightStats, el('div', 'sw-flight-hint', L('sysworld.city.flight_hint'))); shell.append(flightView);
        // Tour lower third: station, district, state and one key figure.
        const tour = el('div', 'sw-tour sw-glass'), tourStep = el('div', 'sw-eyebrow'), tourTitle = el('strong', 'sw-tour-title'), tourMeta = el('div', 'sw-tour-meta');
        const tourState = el('span', 'sw-state'), tourMetric = el('span', 'sw-muted'); tourMeta.append(tourState, tourMetric); tour.append(tourStep, tourTitle, tourMeta); tour.hidden = true; shell.append(tour);

        const help = el('div', 'sw-street-help sw-glass'); help.hidden = true; help.append(el('span', '', L('sysworld.city.street_help')));
        const lock = btn('pointer-lock', L('sysworld.city.mouse_look'), 'compass'); lock.addEventListener('click', () => inst.city?.lockPointer()?.catch(() => {})); help.append(lock);
        const movement = el('div', 'sw-movement');
        // A pad button holds its key while pressed and must not take focus from the canvas: that blur clears every key.
        const holdKey = (button, key) => {
            button.addEventListener('pointerdown', e => { e.preventDefault();button.setPointerCapture(e.pointerId); inst.city?.moveKey(key,true); });
            button.addEventListener('mousedown',e=>e.preventDefault());
            ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(type => button.addEventListener(type, () => inst.city?.moveKey(key,false)));
        };
        for (const [key, label] of [['KeyW', '↑'], ['KeyA', '←'], ['KeyS', '↓'], ['KeyD', '→']]) {
            const button = btn(key, label, ''); button.setAttribute('aria-label', L('sysworld.city.move') + ' ' + label);
            holdKey(button, key); movement.append(button);
        }
        // Hover-pack climb and descend on the same pad (Space and C for the scene), shown by CSS only while flying.
        const flightKeys = [];
        for (const [key, action, symbol, name] of [['Space', 'flight-up', '▲', 'sysworld.city.flight_up'], ['KeyC', 'flight-down', '▼', 'sysworld.city.flight_down']]) {
            const button = btn(action, symbol, ''), text = L(name); button.classList.add('sw-flight-key'); button.title = text; button.setAttribute('aria-label', text);
            holdKey(button, key); movement.append(button); flightKeys.push(key);
        }
        help.append(movement); shell.append(help);

        const message = el('div', 'sw-message sw-glass'), messageText = el('span'); message.setAttribute('role', 'status'); message.hidden = true;
        const retry = btn('retry', L('sysworld.hud.retry'), ''), dismiss = btn('message-close', L('desktop.close'), 'close');
        dismiss.classList.add('sw-icon-only'); retry.addEventListener('click', () => inst.retry?.()); dismiss.addEventListener('click', () => { message.hidden = true; });
        message.append(messageText, retry, dismiss); shell.append(message);

        const photoBar = el('div', 'sw-photo-bar sw-glass'); photoBar.hidden = true;
        const save = btn('photo-save', L('sysworld.city.photo_save'), 'photo'); save.addEventListener('click', () => inst.savePhoto());
        const leave = btn('photo-exit', L('sysworld.city.photo_exit'), 'close'); leave.addEventListener('click', () => inst.setPhoto(false));
        photoBar.append(el('span', 'sw-muted', L('sysworld.city.photo_hint')), save, leave); shell.append(photoBar);

        return {
            help, tour, photoBar,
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
                const on = !!state; if (flightView.hidden === on) { flightView.hidden = !on; root.classList.toggle('sw-flying', on); }
                // The buttons vanish with the flight: a key still held then must not carry into the next one.
                if (!on) { for (const key of flightKeys) inst.city?.moveKey(key, false); return; }
                const altitude = state.altitude.toLocaleString() + ' m', speed = state.speed.toLocaleString() + ' km/h', note = state.landing ? L('sysworld.city.flight_landing') : '';
                if (flightAltitude.textContent !== altitude) flightAltitude.textContent = altitude;
                if (flightSpeed.textContent !== speed) flightSpeed.textContent = speed;
                if (flightState.textContent !== note) flightState.textContent = note;
            },
        };
    };
})();

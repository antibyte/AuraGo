/* StarTrader hud-actions: the flight bar at the bottom of the flight view: one big button with the next step and six small ones. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // The bar works for the mouse, for touch (the big button only) and shows the keys for the keyboard. The big button does what ST.nextStep says; the
    // Enter key runs the same action. In a fight and at a rock it works while it is held (ST.flowSpaceActions, helm).
    const P = 'startrader.bar.';
    const STEP_MS = 100;
    const LOW = 460;            // a phone held sideways
    const PLACE_MS = 1000;
    const EYE_MS = 250;         // a label younger than this has not been read yet: a press means the one before
    const SPEAK_MS = 2000;
    const HELD = { fight: 1, mine: 1 };
    const WIDE = 1180;          // layout px of the HUD: below it the big button gets a row of its own

    // [button, action, binding of the key cap]
    const SMALL = [
        ['map', 'map', 'map'], ['target', 'target_nearest', 'target_nearest'], ['hail', 'hail', 'hail'],
        ['sos', 'sos', 'sos'], ['view', 'view', 'view'], ['pause', 'pause', 'pause']
    ];

    // Line drawings on a field of 24 by 24, stroked in the colour of the text.
    const ICONS = {
        map: 'M3 6.5l6-2.5 6 2.5 6-2.5v13.5l-6 2.5-6-2.5-6 2.5z M9 4v13.5 M15 6.5v13.5',
        target: 'M12 5.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13z M12 2v5.5 M12 16.5v5.5 M2 12h5.5 M16.5 12h5.5',
        hail: 'M4 4.5h16v11.5h-8.5l-4.5 4v-4h-3z M8 8.5h8 M8 12h5',
        sos: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6z M5.7 5.7l3.6 3.6 M14.7 14.7l3.6 3.6 M18.3 5.7l-3.6 3.6 M9.3 14.7l-3.6 3.6',
        view: 'M12 2.8l8 4.6v9.2l-8 4.6-8-4.6v-9.2z M4 7.4l8 4.6 8-4.6 M12 12v9.2',
        pause: 'M8.5 5v14 M15.5 5v14',
        pulse: 'M12 2l8.5 3.5v5.5c0 5-4 9-8.5 11-4.5-2-8.5-6-8.5-11V5.5z M2 12h6l2-4 3 8 2-4h7',
        assist: 'M3.5 8.5v-5h5 M15.5 3.5h5v5 M20.5 15.5v5h-5 M8.5 20.5h-5v-5 M12 8.4a3.6 3.6 0 1 0 0 7.2 3.6 3.6 0 0 0 0-7.2z M12 11.9v.2',
        fly: 'M3 12.5l18-8.5-6.5 17-3.5-6.5z M11 14.5l10-10.5',
        land: 'M12 3v11.5 M7 10l5 5 5-5 M3.5 20h17',
        jump: 'M3.5 6l6 6-6 6 M10 6l6 6-6 6 M20.5 5v14',
        crate: 'M4 6h16v13.5h-16z M4 10h16 M4 15.5h16 M9 10v5.5 M15 10v5.5',
        mine: 'M4 20.5l10-10 M8 4.5c6-1 12.5 5.5 11.5 11.5 M12.2 8.3l3.5 3.5',
        fight: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M12 1.8v6 M12 16.2v6 M1.8 12h6 M16.2 12h6 M12 11.9v.2',
        signal: 'M12 12.5v8.5 M9 21h6 M8.6 9.1a4.8 4.8 0 0 1 6.8 0 M5.4 5.9a9.3 9.3 0 0 1 13.2 0 M12 11.9v.2',
        clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18z M12 7v5.2l3.6 2.2',
        fuel: 'M12 2.8c4 4.8 6.2 7.9 6.2 11.2a6.2 6.2 0 0 1-12.4 0c0-3.3 2.2-6.4 6.2-11.2z M9 14.2a3 3 0 0 0 2.6 3'
    };
    const ICON_OF = { hail: 'hail', truce: 'hail', fight: 'fight', sweep: 'crate', dock: 'land', mine: 'mine', jump: 'jump', autopilot: 'fly', map: 'map', sos: 'sos', none: 'clock' };

    function iconFor(step) {
        const name = step.key.slice('startrader.next.'.length);
        if (name === 'fuel') return 'fuel';
        if (name === 'signal') return 'signal';
        if (name === 'wait' || name === 'auto') return 'fly';
        return ICON_OF[step.action] || 'fly';
    }

    // The second line of the big button: where to, or how. { key, params } | text | ''.
    function detailOf(step) {
        if (step.params.name) return step.params.name;
        if (HELD[step.action]) return { key: P + 'hint_hold', params: {} };
        if (step.id === 'collect') return { key: P + 'hint_near', params: { n: step.params.n || 1 } };
        if (step.action === 'map') return { key: P + 'hint_map', params: {} };
        if (step.id === 'answer') return { key: P + (step.key === 'startrader.next.signal' ? 'hint_signal' : 'hint_call'), params: {} };
        if (step.id === 'sos') return { key: P + 'hint_sos', params: {} };
        if (step.id === 'truce') return { key: P + 'hint_truce', params: step.params };
        return step.key === 'startrader.next.stunned' ? { key: P + 'hint_soon', params: {} } : '';
    }

    // How far a waiting step or the work on a rock has come, 0 to 1.
    function progressOf(sim, step) {
        const C = (ST.sim && ST.sim.C) || {};
        const p = sim.ents[0];
        if (sim.travel) return sim.travel.total > 0 ? sim.travel.t / sim.travel.total : 0;
        if (sim.jump) return (sim.jump.charge || 0) / (C.JUMP_CHARGE || 3);
        if (p && p.flags && p.flags.docking) return (p.flags.docking.t || 0) / (C.DOCK_TIME || 3);
        if (step && step.action === 'mine' && sim.rockTarget && sim.field) {
            const k = sim.field.rocks.find((r) => r.id === sim.rockTarget);
            return k && k.maxHp > 0 ? 1 - k.hp / k.maxHp : 0;
        }
        return 0;
    }

    function create(o) {
        const el = o.el;
        const t = o.t;
        const text = (ref) => (ref ? (typeof ref === 'string' ? ref : o.text(ref)) : '');
        const own = new AbortController();
        const sig = own.signal;
        const host = o.host;

        const now = () => (root.performance && root.performance.now ? root.performance.now() : 0);

        // ---- parts ----

        function keyLabel(action) {
            const B = (ST.input && ST.input.BINDINGS) || {};
            const code = (B[action] && B[action][0]) || '';
            let r = code;
            try {
                if (ST.screens && ST.screens.help && ST.screens.help.keyLabel) r = ST.screens.help.keyLabel(code);
            } catch (e) {
                r = code;
            }
            r = String(r == null ? '' : r).replace(/^(?:Key|Digit)(?=\w$)/, '');
            if (r.indexOf('startrader.') !== 0) return r;
            const cut = r.indexOf('|');
            return cut < 0 ? t(r) : t(r.slice(0, cut)) + ' ' + r.slice(cut + 1);
        }

        function icon(name) {
            const c = el('canvas', { className: 'stt-actbar-icon', attrs: { 'aria-hidden': 'true' } });
            c._name = name;
            return c;
        }

        const label = el('span', { className: 'stt-actbar-label' });
        const detail = el('span', { className: 'stt-actbar-detail' });
        const nextIcon = icon('fly');
        const nextCap = el('kbd', { className: 'stt-hotkey stt-actbar-cap', text: keyLabel('next_step'), attrs: { 'aria-hidden': 'true' } });
        const fillEl = el('i', { className: 'stt-actbar-fill', attrs: { 'aria-hidden': 'true' } });
        const next = el('button', { className: 'stt-actbar-next', attrs: { type: 'button', 'aria-keyshortcuts': 'Enter' } }, [
            fillEl, nextIcon, el('span', { className: 'stt-actbar-words' }, [label, detail]), nextCap
        ]);
        const group = el('div', { className: 'stt-actbar-small' });
        const small = {};
        SMALL.forEach((row) => {
            const b = el('button', {
                className: 'stt-actbar-btn', attrs: { type: 'button', 'aria-label': t(P + row[0]), 'aria-keyshortcuts': row[0] === 'pause' ? 'Escape' : keyLabel(row[2]) }, data: { action: row[1] }
            }, [
                icon(row[0]), el('span', { className: 'stt-actbar-word', text: t(P + 'short_' + row[0]), attrs: { 'aria-hidden': 'true' } }),
                el('kbd', { className: 'stt-actbar-key', text: keyLabel(row[2]), attrs: { 'aria-hidden': 'true' } })
            ]);
            small[row[0]] = { node: b, icon: b.children[0], word: b.children[1], cap: b.children[2], key: keyLabel(row[2]), id: row[0], action: row[1], state: '' };
            group.appendChild(b);
        });
        const live = el('span', { className: 'stt-actbar-live', attrs: { 'aria-live': 'polite' } });
        const bar = el('div', { className: 'stt-actbar', attrs: { role: 'toolbar', 'aria-label': t(P + 'title') }, data: { tone: 'normal', rows: '1' } }, [next, group, live]);
        const tip = el('div', { className: 'stt-actbar-tip', attrs: { role: 'tooltip' } }, [
            el('strong', { className: 'stt-actbar-tip-name' }, [el('span', {}), el('kbd', { className: 'stt-hotkey' })]), el('span', { className: 'stt-actbar-tip-text' })
        ]);
        bar.hidden = true;
        tip.hidden = true;
        host.appendChild(bar);
        host.appendChild(tip);

        // ---- drawings: sharp at every text size and screen ----

        let inkScale = 0;
        function draw(c, force) {
            if (typeof root.Path2D !== 'function' || typeof c.getContext !== 'function') return;
            const px = c.clientWidth || 22;
            const style = root.getComputedStyle ? root.getComputedStyle(c) : null;
            const ink = (style && style.color) || '#f4e6c8';
            const stamp = c._name + ink + px + '/' + inkScale;
            if (!force && c._stamp === stamp) return;
            c._stamp = stamp;
            const size = Math.max(8, Math.round(px * inkScale));
            c.width = size;
            c.height = size;
            const g = c.getContext('2d');
            if (!g) return;
            g.scale(size / 24, size / 24);
            g.strokeStyle = ink;
            g.lineWidth = c._name === 'pause' ? 3.2 : 2;
            g.lineCap = 'round';
            g.lineJoin = 'round';
            g.stroke(new root.Path2D(ICONS[c._name] || ICONS.fly));
        }

        function drawAll(force) {
            const zoom = host.clientWidth > 0 && host.getBoundingClientRect ? host.getBoundingClientRect().width / host.clientWidth : 1;
            const k = Math.max(1, Math.min(4, (Number(root.devicePixelRatio) || 1) * (zoom > 0 ? zoom : 1)));
            if (Math.abs(k - inkScale) > 0.01) inkScale = k;
            draw(nextIcon, force);
            SMALL.forEach((row) => draw(small[row[0]].icon, force));
        }

        function fit() {
            const w = host.clientWidth || 0;
            const rows = w > 0 && w < WIDE ? '2' : '1';
            if (bar.dataset.rows !== rows) bar.dataset.rows = rows;
            bar.classList.toggle('stt-is-low', host.clientHeight > 0 && host.clientHeight < LOW);
            if (bar.hidden) return;
            drawAll(false);
            place();
        }

        // The bar stands in the middle; in a narrow window it moves aside for the radar and the gauges, and where there is no room beside them, above.
        let shift = 0;
        let lift = 0;
        let placedAt = -1e9;
        function place() {
            placedAt = now();
            const dash = typeof host.querySelector === 'function' ? host.querySelector('.stt-hud-dash') : null;
            const W = host.clientWidth || 0;
            if (!dash || !W || !bar.offsetWidth) return;
            const w = bar.offsetWidth;
            // the row of the dash is as wide as the HUD: what counts is where its last panel ends
            const h = host.getBoundingClientRect();
            const k = h.width > 0 ? W / h.width : 1;
            const right = Array.from(dash.children).reduce((m, n) => Math.max(m, (n.getBoundingClientRect().right - h.left) * k), 0) + 10;
            const over = right - (W - w) / 2;
            const room = W - w - 8 >= right;
            const x = over > 0 && room ? Math.ceil(over) : 0;
            const y = over > 0 && !room ? dash.offsetHeight + 10 : 0;
            if (x === shift && y === lift) return;
            shift = x;
            lift = y;
            bar.style.setProperty('--stt-act-x', x + 'px');
            bar.style.setProperty('--stt-act-y', -y + 'px');
        }
        let watch = null;
        if (typeof root.ResizeObserver === 'function') {
            watch = new root.ResizeObserver(() => { if (!disposed) fit(); });
            watch.observe(host);
        }

        // ---- the step on the button ----

        let disposed = false;
        let shown = null;
        let before = null;
        let changedAt = -1e9;
        let askedAt = -1e9;
        let spokeAt = -1e9;
        let spoken = '';
        let fill = -1;
        let holding = false;
        let working = false;

        // What the player has read on the button, for ST.flowSpaceActions: the step before while the new label is only just there.
        function seen() {
            return before && now() - changedAt < EYE_MS ? before : shown;
        }

        function put(node, s) {
            if (node.textContent !== s) node.textContent = s;
        }

        function write(step) {
            const words = t(step.key);
            const more = text(detailOf(step));
            put(label, words);
            put(detail, more);
            detail.hidden = !more;
            next.setAttribute('aria-label', o.fill(P + 'next', { step: more ? words + ', ' + more : words }));
            next.setAttribute('aria-disabled', step.action === 'none' ? 'true' : 'false');
            nextCap.hidden = step.action === 'none';
            bar.dataset.tone = step.tone;
            bar.classList.toggle('stt-is-idle', step.action === 'none');
            nextIcon._name = iconFor(step);
            host.dataset.next = step.id;
        }

        function speak(step, at) {
            if (step.key === spoken || at - spokeAt < SPEAK_MS) return;
            spoken = step.key;
            // the landing prompt of the HUD speaks for itself
            if (step.action === 'dock') return;
            spokeAt = at;
            put(live, next.getAttribute('aria-label'));
        }

        function same(a, b) {
            return !!a && !!b && a.key === b.key && a.action === b.action && a.tone === b.tone && a.targetId === b.targetId && text(detailOf(a)) === text(detailOf(b));
        }

        function setStep(step, at) {
            if (same(step, shown)) return false;
            if (!shown || step.action !== shown.action || step.id !== shown.id) {
                before = shown;
                changedAt = at;
            }
            shown = step;
            write(step);
            return true;
        }

        function setFill(v) {
            const k = v > 0 ? Math.min(1, v) : 0;
            if (Math.abs(k - fill) < 0.004 && (k > 0) === (fill > 0)) return;
            fill = k;
            fillEl.style.transform = 'scaleX(' + k.toFixed(3) + ')';
        }

        // ---- the small buttons: what they can do right now ----

        function dress(b, id, off, on) {
            const state = id + (off ? 'x' : '') + (on === undefined ? '' : (on ? '+' : '-'));
            if (b.state === state) return false;
            b.state = state;
            if (b.id !== id) {
                b.id = id;
                b.icon._name = id;
                b.node.setAttribute('aria-label', t(P + id));
                put(b.word, t(P + 'short_' + id));
            }
            // the aim assist has no key: the corner says whether it is on
            put(b.cap, id === 'assist' ? t(P + (on ? 'on' : 'off')) : b.key);
            b.node.setAttribute('aria-disabled', off ? 'true' : 'false');
            if (on === undefined) b.node.removeAttribute('aria-pressed');
            else b.node.setAttribute('aria-pressed', on ? 'true' : 'false');
            b.node.classList.toggle('stt-is-on', on === true);
            return true;
        }

        let freeCloak = false; // the lantern of the abbot: a cloak that costs nothing
        function dressAll(sim, world, step) {
            freeCloak = !!sim.ents[0].stats && sim.ents[0].stats.cloakEnergy === 0;
            const target = sim.target || sim.rockTarget;
            const full = !(sim.hail || world.player.ship.fuel < ((sim.ents[0].stats && sim.ents[0].stats.fuel) || 0) * 0.5);
            let changed = dress(small.map, 'map', false);
            changed = dress(small.target, 'target', false) || changed;
            const incoming = (sim.hail && sim.hail.state === 'incoming') || (sim.signal && sim.signal.state === 'ready');
            changed = dress(small.hail, 'hail', !sim.target && !incoming) || changed;
            // A distress call is unavailable in combat. Use its spot for the timed defence.
            const defend = (step.id === 'fight' || sim.alert >= 0.6) && ST.simWeapons && ST.simWeapons.pulseState;
            const slot = small.sos;
            const id = defend ? 'pulse' : 'sos';
            const layer = host.parentNode;
            const touch = layer && layer.querySelector && layer.querySelector('.stt-touch:not([hidden]) [data-action="pulse"]');
            const state = (defend || touch) && ST.simWeapons && ST.simWeapons.pulseState ? ST.simWeapons.pulseState(sim) : null;
            if (touch && state) {
                put(touch, state.left > 0 ? Math.ceil(state.left) + 's' : t('startrader.input.pulse'));
                touch.setAttribute('aria-disabled', state.ok ? 'false' : 'true');
            }
            if (slot.action !== id) {
                slot.action = id;
                slot.node.dataset.action = id;
                slot.key = keyLabel(id);
                slot.node.setAttribute('aria-keyshortcuts', slot.key);
                if (tipFor === slot.node) hideTip();
            }
            changed = dress(slot, id, defend ? !state.ok : full) || changed;
            if (defend) put(slot.cap, state.left > 0 ? Math.ceil(state.left) + 's' : slot.key);
            // in a fight nobody changes the view: its place belongs to the aim assist, so the bar keeps its width
            changed = (step.id === 'fight' ? dress(small.view, 'assist', false, o.assist()) : dress(small.view, 'view', false)) || changed;
            changed = dress(small.pause, 'pause', false) || changed;
            small.target.action = !target ? 'target_nearest' : (step.id === 'fight' ? 'target_next' : 'target_cycle');
            return changed;
        }

        function pressSmall(b) {
            if (b.id === 'assist') {
                const on = !o.assist();
                o.setSetting('aimAssist', on ? 'on' : 'off');
                if (o.sfx) o.sfx.play('click');
                b.state = '';
                showTip(b.node, 'assist');
                return;
            }
            o.onAction(b.action);
        }

        // ---- pressing the big button ----

        let downStep = null;
        let ran = false;

        function letGo() {
            if (!holding) return;
            holding = false;
            next.classList.remove('stt-is-held');
            if (o.actions && o.actions.holdStep) o.actions.holdStep(false);
        }

        next.addEventListener('pointerdown', (ev) => {
            if (ev.button !== 0) return;
            downStep = seen();
            ran = false;
            if (!downStep || !HELD[downStep.action]) return;
            // these two begin with the press and last as long as it does
            ran = true;
            holding = true;
            next.classList.add('stt-is-held');
            try {
                next.setPointerCapture(ev.pointerId);
            } catch (e) { /* capture is a convenience only */ }
            if (o.actions && o.actions.holdStep) o.actions.holdStep(true);
            o.onAction('next_step');
        }, { signal: sig });
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach((n) => next.addEventListener(n, letGo, { signal: sig }));
        next.addEventListener('contextmenu', (ev) => ev.preventDefault(), { signal: sig });

        next.addEventListener('click', (ev) => {
            ev.preventDefault();
            const at = downStep;
            downStep = null;
            if (typeof next.blur === 'function') next.blur();
            if (ran) {
                ran = false;
                return;
            }
            // the label changed between the press and the release
            const is = seen();
            if (at && is && (at.action !== is.action || at.id !== is.id)) return;
            o.onAction('next_step');
        }, { signal: sig });

        SMALL.forEach((row) => {
            const b = small[row[0]];
            b.node.addEventListener('click', (ev) => {
                ev.preventDefault();
                pressSmall(b);
                if (typeof b.node.blur === 'function') b.node.blur();
            }, { signal: sig });
        });

        // ---- the explanations: of the small buttons and of the status chips at the top right ----

        let tipFor = null;
        function hideTip() {
            tipFor = null;
            tip.hidden = true;
        }

        function showTip(node, id) {
            const flag = node.getAttribute('data-flag');
            const words = flag ? '' : t(P + id);
            const more = flag ? t(P + 'flag_' + flag + (flag === 'cloak' && freeCloak ? '_free' : '')) : t(P + 'tip_' + id + (id === 'assist' ? (o.assist() ? '_on' : '_off') : ''));
            tipFor = node;
            const key = flag || id === 'assist' ? '' : id === 'pulse' ? keyLabel(id) : small[id].key;
            put(tip.children[0].children[0], words);
            put(tip.children[0].children[1], key);
            tip.children[0].children[1].hidden = !key;
            put(tip.children[1], more);
            tip.children[0].hidden = !words;
            tip.hidden = false;
            const h = host.getBoundingClientRect();
            const k = h.width > 0 ? host.clientWidth / h.width : 1;
            const r = node.getBoundingClientRect();
            const w = tip.offsetWidth;
            const x = Math.max(8, Math.min(host.clientWidth - w - 8, ((r.left + r.right) / 2 - h.left) * k - w / 2));
            const y = flag ? (r.bottom - h.top) * k + 8 : (r.top - h.top) * k - tip.offsetHeight - 10;
            tip.style.left = Math.round(x) + 'px';
            tip.style.top = Math.round(y) + 'px';
        }

        function tipNode(ev) {
            const n = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('.stt-actbar-btn, [data-flag]') : null;
            return n && host.contains(n) ? n : null;
        }

        function tipId(n) {
            const row = SMALL.find((r) => small[r[0]].node === n);
            return row ? small[row[0]].id : '';
        }

        host.addEventListener('pointerover', (ev) => {
            const n = ev.pointerType === 'touch' ? null : tipNode(ev);
            if (n) showTip(n, tipId(n));
            else if (tipFor) hideTip();
        }, { signal: sig });
        host.addEventListener('pointerout', (ev) => { if (tipFor && !(ev.relatedTarget && tipFor.contains(ev.relatedTarget))) hideTip(); }, { signal: sig });
        group.addEventListener('focusin', (ev) => {
            const n = tipNode(ev);
            if (n && typeof n.matches === 'function' && n.matches(':focus-visible')) showTip(n, tipId(n));
        }, { signal: sig });
        group.addEventListener('focusout', hideTip, { signal: sig });

        // ---- once per frame ----

        function setHidden(on) {
            if (bar.hidden === on) return;
            bar.hidden = on;
            if (!on) {
                askedAt = -1e9;
                return;
            }
            letGo();
            hideTip();
            downStep = null;
            before = null;
            delete host.dataset.next;
        }

        function update(sim, world, frame) {
            if (disposed) return;
            const v = (frame && frame.view) || {};
            const on = !!sim && !!world && !!ST.nextStep && !sim.end && v.state === 'space' && !v.overlay;
            const came = on && bar.hidden;
            setHidden(!on);
            if (!on) return;
            if (o.actions && o.actions.tend) o.actions.tend();
            const at = now();
            if (at - askedAt >= STEP_MS) {
                askedAt = at;
                let changed = setStep(ST.nextStep.now(world, sim), at);
                changed = dressAll(sim, world, shown) || changed;
                if (came) fit();
                if (changed || came) drawAll(false);
                if (at - placedAt > PLACE_MS) place();
                speak(shown, at);
            }
            setFill(progressOf(sim, shown));
            const busy = !!(o.actions && o.actions.working && o.actions.working());
            if (busy !== working) {
                working = busy;
                next.classList.toggle('stt-is-on', busy);
            }
        }

        function dispose() {
            if (disposed) return;
            letGo();
            disposed = true;
            own.abort();
            if (watch) watch.disconnect();
            [bar, tip].forEach((n) => { if (n.parentNode) n.parentNode.removeChild(n); });
            delete host.dataset.next;
        }

        if (o.signal) {
            if (o.signal.aborted) dispose();
            else o.signal.addEventListener('abort', dispose, { once: true, signal: sig });
        }

        return { root: bar, update: update, seen: seen, dispose: dispose };
    }

    ST.hudActions = { create: create, detailOf: detailOf, progressOf: progressOf, ICONS: ICONS };
})(typeof window !== 'undefined' ? window : globalThis);

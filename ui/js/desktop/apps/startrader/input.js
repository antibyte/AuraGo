/* StarTrader input: keyboard, mouse aim, gamepad and touch overlay merged into one continuous Input plus edge actions. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const ACTIONS = ['target_next', 'target_nearest', 'target_cycle', 'hail', 'dock', 'jump', 'autopilot', 'cruise', 'map',
        'view', 'board', 'pause', 'warp', 'zoom_in', 'zoom_out', 'status', 'help', 'cloak', 'pulse', 'sos', 'next_step'];
    const BINDINGS = {
        target_next: ['KeyR'], target_nearest: ['KeyT'], target_cycle: ['Tab'], hail: ['KeyH'], dock: ['KeyL'],
        jump: ['KeyJ'], autopilot: ['KeyP'], cruise: ['KeyC'], map: ['KeyM'], view: ['KeyV'], board: ['KeyB'],
        pause: ['Escape'], warp: ['KeyX'], zoom_in: ['Equal', 'NumpadAdd'], zoom_out: ['Minus', 'NumpadSubtract'],
        status: ['KeyI'], help: ['F1'], cloak: ['KeyK'], pulse: ['KeyQ'], sos: ['KeyG'],
        next_step: ['Enter', 'NumpadEnter']
    };
    const CONTINUOUS = {
        thrust_up: ['KeyW', 'ArrowUp'], thrust_down: ['KeyS', 'ArrowDown'], turn_left: ['KeyA', 'ArrowLeft'],
        turn_right: ['KeyD', 'ArrowRight'], fire: ['Space'], fire2: ['KeyF'], boost: ['ShiftLeft', 'ShiftRight']
    };
    // Standard-mapping gamepad buttons that raise an edge action.
    const PAD_EDGES = {
        target_next: 5, target_nearest: 2, target_cycle: 4, hail: 3, dock: 13, jump: 15, autopilot: 12, cruise: 10,
        map: 8, view: 16, board: 14, pause: 9, warp: 11
    };
    // Touch buttons in layout groups; data-action values of the registry (target is tap / long press).
    const TOUCH_GROUPS = [
        { id: 'top', actions: ['pause', 'map', 'view', 'warp'] },
        { id: 'side', actions: ['hail', 'dock', 'jump', 'autopilot', 'cruise', 'board', 'sos', 'pulse'] },
        { id: 'fire', actions: ['target', 'fire2', 'fire'] }
    ];

    const PAD_DEAD = 0.18;
    const TOUCH_DEAD = 0.12;
    const TOUCH_R = 60;
    const LONG_PRESS_MS = 500;
    const AIM_IDLE_MS = 3000;
    const AIM_REACH = 600;
    const WHEEL_GAP_MS = 80;
    const TAP_MS = 200;
    const TAP_PX = 8;

    const ACTION_OF = {};
    Object.keys(BINDINGS).forEach((a) => BINDINGS[a].forEach((c) => { ACTION_OF[c] = a; }));
    const HELD_OF = {};
    Object.keys(CONTINUOUS).forEach((k) => CONTINUOUS[k].forEach((c) => { HELD_OF[c] = k; }));

    function clamp(v, lo, hi) {
        const u = ST.util && ST.util.clamp;
        if (u) return u(v, lo, hi);
        return v < lo ? lo : v > hi ? hi : v;
    }

    function nowMs() {
        const p = root.performance;
        return p && typeof p.now === 'function' ? p.now() : 0;
    }

    // DOM is built with the kit helper; a minimal createElement fallback keeps the overlay alive without the kit.
    function el(tag, props, children) {
        const kit = ST.kit;
        if (kit && typeof kit.el === 'function') return kit.el(tag, props, children);
        const node = root.document.createElement(tag);
        const p = props || {};
        if (p.className) node.className = p.className;
        if (p.text !== undefined && p.text !== null) node.textContent = String(p.text);
        if (p.attrs) Object.keys(p.attrs).forEach((k) => { if (p.attrs[k] !== null) node.setAttribute(k, String(p.attrs[k])); });
        if (p.data) {
            Object.keys(p.data).forEach((k) => node.setAttribute('data-' + k.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase()), String(p.data[k])));
        }
        if (children) (Array.isArray(children) ? children : [children]).forEach((c) => { if (c) node.appendChild(c); });
        return node;
    }

    function radial(x, y, dead) {
        const s = Math.hypot(x, y);
        if (s <= dead) return [0, 0];
        const k = Math.min(1, (s - dead) / (1 - dead)) / s;
        return [x * k, y * k];
    }

    function isEditable(target) {
        if (!target || typeof target !== 'object') return false;
        const tag = String(target.tagName || '').toLowerCase();
        if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
        if (target.isContentEditable === true) return true;
        try {
            return typeof target.closest === 'function' && !!target.closest('[contenteditable]');
        } catch (e) {
            return false;
        }
    }

    // A button that has the focus answers Enter and Space itself: whoever got there with the keyboard means that button.
    function isPressable(target) {
        if (!target || typeof target !== 'object') return false;
        try {
            const btn = typeof target.closest === 'function' ? target.closest('button, [role="button"], a[href]') : null;
            return !!btn && (typeof btn.getClientRects !== 'function' || btn.getClientRects().length > 0);
        } catch (e) {
            return false;
        }
    }

    function trigger(btn) {
        if (!btn) return 0;
        const v = typeof btn.value === 'number' ? btn.value : (btn.pressed ? 1 : 0);
        return v > 0.05 ? v : 0;
    }

    function down(btn) {
        return !!btn && (btn.pressed === true || (typeof btn.value === 'number' && btn.value > 0.5));
    }

    function create(opts) {
        const o = opts || {};
        const ac = new AbortController();
        const sig = ac.signal;
        const doc = root.document;
        const subs = new Map();
        const keys = new Set();
        let mode = 'off';
        let surface = null;
        let surfaceCtl = null;
        let disposed = false;
        let lent = null;       // see lend()
        let firing = false;    // the trigger as the player himself held it at the last read

        const mouse = { over: false, px: 0, py: 0, moved: -1e9, b0: false, b2: false, wheelAt: -1e9 };
        const pad = { index: -1, prev: [] };
        const touch = {
            seen: false, overlay: null, zone: null, stick: null, knob: null, pointer: null, cx: 0, cy: 0,
            thrust: 0, turn: 0, fire: false, fire2: false, held: new Map(), longTimer: null, longFired: false, at: 0
        };

        function isActive() {
            try {
                return !o.isActive || o.isActive() !== false;
            } catch (e) {
                return false;
            }
        }

        function controls() {
            try {
                const s = o.settings && o.settings();
                return s && s.controls;
            } catch (e) {
                return null;
            }
        }

        function emit(action, source, shift) {
            const ev = { action, source, shift: !!shift };
            const run = (set) => {
                if (!set) return;
                Array.from(set).forEach((fn) => {
                    try {
                        fn(ev);
                    } catch (err) {
                        if (root.console && root.console.warn) root.console.warn('StarTrader input listener failed', err);
                    }
                });
            };
            run(subs.get(action));
            run(subs.get('*'));
        }

        function clearTouch() {
            touch.pointer = null;
            touch.thrust = 0;
            touch.turn = 0;
            touch.fire = false;
            touch.fire2 = false;
            touch.held.clear();
            if (touch.longTimer) {
                root.clearTimeout(touch.longTimer);
                touch.longTimer = null;
            }
            touch.longFired = false;
            if (touch.stick) touch.stick.hidden = true;
            if (touch.knob) touch.knob.style.transform = 'translate(0px, 0px)';
        }

        function clearAll() {
            keys.clear();
            lent = null;
            firing = false;
            mouse.b0 = false;
            mouse.b2 = false;
            mouse.over = false;
            clearTouch();
        }

        // ---- keyboard ------------------------------------------------------------------------------------------
        function onKeyDown(ev) {
            if (disposed || mode === 'off' || !isActive() || (doc && doc.hidden)) return;
            if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
            if (isEditable(ev.target)) return;
            const code = ev.code;
            if (mode === 'menu') {
                if (code === 'Escape' || code === 'KeyM') {
                    ev.preventDefault();
                    if (!ev.repeat) emit(code === 'Escape' ? 'pause' : 'map', 'key', ev.shiftKey);
                }
                return;
            }
            const action = ACTION_OF[code];
            const held = HELD_OF[code];
            if (!action && !held) return;
            if ((action === 'next_step' || code === 'Space') && isPressable(ev.target)) return;
            if (action && !held && ev.repeat) return;
            ev.preventDefault();
            // the key of the next step counts as held too: holding it keeps up the fight, like holding the button
            if (held || action === 'next_step') keys.add(code);
            if (action && !ev.repeat) emit(action, 'key', ev.shiftKey);
        }

        function onKeyUp(ev) {
            keys.delete(ev.code);
        }

        function onVisibility() {
            if (doc && doc.hidden) clearAll();
        }

        // ---- mouse aim and wheel -------------------------------------------------------------------------------
        // Peace: a click on something in the picture belongs to the picking, not to the trigger.
        function pickWants(ev) {
            try {
                return typeof o.picks === 'function' && o.picks(ev) === true;
            } catch (e) {
                return false;
            }
        }

        function mouseOn() {
            return mode === 'flight' && !!surface && controls() === 'mouse';
        }

        function aimLive() {
            return mouseOn() && mouse.over && nowMs() - mouse.moved <= AIM_IDLE_MS;
        }

        function localPoint(ev) {
            const c = surface && surface.canvas;
            const r = c && typeof c.getBoundingClientRect === 'function' ? c.getBoundingClientRect() : { left: 0, top: 0 };
            mouse.px = ev.clientX - r.left;
            mouse.py = ev.clientY - r.top;
        }

        function bindSurface() {
            if (surfaceCtl) surfaceCtl.abort();
            surfaceCtl = null;
            mouse.over = false;
            mouse.b0 = false;
            mouse.b2 = false;
            if (!surface || !surface.canvas || typeof surface.canvas.addEventListener !== 'function') return;
            const c = surface.canvas;
            surfaceCtl = new AbortController();
            const opt = { signal: surfaceCtl.signal };
            c.addEventListener('pointermove', (ev) => {
                if (ev.pointerType === 'touch') return;
                localPoint(ev);
                mouse.over = true;
                mouse.moved = nowMs();
            }, opt);
            c.addEventListener('pointerenter', (ev) => {
                if (ev.pointerType === 'touch') return;
                localPoint(ev);
                mouse.over = true;
                mouse.moved = nowMs();
            }, opt);
            c.addEventListener('pointerleave', () => { mouse.over = false; }, opt);
            c.addEventListener('pointerdown', (ev) => {
                if (ev.pointerType === 'touch' || !mouseOn()) return;
                localPoint(ev);
                mouse.over = true;
                mouse.moved = nowMs();
                if (ev.button === 0 && pickWants(ev)) return;
                if (ev.button === 0) mouse.b0 = true;
                else if (ev.button === 2) mouse.b2 = true;
                else return;
                try {
                    if (typeof c.setPointerCapture === 'function') c.setPointerCapture(ev.pointerId);
                } catch (e) { /* capture is a convenience only */ }
                if (ev.preventDefault) ev.preventDefault();
            }, opt);
            const release = (ev) => {
                if (ev.button === 0 || ev.type !== 'pointerup') mouse.b0 = false;
                if (ev.button === 2 || ev.type !== 'pointerup') mouse.b2 = false;
            };
            c.addEventListener('pointerup', release, opt);
            c.addEventListener('pointercancel', release, opt);
            c.addEventListener('lostpointercapture', release, opt);
            c.addEventListener('contextmenu', (ev) => {
                if (aimLive() || mouseOn()) ev.preventDefault();
            }, { signal: surfaceCtl.signal });
            c.addEventListener('wheel', (ev) => {
                if (mode !== 'flight' || !isActive()) return;
                ev.preventDefault();
                const t = nowMs();
                if (t - mouse.wheelAt < WHEEL_GAP_MS) return;
                mouse.wheelAt = t;
                if (ev.deltaY < 0) emit('zoom_in', 'mouse', ev.shiftKey);
                else if (ev.deltaY > 0) emit('zoom_out', 'mouse', ev.shiftKey);
            }, { passive: false, signal: surfaceCtl.signal });
        }

        // ---- touch overlay -------------------------------------------------------------------------------------
        function label(key) {
            try {
                return o.t ? o.t('startrader.input.' + key) : key;
            } catch (e) {
                return key;
            }
        }

        function refreshOverlay() {
            if (!touch.overlay) return;
            touch.overlay.hidden = !(touch.seen && mode === 'flight');
        }

        function stickMove(ev) {
            const dx = (ev.clientX - touch.cx) * (touch.k || 1); // touch.k: layout px per visual px (the text size zooms the layer)
            const dy = (ev.clientY - touch.cy) * (touch.k || 1);
            const len = Math.hypot(dx, dy);
            const kx = len > TOUCH_R ? TOUCH_R / len : 1;
            if (touch.knob) touch.knob.style.transform = 'translate(' + (dx * kx).toFixed(1) + 'px, ' + (dy * kx).toFixed(1) + 'px)';
            const v = radial(dx * kx / TOUCH_R, dy * kx / TOUCH_R, TOUCH_DEAD);
            touch.turn = -v[0];
            touch.thrust = -v[1];
        }

        function buildButton(action) {
            const btn = el('button', {
                className: 'stt-touch-btn', text: label(action),
                attrs: { type: 'button', 'aria-label': label(action) }, data: { action }
            });
            const opt = { signal: sig };
            const heldKey = action === 'fire' ? 'fire' : action === 'fire2' ? 'fire2' : null;
            const press = (ev) => {
                if (mode !== 'flight' || !isActive()) return;
                ev.preventDefault();
                try {
                    if (typeof btn.setPointerCapture === 'function') btn.setPointerCapture(ev.pointerId);
                } catch (e) { /* capture is a convenience only */ }
                touch.held.set(ev.pointerId, action);
                if (heldKey) {
                    touch[heldKey] = true;
                } else if (action === 'target') {
                    touch.longFired = false;
                    if (touch.longTimer) root.clearTimeout(touch.longTimer);
                    touch.longTimer = root.setTimeout(() => {
                        touch.longTimer = null;
                        touch.longFired = true;
                        emit('target_cycle', 'touch', false);
                    }, LONG_PRESS_MS);
                } else {
                    emit(action, 'touch', false);
                }
            };
            const lift = (ev) => {
                if (!touch.held.has(ev.pointerId)) return;
                touch.held.delete(ev.pointerId);
                if (heldKey) {
                    touch[heldKey] = false;
                    touch.held.forEach((a) => { if (a === action) touch[heldKey] = true; });
                } else if (action === 'target' && touch.longTimer) {
                    root.clearTimeout(touch.longTimer);
                    touch.longTimer = null;
                    if (ev.type === 'pointerup') emit('target_nearest', 'touch', false);
                }
            };
            btn.addEventListener('pointerdown', press, opt);
            btn.addEventListener('pointerup', lift, opt);
            btn.addEventListener('pointercancel', lift, opt);
            btn.addEventListener('lostpointercapture', lift, opt);
            btn.addEventListener('contextmenu', (ev) => ev.preventDefault(), opt);
            return btn;
        }

        function buildOverlay(host) {
            const knob = el('div', { className: 'stt-touch-knob' });
            const stick = el('div', { className: 'stt-touch-stick', attrs: { 'aria-label': label('stick') } }, [knob]);
            stick.hidden = true;
            const zone = el('div', { className: 'stt-touch-zone' }, [stick]);
            const groups = TOUCH_GROUPS.map((g) => el('div', { className: 'stt-touch-group', data: { group: g.id } },
                g.actions.map(buildButton)));
            const overlay = el('div', { className: 'stt-touch', attrs: { role: 'group', 'aria-label': label('pad') } },
                [zone].concat(groups));
            overlay.hidden = true;
            touch.overlay = overlay;
            touch.zone = zone;
            touch.stick = stick;
            touch.knob = knob;
            const opt = { signal: sig };
            zone.addEventListener('pointerdown', (ev) => {
                if (mode !== 'flight' || !isActive() || touch.pointer !== null) return;
                ev.preventDefault();
                const r = typeof zone.getBoundingClientRect === 'function' ? zone.getBoundingClientRect() : { left: 0, top: 0, width: 0 };
                touch.pointer = ev.pointerId;
                touch.cx = ev.clientX;
                touch.cy = ev.clientY;
                touch.at = nowMs();
                touch.k = r.width > 0 && zone.clientWidth > 0 ? zone.clientWidth / r.width : 1;
                try {
                    if (typeof zone.setPointerCapture === 'function') zone.setPointerCapture(ev.pointerId);
                } catch (e) { /* capture is a convenience only */ }
                stick.style.left = ((ev.clientX - r.left) * touch.k) + 'px';
                stick.style.top = ((ev.clientY - r.top) * touch.k) + 'px';
                stick.hidden = false;
                knob.style.transform = 'translate(0px, 0px)';
                touch.thrust = 0;
                touch.turn = 0;
            }, opt);
            zone.addEventListener('pointermove', (ev) => {
                if (touch.pointer === ev.pointerId) stickMove(ev);
            }, opt);
            const end = (ev) => {
                if (touch.pointer !== ev.pointerId) return;
                touch.pointer = null;
                touch.thrust = 0;
                touch.turn = 0;
                stick.hidden = true;
                // a short tap that never became a steering move is a tap on the picture under the zone
                if (ev.type !== 'pointerup' || typeof o.onTap !== 'function' || nowMs() - touch.at > TAP_MS) return;
                if (Math.hypot(ev.clientX - touch.cx, ev.clientY - touch.cy) <= TAP_PX) o.onTap(ev.clientX, ev.clientY);
            };
            zone.addEventListener('pointerup', end, opt);
            zone.addEventListener('pointercancel', end, opt);
            zone.addEventListener('lostpointercapture', end, opt);
            zone.addEventListener('contextmenu', (ev) => ev.preventDefault(), opt);
            host.appendChild(overlay);
            // the first touch anywhere in the game brings the thumb buttons, also one on the picture beside the HUD
            const area = (typeof host.closest === 'function' && host.closest('.stt-app')) || host;
            area.addEventListener('pointerdown', (ev) => {
                if (ev.pointerType === 'touch' && !touch.seen) {
                    touch.seen = true;
                    refreshOverlay();
                }
            }, { capture: true, signal: sig });
            try {
                if (typeof root.matchMedia === 'function' && root.matchMedia('(any-pointer: coarse)').matches) touch.seen = true;
            } catch (e) { /* media query is optional */ }
            refreshOverlay();
        }

        // ---- gamepad -------------------------------------------------------------------------------------------
        function pickPad() {
            const nav = root.navigator;
            if (!nav || typeof nav.getGamepads !== 'function') return null;
            let list = null;
            try {
                list = nav.getGamepads();
            } catch (e) {
                return null;
            }
            if (!list) return null;
            let first = null;
            for (let i = 0; i < list.length; i++) {
                const p = list[i];
                if (!p || p.connected === false) continue;
                if (p.mapping === 'standard') return p;
                if (!first) first = p;
            }
            return first;
        }

        function readPad() {
            const p = pickPad();
            if (!p) {
                pad.index = -1;
                return { thrust: 0, turn: 0, fire: false, fire2: false, aim: null };
            }
            const b = p.buttons || [];
            const ax = p.axes || [];
            const cur = [];
            for (let i = 0; i < 18; i++) cur.push(down(b[i]));
            if (pad.index !== p.index) {
                pad.index = p.index;
                pad.prev = cur.slice();
            }
            Object.keys(PAD_EDGES).forEach((action) => {
                const i = PAD_EDGES[action];
                if (cur[i] && !pad.prev[i]) emit(action === 'warp' && cur[6] ? 'pulse' : action, 'pad', false);
            });
            pad.prev = cur;
            const l = radial(ax[0] || 0, ax[1] || 0, PAD_DEAD);
            const thrust = Math.max(-l[1], trigger(b[7])) - trigger(b[6]);
            let aim = null;
            if (mouseOn()) {
                const rx = ax[2] || 0;
                const ry = ax[3] || 0;
                const m = Math.hypot(rx, ry);
                if (m > 0.5) aim = { x: rx / m, y: -ry / m };
            }
            return { thrust, turn: -l[0], fire: cur[0], fire2: cur[1], aim };
        }

        // ---- public control ------------------------------------------------------------------------------------
        function read() {
            const out = { thrust: 0, turn: 0, fire: false, fire2: false, aimX: 0, aimY: 0, aim: false, boost: false };
            if (disposed) return out;
            if (!isActive() || mode !== 'flight') {
                if (!isActive()) clearAll();
                return out;
            }
            const down1 = (list) => list.some((c) => keys.has(c));
            const kt = (down1(CONTINUOUS.thrust_up) ? 1 : 0) - (down1(CONTINUOUS.thrust_down) ? 1 : 0);
            const kr = (down1(CONTINUOUS.turn_left) ? 1 : 0) - (down1(CONTINUOUS.turn_right) ? 1 : 0);
            const gp = readPad();
            out.thrust = clamp(kt + gp.thrust + touch.thrust, -1, 1);
            out.turn = clamp(kr + gp.turn + touch.turn, -1, 1);
            const mouseFire = mouseOn() && mouse.b0;
            const mouseFire2 = mouseOn() && mouse.b2;
            out.fire = down1(CONTINUOUS.fire) || gp.fire || touch.fire || mouseFire;
            out.fire2 = down1(CONTINUOUS.fire2) || gp.fire2 || touch.fire2 || mouseFire2;
            out.boost = down1(CONTINUOUS.boost);
            if (gp.aim && surface && typeof surface.origin === 'function') {
                const og = surface.origin();
                if (og && Number.isFinite(og.x) && Number.isFinite(og.y)) {
                    out.aim = true;
                    out.aimX = og.x + AIM_REACH * gp.aim.x;
                    out.aimY = og.y + AIM_REACH * gp.aim.y;
                }
            } else if (aimLive() && typeof surface.toWorld === 'function') {
                const w = surface.toWorld(mouse.px, mouse.py);
                if (w && Number.isFinite(w.x) && Number.isFinite(w.y)) {
                    out.aim = true;
                    out.aimX = w.x;
                    out.aimY = w.y;
                }
            }
            firing = out.fire;
            if (lent) lent(out);
            return out;
        }

        // Lends the helm: fn(out) is called at the end of every read and may fill in what the player leaves alone (the held button of a fight).
        // It ends with null, and by itself when the flight pauses or the window loses the focus.
        function lend(fn) {
            lent = typeof fn === 'function' && mode === 'flight' ? fn : null;
        }

        // Is the player holding this down right now: 'fire' (from any device, as of the last read) or the key of an action?
        function holding(name) {
            if (name === 'fire') return firing;
            return (BINDINGS[name] || []).some((c) => keys.has(c));
        }

        function on(action, fn) {
            if (typeof fn !== 'function') return () => {};
            let set = subs.get(action);
            if (!set) {
                set = new Set();
                subs.set(action, set);
            }
            set.add(fn);
            return () => { set.delete(fn); };
        }

        function setMode(next, nextSurface) {
            if (disposed) return;
            const m = next === 'flight' || next === 'menu' ? next : 'off';
            if (m !== mode) clearAll();
            mode = m;
            const s = m === 'flight' && nextSurface ? nextSurface : null;
            if (s !== surface) {
                surface = s;
                bindSurface();
            }
            refreshOverlay();
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            clearAll();
            ac.abort();
            if (surfaceCtl) surfaceCtl.abort();
            surfaceCtl = null;
            surface = null;
            subs.clear();
            const ov = touch.overlay;
            if (ov) {
                if (typeof ov.remove === 'function') ov.remove();
                else if (ov.parentNode) ov.parentNode.removeChild(ov);
            }
            touch.overlay = null;
        }

        // keyboard and focus listeners live on the window and are released with the controller signal
        if (typeof root.addEventListener === 'function') {
            root.addEventListener('keydown', onKeyDown, { capture: true, signal: sig });
            root.addEventListener('keyup', onKeyUp, { capture: true, signal: sig });
            root.addEventListener('blur', clearAll, { signal: sig });
        }
        if (doc && typeof doc.addEventListener === 'function') doc.addEventListener('visibilitychange', onVisibility, { signal: sig });
        if (o.touchHost && typeof o.touchHost.appendChild === 'function') buildOverlay(o.touchHost);
        if (o.signal) {
            if (o.signal.aborted) dispose();
            else o.signal.addEventListener('abort', dispose, { once: true, signal: sig });
        }

        return { read, on, setMode, lend, holding, dispose };
    }

    ST.input = { create, ACTIONS, BINDINGS, CONTINUOUS };
})(typeof window !== 'undefined' ? window : globalThis);

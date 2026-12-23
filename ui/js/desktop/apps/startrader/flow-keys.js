/* StarTrader flow-keys: who hears the player: the keys of the shell (screens, overlays, hub tabs), its focus, and the flight input
   (ST.input) with its mode and its actions. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    function editable(el) {
        if (!el || !el.tagName) return false;
        const tag = String(el.tagName).toUpperCase();
        return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
    }

    // env: { safe, openOverlay, closeOverlay, back, tab, launch } of flow. Returns the keydown listener of the game root and the focus claim.
    function create(S, env) {
        const ctx = S.ctx;
        const kit = S.kit;

        function onKey(ev) {
            if (ev.defaultPrevented || ev.ctrlKey || ev.altKey || ev.metaKey || editable(ev.target)) return;
            if (!ctx.isActive() || kit.modalOpen()) return;
            // A held Escape would open the pause menu and close it again on the next repeat.
            if (ev.repeat && ev.key === 'Escape') return;
            const top = S.overlays[S.overlays.length - 1];
            const taken = () => ev.preventDefault();
            if (top && typeof top.screen.key === 'function' && env.safe(() => top.screen.key(ev), 'key')) {
                taken();
                return;
            }
            if (!top && S.main && typeof S.main.screen.key === 'function' && env.safe(() => S.main.screen.key(ev), 'key')) {
                taken();
                return;
            }
            const key = ev.key;
            // In flight the input module owns the keys; without it Escape still opens the pause menu.
            if (S.state === 'space' && !top && S.input) return;
            if (key === 'F1') {
                if (env.openOverlay('help', { topic: 'controls' })) taken();
                return;
            }
            if (key === 'Escape') {
                if (top) env.closeOverlay();
                else if (S.state === 'hub' || S.state === 'space') env.openOverlay('pause');
                else if (S.state === 'newgame' || S.state === 'end') env.back();
                else return;
                taken();
                return;
            }
            if (S.state === 'hub' && !top) {
                const tabs = ST.screens && ST.screens.hub && ST.screens.hub.TABS ? ST.screens.hub.TABS : [];
                const n = /^[1-9]$/.test(key) ? Number(key) - 1 : -1;
                if (n >= 0 && n < tabs.length) {
                    env.tab(tabs[n]);
                    taken();
                } else if (key === 'l' || key === 'L') {
                    env.launch();
                    taken();
                }
            }
        }

        // Decision J2: the keys of the game listen on its root element, so after every change of screen or overlay the root holds the
        // focus when the node that had it went away with the old screen. Only while this window is the active one, and never from
        // a field of the game (a text field keeps the focus while the player types).
        function claimFocus() {
            const rootEl = ctx.root;
            if (S.disposed || typeof rootEl.focus !== 'function') return;
            let active = false;
            try { active = ctx.isActive() === true; } catch (e) { active = false; }
            if (!active) return;
            const doc = rootEl.ownerDocument;
            const at = doc ? doc.activeElement : null;
            if (at && at !== doc.body && at !== doc.documentElement && rootEl.contains(at)) return;
            try { rootEl.focus({ preventScroll: true }); } catch (e) { /* a node that cannot take focus stays as it is */ }
        }

        return { onKey: onKey, claimFocus: claimFocus };
    }

    // The flight input. env: { guard, playerEnt, flying, handlers, run } of flow-space; handlers() is the table of flight actions, run(id)
    // the one path for an action. The input is made on the first flight and lives until the window closes (S.input).
    function flight(S, env) {
        const C = ST.flow;
        const guard = env.guard;
        let modeKey = '';
        let bound = false;

        // Tells the input whether the player flies and in which view; again: also when nothing changed since the last time.
        function sync(again) {
            if (again) modeKey = '';
            const inp = S.input;
            if (!inp) return;
            const fly = env.flying();
            const key = fly ? 'flight:' + S.view.kind + ':' + (S.view.canvas ? 1 : 0) : 'off';
            if (key === modeKey) return;
            modeKey = key;
            guard(() => {
                if (!fly) {
                    inp.setMode('off');
                    return;
                }
                const view = S.view;
                inp.setMode('flight', view.kind === '2d' ? {
                    canvas: view.canvas, toWorld: (px, py) => (view.screenToWorld ? view.screenToWorld(px, py) : null),
                    origin: () => { const p = env.playerEnt(S.sim); return p ? { x: p.x, y: p.y } : { x: 0, y: 0 }; }
                } : null);
            }, 'input');
        }

        function off() {
            modeKey = '';
            if (S.input) guard(() => S.input.setMode('off'), 'input');
            modeKey = 'off';
        }

        function bindActions() {
            if (bound || !S.input || !S.input.on) return;
            bound = true;
            const map = C.ACTION_MAP || {};
            const handlers = env.handlers();
            Object.keys(map).forEach((action) => {
                if (typeof handlers[map[action]] !== 'function') return;
                guard(() => S.input.on(action, () => { env.run(action); }), 'input');
            });
        }

        function ensure() {
            if (S.input || !ST.input || !ST.input.create) return;
            S.input = guard(() => ST.input.create({
                isActive: () => S.ctx.isActive(), settings: () => S.ctx.settings, touchHost: S.ctx.layers.hud,
                t: S.ctx.texts.t, signal: S.ctx.signal,
                // a click or a tap on something in the picture belongs to the picking, not to the trigger or the stick
                picks: (ev) => !!(S.pick && S.pick.wants && guard(() => S.pick.wants(ev), 'pick')),
                onTap: (x, y) => { if (S.pick && S.pick.tap) guard(() => S.pick.tap(x, y), 'pick'); }
            }), 'input') || null;
            bindActions();
        }

        // One step of input for the sim, with the answer to "may the ship help with aiming" (setting, difficulty and career).
        function read() {
            const input = S.input ? S.input.read() : C.IDLE_INPUT;
            return Object.assign({}, input, { assist: ST.flowLogic.assistOn(S.ctx.settings, S.world) });
        }

        return { sync: sync, off: off, ensure: ensure, read: read };
    }

    ST.flowKeys = { create: create, flight: flight, editable: editable };
})(typeof window !== 'undefined' ? window : globalThis);

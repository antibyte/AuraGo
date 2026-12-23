/* StarTrader view-pick: clicking and hovering things in both flight views. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // The first click on a thing marks it (a ship, a rock) or sets the course (a planet, a station, a gate, the mining field); the next click on the same
    // thing goes there, attacks or digs. What a click does right now is ST.flowSpaceActions' clickOf(); the label under the mouse says it before.
    const PRESS_PX = 6;
    const PRESS_MS = 350;
    const HOVER_MS = 100;
    const ALERT = 0.3;              // from here on the left button of a mouse pilot is the trigger again
    const FOCUS = 0.87;             // focal length of the flight camera in heights of the picture
    const MIN = { ent: 16, rock: 13, pod: 13, body: 14, gate: 18 };
    const REACH = { rock: 3000, pod: 1500 };

    // ---- pure: what lies under a point of the picture ----

    // How deep the 3D view draws a thing under the flight plane (the 2D view has no height).
    function heightOf(b) {
        if (b.kind === 'star') return -((b.r || 200) + 150);
        if (b.kind === 'gate') return 0;
        if (b.kind === 'asteroid') return 0;
        if (b.kind === 'station') return -0.3 * (b.r || 100);
        return -((b.r || 0) + 60);
    }

    // The thing at (x, y) in pixels of the picture, or null: { kind: 'ent' | 'rock' | 'pod' | 'body' | 'gate' | 'star' | 'field', id }.
    // project(x, y, h) and projectEnt(id) are those of the view. The player's own ship is never in the way.
    function find(sim, view, x, y) {
        const flat = view.kind !== '3d';
        const focus = FOCUS * ((view.canvas && view.canvas.clientHeight) || 720);
        // A ball close to the camera looks bigger than its middle plane.
        const disc = function (rad) { return flat || rad >= focus * 0.9 ? rad : rad / Math.sqrt(1 - (rad / focus) * (rad / focus)); };
        const on = function (wx, wy, h) { return view.project(wx, wy, flat ? 0 : h || 0); };
        const bodies = [];
        (sim.bodies || []).forEach(function (b) {
            const s = on(b.x, b.y, heightOf(b));
            if (!s || !s.visible) return;
            const r = b.kind === 'gate' ? Math.max(b.r || 0, 60) : b.r || 0;
            bodies.push({ b: b, s: s, d: Math.hypot(s.x - x, s.y - y), rad: b.kind === 'gate' ? r * s.scale : disc(r * s.scale) });
        });
        // a thing behind a planet is not in the picture (only the 3D view has a behind)
        const hidden = function (s) {
            return !flat && bodies.some(function (o) { return o.b.kind !== 'gate' && o.s.scale > s.scale * 1.02 && Math.hypot(o.s.x - s.x, o.s.y - s.y) < o.rad * 0.98; });
        };
        let best = null;
        let bd = Infinity;
        const take = function (hit, s, rad) {
            if (!s || !s.visible) return;
            const d = Math.hypot(s.x - x, s.y - y);
            if (d > rad || hidden(s)) return;
            // of two things under the mouse the one whose middle is nearer, measured in its own size
            const score = d / rad;
            if (score < bd) { bd = score; best = hit; }
        };
        for (let i = 0; i < sim.ents.length; i++) {
            const e = sim.ents[i];
            if (e.id === sim.playerId || !(e.hp > 0) || e.cloaked) continue;
            const s = (view.projectEnt && view.projectEnt(e.id)) || on(e.x, e.y, 0);
            take({ kind: 'ent', id: e.id }, s, Math.max(MIN.ent, ((e.stats && e.stats.radius) || 20) * (s ? s.scale : 1) + 4));
        }
        if (best) return best;
        const p = sim.ents[0];
        const near = function (q, reach) { return !!p && Math.hypot(q.x - p.x, q.y - p.y) <= reach; };
        ((sim.field && sim.field.rocks) || []).forEach(function (k) {
            if (k.state !== 'whole' || !near(k, REACH.rock)) return;
            const s = on(k.x, k.y, 0);
            take({ kind: 'rock', id: k.id }, s, Math.max(MIN.rock, k.r * (s ? s.scale : 1) + 3));
        });
        if (best) return best;
        (sim.pods || []).forEach(function (c) {
            if (!(c.qty > 0) || !near(c, REACH.pod)) return;
            const s = on(c.x, c.y, 0);
            take({ kind: 'pod', id: c.id }, s, Math.max(MIN.pod, 9 * (s ? s.scale : 1)));
        });
        if (best) return best;
        // of planets and moons that overlap the one in front
        let front = null;
        bodies.forEach(function (o) {
            const rad = Math.max(o.b.kind === 'gate' ? MIN.gate : MIN.body, o.rad);
            if (o.d > rad) return;
            const rank = o.b.kind === 'star' ? 1e9 : (flat ? rad : 1 / o.s.scale);
            if (!front || rank < front.rank) front = { rank: rank, b: o.b };
        });
        if (front) return { kind: front.b.kind === 'star' ? 'star' : (front.b.kind === 'gate' ? 'gate' : 'body'), id: front.b.id };
        const f = sim.field;
        if (f && f.rocks && f.rocks.length) {
            const s = on(f.x, f.y, 0);
            // seen from behind the ship the field is a flat plate
            const h = flat ? 1 : 4;
            if (s && s.visible && Math.hypot(s.x - x, (s.y - y) * h) <= Math.max(MIN.body, f.r * s.scale)) return { kind: 'field', id: 'field' };
        }
        return null;
    }

    function create(o) {
        const el = o.el;
        const t = o.t;
        const stage = o.host;
        const own = new AbortController();
        const sig = own.signal;
        const mouse = { on: false, x: 0, y: 0 };
        let press = null;
        let hoverAt = -1e9;
        let shownSig = '';
        let disposed = false;

        const label = el('div', { className: 'stt-pick' }, [
            el('span', { className: 'stt-pick-name' }), el('span', { className: 'stt-pick-do' })
        ]);
        label.hidden = true;
        o.labelHost.appendChild(label);

        const now = () => (root.performance && root.performance.now ? root.performance.now() : 0);

        function live() {
            const v = o.view();
            return !disposed && o.active() && o.sim() && v && v.canvas && typeof v.project === 'function' ? v : null;
        }

        // What lies at a point of the window. Null outside the picture and when nothing can be picked now.
        function at(cx, cy) {
            const v = live();
            if (!v) return null;
            const r = v.canvas.getBoundingClientRect();
            if (!(r.width > 0) || cx < r.left || cx > r.right || cy < r.top || cy > r.bottom) return null;
            const k = v.canvas.clientWidth > 0 ? v.canvas.clientWidth / r.width : 1;
            return find(o.sim(), v, (cx - r.left) * k, (cy - r.top) * k);
        }

        // ---- names ----

        function bodyName(id) {
            try {
                const b = ST.galaxy.body(o.world().seed, id);
                return (b && b.name) || '';
            } catch (e) {
                return '';
            }
        }

        // { name, tone, note } of a hit, all of it text.
        function describe(hit) {
            const sim = o.sim();
            const w = o.world();
            if (hit.kind === 'ent') {
                const e = sim.ents.find((x) => x.id === hit.id);
                const role = t('startrader.hud.role_' + (e ? e.role : 'civ'));
                return { name: (e && e.name) || role, tone: e ? e.stance : 'neutral', note: e && e.name ? role : '' };
            }
            if (hit.kind === 'rock') {
                const k = sim.field.rocks.find((x) => x.id === hit.id);
                return { name: t('startrader.pick.rock_' + (k ? k.kind : 'ore')), tone: 'thing', note: '' };
            }
            if (hit.kind === 'pod') {
                const c = sim.pods.find((x) => x.id === hit.id);
                return { name: o.fill('startrader.pick.pod', { what: c ? { commodity: c.commodity } : '' }), tone: 'thing', note: '' };
            }
            if (hit.kind === 'field') return { name: t('startrader.pick.field'), tone: 'place', note: '' };
            if (hit.kind === 'gate') {
                let to = '';
                try {
                    to = ST.galaxy.universe(w.seed).galaxies[ST.routes.gateOf(ST.world.galaxy(w), sim.s).toG].name;
                } catch (e) {
                    to = '';
                }
                return { name: to ? o.fill('startrader.pick.gate', { name: to }) : t('startrader.hud.nav_gate'), tone: 'place', note: '' };
            }
            const b = sim.bodies.find((x) => x.id === hit.id);
            let name = bodyName(hit.id);
            if (!name && hit.kind === 'star') {
                const y = ST.world.system(w);
                name = (y && y.name) || '';
            }
            return { name: name, tone: 'place', note: hit.kind === 'body' && b && !b.dock ? t('startrader.pick.noport') : '' };
        }

        // ---- hovering ----

        function hide() {
            if (!label.hidden) label.hidden = true;
            shownSig = '';
            stage.classList.remove('stt-is-pick');
        }

        function put(node, s) {
            if (node.textContent !== s) node.textContent = s;
            node.hidden = !s;
        }

        function place() {
            const h = o.labelHost.getBoundingClientRect();
            const k = h.width > 0 ? o.labelHost.clientWidth / h.width : 1;
            const x = (mouse.x - h.left) * k;
            const y = (mouse.y - h.top) * k;
            const w = label.offsetWidth;
            const left = x + 18 + w > o.labelHost.clientWidth - 6 ? x - w - 12 : x + 18;
            const top = Math.min(y + 14, o.labelHost.clientHeight - label.offsetHeight - 6);
            label.style.left = Math.round(Math.max(6, left)) + 'px';
            label.style.top = Math.round(Math.max(6, top)) + 'px';
        }

        function hover() {
            const hit = mouse.on && !triggerRules(null) ? at(mouse.x, mouse.y) : null;
            if (!hit) {
                hide();
                return;
            }
            const what = o.actions && o.actions.clickOf ? o.actions.clickOf(hit) : 'none';
            const d = describe(hit);
            const s = [hit.kind, hit.id, what, d.name, d.note, d.tone].join('|');
            if (s !== shownSig) {
                shownSig = s;
                put(label.children[0], d.name);
                put(label.children[1], [what === 'none' ? '' : t('startrader.pick.do_' + what), d.note].filter(Boolean).join(' · '));
                label.dataset.tone = d.tone;
                stage.classList.toggle('stt-is-pick', what !== 'none' && what !== 'going');
            }
            label.hidden = false;
            place();
        }

        // ---- clicking ----

        // Is the left button the trigger at the moment? Only for a pilot who aims with the mouse in the view from above, and only in a fight;
        // Shift picks even then.
        function triggerRules(ev) {
            const v = o.view();
            const s = o.settings();
            const sim = o.sim();
            if (ev && ev.shiftKey) return false;
            return !!v && v.kind === '2d' && !!s && s.controls === 'mouse' && !!sim && sim.alert >= ALERT;
        }

        function act(cx, cy) {
            const hit = at(cx, cy);
            if (!hit || !o.actions || !o.actions.click) return false;
            hit.name = describe(hit).name;
            const what = o.actions.click(hit);
            hoverAt = -1e9;
            return what !== 'none';
        }

        const onPicture = (ev) => {
            const v = live();
            return !!v && ev.target === v.canvas;
        };

        stage.addEventListener('pointerdown', (ev) => {
            press = null;
            if (ev.button !== 0 || !onPicture(ev) || triggerRules(ev)) return;
            press = { id: ev.pointerId, x: ev.clientX, y: ev.clientY, t: now() };
        }, { signal: sig });
        stage.addEventListener('pointerup', (ev) => {
            const d = press;
            press = null;
            if (!d || d.id !== ev.pointerId || now() - d.t > PRESS_MS || Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > PRESS_PX) return;
            act(ev.clientX, ev.clientY);
        }, { signal: sig });
        stage.addEventListener('pointercancel', () => { press = null; }, { signal: sig });
        stage.addEventListener('pointermove', (ev) => {
            if (ev.pointerType === 'touch') return;
            mouse.on = onPicture(ev);
            mouse.x = ev.clientX;
            mouse.y = ev.clientY;
            if (!label.hidden) place();
        }, { signal: sig });
        stage.addEventListener('pointerleave', () => { mouse.on = false; hide(); }, { signal: sig });
        stage.addEventListener('pointerout', (ev) => { if (!ev.relatedTarget || !stage.contains(ev.relatedTarget)) { mouse.on = false; hide(); } }, { signal: sig });

        // ST.input asks before it pulls the trigger of a mouse pilot.
        function wants(ev) {
            return !triggerRules(ev) && !!at(ev.clientX, ev.clientY);
        }

        function update(sim) {
            if (disposed) return;
            if (!sim || !live()) {
                hide();
                return;
            }
            const n = now();
            if (n - hoverAt < HOVER_MS) return;
            hoverAt = n;
            hover();
        }

        function dispose() {
            if (disposed) return;
            hide();
            disposed = true;
            own.abort();
            if (label.parentNode) label.parentNode.removeChild(label);
        }

        if (o.signal) {
            if (o.signal.aborted) dispose();
            else o.signal.addEventListener('abort', dispose, { once: true, signal: sig });
        }

        return { update: update, wants: wants, tap: act, dispose: dispose };
    }

    ST.viewPick = { create: create, find: find, heightOf: heightOf };
})(typeof window !== 'undefined' ? window : globalThis);

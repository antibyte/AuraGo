/* StarTrader hud-guide: the starter help in flight (objective panel and key legend). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const P = 'startrader.flightguide.';
    const CAP_PARAMS = { key: 1, auto: 1, jump: 1, map: 1 };
    const WRITE_MS = 250;
    // Which goal says in more words what a step of ST.nextStep means. A goal that does not fit the step gives way to the step's own label.
    const SAYS = Object.freeze({
        sos: ['sos'], charging: ['wait'], travel: ['wait'], land: ['land'], land_wait: [], jump: ['jump'], clear: ['fly'], to_jump: [],
        jump_blocked: [], to_port: ['fly'], pick_port: ['choose']
    });

    // ---- pure ----------------------------------------------------------------------------------------------------

    // The help runs for guided careers only; same formula as ST.guide.flightOn, used when that module is not loaded.
    function flightOn(world) {
        if (ST.guide && ST.guide.flightOn) return !!ST.guide.flightOn(world);
        const f = world && world.flags;
        return !!f && !f.tipsOff && (f.guide === 2 || f.guide === 3);
    }

    // Legacy saves (no flags.guide) keep the old launch toasts exactly as before; a guided career mutes them while the help
    // runs or is switched off, and lets them back in once the help is done (4).
    function quiet(world) {
        const f = world && world.flags;
        if (!f || typeof f.guide !== 'number') return false;
        return f.guide !== 4 || !!f.tipsOff;
    }

    function systemName(world, sim, id) {
        try {
            const s = ST.galaxy.system(world.seed, sim.g, id);
            return s && s.name ? s.name : '';
        } catch (e) {
            return '';
        }
    }

    function bodyName(world, id) {
        try {
            const b = ST.galaxy.body(world.seed, id);
            return b && b.name ? b.name : '';
        } catch (e) {
            return '';
        }
    }

    function gateName(world, sim) {
        try {
            const g = ST.routes.gateOf(ST.world.galaxy(world), sim.s);
            const gs = g ? ST.galaxy.universe(world.seed).galaxies : null;
            return gs && gs[g.toG] && gs[g.toG].name ? gs[g.toG].name : '';
        } catch (e) {
            return '';
        }
    }

    function lowFuel(world, sim) {
        try {
            const st = ST.ships.stats(world.player.ship);
            const fuel = world.player.ship.fuel;
            return !!st && st.fuel > 0 && fuel < st.fuel * 0.25;
        } catch (e) {
            return false;
        }
    }

    function hopOf(world) {
        try {
            return ST.course && ST.course.nextHop ? ST.course.nextHop(world) : null;
        } catch (e) {
            return null;
        }
    }

    // The next thing to do: { id, params } (the text is startrader.flightguide.goal_<id>) or null. The big button of the flight bar and this
    // panel show one decision, the one of ST.nextStep: where the longer goal text means something else, the panel shows the label of the
    // button instead: { id: 'step', params, step }.
    // keys: the labels of the bound keys { land, jump, auto, map, sos, pulse, next }.
    function objective(world, sim, keys) {
        const goal = goalOf(world, sim, keys);
        const next = goal && ST.nextStep ? ST.nextStep.now(world, sim) : null;
        if (next && next.id === 'fight') return { id: 'fight', params: { key: (keys && keys.pulse) || '' } };
        if (!next || fits(goal, next)) return goal;
        return { id: 'step', params: { key: next.action === 'none' ? '' : (keys && keys.next) || '', port: next.params.name || '' }, step: next };
    }

    function fits(goal, next) {
        const p = goal.params;
        if ((SAYS[goal.id] || []).indexOf(next.id) < 0) return false;
        const name = p.port || p.system;
        return !name || !next.params.name || name === next.params.name;
    }

    function goalOf(world, sim, keys) {
        const k = keys || {};
        const p = sim && sim.ents && sim.ents[0];
        if (!world || !sim || sim.end || !p || !(p.hp > 0)) return null;
        if (lowFuel(world, sim)) return { id: 'sos', params: { key: k.sos || '' } };
        if (sim.jump) {
            const name = sim.jump.gate ? gateName(world, sim) : systemName(world, sim, sim.jump.toS);
            return { id: 'charging', params: { system: name } };
        }
        if (sim.travel) return { id: 'travel', params: {} };
        let info = null;
        try {
            info = ST.sim && ST.sim.landInfo ? ST.sim.landInfo(sim, world) : null;
        } catch (e) {
            info = null;
        }
        if (info && info.kind !== 'noport') {
            const port = bodyName(world, info.bodyId);
            return info.kind === 'ready' ? { id: 'land', params: { key: k.land || '', port: port } } : { id: 'land_wait', params: { port: port } };
        }
        const hop = hopOf(world);
        if (hop && (hop.kind === 'jump' || hop.kind === 'gate')) {
            const nv = sim.nav;
            const onIt = !!nv && nv.kind === hop.kind && (hop.kind === 'gate' || nv.id === hop.s);
            let cj = null;
            try {
                cj = ST.sim && ST.sim.canJump ? ST.sim.canJump(sim, world) : { ok: true };
            } catch (e) {
                cj = { ok: true };
            }
            const system = hop.kind === 'gate' ? gateName(world, sim) : systemName(world, sim, hop.s);
            if (cj && (cj.ok || (hop.kind === 'gate' && cj.reason === 'near_body'))) {
                return { id: 'jump', params: { key: k.jump || '', system: system } };
            }
            if (cj && cj.reason === 'near_body') {
                // the autopilot flies to the jump point of the nav target and jumps there by itself
                return onIt ? { id: 'clear', params: { key: k.jump || '', auto: k.auto || '' } } : { id: 'to_jump', params: { auto: k.auto || '', map: k.map || '' } };
            }
            return { id: 'jump_blocked', params: {} };
        }
        const nv = sim.nav;
        if (nv && nv.kind === 'body') {
            const b = sim.bodies && sim.bodies.find((x) => x.id === nv.id);
            if (b && b.dock) return { id: 'to_port', params: { key: k.auto || '', port: bodyName(world, nv.id) } };
        }
        return { id: 'pick_port', params: { map: k.map || '', auto: k.auto || '' } };
    }

    // Legend rows: { id, caps: [labels], text } from the real bindings; labels are raw codes, resolved by the caller.
    function legend(settings, viewKind) {
        const B = (ST.input && ST.input.BINDINGS) || {};
        const C = (ST.input && ST.input.CONTINUOUS) || {};
        const first = (src, a) => (src[a] && src[a][0]) || '';
        const mouse = !!settings && settings.controls === 'mouse' && viewKind === '2d';
        const rows = [{ id: 'thrust', codes: [first(C, 'thrust_up'), first(C, 'thrust_down')], text: 'key_thrust' }];
        rows.push(mouse ? { id: 'aim', codes: ['@mouse'], text: 'key_aim' }
            : { id: 'turn', codes: [first(C, 'turn_left'), first(C, 'turn_right')], text: 'key_turn' });
        [['map', 'map', 'key_map'], ['autopilot', 'auto', 'key_auto'], ['jump', 'jump', 'key_jump'], ['dock', 'land', 'key_land'], ['help', 'help', 'key_help']]
            .forEach((r) => rows.push({ id: r[1], codes: [first(B, r[0])], text: r[2] }));
        return rows;
    }

    // ---- dom -----------------------------------------------------------------------------------------------------

    function create(o) {
        const el = o.el;
        const t = o.t;
        const rootEl = el('div', { className: 'stt-hud-guide stt-hud-panel' });
        rootEl.hidden = true;
        const tag = el('span', { className: 'stt-hud-guide-tag', text: t(P + 'tag') });
        const goal = el('div', { className: 'stt-hud-guide-goal' });
        const keysBox = el('div', { className: 'stt-hud-guide-keys' });
        rootEl.appendChild(tag);
        rootEl.appendChild(goal);
        rootEl.appendChild(keysBox);
        if (o.host && typeof o.host.appendChild === 'function') o.host.appendChild(rootEl);

        let shown = false;
        let goalSig = '';
        let legendSig = '';
        let lastAt = -Infinity;
        let disposed = false;

        function label(code) {
            if (code === '@mouse') return t(P + 'key_mouse');
            let r = code;
            try {
                if (ST.screens && ST.screens.help && ST.screens.help.keyLabel) r = ST.screens.help.keyLabel(code);
            } catch (e) {
                r = code;
            }
            r = String(r == null ? '' : r).replace(/^(?:Key|Digit)(?=\w$)/, '');
            if (r.indexOf('startrader.') === 0) {
                const bar = r.indexOf('|');
                return bar < 0 ? t(r) : t(r.slice(0, bar)) + ' ' + r.slice(bar + 1);
            }
            return r;
        }

        function cap(text) {
            return el('kbd', { className: 'stt-hotkey stt-hud-guide-cap', text: text });
        }

        function clear(node) {
            while (node.firstChild) node.removeChild(node.firstChild);
        }

        function keysFor() {
            const B = (ST.input && ST.input.BINDINGS) || {};
            const layer = o.host && o.host.parentNode;
            const touch = layer && layer.querySelector && layer.querySelector('.stt-touch:not([hidden])');
            const f = (a) => touch ? t('startrader.input.' + a) : label((B[a] && B[a][0]) || '');
            return { land: f('dock'), jump: f('jump'), auto: f('autopilot'), map: f('map'), sos: f('sos'),
                pulse: f('pulse'), next: touch ? '' : f('next_step') };
        }

        function writeGoal(obj) {
            // the label of the big button, the name of its target and its key
            const text = obj.step ? t(obj.step.key) + (obj.params.port ? ' · {port}' : '') + (obj.params.key ? ' {key}' : '') : t(P + 'goal_' + obj.id);
            clear(goal);
            String(text).split(/(\{\w+\})/).forEach((part) => {
                const m = /^\{(\w+)\}$/.exec(part);
                if (!m) {
                    if (part) goal.appendChild(el('span', { className: 'stt-hud-guide-txt', text: part }));
                    return;
                }
                const v = obj.params[m[1]];
                if (v === undefined || v === null || v === '') return;
                if (CAP_PARAMS[m[1]]) goal.appendChild(cap(String(v)));
                else goal.appendChild(el('strong', { className: 'stt-hud-guide-name', text: String(v) }));
            });
        }

        function writeLegend(rows) {
            clear(keysBox);
            keysBox.appendChild(el('span', { className: 'stt-hud-guide-keys-title', text: t(P + 'keys_title') }));
            rows.forEach((r) => {
                const row = el('div', { className: 'stt-hud-guide-row' });
                const caps = el('span', { className: 'stt-hud-guide-caps' });
                r.codes.forEach((c) => { if (c) caps.appendChild(cap(label(c))); });
                row.appendChild(caps);
                row.appendChild(el('span', { className: 'stt-hud-guide-label', text: t(P + r.text) }));
                keysBox.appendChild(row);
            });
        }

        function show(on) {
            if (shown !== on) {
                shown = on;
                rootEl.hidden = !on;
            }
        }

        let radioOn = false;
        function writeRadio(sim, world) {
            const lane = sim && sim.janus;
            const ready = world && world.flags && world.flags.janus === 'record';
            if (!sim || (!ready && !(lane && lane.active))) return false;
            const p = sim.ents[0];
            const title = t('startrader.hub.janus.title');
            tag.textContent = title + '  ·  ' + (ready ? '3 / 3' : (lane.next + 1) + ' / ' + lane.gates.length);
            clear(goal);
            clear(keysBox);
            if (ready) {
                goal.appendChild(el('span', { text: t('startrader.hub.janus.signal3') }));
            } else {
                const g = lane.gates[lane.next];
                const off = ST.util.wrapAngle(Math.atan2(g.y - p.y, g.x - p.x) - p.heading);
                const a = Math.abs(Math.round(off * 180 / Math.PI));
                const dist = Math.round(Math.hypot(g.x - p.x, g.y - p.y));
                const dir = a <= 2 ? '↑' : (off > 0 ? '◀ ' : '▶ ') + a + '°';
                const speed = Math.hypot(p.vx, p.vy) / p.stats.speed;
                const sec = Math.max(0, Math.ceil(lane.deadline - sim.t));
                const bonus = lane.trial ? '   ◷ ' + ST.janus.trialTime(sim).toFixed(1) + ' s' :
                    !lane.hits && sec ? '   ◷ ' + sec + ' s' : '';
                const note = el('strong', { className: 'stt-hud-guide-name', text: dir + '  ·  ' + t('startrader.fmt.km').replace('{n}', String(dist)) + bonus });
                goal.appendChild(note);
                const text = (lane.shield ? '◈  ' : '') + '⚡ ' + Math.floor(speed * 100) + ' %  /  75 %';
                keysBox.appendChild(el('span', { className: 'stt-janus-speed', data: { fast: speed >= .75 ? 'yes' : 'no' }, text }));
            }
            radioOn = true;
            show(true);
            return true;
        }

        function update(sim, world, frame) {
            if (disposed) return;
            if (sim && ((sim.janus && sim.janus.active) || (world && world.flags && world.flags.janus === 'record'))) {
                const stamp = frame && Number.isFinite(frame.now) ? frame.now : 0;
                if (radioOn && stamp > lastAt && stamp - lastAt < 100) return;
                lastAt = stamp;
                if (writeRadio(sim, world)) return;
            }
            if (radioOn) {
                radioOn = false;
                goalSig = legendSig = '';
                tag.textContent = t(P + 'tag');
                lastAt = -Infinity;
            }
            if (!sim || !world || !flightOn(world)) {
                show(false);
                return;
            }
            const now = frame && Number.isFinite(frame.now) ? frame.now : 0;
            if (shown && now - lastAt < WRITE_MS && now >= lastAt) return;
            lastAt = now;
            const keys = keysFor();
            const obj = objective(world, sim, keys);
            if (!obj) {
                show(false);
                return;
            }
            const sig = obj.id + '|' + (obj.step ? obj.step.key : '') + '|' + JSON.stringify(obj.params) + '|' + keys.land + keys.jump + keys.auto + keys.map;
            if (sig !== goalSig) {
                goalSig = sig;
                writeGoal(obj);
            }
            let settings = null;
            try {
                settings = o.settings ? o.settings() : null;
            } catch (e) {
                settings = null;
            }
            const vk = (frame && frame.viewKind) || '2d';
            const rows = legend(settings, vk);
            const lsig = rows.map((r) => r.id + r.codes.join('+')).join('|');
            if (lsig !== legendSig) {
                legendSig = lsig;
                writeLegend(rows);
            }
            show(true);
        }

        function dispose() {
            disposed = true;
            if (rootEl.parentNode) rootEl.parentNode.removeChild(rootEl);
        }

        return { root: rootEl, update: update, dispose: dispose };
    }

    ST.hudGuide = { objective: objective, fits: fits, legend: legend, quiet: quiet, create: create };
})(typeof window !== 'undefined' ? window : globalThis);

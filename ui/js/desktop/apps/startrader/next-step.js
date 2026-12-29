/* StarTrader next-step: the one sensible next action of the captain, in flight and in port. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // { id, key, params, action, targetId, tone }. action: none, hail, fight, sweep, dock, mine, jump, autopilot, map, sos, refuel, launch
    // or market. tone: normal, good, warn or fight. params.name is the name of the target, a text or a { key, params }.
    const K = 'startrader.next.';
    // Each distance has a second one, a little further out: a step that is shown already stays until that one is passed.
    const R = Object.freeze({
        FIGHT: 3500, FIGHT_OUT: 4200, PODS: 1500, FIELD: 600, FIELD_OUT: 900, LAND_OUT: 1.15, JUMP_SLACK: 150, SHIP: 260, LOW: 0.25, BOUNCE: 0.8, SLOW: 0.75
    });

    function step(id, name, action, tone, targetId, params) {
        return { id: id, key: K + name, params: params || {}, action: action, targetId: targetId === undefined ? null : targetId, tone: tone || 'normal' };
    }

    function wait(name, params) {
        return step('wait', name, 'none', 'normal', null, params);
    }

    function safe(fn, def) {
        try {
            const v = fn();
            return v === undefined ? def : v;
        } catch (e) {
            return def;
        }
    }

    function far(a, b) {
        return Math.hypot(a.x - b.x, a.y - b.y);
    }

    // ---- names ----------------------------------------------------------------------------------------------------------

    function bodyName(world, id) {
        const b = safe(function () { return ST.galaxy.body(world.seed, id); }, null);
        return b && b.name ? b.name : '';
    }

    function systemName(world, g, s) {
        const y = safe(function () { return ST.galaxy.system(world.seed, g, s); }, null);
        return y && y.name ? y.name : '';
    }

    function gateName(world, s) {
        return safe(function () {
            const gate = ST.routes.gateOf(ST.world.galaxy(world), s);
            return ST.galaxy.universe(world.seed).galaxies[gate.toG].name;
        }, '');
    }

    function navName(world, sim) {
        const n = sim.nav || {};
        if (n.kind === 'body') return bodyName(world, n.id);
        if (n.kind === 'gate') return gateName(world, sim.s);
        if (n.kind === 'jump') return systemName(world, sim.g, n.id);
        if (n.kind === 'ship') {
            const e = sim.ents.find(function (x) { return x.id === n.id; });
            return e && e.name ? e.name : '';
        }
        return '';
    }

    function named(name) {
        return name ? { name: name } : {};
    }

    // ---- what is around ---------------------------------------------------------------------------------------------------

    // The hostile ship to fight: the locked one first, else the nearest; a patrol only when there is nobody else.
    function foe(sim, p, last) {
        const reach = last && (last.id === 'fight' || last.id === 'truce') ? R.FIGHT_OUT : R.FIGHT;
        let best = null;
        let bd = Infinity;
        for (let i = 1; i < sim.ents.length; i++) {
            const e = sim.ents[i];
            if (e.stance !== 'hostile' || !(e.hp > 0) || e.disabled > 0 || e.cloaked) continue;
            const d = far(e, p);
            if (d > reach) continue;
            if (e.id === sim.target) return e;
            const rank = d + (e.role === 'police' || e.role === 'navy' ? 1e6 : 0);
            if (rank < bd) { bd = rank; best = e; }
        }
        return best;
    }

    // A patrol lets go of a captain who gives in, so the button offers that and no fight: a shot at the law costs thousands. Only a captain who
    // has answered with "fight", or has locked and hit the patrol, wants more. An outlaw has no such way out.
    function truce(world, sim, e) {
        if (e.role !== 'police' && e.role !== 'navy') return null;
        if (e.flags.duel || (e.id === sim.target && (e.flags.firstHitBy || {})[1] !== undefined)) return null;
        const law = safe(function () { return ST.law.status(world, e.faction); }, null);
        if (!law || (law.state !== 'offender' && law.state !== 'wanted')) return null;
        return step('truce', 'truce', 'truce', 'warn', e.id, { cost: { cr: law.fine + law.bounty } });
    }

    function podsNear(sim, p) {
        return (sim.pods || []).filter(function (c) { return c.qty > 0 && !(c.life <= 1) && far(c, p) <= R.PODS; }).length;
    }

    function holdFree(world) {
        return safe(function () { return ST.ships.cargoFree(world.player, world); }, 0) >= 1;
    }

    // The rock to work on: the locked one first, else the nearest of the field the ship is in.
    function rockNear(sim, p, last) {
        const f = sim.field;
        if (!f || !f.rocks || !f.rocks.length) return null;
        const reach = f.r + (last && last.id === 'mine' ? R.FIELD_OUT : R.FIELD);
        const inside = far(f, p) <= reach;
        let best = null;
        let bd = Infinity;
        for (let i = 0; i < f.rocks.length; i++) {
            const k = f.rocks[i];
            if (k.state !== 'whole') continue;
            const d = far(k, p);
            if (!inside && !(k.id.charAt(0) === 'c' && d <= reach - f.r)) continue;
            if (k.id === sim.rockTarget) return k;
            if (d < bd) { bd = d; best = k; }
        }
        return best;
    }

    function armed(p) {
        return !p.mounts || p.mounts.some(function (m) { return m.slot === 'primary'; });
    }

    // The next hop of the course; a jump target without a course counts as one.
    function hopOf(world, sim) {
        const h = safe(function () { return ST.course.nextHop(world); }, null);
        if (h && (h.kind === 'jump' || h.kind === 'gate')) return h;
        return sim && sim.nav && sim.nav.kind === 'jump' ? { kind: 'jump', s: sim.nav.id } : null;
    }

    // null when the tank is good for the hop, 'fuel' when it is not, 'range' when this ship cannot fly it at all.
    function hopTrouble(world, s, hop, stats) {
        if (hop.kind !== 'jump') return null;
        const c = safe(function () { return ST.routes.check(ST.world.galaxy(world), s, hop.s, stats, world.player.ship.fuel); }, null);
        return c && c.ok === false ? (c.reason === 'fuel' ? 'fuel' : 'range') : null;
    }

    function allowed(world, id) {
        const r = safe(function () { return ST.law.canDock(world, id); }, null);
        return !(r && r.ok === false);
    }

    // The nearest port that lets the player in; skip: not this one (the ship is there already).
    function nearestPort(world, sim, p, skip) {
        return (sim.bodies || []).filter(function (b) { return b.dock && b.id !== skip; }).sort(function (a, b) { return far(a, p) - far(b, p); })
            .find(function (b) { return allowed(world, b.id); }) || null;
    }

    // The port of this system a ship heads for that has no course, or null: the buyer of the goods aboard, or the port where a job ends.
    // fromDock: the port just left, nothing after a jump.
    function harbour(world, fromDock) {
        const target = world.course && world.course.target;
        if (target && target !== fromDock) {
            const dest = ST.galaxy.parseId(target);
            if (dest && dest.b !== null && dest.g === world.loc.g && dest.s === world.loc.s) return target;
        }
        const row = fromDock ? safe(function () { return ST.deals.bound(world, fromDock); }, null) : null;
        if (row) return row.dockId;
        const sys = safe(function () { return ST.world.system(world).id; }, '');
        const job = safe(function () { return ST.missions.active(world); }, []).map(function (m) {
            const d = safe(function () { return ST.missions.describe(world, m).dest; }, null);
            return d && d.dockId && d.systemId === sys && d.dockId !== fromDock && allowed(world, d.dockId) ? { id: d.dockId, day: m.deadline } : null;
        }).filter(Boolean).sort(function (a, b) { return a.day - b.day; })[0];
        if (job) return job.id;
        const p = fromDock ? null : safe(function () { return ST.deals.port(world); }, null);
        return p ? p.dockId : null;
    }

    function lowTank(world) {
        return safe(function () {
            const st = ST.ships.stats(world.player.ship);
            return st.fuel > 0 && world.player.ship.fuel < st.fuel * R.LOW;
        }, false);
    }

    // ---- in flight --------------------------------------------------------------------------------------------------------

    // Landing: ready, or a port in reach that only wants the ship slower. The dock action brakes by itself (ST.flowSpaceActions).
    function landing(world, sim, p, last) {
        const info = safe(function () { return ST.sim.landInfo(sim, world); }, null);
        // a ship that has just been told to brake is slow only well below the limit: the word on the button must not change to and fro
        const v = (ST.sim.C && ST.sim.C.DOCK_SPEED) || 80;
        const fast = !!last && last.key === K + 'brake' && !!info && info.kind === 'ready' && last.targetId === info.bodyId && !(p.stats.autodock > 0) && far({ x: p.vx, y: p.vy }, { x: 0, y: 0 }) > v * R.SLOW;
        if (info && info.kind === 'ready' && !fast) return step('land', 'land', 'dock', 'good', info.bodyId, named(bodyName(world, info.bodyId)));
        if (fast || (info && info.kind === 'blocked' && info.reason === 'too_fast')) return step('land', 'brake', 'dock', 'good', info.bodyId, named(bodyName(world, info.bodyId)));
        // somebody hunts the ship: the button stays and says why the port keeps its doors shut
        if (info && info.kind === 'blocked' && info.reason === 'hostiles') return step('land', 'land', 'dock', 'warn', info.bodyId, named(bodyName(world, info.bodyId)));
        if (info || !last || last.id !== 'land') return null;
        const b = sim.bodies.find(function (x) { return x.id === last.targetId; });
        return b && b.land > 0 && far(b, p) <= b.land * R.LAND_OUT ? last : null;
    }

    // Is the ship at its navigation target, so that flying there makes no sense any more?
    function arrived(world, sim, p) {
        const n = sim.nav;
        const d = far(n, p);
        if (n.kind === 'ship') return d <= R.SHIP;
        if (n.kind === 'field') {
            const at = safe(function () { return ST.simMining.navPoint(sim, n.id); }, null);
            return !at || d <= at.stand + 60;
        }
        if (n.kind !== 'body') return false;
        const b = sim.bodies.find(function (x) { return x.id === n.id; });
        return !b || d <= (b.land || b.r || 0);
    }

    function flyStep(world, sim) {
        const n = sim.nav;
        let name = 'fly_' + n.kind;
        if (n.kind === 'body') {
            const b = sim.bodies.find(function (x) { return x.id === n.id; });
            name = b && b.dock ? 'fly_port' : 'fly_body';
        } else if (n.kind === 'field' && n.id === 'lair') {
            name = 'fly_lair';
        }
        return step('fly', name, 'autopilot', 'normal', n.id, named(navName(world, sim)));
    }

    // A hop that needs more fuel than there is, or a nearly empty tank without a course: first to a port, and where there is none, call for help.
    function refuel(world, sim, p) {
        const b = nearestPort(world, sim, p);
        if (!b) return step('sos', 'sos', 'sos', 'warn');
        if (sim.nav && sim.nav.kind === 'body' && sim.nav.id === b.id) return null;
        return step('fly', 'fuel', 'autopilot', 'warn', b.id, named(bodyName(world, b.id)));
    }

    function course(world, sim, p, last) {
        const hop = hopOf(world, sim);
        const n = sim.nav || {};
        const onHop = !!hop && (!n.kind || (n.kind === hop.kind && (hop.kind === 'gate' || n.id === hop.s)));
        const there = !!n.kind && n.kind !== 'jump' && n.kind !== 'gate' && arrived(world, sim, p);
        if (hop && (onHop || there)) {
            const trouble = hopTrouble(world, sim.s, hop, p.stats);
            if (trouble === 'range') return step('choose', 'replan', 'map', 'warn');
            const first = trouble === 'fuel' ? refuel(world, sim, p) : null;
            if (first) return first;
            const name = named(hop.kind === 'gate' ? gateName(world, sim.s) : systemName(world, sim.g, hop.s));
            if (hop.kind === 'gate') {
                const g = sim.bodies.find(function (b) { return b.kind === 'gate'; });
                const C = ST.sim.C || {};
                const near = g && far(g, p) <= (C.GATE_RANGE || 600) * (last && last.key === K + 'gate' ? 1.2 : 1);
                return near ? step('jump', 'gate', 'jump', 'good', null, name) : step('fly', 'fly_gate', 'autopilot', 'normal', null, name);
            }
            const cj = safe(function () { return ST.sim.canJump(sim, world); }, { ok: true });
            const slack = last && last.id === 'jump' && cj && cj.reason === 'near_body' && cj.need <= R.JUMP_SLACK;
            if ((cj && cj.ok) || slack) return step('jump', 'jump', 'jump', 'good', hop.s, name);
            return step('fly', 'fly_jump', 'autopilot', 'normal', hop.s, name);
        }
        if (!hop && lowTank(world) && (!n.kind || there)) {
            const s = refuel(world, sim, p);
            if (s) return s;
        }
        if (n.kind && !there) return flyStep(world, sim);
        const denied = there && n.kind === 'body' && sim.bodies.some(function (b) { return b.id === n.id && b.dock; });
        return denied ? step('choose', 'other', 'map', 'normal') : step('choose', 'choose', 'map', 'normal');
    }

    function inFlight(world, sim, last) {
        const p = sim.ents && sim.ents[0];
        if (!p || sim.end || !(p.hp > 0)) return wait('wait');
        if (sim.travel) return wait('travel', named(navName(world, sim)));
        if (p.flags && p.flags.docking) return wait('docking', named(bodyName(world, p.flags.docking.dockId)));
        if (sim.jump) return wait('charging', named(sim.jump.gate ? gateName(world, sim.s) : systemName(world, sim.g, sim.jump.toS)));
        if (sim.signal && sim.signal.state === 'ready') return step('answer', 'signal', 'hail', 'good');
        if (sim.hail && sim.hail.state === 'incoming') return step('answer', 'answer', 'hail', 'good', sim.hail.from);
        if (p.disabled > 0) return wait('stunned');
        const e = foe(sim, p, last);
        if (e) return truce(world, sim, e) || step('fight', 'fight', 'fight', 'fight', e.id);
        if (sim.janus && sim.janus.active) return wait('wait');
        if (sim.sweep) return wait('sweeping');
        if (sim.flags && sim.flags.routeFlight) return wait('auto', named(navName(world, sim)));
        if (sim.flags && sim.flags.routePaused && world.course && sim.nav.kind && sim.nav.kind !== 'gate' &&
            !sim.autopilot && !ST.sim.warpBlock(sim)) return step('fly', 'resume', 'autopilot', 'good', sim.nav.id, named(navName(world, sim)));
        const room = holdFree(world);
        const pods = room ? podsNear(sim, p) : 0;
        if (pods) return step('collect', 'collect', 'sweep', 'good', null, { n: pods });
        const land = landing(world, sim, p, last);
        const forPort = !!land && !!sim.nav && sim.nav.kind === 'body' && sim.nav.id === land.targetId;
        if (sim.autopilot) {
            // an autopilot that lands by itself is left alone, one that only flies there offers the landing
            return forPort && land.key === K + 'land' && !(sim.flags && sim.flags.dockOnArrive) ? land : wait('auto', named(navName(world, sim)));
        }
        if (forPort) return land;
        const rock = room && armed(p) ? rockNear(sim, p, last) : null;
        if (rock) return step('mine', 'mine', 'mine', 'normal', rock.id);
        return land || course(world, sim, p, last);
    }

    // ---- in port ----------------------------------------------------------------------------------------------------------

    function docked(world, dockId) {
        const hop = hopOf(world, null);
        if (hop) {
            const stats = safe(function () { return ST.ships.stats(world.player.ship); }, null);
            const s = world.loc.s;
            if (stats && hopTrouble(world, s, hop, stats) === 'fuel') return step('docked', 'refuel', 'refuel', 'warn');
            const name = hop.kind === 'gate' ? gateName(world, s) : systemName(world, world.loc.g, hop.s);
            return step('docked', 'launch', 'launch', 'good', null, named(name));
        }
        const dest = safe(() => ST.course.destination(world), null);
        if (dest && dest.id !== dockId) return step('docked', 'launch', 'launch', 'good', null, named(dest.name));
        const best = safe(function () { return ST.deals.best(world, dockId); }, null);
        if (best && best.rows && best.rows.length) return step('docked', 'market', 'market', 'good');
        return step('docked', 'map', 'map', 'normal');
    }

    // The next step. sim is null in port (dockId defaults to the port the player is in). last is the step shown so far, or nothing: it only
    // makes the distances sticky, so that a ship on the edge of one does not see two answers in turn. Pure: neither world nor sim change.
    function of(world, sim, dockId, last) {
        if (!world) return wait('wait');
        if (!sim) return docked(world, dockId || (world.loc && world.loc.dock) || null);
        return inFlight(world, sim, last || null);
    }

    // ---- the step on display ------------------------------------------------------------------------------------------------

    const shown = new WeakMap();

    function mark(s) {
        return s.key + '|' + s.action;
    }

    // The step every display and the handler of the button share: of() with its own last answer. A step that has just been replaced does not
    // come back within BOUNCE seconds, except a fight or a call.
    function now(world, sim) {
        if (!sim) return of(world, null, null, null);
        const m = shown.get(sim);
        const next = of(world, sim, null, m ? m.step : null);
        if (m && mark(next) !== mark(m.step)) {
            const urgent = next.id === 'fight' || next.id === 'truce' || next.id === 'answer' || next.id === 'wait' || m.step.id === 'wait';
            // two words for the same deed (land, brake and land) may wait longer
            const hold = next.id === m.step.id && next.action === m.step.action ? 2 : R.BOUNCE;
            if (!urgent && mark(next) === m.before && sim.t - m.at < hold && sim.t >= m.at) return m.step;
            shown.set(sim, { step: next, before: mark(m.step), at: sim.t });
        } else {
            shown.set(sim, { step: next, before: m ? m.before : '', at: m ? m.at : sim.t });
        }
        return next;
    }

    ST.nextStep = {
        RULES: R,
        of: of,
        now: now,
        port: nearestPort,
        harbour: harbour
    };
})(typeof window !== 'undefined' ? window : globalThis);

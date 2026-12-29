/* StarTrader sim-flight: input mapping, flight model, cruise, autopilot with body avoidance, jump charge and docking. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const H = function () { return ST.sim.H; };
    const C = function () { return ST.sim.C; };

    function zeroCtl(ctl) {
        ctl.thrust = 0; ctl.turn = 0; ctl.face = null; ctl.fire = false; ctl.fire2 = false; ctl.boost = false; ctl.cruise = false;
    }

    // ---- cruise ---------------------------------------------------------------------------------------------

    function dropCruise(sim, reason) {
        if (!sim.cruise) return;
        sim.cruise = false;
        H().emit(sim, { type: 'cruise', id: 1, on: false, reason: reason });
        if (reason === 'manual' || reason === 'auto') return;
        // one message per automatic drop, naming its cause when the sim has a text for it
        const named = reason === 'fire' || reason === 'hit' || reason === 'gravity' || reason === 'mass_lock' || reason === 'disabled' || reason === 'hostiles';
        H().msg(sim, named ? 'startrader.sim.reason.' + reason : 'startrader.sim.cruise.off', {}, named ? 'warn' : 'info');
    }

    // The gravity well of a landable body: cruise cannot run closer than its landing radius (+ margin for the autopilot).
    function inGravity(sim, ent, margin) {
        for (let i = 0; i < sim.bodies.length; i++) {
            const b = sim.bodies[i];
            if (b.kind === 'gate' || !(b.land > 0)) continue;
            if (Math.hypot(b.x - ent.x, b.y - ent.y) < b.land + (margin || 0)) return true;
        }
        return false;
    }

    function cruiseAllowed(sim, ent) {
        if (ent.disabled > 0) return { ok: false, reason: 'disabled' };
        if (ent.id === 1) {
            if (ent.flags.docking) return { ok: false, reason: 'docking' };
            if (sim.jump) return { ok: false, reason: 'charging' };
            if (ST.sim.massLocked(sim)) return { ok: false, reason: 'mass_lock' };
            if (inGravity(sim, ent, 0)) return { ok: false, reason: 'gravity' };
            return { ok: true, reason: null };
        }
        const lock = C().MASS_LOCK;
        for (let i = 0; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o === ent || o.disabled > 0 || o.cloaked) continue;
            if (Math.hypot(o.x - ent.x, o.y - ent.y) <= lock && ST.sim.hostile(sim, ent, o)) return { ok: false, reason: 'mass_lock' };
        }
        return { ok: true, reason: null };
    }

    // ---- input and autopilot ------------------------------------------------------------------------------------

    function input(sim, world, inp) {
        const p = sim.ents[0];
        const ctl = p.ctl;
        const prev = sim.flags.fire2Prev;
        sim.flags.fire2Prev = !!inp.fire2;
        if (sim.end || p.disabled > 0 || p.flags.docking) {
            zeroCtl(ctl);
            return;
        }
        ctl.thrust = ST.util.clamp(Number(inp.thrust) || 0, -1, 1);
        ctl.turn = ST.util.clamp(Number(inp.turn) || 0, -1, 1);
        ctl.face = inp.aim ? ST.util.angleTo(p.x, p.y, Number(inp.aimX) || 0, Number(inp.aimY) || 0) : null;
        ctl.fire = !!inp.fire;
        ctl.fire2 = !!inp.fire2 && !prev;
        ctl.boost = !!inp.boost && p.stats.boost > 1 && p.energy > 0;
        if (sim.autopilot && (Math.abs(ctl.thrust) > 0.1 || Math.abs(ctl.turn) > 0.1)) {
            sim.autopilot = false;
            sim.flags.dockOnArrive = null;
            H().msg(sim, 'startrader.sim.ap.off');
        }
        if (sim.sweep && (Math.abs(ctl.thrust) > 0.1 || Math.abs(ctl.turn) > 0.1)) ST.simMining.setSweep(sim, false);
        if (sim.cruise && (ctl.fire || ctl.fire2)) dropCruise(sim, 'fire');
        if (inp.assist && ST.simAssist) ST.simAssist.apply(sim, p, ctl, inp);
    }

    function targetOf(sim, dest) {
        if (dest.kind === 'body') {
            const b = H().body(sim, dest.id);
            if (b) return { x: b.x, y: b.y };
        }
        return { x: Number(dest.x) || 0, y: Number(dest.y) || 0 };
    }

    function avoid(sim, ent, tx, ty, exceptId) {
        const dx = tx - ent.x;
        const dy = ty - ent.y;
        const len = Math.hypot(dx, dy);
        if (len < 1) return { x: tx, y: ty };
        const ux = dx / len;
        const uy = dy / len;
        let best = null;
        let bestAlong = Infinity;
        for (let i = 0; i < sim.bodies.length; i++) {
            const b = sim.bodies[i];
            if (b.kind === 'gate' || b.id === exceptId || (Math.abs(b.x - tx) < 1 && Math.abs(b.y - ty) < 1)) continue;
            const wx = b.x - ent.x;
            const wy = b.y - ent.y;
            const along = wx * ux + wy * uy;
            const cross = ux * wy - uy * wx;
            const reach = b.r + 250;
            if (Math.hypot(wx, wy) < reach || along < 0 || along > len + reach) continue;
            if (Math.abs(cross) < reach && along < bestAlong) {
                bestAlong = along;
                best = { b: b, cross: cross };
            }
        }
        if (!best) return { x: tx, y: ty };
        const side = best.cross > 0 ? -1 : 1;
        const nx = -uy * side;
        const ny = ux * side;
        const rad = best.b.r + 400;
        return { x: best.b.x + nx * rad, y: best.b.y + ny * rad };
    }

    function steer(sim, ent, dest, stop) {
        const t = targetOf(sim, dest);
        const wp = avoid(sim, ent, t.x, t.y, dest.kind === 'body' ? dest.id : undefined);
        const d = Math.hypot(t.x - ent.x, t.y - ent.y);
        const face = Math.atan2(wp.y - ent.y, wp.x - ent.x);
        const A = ent.stats.accel;
        const km = 1 + (C().CRUISE_MULT - 1) * (ent.flags.cruiseT || 0);
        const cap = ent.stats.speed * km;
        // Brake against the target's speed along the approach, or a moving ship stays just out of reach.
        const drift = dest.vx || dest.vy ? dest.vx * Math.cos(face) + dest.vy * Math.sin(face) : 0;
        const vd = Math.min(cap, Math.max(0, drift + Math.sqrt(2 * A * Math.max(0, d - (stop || 0)))));
        const vf = ent.vx * Math.cos(ent.heading) + ent.vy * Math.sin(ent.heading);
        let thrust = vf < vd ? 1 : (vf > vd + 5 ? -1 : 0);
        if (thrust > 0 && Math.abs(ST.util.wrapAngle(face - ent.heading)) > 0.6) thrust = 0.2;
        ent.ctl.face = face;
        ent.ctl.turn = 0;
        ent.ctl.thrust = thrust;
        return d;
    }

    // Why the autopilot must not cruise now: inside a gravity well, or another ship in the path (a ram at cruise speed kills).
    function cruiseBlock(sim, p) {
        if (inGravity(sim, p, 200)) return 'gravity';
        const speed = Math.hypot(p.vx, p.vy);
        const reach = Math.max(C().CRUISE_CLEAR, 3 * speed);
        const ux = speed > 1 ? p.vx / speed : Math.cos(p.heading);
        const uy = speed > 1 ? p.vy / speed : Math.sin(p.heading);
        for (let i = 1; i < sim.ents.length; i++) {
            const o = sim.ents[i];
            if (o.hp <= 0) continue;
            const wx = o.x - p.x;
            const wy = o.y - p.y;
            const along = wx * ux + wy * uy;
            if (along < -300 || along > reach) continue;
            if (Math.abs(ux * wy - uy * wx) < 500 + o.stats.radius + p.stats.radius) return 'traffic';
        }
        return null;
    }

    function setCruiseAuto(sim, p, d) {
        const V = p.stats.speed;
        const block = cruiseBlock(sim, p);
        if (sim.cruise && block) {
            dropCruise(sim, 'auto');
            sim.flags.cruiseHold = sim.t + C().CRUISE_HOLD;
        } else if (!sim.cruise && d > 2500 + 12 * V && !block && sim.t >= (sim.flags.cruiseHold || 0) && cruiseAllowed(sim, p).ok) {
            sim.cruise = true;
            H().emit(sim, { type: 'cruise', id: 1, on: true, reason: 'auto' });
        } else if (sim.cruise && d < 12 * V) {
            dropCruise(sim, 'auto');
        }
    }

    // A signal that has just become ready holds the ship for a moment: it must open before an automatic docking starts.
    const SIGNAL_HOLD = 0.5;

    function autopilot(sim, world) {
        const p = sim.ents[0];
        if (sim.sweep) {
            if (!sim.end && p.hp > 0 && p.disabled <= 0 && !p.flags.docking && !sim.jump && !sim.travel) return ST.simMining.sweep(sim, world);
            ST.simMining.setSweep(sim, false);
        }
        if (!sim.autopilot) return;
        const nav = sim.nav;
        if (sim.end || p.disabled > 0 || p.flags.docking || !nav.kind) {
            sim.autopilot = false;
            return;
        }
        const sg = sim.signal;
        if (sg && sg.state === 'ready' && sim.t - sg.readyAt < SIGNAL_HOLD) return;
        let dest;
        let stop = 0;
        let body = null;
        if (nav.kind === 'jump') {
            dest = { kind: 'jump', id: nav.id, x: nav.x, y: nav.y };
        } else if (nav.kind === 'ship') {
            dest = H().trackShip(sim);
            if (!dest) return;
            stop = 180;
        } else if (nav.kind === 'field') {
            const at = ST.simMining ? ST.simMining.navPoint(sim, nav.id) : null;
            if (!at) {
                sim.autopilot = false;
                return;
            }
            dest = { kind: 'point', x: at.x, y: at.y };
            stop = at.stand;
        } else {
            body = H().body(sim, nav.id);
            if (!body) {
                sim.autopilot = false;
                return;
            }
            dest = { kind: 'body', id: body.id, x: body.x, y: body.y };
            stop = body.kind === 'gate' ? 0 : body.land - 50;
        }
        const d = steer(sim, p, dest, stop);
        setCruiseAuto(sim, p, d);
        const speed = Math.hypot(p.vx, p.vy);
        if (nav.kind === 'jump') {
            if (!canJump(sim, world).ok) return;
            sim.autopilot = false;
            H().msg(sim, 'startrader.sim.ap.arrived');
            const res = requestJump(sim, world, nav.id);
            if (!res.ok) H().msg(sim, 'startrader.sim.reason.' + res.reason, {}, 'warn');
        } else if (nav.kind === 'gate') {
            if (d > C().GATE_RANGE || speed > C().GATE_SPEED) return;
            sim.autopilot = false;
            H().msg(sim, 'startrader.sim.ap.arrived');
            const res = requestJump(sim, world, null);
            if (!res.ok) H().msg(sim, 'startrader.sim.reason.' + res.reason, {}, 'warn');
        } else if (nav.kind === 'ship' || nav.kind === 'field') {
            const settled = nav.kind === 'ship' ? Math.hypot(p.vx - dest.vx, p.vy - dest.vy) <= 40 : speed <= 40;
            if (d <= stop + 20 && settled) {
                sim.autopilot = false;
                H().msg(sim, 'startrader.sim.ap.arrived');
            }
        } else if (d <= stop && speed <= 40) {
            sim.autopilot = false;
            H().msg(sim, 'startrader.sim.ap.arrived');
            const dockNow = (p.stats.autodock > 0 || sim.flags.dockOnArrive === body.id) && body.dock;
            if (!body.dock && world.course && world.course.target === body.id) ST.course.clear(world);
            sim.flags.dockOnArrive = null;
            if (dockNow) {
                const res = requestDock(sim, world);
                if (!res.ok) H().msg(sim, 'startrader.sim.reason.' + res.reason, {}, 'warn');
            }
        }
    }

    // ---- jump rules -------------------------------------------------------------------------------------------------

    function canJumpAt(sim, x, y) {
        let need = 0;
        for (let i = 0; i < sim.bodies.length; i++) {
            const b = sim.bodies[i];
            if (b.kind === 'gate') continue;
            need = Math.max(need, b.r + C().JUMP_CLEAR - Math.hypot(b.x - x, b.y - y));
        }
        return { ok: need <= 0, need: Math.max(0, need) };
    }

    function stateBlock(sim, p) {
        if (sim.end) return 'ended';
        if (p.flags.docking) return 'docking';
        if (p.disabled > 0) return 'disabled';
        return null;
    }

    function canJump(sim) {
        const p = sim.ents[0];
        const why = stateBlock(sim, p);
        if (why) return { ok: false, reason: why, need: 0 };
        if (sim.jump) return { ok: false, reason: 'charging', need: 0 };
        const at = canJumpAt(sim, p.x, p.y);
        return at.ok ? { ok: true, reason: null, need: 0 } : { ok: false, reason: 'near_body', need: at.need };
    }

    function fail(reason, fuel, days) {
        return { ok: false, reason: reason, fuel: fuel || 0, days: days || 0, cancelled: false };
    }

    function gateCheck(sim, world, p) {
        const galaxy = ST.world.galaxy(world);
        const gate = ST.routes.gateOf(galaxy, sim.s);
        const body = H().gateBody(sim);
        if (!gate || !body) return 'no_gate';
        if (Math.hypot(p.x - body.x, p.y - body.y) > C().GATE_RANGE || Math.hypot(p.vx, p.vy) > C().GATE_SPEED) return 'gate_far';
        if (!world.player.passes.gate && world.player.credits < ST.routes.gateFee(world.seed, sim.g, gate.toG)) return 'gate_fee';
        return null;
    }

    // opts.strain lets a lane jump start with too little fuel (the strained jump of ST.world.jump, which then needs the same opts).
    function requestJump(sim, world, toS, opts) {
        const p = sim.ents[0];
        if (sim.jump) {
            H().emit(sim, { type: 'charge', id: 1, state: 'cancel', need: null, reason: 'manual' });
            H().msg(sim, 'startrader.sim.jump.cancelled');
            sim.jump = null;
            return { ok: true, reason: null, fuel: 0, days: 0, cancelled: true };
        }
        const gate = toS === null;
        let info = { fuel: 0, days: 0 };
        let strained = false;
        const why = stateBlock(sim, p);
        if (!gate) {
            if (typeof toS !== 'number' || toS === sim.s || !ST.galaxy.system(sim.info.seed, sim.g, toS)) return fail('range');
            const check = ST.routes.check(ST.world.galaxy(world), sim.s, toS, p.stats, world.player.ship.fuel);
            info = check;
            strained = !check.ok && check.reason === 'fuel' && !!check.lane && !!(opts && opts.strain === true);
            if (!check.ok && !strained) return fail(check.reason === 'fuel' ? 'fuel' : 'range', check.fuel, check.days);
            const cj = canJump(sim, world);
            if (!cj.ok) return fail(cj.reason, check.fuel, check.days);
        } else {
            if (why) return fail(why);
            const bad = gateCheck(sim, world, p);
            if (bad) return fail(bad);
        }
        if (why) return fail(why, info.fuel, info.days);
        dropCruise(sim, 'charging');
        sim.autopilot = false;
        const rate = ST.sim.massLocked(sim) ? 0.5 : 1;
        sim.jump = { charge: 0, toS: gate ? null : toS, gate: gate, rate: rate };
        if (strained) sim.jump.strain = true;
        H().emit(sim, { type: 'charge', id: 1, state: 'start', need: C().JUMP_CHARGE / rate, reason: null });
        H().msg(sim, 'startrader.sim.jump.charging');
        return { ok: true, reason: null, fuel: info.fuel, days: info.days, cancelled: false };
    }

    function cancelJump(sim, reason) {
        if (!sim.jump) return;
        sim.jump = null;
        H().emit(sim, { type: 'charge', id: 1, state: 'cancel', need: null, reason: reason });
        const named = reason === 'near_body' || reason === 'ion' || reason === 'disabled' || reason === 'gate_far';
        if (named) H().msg(sim, 'startrader.sim.reason.' + reason, {}, 'warn');
        else H().msg(sim, 'startrader.sim.jump.cancelled');
    }

    function jumpTick(sim) {
        const j = sim.jump;
        const p = sim.ents[0];
        if (!j) return;
        if (p.disabled > 0) return cancelJump(sim, 'ion');
        if (!j.gate && !canJumpAt(sim, p.x, p.y).ok) return cancelJump(sim, 'near_body');
        if (j.gate) {
            const gb = H().gateBody(sim);
            if (!gb || Math.hypot(p.x - gb.x, p.y - gb.y) > C().GATE_RANGE || Math.hypot(p.vx, p.vy) > C().GATE_SPEED) return cancelJump(sim, 'gate_far');
        }
        j.charge += C().DT * j.rate;
        if (j.charge < C().JUMP_CHARGE - 1e-9) return;
        H().emit(sim, { type: 'charge', id: 1, state: 'done', need: C().JUMP_CHARGE / j.rate, reason: null });
        H().emit(sim, { type: 'jumpout', id: 1, x: p.x, y: p.y, heading: p.heading, toS: j.gate ? null : j.toS, gate: j.gate, flags: H().flagsOf(p) });
        H().msg(sim, 'startrader.sim.jump.ready');
        sim.end = { kind: j.gate ? 'gate' : 'jump', toS: j.gate ? null : j.toS };
        if (j.strain) sim.end.strain = true;
    }

    // ---- docking ----------------------------------------------------------------------------------------------------

    // Which body the dock key means: a nav target without a port stays the target (it is never swapped for another port);
    // a port the ship is inside the range of wins over a far nav target; else the nav port, else the nearest port.
    function inDockRange(p, b, comp) {
        return Math.hypot(p.x - b.x, p.y - b.y) <= (comp ? b.r + C().DOCK_AUTO_RANGE : b.land);
    }

    function dockTarget(sim, p) {
        const comp = p.stats.autodock > 0;
        const nb = sim.nav.kind === 'body' ? H().body(sim, sim.nav.id) : null;
        const near = H().nearestDock(sim, p.x, p.y);
        if (nb && nb.dock && inDockRange(p, nb, comp)) return { body: nb };
        if (near && inDockRange(p, near, comp)) return { body: near };
        if (nb && !nb.dock) return { body: nb, noPort: true };
        return { body: nb || near, far: !!nb };
    }

    function bodyLabel(sim, b) {
        const g = b && ST.galaxy && typeof ST.galaxy.body === 'function' ? ST.galaxy.body(sim.info.seed, b.id) : null;
        return (g && g.name) || '';
    }

    // The rules of a landing without any effect: { ok, reason, deny, body, d, auto, far }.
    function dockCheck(sim, world, tg) {
        const p = sim.ents[0];
        const body = tg.body;
        const bad = function (reason, extra) {
            return Object.assign({ ok: false, reason: reason, deny: null, body: body, d: 0, auto: false, far: false }, extra || {});
        };
        if (!body) return bad('no_dock');
        if (tg.noPort) return bad('no_port', { deny: { key: 'startrader.sim.reason.no_port', params: { name: bodyLabel(sim, body) } }, d: Math.hypot(p.x - body.x, p.y - body.y) });
        if (p.disabled > 0) return bad('disabled');
        if (sim.jump) return bad('charging');
        if (p.flags.docking) return bad('docking');
        if (sim.end) return bad('ended');
        const comp = p.stats.autodock > 0;
        const d = Math.hypot(p.x - body.x, p.y - body.y);
        if (d > (comp ? body.r + C().DOCK_AUTO_RANGE : body.land)) return bad('too_far', { d: d, far: !!tg.far });
        if (!comp && Math.hypot(p.vx, p.vy) > C().DOCK_SPEED) return bad('too_fast', { d: d });
        if (ST.sim.massLocked(sim)) return bad('hostiles', { d: d });
        if (ST.law && typeof ST.law.canDock === 'function') {
            const ok = ST.law.canDock(world, body.id);
            if (ok && ok.ok === false) return bad('refused', { deny: ok.reason || null, d: d });
        }
        return { ok: true, reason: null, deny: null, body: body, d: d, auto: d > body.land, far: false };
    }

    // What the landing prompt of the HUD shows: null, or { kind: 'ready' | 'blocked' | 'noport', bodyId, reason, deny, auto }.
    function landInfo(sim, world) {
        const p = sim.ents[0];
        if (!p || sim.end || p.flags.docking || !(p.hp > 0)) return null;
        const tg = dockTarget(sim, p);
        let body = tg.body;
        if (tg.noPort || !body || !body.dock) {
            if (!tg.noPort || !body || Math.hypot(p.x - body.x, p.y - body.y) > body.land) {
                body = null;
                for (let i = 0; i < sim.bodies.length && !body; i++) {
                    const b = sim.bodies[i];
                    if (!b.dock && b.kind !== 'gate' && b.land > 0 && Math.hypot(p.x - b.x, p.y - b.y) <= b.land) body = b;
                }
                if (!body) return null;
            }
            return { kind: 'noport', bodyId: body.id, reason: 'no_port', deny: null, auto: false };
        }
        const c = dockCheck(sim, world, tg);
        if (c.reason === 'too_far') return null;
        if (c.ok) return { kind: 'ready', bodyId: body.id, reason: null, deny: null, auto: c.auto };
        return { kind: 'blocked', bodyId: body.id, reason: c.reason, deny: c.deny, auto: false };
    }

    function requestDock(sim, world) {
        const p = sim.ents[0];
        const tg = dockTarget(sim, p);
        const c = dockCheck(sim, world, tg);
        const body = c.body;
        const res = function (ok, reason, auto, deny, travel) {
            return { ok: ok, reason: reason, dockId: body ? body.id : null, auto: !!auto, deny: deny || null, travel: !!travel };
        };
        if (!c.ok && c.reason === 'too_far' && c.far) {
            // a port set as the course target that is out of range: close by the autopilot flies in, far away quick travel does
            if (c.d <= 2.2 * body.land) {
                sim.flags.dockOnArrive = body.id;
                ST.sim.setAutopilot(sim, true);
                H().msg(sim, 'startrader.sim.dock.auto');
                return res(true, null, true);
            }
            const t = ST.simTravel.start(sim, world, { dock: true });
            return t.ok ? res(true, null, true, null, true) : res(false, 'travel_unsafe');
        }
        if (!c.ok) return res(false, c.reason, false, c.deny);
        const d = c.d;
        if (d > body.land) {
            ST.sim.setNav(sim, { kind: 'body', id: body.id });
            ST.sim.setAutopilot(sim, true);
            sim.flags.dockOnArrive = body.id;
            H().msg(sim, 'startrader.sim.dock.auto');
            return res(true, null, true);
        }
        dropCruise(sim, 'docking');
        sim.autopilot = false;
        p.flags.docking = { dockId: body.id, t: 0, d0: Math.max(0, d - body.r) };
        H().msg(sim, 'startrader.sim.dock.granted');
        return res(true, null, false);
    }

    function dockTick(sim, p) {
        const dk = p.flags.docking;
        const b = H().body(sim, dk.dockId);
        dk.t += C().DT;
        if (b) {
            const d = Math.hypot(b.x - p.x, b.y - p.y);
            const speed = dk.t < C().DOCK_TIME ? (2 * dk.d0 / C().DOCK_TIME) * (1 - dk.t / C().DOCK_TIME) : 0;
            const ux = d > 1 ? (b.x - p.x) / d : 0;
            const uy = d > 1 ? (b.y - p.y) / d : 0;
            p.vx = ux * speed;
            p.vy = uy * speed;
            p.x += p.vx * C().DT;
            p.y += p.vy * C().DT;
        }
        p.ctl.thrust = 0;
        if (dk.t < C().DOCK_TIME - 1e-9) return;
        H().emit(sim, { type: 'dock', id: 1, dockId: dk.dockId, x: p.x, y: p.y, flags: H().flagsOf(p) });
        sim.end = { kind: 'dock', dockId: dk.dockId };
    }

    // ---- flight model -------------------------------------------------------------------------------------------------

    function approach(v, target, up, down) {
        if (v < target) return Math.min(target, v + up);
        return Math.max(target, v - down);
    }

    function integrate(sim, e) {
        const K = C();
        const DT = K.DT;
        const st = e.stats;
        const ctl = e.ctl;
        const flags = e.flags;
        const cruiseT = flags.cruiseT || 0;
        // A cargo unit adds 0.65 t. Limit the effect on manoeuvring for heavy freighters.
        const inertia = e.id === 1 && flags.payload > 0 ? Math.max(.68, st.mass / (st.mass + .65 * flags.payload)) : 1;
        const accel = st.accel * inertia;
        let B = 1;
        if (ctl.boost && st.boost > 1 && e.energy > 0) {
            B = st.boost;
            e.energy = Math.max(0, e.energy - st.boostEnergy * DT);
        }
        const km = 1 + (K.CRUISE_MULT - 1) * cruiseT;
        const W = st.turn * Math.sqrt(inertia) * DT * (cruiseT > 0.5 ? 0.5 : 1);
        e.heading = typeof ctl.face === 'number' ? ST.util.turnToward(e.heading, ctl.face, W) : ST.util.wrapAngle(e.heading + ctl.turn * W);
        const fx = Math.cos(e.heading);
        const fy = Math.sin(e.heading);
        const sp0 = Math.hypot(e.vx, e.vy);
        let vf = e.vx * fx + e.vy * fy;
        const grip = Math.exp(-K.GRIP * inertia * DT);
        const lx = (e.vx - fx * vf) * grip;
        const ly = (e.vy - fy * vf) * grip;
        if (ctl.thrust > 0) {
            vf += accel * B * km * ctl.thrust * DT; // km: contract test sim.flight.cruise needs 7.9V in 3 s, impossible without the cruise factor
        } else if (ctl.thrust < 0) {
            vf = vf > 0 ? vf + accel * ctl.thrust * DT : Math.max(vf + 0.5 * accel * ctl.thrust * DT, -K.REVERSE_MAX * st.speed);
        } else {
            vf *= Math.exp(-K.DRAG * DT);
        }
        e.vx = fx * vf + lx;
        e.vy = fy * vf + ly;
        const cap = st.speed * km * B;
        const sp = Math.hypot(e.vx, e.vy);
        if (sp > cap) {
            // Thrust may not push the speed past max(cap, previous speed) (contract test sim.flight.cap: never above 1.001 cap);
            // any excess that already existed decays with the exponential soft cap.
            let goal = ctl.thrust > 0 && sp > sp0 ? Math.max(cap, sp0) : sp;
            if (goal > cap) goal = cap + (goal - cap) * Math.exp(-K.SOFT_CAP * DT);
            const k = goal / sp;
            e.vx *= k;
            e.vy *= k;
        }
        e.x += e.vx * DT;
        e.y += e.vy * DT;
    }

    function cruiseRamp(sim, e) {
        const on = e.id === 1 ? sim.cruise : e.ctl.cruise;
        const t = e.flags.cruiseT || 0;
        const next = approach(t, on && e.disabled <= 0 ? 1 : 0, C().DT / C().CRUISE_SPOOL, 4 * C().DT / C().CRUISE_SPOOL) /* fast ramp-down: contract test sim.flight.cruise needs <= 1.05V within 1.5 s of a lock */;
        if (next > 0 || t > 0) e.flags.cruiseT = next;
    }

    function playerGuards(sim, p) {
        if (!sim.cruise) return;
        const c = cruiseAllowed(sim, p);
        if (!c.ok && c.reason !== 'docking' && c.reason !== 'charging') dropCruise(sim, c.reason);
    }

    function npcTimers(sim, e) {
        const f = e.flags;
        if (f.remove || e.disabled > 0) {
            f.jumpT = 0;
            f.dockT = 0;
            return;
        }
        const st = e.ai.state;
        if ((st === 'jumpout' || st === 'flee' || st === 'leave') && canJumpAt(sim, e.x, e.y).ok) {
            f.jumpT = (f.jumpT || 0) + C().DT;
            if (f.jumpT >= 3 - 1e-9) {
                H().emit(sim, { type: 'jumpout', id: e.id, x: e.x, y: e.y, heading: e.heading, toS: null, gate: false, flags: H().flagsOf(e) });
                f.remove = 'jump';
            }
        } else {
            f.jumpT = 0;
        }
        const b = st === 'dock' && e.ai.dest ? H().body(sim, e.ai.dest.id) : null;
        if (b && Math.hypot(b.x - e.x, b.y - e.y) <= b.land - 100 && Math.hypot(e.vx, e.vy) <= C().DOCK_SPEED) {
            f.dockT = (f.dockT || 0) + C().DT;
            if (f.dockT >= 2 - 1e-9) {
                H().emit(sim, { type: 'dock', id: e.id, dockId: b.id, x: e.x, y: e.y, flags: H().flagsOf(e) });
                f.remove = 'dock';
            }
        } else {
            f.dockT = 0;
        }
    }

    function move(sim, world) {
        const ents = sim.ents;
        for (let i = 0; i < ents.length; i++) {
            const e = ents[i];
            if (e.hp <= 0) continue;
            const wasDisabled = e.disabled > 0;
            ST.simHit.regen(sim, e, C().DT);
            if (e.disabled > 0 || wasDisabled) {
                zeroCtl(e.ctl);
                if (e.flags.jumpT) e.flags.jumpT = 0;
            }
            if (e.id === 1) {
                if (sim.tick % 30 === 1 || e.flags.payload === undefined) e.flags.payload = ST.ships.cargoUsed(world.player, world);
                playerGuards(sim, e);
                if (e.flags.docking && !sim.end) {
                    cruiseRamp(sim, e);
                    dockTick(sim, e);
                    continue;
                }
            }
            cruiseRamp(sim, e);
            if (e.cloaked) {
                e.energy = Math.max(0, e.energy - e.stats.cloakEnergy * C().DT);
                if (e.energy <= 0) {
                    e.cloaked = false;
                    if (e.id === 1) H().msg(sim, 'startrader.sim.cloak.off');
                }
            }
            if (sim.end && e.id === 1) continue;
            integrate(sim, e);
            if (e.id === 1) jumpTick(sim);
            else npcTimers(sim, e);
        }
    }

    ST.simFlight = {
        input: input,
        autopilot: autopilot,
        move: move,
        steer: steer,
        avoid: avoid,
        cruiseAllowed: cruiseAllowed,
        canJumpAt: canJumpAt,
        canJump: canJump,
        requestJump: requestJump,
        requestDock: requestDock,
        landInfo: landInfo,
        dropCruise: dropCruise,
        cancelJump: cancelJump,
        zeroCtl: zeroCtl
    };
})(typeof window !== 'undefined' ? window : globalThis);

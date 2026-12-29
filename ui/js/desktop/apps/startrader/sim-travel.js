/* StarTrader sim-travel: quick travel inside a system (spool, travel, drop-out) and the encounter that can interrupt it. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const H = function () { return ST.sim.H; };
    const K = function () { return ST.sim.C; };
    const T = Object.freeze({
        SPOOL: 0.6, TRAVEL: 1.4, DROP: 0.5, STAND: 0.85, GATE_STAND: 350, SHIP_STAND: 700, MIN_TRIP: 2500, DROP_SPEED: 40,
        ENC_MIN: 0.3, ENC_MAX: 0.7, CHANCE_BASE: 0.14, CHANCE_PER_SEC: 0.062, CHANCE_CAP: 0.5, CLEAR: 800, RAID_SHARE: 0.4
    });
    const KINDS = Object.freeze(['pirate', 'police', 'trader', 'distress', 'derelict', 'hunter']);
    const DERELICT_HULLS = ['mule', 'packhorse', 'caravel'];

    function clamp(v, lo, hi) {
        return v < lo ? lo : v > hi ? hi : v;
    }

    function cargoValue(cargo) {
        let v = 0;
        Object.keys(cargo || {}).forEach(function (id) {
            const g = ST.goods && ST.goods.get ? ST.goods.get(id) : null;
            const q = cargo[id] && typeof cargo[id] === 'object' ? cargo[id].qty : cargo[id];
            if (g && q > 0) v += q * g.base;
        });
        return v;
    }

    // ---- rules ----------------------------------------------------------------------------------------------------

    // Why quick travel may not start now: a reason code, or null. 'travel_unsafe' is the family of hostiles, a hail and an alert.
    function block(sim) {
        const p = sim.ents[0];
        if (sim.end) return 'ended';
        if (p.disabled > 0) return 'disabled';
        if (p.flags.docking) return 'docking';
        if (sim.jump) return 'charging';
        if (sim.travel) return 'busy';
        if (ST.sim.warpBlock(sim)) return 'travel_unsafe';
        return null;
    }

    // The mining field or the lair the nav target means: { id, x, y, r, stand } or null when it is gone.
    function fieldPoint(sim) {
        return ST.simMining ? ST.simMining.navPoint(sim, sim.nav.id) : null;
    }

    // Where the ship drops out for the navigation target: { x, y, heading, kind } or { close: true } or null.
    function arrival(sim, p) {
        const nav = sim.nav;
        if (!nav || !nav.kind) return null;
        let out = null;
        if (nav.kind === 'jump') {
            out = { x: nav.x, y: nav.y, heading: Math.atan2(nav.y - p.y, nav.x - p.x), kind: 'jump' };
        } else if (nav.kind === 'ship' || nav.kind === 'field') {
            if (nav.kind === 'ship' && !H().trackShip(sim)) return null;
            // drops out short of the stricken ship, the mining field or the lair; the last stretch is flown
            const at = nav.kind === 'field' ? fieldPoint(sim) : null;
            if (nav.kind === 'field' && !at) return null;
            const stand = at ? at.stand : T.SHIP_STAND;
            const a = Math.atan2(p.y - nav.y, p.x - nav.x);
            out = { x: nav.x + Math.cos(a) * stand, y: nav.y + Math.sin(a) * stand, heading: a + Math.PI, kind: nav.kind };
        } else {
            const b = H().body(sim, nav.id);
            if (!b) return null;
            const R = b.kind === 'gate' ? T.GATE_STAND : T.STAND * b.land;
            const base = Math.atan2(p.y - b.y, p.x - b.x);
            let at = null;
            for (let k = 0; k < 16 && !at; k++) {
                const a = base + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.35;
                const x = b.x + Math.cos(a) * R;
                const y = b.y + Math.sin(a) * R;
                const clear = sim.bodies.every(function (o) {
                    return o === b || o.kind === 'gate' || Math.hypot(o.x - x, o.y - y) >= (o.land || o.r) + 300;
                });
                if (clear) at = { x: x, y: y };
            }
            if (!at) at = { x: b.x + Math.cos(base) * R, y: b.y + Math.sin(base) * R };
            out = { x: at.x, y: at.y, heading: Math.atan2(b.y - at.y, b.x - at.x), kind: nav.kind };
        }
        if (Math.hypot(out.x - p.x, out.y - p.y) < T.MIN_TRIP) return { close: true };
        return out;
    }

    // ---- the encounter roll -----------------------------------------------------------------------------------------------

    // dist: the length of the trip (optional); a longer trip meets more traffic, x clamp(dist / 8000, 0.5, 1.5).
    function chance(sim, world, trip, dist) {
        const info = sim.info;
        const last = sim.flags.travelLastEnc;
        if (last !== undefined && trip - last <= 1) return 0;
        let p = T.CHANCE_BASE + T.CHANCE_PER_SEC * (5 - clamp(info.security, 0, 5));
        if (info.war) p += 0.04;
        if (info.frontline) p += 0.05;
        if (info.haven) p += 0.03;
        const law = H().lawState(world, info.owner);
        if (law === 'wanted' || law === 'fugitive') p += 0.12;
        p += Math.min(0.08, cargoValue(world.player && world.player.cargo) / 200000);
        p *= info.difficulty === 'easy' ? 0.8 : (info.difficulty === 'hard' ? 1.2 : 1);
        if (Number.isFinite(dist)) p *= clamp(dist / 8000, 0.5, 1.5);
        if (sim.flags.starter && sim.t < K().STARTER_GRACE) p *= 0.5;
        return clamp(p, 0, T.CHANCE_CAP);
    }

    function weights(sim, world) {
        const info = sim.info;
        const law = H().lawState(world, info.owner);
        const wanted = law === 'wanted' || law === 'fugitive';
        // A notorious player draws hunters: x(1 + n/50) when wanted, and from n >= 50 even an offender gets a modest weight.
        const n = ST.player && typeof ST.player.notoriety === 'function' ? ST.player.notoriety(world) : 0;
        const hunter = (law === 'fugitive' ? 2 : (wanted ? 1.2 : (law === 'offender' && n >= 50 ? 0.6 : 0))) * (wanted ? 1 + n / 50 : 1);
        return [
            ['pirate', 0.5 + 0.8 * (5 - clamp(info.security, 0, 5)) + (info.haven ? 1.5 : 0)],
            ['police', info.owner && info.security >= 1 ? 0.6 * info.security * (wanted ? 2 : 1) : 0],
            ['trader', 1 + 0.6 * (info.traffic || 0)],
            ['distress', 0.5],
            ['derelict', 0.4],
            ['hunter', hunter]
        ];
    }

    // The roll of one trip: deterministic from the sim seed, the system, the minute of the world clock and the trip counter.
    function roll(sim, world, trip, dist) {
        const r = ST.rng.stream(sim.info.seed, 'travel', sim.info.systemId, Math.floor(world.day * 1440), trip);
        const forced = sim.flags.travelForce;
        const hit = r.next() < chance(sim, world, trip, dist);
        const f = r.range(T.ENC_MIN, T.ENC_MAX);
        const pick = r.weighted(weights(sim, world), function (row) { return row[1]; });
        const kind = pick ? pick[0] : 'trader';
        // last draw of the stream (the earlier ones keep their values): 40 % of the pirates attack at once instead of demanding
        const raid = r.next() < T.RAID_SHARE;
        if (forced) return { enc: true, f: f, kind: KINDS.indexOf(forced) >= 0 ? forced : kind, raid: raid };
        return { enc: hit, f: f, kind: hit ? kind : null, raid: raid };
    }

    // ---- spawning an encounter ---------------------------------------------------------------------------------------------

    function nearSpec(spec, dist) {
        spec.at = { kind: 'near', id: 1, dist: dist };
        return spec;
    }

    function spawnEncounter(sim, world, kind, raid) {
        const info = sim.info;
        let made = 0;
        H().withRng(sim, function (r) {
            const go = function (spec) {
                const e = ST.sim.spawnWith(sim, world, spec, r, true);
                if (e) made += 1;
                return e;
            };
            if (kind === 'pirate') {
                const n = info.danger >= 2 ? 2 : 1;
                for (let i = 0; i < n; i++) {
                    const spec = nearSpec(ST.simTraffic.pirateSpec(sim, world, r, null), 1900 + 300 * i);
                    // it comes and makes its demand (a friend of the clan is passed by); a raid opens fire at once, except under Easy protection
                    spec.ai = { state: raid === true && !H().starterProtected(sim) ? 'attack' : 'pursue', target: 1 };
                    go(spec);
                }
            } else if (kind === 'police') {
                // the flight rule: a faction scans at most once per visit and only by its scan chance; otherwise the patrol passes
                // no scan, no encounter: the trip simply goes on
                const f = info.owner;
                if (f && !sim.flags.scanned[f] && r.chance(ST.law && typeof ST.law.scanChance === 'function' ? ST.law.scanChance(world, f, info.security) : 0.5)) {
                    const e = go(nearSpec({ role: 'police', ai: { state: 'patrol' } }, 800));
                    if (e) ST.simHails.request(sim, world, e, 'police', { faction: e.faction, reason: 'scan' });
                }
            } else if (kind === 'hunter') {
                go(nearSpec({ role: 'hunter', ai: { state: 'pursue', target: 1 } }, 2200));
            } else if (kind === 'trader') {
                const e = go(nearSpec({ role: 'trader' }, 1000));
                if (e && ST.simHails.request(sim, world, e, 'trader', { reason: 'greet' })) sim.flags.lastGreet = sim.t;
            } else if (kind === 'distress') {
                const trap = r.chance(ST.dialogue && typeof ST.dialogue.trapChance === 'function' ? ST.dialogue.trapChance(world, info.security) : 0.15 + 0.07 * (5 - info.security));
                go(nearSpec({ role: r.chance(0.5) ? 'trader' : 'civ', disabled: 1e9, flags: { distress: { trap: trap } }, ai: { state: 'idle' } }, 1600));
            } else if (kind === 'derelict') {
                const hull = r.pick(DERELICT_HULLS);
                const e = go(nearSpec({ role: 'civ', hull: hull, faction: null, disabled: 1e9, flags: { derelict: true }, ai: { state: 'idle' },
                    cargo: ST.simTraffic.cargoFor(sim, 'trader', hull, r) }, 1200));
                if (e) e.npc = null;
            }
        });
        return made > 0;
    }

    // ---- start, tick -----------------------------------------------------------------------------------------------------------

    function pushClear(sim, x, y) {
        let px = x;
        let py = y;
        for (let pass = 0; pass < 2; pass++) {
            for (let i = 0; i < sim.bodies.length; i++) {
                const b = sim.bodies[i];
                const need = b.r + T.CLEAR;
                const d = Math.hypot(px - b.x, py - b.y);
                if (d < need) {
                    const u = d > 1 ? { x: (px - b.x) / d, y: (py - b.y) / d } : { x: 1, y: 0 };
                    px = b.x + u.x * need;
                    py = b.y + u.y * need;
                }
            }
        }
        return { x: px, y: py };
    }

    function start(sim, world, opts) {
        const p = sim.ents[0];
        const o = opts || {};
        if (!sim.nav.kind) return { ok: false, reason: 'no_nav', fallback: false };
        const why = block(sim);
        if (why) return { ok: false, reason: why, fallback: why === 'travel_unsafe' };
        const a = arrival(sim, p);
        if (!a) return { ok: false, reason: 'no_nav', fallback: false };
        if (a.close) return { ok: false, reason: 'close', fallback: true, silent: true };
        sim.flags.travelIntrAt = null;
        const trip = (sim.flags.trips || 0) + 1;
        sim.flags.trips = trip;
        const res = roll(sim, world, trip, Math.hypot(a.x - p.x, a.y - p.y));
        const total = T.SPOOL + T.TRAVEL + T.DROP;
        sim.travel = {
            phase: 'spool', to: sim.nav.id, ship: sim.nav.kind === 'ship', t: 0, total: total, from: { x: p.x, y: p.y }, at: { x: a.x, y: a.y },
            heading: a.heading, trip: trip, enc: res.enc ? res.kind : null, raid: res.raid === true, f: res.f, dock: !!o.dock, arrive: { x: a.x, y: a.y }
        };
        ST.simFlight.dropCruise(sim, 'auto');
        if (sim.speed !== 1) ST.sim.setSpeed(sim, 1);
        sim.autopilot = false;
        sim.flags.dockOnArrive = null;
        H().emit(sim, { type: 'travel', id: 1, state: 'start', to: sim.nav.id, x: p.x, y: p.y, tx: a.x, ty: a.y, total: total });
        return { ok: true, reason: null, fallback: false, trip: trip, enc: sim.travel.enc };
    }

    function cancel(sim, silent) {
        if (!sim.travel) return;
        delete sim.flags.routeFlight;
        sim.travel = null;
        H().emit(sim, { type: 'travel', id: 1, state: 'cancel' });
        if (!silent) H().msg(sim, 'startrader.sim.travel.cancel', {}, 'warn');
    }

    // The ship leaves the travel at its drop-out place: the target's, or where an encounter caught it.
    function dropOut(sim, world, tv, p) {
        let x = tv.arrive.x;
        let y = tv.arrive.y;
        let heading = tv.heading;
        let kind = null;
        let frac = 1;
        if (tv.enc) {
            frac = tv.f;
            const mid = pushClear(sim, tv.from.x + (tv.arrive.x - tv.from.x) * tv.f, tv.from.y + (tv.arrive.y - tv.from.y) * tv.f);
            const keep = { x: p.x, y: p.y };
            p.x = mid.x;
            p.y = mid.y;
            if (spawnEncounter(sim, world, tv.enc, tv.raid)) {
                kind = tv.enc;
                x = mid.x;
                y = mid.y;
                heading = Math.atan2(tv.arrive.y - tv.from.y, tv.arrive.x - tv.from.x);
            } else {
                p.x = keep.x;
                p.y = keep.y;
                frac = 1;
            }
        }
        const speed = T.DROP_SPEED;
        p.x = x;
        p.y = y;
        p.heading = heading;
        p.vx = Math.cos(heading) * speed;
        p.vy = Math.sin(heading) * speed;
        const full = Math.hypot(tv.arrive.x - tv.from.x, tv.arrive.y - tv.from.y) * frac;
        sim.flags.clockExtra = (sim.flags.clockExtra || 0) + full / Math.max(1, p.stats.speed * K().CRUISE_MULT);
        if (kind) {
            sim.flags.travelLastEnc = tv.trip;
            sim.flags.travelIntrAt = sim.t;
            const attack = kind === 'pirate' && tv.raid === true && !H().starterProtected(sim);
            H().msg(sim, 'startrader.sim.travel.enc.' + (attack ? 'pirate_attack' : kind), {}, kind === 'pirate' || kind === 'hunter' ? 'alert' : 'warn');
            // the captain's log: one line per encounter (what the encounter does after the hail is logged by the dialogue)
            if (world && Array.isArray(world.log) && ST.player && ST.player.log && ST.util && ST.util.text) {
                ST.player.log(world, ST.util.text('startrader.sim.travel.log.' + kind, {}));
            }
        }
        tv.landed = kind === null;
        H().emit(sim, { type: 'travel', id: 1, state: 'drop', x: x, y: y, heading: heading, enc: kind });
    }

    function finish(sim, world, tv) {
        sim.travel = null;
        if (!tv.landed && sim.flags.routeFlight) {
            sim.flags.routePaused = true;
            delete sim.flags.routeFlight;
        }
        H().emit(sim, { type: 'travel', id: 1, state: 'end', enc: tv.landed ? null : tv.enc });
        if (ST.signals) {
            if (tv.landed) ST.signals.afterTravel(sim, world, tv);
            else ST.signals.encounter(world);
        }
        if (tv.landed && tv.ship && sim.nav.kind === 'ship' && sim.nav.id === tv.to) ST.sim.setAutopilot(sim, true);
        if (tv.landed && tv.dock) {
            const b = sim.nav.kind === 'body' ? H().body(sim, sim.nav.id) : null;
            if (b && b.dock) {
                sim.flags.dockOnArrive = b.id;
                ST.sim.setAutopilot(sim, true);
                H().msg(sim, 'startrader.sim.dock.auto');
            }
        }
    }

    // Once the encounter that cut a quick travel short is over (no hail, nothing hostile) and the target is still set, say so once.
    function resumeHint(sim) {
        const at = sim.flags.travelIntrAt;
        if (at === undefined || at === null) return;
        if (!sim.nav || !sim.nav.kind || sim.end) {
            sim.flags.travelIntrAt = null;
            return;
        }
        if (sim.t - at < 2 || block(sim)) return;
        sim.flags.travelIntrAt = null;
        H().msg(sim, 'startrader.sim.travel.resume', {}, 'info');
    }

    function tick(sim, world) {
        const tv = sim.travel;
        if (!tv) return resumeHint(sim);
        const p = sim.ents[0];
        if (sim.end || !(p.hp > 0)) {
            sim.travel = null;
            return;
        }
        if (tv.ship && tv.phase !== 'drop' && (sim.nav.kind !== 'ship' || sim.nav.id !== tv.to)) return cancel(sim, false);
        const K0 = T.SPOOL;
        const K1 = T.SPOOL + T.TRAVEL;
        const prev = tv.t;
        tv.t = Math.min(tv.total, tv.t + K().DT);
        const ctl = p.ctl;
        ST.simFlight.zeroCtl(ctl);
        if (tv.t < K0 - 1e-9) {
            if (p.disabled > 0 || ST.sim.warpBlock(sim)) return cancel(sim, false);
            ctl.face = tv.heading;
            ctl.thrust = 1;
            return;
        }
        if (tv.t < K1 - 1e-9) {
            if (tv.phase === 'spool') {
                tv.phase = 'travel';
                H().emit(sim, { type: 'travel', id: 1, state: 'travel', to: tv.to, x: p.x, y: p.y, tx: tv.arrive.x, ty: tv.arrive.y, enc: tv.enc });
            }
            p.vx = 0;
            p.vy = 0;
            return;
        }
        if (tv.phase !== 'drop') {
            if (tv.ship) {
                const at = arrival(sim, tv.from);
                if (!at) return cancel(sim, false);
                if (at.close) {
                    cancel(sim, true);
                    ST.sim.setAutopilot(sim, true);
                    return;
                }
                tv.arrive = { x: at.x, y: at.y };
                tv.heading = at.heading;
            }
            tv.phase = 'drop';
            dropOut(sim, world, tv, p);
        }
        if (tv.t >= tv.total - 1e-9 && prev < tv.total) finish(sim, world, tv);
    }

    function stopRoute(sim, interrupted) {
        if (interrupted) sim.flags.routePaused = true;
        delete sim.flags.routeFlight;
        if (sim.travel && sim.travel.phase === 'spool') cancel(sim, false);
        if (sim.jump) ST.simFlight.cancelJump(sim, 'manual');
        if (sim.autopilot) ST.sim.setAutopilot(sim, false);
        else H().msg(sim, 'startrader.sim.ap.off');
    }

    // One opt-in flight, never part of a save. Each leg goes through the normal encounter, jump and landing rules.
    function follow(sim, world, input) {
        const n = sim.nav;
        const p = sim.ents[0];
        const hands = Math.abs(input.turn) > 0.1 || Math.abs(input.thrust) > 0.1 || input.fire || input.fire2 || input.boost;
        if (!world.course || !n.kind || hands || (sim.janus && sim.janus.active)) return stopRoute(sim);
        if (sim.hail || (sim.signal && sim.signal.state === 'ready') ||
            p.disabled > 0 || sim.alert >= 0.2 || ST.sim.massLocked(sim)) return stopRoute(sim, true);
        if (sim.jump || sim.travel || p.flags.docking || sim.t < 0.75) return;
        if (sim.flags.routeFlight === 'approach') {
            if (!sim.autopilot) delete sim.flags.routeFlight;
            return;
        }
        if (ST.sim.warpBlock(sim)) return stopRoute(sim, true);
        if (n.kind === 'jump') {
            const hop = ST.routes.check(ST.world.galaxy(world), sim.s, n.id, p.stats, world.player.ship.fuel);
            if (!hop.ok) {
                H().msg(sim, 'startrader.sim.reason.' + hop.reason, {}, 'warn');
                return stopRoute(sim);
            }
            if (ST.sim.canJump(sim).ok) {
                sim.flags.routeFlight = 'approach';
                if (!ST.sim.requestJump(sim, world, n.id).ok) stopRoute(sim);
                return;
            }
        }
        if (sim.flags.routeFlight === 'depart') {
            const trip = start(sim, world);
            if (trip.ok) {
                sim.flags.routeFlight = 'travel';
                return;
            }
            if (trip.reason !== 'close') return stopRoute(sim);
        }
        // A gate always needs the captain's confirmation, even with a gate pass.
        if (n.kind === 'gate') return stopRoute(sim, true);
        sim.flags.routeFlight = 'approach';
        ST.sim.setAutopilot(sim, true);
        if (n.kind === 'body') sim.flags.dockOnArrive = n.id;
    }

    ST.simTravel = {
        T: T,
        follow: follow,
        stopRoute: stopRoute,
        KINDS: KINDS,
        block: block,
        arrival: arrival,
        chance: chance,
        weights: weights,
        roll: roll,
        start: start,
        cancel: cancel,
        tick: tick
    };
})(typeof window !== 'undefined' ? window : globalThis);

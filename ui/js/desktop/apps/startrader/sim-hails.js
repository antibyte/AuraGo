/* StarTrader sim-hails: hail admission, the incoming/open/closed state machine, hail triggers and the sim effects of outcomes. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const H = function () { return ST.sim.H; };
    const K = function () { return ST.sim.C; };
    const KINDS = Object.freeze(['release', 'leave', 'attack', 'flee', 'hold', 'despawn', 'loot', 'escort', 'rescue', 'stance', 'jettison',
        'cargo', 'credits', 'crime', 'damage', 'spawn', 'ambush', 'beacon', 'reinforce', 'ultimatum', 'warn', 'close']);
    const HAIL_KINDS = ['pirate', 'police', 'trader', 'distress', 'derelict', 'smuggler', 'hunter', 'navy', 'player'];
    const GROUP_DEFAULT = { release: true, leave: true, attack: true, flee: true, stance: true };
    const STANCES = ['hostile', 'neutral', 'friendly'];
    const CRIMES = ['assault', 'piracy', 'murder', 'attack_police'];

    function dist(a, b) {
        return Math.hypot(a.x - b.x, a.y - b.y);
    }

    function groupOf(sim, ent) {
        const out = [ent.id];
        const g = ent.flags.group;
        if (g) {
            sim.ents.forEach(function (o) {
                if (o.id !== ent.id && o.flags.group === g && o.hp > 0 && o.disabled <= 0 && !o.flags.remove) out.push(o.id);
            });
        }
        return out;
    }

    function admit(sim, ent, kind, free) {
        if (!ent || ent.hp <= 0 || ent.flags.remove || HAIL_KINDS.indexOf(kind) < 0) return false;
        const p = sim.ents[0];
        if (sim.hail || sim.end || p.flags.docking || sim.jump) return false;
        if (!free) {
            if (sim.t < sim.flags.hailCool || sim.t < (ent.flags.quietUntil || 0) || ent.flags.hailed[kind]) return false;
            if (ent.disabled > 0 && kind !== 'distress' && kind !== 'derelict') return false;
            if (dist(ent, p) > K().COMM_RANGE) return false;
        }
        return true;
    }

    function begin(sim, ent, kind, data, state) {
        sim.hail = { from: ent.id, kind: kind, state: state, data: Object.assign({}, data, { group: groupOf(sim, ent) }), t: 0, prev: ent.ai.state, warns: [] };
        ST.simAi.setState(sim, ent, 'wait');
        ent.flags.hailed[kind] = true;
    }

    function request(sim, world, ent, kind, data) {
        if (!admit(sim, ent, kind, false)) return false;
        begin(sim, ent, kind, data || {}, 'incoming');
        if (kind === 'police' && data && data.reason === 'scan' && data.faction) sim.flags.scanned[data.faction] = true;
        H().emit(sim, { type: 'hail', from: ent.id, kind: kind, state: 'incoming' });
        return true;
    }

    function open(sim, world, ent, kind, data) {
        if (kind !== 'player' || !admit(sim, ent, kind, true)) return false;
        begin(sim, ent, 'player', data || {}, 'open');
        ent.flags.hailed.player = false;
        H().emit(sim, { type: 'hail', from: ent.id, kind: 'player', state: 'open' });
        return true;
    }

    // ---- outcome effects ---------------------------------------------------------------------------------------------

    function ringDestFor(sim, e) {
        const p = H().ringPoint(sim, Math.atan2(e.y, e.x));
        return { kind: 'jump', id: null, x: p.x, y: p.y };
    }

    function holdStance(sim, e, stance, until) {
        e.flags.stanceSet = { stance: stance, until: until };
        delete e.flags.provoked;
        e.stance = stance;
    }

    function leaveShip(sim, e, calm) {
        holdStance(sim, e, 'neutral', calm ? 1e9 : sim.t + 120);
        e.flags.calm = !!calm;
        e.flags.fleeing = true;
        ST.simAi.setState(sim, e, 'leave', { dest: ringDestFor(sim, e), target: 0 });
        e.ai.data.cc = ST.simFlight.cruiseAllowed(sim, e).ok;
    }

    function liveEnts(sim, ids) {
        const out = [];
        ids.forEach(function (id) {
            const e = H().ent(sim, id);
            if (e && e.hp > 0 && !e.flags.remove) out.push(e);
        });
        return out;
    }

    function targets(sim, hail, o) {
        const use = o.group !== undefined ? !!o.group : !!GROUP_DEFAULT[o.kind];
        return liveEnts(sim, use ? hail.data.group : [hail.from]);
    }

    function validCargo(c) {
        if (!c || typeof c !== 'object') return false;
        return Object.keys(c).every(function (k) { return Number.isFinite(c[k]) && c[k] >= 0; });
    }

    function defaultAmbush() {
        return [0, 1].map(function () {
            return { role: 'pirate', at: { kind: 'near', id: 1, dist: 1200 }, stance: 'hostile', ai: { state: 'attack', target: 1 } };
        });
    }

    function spawnAll(sim, world, specs) {
        let n = 0;
        H().withRng(sim, function (r) {
            specs.forEach(function (spec) { if (ST.sim.spawnWith(sim, world, spec, r, true)) n += 1; });
        });
        return n;
    }

    function reinforce(sim, world, hail, o, partner) {
        const role = o.role;
        const count = Math.floor(o.n);
        const player = sim.ents[0];
        const victim = o.target === 'partner' ? partner : player;
        if (!victim) return false;
        const faction = o.faction !== undefined ? o.faction : (role === 'pirate' ? (partner && partner.faction) : sim.info.owner);
        let moved = 0;
        sim.ents.forEach(function (e) {
            if (moved >= count || e.role !== role || e === partner || e === victim || e.hp <= 0 || e.disabled > 0 || e.flags.remove) return;
            if (faction && e.faction !== faction) return;
            if (dist(e, player) > 8000) return;
            if (role === 'pirate' && victim.id === 1) holdStance(sim, e, 'hostile', 1e9);
            ST.simAi.setState(sim, e, role === 'police' && victim.id === 1 ? 'pursue' : 'attack', { target: victim.id });
            e.flags.chaseUntil = sim.t + 60;
            moved += 1;
        });
        const delay = Math.max(0, Number(o.delay) || 0);
        for (let i = moved; i < count; i++) {
            const spec = {
                role: role, faction: faction || null, at: { kind: 'near', id: 1, dist: 3000 },
                ai: { state: role === 'police' && victim.id === 1 ? 'pursue' : 'attack', target: victim.id },
                stance: role === 'pirate' && victim.id === 1 ? 'hostile' : undefined, flags: {}
            };
            if (spec.stance === undefined) delete spec.stance;
            if (delay > 0) sim.traffic.queue.push({ spec: spec, at: sim.t + delay, free: true });
            else spawnAll(sim, world, [spec]);
        }
        H().msg(sim, 'startrader.sim.reinforcements', {}, 'warn');
        return true;
    }

    function finishClose(sim, world, hail, o) {
        const ps = liveEnts(sim, hail.data.group);
        sim.hail = null;
        sim.flags.hailCool = sim.t + (typeof o.cool === 'number' ? Math.max(0, o.cool) : K().HAIL_COOL);
        const quiet = Math.max(0, Math.min(600, Number(o.quiet) || 0));
        ps.forEach(function (e) {
            if (quiet > 0) e.flags.quietUntil = sim.t + quiet;
            if (e.flags.stanceSet && e.flags.stanceSet.spec) delete e.flags.stanceSet;
            if (e.ai.state === 'wait' && !e.flags.hold) ST.simAi.resume(sim, e);
        });
        H().emit(sim, { type: 'hail', from: hail.from, kind: hail.kind, state: 'closed' });
        (hail.warns || []).forEach(function (w) { H().emit(sim, { type: 'msg', text: w.text, level: w.level }); });
        H().recompute(sim, world, null);
    }

    function applyOne(sim, world, o) {
        const hail = sim.hail;
        const partner = H().ent(sim, hail.from);
        const p = sim.ents[0];
        const live = partner && partner.hp > 0 ? partner : null;
        switch (o.kind) {
            case 'release':
                targets(sim, hail, o).forEach(function (e) {
                    if (e.ai.state === 'wait' && !e.flags.hold) ST.simAi.resume(sim, e);
                });
                return true;
            case 'leave':
                targets(sim, hail, o).forEach(function (e) { leaveShip(sim, e, !!o.calm); });
                return true;
            case 'attack': {
                const delay = ST.util.clamp(Number(o.delay) || 0, 0, 5);
                targets(sim, hail, o).forEach(function (e) {
                    holdStance(sim, e, 'hostile', 1e9);
                    e.flags.fleeing = false;
                    e.flags.calm = false;
                    ST.simAi.setState(sim, e, 'attack', { target: 1, timer: delay });
                    e.flags.sightedT = e.flags.sightedT === undefined ? sim.t : e.flags.sightedT;
                });
                if (o.duel && live) {
                    live.flags.duel = true;
                    ST.sim.setTarget(sim, live.id);
                }
                return true;
            }
            case 'flee':
                targets(sim, hail, o).forEach(function (e) { ST.simAiRoles.startFlee(sim, e, p); });
                return true;
            case 'hold': {
                const secs = Number(o.seconds);
                if (!(secs >= 0 && secs <= 10)) return false;
                targets(sim, hail, o).forEach(function (e) {
                    ST.simAi.setState(sim, e, 'wait', { timer: secs });
                    e.flags.hold = true;
                });
                return true;
            }
            case 'despawn':
                targets(sim, hail, o).forEach(function (e) { e.flags.remove = 'hail'; });
                return true;
            case 'loot':
                if (live) {
                    live.flags.lootUntil = sim.t + 25;
                    live.flags.leaveAfter = true;
                    ST.simAi.setState(sim, live, 'loot', { target: 0 });
                }
                return true;
            case 'escort':
                if (live) {
                    holdStance(sim, live, 'friendly', 1e9);
                    live.flags.leader = 1;
                    ST.simAi.setState(sim, live, 'escort', { target: 1 });
                }
                return true;
            case 'rescue':
                if (live) {
                    live.disabled = 0;
                    live.flags.ionLoad = 0;
                    delete live.flags.distress;
                    leaveShip(sim, live, false);
                }
                return true;
            case 'stance':
                if (STANCES.indexOf(o.stance) < 0) return false;
                targets(sim, hail, o).forEach(function (e) {
                    e.flags.calm = !!o.calm;
                    holdStance(sim, e, o.stance, o.calm ? 1e9 : sim.t + 600);
                });
                return true;
            case 'jettison': {
                if ((o.from !== 'player' && o.from !== 'partner') || !validCargo(o.cargo)) return false;
                const src = o.from === 'player' ? p : live;
                if (!src) return true;
                H().withRng(sim, function (r) { ST.simHit.jettison(sim, src, o.cargo, !!o.hot, r); });
                if (o.from === 'partner' && src.cargo) {
                    Object.keys(o.cargo).forEach(function (id) { src.cargo[id] = Math.max(0, (src.cargo[id] || 0) - o.cargo[id]); });
                }
                return true;
            }
            case 'cargo': {
                if (o.dir !== 'toPartner' && o.dir !== 'fromPartner') return false;
                if (o.cargo !== 'all' && !validCargo(o.cargo)) return false;
                if (!live) return true;
                if (!live.cargo) live.cargo = {};
                if (o.cargo === 'all') {
                    if (o.dir === 'toPartner') return false;
                    live.cargo = {};
                    return true;
                }
                Object.keys(o.cargo).forEach(function (id) {
                    const delta = Math.floor(o.cargo[id]) * (o.dir === 'toPartner' ? 1 : -1);
                    live.cargo[id] = Math.max(0, (live.cargo[id] || 0) + delta);
                });
                return true;
            }
            case 'credits':
                if (!Number.isFinite(o.n)) return false;
                if (live) live.credits = Math.max(0, Math.round(live.credits + o.n));
                return true;
            case 'crime':
                if (CRIMES.indexOf(o.crime) < 0 || !Number.isFinite(o.value)) return false;
                if (live) ST.simHit.reportCrime(sim, world, o.crime, live.id, { value: o.value });
                return true;
            case 'damage': {
                if (o.target !== 'player' && o.target !== 'partner') return false;
                const t = o.target === 'player' ? p : live;
                if (!t) return true;
                const total = (Number(o.amount) || 0) + (Number(o.frac) || 0) * t.maxHp;
                const by = o.target === 'player' ? (live ? live.id : 0) : 1;
                if (o.ion) {
                    ST.simHit.addIon(sim, world, t, total, by);
                } else {
                    const res = ST.simHit.damage(sim, world, t, total, 0, by, 'blast');
                    H().emit(sim, { type: 'hit', target: t.id, by: by, x: t.x, y: t.y, dmg: total, shield: res.hull <= 0, kind: 'blast' });
                }
                return true;
            }
            case 'spawn':
                if (!Array.isArray(o.specs)) return false;
                spawnAll(sim, world, o.specs);
                return true;
            case 'ambush':
                if (o.specs !== undefined && !Array.isArray(o.specs)) return false;
                spawnAll(sim, world, o.specs && o.specs.length ? o.specs : defaultAmbush());
                if (live && live.flags.distress) live.flags.distress = { trap: false };
                return true;
            case 'beacon':
                // Help for a distress call: the ship is marked and put on the navigation; the reward (or the trap) waits for the arrival.
                if (live) {
                    live.flags.distress = {
                        trap: !!o.trap, pending: true, reward: Math.max(0, Math.round(Number(o.reward) || 0)),
                        specs: Array.isArray(o.specs) ? o.specs : [], owner: typeof o.owner === 'string' ? o.owner : ''
                    };
                    live.flags.rescuePending = true;
                    ST.sim.setNav(sim, { kind: 'ship', id: live.id });
                    H().msg(sim, 'startrader.sim.rescue.accept', {}, 'info');
                }
                return true;
            case 'reinforce':
                if (['police', 'pirate', 'navy'].indexOf(o.role) < 0 || !(o.n >= 1 && o.n <= 3)) return false;
                return reinforce(sim, world, hail, o, live);
            case 'ultimatum':
                if (!(o.seconds >= 0) || !(o.radius > 0)) return false;
                sim.flags.ultimatums.push({ from: hail.from, group: hail.data.group.slice(), at: sim.t + o.seconds, radius: o.radius });
                return true;
            case 'warn':
                if (!o.text || typeof o.text.key !== 'string') return false;
                hail.warns.push({ text: { key: o.text.key, params: o.text.params || {} }, level: ['info', 'warn', 'alert'].indexOf(o.level) >= 0 ? o.level : 'info' });
                return true;
            default:
                return false;
        }
    }

    function apply(sim, world, outcome) {
        if (!sim.hail || !outcome || typeof outcome !== 'object') return { ok: false, closed: false };
        if (KINDS.indexOf(outcome.kind) < 0) return { ok: false, closed: false };
        if (outcome.kind === 'close') {
            finishClose(sim, world, sim.hail, outcome);
            return { ok: true, closed: true };
        }
        return { ok: applyOne(sim, world, outcome), closed: false };
    }

    function applyAll(sim, world, outcomes) {
        const list = Array.isArray(outcomes) ? outcomes.slice() : [];
        if (!sim.hail) return { ok: false, closed: false, rejected: list.length };
        if (!list.some(function (o) { return o && o.kind === 'close'; })) list.push({ kind: 'close' });
        let rejected = 0;
        let closed = false;
        for (let i = 0; i < list.length && sim.hail; i++) {
            const res = apply(sim, world, list[i]);
            if (!res.ok) rejected += 1;
            if (res.closed) closed = true;
        }
        return { ok: rejected === 0, closed: closed, rejected: rejected };
    }

    // ---- tick (phase 11) ---------------------------------------------------------------------------------------------------

    function cancel(sim, world, hail) {
        const e = H().ent(sim, hail.from);
        sim.hail = null;
        sim.flags.hailCool = sim.t + K().HAIL_COOL;
        H().emit(sim, { type: 'hail', from: hail.from, kind: hail.kind, state: 'cancel' });
        if (e && e.ai.state === 'wait' && !e.flags.hold) ST.simAi.resume(sim, e);
    }

    function advance(sim, world) {
        const hail = sim.hail;
        const e = H().ent(sim, hail.from);
        if (!e || e.hp <= 0 || e.flags.remove || dist(e, sim.ents[0]) > K().HAIL_CANCEL_RANGE) return cancel(sim, world, hail);
        if (hail.state !== 'incoming') return;
        hail.t += K().DT;
        if (hail.t >= K().HAIL_INCOMING - 1e-9) {
            hail.state = 'open';
            H().emit(sim, { type: 'hail', from: hail.from, kind: hail.kind, state: 'open' });
        }
    }

    function springTrap(sim, world, e) {
        e.flags.hailed.distress = true;
        e.flags.distress = { trap: false };
        spawnAll(sim, world, defaultAmbush());
    }

    // ---- distress: the reward (or the trap) comes on the arrival at the stricken ship -----------------------------------------

    function clearShipNav(sim, e) {
        if (sim.nav && sim.nav.kind === 'ship' && sim.nav.id === e.id) ST.sim.setNav(sim, null);
    }

    function finishRescue(sim, world, e) {
        const d = e.flags.distress;
        const text = ST.util.text;
        e.flags.rescuePending = false;
        clearShipNav(sim, e);
        if (d.trap) {
            e.flags.distress = { trap: false };
            spawnAll(sim, world, d.specs && d.specs.length ? d.specs : defaultAmbush());
            H().msg(sim, 'startrader.sim.rescue.trap', {}, 'alert');
            ST.player.log(world, text('startrader.dlg.log.distress.trap', {}));
            return;
        }
        const owner = d.owner || '';
        ST.player.addCredits(world, d.reward, 'dialogue');
        if (/^g\d+-[fc]\d+$/.test(owner)) ST.player.addRep(world, owner, 4);
        const f = owner ? ST.factions.get(world.seed, owner) : null;
        ST.events.pushNews(world, { kind: 'dlg.news', text: text('startrader.dlg.news.rescue', { name: world.player.name, faction: f ? f.name : '' }), art: 'distress' });
        ST.player.log(world, text('startrader.dlg.log.distress.rescued', {}));
        H().msg(sim, 'startrader.sim.rescue.done', { cr: { cr: d.reward } }, 'info');
        e.disabled = 0;
        e.flags.ionLoad = 0;
        delete e.flags.distress;
        leaveShip(sim, e, false);
    }

    function rescueTick(sim, world) {
        const p = sim.ents[0];
        // sim.flags.rescueSlow: a pending rescue ship is near (twice the range) but the ship is faster than the boarding speed (the HUD says so)
        let slow = false;
        if (sim.end && sim.end.kind !== 'death') {
            sim.flags.rescueSlow = false;
            // leaving the system (jump, gate, dock) drops a pending rescue
            let left = false;
            sim.ents.forEach(function (e) {
                if (e.flags.distress && e.flags.distress.pending) {
                    e.flags.distress.pending = false;
                    e.flags.rescuePending = false;
                    left = true;
                }
            });
            if (left) {
                ST.sim.setNav(sim, null);
                H().msg(sim, 'startrader.sim.rescue.left', {}, 'warn');
            }
            return;
        }
        for (let i = 1; i < sim.ents.length; i++) {
            const e = sim.ents[i];
            const d = e.flags.distress;
            if (!d || !d.pending) continue;
            if (e.hp <= 0 || e.flags.remove) {
                clearShipNav(sim, e);
                continue;
            }
            if (sim.nav && sim.nav.kind === 'ship' && sim.nav.id === e.id) {
                sim.nav.x = e.x;
                sim.nav.y = e.y;
            }
            const gap = dist(e, p);
            const speed = Math.hypot(p.vx, p.vy);
            if (p.hp > 0 && !p.flags.docking && !sim.jump && gap <= K().RESCUE_RANGE && speed <= K().RESCUE_SPEED) finishRescue(sim, world, e);
            else if (p.hp > 0 && gap <= 2 * K().RESCUE_RANGE && speed > K().RESCUE_SPEED) slow = true;
        }
        sim.flags.rescueSlow = slow;
    }

    function triggers(sim, world, r) {
        const p = sim.ents[0];
        for (let i = 1; i < sim.ents.length && !sim.hail; i++) {
            const e = sim.ents[i];
            if (e.hp <= 0 || e.flags.remove || (sim.tick + e.id) % K().DECIDE !== 0) continue;
            const d = dist(e, p);
            const f = e.flags;
            if (f.distress && d <= 3000 && !f.hailed.distress) {
                if (f.distress.trap && d <= 900) springTrap(sim, world, e);
                else request(sim, world, e, 'distress', { trap: !!f.distress.trap });
            } else if (f.derelict && d <= 1500) {
                request(sim, world, e, 'derelict', {});
            } else if (f.smuggler && d <= 2500 && e.disabled <= 0 && e.stance !== 'hostile') {
                request(sim, world, e, 'smuggler', {});
            } else if (e.role === 'trader' && d <= 1200 && e.stance !== 'hostile' && e.disabled <= 0 && !f.fleeing &&
                sim.t - sim.flags.lastGreet >= 90 && r.chance(0.02)) {
                if (request(sim, world, e, 'trader', { reason: 'greet' })) sim.flags.lastGreet = sim.t;
            }
        }
    }

    function tick(sim, world, r) {
        rescueTick(sim, world);
        if (sim.hail) {
            advance(sim, world);
            return;
        }
        triggers(sim, world, r);
    }

    ST.simHails = {
        KINDS: KINDS,
        request: request,
        open: open,
        tick: tick,
        rescueTick: rescueTick,
        apply: apply,
        applyAll: applyAll
    };
})(typeof window !== 'undefined' ? window : globalThis);

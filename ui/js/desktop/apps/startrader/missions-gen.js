/* StarTrader missions-gen: deterministic mission boards, destinations, threat scaling, rewards and chain steps. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const BOARD_DAYS = 5;
    const MAX_BOARDS = 8;
    const TAKEN_CAP = 200;
    const REWARD_MIN = 100;
    const REWARD_MAX = 250000;
    const SUPPLY_GOODS_MUL = 1.1;
    // Honest work has to compete with trading (a sparrow trader makes about 350 credits a day): the lawful job types pay
    // this much more than their template rows say. Smuggling and pirate jobs keep their rows, so crime does not gain.
    const LEGAL_PAY = { courier: 3.0, cargo_supply: 2.6, passenger: 2.6, recon: 2.0, rescue: 1.7, escort: 1.7, bounty_hunt: 1.5, blockade_run: 1.3, privateer: 1.3, freight: 2.0 };
    // Smuggling pays double its row (no rank bonus); pirate raids keep their rows.
    const PAY = Object.assign({}, LEGAL_PAY, { smuggling_run: 2.0 });
    // Lawful rows earn +10 % per rank index: the combat rank for these types, the trade rank for the other lawful rows.
    const COMBAT_PAY = ['bounty_hunt', 'escort', 'privateer'];
    const HOLD_MIN = 62;
    const SHADY_GOVS = ['anarchy', 'pirate', 'corporate', 'monarchy'];
    const BLOCKADE_CARGO = ['medicine', 'munitions', 'alloys', 'fuel_cells'];
    const ROUND_TRIP = ['bounty_hunt', 'rescue', 'recon', 'pirate_raid'];
    const NPC_ROLE = { giver: 'giver', official: 'official', pirate: 'pirate', merchant: 'merchant' };
    const strengthCache = new Map();

    function D() { return ST.missionsData; }
    function text(key, params) { return ST.util.text(key, params || {}); }
    function round10(x) { return Math.round(x / 10) * 10; }
    function round1(x) { return Math.round(x * 10) / 10; }
    function hasOwn(o, k) { return !!o && Object.prototype.hasOwnProperty.call(o, k); }
    function majorIndex(key) { const m = typeof key === 'string' ? /^g\d+-f(\d+)$/.exec(key) : null; return m ? Number(m[1]) : -1; }

    // ---- strength -----------------------------------------------------------------------------

    function dpsOf(itemId) {
        const it = itemId ? ST.equipment.get(itemId) : null;
        const w = it && it.weapon;
        if (!w) return 0;
        const base = w.kind === 'beam' ? w.dmg : w.dmg * w.rate;
        return w.ion > 0 ? base * 0.5 : base;
    }

    function strengthOf(hp, shield, dps) { return (hp + shield) * (1 + dps / 20); }

    function playerStrength(world) {
        const ship = world.player.ship;
        const st = ST.ships.stats(ship);
        let dps = 0;
        ['primary', 'turret'].forEach(function (slot) {
            (ship.fit[slot] || []).forEach(function (id) { dps += dpsOf(id); });
        });
        return strengthOf(st.hp, st.shield, dps);
    }

    function npcStrength(hullId) {
        if (strengthCache.has(hullId)) return strengthCache.get(hullId);
        const h = ST.hulls.get(hullId);
        const v = h ? strengthOf(h.hp, h.shield, h.slots.primary * dpsOf('pulse_laser') + h.slots.turret * dpsOf('gun_turret')) : 0;
        strengthCache.set(hullId, v);
        return v;
    }

    function group(rng, poolArg, P, opts) {
        const o = opts || {};
        const pool = typeof poolArg === 'string' ? D().POOLS[poolArg] : poolArg;
        const list = (pool || []).slice().sort(function (a, b) { return npcStrength(a) - npcStrength(b); });
        const min = o.min || 1;
        const max = Math.max(min, o.max || min);
        const maxRatio = typeof o.maxRatio === 'number' ? o.maxRatio : 2;
        const floor = typeof o.floor === 'number' ? o.floor : 0.5;
        if (!list.length || !(P > 0)) return { hulls: [], str: 0, ratio: 0, ok: false };
        const T = P * rng.range(0.8, 1.25);
        const first = npcStrength(list[0]);
        const lo = o.leaderMin ? Math.max(0, list.indexOf(o.leaderMin)) : 0;
        let leader = lo;
        for (let i = list.length - 1; i >= lo; i--) {
            if (npcStrength(list[i]) <= T) { leader = i; break; }
        }
        const hulls = [list[leader]];
        let total = npcStrength(list[leader]);
        while (hulls.length < max && (hulls.length < min || total + first <= 1.1 * T)) {
            const limit = Math.max(T - total, first);
            let pick = 0;
            for (let i = list.length - 1; i >= 0; i--) {
                if (npcStrength(list[i]) <= limit) { pick = i; break; }
            }
            hulls.push(list[pick]);
            total += npcStrength(list[pick]);
        }
        const ratio = total / P;
        return { hulls: hulls, str: total, ratio: ratio, ok: ratio >= floor && ratio <= maxRatio && hulls.length >= min, tier: leader };
    }

    // Round-trip jobs (not privateer) need twice the one-way trip.
    function tripFactor(type) { return ROUND_TRIP.indexOf(type) >= 0 && type !== 'privateer' ? 2 : 1; }

    // Straight-line estimate in ~100-unit hops: the fallback when no route exists.
    function lineTrip(gal, a, b) {
        if (a === b) return { jumps: 0, days: 0.5, ok: false };
        const pa = ST.galaxy.parseId(a);
        const pb = ST.galaxy.parseId(b);
        if (!pa || !pb) return { jumps: 0, days: 0.5, ok: false };
        const d = ST.routes.distance(gal, pa.s, pb.s);
        const hops = Math.max(1, Math.ceil(d / 100));
        return { jumps: hops, days: hops * (ST.routes.jumpDays(d / hops) + 0.5) + 0.5, ok: false };
    }

    function travelDays(gal, a, b) { return lineTrip(gal, a, b).days; }

    // Trips planned this session, keyed by seed, systems and the ship's reach (plan() is a Dijkstra).
    const tripMemo = new Map();
    const TRIP_MEMO_MAX = 600;

    // The player's real trip with the current ship: { jumps, days, ok }. ok is false for the straight-line fallback.
    function tripDays(world, fromSystemId, toSystemId) {
        const pa = ST.galaxy.parseId(fromSystemId);
        const pb = ST.galaxy.parseId(toSystemId);
        const ship = world && world.player && world.player.ship;
        if (!pa || !pb || pa.g !== pb.g || !ship) return { jumps: 0, days: 0.5, ok: false };
        if (pa.s === pb.s) return { jumps: 0, days: 0.5, ok: true };
        const stats = ST.ships.stats(ship);
        const key = [world.seed, pa.g, pa.s, pb.s, stats.range, stats.fuelRate].join('|');
        let hit = tripMemo.get(key);
        if (!hit) {
            const gal = ST.galaxy.galaxy(world.seed, pa.g);
            const route = ST.routes.plan(gal, pa.s, pb.s, stats);
            hit = route.ok
                ? { jumps: Math.max(1, route.jumps), days: route.days + 0.5 * route.jumps + 0.5, ok: true }
                : lineTrip(gal, fromSystemId, toSystemId);
            if (tripMemo.size >= TRIP_MEMO_MAX) tripMemo.clear();
            tripMemo.set(key, hit);
        }
        return { jumps: hit.jumps, days: hit.days, ok: hit.ok };
    }

    // ---- generation context -------------------------------------------------------------------

    function ensure(world) {
        const m = world.missions || (world.missions = { active: [], boards: {}, done: 0, taken: {} });
        if (!Array.isArray(m.active)) m.active = [];
        if (!m.boards || typeof m.boards !== 'object') m.boards = {};
        if (!m.taken || typeof m.taken !== 'object') m.taken = {};
        if (typeof m.done !== 'number') m.done = 0;
        return m;
    }

    function makeCx(world, dock, P) {
        const p = ST.galaxy.parseId(dock.id);
        const gal = ST.galaxy.galaxy(world.seed, p.g);
        const state = world.diplo && world.diplo[p.g] ? world.diplo[p.g] : ST.economy.diploOf(world, p.g);
        const jur = ST.law.jurisdiction(world, dock.systemId);
        return { world: world, seed: world.seed, g: p.g, s: p.s, gal: gal, sys: gal.systems[p.s], state: state, dock: dock,
            jur: jur, ownerKey: jur.factionKey, ownerIdx: majorIndex(jur.factionKey), P: P, day: world.day };
    }

    function clanFor(cx) { return cx.dock.clan || (cx.gal.clans[0] ? cx.gal.clans[0].key : null); }

    function factionFor(cx, tpl) {
        if (tpl.type === 'smuggling_run' || tpl.type === 'pirate_raid') return clanFor(cx);
        if (cx.ownerKey) return cx.ownerKey;
        const near = ST.galaxy.systemsNear(cx.gal, cx.s, 300);
        for (let i = 0; i < near.length; i++) {
            const k = ST.diplomacy.ownerKey(cx.seed, cx.state, near[i]);
            if (k) return k;
        }
        return cx.gal.factions[0] ? cx.gal.factions[0].key : null;
    }

    function secOf(cx, s) { return ST.diplomacy.security(cx.seed, cx.state, s); }

    // Systems (this one and those within 300 units) with a demand-kind event running or due within 10 days: [{ s, evs }].
    // Cached on cx; empty when the event module is missing.
    function eventSystems(cx) {
        if (cx.evSys) return cx.evSys;
        const out = [];
        if (ST.events && typeof ST.events.active === 'function' && typeof ST.events.upcoming === 'function') {
            [cx.s].concat(ST.galaxy.systemsNear(cx.gal, cx.s, 300)).forEach(function (s) {
                const id = 'g' + cx.g + '-s' + s;
                const evs = ST.events.active(cx.world, id).concat(ST.events.upcoming(cx.world, id, 10))
                    .filter(function (ev) { return hasOwn(D().EVENT_GOODS, ev.kind); });
                if (evs.length) out.push({ s: s, evs: evs });
            });
        }
        cx.evSys = out;
        return out;
    }

    // Systems with a blockade running or starting within 3 days.
    function reliefSystems(cx) {
        return eventSystems(cx).filter(function (e) {
            return e.evs.some(function (ev) { return ev.kind === 'blockade' && ev.start <= cx.day + 3; });
        }).map(function (e) { return e.s; });
    }

    // Does this dock buy the good from the player at its front counter (legal there, with demand)?
    function dockBuys(cx, dock, cid) {
        const lg = ST.economy.legality(cx.world, dock, cid);
        return !!lg && lg.canSell && lg.room === 'front';
    }

    // Legal goods the event makes dear at this dock, limited to goods the dock buys over the front counter.
    function eventCargo(cx, ev, dock) {
        let ids;
        if (ev.kind === 'shortage') ids = ev.commodity ? [ev.commodity] : [];
        else if (ev.kind === 'strike') ids = ST.goods.LIST.filter(function (c) { return (c.prod[dock.economy] || 0) >= 2; }).map(function (c) { return c.id; });
        else ids = D().EVENT_GOODS[ev.kind] || [];
        return ids.filter(function (id) { const c = ST.goods.get(id); return c && c.legal === 'legal' && dockBuys(cx, dock, id); });
    }
    function sysId(cx, s) { return 'g' + cx.g + '-s' + s; }

    function eligible(cx, tpl) {
        const d = cx.dock;
        if (!(tpl.source === 'cantina' ? d.services.cantina : d.services.admin)) return false;
        if (d.tech < tpl.minTech || d.pop < tpl.minPop) return false;
        if (tpl.govs && tpl.govs.indexOf(d.government) < 0) return false;
        if (tpl.minTraffic > 0 && ST.diplomacy.traffic(cx.seed, cx.state, cx.s) < tpl.minTraffic) return false;
        if (tpl.needs === 'hold') return ST.ships.stats(cx.world.player.ship).cargo >= HOLD_MIN;
        if (tpl.needs === 'owner') return cx.ownerIdx >= 0;
        if (tpl.needs === 'blockade') return reliefSystems(cx).length > 0;
        if (tpl.needs === 'war') return cx.ownerIdx >= 0 && ST.diplomacy.enemiesOf(cx.state, cx.ownerIdx).length > 0;
        if (tpl.needs === 'clan') return cx.gal.clans.length > 0;
        if (tpl.needs === 'shady') return !!d.services.blackMarket || SHADY_GOVS.indexOf(d.government) >= 0;
        return true;
    }

    // ---- destinations -------------------------------------------------------------------------

    // Systems by jump count from a centre with the player's ship (lanes always count); memoised like tripMemo.
    const reachMemo = new Map();
    const REACH_DEPTH = 8;

    function jumpLevels(cx, s0) {
        const stats = ST.ships.stats(cx.world.player.ship);
        const key = [cx.seed, cx.g, s0, stats.range, stats.fuelRate].join('|');
        let levels = reachMemo.get(key);
        if (levels) return levels;
        levels = [[s0]];
        const seen = new Set([s0]);
        for (let depth = 1; depth <= REACH_DEPTH; depth++) {
            const next = [];
            levels[depth - 1].forEach(function (u) {
                ST.routes.neighbors(cx.gal, u, stats).forEach(function (h) {
                    if (!seen.has(h.to)) { seen.add(h.to); next.push(h.to); }
                });
            });
            next.sort(function (a, b) { return a - b; });
            levels.push(next);
        }
        if (reachMemo.size >= TRIP_MEMO_MAX) reachMemo.clear();
        reachMemo.set(key, levels);
        return levels;
    }

    // Hop ranges are jumps with the player's ship; without a ship they fall back to 100-unit straight-line hops.
    function candidates(cx, hops, rng, center) {
        const s0 = typeof center === 'number' ? center : cx.s;
        const list = [];
        if (hops[0] === 0) list.push(s0);
        if (cx.world && cx.world.player && cx.world.player.ship) {
            const levels = jumpLevels(cx, s0);
            for (let j = Math.max(1, hops[0]); j <= Math.min(hops[1], REACH_DEPTH); j++) {
                for (let i = 0; i < levels[j].length; i++) list.push(levels[j][i]);
            }
        } else if (hops[1] > 0) {
            ST.galaxy.systemsNear(cx.gal, s0, hops[1] * 100).forEach(function (t) {
                if (ST.routes.distance(cx.gal, s0, t) >= hops[0] * 100) list.push(t);
            });
        }
        return rng.shuffle(list);
    }

    function docksOf(cx, s, allowHaven, pred) {
        return ST.galaxy.dockables(cx.gal.systems[s]).filter(function (d) {
            return d.id !== cx.dock.id && (allowHaven || d.clan === null) && (!pred || pred(d));
        });
    }

    function firstDock(cx, rng, hops, allowHaven, pred, center) {
        const list = candidates(cx, hops, rng, center);
        for (let i = 0; i < list.length; i++) {
            const docks = docksOf(cx, list[i], allowHaven, function (d) { return !pred || pred(d, list[i]); });
            if (docks.length) return { s: list[i], dock: rng.pick(docks) };
        }
        return null;
    }

    function firstSystem(cx, rng, hops, pred, center) {
        const list = candidates(cx, hops, rng, center);
        for (let i = 0; i < list.length; i++) if (!pred || pred(list[i])) return list[i];
        return null;
    }

    function clampQty(cx, qty) {
        const cap = Math.max(4, ST.ships.stats(cx.world.player.ship).cargo - 2);
        return Math.min(qty, cap, cx.qtyCap > 0 ? Math.max(1, cx.qtyCap) : Infinity);
    }

    function pickBody(sys, rng, kindPref) {
        const pref = sys.bodies.filter(function (b) { return kindPref && (b.kind === kindPref || (b.dock && b.dock.kind === kindPref)); });
        if (pref.length) return rng.pick(pref);
        if (kindPref === 'asteroid' && sys.bodies.length) {
            let far = sys.bodies[0];
            sys.bodies.forEach(function (b) { if (b.orbit > far.orbit) far = b; });
            return far;
        }
        return sys.bodies.length ? rng.pick(sys.bodies) : null;
    }

    function weightedCargo(rng, pred, weight) {
        const list = ST.goods.LIST.filter(pred);
        return list.length ? rng.weighted(list, weight).id : null;
    }

    // ---- per type plans: { to, destS, targetSystem, cargo, qty, data } or null -----------------------

    const PLANS = {
        courier: function (cx, rng, tpl, over, prev) {
            if (over.pickup === 'hostile') return planPickup(cx, rng, over, prev);
            let hit;
            if (over.debrief === 'capital') {
                const cap = ST.factions.get(cx.seed, prev.faction).capital;
                const docks = docksOf(cx, cap, true);
                if (!docks.length) return null;
                hit = { s: cap, dock: rng.pick(docks) };
            } else hit = firstDock(cx, rng, over.hops || tpl.hops, false, over.dockable ? function (d) { return ST.law.canDock(cx.world, d).ok; } : null);
            if (!hit) return null;
            const data = {};
            const owner = ST.law.jurisdiction(cx.world, hit.dock.systemId).factionKey;
            if (!over.debrief && !over.dockable && owner && cx.ownerKey && owner !== cx.ownerKey) data.envoy = owner;
            return { to: hit.dock.id, destS: hit.s, data: data };
        },
        cargo_supply: function (cx, rng, tpl, over) {
            if (over.fence) return planFence(cx, rng, tpl, over);
            if (!over.hops && eventSystems(cx).length && rng.chance(0.6)) {
                const hit = planEventSupply(cx, rng, tpl);
                if (hit) return hit;
            }
            const list = candidates(cx, over.hops || tpl.hops, rng);
            for (let i = 0; i < list.length; i++) {
                const docks = docksOf(cx, list[i], false);
                for (let j = 0; j < docks.length; j++) {
                    const eco = docks[j].economy;
                    const cargo = weightedCargo(rng, function (c) { return c.legal === 'legal' && (c.cons[eco] || 0) >= 2; }, function (c) { return c.cons[eco]; });
                    if (cargo) return { to: docks[j].id, destS: list[i], cargo: cargo, qty: clampQty(cx, rng.irange(tpl.qty[0], tpl.qty[1])), data: {} };
                }
            }
            return null;
        },
        passenger: function (cx, rng, tpl, over, prev) {
            const mine = over.ownedBy === 'giver';
            const hit = firstDock(cx, rng, over.hops || tpl.hops, !!over.haven, mine ? function (d) {
                return ST.law.jurisdiction(cx.world, d.systemId).factionKey === prev.faction;
            } : (over.haven ? function (d) { return d.clan !== null; } : null));
            if (!hit) return null;
            const persons = rng.irange((over.qty || tpl.qty)[0], (over.qty || tpl.qty)[1]);
            return { to: hit.dock.id, destS: hit.s, targetSystem: sysId(cx, hit.s), data: { persons: persons, reserve: tpl.reserve } };
        },
        bounty_hunt: function (cx, rng, tpl, over, prev) {
            const near = over.near === 'prev' && prev.systemId ? ST.galaxy.parseId(prev.systemId).s : undefined;
            const hops = over.hops || tpl.hops;
            const maxSec = typeof over.maxSecurity === 'number' ? over.maxSecurity : 9;
            let s;
            if (over.returnTo === 'prevTo') s = ST.galaxy.parseId(prev.to).s;
            else s = firstSystem(cx, rng, hops, function (t) { return secOf(cx, t) <= maxSec; }, near);
            if (s === null || s === undefined) return null;
            return { to: over.returnTo === 'prevTo' ? prev.to : cx.dock.id, destS: s, targetSystem: sysId(cx, s), data: {} };
        },
        smuggling_run: function (cx, rng, tpl, over) {
            const minSec = over.minSecurity || 0;
            const list = candidates(cx, over.hops || tpl.hops, rng);
            for (let i = 0; i < list.length; i++) {
                if (secOf(cx, list[i]) < minSec) continue;
                const docks = docksOf(cx, list[i], true);
                for (let j = 0; j < docks.length; j++) {
                    const jur = ST.law.jurisdiction(cx.world, docks[j].systemId);
                    const lawFn = typeof ST.law.forbidden === 'function' ? ST.law.forbidden : ST.law.contraband;
                    const table = lawFn(cx.world, jur.factionKey, jur.government);
                    const cargo = over.cargo || weightedCargo(rng, function (c) { return table[c.id] === 'illegal' || table[c.id] === 'restricted'; },
                        function (c) { return table[c.id] === 'illegal' ? 3 : 1; });
                    if (cargo && (over.cargo || table[cargo])) {
                        const qty = over.qty ? over.qty[0] : clampQty(cx, rng.irange(tpl.qty[0], tpl.qty[1]));
                        return { to: docks[j].id, destS: list[i], cargo: cargo, qty: qty, data: over.sealed ? { sealed: true } : {} };
                    }
                }
            }
            return null;
        },
        escort: function (cx, rng) {
            const docks = docksOf(cx, cx.s, false);
            if (docks.length && rng.chance(0.7)) {
                const to = rng.pick(docks);
                return { to: to.id, destS: cx.s, data: {} };
            }
            const near = ST.galaxy.systemsNear(cx.gal, cx.s, 200);
            if (!near.length) return docks.length ? { to: docks[0].id, destS: cx.s, data: {} } : null;
            return { to: null, destS: cx.s, targetSystem: sysId(cx, near[0]), data: {} };
        },
        rescue: function (cx, rng, tpl, over, prev) {
            const near = over.near === 'prev' && prev.systemId ? ST.galaxy.parseId(prev.systemId).s : undefined;
            const s = firstSystem(cx, rng, over.hops || tpl.hops, null, near);
            if (s === null) return null;
            const body = pickBody(cx.gal.systems[s], rng, over.place === 'asteroid' ? 'asteroid' : null);
            if (!body) return null;
            const persons = rng.irange(tpl.qty[0], tpl.qty[1]);
            return { to: over.returnTo === 'origin' ? prev.origin : cx.dock.id, destS: s, targetSystem: sysId(cx, s),
                data: { persons: persons, reserve: tpl.reserve, waypoints: [body.id] } };
        },
        // Bulk freight: a legal good the destination consumes and buys over its front counter.
        freight: function (cx, rng, tpl) {
            const list = candidates(cx, tpl.hops, rng);
            for (let i = 0; i < list.length; i++) {
                const docks = docksOf(cx, list[i], false);
                for (let j = 0; j < docks.length; j++) {
                    const eco = docks[j].economy;
                    const cargo = weightedCargo(rng, function (c) { return c.legal === 'legal' && (c.cons[eco] || 0) >= 1 && dockBuys(cx, docks[j], c.id); },
                        function (c) { return c.cons[eco]; });
                    if (cargo) return { to: docks[j].id, destS: list[i], cargo: cargo, qty: clampQty(cx, rng.irange(tpl.qty[0], tpl.qty[1])), data: {} };
                }
            }
            return null;
        },
        blockade_run: function (cx, rng, tpl) {
            if (tpl.variant === 'blockade_relief') return planRelief(cx, rng, tpl);
            const enemies = ST.diplomacy.enemiesOf(cx.state, cx.ownerIdx).map(function (i) { return 'g' + cx.g + '-f' + i; });
            const list = candidates(cx, tpl.hops, rng);
            for (let i = 0; i < list.length; i++) {
                const owner = ST.diplomacy.ownerKey(cx.seed, cx.state, list[i]);
                if (enemies.indexOf(owner) < 0) continue;
                // a dock that would refuse the captain (standing, record, war refusals) is no destination
                const docks = docksOf(cx, list[i], false, function (d) { return ST.law.canDock(cx.world, d).ok; });
                if (!docks.length) continue;
                return { to: rng.pick(docks).id, destS: list[i], targetSystem: sysId(cx, list[i]), cargo: rng.pick(BLOCKADE_CARGO),
                    qty: clampQty(cx, rng.irange(tpl.qty[0], tpl.qty[1])), data: { vs: owner } };
            }
            return null;
        },
        privateer: function (cx, rng, tpl) {
            const enemies = ST.diplomacy.enemiesOf(cx.state, cx.ownerIdx);
            if (!enemies.length) return null;
            const vs = 'g' + cx.g + '-f' + rng.pick(enemies);
            return { to: cx.dock.id, destS: cx.s, data: { vs: vs, targets: rng.irange(tpl.qty[0], tpl.qty[1]), kills: 0 } };
        },
        pirate_raid: function (cx, rng, tpl) {
            const s = firstSystem(cx, rng, tpl.hops);
            return s === null ? null : { to: cx.dock.id, destS: s, targetSystem: sysId(cx, s), data: {} };
        },
        recon: function (cx, rng, tpl, over, prev) {
            const s = firstSystem(cx, rng, over.hops || tpl.hops, function (t) { return cx.gal.systems[t].bodies.length >= (over.mrole ? 1 : 3); });
            if (s === null) return null;
            const bodies = cx.gal.systems[s].bodies;
            if (over.mrole) return { to: cx.dock.id, destS: s, targetSystem: sysId(cx, s), data: { waypoints: [rng.pick(bodies).id], mrole: over.mrole } };
            const ids = rng.sample(bodies, 3).map(function (b) { return b.id; });
            return { to: cx.dock.id, destS: s, targetSystem: sysId(cx, s), data: { waypoints: ids, seen: [] } };
        }
    };

    // A supply job for goods an event nearby makes dear: the first reachable dock whose system event names a legal good.
    function planEventSupply(cx, rng, tpl) {
        const byS = {};
        eventSystems(cx).forEach(function (e) { byS[e.s] = e.evs; });
        const list = candidates(cx, tpl.hops, rng);
        for (let i = 0; i < list.length; i++) {
            if (!byS[list[i]]) continue;
            const docks = docksOf(cx, list[i], false);
            for (let j = 0; j < docks.length; j++) {
                for (let k = 0; k < byS[list[i]].length; k++) {
                    const ev = byS[list[i]][k];
                    if (ev.dock && ev.dock !== docks[j].id) continue;
                    const goods = eventCargo(cx, ev, docks[j]);
                    if (goods.length) {
                        return { to: docks[j].id, destS: list[i], cargo: rng.pick(goods), qty: clampQty(cx, rng.irange(tpl.qty[0], tpl.qty[1])), data: { evt: ev.kind } };
                    }
                }
            }
        }
        return null;
    }

    // Blockade relief: run cargo to a dock in a blockaded system (no war, no faction enemy), against a pirate picket.
    function planRelief(cx, rng, tpl) {
        const ok = reliefSystems(cx);
        const list = candidates(cx, tpl.hops, rng);
        for (let i = 0; i < list.length; i++) {
            if (ok.indexOf(list[i]) < 0) continue;
            const docks = docksOf(cx, list[i], false, function (d) { return ST.law.canDock(cx.world, d).ok; });
            if (!docks.length) continue;
            // only legal goods the destination buys at its front counter: a relief load must be deliverable
            const first = rng.irange(0, docks.length - 1);
            for (let n = 0; n < docks.length; n++) {
                const dk = docks[(first + n) % docks.length];
                const pickable = BLOCKADE_CARGO.filter(function (id) { const c = ST.goods.get(id); return c && c.legal === 'legal' && dockBuys(cx, dk, id); });
                if (!pickable.length) continue;
                return { to: dk.id, destS: list[i], targetSystem: sysId(cx, list[i]), cargo: rng.pick(pickable),
                    qty: clampQty(cx, rng.irange(tpl.qty[0], tpl.qty[1])), data: { evt: 'blockade' } };
            }
        }
        return null;
    }

    function planPickup(cx, rng, over, prev) {
        const list = candidates(cx, over.hops, rng);
        for (let i = 0; i < list.length; i++) {
            const key = ST.diplomacy.ownerKey(cx.seed, cx.state, list[i]);
            if (!key || key === prev.faction || ST.diplomacy.relation(cx.state, prev.faction, key) > -20) continue;
            const docks = docksOf(cx, list[i], false);
            if (docks.length) return { to: rng.pick(docks).id, destS: list[i], data: { vs: key } };
        }
        return null;
    }

    function planFence(cx, rng, tpl, over) {
        const hit = firstDock(cx, rng, over.hops || tpl.hops, true, function (d) { return !!d.services.blackMarket; });
        if (!hit) return null;
        return { to: hit.dock.id, destS: hit.s, cargo: over.cargo, qty: over.qty[0], data: {} };
    }

    // ---- assembling one mission ---------------------------------------------------------------

    function threatFor(cx, tpl, over, plan, rng, data) {
        const th = over.threat !== undefined ? over.threat : tpl.threat;
        if (!th) return { ok: true };
        let active = th.when === 'always' || th.when === 'ambush';
        if (th.when === 'vip') {
            data.vip = rng.chance(tpl.vip.chance);
            active = data.vip;
        } else if (th.when === 'trap') {
            data.trap = rng.chance(tpl.trap.chance);
            active = data.trap;
        }
        if (!active) return { ok: true };
        const min = tpl.type === 'blockade_run' && secOf(cx, plan.destS) >= 4 ? 3 : th.min;
        // A ship so strong that even a full group of the pool's best hulls is under half its strength meets one more foe
        // and a lower floor (30 %), so the strongest captains still get fights.
        const pool = D().POOLS[th.pool] || [];
        let best = 0;
        pool.forEach(function (h) { best = Math.max(best, npcStrength(h)); });
        const strong = pool.length > 0 && best > 0 && cx.P * 0.5 > th.max * best;
        const maxN = strong ? Math.min(4, Math.max(min, th.max) + 1) : Math.max(min, th.max);
        // the floor is 30 %, or just under what a full group of the best hulls can reach against a far stronger ship
        const floor = strong ? Math.min(0.3, 0.95 * maxN * best / cx.P) : undefined;
        const g = group(rng, th.pool, cx.P, { min: min, max: maxN, maxRatio: th.maxRatio, leaderMin: over.leaderMin || null, floor: floor });
        if (!g.ok && over.softThreat) return { ok: true };
        if (!g.ok) return { ok: false };
        data.foes = g.hulls.slice(0, 4);
        data.foeStr = Math.round(g.str);
        data.ratio = Math.round(g.ratio * 100) / 100;
        data.tier = g.tier;
        return { ok: true };
    }

    function rewardOf(cx, tpl, over, plan, data, hops, slackUsed, rng, faction) {
        const r = tpl.reward;
        const foes = data.foes ? data.foes.length : 0;
        const baseCargo = plan.cargo ? ST.goods.get(plan.cargo).base : 0;
        const persons = data.persons || 0;
        const leader = foes ? ST.hulls.get(data.foes[0]).size : 0;
        let core = r.base + r.perHop * hops + r.perPerson * persons;
        if (data.vip) core *= tpl.vip.mul;
        const raw0 = core + r.perUnit * (plan.qty || 0) * baseCargo + r.perFoe * Math.max(0, foes - 1) + r.perLeaderSize * leader +
            r.perWaypoint * (data.waypoints && !data.mrole ? data.waypoints.length : 0) + r.perKill * (data.targets || 0);
        const front = ST.diplomacy.frontline(cx.seed, cx.state, plan.destS) ? 1 : 0;
        const sec = secOf(cx, plan.destS);
        const danger = 1 + 0.1 * (5 - sec) + 0.3 * front;
        const rush = slackUsed === null ? 1 : 1 + 0.25 * (3 - slackUsed);
        const repMul = 1 + ST.util.clamp(ST.player.rep(cx.world, faction), 0, 100) / 250;
        const service = raw0 * danger * rush * repMul * rng.range(0.92, 1.08) * (hasOwn(PAY, tpl.type) ? PAY[tpl.type] : 1) *
            rankMul(cx.world, tpl.type) * (tpl.payMul || 1) * (data.evt ? 1.25 : 1);
        data.danger = ST.util.clamp(Math.round(0.5 * (5 - sec) + 2 * (data.ratio || 0)) + front, 0, 5);
        return ST.util.clamp(round10(service + supplyGoodsPay(cx.world, tpl, plan)), REWARD_MIN, REWARD_MAX);
    }

    // Rank pay: lawful rows grow 10 % per rank index (combat rank for combat jobs, trade rank otherwise); others stay 1.
    function rankMul(world, type) {
        if (!hasOwn(LEGAL_PAY, type) || !ST.player || typeof ST.player.ranks !== 'function') return 1;
        const r = ST.player.ranks(world);
        return 1 + 0.1 * (COMBAT_PAY.indexOf(type) >= 0 ? r.combat.index : r.trade.index);
    }

    // Supply jobs pay the goods at a current, bounded reference price (base x the destination's price level, clamped) plus a
    // small premium; this part is never multiplied and no remembered price enters.
    function supplyGoodsPay(world, tpl, plan) {
        if (tpl.type !== 'cargo_supply' || !plan.cargo || !plan.qty) return 0;
        const base = ST.goods.get(plan.cargo).base;
        const dock = plan.to ? ST.galaxy.dock(world.seed, plan.to) : null;
        const pl = dock && ST.economy && ST.economy.priceLevel ? ST.economy.priceLevel(world, dock, plan.cargo) : null;
        const level = pl && isFinite(pl.level) ? pl.level : 1;
        return SUPPLY_GOODS_MUL * plan.qty * base * ST.util.clamp(level, 0.8, 1.3);
    }

    function collateralMul(type) {
        return type === 'freight' ? 0.5 : 1.5;
    }

    function collateralOf(world, cargo, qty, mul) {
        if (!cargo || !qty) return 0;
        const best = ST.economy && ST.economy.bestKnown ? ST.economy.bestKnown(world, cargo, 'sell') : [];
        const k = best && best[0] ? best[0].price : 0;
        return round10((mul || 1.5) * qty * Math.max(ST.goods.get(cargo).base, k));
    }

    // Jobs with collateral are cut down to what the captain can cover now (credits plus loan headroom), at least one unit;
    // only a single unit that cannot be covered either stays a locked offer.
    function fitCollateral(world, plan, mul) {
        if (!plan.cargo || !plan.qty) return;
        const cover = Math.max(0, world.player.credits) + Math.max(0, ST.player.loanLimit(world));
        let qty = Math.min(plan.qty, Math.max(1, Math.floor(cover / Math.max(1, collateralOf(world, plan.cargo, 1, mul)))));
        while (qty > 1 && collateralOf(world, plan.cargo, qty, mul) > cover) qty--;
        plan.qty = qty;
    }

    function strip(data) {
        Object.keys(data).forEach(function (k) { if (data[k] === undefined) delete data[k]; });
        return data;
    }

    function assemble(cx, rng, tpl, id, over, prev, opts) {
        const plan = PLANS[tpl.type](cx, rng, tpl, over, prev);
        if (!plan) return null;
        const cmul = collateralMul(tpl.type);
        if (tpl.collateral) fitCollateral(cx.world, plan, cmul);
        if (tpl.type === 'freight' && plan.qty < 40) return null;
        const faction = opts.faction || factionFor(cx, tpl);
        if (!faction) return null;
        const data = Object.assign({ tpl: tpl.type, accepted: null, reserve: 0, collateral: 0, given: 0 }, plan.data);
        if (tpl.variant) data.variant = tpl.variant;
        if (over.mrole) data.mrole = over.mrole;
        if (!threatFor(cx, tpl, over, plan, rng, data).ok) return null;
        const destId = plan.targetSystem || sysId(cx, plan.destS);
        const trip = tripDays(cx.world, cx.sys.id, destId);
        const hops = Math.max(1, trip.jumps);
        const slack = over.slack !== undefined ? over.slack : tpl.slack;
        const slackUsed = slack ? rng.range(slack[0], slack[1]) : null;
        const factor = tripFactor(tpl.type);
        const days = Math.max(tpl.minDays, trip.days * factor * (slackUsed || 1));
        const deadline = Math.ceil((cx.day + days) * 10 - 1e-9) / 10;
        let reward = rewardOf(cx, tpl, over, plan, data, hops, slackUsed, rng, faction);
        // A chain step's fixed reward is the service part; supply steps add the goods the player has to buy on top.
        if (opts.fixedReward) reward = ST.util.clamp(round10(opts.fixedReward * rankMul(cx.world, tpl.type) + supplyGoodsPay(cx.world, tpl, plan)), REWARD_MIN, REWARD_MAX);
        if (tpl.type === 'bounty_hunt' && data.foes) data.bounty = ST.law.npcBounty(rng, 'pirate', data.foes[0]) * 3;
        if (tpl.collateral) data.collateral = collateralOf(cx.world, plan.cargo, plan.qty, cmul);
        if (tpl.type === 'smuggling_run' || tpl.type === 'blockade_run' || tpl.type === 'freight') data.given = plan.qty;
        if (tpl.type === 'passenger') data.reserve = tpl.reserve;
        const giver = opts.giver || ST.npc.make(ST.rng.stream(cx.seed, 'giver', id), NPC_ROLE[tpl.giver] || 'giver', { faction: faction });
        const m = {
            id: id, type: tpl.type, giver: giver, from: cx.dock.id, to: plan.to, targetSystem: plan.targetSystem || null,
            cargo: plan.cargo || null, qty: plan.qty || 0, reward: reward,
            deadline: deadline, faction: faction, state: 'offered', progress: 0, data: strip(data)
        };
        m.data.chain = opts.chain || null;
        if (opts.active) { m.state = 'active'; m.data.accepted = cx.day; }
        return m;
    }

    function scenarioOf(world) {
        const s = world && world.player && world.player.scenario;
        return typeof s === 'string' ? s : 'trader';
    }

    function careerMul(cx, tpl) {
        const table = D().CAREER_WEIGHTS[scenarioOf(cx.world)];
        return table && hasOwn(table, tpl.type) ? table[tpl.type] : 1;
    }

    // Supply jobs are likelier while events nearby make goods dear: +50 % per event system, at most two.
    function eventMul(cx, tpl) {
        return tpl.type === 'cargo_supply' && !tpl.variant ? 1 + 0.5 * Math.min(2, eventSystems(cx).length) : 1;
    }

    function pickTemplate(cx, rng, exclude) {
        const all = D().TYPES.map(function (t) { return D().TEMPLATES[t]; }).concat(Object.keys(D().VARIANTS).map(function (v) { return D().VARIANTS[v]; }));
        const list = all.filter(function (t) { return eligible(cx, t) && exclude.indexOf(t.variant || t.type) < 0; });
        return list.length ? rng.weighted(list, function (t) { return t.weight * careerMul(cx, t) * eventMul(cx, t); }) : null;
    }

    // ---- chains -------------------------------------------------------------------------------

    function chainEligible(cx, ch, world) {
        const d = cx.dock;
        if (!(ch.source === 'cantina' ? d.services.cantina : d.services.admin) || d.tech < ch.minTech) return false;
        if (ch.blackMarket && !d.services.blackMarket) return false;
        if (ch.career && ch.career !== scenarioOf(world)) return false;
        if (ch.giverClan && !clanFor(cx)) return false;
        if (world.missions.active.some(function (m) { return m.data && m.data.chain; })) return false;
        if (ch.needs === 'shady') return !!d.services.blackMarket || SHADY_GOVS.indexOf(d.government) >= 0;
        if (ch.needs === 'pair') return hostilePair(cx);
        return true;
    }

    function hostilePair(cx) {
        if (cx.ownerIdx < 0) return false;
        const n = cx.state.relations.length;
        for (let i = 0; i < n; i++) if (i !== cx.ownerIdx && ST.diplomacy.relation(cx.state, cx.ownerIdx, i) <= -20) return true;
        return false;
    }

    function systemOfDock(dockId) {
        const p = dockId ? ST.galaxy.parseId(dockId) : null;
        return p ? 'g' + p.g + '-s' + p.s : '';
    }

    function buildStep(cx, rng, ch, k, id, prev, base) {
        const step = ch.steps[k - 1];
        const tpl = Object.assign({}, D().TEMPLATES[step.type], step.overrides);
        const over = Object.assign({}, step.overrides);
        if (step.type === 'passenger' && ch.id === 'defector') over.softThreat = true;
        if (ch.id === 'defector' && k === 2) over.threat = { pool: 'hunter', min: 1, max: 2, maxRatio: 2.0, when: 'always' };
        const chain = { id: ch.id, key: base.key, step: k, origin: base.origin, prev: '' };
        const m = assemble(cx, rng, tpl, id, over, prev, { faction: prev.faction, giver: base.giver, chain: chain, fixedReward: step.reward, active: k > 1 });
        if (m) {
            chain.prev = m.targetSystem || systemOfDock(m.to);
            m.data.chain = chain;
            if (ch.id === 'defector' && m.data.vs === undefined && prev.vs) m.data.vs = prev.vs;
            if (ch.id === 'defector' && k === 2) m.data.persons = 1;
        }
        return m;
    }

    function chainOffer(cx, rng, id) {
        const list = Object.keys(D().CHAINS).map(function (k) { return D().CHAINS[k]; }).filter(function (ch) { return chainEligible(cx, ch, cx.world); });
        if (!list.length) return null;
        const ch = rng.weighted(list, function (c) { return c.weight; });
        const clan = ch.giverClan ? clanFor(cx) : null;
        const giver = ST.npc.make(ST.rng.stream(cx.seed, 'giver', id), ch.giverClan ? 'pirate' : ch.source === 'admin' ? 'official' : 'giver',
            { faction: clan || cx.ownerKey || undefined });
        const prev = { faction: clan || cx.ownerKey || factionFor(cx, { type: 'courier' }), origin: cx.dock.id, systemId: cx.sys.id, to: cx.dock.id };
        return buildStep(cx, rng, ch, 1, id, prev, { key: id, origin: cx.dock.id, giver: giver });
    }

    function nextStep(world, m) {
        const ch = m && m.data && m.data.chain ? D().CHAINS[m.data.chain.id] : null;
        if (!ch || m.data.chain.step >= 3) return null;
        const k = m.data.chain.step + 1;
        const from = ST.galaxy.dock(world.seed, m.to || m.from);
        if (!from) return null;
        const cx = makeCx(world, from, playerStrength(world));
        const rng = ST.rng.stream(world.seed, 'chain', m.data.chain.key, k);
        const prev = { faction: m.faction, origin: m.data.chain.origin, systemId: m.data.chain.prev || m.targetSystem, to: m.to, vs: m.data.vs };
        return buildStep(cx, rng, ch, k, m.data.chain.key + ':' + k, prev, { key: m.data.chain.key, origin: m.data.chain.origin, giver: m.giver });
    }

    // ---- boards -------------------------------------------------------------------------------

    function offerCount(cx, rng) {
        const d = cx.dock;
        if (!d.services.cantina && !d.services.admin) return 0;
        const n = Math.round(1 + d.pop / 2) + (d.services.cantina ? 1 : 0) + (d.services.admin ? 1 : 0) + (d.tech >= 6 ? 1 : 0) -
            (secOf(cx, cx.s) === 0 && d.government !== 'pirate' ? 1 : 0) + rng.int(2);
        return ST.util.clamp(n, 2, 9);
    }

    function fillSlot(cx, rng, id, tried) {
        for (let t = 0; t < 3; t++) {
            const tpl = pickTemplate(cx, rng, tried);
            if (!tpl) return null;
            const m = assemble(cx, rng, tpl, id, {}, { faction: null, origin: cx.dock.id, systemId: cx.sys.id, to: cx.dock.id }, {});
            if (m) return m;
            tried.push(tpl.variant || tpl.type);
        }
        return null;
    }

    function generate(world, dock, window) {
        const rng = ST.rng.stream(world.seed, 'board', dock.id, window);
        const cx = makeCx(world, dock, playerStrength(world));
        const chainRoll = rng.chance(0.15);
        const n = offerCount(cx, rng);
        const slots = [];
        for (let i = 0; i < n; i++) {
            const id = dock.id + ':' + window + ':' + i;
            slots.push((i === 0 && chainRoll ? chainOffer(cx, rng, id) : null) || fillSlot(cx, rng, id, []));
        }
        // A board never stays below two offers when a second sweep over the empty slots can fill them.
        for (let i = 0; i < n && slots.filter(Boolean).length < Math.min(2, n); i++) {
            if (!slots[i]) slots[i] = fillSlot(cx, rng, dock.id + ':' + window + ':' + i, []);
        }
        return slots.filter(Boolean);
    }

    function pruneTaken(world, window) {
        const taken = ensure(world).taken;
        Object.keys(taken).forEach(function (id) {
            const w = Number(id.split(':')[1]);
            if (Number.isFinite(w) && w < window) delete taken[id];
        });
        const ids = Object.keys(taken);
        if (ids.length > TAKEN_CAP) {
            ids.sort(function (a, b) { return taken[a] - taken[b] || (a < b ? -1 : 1); });
            ids.slice(0, ids.length - TAKEN_CAP).forEach(function (id) { delete taken[id]; });
        }
    }

    function board(world, dockArg) {
        const dock = typeof dockArg === 'string' ? ST.galaxy.dock(world.seed, dockArg) : dockArg;
        if (!dock) return [];
        const missions = ensure(world);
        const window = Math.floor(world.day / BOARD_DAYS);
        pruneTaken(world, window);
        const stored = missions.boards[dock.id];
        if (stored && stored.day === window * BOARD_DAYS && Array.isArray(stored.offers)) {
            stored.offers = stored.offers.filter(function (m) { return !hasOwn(missions.taken, m.id); });
            return stored.offers;
        }
        const offers = generate(world, dock, window).filter(function (m) { return !hasOwn(missions.taken, m.id); });
        missions.boards[dock.id] = { day: window * BOARD_DAYS, offers: offers };
        const keys = Object.keys(missions.boards);
        while (keys.length > MAX_BOARDS) {
            let oldest = keys[0];
            keys.forEach(function (k) { if (missions.boards[k].day < missions.boards[oldest].day) oldest = k; });
            delete missions.boards[oldest];
            keys.splice(keys.indexOf(oldest), 1);
        }
        return offers;
    }

    // Whole days (at least 1) until the boards are drawn anew: same window rule as board().
    function nextRefresh(world) {
        const day = Number(world && world.day) || 0;
        return Math.max(1, Math.ceil((Math.floor(day / BOARD_DAYS) + 1) * BOARD_DAYS - day));
    }

    // A one-off smuggling package from `dock` for the dialogue grant; null when no destination exists.
    // maxQty (optional) is the free hold space: the package never exceeds it.
    function packageFor(world, dock, rng, maxQty) {
        const cx = makeCx(world, dock, playerStrength(world));
        if (maxQty > 0) cx.qtyCap = Math.floor(maxQty);
        const tpl = D().TEMPLATES.smuggling_run;
        return assemble(cx, rng, tpl, 'package:' + dock.id, {}, { faction: null, origin: dock.id, systemId: cx.sys.id, to: dock.id }, {});
    }

    ST.missionsGen = {
        BOARD_DAYS: BOARD_DAYS,
        nextRefresh: nextRefresh,
        board: board,
        nextStep: nextStep,
        playerStrength: playerStrength,
        npcStrength: npcStrength,
        group: group,
        travelDays: travelDays,
        tripDays: tripDays,
        tripFactor: tripFactor,
        rankMul: rankMul,
        PAY: PAY,
        collateralMul: collateralMul,
        packageFor: packageFor
    };
})(typeof window !== 'undefined' ? window : globalThis);

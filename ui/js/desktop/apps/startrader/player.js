/* StarTrader player: credits with controlled overdraft, cargo, reputation, ranks, net worth and the activity log. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    function deepFreeze(o) {
        if (o && typeof o === 'object' && !Object.isFrozen(o)) {
            Object.freeze(o);
            const keys = Object.keys(o);
            for (let i = 0; i < keys.length; i++) deepFreeze(o[keys[i]]);
        }
        return o;
    }

    const SCENARIOS = deepFreeze({
        trader: { hull: 'sparrow', credits: 2000, debt: 0 },
        smuggler: { hull: 'drifter', credits: 1500, debt: 6000 },
        hunter: { hull: 'wasp', credits: 1200, debt: 0 },
        pirate: { hull: 'corsair', credits: 800, debt: 0 }
    });

    const K = deepFreeze({
        RANKS: {
            trade: [0, 5e3, 2e4, 6e4, 1.5e5, 4e5, 1e6, 2.5e6, 6e6, 1.5e7],
            combat: [0, 3, 8, 16, 32, 64, 128, 256, 512, 1024]
        },
        SCENARIOS: SCENARIOS,
        CHARTER: 25000000, GATE_PASS: 150000, PAINT_PER_SIZE: 1500, LOAN_MIN: 100, REP_TIERS: [25, 60, 85], TYCOON: 1e8,
        DEBT_CAP: 5e6, CREDIT_CAP: 2e9, NAME_MAX: 24, SPILL: 0.25, SPILL_ALLY: 60,
        OVERDRAFT_REASONS: ['fine', 'surrender', 'collateral', 'emergency_fuel']
    });

    const STAT_KEYS = ['profit', 'trades', 'jumps', 'kills', 'piracy', 'bounties', 'missions', 'days', 'distance'];
    const FACTION_RE = /^g(\d+)-([fc])(\d+)$/;

    function emptyStats() {
        const out = {};
        STAT_KEYS.forEach(function (k) { out[k] = 0; });
        return out;
    }

    function isScenario(id) { return typeof id === 'string' && Object.prototype.hasOwnProperty.call(SCENARIOS, id); }

    // A typed name: no control characters and no direction overrides, blanks collapsed, at most NAME_MAX characters.
    const NAME_BAD = /[\u0000-\u001F\u007F-\u009F\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
    function cleanName(v) {
        if (v === undefined || v === null) return '';
        return String(v).replace(NAME_BAD, ' ').replace(/\s+/g, ' ').trim().slice(0, K.NAME_MAX).trim();
    }

    function create(opts) {
        const o = opts || {};
        const scenario = isScenario(o.scenario) ? o.scenario : 'trader';
        const def = SCENARIOS[scenario];
        const name = cleanName(o.name) || 'Captain';
        let shipName = o.shipName ? cleanName(o.shipName) : '';
        if (!shipName) shipName = o.seed ? ST.names.ship(ST.rng.stream(o.seed, 'shipname', scenario), 'player') : 'Wanderer';
        return {
            name: name, scenario: scenario, credits: def.credits, debt: def.debt, insurance: 0,
            ship: ST.ships.create(def.hull, { fit: 'default', name: shipName, scenario: scenario }),
            cargo: {}, rep: {}, legal: {}, marque: {}, claims: {}, stats: emptyStats(), passes: { gate: false }, heat: 0
        };
    }

    // ---- credits ------------------------------------------------------------------------------

    function addCredits(world, n, reason, opts) {
        const p = world.player;
        const amount = Math.round(Number(n));
        if (!Number.isFinite(amount)) return false;
        if (amount >= 0) {
            p.credits = Math.min(K.CREDIT_CAP, p.credits + amount);
            return true;
        }
        if (p.credits + amount >= 0) {
            p.credits += amount;
            return true;
        }
        if (!opts || opts.overdraft !== 'debt' || K.OVERDRAFT_REASONS.indexOf(reason) < 0) return false;
        const shortfall = -(p.credits + amount);
        if (p.debt + shortfall > K.DEBT_CAP) return false;
        p.debt += shortfall;
        p.credits = 0;
        return true;
    }

    // ---- cargo --------------------------------------------------------------------------------

    function markedOf(entry) {
        let total = 0;
        if (entry && entry.mission) Object.keys(entry.mission).forEach(function (id) { total += entry.mission[id]; });
        return total;
    }

    function cargoQty(world, cid) {
        const e = world.player.cargo[cid];
        return e ? Math.max(0, e.qty - markedOf(e)) : 0;
    }

    function addCargo(world, cid, qty, cost, hot, opts) {
        if (!ST.goods.get(cid)) return 0;
        const want = Math.floor(Number(qty));
        if (!(want >= 1)) return 0;
        const free = ST.ships.cargoFree(world.player, world);
        const n = Math.min(want, Math.max(0, free));
        if (n <= 0) return 0;
        const paid = Math.max(0, Math.round((Number(cost) || 0) * n / want));
        let hotN = 0;
        if (hot === true) hotN = n;
        else if (typeof hot === 'number' && hot > 0) hotN = Math.min(Math.floor(hot), n);
        const cargo = world.player.cargo;
        const e = cargo[cid] || (cargo[cid] = { qty: 0, cost: 0, hot: 0 });
        e.qty += n;
        e.cost += paid;
        e.hot += hotN;
        if (opts && opts.mission) {
            if (!e.mission) e.mission = {};
            e.mission[opts.mission] = (e.mission[opts.mission] || 0) + n;
        }
        return n;
    }

    // Spec lots of one cargo entry: units bought at a dock with a local specialty (bonus applies in other systems).
    function specLots(world, cid) {
        const e = world.player.cargo[cid];
        if (!e || !e.spec) return [];
        const here = 'g' + world.loc.g + '-s' + world.loc.s;
        const lots = [];
        Object.keys(e.spec).forEach(function (dockId) {
            const origin = ST.galaxy.dock(world.seed, dockId);
            let bonus = 0;
            if (origin) {
                const sp = origin.specialties.find(function (x) { return x.commodity === cid; });
                if (sp) bonus = ST.util.clamp(sp.bonus, 0, 0.6);
            }
            lots.push({ dockId: dockId, qty: e.spec[dockId], bonus: bonus, other: !!origin && origin.systemId !== here });
        });
        lots.sort(function (a, b) { return b.bonus - a.bonus || (a.dockId < b.dockId ? -1 : a.dockId > b.dockId ? 1 : 0); });
        return lots;
    }

    function takeSpec(entry, lots, filter, want, res) {
        let taken = 0;
        for (let i = 0; i < lots.length && taken < want; i++) {
            const lot = lots[i];
            if (filter && filter !== (lot.other ? 'other' : 'same')) continue;
            const t = Math.min(want - taken, entry.spec[lot.dockId] || 0);
            if (t <= 0) continue;
            entry.spec[lot.dockId] -= t;
            if (entry.spec[lot.dockId] <= 0) delete entry.spec[lot.dockId];
            res.spec[lot.dockId] = (res.spec[lot.dockId] || 0) + t;
            taken += t;
        }
        return taken;
    }

    function takeUnmarked(world, cid, e, want, prefer, res) {
        const lots = specLots(world, cid);
        const steps = prefer === 'hot' ? [['hot'], ['clean'], ['spec', null]]
            : prefer === 'spec' ? [['spec', 'other'], ['clean'], ['spec', 'same'], ['hot']]
                : [['clean'], ['spec', null], ['hot']];
        let left = want;
        for (let i = 0; i < steps.length && left > 0; i++) {
            const kind = steps[i][0];
            let t = 0;
            if (kind === 'clean') {
                const sp = e.spec ? Object.keys(e.spec).reduce(function (a, k) { return a + e.spec[k]; }, 0) : 0;
                t = Math.min(left, Math.max(0, e.qty - markedOf(e) - e.hot - sp));
                // The clean pool shrinks by itself because qty falls; nothing else to adjust.
                e.qty -= t;
            } else if (kind === 'hot') {
                t = Math.min(left, e.hot);
                e.hot -= t;
                e.qty -= t;
                res.hot += t;
            } else {
                t = takeSpec(e, lots, steps[i][1], left, res);
                e.qty -= t;
            }
            left -= t;
        }
        return want - left;
    }

    function removeCargo(world, cid, qty, opts) {
        const o = opts || {};
        const res = { qty: 0, cost: 0, hot: 0, spec: {}, mission: {} };
        const e = world.player.cargo[cid];
        const want = Math.floor(Number(qty));
        if (!e || !(want >= 1)) return res;
        const qty0 = e.qty;
        const cost0 = e.cost;
        let taken = 0;
        if (o.mission) {
            const have = (e.mission && e.mission[o.mission]) || 0;
            const t = Math.min(want, have);
            if (t > 0) {
                e.mission[o.mission] -= t;
                if (e.mission[o.mission] <= 0) delete e.mission[o.mission];
                e.qty -= t;
                res.mission[o.mission] = t;
                taken = t;
            }
        } else {
            const unmarked = Math.max(0, e.qty - markedOf(e));
            taken = takeUnmarked(world, cid, e, Math.min(want, unmarked), o.prefer || 'clean', res);
            if (!o.unmarked && taken < want && e.mission) {
                const ids = Object.keys(e.mission).sort();
                for (let i = 0; i < ids.length && taken < want; i++) {
                    const t = Math.min(want - taken, e.mission[ids[i]]);
                    e.mission[ids[i]] -= t;
                    if (e.mission[ids[i]] <= 0) delete e.mission[ids[i]];
                    e.qty -= t;
                    res.mission[ids[i]] = (res.mission[ids[i]] || 0) + t;
                    taken += t;
                }
            }
        }
        res.qty = taken;
        res.cost = qty0 > 0 ? Math.min(cost0, Math.round(cost0 * taken / qty0)) : 0;
        e.cost = cost0 - res.cost;
        if (e.qty <= 0) {
            delete world.player.cargo[cid];
        } else {
            e.hot = Math.min(e.hot, e.qty);
            if (e.spec && Object.keys(e.spec).length === 0) delete e.spec;
            if (e.mission && Object.keys(e.mission).length === 0) delete e.mission;
        }
        return res;
    }

    // ---- reputation ---------------------------------------------------------------------------

    function rep(world, fk) {
        if (!fk) return 0;
        const v = world.player.rep[fk];
        return typeof v === 'number' ? v : 0;
    }

    function setRep(world, fk, v) {
        world.player.rep[fk] = ST.util.round(ST.util.clamp(v, -100, 100), 2);
        return world.player.rep[fk];
    }

    function addRep(world, fk, delta) {
        const m = typeof fk === 'string' ? FACTION_RE.exec(fk) : null;
        const d = Number(delta);
        if (!m || !Number.isFinite(d)) return rep(world, fk);
        const result = setRep(world, fk, rep(world, fk) + d);
        if (m[2] === 'f' && d !== 0) {
            const g = Number(m[1]);
            const idx = Number(m[3]);
            const st = ST.economy.diploOf(world, g);
            if (st) {
                const spill = Math.round(K.SPILL * Math.abs(d)) * (d < 0 ? -1 : 1);
                for (let i = 0; i < st.relations.length && spill !== 0; i++) {
                    if (i === idx) continue;
                    const key = 'g' + g + '-f' + i;
                    if (ST.diplomacy.relation(st, idx, i) >= K.SPILL_ALLY) setRep(world, key, rep(world, key) + spill);
                    else if (d > 0 && ST.diplomacy.atWar(st, idx, i)) setRep(world, key, rep(world, key) - spill);
                }
            }
        }
        return result;
    }

    // ---- ranks and worth ----------------------------------------------------------------------

    function rankOf(kind, v) {
        const t = K.RANKS[kind];
        let index = 0;
        for (let i = 0; i < t.length; i++) if (v >= t[i]) index = i;
        const next = index + 1 < t.length ? t[index + 1] : null;
        const progress = next === null ? 1 : ST.util.clamp((v - t[index]) / (next - t[index]), 0, 1);
        return { index: index, key: 'startrader.rank.' + kind + '.' + index, next: next, progress: progress };
    }

    function ranks(world) {
        const p = world.player;
        return {
            trade: rankOf('trade', Math.max(0, p.stats.profit)),
            combat: rankOf('combat', p.stats.kills),
            notoriety: notoriety(world)
        };
    }

    // Standing tier with one faction: 0 below 25, 1 from 25 (faction jobs), 2 from 60 (cheaper gate pass), 3 from 85 (quartermaster).
    function repTier(world, key) {
        const v = rep(world, key);
        let tier = 0;
        for (let i = 0; i < K.REP_TIERS.length; i++) if (v >= K.REP_TIERS[i]) tier = i + 1;
        return tier;
    }

    // ---- heat and notoriety -------------------------------------------------------------------

    // How hot the player is (0..100): rises with crimes, fades 1 per 10 days. A save without it starts at 4 per piracy, at most 30 (a veteran does not load as infamous).
    function heat(world) {
        const p = world && world.player;
        if (!p) return 0;
        if (typeof p.heat !== 'number' || !Number.isFinite(p.heat)) {
            p.heat = ST.util.clamp(4 * ((p.stats && p.stats.piracy) || 0), 0, 30);
        }
        return p.heat;
    }

    function addHeat(world, n) {
        if (!world || !world.player) return 0;
        const d = Number(n);
        const cur = heat(world);
        world.player.heat = ST.util.clamp(cur + (Number.isFinite(d) ? d : 0), 0, 100);
        return world.player.heat;
    }

    // Notoriety 0..100: heat plus one per 1000 credits of bounty on the player's head.
    function notoriety(world) {
        const p = world && world.player;
        if (!p) return 0;
        let bounty = 0;
        Object.keys(p.legal || {}).forEach(function (fk) { bounty += (p.legal[fk] && p.legal[fk].bounty) || 0; });
        return ST.util.clamp(Math.round(heat(world)) + Math.floor(bounty / 1000), 0, 100);
    }

    function netWorth(world) {
        const p = world.player;
        let cargo = 0;
        Object.keys(p.cargo).forEach(function (cid) {
            const c = ST.goods.get(cid);
            if (c) cargo += Math.floor(p.cargo[cid].qty * c.base * 0.8);
        });
        return p.credits + ST.ships.value(p.ship) + cargo - p.debt;
    }

    // ---- log and stats ------------------------------------------------------------------------

    function log(world, textRef) {
        if (!textRef) return;
        world.log.unshift({ day: world.day, text: textRef });
        if (world.log.length > 120) world.log.length = 120;
    }

    function record(world, stat, delta) {
        const stats = world.player.stats;
        if (STAT_KEYS.indexOf(stat) < 0) return;
        const d = Math.round(Number(delta));
        if (!Number.isFinite(d)) return;
        stats[stat] = stat === 'profit' ? stats[stat] + d : Math.max(0, stats[stat] + d);
    }

    // ---- trade journal: the log line of a trade and the realised gain of the current trip ------------

    const TRIP_CAP = 1000000000;

    // The gain of the sales since the last launch (flags.tripGain; absent in old saves: 0).
    function tripGain(world) {
        const v = world && world.flags ? Number(world.flags.tripGain) : 0;
        return Number.isFinite(v) ? Math.round(v) : 0;
    }

    function addTripGain(world, gain) {
        const d = Math.round(Number(gain));
        if (!world || !world.flags || !Number.isFinite(d)) return tripGain(world);
        const next = ST.util.clamp(tripGain(world) + d, -TRIP_CAP, TRIP_CAP);
        if (next === 0) delete world.flags.tripGain; else world.flags.tripGain = next;
        return next;
    }

    function clearTrip(world) {
        if (world && world.flags) delete world.flags.tripGain;
    }

    // One captain's log line per trade: what changed hands and, on a sale, the gain against the price paid.
    // gainRef is the already formatted gain (a text reference or a string).
    function logTrade(world, side, goodId, qty, total, gainRef) {
        if (!world || (side !== 'buy' && side !== 'sell')) return;
        log(world, {
            key: 'startrader.log.trade.' + side,
            params: { qty: { qty: qty }, good: { commodity: goodId }, total: { cr: total }, gain: gainRef === undefined ? '' : gainRef }
        });
    }

    // Unpaid bounty claims of the captain (all factions), in credits.
    function unpaidClaims(world) {
        const claims = world && world.player && world.player.claims;
        if (!claims || typeof claims !== 'object') return 0;
        let sum = 0;
        Object.keys(claims).forEach(function (k) {
            const n = Math.round(Number(claims[k]));
            if (Number.isFinite(n) && n > 0) sum += n;
        });
        return sum;
    }

    // What abandoning a mission costs, read from the mission data (the same numbers missions.js applies when it fails a job):
    // { rep: reputation points lost (positive), collateral: credits forfeited, faction: the issuing faction key }.
    function abandonCost(world, mission) {
        if (!mission) return { rep: 0, collateral: 0, faction: '' };
        let rule = null;
        try {
            rule = ST.missions && typeof ST.missions.repOf === 'function' ? ST.missions.repOf(mission) : null;
        } catch (err) {
            rule = null;
        }
        const fail = rule ? Number(rule.fail) : 0;
        const coll = Math.round(Number(mission.data && mission.data.collateral));
        return {
            rep: Number.isFinite(fail) ? Math.abs(fail) : 0,
            collateral: Number.isFinite(coll) && coll > 0 ? coll : 0,
            faction: mission.faction || ''
        };
    }

    // ---- progress notices and the long goal ----------------------------------------------------

    function noticeRef(world, ref) {
        log(world, ref);
        return ref;
    }

    // Called after play steps: a rank that rose since the last call is logged and returned as a text reference. The
    // baselines live in flags.rankTrade / flags.rankCombat (a missing one is set silently; a fall never lowers it, so a rank is announced only above the highest one announced).
    // The first time a chartered captain's net worth reaches K.TYCOON the tycoon notice and a news item are added.
    function progressNotices(world) {
        const out = [];
        if (!world || !world.player || !world.flags) return out;
        const r = ranks(world);
        [['trade', 'rankTrade'], ['combat', 'rankCombat']].forEach(function (pair) {
            const now = r[pair[0]].index;
            const was = world.flags[pair[1]];
            if (typeof was !== 'number' || !Number.isFinite(was)) {
                world.flags[pair[1]] = now;
            } else if (now > was) {
                world.flags[pair[1]] = now;
                out.push(noticeRef(world, ST.util.text('startrader.log.rank_up', { rank: { key: r[pair[0]].key } })));
            }
        });
        if (typeof world.flags.victory === 'number' && world.flags.tycoon === undefined && netWorth(world) >= K.TYCOON) {
            world.flags.tycoon = world.day;
            out.push(noticeRef(world, ST.util.text('startrader.log.tycoon', {})));
            if (ST.events && typeof ST.events.pushNews === 'function') {
                ST.events.pushNews(world, { id: 'tycoon', kind: 'player.tycoon', text: ST.util.text('startrader.news.tycoon', { name: world.player.name }) });
            }
        }
        return out;
    }

    // The long goal of the captain: the charter first, then net worth K.TYCOON. { id, target, value, reached, day }.
    function goal(world) {
        const flags = (world && world.flags) || {};
        if (typeof flags.victory !== 'number') {
            return { id: 'charter', target: K.CHARTER, value: Math.max(0, world.player.credits), reached: false, day: null };
        }
        const done = typeof flags.tycoon === 'number';
        return { id: 'tycoon', target: K.TYCOON, value: netWorth(world), reached: done, day: done ? flags.tycoon : null };
    }

    ST.player = {
        K: K,
        repTier: repTier,
        progressNotices: progressNotices,
        goal: goal,
        tripGain: tripGain,
        addTripGain: addTripGain,
        clearTrip: clearTrip,
        logTrade: logTrade,
        unpaidClaims: unpaidClaims,
        abandonCost: abandonCost,
        SCENARIOS: SCENARIOS,
        isScenario: isScenario,
        cleanName: cleanName,
        STAT_KEYS: STAT_KEYS,
        create: create,
        addCredits: addCredits,
        addCargo: addCargo,
        removeCargo: removeCargo,
        cargoQty: cargoQty,
        markedUnits: markedOf,
        specLots: specLots,
        addRep: addRep,
        rep: rep,
        setRep: setRep,
        ranks: ranks,
        heat: heat,
        addHeat: addHeat,
        notoriety: notoriety,
        rankOf: rankOf,
        netWorth: netWorth,
        log: log,
        record: record
    };
})(typeof window !== 'undefined' ? window : globalThis);

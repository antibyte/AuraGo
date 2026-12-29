/* StarTrader events: seeded economic events, war effects on prices, the news feed and cantina rumours. DOM-free. */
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

    const KINDS = deepFreeze(['shortage', 'surplus', 'festival', 'plague', 'strike', 'boom', 'blockade', 'war_demand']);
    const SEEDED = KINDS.filter(function (k) { return k !== 'war_demand'; });

    const K = deepFreeze({
        SLOT_DAYS: 30, COUNT_P: [0.50, 0.38, 0.12], NEWS_RANGE: 150, NEWS_RANGE_TRADE: 300, LOOKAHEAD: 10,
        ROLL_NEWS_MAX: 6, NEWS_CAP: 60, WORLD_EVENTS_MAX: 64, DIP_MAX: 10, FACTOR_MIN: 0.4, FACTOR_MAX: 2.5,
        FRONTLINE: 1.15, RUMOUR_EVENT_RANGE: 200, RUMOUR_PRICE_RANGE: 150, RUMOUR_PIRATE_RANGE: 150,
        RUMOUR_PRICE_RATIO: 1.25, RUMOUR_CHEAP_RATIO: 0.75, RUMOUR_FALSE: 0.25, SLOT_CACHE: 4096, TIP_DAYS: 10, TIP_MAX: 12,
        TIP_FACTORS: { plague: { medicine: 2.0 }, festival: { spirits: 1.4, spices: 1.4, art: 1.4, exotic_fabrics: 1.4 }, boom: { machinery: 1.3, tools: 1.3, electronics: 1.3, robots: 1.3 }, war_demand: { small_arms: 1.5, munitions: 1.5, combat_drones: 1.5 } },
        DAYS: { shortage: [5, 15], surplus: [5, 15], festival: [5, 8], plague: [10, 30], strike: [5, 12], boom: [15, 30], blockade: [5, 12] },
        // Price factors of the dock events (rule 2); war_demand is applied per war state in effects().
        FACTORS: {
            shortage: {}, surplus: {},
            festival: { spirits: 1.4, spices: 1.4, art: 1.4, exotic_fabrics: 1.4, grain: 1.15, protein: 1.15 },
            plague: { medicine: 2.0, protein: 1.2, exotic_creatures: 0.6 },
            boom: { machinery: 1.3, tools: 1.3, electronics: 1.3, robots: 1.3, consumer_goods: 1.25 },
            war_demand: { small_arms: 1.5, munitions: 1.5, combat_drones: 1.5, medicine: 1.3, ship_parts: 1.25, alloys: 1.2, fuel_cells: 1.2 }
        },
        ART: { festival: 'festival', plague: 'plague', blockade: 'battle', war_demand: 'war', surplus: 'convoy', boom: 'convoy', shortage: null, strike: null },
        DIP_ART: { war: 'war', peace: 'peace', incident: 'battle' }
    });

    const slotCache = new Map();

    function clamp(v, lo, hi) { return ST.util.clamp(v, lo, hi); }

    // ---- seeded timeline ----------------------------------------------------------------------

    function kindWeight(kind, dock, sys) {
        const eco = dock ? dock.economy : null;
        switch (kind) {
            case 'shortage': case 'surplus': return 25;
            case 'festival': return 10 + (eco === 'tourism' ? 10 : 0);
            case 'plague': return Math.max(0, 6 - (dock && dock.tech >= 7 ? 4 : 0));
            case 'strike':
                if (dock && dock.government === 'commune') return 0;
                return 10 + (eco === 'industrial' || eco === 'mining' ? 5 : 0);
            case 'boom': return 10 + (eco === 'hightech' || eco === 'trade_hub' ? 5 : 0);
            default: return 6 * (1 + (5 - sys.security0) / 5);
        }
    }

    function pickCommodity(rng, seed, dock, kind) {
        const eq = ST.economy.equilibrium(seed, dock);
        const stub = { seed: seed, diplo: null };
        const gov = ST.economy.governmentOf(seed, dock.systemId);
        const pg = ST.galaxy.parseId(dock.systemId);
        const owner = ST.diplomacy.ownerKey(seed, ST.economy.diploOf(stub, pg.g), pg.s);
        const law = ST.economy.forbiddenTable(stub, owner, gov);
        const pool = ST.goods.LIST.filter(function (c) {
            return eq[c.id] > 0 && ST.economy.roomOf(ST.economy.legalState(stub, owner, gov, c.id), dock, law[c.id] === 'restricted', gov) === 'front';
        });
        if (!pool.length) return null;
        const weight = kind === 'shortage' ? function (c) { return 1 + (c.cons[dock.economy] || 0); }
            : function (c) { return 1 + (c.prod[dock.economy] || 0); };
        return rng.weighted(pool, weight).id;
    }

    function genSlot(seed, g, s, k) {
        const sys = ST.galaxy.system(seed, g, s);
        const docks = sys ? ST.galaxy.dockables(sys) : [];
        const out = [];
        if (!sys) return out;
        const rng = ST.rng.stream(seed, 'ev', g, s, k);
        const u = rng.next();
        const n = u < K.COUNT_P[0] ? 0 : u < K.COUNT_P[0] + K.COUNT_P[1] ? 1 : 2;
        for (let i = 0; i < n; i++) {
            const start = k * K.SLOT_DAYS + rng.int(K.SLOT_DAYS);
            const dock = docks.length ? rng.pick(docks) : null;
            const kind = rng.weighted(SEEDED, function (kd) { return kindWeight(kd, dock, sys); });
            const span = K.DAYS[kind];
            const dur = rng.irange(span[0], span[1]);
            let commodity = null;
            if (kind === 'shortage' || kind === 'surplus') {
                commodity = dock ? pickCommodity(rng, seed, dock, kind) : null;
                if (!commodity) continue;
            }
            if (!dock && kind !== 'blockade') continue;
            out.push({
                id: 'e' + g + '-' + s + '-' + k + '-' + i, kind: kind, g: g, s: s, dock: kind === 'blockade' ? null : dock.id,
                faction: null, commodity: commodity, start: start, end: start + dur, source: 'seed'
            });
        }
        return out;
    }

    function slotEvents(seed, g, s, k) {
        if (k < 0) return [];
        const key = seed + '|' + g + '|' + s + '|' + k;
        let hit = slotCache.get(key);
        if (!hit) {
            hit = genSlot(seed, g, s, k);
            if (slotCache.size >= K.SLOT_CACHE) slotCache.clear();
            slotCache.set(key, hit);
        }
        return hit;
    }

    function copy(ev) {
        return { id: ev.id, kind: ev.kind, g: ev.g, s: ev.s, dock: ev.dock, faction: ev.faction, commodity: ev.commodity, start: ev.start, end: ev.end, source: ev.source };
    }

    // Seeded events of one system that overlap [from, to) (slots k-1 .. k+1 cover every duration).
    function seededIn(seed, g, s, from, to) {
        const out = [];
        const k0 = Math.floor(from / K.SLOT_DAYS) - 1;
        const k1 = Math.floor(to / K.SLOT_DAYS);
        for (let k = k0; k <= k1; k++) {
            slotEvents(seed, g, s, k).forEach(function (ev) {
                if (ev.start < to && ev.end > from) out.push(ev);
            });
        }
        return out;
    }

    function parseSystem(systemId) {
        const p = ST.galaxy.parseId(systemId);
        return p && p.b === null ? p : null;
    }

    function warsOf(st, owner) {
        return owner >= 0 ? st.wars.filter(function (w) { return w.a === owner || w.b === owner; }) : [];
    }

    function warRecord(g, w) {
        return {
            id: 'war:' + g + ':' + w.a + '-' + w.b, kind: 'war_demand', g: g, s: 0, dock: null, faction: 'g' + g + '-f' + w.a,
            commodity: null, start: w.since * ST.diplomacy.EPOCH_DAYS, end: null, source: 'diplo'
        };
    }

    function active(world, systemId) {
        const p = parseSystem(systemId);
        if (!p) return [];
        const d = world.day;
        const out = seededIn(world.seed, p.g, p.s, d, d + 1e-9).filter(function (ev) { return ev.start <= d; }).map(copy);
        const st = ST.economy.diploOf(world, p.g);
        warsOf(st, ST.diplomacy.ownerOf(st, p.s)).forEach(function (w) {
            const r = warRecord(p.g, w);
            r.s = p.s;
            out.push(r);
        });
        return out.sort(function (a, b) { return a.start - b.start || (a.id < b.id ? -1 : 1); });
    }

    function upcoming(world, systemId, days) {
        const p = parseSystem(systemId);
        if (!p) return [];
        const d = world.day;
        return seededIn(world.seed, p.g, p.s, d, d + days).filter(function (ev) { return ev.start > d && ev.start <= d + days; })
            .map(copy).sort(function (a, b) { return a.start - b.start || (a.id < b.id ? -1 : 1); });
    }

    // ---- price effects ------------------------------------------------------------------------

    function seededFactor(ev, c, dock) {
        const table = K.FACTORS[ev.kind];
        if (ev.kind === 'shortage') return ev.commodity === c.id ? 1.7 : 1;
        if (ev.kind === 'surplus') return ev.commodity === c.id ? 0.6 : 1;
        if (ev.kind === 'strike') return (c.prod[dock.economy] || 0) >= 2 ? 1.3 : 1;
        if (ev.kind === 'blockade') return c.cat === 'restricted' ? 1.4 : 1.25;
        let f = table && table[c.id] ? table[c.id] : 1;
        if (ev.kind === 'boom' && c.cat === 'luxury') f = 1.15;
        return f;
    }

    function warFactor(c) {
        const t = K.FACTORS.war_demand;
        if (t[c.id]) return t[c.id];
        return c.cat === 'luxury' ? 0.85 : 1;
    }

    // { factor: {cid -> 0.4..2.5}, kind: {cid -> dominant EventKind | null} } for one dock; pure in (seed, day, diplo).
    function effects(world, dockArg) {
        const dock = typeof dockArg === 'string' ? ST.galaxy.dock(world.seed, dockArg) : dockArg;
        const factor = {};
        const kind = {};
        if (!dock) return { factor: factor, kind: kind };
        const p = parseSystem(dock.systemId);
        const d = world.day;
        const mine = seededIn(world.seed, p.g, p.s, d, d + 1e-9).filter(function (ev) {
            return ev.start <= d && (ev.dock === dock.id || ev.dock === null);
        });
        const st = ST.economy.diploOf(world, p.g);
        const owner = ST.diplomacy.ownerOf(st, p.s);
        const wars = warsOf(st, owner);
        let w = 1;
        if (wars.length) {
            let ex = 0;
            wars.forEach(function (x) { ex = Math.max(ex, x.exhaustion || 0); });
            w = clamp(1 - ex / 100, 0.4, 1);
        }
        const front = owner >= 0 && ST.diplomacy.frontline(world.seed, st, p.s) !== null;
        ST.goods.LIST.forEach(function (c) {
            let f = 1;
            let best = 0;
            let bestKind = null;
            const note = function (k, v) {
                if (v === 1) return;
                f *= v;
                const mag = Math.abs(Math.log(v));
                if (mag > best) { best = mag; bestKind = k; }
            };
            mine.forEach(function (ev) { note(ev.kind, seededFactor(ev, c, dock)); });
            if (wars.length) note('war_demand', 1 + (warFactor(c) - 1) * w);
            if (front && c.legal !== 'illegal') note('war_demand', K.FRONTLINE);
            factor[c.id] = clamp(f, K.FACTOR_MIN, K.FACTOR_MAX);
            kind[c.id] = bestKind;
        });
        return { factor: factor, kind: kind };
    }

    function factor(world, dock, cid) {
        const fx = effects(world, dock);
        return typeof fx.factor[cid] === 'number' ? fx.factor[cid] : 1;
    }

    // ---- news ---------------------------------------------------------------------------------

    function pushNews(world, item) {
        if (!world.flags) world.flags = {};
        if (!Array.isArray(world.news)) world.news = [];
        const id = item.id || ('n' + (world.flags.newsSeq = (world.flags.newsSeq || 0) + 1));
        for (let i = 0; i < world.news.length; i++) if (world.news[i].id === id) return false;
        world.news.unshift({
            id: id, day: typeof item.day === 'number' ? item.day : world.day, g: typeof item.g === 'number' ? item.g : world.loc.g,
            kind: item.kind, text: item.text, art: item.art || null
        });
        if (world.news.length > K.NEWS_CAP) world.news.length = K.NEWS_CAP;
        return true;
    }

    function onDiplomacy(world, items) {
        const list = (items || []).slice(-K.DIP_MAX);
        let n = 0;
        list.forEach(function (it) {
            const g = typeof it.g === 'number' ? it.g : world.loc.g;
            if (pushNews(world, { id: 'dip:' + g + ':' + (it.id || (it.day + it.kind)), day: it.day, g: g, kind: it.kind, text: it.text, art: it.art || null })) n++;
        });
        return n;
    }

    function newsParams(world, ev, sys) {
        const days = { days: Math.max(1, Math.round(ev.end - Math.max(world.day, ev.start))) };
        // A blockade covers the whole system: its texts speak of the markets of {system}, no single dock.
        if (ev.kind === 'blockade') return { system: sys.name, days: days };
        const dock = ev.dock ? ST.galaxy.dock(world.seed, ev.dock) : null;
        const params = { dock: dock ? dock.name : sys.name, system: sys.name };
        if (ev.commodity) params.goods = { commodity: ev.commodity };
        params.days = days;
        return params;
    }

    function newsRange(world) {
        return ST.ships.stats(world.player.ship).trade > 0 ? K.NEWS_RANGE_TRADE : K.NEWS_RANGE;
    }

    function inRange(world) {
        const gal = ST.galaxy.galaxy(world.seed, world.loc.g);
        const list = [world.loc.s].concat(ST.galaxy.systemsNear(gal, world.loc.s, newsRange(world)));
        return list.map(function (s, i) { return { s: s, rank: i }; });
    }

    // ---- war demand news ----------------------------------------------------------------------

    function warFlag(g, w) { return 'warNews.' + g + '.' + w.a + '-' + w.b; }

    // Wars of the current galaxy that touch a system in news range: [{ flag, w, s, dock }] (the nearest owned system).
    function warsInRange(world) {
        const g = world.loc.g;
        const st = ST.economy.diploOf(world, g);
        const gal = ST.galaxy.galaxy(world.seed, g);
        const near = inRange(world);
        const out = [];
        st.wars.forEach(function (w) {
            for (let i = 0; i < near.length; i++) {
                const owner = ST.diplomacy.ownerOf(st, near[i].s);
                if (owner !== w.a && owner !== w.b) continue;
                const docks = ST.galaxy.dockables(gal.systems[near[i].s]);
                out.push({ flag: warFlag(g, w), w: w, s: near[i].s, dock: docks.length ? docks[0] : null });
                return;
            }
        });
        return out;
    }

    // One item when a war that raises demand near the player starts and one when it is over (the flag remembers it).
    function warNews(world, toDay, out) {
        const g = world.loc.g;
        const live = {};
        const st = ST.economy.diploOf(world, g);
        st.wars.forEach(function (w) { live[warFlag(g, w)] = true; });
        warsInRange(world).forEach(function (r) {
            if (world.flags[r.flag] !== undefined) return;
            const sys = ST.galaxy.system(world.seed, g, r.s);
            const item = {
                id: 'ev:' + r.flag + '@' + r.w.since, day: toDay, g: g, kind: 'war_demand',
                text: r.dock ? ST.util.text('startrader.news.war_demand', { system: sys.name, dock: r.dock.name })
                    : ST.util.text('startrader.news.war_demand.system', { system: sys.name }), art: K.ART.war_demand
            };
            world.flags[r.flag] = r.s + ':' + r.w.since;
            if (pushNews(world, item)) out.push(world.news[0]);
        });
        Object.keys(world.flags).forEach(function (k) {
            if (k.indexOf('warNews.' + g + '.') !== 0 || live[k]) return;
            const parts = String(world.flags[k]).split(':');
            const sys = ST.galaxy.system(world.seed, g, Number(parts[0]));
            delete world.flags[k];
            if (!sys) return;
            const item = {
                id: 'ev:' + k + '@' + parts[1] + ':end', day: toDay, g: g, kind: 'war_demand',
                text: ST.util.text('startrader.news.war_demand.end', { system: sys.name }), art: K.ART.war_demand
            };
            if (pushNews(world, item)) out.push(world.news[0]);
        });
    }

    function roll(world, fromDay, toDay) {
        const out = [];
        const g = world.loc.g;
        const found = [];
        inRange(world).forEach(function (e) {
            seededIn(world.seed, g, e.s, toDay, toDay + K.LOOKAHEAD).forEach(function (ev) {
                if (ev.start <= toDay + K.LOOKAHEAD && ev.end > toDay) found.push({ ev: ev, rank: e.rank });
            });
        });
        found.sort(function (a, b) { return a.rank - b.rank || a.ev.start - b.ev.start || (a.ev.id < b.ev.id ? -1 : 1); });
        const st = ST.economy.diploOf(world, g);
        const wars = st.wars.map(function (w) { return warRecord(g, w); });
        world.events = wars.concat(found.map(function (f) { return copy(f.ev); })).slice(0, K.WORLD_EVENTS_MAX);
        for (let i = 0; i < found.length && out.length < K.ROLL_NEWS_MAX; i++) {
            const ev = found[i].ev;
            const started = ev.start > fromDay && ev.start <= toDay;
            const running = ev.start <= toDay && ev.end > toDay;
            if (!started && !running) continue;
            const sys = ST.galaxy.system(world.seed, g, ev.s);
            const item = {
                id: 'ev:' + ev.id, day: toDay, g: g, kind: ev.kind, text: ST.util.text('startrader.news.' + ev.kind, newsParams(world, ev, sys)),
                art: K.ART[ev.kind]
            };
            if (pushNews(world, item)) out.push(world.news[0]);
        }
        warNews(world, toDay, out);
        return out;
    }


    // ---- market tips (map price fallback) -------------------------------------------------------

    // Goods a running or coming event moves, with the side the player acts on and the price factor (rule C2).
    function tipRows(ev) {
        const out = [];
        if (ev.kind === 'shortage' && ev.commodity) out.push({ cid: ev.commodity, side: 'sell', f: 1.7 });
        else if (ev.kind === 'surplus' && ev.commodity) out.push({ cid: ev.commodity, side: 'buy', f: 0.6 });
        else if (K.TIP_FACTORS[ev.kind]) Object.keys(K.TIP_FACTORS[ev.kind]).forEach(function (cid) { out.push({ cid: cid, side: 'sell', f: K.TIP_FACTORS[ev.kind][cid] }); });
        return out;
    }

    function tipSig(world, g, evs, flagKeys) {
        const st = ST.economy.diploOf(world, g);
        const wars = g === world.loc.g ? st.wars.map(function (w) { return w.a + '-' + w.b; }).join(',') : '';
        const permits = ST.law && ST.law.permitted ? Object.keys(world.player && world.player.rep || {}).filter(function (key) { return ST.law.permitted(world, key); }) : [];
        return [world.seed, g, world.loc.s, newsRange(world), Math.floor(world.day), evs.map(function (e) { return e.id; }).join(','), wars, permits.join(','),
            flagKeys.map(function (k) { return k + '=' + world.flags[k]; }).join(',')].join('|');
    }

    let tipMemo = null;

    // Price hints the player holds for galaxy g: [{ dockId, s, cid, side, est, day, source }] sorted by dock, good and side.
    // The list is cached while nothing it depends on changes; callers must not modify it.
    function tips(world, gArg) {
        const g = typeof gArg === 'number' ? gArg : world.loc.g;
        if (!world.flags) world.flags = {};
        const evs = Array.isArray(world.events) ? world.events.filter(function (e) { return e && e.g === g; }) : [];
        const flagKeys = Object.keys(world.flags).filter(function (k) { return k.indexOf('tip.') === 0; }).sort();
        const sig = tipSig(world, g, evs, flagKeys);
        if (tipMemo && tipMemo.world === world && tipMemo.sig === sig) return tipMemo.list;
        const day = Math.floor(world.day);
        const gal = ST.galaxy.galaxy(world.seed, g);
        const seen = {};
        const out = [];
        const add = function (dockId, cid, side, est, tday, source) {
            const key = dockId + '|' + cid + '|' + side + '|' + source;
            const c = ST.goods.get(cid);
            const p = ST.galaxy.parseId(dockId);
            if (seen[key] || !c || c.legal === 'illegal' || !p || p.g !== g) return;
            // a sell tip only makes sense where the dock buys the good at its front counter
            if (source === 'event' && side === 'sell') {
                const lg = ST.economy.legality(world, dockId, cid);
                if (!lg || !lg.canSell || lg.room !== 'front') return;
            }
            seen[key] = true;
            out.push({ dockId: dockId, s: p.s, cid: cid, side: side, est: est, day: tday, source: source });
        };
        const fromEvent = function (ev) {
            if (ev.start > day + K.TIP_DAYS || (typeof ev.end === 'number' && ev.end <= day)) return;
            let ids = [];
            if (ev.dock) ids = [ev.dock];
            else if (gal && gal.systems[ev.s]) ids = ST.galaxy.dockables(gal.systems[ev.s]).map(function (d) { return d.id; });
            tipRows(ev).forEach(function (r) {
                const c = ST.goods.get(r.cid);
                if (c) ids.forEach(function (id) { add(id, r.cid, r.side, Math.round(c.base * r.f), day, 'event'); });
            });
        };
        evs.forEach(function (ev) { if (ev.kind !== 'war_demand' || ev.source !== 'diplo') fromEvent(ev); });
        if (g === world.loc.g) {
            warsInRange(world).forEach(function (r) {
                fromEvent({ kind: 'war_demand', g: g, s: r.s, dock: null, commodity: null, start: r.w.since * ST.diplomacy.EPOCH_DAYS, end: null });
            });
        }
        flagKeys.forEach(function (k) {
            const m = /^tip\.(g\d+-s\d+-b\d+)\.([a-z0-9_]+)$/.exec(k);
            const v = Number(world.flags[k]);
            const c = m ? ST.goods.get(m[2]) : null;
            if (!c || !Number.isFinite(v) || Math.floor(v / 2) < day - K.TIP_DAYS) return;
            const sell = v % 2 === 1;
            add(m[1], m[2], sell ? 'sell' : 'buy', Math.round(c.base * (sell ? 1.3 : 0.75)), Math.floor(v / 2), 'rumour');
        });
        out.sort(function (a, b) { return a.dockId < b.dockId ? -1 : a.dockId > b.dockId ? 1 : a.cid < b.cid ? -1 : a.cid > b.cid ? 1 : a.side < b.side ? -1 : a.side > b.side ? 1 : a.source < b.source ? -1 : 1; });
        tipMemo = { world: world, sig: sig, list: out };
        return out;
    }

    // Remembers the price hint of a rumour as a flag tip.<dock>.<good> = day * 2 + (1 for a sell tip); keeps the 12 newest from the last 10 days.
    function noteTip(world, item) {
        if (!item || item.kind !== 'price' || item.truth === false || typeof item.dockId !== 'string' || !ST.goods.get(item.commodity)) return false;
        if (!world.flags) world.flags = {};
        const day = Math.floor(world.day);
        world.flags['tip.' + item.dockId + '.' + item.commodity] = day * 2 + (item.side === 'buy' ? 0 : 1);
        const keys = Object.keys(world.flags).filter(function (k) { return k.indexOf('tip.') === 0; });
        const live = [];
        keys.forEach(function (k) {
            if (Math.floor(Number(world.flags[k]) / 2) < day - K.TIP_DAYS || !Number.isFinite(Number(world.flags[k]))) delete world.flags[k]; else live.push(k);
        });
        live.sort(function (a, b) { return world.flags[b] - world.flags[a] || (a < b ? -1 : 1); });
        live.slice(K.TIP_MAX).forEach(function (k) { delete world.flags[k]; });
        return true;
    }

    // ---- rumours ------------------------------------------------------------------------------

    function eventRumour(world, ev, truth) {
        const sys = ST.galaxy.system(world.seed, ev.g, ev.s);
        const dock = ev.dock ? ST.galaxy.dock(world.seed, ev.dock) : null;
        const params = ev.kind === 'blockade' ? { system: sys.name } : { dock: dock ? dock.name : sys.name, system: sys.name };
        if (ev.commodity) params.goods = { commodity: ev.commodity };
        if (ev.kind !== 'blockade' && typeof ev.end === 'number') params.days = { days: Math.max(1, Math.round(ev.end - ev.start)) };
        // a war-demand rumour about a system without a dockable body names the system once (its own text without {dock})
        const key = 'startrader.rumour.event.' + ev.kind + (ev.kind === 'war_demand' && !dock ? '.system' : '');
        return {
            text: ST.util.text(key, params), truth: truth, kind: 'event', evKind: ev.kind, systemId: sys.id,
            dockId: ev.dock, commodity: ev.commodity
        };
    }

    function nearSystems(world, gal, range) {
        return [world.loc.s].concat(ST.galaxy.systemsNear(gal, world.loc.s, range));
    }

    function docksOf(world, gal, list) {
        const out = [];
        list.forEach(function (s) { ST.galaxy.dockables(gal.systems[s]).forEach(function (d) { out.push(d); }); });
        return out;
    }

        // Up to two "buyers pay well elsewhere" tips (best ratio) and one "cheap over there" tip from the docks nearby.
    function priceTips(world, here, near) {
        const local = ST.economy.market(world, here);
        const sells = [];
        let cheap = null;
        near.forEach(function (d) {
            if (d.id === here.id) return;
            const m = ST.economy.market(world, d);
            for (let j = 0; j < m.rows.length; j++) {
                const lr = local.rows[j];
                const r = m.rows[j];
                if (lr.legal === 'illegal' || r.legal === 'illegal') continue;
                if (lr.s0 > 0 && lr.canBuy && r.canSell && r.mid >= K.RUMOUR_PRICE_RATIO * lr.mid) sells.push({ ratio: r.mid / lr.mid, dock: d, cid: r.id });
                if (r.s0 > 0 && r.canBuy && lr.canSell && r.mid <= K.RUMOUR_CHEAP_RATIO * lr.mid) {
                    const ratio = lr.mid / r.mid;
                    if (!cheap || ratio > cheap.ratio || (ratio === cheap.ratio && (d.id < cheap.dock.id || (d.id === cheap.dock.id && r.id < cheap.cid)))) cheap = { ratio: ratio, dock: d, cid: r.id };
                }
            }
        });
        sells.sort(function (a, b) { return b.ratio - a.ratio || (a.dock.id < b.dock.id ? -1 : a.dock.id > b.dock.id ? 1 : a.cid < b.cid ? -1 : 1); });
        const picked = [];
        sells.forEach(function (e) {
            if (picked.length < 2 && !picked.some(function (p) { return p.cid === e.cid; })) picked.push(e);
        });
        const out = picked.map(function (e) { return tipItem(world, e, 'startrader.rumour.price', 'sell'); });
        if (cheap) out.push(tipItem(world, cheap, 'startrader.rumour.cheap', 'buy'));
        return out;
    }

    function tipItem(world, e, key, side) {
        const p = ST.galaxy.parseId(e.dock.systemId);
        const sys = ST.galaxy.system(world.seed, p.g, p.s);
        return {
            text: ST.util.text(key, { goods: { commodity: e.cid }, dock: e.dock.name, system: sys.name }),
            truth: true, kind: 'price', side: side, systemId: sys.id, dockId: e.dock.id, commodity: e.cid
        };
    }

    // Trade hints (price tips and the market events) are mentioned about 3:2:1 against war news and pirate warnings.
    function rumourWeight(item) {
        if (item.kind === 'price') return 3;
        if (item.kind === 'pirates') return 1;
        return item.evKind === 'blockade' || item.evKind === 'war_demand' ? 2 : 3;
    }

    function pirateTip(world, gal) {
        let best = null;
        nearSystems(world, gal, K.RUMOUR_PIRATE_RANGE).forEach(function (s) {
            const sec = ST.diplomacy.security(world.seed, ST.economy.diploOf(world, world.loc.g), s);
            if (!best || sec < best.sec) best = { s: s, sec: sec };
        });
        if (!best) return null;
        const sys = gal.systems[best.s];
        return { text: ST.util.text('startrader.rumour.pirates', { system: sys.name }), truth: true, kind: 'pirates', systemId: sys.id, dockId: null, commodity: null };
    }

    function falseRumour(world, rng, gal) {
        const near = nearSystems(world, gal, K.RUMOUR_EVENT_RANGE);
        const sysIdx = rng.pick(near);
        const sys = gal.systems[sysIdx];
        const type = rng.int(3);
        const docks = ST.galaxy.dockables(sys);
        const dock = docks.length ? rng.pick(docks) : null;
        if (type === 2 || !dock) {
            return { text: ST.util.text('startrader.rumour.pirates', { system: sys.name }), truth: false, kind: 'pirates', systemId: sys.id, dockId: null, commodity: null };
        }
        if (type === 1) {
            const c = rng.pick(ST.goods.LIST);
            return {
                text: ST.util.text('startrader.rumour.price', { goods: { commodity: c.id }, dock: dock.name, system: sys.name }),
                truth: false, kind: 'price', side: 'sell', systemId: sys.id, dockId: dock.id, commodity: c.id
            };
        }
        const real = active(world, sys.id).concat(upcoming(world, sys.id, K.LOOKAHEAD)).map(function (e) { return e.kind; });
        const kinds = SEEDED.filter(function (k) { return real.indexOf(k) < 0; });
        const kind = rng.pick(kinds);
        if (!kind) {
            return { text: ST.util.text('startrader.rumour.pirates', { system: sys.name }), truth: false, kind: 'pirates', systemId: sys.id, dockId: null, commodity: null };
        }
        const ev = { kind: kind, g: world.loc.g, s: sysIdx, dock: kind === 'blockade' ? null : dock.id, commodity: null, start: world.day, end: world.day + K.DAYS[kind][0] };
        if (kind === 'shortage' || kind === 'surplus') ev.commodity = rng.pick(ST.goods.LIST).id;
        return eventRumour(world, ev, false);
    }

    function rumour(world, dockArg) {
        const here = typeof dockArg === 'string' ? ST.galaxy.dock(world.seed, dockArg) : dockArg;
        if (!here) return [];
        const g = world.loc.g;
        const gal = ST.galaxy.galaxy(world.seed, g);
        const rng = ST.rng.stream(world.seed, 'rumour', here.id, Math.floor(world.day));
        const n = 1 + rng.int(3);
        const pool = [];
        nearSystems(world, gal, K.RUMOUR_EVENT_RANGE).forEach(function (s) {
            upcoming(world, gal.systems[s].id, K.LOOKAHEAD).forEach(function (ev) { pool.push(eventRumour(world, ev, true)); });
        });
        warsInRange(world).forEach(function (r) {
            pool.push(eventRumour(world, { kind: 'war_demand', g: g, s: r.s, dock: r.dock ? r.dock.id : null, commodity: null, start: r.w.since * ST.diplomacy.EPOCH_DAYS, end: null }, true));
        });
        priceTips(world, here, docksOf(world, gal, nearSystems(world, gal, K.RUMOUR_PRICE_RANGE))).forEach(function (t) { pool.push(t); });
        const pirates = pirateTip(world, gal);
        if (pirates) pool.push(pirates);
        const out = [];
        for (let i = 0; i < n; i++) {
            const lie = rng.chance(K.RUMOUR_FALSE);
            const item = !lie && pool.length ? rng.weighted(pool, rumourWeight) : falseRumour(world, rng, gal);
            out.push(item);
        }
        return out;
    }

    ST.events = {
        K: K,
        KINDS: KINDS,
        roll: roll,
        active: active,
        upcoming: upcoming,
        factor: factor,
        effects: effects,
        pushNews: pushNews,
        rumour: rumour,
        tips: tips,
        noteTip: noteTip,
        onDiplomacy: onDiplomacy,
        clearCache: function () { slotCache.clear(); }
    };
})(typeof window !== 'undefined' ? window : globalThis);

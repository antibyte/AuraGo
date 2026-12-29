/* StarTrader deals: the best trades a captain can start or finish at a port. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const KEY = 'startrader.deals.';
    const K = Object.freeze({
        JUMPS: 2, PORTS: 24, ROWS: 3,
        // what stays in the till besides fuel and wages, and how much fuel the captain should have for a trip
        KEEP: 100, FUEL_ROOM: 1.5,
        // the flight inside a system, per system passed, and what loading and docking cost the captain on top when deals are ranked
        LEG_DAYS: 0.2, HANDLING: 0.5,
        // a deal has to bring this much after fuel, in credits and as a share of its price
        GAIN_MIN: 25, MARGIN_MIN: 0.05,
        // what goods aboard cost per day of waiting, as a share of their price here; a good deal from here costs more
        DAY_RATE: 0.08,
        // the port on the course already set wins a close call, so that the advice does not change its mind every day
        COURSE_BONUS: 1.1,
        // long rows of unit prices are sampled at this many points first; the finalists are added up unit by unit
        SAMPLES: 6, FINAL: 6
    });

    let memoKey = '';
    let memoValue = null;

    function text(name, params) { return ST.util.text(KEY + name, params || {}); }
    function core() { return ST.economy.core; }
    function fail(reason, ref) { return { ok: false, reason: reason, text: ref || text('reason.' + reason), qty: 0, paid: 0 }; }

    // ---- the ports within reach -------------------------------------------------------------------------------

    function trip(route, s) {
        const jumps = route ? route.jumps : 0;
        const days = (route ? route.days : 0) + K.LEG_DAYS * (jumps + 1);
        return { s: s, route: route, jumps: jumps, fuel: route ? route.fuel : 0, days: days, effort: days + K.HANDLING };
    }

    // The systems the ship reaches with one tank and at most two jumps, this one first.
    function reach(world, stats) {
        const gal = ST.world.galaxy(world);
        const from = world.loc.s;
        const seen = {};
        const out = [trip(null, from)];
        seen[from] = true;
        let edge = [from];
        for (let j = 0; j < K.JUMPS; j++) {
            const next = [];
            edge.forEach(function (s) {
                ST.routes.neighbors(gal, s, stats).forEach(function (h) {
                    if (seen[h.to]) return;
                    seen[h.to] = true;
                    next.push(h.to);
                });
            });
            edge = next;
            next.forEach(function (s) {
                const route = ST.routes.plan(gal, from, s, stats);
                if (route.ok && route.jumps <= K.JUMPS && route.fuel <= stats.fuel + 1e-9) out.push(trip(route, s));
            });
        }
        return out.sort(function (a, b) { return a.jumps - b.jumps || a.days - b.days || a.s - b.s; });
    }

    // The nearest ports that let the captain in. The port the ship is docked at comes along as `here`.
    function ports(world, dockId, stats) {
        const gal = ST.world.galaxy(world);
        const out = [];
        reach(world, stats).forEach(function (t) {
            if (out.length >= K.PORTS) return;
            const sys = gal.systems[t.s];
            ST.galaxy.dockables(sys).forEach(function (dock) {
                if (out.length >= K.PORTS || dock.id === dockId) return;
                if (ST.law && !ST.law.canDock(world, dock.id).ok) return;
                out.push({ dock: dock, sys: sys, trip: t, ctx: null, goods: {} });
            });
        });
        return out;
    }

    // The market as it will be on arrival: the season, the events and the stock of that day, seen from that port.
    function visit(world, port) {
        if (port.ctx) return port;
        port.world = Object.assign({}, world, { day: world.day + port.trip.days, loc: { g: world.loc.g, s: port.trip.s, dock: port.dock.id, pos: null } });
        port.ctx = core().ctxOf(port.world, port.dock);
        return port;
    }

    // One good at one market: null when it is not openly and legally traded there.
    function goodAt(place, c) {
        if (place.goods[c.id] !== undefined) return place.goods[c.id];
        const gs = core().goodState(place.ctx, c);
        let out = null;
        if (gs.state === 'legal' && gs.room === 'front' && !place.ctx.lawTable[c.id]) {
            const stock = core().stockNow(place.ctx, gs);
            const e = ST.economy.K;
            out = {
                ctx: place.ctx, gs: gs, stock: stock, sp: core().spreadFor(place.ctx, gs), asks: [], sums: [0],
                room: gs.noDemand ? 0 : Math.max(0, Math.floor(e.SATURATION_MUL * gs.S + e.SATURATION_ADD - stock))
            };
        }
        place.goods[c.id] = out;
        return out;
    }

    // Goods that are banned in a system on the way are left out: a patrol there would take them.
    function clearWay(world, tables, port, cid) {
        const path = port.trip.route ? port.trip.route.path : [];
        return path.slice(1, -1).every(function (s) {
            if (!tables[s]) {
                const jur = core().jurisdiction(world, ST.world.galaxy(world).systems[s].id);
                tables[s] = ST.law ? ST.law.contraband(world, jur.owner, jur.government) || {} : {};
            }
            return !tables[s][cid];
        });
    }

    // The price of unit n at the counter here, and what the first n units cost together.
    function ask(good, n) {
        if (good.asks[n] === undefined) good.asks[n] = core().buyUnit(good.ctx, good.gs, good.stock - n, good.sp);
        return good.asks[n];
    }

    function costOf(good, n) {
        while (good.sums.length <= n) good.sums.push(good.sums[good.sums.length - 1] + ask(good, good.sums.length - 1));
        return good.sums[n];
    }

    // What n units bring when the first of them meets the stock `from`. The curve is smooth, so a few points are enough to compare ports.
    function bids(good, from, n, f, exact) {
        const unit = function (k) { return core().sellUnit(good.ctx, good.gs, good.stock + from + k, good.sp, f); };
        let sum = 0;
        if (exact || n <= 2 * K.SAMPLES) {
            for (let i = 0; i < n; i++) sum += unit(i);
            return sum;
        }
        for (let i = 0; i <= K.SAMPLES; i++) sum += unit((n - 1) * i / K.SAMPLES) * (i === 0 || i === K.SAMPLES ? 0.5 : 1);
        return Math.round(sum / K.SAMPLES * n);
    }

    // The highest price a good can have at a market nobody has traded at: the pairs that cannot pay are dropped before the costly part.
    function ceiling(place, c) {
        const ctx = place.ctx;
        if (ctx.entry && ctx.entry.stock && typeof ctx.entry.stock[c.id] === 'number') return Infinity;
        const gs = core().goodState(ctx, c);
        if (gs.S0 <= 0) return Infinity;
        const least = gs.S0 * ST.util.clamp(Math.pow(gs.ev, -0.5), 0.4, 2) * (1 - ST.economy.K.NOISE_AMP * c.vol);
        return core().midAt(gs, least, gs.ev) * ST.economy.K.TASTE_UP;
    }

    // ---- money ------------------------------------------------------------------------------------------------

    // What must stay in the till for a trip: a small purse, the fuel still missing and the wages.
    function reserveFor(purse, t) {
        const want = Math.min(purse.tank, K.FUEL_ROOM * t.fuel);
        return Math.ceil(K.KEEP + purse.fuelPrice * Math.max(0, want - purse.fuel) + purse.owed + purse.wages * Math.ceil(t.days));
    }

    function purseOf(world, dock, stats) {
        const pay = ST.crew && ST.crew.payroll ? ST.crew.payroll(world) : { day: 0, owed: 0 };
        return {
            credits: world.player.credits, tank: stats.fuel, fuel: world.player.ship.fuel, fuelPrice: ST.economy.fuelPrice(world, dock),
            wages: pay.day, owed: pay.owed, free: ST.ships.cargoFree(world.player, world), exact: stats.trade > 0
        };
    }

    // Without a Trade Computer the captain hears a careful round number, never more than the real one.
    function shown(purse, n) {
        if (purse.exact) return n;
        const a = Math.abs(n);
        const step = a >= 5000 ? 500 : (a >= 1000 ? 100 : (a >= 200 ? 50 : 10));
        return Math.floor(n / step) * step;
    }

    // ---- buying -----------------------------------------------------------------------------------------------

    // The lot grows until the next unit earns nothing, the hold is full or the money is gone.
    function lot(src, dst, bonus, cap, budget) {
        const good = function (n) { return core().sellUnit(dst.ctx, dst.gs, dst.stock + n, dst.sp, bonus) > ask(src, n); };
        const max = Math.min(cap, Math.floor(src.stock), dst.room, ST.economy.K.QTY_MAX);
        if (max < 1 || !good(0)) return 0;
        let lo = 1;
        let hi = max;
        // the price here rises and the price there falls with every unit: the last good one is found by halving
        while (lo < hi) {
            const mid = Math.ceil((lo + hi) / 2);
            if (good(mid - 1)) lo = mid; else hi = mid - 1;
        }
        if (costOf(src, 1) > budget) return 0;
        let n = 1;
        while (n < lo && costOf(src, n + 1) <= budget) n++;
        return n;
    }

    // The numbers of a pair. exact adds up every unit, as the trade itself does.
    function appraise(r, exact) {
        r.cost = costOf(r.src, r.qty);
        r.revenue = bids(r.dst, 0, r.qty, r.bonus, exact);
        r.profit = r.revenue - r.cost;
        r.perDay = (r.profit - r.fuelCost) / r.port.trip.effort;
        return r.profit - r.fuelCost >= Math.max(K.GAIN_MIN, K.MARGIN_MIN * r.cost);
    }

    function byDay(a, b) { return b.perDay - a.perDay || (a.c.id < b.c.id ? -1 : 1); }

    function buyRows(world, here, list, purse, onlyS) {
        const best = {};
        const tables = {};
        let priced = false;
        if (purse.free < 1) return { rows: [], priced: false };
        const goods = ST.goods.LIST.filter(function (c) {
            const g = c.legal === 'legal' ? goodAt(here, c) : null;
            return !!g && g.gs.canBuy && g.stock >= 1;
        });
        list.forEach(function (port) {
            if (onlyS !== null && port.trip.s !== onlyS) return;
            visit(world, port);
            const reserve = reserveFor(purse, port.trip);
            const budget = purse.credits - reserve;
            const fuelCost = onlyS === null ? Math.ceil(port.trip.fuel * purse.fuelPrice) : 0;
            goods.forEach(function (c) {
                const src = here.goods[c.id];
                const first = costOf(src, 1);
                if (first > budget) return;
                priced = true;
                const bonus = src.gs.spec && port.trip.jumps > 0 ? 1 + ST.util.clamp(src.gs.spec.bonus, 0, 0.6) : 1;
                if (port.goods[c.id] === undefined && ceiling(port, c) * bonus <= first) return;
                const dst = goodAt(port, c);
                if (!dst) return;
                // even a full hold at the price of the first unit would not beat what is known already
                const top = Math.min(purse.free, src.stock, dst.room) * (core().sellUnit(dst.ctx, dst.gs, dst.stock, dst.sp, bonus) - first) - fuelCost;
                if (!(top > 0) || (best[c.id] && best[c.id].perDay >= top / port.trip.effort)) return;
                const n = lot(src, dst, bonus, purse.free, budget);
                if (!n) return;
                const r = { kind: 'buy', c: c, port: port, src: src, dst: dst, bonus: bonus, qty: n, fuelCost: fuelCost, reserve: reserve };
                if (!appraise(r, false) || (best[c.id] && best[c.id].perDay >= r.perDay) || !clearWay(world, tables, port, c.id)) return;
                best[c.id] = r;
            });
        });
        const rows = Object.keys(best).map(function (id) { return best[id]; }).sort(byDay).slice(0, K.FINAL)
            .filter(function (r) { return appraise(r, true); }).sort(byDay);
        return { rows: rows, priced: priced };
    }

    // ---- selling ----------------------------------------------------------------------------------------------

    // What the captain's own clean goods bring at a place. Stolen and job cargo is left alone.
    function proceeds(place, c, entry, exact) {
        const own = Math.max(0, entry.qty - ST.player.markedUnits(entry) - entry.hot);
        const good = own ? goodAt(place, c) : null;
        const max = good ? Math.min(own, good.room) : 0;
        if (max < 1) return null;
        let n = 0;
        let sum = 0;
        const add = function (count, f) {
            const k = Math.min(count, max - n);
            if (k > 0) sum += bids(good, n, k, f, exact);
            n += Math.max(0, k);
        };
        ST.player.specLots(place.world, c.id).forEach(function (l) { if (l.other) add(l.qty, 1 + l.bonus); });
        add(max, 1);
        return { qty: max, revenue: sum, cost: Math.round(entry.cost * max / entry.qty) };
    }

    // What a day is worth to a captain who sells everything here first: the best deal from here with that money and that hold.
    function dayWorth(world, here, list, purse) {
        const after = Object.assign({}, purse);
        const cids = Object.keys(world.player.cargo);
        cids.forEach(function (cid) {
            const c = ST.goods.get(cid);
            const p = c ? proceeds(here, c, world.player.cargo[cid], false) : null;
            if (!p) return;
            after.credits += p.revenue;
            after.free += p.qty;
        });
        if (after.free === purse.free) return { day: 0, credits: after.credits, free: after.free };
        const top = buyRows(world, here, list, after, null).rows[0];
        return { day: top ? top.perDay : 0, credits: after.credits, free: after.free };
    }

    // The best port for every good aboard, this one included. A better price elsewhere has to beat the deals the money and the room
    // would bring in the meantime.
    function sellRows(world, here, list, purse) {
        const course = ST.course ? ST.course.get(world) : null;
        const bound = course && course.toG === null ? course.path[course.path.length - 1] : -1;
        const worth = dayWorth(world, here, list, purse);
        const tables = {};
        const rows = [];
        Object.keys(world.player.cargo).sort().forEach(function (cid) {
            const c = ST.goods.get(cid);
            const entry = world.player.cargo[cid];
            if (!c || !entry) return;
            const now = proceeds(here, c, entry, true);
            const share = now ? Math.min(1, Math.max(now.qty / worth.free, now.revenue / Math.max(1, worth.credits))) : 0;
            const perDay = now ? Math.max(K.DAY_RATE * now.revenue, worth.day * share) : 0;
            let top = null;
            let plus = null;
            [here].concat(list).forEach(function (port) {
                if (port !== here) visit(world, port);
                const p = port === here ? now : proceeds(port, c, entry, false);
                if (!p) return;
                const t = port.trip;
                const fuelCost = Math.ceil(t.fuel * purse.fuelPrice);
                const value = (p.revenue - fuelCost) * (port !== here && t.s === bound ? K.COURSE_BONUS : 1) - (port === here ? 0 : t.effort * perDay);
                const wins = !top || value > top.value;
                const gains = p.revenue - p.cost > fuelCost && (!plus || value > plus.value);
                if (!(wins || gains) || (port !== here && !clearWay(world, tables, port, cid))) return;
                const r = {
                    kind: 'sell', c: c, port: port, here: port === here, qty: p.qty, cost: p.cost, revenue: p.revenue, profit: p.revenue - p.cost,
                    fuelCost: fuelCost, perDay: (p.revenue - p.cost - fuelCost) / t.effort, reserve: reserveFor(purse, t), value: value, set: port !== here && t.s === bound
                };
                if (wins) top = r;
                if (gains) plus = r;
            });
            // a loss is never good advice while another port within reach pays more than the goods have cost
            if (top && top.profit < 0 && plus) top = plus;
            if (!top || !(top.revenue > top.fuelCost)) return;
            if (!top.here) {
                top.revenue = proceeds(top.port, c, entry, true).revenue;
                top.profit = top.revenue - top.cost;
            }
            rows.push(top);
        });
        return rows.sort(function (a, b) { return b.value - a.value || (a.c.id < b.c.id ? -1 : 1); });
    }

    // ---- rows for the screen ----------------------------------------------------------------------------------

    function tripText(t) {
        return t.jumps ? text('trip', { jumps: t.jumps }) : text('trip_here');
    }

    function finish(world, purse, r) {
        const t = r.port.trip;
        const known = world.known && world.known[world.loc.g];
        const profit = r.here ? r.profit : shown(purse, r.profit);
        const row = {
            kind: r.kind, here: !!r.here, set: !!r.set, commodity: r.c.id, qty: r.qty, cost: r.cost, revenue: r.cost + profit, profit: profit,
            fuelCost: r.fuelCost, perDay: r.here ? profit : shown(purse, Math.round(r.perDay)), dockId: r.port.dock.id, name: r.port.dock.name, systemId: r.port.sys.id,
            system: r.port.sys.name, s: t.s, jumps: t.jumps, days: r.here ? 0 : ST.util.round(t.days, 1), estimate: !purse.exact && !r.here,
            seen: !!r.here || !!(known && known.prices && known.prices[r.port.dock.id]), refuel: r.here ? 0 : Math.max(0, ST.util.round(t.fuel - purse.fuel, 2)),
            reserve: r.reserve
        };
        const p = {
            qty: row.qty, goods: { commodity: row.commodity }, dock: row.name, system: row.system, cost: { cr: row.cost }, revenue: { cr: row.revenue },
            profit: { cr: Math.abs(profit) }, trip: tripText(t)
        };
        const name = r.kind === 'buy' ? 'buy' : (r.here ? 'sell_here' : 'sell') + (profit < 0 ? '_loss' : '');
        row.label = text(name, p);
        if (row.estimate) p.revenue = { cr: shown(purse, row.revenue) };
        row.text = text(name + '_long' + (r.kind === 'buy' && row.estimate ? '_about' : ''), p);
        return row;
    }

    // Why there is no row: a text for the empty strip.
    function noteOf(world, purse, buys) {
        if (purse.free < 1) {
            const own = Object.keys(world.player.cargo).some(function (cid) { return ST.player.cargoQty(world, cid) > 0; });
            return text(own ? 'note.full' : 'note.jobs');
        }
        if (!buys.priced) return text('note.money');
        return text('note.none', { n: K.JUMPS });
    }

    function compute(world, dock) {
        const stats = ST.ships.stats(world.player.ship);
        const purse = purseOf(world, dock, stats);
        const here = { dock: dock, sys: ST.world.system(world), trip: trip(null, world.loc.s), ctx: core().ctxOf(world, dock), goods: {}, world: world };
        const list = ports(world, dock.id, stats);
        const sells = sellRows(world, here, list, purse);
        // goods for another system are aboard: only what can be sold there as well fits this trip
        const away = sells.length && !sells[0].here && sells[0].port.trip.jumps > 0 ? sells[0].port.trip.s : null;
        const buys = buyRows(world, here, list, purse, away);
        const rows = sells.slice(0, 1).concat(buys.rows.slice(0, K.ROWS - Math.min(1, sells.length))).concat(sells.slice(1)).slice(0, K.ROWS);
        return {
            mode: rows.length && rows[0].kind === 'sell' ? 'sell' : 'buy', exact: purse.exact,
            reserve: rows.length ? rows[0].reserve : reserveFor(purse, { fuel: 0, days: 0 }),
            rows: rows.map(function (r) { return finish(world, purse, r); }),
            note: rows.length ? null : noteOf(world, purse, buys)
        };
    }

    // Everything the answer depends on. The next step and the market ask for the same port again and again.
    function signature(world, dock) {
        const p = world.player;
        const dip = world.diplo && world.diplo[world.loc.g];
        const jobs = world.missions && world.missions.active ? world.missions.active.length : 0;
        return JSON.stringify([world.seed, world.day, dock.id, world.loc, p.credits, p.ship, p.cargo, p.rep, p.legal, p.marque, p.crew || null, p.debt, jobs,
            world.markets && world.markets[dock.id], world.merchants, world.course, world.flags, world.events, dip ? [dip.epoch, dip.owners, dip.wars, dip.relations] : 0]);
    }

    function best(world, dockId) {
        const dock = core().normalise(world, dockId);
        const at = dock ? ST.galaxy.parseId(dock.systemId) : null;
        if (!at || at.g !== world.loc.g || at.s !== world.loc.s) return { mode: 'buy', exact: false, reserve: 0, rows: [], note: text('reason.not_docked') };
        const key = signature(world, dock);
        if (key !== memoKey) {
            memoValue = compute(world, dock);
            memoKey = key;
        }
        return ST.util.deepCopy(memoValue);
    }

    // ---- taking a row -----------------------------------------------------------------------------------------

    function journal(world, side, cid, res) {
        const gain = side === 'sell' ? text(res.profit < 0 ? 'loss' : 'gain', { cr: { cr: Math.abs(res.profit) } }) : '';
        ST.player.logTrade(world, side, cid, res.qty, res.total, gain);
        if (side === 'sell') ST.player.addTripGain(world, res.profit);
    }

    // ---- a mixed hold for one buyer ---------------------------------------------------------------------------

    // Each next tonne costs more here and earns less there. Compare scarce cash and scarce space separately.
    function pack(units, free, budget, byCash) {
        const lines = {};
        let gain = 0;
        units.sort((a, b) => (byCash ? b.gain / b.cost - a.gain / a.cost : b.gain - a.gain) || a.cost - b.cost);
        for (const u of units) {
            if (free < 1) break;
            if (u.cost > budget) continue;
            const line = lines[u.id] || (lines[u.id] = { commodity: u.id, qty: 0, revenue: 0 });
            line.qty++;
            line.revenue += u.cost + u.gain;
            gain += u.gain;
            budget -= u.cost;
            free--;
        }
        return { gain: gain, lines: Object.values(lines) };
    }

    function cargoFor(world, here, port, purse, tables, share) {
        const t = port.trip;
        const budget = Math.floor((purse.credits - reserveFor(purse, t)) * share / 100);
        if (budget <= 0) return null;
        const units = [];
        visit(world, port);
        ST.goods.LIST.forEach(function (c) {
            if (c.legal !== 'legal' || ST.player.cargoQty(world, c.id)) return;
            const src = goodAt(here, c);
            if (!src || !src.gs.canBuy || src.stock < 1 || ask(src, 0) > budget) return;
            const dst = goodAt(port, c);
            if (!dst || !clearWay(world, tables, port, c.id)) return;
            const bonus = src.gs.spec && t.jumps ? 1 + ST.util.clamp(src.gs.spec.bonus, 0, 0.6) : 1;
            const n = lot(src, dst, bonus, purse.free, budget);
            for (let i = 0; i < n; i++) {
                const cost = ask(src, i);
                units.push({ id: c.id, cost: cost, gain: bids(dst, i, 1, bonus, true) - cost });
            }
        });
        if (!units.length) return null;
        const space = pack(units, purse.free, budget, false);
        const cash = pack(units, purse.free, budget, true);
        const load = space.gain >= cash.gain ? space : cash;
        const fuel = Math.ceil(t.fuel * purse.fuelPrice - 1e-9);
        const wages = (Math.floor(world.day + t.days) - Math.floor(world.day)) * purse.wages;
        const net = load.gain - fuel - wages;
        return net >= K.GAIN_MIN ? { port: port, lines: load.lines, fuel: fuel, wages: wages, budget: budget, share: share, perDay: net / t.effort } : null;
    }

    // Rehearse on private state: a trade rounds the remaining stock and can change the next price via the merchant's mood.
    function manifest(world, here, purse, load) {
        const rows = load ? load.lines : Object.keys(world.player.cargo).sort().map((cid) => ({ commodity: cid }));
        if (!rows.length) return null;
        const draft = ST.util.deepCopy(world);
        const dest = load ? load.port : here;
        const t = dest.trip;
        const side = load ? 'buy' : 'sell';
        const items = [];
        let cost = 0;
        let revenue = 0;
        let qty = 0;
        for (const row of rows) {
            const id = row.commodity;
            let n = row.qty;
            if (!load) {
                const c = ST.goods.get(id);
                const e = draft.player.cargo[id];
                const own = c && c.legal === 'legal' && proceeds(here, c, e, false);
                if (!own) continue;
                n = Math.min(own.qty, ST.economy.K.QTY_MAX);
                const q = ST.economy.quote(draft, here.dock, id, n, side);
                if (!q.ok || q.hotQty || q.total <= Math.round(e.cost * n / e.qty)) continue;
            }
            const r = ST.economy.trade(draft, here.dock, id, n, side);
            if (!r.ok || (!load && r.profit <= 0)) return null;
            journal(draft, side, id, r);
            cost += load ? r.total : r.total - r.profit;
            revenue += load ? row.revenue : r.total;
            qty += n;
            items.push({ commodity: id, qty: n, total: r.total });
        }
        if (!qty) return null;
        let topUp = 0;
        if (load) {
            if (cost > load.budget || draft.player.credits < reserveFor(purse, t)) return null;
            if (t.fuel > purse.fuel + 1e-9) {
                const fill = ST.player.refuel(draft, here.dock, t.fuel - purse.fuel);
                if (!fill.ok || fill.reason || draft.player.ship.fuel + 1e-9 < t.fuel) return null;
                topUp = fill.paid;
            }
            ST.course.set(draft, { g: world.loc.g, path: t.route ? t.route.path : [t.s], target: dest.dock.id });
            revenue = cost + shown(purse, revenue - cost);
        }
        const wagesPaid = !load && purse.owed ? ST.crew.settle(draft, ST.crew.K.KEEP).paid : 0;
        const path = t.route ? t.route.path : [t.s];
        const security = Math.min(...path.map((s) => ST.diplomacy.security(world.seed, ST.world.diplo(draft), s)));
        const net = revenue - cost - (load ? load.fuel + load.wages : 0);
        if (load && net < Math.max(K.GAIN_MIN, K.MARGIN_MIN * cost)) return null;
        return { draft: draft, plan: {
            kind: side, dockId: dest.dock.id, name: dest.dock.name, system: dest.sys.name, security: security,
            share: load ? load.share : 100, wagesPaid: wagesPaid,
            jumps: t.jumps, days: load ? ST.util.round(t.days, 1) : 0, fuel: load ? load.fuel : 0, wages: load ? load.wages : 0,
            items: items, qty: qty, cost: cost, topUp: topUp, revenue: revenue, net: net, balance: draft.player.credits
        } };
    }

    function orders(world, dockArg, share = 100) {
        if (![25, 50, 100].includes(share)) return [];
        const dock = core().normalise(world, dockArg);
        if (!dock || world.loc.dock !== dock.id) return [];
        const stats = ST.ships.stats(world.player.ship);
        const purse = purseOf(world, dock, stats);
        const here = { dock: dock, sys: ST.world.system(world), trip: trip(null, world.loc.s), ctx: core().ctxOf(world, dock), goods: {}, world: world };
        const sale = manifest(world, here, purse, null);
        const out = sale ? [sale] : [];
        if (purse.free < 1) return out;
        const tables = {};
        const loads = ports(world, dock.id, stats).map((port) => cargoFor(world, here, port, purse, tables, share))
            .filter(Boolean).sort((a, b) => b.perDay - a.perDay);
        for (const load of loads) {
            const order = manifest(world, here, purse, load);
            if (order) out.push(order);
            if (out.length >= (sale ? 1 : 0) + K.ROWS) break;
        }
        return out;
    }

    function plans(world, dock, share) {
        return orders(world, dock, share).map((order) => order.plan);
    }

    // Only the fresh rehearsal is published, in one turn. No partial cargo or fuel charge on stale confirmation.
    function execute(world, dock, plan) {
        const order = orders(world, dock, plan && plan.share).find((row) => JSON.stringify(row.plan) === JSON.stringify(plan));
        if (!order) return fail('changed');
        const d = order.draft;
        Object.assign(world, { player: d.player, markets: d.markets, merchants: d.merchants, known: d.known, log: d.log, flags: d.flags, course: d.course });
        return { ok: true, wagesPaid: plan.wagesPaid, text: text(plan.kind === 'buy' ? 'loaded' : 'settled', {
            qty: plan.qty, dock: plan.name, cr: { cr: plan.kind === 'buy' ? plan.cost + plan.topUp : plan.net }
        }) };
    }

    // Buys exactly the row and sets the course; a row that sells here sells, one that sells elsewhere only sets the course.
    function take(world, dockId, row) {
        const dock = core().normalise(world, dockId);
        if (!dock || world.loc.dock !== dock.id) return fail('not_docked');
        if (!row || !ST.goods.get(row.commodity) || !(row.qty >= 1)) return fail('gone');
        const stats = ST.ships.stats(world.player.ship);
        const gal = ST.world.galaxy(world);
        const route = row.s === world.loc.s ? null : ST.routes.plan(gal, world.loc.s, row.s, stats);
        if (route && !route.ok) return fail('range', ST.util.text('startrader.reason.range'));
        const buyer = ST.galaxy.dock(world.seed, row.dockId);
        if (!buyer || !gal.systems[row.s] || buyer.systemId !== gal.systems[row.s].id || !!row.here !== (buyer.id === dock.id)) return fail('gone');
        const out = { ok: true, reason: null, text: null, qty: 0, paid: 0, got: 0, profit: 0, dockId: row.dockId, course: !!route, refuel: 0 };
        if (row.kind !== 'sell' || row.here) {
            const side = row.kind === 'sell' ? 'sell' : 'buy';
            const q = ST.economy.quote(world, dock, row.commodity, row.qty, side);
            if (!q.ok) return fail(q.reason, ST.util.text('startrader.reason.' + q.reason));
            // the price on the row is the price that is paid; a market that has moved on needs a new look
            if (side === 'buy' ? q.total > row.cost : q.total < row.revenue) return fail('changed');
            const res = ST.economy.trade(world, dock, row.commodity, row.qty, side);
            if (!res.ok) return fail(res.reason, ST.util.text('startrader.reason.' + res.reason));
            journal(world, side, row.commodity, res);
            out.qty = res.qty;
            out.paid = side === 'buy' ? res.total : 0;
            out.got = side === 'sell' ? res.total : 0;
            out.profit = res.profit;
        }
        if (!row.here) {
            ST.course.set(world, { g: world.loc.g, path: route ? route.path : [row.s], target: row.dockId });
            if (route) out.refuel = Math.max(0, ST.util.round(route.fuel - world.player.ship.fuel, 2));
        }
        const p = { qty: row.qty, goods: { commodity: row.commodity }, dock: row.name, system: row.system, cr: { cr: out.paid || out.got } };
        const name = row.here ? 'sold' : (row.kind === 'sell' ? (route ? 'heading' : 'heading_here') : (route ? 'bought' : 'bought_here'));
        out.text = text('done.' + name, p);
        return out;
    }

    // The row of the goods aboard that go to another port of this system next, or null: nothing to plan, just take off.
    function bound(world, dockId) {
        const row = best(world, dockId || world.loc.dock).rows[0];
        return row && row.kind === 'sell' && !row.here && !row.jumps ? row : null;
    }

    // In flight: the port of this system that pays best for the goods aboard, or null.
    function port(world) {
        if (!world.player || !Object.keys(world.player.cargo).length) return null;
        const t = trip(null, world.loc.s);
        const sys = ST.world.system(world);
        let top = null;
        ST.galaxy.dockables(sys).forEach(function (dock) {
            if (ST.law && !ST.law.canDock(world, dock.id).ok) return;
            const place = visit(world, { dock: dock, sys: sys, trip: t, ctx: null, goods: {} });
            let sum = 0;
            Object.keys(world.player.cargo).forEach(function (cid) {
                const c = ST.goods.get(cid);
                const p = c ? proceeds(place, c, world.player.cargo[cid], false) : null;
                if (p) sum += p.revenue;
            });
            if (sum > 0 && (!top || sum > top.revenue)) top = { dockId: dock.id, name: dock.name, revenue: sum };
        });
        return top;
    }

    ST.deals = {
        K: K,
        best: best,
        plans: plans,
        execute: execute,
        take: take,
        bound: bound,
        port: port
    };
})(typeof window !== 'undefined' ? window : globalThis);

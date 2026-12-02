/* StarTrader economy-trade: quotes, trading with per-unit price impact, haggling and legality of goods. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const ROUGH = { anarchy: 1, pirate: 1 };

    function K() { return ST.economy.K; }
    function core() { return ST.economy.core; }

    function failed(side, qty, reason, max) {
        return {
            ok: false, reason: reason, side: side, qty: Number.isInteger(qty) ? qty : 0, max: max || 0, total: 0, unit: 0,
            first: 0, last: 0, tax: 0, hotQty: 0, specQty: 0, reportChance: 0
        };
    }

    // Units of one cargo entry in the order a sale uses them: spec lots of other systems, clean units, hot units.
    function sellSegments(world, ctx, gs, cid) {
        const e = world.player.cargo[cid];
        const segs = [];
        if (!e) return { segs: segs, unmarked: 0, marked: 0, held: 0 };
        const marked = ST.player.markedUnits(e);
        const unmarked = Math.max(0, e.qty - marked);
        const hot = Math.min(e.hot, unmarked);
        let rest = unmarked - hot;
        ST.player.specLots(world, cid).forEach(function (lot) {
            if (!lot.other || rest <= 0) return;
            const n = Math.min(lot.qty, rest);
            segs.push({ kind: 'spec', n: n, f: 1 + lot.bonus });
            rest -= n;
        });
        if (rest > 0) segs.push({ kind: 'clean', n: rest, f: 1 });
        if (hot > 0) segs.push({ kind: 'hot', n: hot, f: hotSaleFactor(ctx, gs, world) });
        return { segs: segs, unmarked: unmarked, marked: marked, held: e.qty };
    }

    // The fence in a back room pays 0.9 for hot goods, up to +0.08 more for a notorious seller (n/100); the front counter never.
    function hotSaleFactor(ctx, gs, world) {
        const f = core().hotFactor(ctx, gs);
        const k = ST.economy && ST.economy.K;
        if (!k || f !== k.HOT_BACK || !ST.player || typeof ST.player.notoriety !== 'function') return f;
        return f + 0.08 * ST.player.notoriety(world) / 100;
    }

    function buyPrices(ctx, gs, stock, sp, count) {
        const out = [];
        for (let k = 0; k < count; k++) out.push(core().buyUnit(ctx, gs, stock - k, sp));
        return out;
    }

    function sellPrices(ctx, gs, stock, sp, plan, count) {
        const out = [];
        const kinds = [];
        for (let s = 0; s < plan.segs.length && out.length < count; s++) {
            for (let i = 0; i < plan.segs[s].n && out.length < count; i++) {
                out.push(core().sellUnit(ctx, gs, stock + out.length, sp, plan.segs[s].f));
                kinds.push(plan.segs[s].kind);
            }
        }
        return { prices: out, kinds: kinds };
    }

    function sum(a, n) {
        let t = 0;
        for (let i = 0; i < n; i++) t += a[i];
        return t;
    }

    function reportChance(world, ctx, gs, hotQty) {
        if (!(hotQty > 0) || gs.room !== 'front' || !ctx.owner || ROUGH[ctx.jgov]) return 0;
        const sec = ST.diplomacy.security(world.seed, ctx.st, ctx.s);
        return Math.min(0.5, 0.25 + 0.05 * sec);
    }

    // The full evaluation behind quote() and trade(): the public Quote plus the numbers trade needs.
    function evaluate(world, dockArg, cid, qty, sideArg) {
        const side = sideArg === 'sell' ? 'sell' : 'buy';
        const c = ST.goods.get(cid);
        const ctx = c ? core().ctxOf(world, dockArg) : null;
        if (!ctx || (sideArg !== 'buy' && sideArg !== 'sell')) return { quote: failed(side, qty, ctx ? 'qty' : 'no_market', 0) };
        const gs = core().goodState(ctx, c);
        const stock = core().stockNow(ctx, gs);
        const sp = core().spreadFor(ctx, gs);
        const k = K();
        const credits = world.player.credits;
        let max = 0;
        let prices = [];
        let kinds = [];
        let plan = null;
        let tradable = gs.room !== 'none';
        if (side === 'buy') {
            tradable = tradable && gs.S0 > 0;
            const cap = Math.max(0, Math.min(k.QTY_MAX, Math.floor(stock), ST.ships.cargoFree(world.player, world)));
            if (tradable) {
                prices = buyPrices(ctx, gs, stock, sp, cap);
                let run = 0;
                while (max < cap && run + prices[max] <= credits) run += prices[max++];
            }
        } else {
            tradable = tradable && !gs.noDemand;
            plan = sellSegments(world, ctx, gs, cid);
            const sat = Math.max(0, Math.floor(k.SATURATION_MUL * gs.S + k.SATURATION_ADD - stock));
            max = tradable ? Math.max(0, Math.min(k.QTY_MAX, plan.unmarked, sat)) : 0;
            const sp2 = sellPrices(ctx, gs, stock, sp, plan, Math.min(k.QTY_MAX, plan.unmarked));
            prices = sp2.prices;
            kinds = sp2.kinds;
            // credits are capped: never take goods whose proceeds would be discarded
            let room = 0;
            let run = 0;
            while (room < max && credits + run + prices[room] <= ST.player.K.CREDIT_CAP) run += prices[room++];
            max = room;
        }
        const detail = { ctx: ctx, gs: gs, stock: stock, sp: sp, prices: prices, kinds: kinds };
        const fail = function (reason) { return { quote: failed(side, qty, reason, max), detail: detail }; };
        if (!Number.isInteger(qty) || qty < 1 || qty > k.QTY_MAX) return fail('qty');
        if (gs.room === 'none') return fail(gs.state === 'embargo' ? 'embargo' : 'illegal');
        if (side === 'buy') {
            if (gs.S0 <= 0) return fail('tech');
            if (qty > Math.floor(stock)) return fail('no_stock');
            if (qty > ST.ships.cargoFree(world.player, world)) return fail('no_space');
            if (sum(prices, qty) > credits) {
                const q = failed(side, qty, 'no_credits', max);
                q.total = sum(prices, qty);
                return { quote: q, detail: detail };
            }
        } else {
            if (gs.noDemand) return fail('no_demand');
            if (qty > plan.unmarked) return fail(plan.marked > 0 && qty <= plan.held ? 'mission_cargo' : 'no_cargo');
            if (stock + qty > k.SATURATION_MUL * gs.S + k.SATURATION_ADD) return fail('saturated');
            if (qty > max) return fail('credit_cap');
        }
        const total = sum(prices, qty);
        let hotQty = 0;
        let specQty = 0;
        let hotTotal = 0;
        let taxTotal = 0;
        for (let i = 0; i < qty; i++) {
            if (side === 'sell' && kinds[i] === 'hot') { hotQty++; hotTotal += prices[i]; }
            if (side === 'sell' && kinds[i] === 'spec') specQty++;
            if (side === 'buy') taxTotal += Math.max(0, prices[i] - Math.ceil(core().midAt(gs, stock - i - 1, gs.ev) * (1 + sp)));
        }
        detail.hotTotal = hotTotal;
        return {
            quote: {
                ok: true, reason: null, side: side, qty: qty, max: max, total: total, unit: Math.round(total / qty), first: prices[0],
                last: prices[qty - 1], tax: side === 'buy' ? taxTotal : 0, hotQty: hotQty, specQty: specQty,
                reportChance: side === 'sell' ? reportChance(world, ctx, gs, hotQty) : 0
            },
            detail: detail
        };
    }

    function quote(world, dock, cid, qty, side) {
        return evaluate(world, dock, cid, qty, side).quote;
    }

    function touch(world, ctx) {
        const stocks = {};
        ST.goods.LIST.forEach(function (c) { stocks[c.id] = Math.max(0, Math.round(core().stockNow(ctx, core().goodState(ctx, c)))); });
        if (!world.markets) world.markets = {};
        world.markets[ctx.dockId] = { day: world.day, stock: stocks };
        return world.markets[ctx.dockId];
    }

    function capMarkets(world, keep) {
        const ids = Object.keys(world.markets);
        const over = ids.length - K().MARKETS_HARD;
        if (over <= 0) return;
        ids.filter(function (id) { return id !== keep; })
            .sort(function (a, b) { return world.markets[a].day - world.markets[b].day || (a < b ? -1 : 1); })
            .slice(0, over).forEach(function (id) { delete world.markets[id]; });
    }

    function tradeFail(side, qty, reason) {
        return { ok: false, reason: reason, side: side, qty: Number.isInteger(qty) ? qty : 0, total: 0, unit: 0, profit: 0, reported: false };
    }

    function settleMood(world, dockId, q, merch, cid, side) {
        let delta = 0;
        if (q.total >= 1000) delta += 0.03;
        if (side === 'sell') {
            if (merch.tastes.likes.indexOf(cid) >= 0) delta += 0.03;
            if (merch.tastes.dislikes.indexOf(cid) >= 0) delta -= 0.02;
        }
        if (delta !== 0) ST.npc.setMood(world, dockId, delta);
    }

    function trade(world, dockArg, cid, qty, side) {
        const dock = core().normalise(world, dockArg);
        if (!dock) return tradeFail(side, qty, 'no_market');
        if (world.loc.dock !== dock.id) return tradeFail(side, qty, 'not_docked');
        const ev = evaluate(world, dock, cid, qty, side);
        const q = ev.quote;
        if (ST.law && typeof ST.law.status === 'function' && ev.detail && ev.detail.ctx.owner &&
            ST.law.status(world, ev.detail.ctx.owner).state === 'fugitive') return tradeFail(side, qty, 'legal');
        if (!q.ok) return tradeFail(side, qty, q.reason);
        const ctx = ev.detail.ctx;
        const entry = touch(world, ctx);
        let profit = 0;
        if (side === 'buy') {
            entry.stock[cid] = Math.max(0, entry.stock[cid] - qty);
            ST.player.addCredits(world, -q.total, 'trade');
            ST.player.addCargo(world, cid, qty, q.total, 0);
            if (ev.detail.gs.spec) {
                const e = world.player.cargo[cid];
                if (!e.spec) e.spec = {};
                e.spec[dock.id] = (e.spec[dock.id] || 0) + qty;
            }
        } else {
            entry.stock[cid] += qty;
            const removed = ST.player.removeCargo(world, cid, qty, { prefer: 'spec', unmarked: true });
            profit = q.total - removed.cost;
            ST.player.addCredits(world, q.total, 'trade');
            ST.player.record(world, 'profit', profit);
        }
        ST.player.record(world, 'trades', 1);
        settleMood(world, dock.id, q, ctx.merch, cid, side);
        let reported = false;
        if (q.reportChance > 0 && ST.rng.stream(world.seed, 'hot', dock.id, Math.floor(world.day), cid).chance(q.reportChance)) {
            reported = true;
            if (ST.law && typeof ST.law.crime === 'function') {
                ST.law.crime(world, ctx.owner, 'hot_goods', { value: ev.detail.hotTotal, dockId: dock.id });
            }
        }
        capMarkets(world, dock.id);
        ST.economy.remember(world, dock);
        return { ok: true, reason: null, side: side, qty: qty, total: q.total, unit: q.unit, profit: profit, reported: reported };
    }

    // Chances of a haggle at this dock, the same numbers haggle() rolls against.
    function oddsOf(ctx) {
        const info = ST.species.TEMPER_INFO[ctx.merch.temper];
        const better0 = ST.util.clamp(info.haggleWin + 0.15 * ctx.mood + (ctx.repOwner >= 50 ? 0.05 : 0), 0, 1);
        const insult0 = ST.util.clamp(info.haggleInsult - 0.10 * ctx.mood, 0, 1);
        const scale = better0 + insult0 > 1 ? 1 / (better0 + insult0) : 1;
        const better = better0 * scale;
        const insult = insult0 * scale;
        const word = insult >= 0.35 ? 'risky' : better >= 0.55 ? 'good' : better >= 0.35 ? 'fair' : 'poor';
        return { better: better, insult: insult, same: Math.max(0, 1 - better - insult), word: word };
    }

    function haggleOdds(world, dockArg, cid) {
        const dock = core().normalise(world, dockArg);
        if (!dock || !ST.goods.get(cid)) return null;
        return oddsOf(core().ctxOf(world, dock));
    }

    function haggle(world, dockArg, cid) {
        const dock = core().normalise(world, dockArg);
        if (!dock || !ST.goods.get(cid)) return { ok: false, reason: 'no_market', outcome: null, text: null };
        if (world.loc.dock !== dock.id) return { ok: false, reason: 'not_docked', outcome: null, text: null };
        const ctx = core().ctxOf(world, dock);
        if (ctx.haggled[cid] !== undefined) return { ok: false, reason: 'done', outcome: null, text: null };
        const odds = oddsOf(ctx);
        const better = odds.better;
        const insult = odds.insult;
        const u = ST.rng.stream(world.seed, 'haggle', dock.id, Math.floor(world.day), cid).next();
        const outcome = u < better ? 'better' : u < better + insult ? 'insult' : 'same';
        ST.npc.setMood(world, dock.id, 0);
        world.merchants[dock.id].haggled[cid] = outcome === 'better' ? 1 : outcome === 'insult' ? -1 : 0;
        if (outcome === 'better') ST.npc.setMood(world, dock.id, 0.02);
        if (outcome === 'insult') ST.npc.setMood(world, dock.id, ctx.merch.temper === 'hothead' ? -0.20 : -0.10);
        return { ok: true, reason: null, outcome: outcome, text: ST.npc.line(ctx.merch, 'haggle_' + outcome) };
    }

    function legality(world, dockArg, cid) {
        const c = ST.goods.get(cid);
        const ctx = c ? core().ctxOf(world, dockArg) : null;
        if (!ctx) return null;
        const gs = core().goodState(ctx, c);
        const canSell = gs.room !== 'none' && !gs.noDemand;
        let reason = null;
        if (gs.room === 'none') reason = gs.state === 'embargo' ? 'embargo' : 'illegal';
        else if (!gs.canBuy) reason = 'tech';
        else if (!canSell) reason = 'no_demand';
        return { state: gs.state, room: gs.room, canBuy: gs.canBuy, canSell: canSell, black: gs.room === 'back', reason: reason };
    }

    Object.assign(ST.economy, {
        quote: quote,
        trade: trade,
        haggle: haggle,
        haggleOdds: haggleOdds,
        legality: legality,
        hotSaleFactor: hotSaleFactor
    });
})(typeof window !== 'undefined' ? window : globalThis);

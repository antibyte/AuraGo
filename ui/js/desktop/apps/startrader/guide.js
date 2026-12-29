/* StarTrader guide: the starter help of a new career (world.flags.guide), its steps and transitions. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // world.flags.guide: absent on old saves (the help stays as it was), 1 fresh career, 2 welcome card, 3 running, 4 done
    const STAGE = { FRESH: 1, WELCOME: 2, RUN: 3, DONE: 4 };
    // The tabs with a first-visit tip, as bits of world.flags.guideTabs.
    const TAB_BITS = { shipyard: 1, outfitter: 2, cantina: 4, admin: 8, status: 16 };
    // The hotkey of a hub tab (the number in the tab bar).
    const TAB_KEY = { market: '1', shipyard: '2', outfitter: '3', cantina: '4', admin: '5', map: '6', status: '7' };
    const STEP_INDEX = { buy: 1, plan: 2, land: 3, sell: 4 };
    const TOTAL = 4;

    function safe(fn, fallback) {
        try {
            const v = fn();
            return v === undefined ? fallback : v;
        } catch (e) {
            return fallback;
        }
    }

    function flagsOf(world) {
        return world && world.flags && typeof world.flags === 'object' ? world.flags : null;
    }

    // The flight panel shows while the help runs and is switched on.
    function flightOn(world) {
        const f = world && world.flags;
        return !!f && !f.tipsOff && (f.guide === STAGE.WELCOME || f.guide === STAGE.RUN);
    }

    // ---- transitions (each returns true when it changed something) ----

    function begin(world, settings) {
        const f = flagsOf(world);
        if (!f || f.guide !== STAGE.FRESH) return false;
        if (settings && settings.guideNew === false) {
            f.tipsOff = true;
            f.guide = STAGE.RUN;
        } else {
            f.guide = STAGE.WELCOME;
        }
        return true;
    }

    function dismissWelcome(world, hintsOn) {
        const f = flagsOf(world);
        if (!f || f.guide !== STAGE.WELCOME) return false;
        f.guide = STAGE.RUN;
        if (hintsOn === false) f.tipsOff = true;
        return true;
    }

    // Launching ends the welcome card; with the well-done card showing it ends the help.
    function onLaunch(world) {
        const f = flagsOf(world);
        if (!f) return false;
        if (f.guide === STAGE.WELCOME) {
            f.guide = STAGE.RUN;
            return true;
        }
        if (f.guide === STAGE.RUN && !f.tipsOff && wellDone(world)) {
            f.guide = STAGE.DONE;
            return true;
        }
        return false;
    }

    function hideStep(world, sub) {
        const f = flagsOf(world);
        if (!f || typeof f.guide !== 'number' || typeof sub !== 'string' || !sub || sub.length > 64) return false;
        if (f.guideHide === sub) return false;
        f.guideHide = sub;
        return true;
    }

    function unhide(world) {
        const f = flagsOf(world);
        if (!f || f.guideHide === undefined) return false;
        delete f.guideHide;
        return true;
    }

    function off(world) {
        const f = flagsOf(world);
        if (!f || f.tipsOff === true) return false;
        f.tipsOff = true;
        return true;
    }

    function finish(world) {
        const f = flagsOf(world);
        if (!f || typeof f.guide !== 'number' || f.guide === STAGE.DONE) return false;
        f.guide = STAGE.DONE;
        return true;
    }

    // "Restart help": works on any save, old ones included. The steps then count from here: the trades, jumps and profit of
    // this moment and the port the player stands at become the baselines (guideT0, guideJ0, guideP0, guideDock).
    function reset(world) {
        const f = flagsOf(world);
        if (!f) return false;
        const st = world.player && world.player.stats ? world.player.stats : {};
        f.guide = STAGE.WELCOME;
        delete f.tipsOff;
        delete f.guideHide;
        delete f.guideTabs;
        f.guideT0 = Number(st.trades) || 0;
        f.guideJ0 = Number(st.jumps) || 0;
        f.guideP0 = Number(st.profit) || 0;
        const here = world.loc && typeof world.loc.dock === 'string' && world.loc.dock.length <= 64 ? world.loc.dock : '';
        if (here) f.guideDock = here; else delete f.guideDock;
        return true;
    }

    function tabSeen(world, tab) {
        const f = flagsOf(world);
        const bit = TAB_BITS[tab];
        if (!bit) return true;
        return !!f && ((Number(f.guideTabs) || 0) & bit) !== 0;
    }

    function markTab(world, tab) {
        const f = flagsOf(world);
        const bit = TAB_BITS[tab];
        if (!f || !bit || tabSeen(world, tab)) return false;
        f.guideTabs = (Number(f.guideTabs) || 0) | bit;
        return true;
    }

    // ---- suggestions ----

    function marketOf(world, dock) {
        return safe(() => ST.economy.market(world, dock), null);
    }

    function costPerUnit(entry) {
        return entry && entry.qty > 0 ? (Number(entry.cost) || 0) / entry.qty : 0;
    }

    // The good to buy first: the biggest discount against its base price among the goods that are legal here, in stock and
    // affordable (three units if the purse allows, so the trip is worth it); without any discount the cheapest one.
    // { id, pct } (pct 0 = no discount) or null.
    function suggestBuy(world, dock) {
        const m = marketOf(world, dock);
        if (!m || !m.goods) return null;
        const credits = Number(world.player && world.player.credits) || 0;
        const find = function (limit) {
            let best = null;
            Object.keys(m.goods).forEach(function (id) {
                const g = m.goods[id];
                const def = safe(() => ST.goods.get(id), null);
                const lg = safe(() => ST.economy.legality(world, dock, id), null);
                if (!g || !def || !lg || !lg.canBuy || lg.black || !(g.stock > 0) || !(g.buy > 0) || g.buy > limit) return;
                const raw = def.base > 0 ? Math.round(100 * (1 - g.buy / def.base)) : 0;
                if (!best || raw > best.raw || (raw === best.raw && g.buy < best.buy)) best = { id: id, raw: raw, buy: g.buy };
            });
            return best;
        };
        const best = find(credits / 3) || find(credits);
        if (!best) return null;
        if (best.raw > 0) return { id: best.id, pct: best.raw };
        // no discount anywhere: the cheapest affordable good
        let cheapest = null;
        Object.keys(m.goods).forEach(function (id) {
            const g = m.goods[id];
            const lg = safe(() => ST.economy.legality(world, dock, id), null);
            if (!g || !lg || !lg.canBuy || lg.black || !(g.stock > 0) || !(g.buy > 0) || g.buy > credits) return;
            if (!cheapest || g.buy < cheapest.buy) cheapest = { id: id, buy: g.buy };
        });
        return { id: (cheapest || best).id, pct: 0 };
    }

    // The held good with the best margin over what was paid here; null when nothing sells above its cost.
    function suggestSell(world, dock) {
        const m = marketOf(world, dock);
        const cargo = world.player && world.player.cargo ? world.player.cargo : {};
        if (!m || !m.goods) return null;
        let best = null;
        Object.keys(cargo).forEach(function (id) {
            const e = cargo[id];
            const g = m.goods[id];
            if (!e || !(e.qty > 0) || !g) return;
            const lg = safe(() => ST.economy.legality(world, dock, id), null);
            if (lg && !lg.canSell) return;
            const unit = costPerUnit(e);
            const margin = g.sell - unit;
            if (margin > 0 && (!best || margin > best.margin)) best = { id: id, margin: margin, pct: unit > 0 ? Math.round(100 * margin / unit) : 0 };
        });
        return best;
    }

    function heldCargo(world) {
        const cargo = world.player && world.player.cargo ? world.player.cargo : {};
        return Object.keys(cargo).some(function (id) { return cargo[id] && cargo[id].qty > 0; });
    }

    // A nearby system to name as an example on the star map.
    function exampleSystem(world) {
        return safe(function () {
            const g = world.loc.g;
            const galaxy = ST.galaxy.galaxy(world.seed, g);
            const stats = ST.ships.stats(world.player.ship);
            const fuel = Number(world.player.ship.fuel);
            const hops = ST.routes.neighbors(galaxy, world.loc.s, stats);
            const hop = hops.find(function (h) { return !(Number.isFinite(fuel) && h.fuel > fuel); }) || null;
            return hop ? ST.galaxy.system(world.seed, g, hop.to).name : '';
        }, '');
    }

    // The profit made since the help started (the restart baseline guideP0, else zero).
    function profitSince(world) {
        const st = world.player && world.player.stats ? world.player.stats : {};
        const f = flagsOf(world) || {};
        return (Number(st.profit) || 0) - (typeof f.guideP0 === 'number' ? f.guideP0 : 0);
    }

    function wellDone(world) {
        return profitSince(world) > 0;
    }

    // ---- the view ----

    function stepsOf(world) {
        const f = flagsOf(world) || {};
        const done = {};
        if (typeof f.guideP0 === 'number') {
            // a restarted help: progress since the restart
            const st = world.player && world.player.stats ? world.player.stats : {};
            const course = safe(() => ST.course.get(world), null);
            const here = world.loc ? world.loc.dock : null;
            done.buy = (Number(st.trades) || 0) > (Number(f.guideT0) || 0) || heldCargo(world);
            done.plan = !!course || (Number(st.jumps) || 0) > (Number(f.guideJ0) || 0) || (heldCargo(world) && !!here && !!safe(() => ST.deals.bound(world), null));
            done.land = !!here && typeof f.guideDock === 'string' && here !== f.guideDock;
            done.sell = profitSince(world) > 0;
        } else {
            safe(() => ST.player.firstSteps(world), []).forEach(function (s) { done[s.id] = !!s.done; });
        }
        // landing at another port of the same system skips the planning
        if (done.land) done.plan = true;
        return done;
    }

    function pick(sub, step, extra) {
        return Object.assign({ step: step, sub: sub, index: STEP_INDEX[step], total: TOTAL, textKey: 'startrader.guide.sub.' + sub,
            params: {}, target: null, action: null }, extra || {});
    }

    // The first row of the strip with the best deals.
    function topDeal(world, dock) {
        return dock ? safe(function () { return ST.deals.best(world, dock).rows[0] || null; }, null) : null;
    }

    function stepView(world, dock, ui) {
        const done = stepsOf(world);
        const tab = ui.tab || '';
        const selected = ui.selected || '';
        if (!done.buy) {
            const sug = dock ? suggestBuy(world, dock) : null;
            const goodKey = sug ? ST.goods.nameKey(sug.id) : '';
            if (tab !== 'market') return pick('buy_go', 'buy', { params: { key: TAB_KEY.market }, target: { kind: 'tab', tab: 'market' }, action: { tab: 'market', params: sug ? { commodity: sug.id } : {} } });
            // a selection counts when it is a good that can be bought
            const sel = selected && dock ? safe(function () {
                const m = marketOf(world, dock);
                const g = m && m.goods ? m.goods[selected] : null;
                const lg = ST.economy.legality(world, dock, selected);
                return !!g && !!lg && lg.canBuy && !lg.black && g.stock > 0 && g.buy <= world.player.credits;
            }, false) : false;
            if (sel) return pick('buy_press', 'buy', { target: { kind: 'buy' } });
            // the strip above the goods does it with one press, and the way is planned as well
            const deal = topDeal(world, dock);
            if (ui.planner && deal && deal.kind === 'buy') return pick('buy_deal', 'buy', {
                textKey: 'startrader.guide.plan_buy', target: { kind: 'planner' }, action: { planner: true }
            });
            if (deal && deal.kind === 'buy') return pick('buy_deal', 'buy', { target: { kind: 'deal' } });
            if (sug && sug.pct > 0) return pick('buy_pick', 'buy', { params: { goodKey: goodKey, pct: sug.pct }, target: { kind: 'good', id: sug.id }, action: { tab: 'market', params: { commodity: sug.id } } });
            return pick('buy_pick_any', 'buy', { params: { goodKey: goodKey }, target: sug ? { kind: 'good', id: sug.id } : null, action: sug ? { tab: 'market', params: { commodity: sug.id } } : null });
        }
        if (!done.plan) {
            if (tab !== 'map') return pick('plan_go', 'plan', { params: { key: TAB_KEY.map }, target: { kind: 'tab', tab: 'map' }, action: { tab: 'map', params: {} } });
            if (ui.mapReady) return pick('plan_set', 'plan', { target: { kind: 'setCourse' } });
            const name = exampleSystem(world);
            return pick(name ? 'plan_pick' : 'plan_pick_any', 'plan', { params: { system: name } });
        }
        const dest = safe(() => ST.course.destination(world), null);
        if (dest && dest.id !== world.loc.dock && (!done.land || (dest.dock && heldCargo(world)))) {
            return pick('launch', 'land', { textKey: 'startrader.guide.plan_fly', params: { dock: dest.name }, target: { kind: 'fly' } });
        }
        if (!done.land) return pick('launch', 'land', { target: { kind: 'launch' } });
        // sell
        if (!heldCargo(world)) return pick('sell_none', 'sell', { target: { kind: 'tab', tab: 'market' }, action: { tab: 'market', params: {} } });
        const sug = dock ? suggestSell(world, dock) : null;
        const top = topDeal(world, dock);
        // the goods bring more at the next port, and the way is known: go on
        if (!sug && top && top.kind === 'sell' && !top.here && (!top.jumps || top.set)) return pick('launch', 'sell', { target: { kind: 'launch' } });
        if (!sug) return pick('sell_elsewhere', 'sell', { params: { key: TAB_KEY.map }, target: { kind: 'tab', tab: 'map' }, action: { tab: 'map', params: {} } });
        if (tab !== 'market') return pick('sell_go', 'sell', { params: { key: TAB_KEY.market }, target: { kind: 'tab', tab: 'market' }, action: { tab: 'market', params: { commodity: sug.id } } });
        const cargo = world.player.cargo;
        const m = dock ? marketOf(world, dock) : null;
        const selOk = !!selected && !!cargo[selected] && cargo[selected].qty > 0 && !!m && !!m.goods && !!m.goods[selected]
            && m.goods[selected].sell > costPerUnit(cargo[selected]);
        if (selOk) return pick('sell_press', 'sell', { target: { kind: 'sell' } });
        if (ui.planner && top && top.kind === 'sell' && top.here && top.profit > 0) return pick('sell_deal', 'sell', {
            textKey: 'startrader.guide.plan_sell', target: { kind: 'planner' }, action: { planner: true }
        });
        if (top && top.kind === 'sell' && top.here && top.profit > 0) return pick('sell_deal', 'sell', { target: { kind: 'deal' } });
        return pick('sell_pick', 'sell', { params: { goodKey: ST.goods.nameKey(sug.id) }, target: { kind: 'good', id: sug.id }, action: { tab: 'market', params: { commodity: sug.id } } });
    }

    /**
     * What the help shows right now. ui = { tab, dockId, selected, mapReady, hasCourse }.
     * mode: legacy (old save), off, welcome, step, hidden, welldone, done.
     */
    function view(world, ui) {
        const u = ui || {};
        const f = flagsOf(world);
        const base = { mode: 'legacy', step: null, sub: '', index: 0, total: TOTAL, textKey: '', params: {}, target: null, action: null, tabTip: null };
        if (!f || typeof f.guide !== 'number') return base;
        if (f.tipsOff || f.guide === STAGE.FRESH) return Object.assign(base, { mode: 'off' });
        if (f.guide === STAGE.WELCOME) return Object.assign(base, { mode: 'welcome' });
        const tip = TAB_BITS[u.tab] && !tabSeen(world, u.tab) ? u.tab : null;
        if (f.guide === STAGE.DONE) return Object.assign(base, { mode: 'done', tabTip: tip });
        if (wellDone(world)) return Object.assign(base, { mode: 'welldone' });
        const dock = u.dockId ? safe(() => ST.galaxy.dock(world.seed, u.dockId), null) : null;
        const sv = safe(() => stepView(world, dock, u), null);
        if (!sv) return Object.assign(base, { mode: 'off' });
        sv.mode = f.guideHide === sv.sub ? 'hidden' : 'step';
        sv.tabTip = tip;
        return sv;
    }

    ST.guide = {
        STAGE: STAGE, TAB_BITS: TAB_BITS, TAB_KEY: TAB_KEY, flightOn: flightOn,
        begin: begin, dismissWelcome: dismissWelcome, onLaunch: onLaunch, hideStep: hideStep, unhide: unhide, off: off, finish: finish,
        reset: reset, markTab: markTab, tabSeen: tabSeen, suggestBuy: suggestBuy, suggestSell: suggestSell, view: view,
        profitSince: profitSince
    };
})(typeof window !== 'undefined' ? window : globalThis);

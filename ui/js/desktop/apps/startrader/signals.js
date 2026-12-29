/* StarTrader signals: the signals after a jump or a quick travel: when one comes, which one, and what a choice does. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // sim.signal is null or { id, state: 'pending' | 'ready' | 'open' | 'result', at, readyAt, from: 'jump' | 'travel' | 'lair', legend }
    // plus told (the captain has been called), first (the first one of the career) and, once a choice was made, result: { choice, ok, chips }
    // and what happens when the card closes: fight, wake.
    // Only 'open' and 'result' stop the simulation (ST.sim.step).
    //
    // What a career remembers, all in world.flags: sigT trips so far, sigDry eventless trips in a row (0..2), sigRest 1 = the next trip is
    // quiet, sigFirst 1 = the first signal has come, sigLast the last ten signals (one letter each, newest last).

    const K = Object.freeze({
        CHANCE: Object.freeze({ jump: 0.35, travel: 0.22 }),
        // after a jump the picture of the arrival comes first; a landing quick travel must be ahead of the automatic docking
        DELAY: Object.freeze({ jump: 1.2, travel: 0, lair: 0 }),
        DRY_MAX: 2, KEEP: 10, EXPIRE: 30, LAIR_WAIT: 10,
        UNIT_BASE: 60, UNIT_ROOT: 3, UNIT_MIN: 2000, UNIT_MAX: 2e6,
        HULL_FLOOR: 0.05, GOODS_MAX: 6, GOODS_FAIR: 1.15, GOODS_CLOSE: 0.75, GOODS_CASH: 0.8, ANY_SPAN: 6, ROCKS_CASH: 0.6, TIP_CASH: 0.3, CREW_CASH: 1,
        RACE_BASE: 0.25, RACE_SPEED: 600, RACE_MIN: 0.3, RACE_MAX: 0.8, ODDS_MAX: 0.94,
        MEDIC: Object.freeze([0.4, 0.6, 0.8]),
        FIGHT_DIST: 1800, FIGHT_STEP: 300, POD_DIST: 170, ROCK_DIST: 750, ROCK_CLEAR: 700, WHALE_DIST: 900,
        TIP_RANGES: Object.freeze([150, 300]), TIP_SYSTEMS: 14, TIP_SELL: 1.25, TIP_BUY: 0.8, TIP_POOL: 6,
        GUIDE_DONE: 4
    });
    const KEY = 'startrader.signal.';

    function text(key, params) { return ST.util.text(KEY + key, params); }
    function row(id) { return ST.signalsData.get(id); }
    function num(v) { return typeof v === 'number' && Number.isFinite(v) ? v : 0; }
    function clamp(v, lo, hi) { return ST.util.clamp(v, lo, hi); }
    function round5(v) { return Math.round(v / 5) * 5; }
    function H() { return ST.sim.H; }

    function flagsOf(world) {
        if (!world.flags) world.flags = {};
        return world.flags;
    }

    // The reward unit U: 190 cr for a beginner, about 1,000 at 100,000 cr of net worth, about 3,000 at a million.
    function unit(world) {
        const worth = clamp(num(ST.player.netWorth(world)), K.UNIT_MIN, K.UNIT_MAX);
        return Math.round((K.UNIT_BASE + K.UNIT_ROOT * Math.sqrt(worth)) / 10) * 10;
    }

    // ---- when a signal comes --------------------------------------------------------------------------------

    // Quiet until the first landing at another port or the end of the starter help. Old saves have no help and are open at once.
    function gateOpen(world) {
        const f = flagsOf(world);
        return !!f.landedElsewhere || typeof f.guide !== 'number' || f.guide === K.GUIDE_DONE;
    }

    function fits(sim, w) {
        const info = sim.info;
        const sec = num(info.security);
        if (w.secMin !== undefined && sec < w.secMin) return false;
        if (w.secMax !== undefined && sec > w.secMax) return false;
        if (w.owner && !info.owner) return false;
        return !(w.belt && !info.belt);
    }

    function letter(index) { return String.fromCharCode(97 + index); }

    // A row that fits the place and is not among the last ten; the oldest of them are let go when nothing else is left.
    function pick(sim, world, r, friendlyOnly) {
        const list = ST.signalsData.LIST;
        let last = typeof world.flags.sigLast === 'string' ? world.flags.sigLast : '';
        for (;;) {
            const pool = list.filter(function (x, i) {
                return last.indexOf(letter(i)) < 0 && (!friendlyOnly || x.friendly) && fits(sim, x.when);
            });
            if (pool.length) return r.weighted(pool, function (x) { return x.w; });
            if (!last) return null;
            last = last.slice(1);
        }
    }

    // One trip has ended without an encounter: a signal or not.
    function decide(sim, world, from) {
        const f = flagsOf(world);
        if (!gateOpen(world)) return;
        if (sim.signal) {
            // the lair of a legend already claims this arrival: that is event enough
            f.sigDry = 0;
            return;
        }
        const trip = num(f.sigT) + 1;
        const dry = clamp(num(f.sigDry), 0, K.DRY_MAX);
        const first = !f.sigFirst;
        const r = ST.rng.stream(world.seed, 'signal', sim.info.systemId, Math.floor(world.day * 1440), trip);
        const lucky = r.next() < K.CHANCE[from];
        const comes = (first && from === 'jump') || (!f.sigRest && (dry >= K.DRY_MAX || lucky));
        const x = comes ? pick(sim, world, r, first) : null;
        f.sigT = trip;
        f.sigRest = 0;
        if (!x) {
            f.sigDry = Math.min(K.DRY_MAX, dry + 1);
            return;
        }
        f.sigDry = 0;
        f.sigRest = 1;
        f.sigFirst = 1;
        f.sigLast = ((typeof f.sigLast === 'string' ? f.sigLast : '') + letter(ST.signalsData.LIST.indexOf(x))).slice(-K.KEEP);
        sim.signal = { id: x.id, state: 'pending', at: sim.t, readyAt: 0, from: from, legend: null };
        if (first) sim.signal.first = true;
        if (x.id === 'whale') sim.flags.whale = whaleNear(sim, r);
    }

    // The place where both views show the whale of the card: ahead of the ship, crossing its course.
    function whaleNear(sim, r) {
        const p = sim.ents[0];
        const side = r.chance(0.5) ? 1 : -1;
        const a = p.heading + side * 0.45;
        return { x: p.x + Math.cos(a) * K.WHALE_DIST, y: p.y + Math.sin(a) * K.WHALE_DIST, heading: p.heading - side * 1.3, t: sim.t };
    }

    // ST.sim.create calls this once for a sim that starts with a jump or a gate passage.
    function afterJump(sim, world) { decide(sim, world, 'jump'); }

    // ST.simTravel calls this when a quick travel reached its target; tv is the finished travel record.
    function afterTravel(sim, world, tv) {
        const sg = sim.signal;
        if (sg && (sg.state === 'pending' || sg.state === 'ready')) drop(sim, world);
        decide(sim, world, 'travel');
    }

    // ST.simTravel calls this when an encounter cut a quick travel short: the trip had its event.
    function encounter(world) { flagsOf(world).sigDry = 0; }

    // ST.legends puts the card of a lair in front of the captain: the choice between attack, retreat and, with a scout, slipping in.
    // False while another card is open. The answer reaches ST.legends.wake(sim, world, { soft }) when the card closes; whoever retreats,
    // or closes the card without an answer, stops here and leaves sim.lair.left = true.
    function lair(sim, world, legend) {
        const sg = sim.signal;
        if (sg && (sg.id === 'lair' || sg.state === 'open' || sg.state === 'result')) return false;
        drop(sim, world);
        sim.signal = { id: 'lair', state: 'pending', at: sim.t, readyAt: 0, from: 'lair', legend: legend === undefined ? null : legend };
        return true;
    }

    // ---- the clock of a waiting signal ------------------------------------------------------------------------

    function wake(sim, world, soft) {
        if (ST.legends && typeof ST.legends.wake === 'function') ST.legends.wake(sim, world, { soft: soft });
    }

    // The signal is gone. One the captain was never called for does not count: the next trip brings another one.
    function drop(sim, world) {
        const sg = sim.signal;
        if (!sg) return;
        const f = flagsOf(world);
        sim.signal = null;
        if (sg.told || sg.from === 'lair') return;
        f.sigDry = K.DRY_MAX;
        f.sigRest = 0;
        f.sigLast = String(f.sigLast || '').slice(0, -1);
        if (sg.first) f.sigFirst = 0;
    }

    // Nobody looked in time. A lair notices its guest by itself.
    function expire(sim, world) {
        const sg = sim.signal;
        drop(sim, world);
        if (sg.id === 'lair') wake(sim, world, false);
        else if (sg.told) H().msg(sim, KEY + 'gone', {}, 'info');
    }

    function ready(sim) {
        const sg = sim.signal;
        const x = row(sg.id);
        sg.state = 'ready';
        sg.readyAt = sim.t;
        if (sg.told) return;
        sg.told = true;
        if (sim.speed === 4) ST.sim.setSpeed(sim, 1);
        H().emit(sim, { type: 'signal', state: 'ready', id: sg.id, art: x.art });
        H().msg(sim, KEY + 'ready', { title: text(sg.id + '.title') }, 'info');
    }

    // Once per simulation tick, after the traffic and before the hails.
    function tick(sim, world) {
        const sg = sim.signal;
        if (!sg || (sg.state !== 'pending' && sg.state !== 'ready')) return;
        // a quick travel leaves the place of the signal
        if (!row(sg.id) || sim.travel) return drop(sim, world);
        const calm = ST.sim.warpBlock(sim) === null;
        if (sg.state === 'ready') {
            if (sim.t - sg.readyAt >= (sg.id === 'lair' ? K.LAIR_WAIT : K.EXPIRE)) expire(sim, world);
            else if (!calm) sg.state = 'pending';
            return;
        }
        if (sim.t - sg.at >= K.EXPIRE) expire(sim, world);
        else if (calm && sim.t - sg.at >= num(K.DELAY[sg.from])) ready(sim);
    }

    // ---- the card ---------------------------------------------------------------------------------------------

    function has(world, role) {
        return !!(ST.crew && typeof ST.crew.has === 'function' && ST.crew.has(world, role));
    }

    function crewList(world) {
        const l = ST.crew && typeof ST.crew.list === 'function' ? ST.crew.list(world) : null;
        return Array.isArray(l) ? l : [];
    }

    // The chance of a choice, or null when it cannot fail.
    function chanceOf(sim, c) {
        if (c.p === undefined || c.p === null) return null;
        if (typeof c.p === 'number') return c.p;
        const base = clamp(K.RACE_BASE + num(sim.ents[0].stats.speed) / K.RACE_SPEED, K.RACE_MIN, K.RACE_MAX);
        return Math.min(K.ODDS_MAX, base + num(c.p.plus));
    }

    function oddsOf(sim, c) {
        const p = chanceOf(sim, c);
        const O = ST.signalsData.ODDS;
        const word = p === null || p >= O.safe ? 'safe' : (p >= O.good ? 'good' : (p >= O.even ? 'even' : 'risky'));
        const pct = p === null ? 100 : Math.round(p * 100);
        return { key: KEY + 'odds.' + word, params: { n: pct }, word: word, p: p === null ? 1 : p };
    }

    // The price of a choice in plain numbers.
    function costOf(sim, world, c, U) {
        const k = c.cost || {};
        return {
            cr: k.cr ? round5(k.cr * U) : 0,
            fuel: k.fuel ? ST.util.round(k.fuel * num(sim.ents[0].stats.fuel), 1) : 0,
            days: k.days || 0,
            goods: k.goods || null
        };
    }

    // Why the captain cannot pay: null or { code, text }.
    function lacking(world, cost) {
        const p = world.player;
        if (cost.cr > p.credits) return { code: 'credits', text: text('reason.credits', { cr: { cr: cost.cr } }) };
        if (cost.fuel > num(p.ship.fuel) + 1e-6) return { code: 'fuel', text: text('reason.fuel', { n: amount(cost.fuel) }) };
        if (cost.goods && ST.player.cargoQty(world, cost.goods.commodity) < cost.goods.qty) {
            return { code: 'goods', text: text('reason.goods', { n: cost.goods.qty, goods: { commodity: cost.goods.commodity } }) };
        }
        return null;
    }

    function amount(v) { return Number.isInteger(v) ? v : { num: v, digits: 1 }; }

    // One line of the card: kind (the effect), n (signed), good, params and the finished text reference.
    function chip(kind, n, good, name, params) {
        return { kind: kind, n: n, good: good, params: params || {}, text: text('chip.' + name, params || {}) };
    }

    function creditChip(n) { return chip('cr', n, n >= 0, n >= 0 ? 'cr' : 'cr_loss', { cr: { cr: Math.abs(n) } }); }

    function fuelChip(n) { return chip('fuel', n, n >= 0, n >= 0 ? 'fuel' : 'fuel_loss', { n: amount(Math.abs(n)) }); }

    // Time is always a cost: whole days as days, the rest in hours up to one day.
    function daysChip(d) {
        if (d < 1) return chip('days', d, false, 'hours', { n: Math.max(1, Math.round(d * 24)) });
        return chip('days', d, false, 'days', { n: amount(ST.util.round(d, 1)) });
    }

    function goodsChip(kind, name, qty, good, commodity, hot) {
        const c = chip(kind, qty, good, name, { n: Math.abs(qty), goods: { commodity: commodity } });
        c.commodity = commodity;
        if (hot) c.hot = true;
        return c;
    }

    function costChips(cost) {
        const out = [];
        if (cost.cr) out.push(creditChip(-cost.cr));
        if (cost.fuel) out.push(fuelChip(-cost.fuel));
        if (cost.goods) out.push(goodsChip('goods', 'goods_loss', -cost.goods.qty, false, cost.goods.commodity, false));
        if (cost.days) out.push(daysChip(cost.days));
        return out;
    }

    function offered(world, c) { return !c.role || has(world, c.role); }

    function resultView(sg) {
        const r = sg.result;
        return r ? { ok: r.ok, choice: r.choice, text: text(sg.id + '.' + r.choice + (r.ok ? '_good' : '_bad')), chips: r.chips } : null;
    }

    // Everything the card shows, or null without a signal. art names the picture 'event-<art>'.
    function view(sim, world) {
        const sg = sim.signal;
        const x = sg ? row(sg.id) : null;
        if (!x) return null;
        const U = unit(world);
        return {
            id: x.id, art: x.art, tone: x.tone, state: sg.state, legend: sg.legend || null,
            title: text(x.id + '.title'), text: text(x.id + '.text'),
            choices: x.choices.filter(function (c) { return offered(world, c); }).map(function (c) {
                const cost = costOf(sim, world, c, U);
                const no = sg.state === 'result' ? null : lacking(world, cost);
                return {
                    id: c.id, label: text(x.id + '.' + c.id), costs: costChips(cost), odds: oddsOf(sim, c),
                    role: c.role || null, roleText: c.role ? text('role.' + c.role) : null,
                    enabled: !no, reason: no ? no.text : null
                };
            }),
            result: resultView(sg)
        };
    }

    // ready -> open; the view of the card, or null when there is nothing to open.
    function open(sim, world) {
        const sg = sim.signal;
        if (!sg || sg.state === 'pending' || sim.end) return null;
        if (sg.state === 'ready') sg.state = 'open';
        return view(sim, world);
    }

    // ---- what a choice does -------------------------------------------------------------------------------------

    function credits(ctx, k) {
        let n = round5(k * ctx.U);
        if (n < 0) n = -Math.min(-n, ctx.world.player.credits);
        if (n) ST.player.addCredits(ctx.world, n, 'signal');
        return n;
    }

    // How many tonnes of a good a find of this value holds.
    function tonnes(g, value) { return clamp(Math.floor(value / g.base * K.GOODS_FAIR), 1, K.GOODS_MAX); }

    // The good a find consists of: the dearest of its group whose whole tonnes come close to the value, else the one that comes closest,
    // or null when the value does not even pay for the cheapest. An open group (null) draws among all fitting legal goods.
    function goodFor(ctx, group, value) {
        const ids = ST.signalsData.GOODS[group];
        const pool = ST.goods.LIST.filter(function (g) {
            return g.base <= value && (ids ? ids.indexOf(g.id) >= 0 : g.legal === 'legal' && g.base >= value / K.ANY_SPAN);
        });
        const worth = function (g) { return tonnes(g, value) * g.base; };
        const close = pool.filter(function (g) { return worth(g) >= K.GOODS_CLOSE * value; });
        if (!ids) return ctx.r.pick(close.length ? close : pool) || null;
        pool.sort(function (a, b) { return worth(b) - worth(a); });
        close.sort(function (a, b) { return b.base - a.base; });
        return close[0] || pool[0] || null;
    }

    function podsBeside(ctx, commodity, qty, hot) {
        const sim = ctx.sim;
        const p = sim.ents[0];
        const a = ctx.r.range(0, Math.PI * 2);
        const d = num(p.stats.radius) + K.POD_DIST;
        ST.simHit.addPod(sim, null, commodity, qty, hot, p.vx, p.vy, p.x + Math.cos(a) * d, p.y + Math.sin(a) * d);
    }

    function goods(ctx, group, k, hot) {
        const value = k * ctx.U;
        const g = goodFor(ctx, group, value);
        if (!g) {
            const n = credits(ctx, k * K.GOODS_CASH);
            ctx.chips.push(chip('cr', n, true, 'cr_find', { cr: { cr: n } }));
            return;
        }
        const qty = tonnes(g, value);
        const got = ST.player.addCargo(ctx.world, g.id, qty, ctx.paid, !!hot);
        if (got > 0) ctx.chips.push(goodsChip('goods', hot ? 'goods_hot' : 'goods', got, true, g.id, hot));
        if (got < qty) {
            podsBeside(ctx, g.id, qty - got, !!hot);
            ctx.chips.push(goodsChip('pods', 'pods', qty - got, true, g.id, hot));
        }
    }

    function fuel(ctx, f) {
        const ship = ctx.world.player.ship;
        const max = num(ctx.sim.ents[0].stats.fuel);
        const was = num(ship.fuel);
        ship.fuel = ST.util.round(clamp(was + f * max, 0, Math.max(max, was)), 3);
        const n = ST.util.round(ship.fuel - was, 1);
        ctx.chips.push(n ? fuelChip(n) : chip('fuel', 0, true, 'fuel_full'));
    }

    // The medic aboard softens what a mishap costs in hull and time.
    function mercy(ctx) {
        if (!has(ctx.world, 'medic')) return 1;
        const m = crewList(ctx.world).find(function (x) { return x && x.role === 'medic'; });
        const levels = (ST.crew && ST.crew.LEVELS) || [0];
        let level = m ? num(m.level) : 1;
        if (!level) levels.forEach(function (days, i) { if (num(m.days) >= days) level = i + 1; });
        return 1 - K.MEDIC[clamp(level, 1, 3) - 1];
    }

    function hull(ctx, f) {
        const p = ctx.sim.ents[0];
        const was = p.hp;
        if (f >= 0) p.hp = Math.min(p.maxHp, was + f * p.maxHp);
        else p.hp = Math.min(was, Math.max(K.HULL_FLOOR * p.maxHp, was + f * p.maxHp * mercy(ctx)));
        ctx.world.player.ship.hp = ST.util.round(p.hp, 1);
        const n = Math.round((p.hp - was) / p.maxHp * 100);
        if (!n) ctx.chips.push(chip('hull', 0, f >= 0, f >= 0 ? 'hull_full' : 'hull_held'));
        else ctx.chips.push(chip('hull', n, n > 0, n > 0 ? 'hull' : 'hull_loss', { n: Math.abs(n) }));
    }

    function addDays(ctx, d) {
        ctx.sim.flags.clockExtra = num(ctx.sim.flags.clockExtra) + d * ST.world.K.SECONDS_PER_DAY;
    }

    // Standing with a faction or a clan. Nobody owns the system: word reaches one of the powers of this galaxy.
    function standing(ctx, kind, n) {
        const info = ctx.sim.info;
        let key = null;
        if (kind === 'rep') {
            key = info.owner || ctx.r.pick(info.majors || []) || null;
        } else {
            const home = (ST.world.system(ctx.world).bodies || []).find(function (b) { return b.dock && b.dock.clan; });
            key = home ? home.dock.clan : (ctx.r.pick(info.clans || []) || null);
        }
        if (!key) return;
        const was = ST.player.rep(ctx.world, key);
        const d = ST.util.round(ST.player.addRep(ctx.world, key, n) - was, 1);
        if (!d) return;
        const c = chip(kind, d, d > 0, d > 0 ? 'rep' : 'rep_loss', { n: amount(Math.abs(d)), faction: { faction: key } });
        c.faction = key;
        ctx.chips.push(c);
    }

    function heat(ctx, n) {
        const was = ST.player.heat(ctx.world);
        const d = Math.round(ST.player.addHeat(ctx.world, n) - was);
        if (d) ctx.chips.push(chip('heat', d, d < 0, 'heat', { n: d }));
    }

    // A price tip that is true today and of use to this captain: a port nearby that pays well above the usual price, or sells well below
    // it, and that is not marked yet. The tips are ranked by what a hold of the goods would bring: what is aboard, or what the captain can pay.
    function findTip(ctx) {
        const world = ctx.world;
        const gal = ST.world.galaxy(world);
        const room = Math.max(1, num(ctx.sim.ents[0].stats.cargo));
        const known = {};
        ST.events.tips(world).forEach(function (t) { known[t.dockId + '|' + t.cid] = true; });
        for (let i = 0; i < K.TIP_RANGES.length; i++) {
            const found = [];
            [world.loc.s].concat(ST.galaxy.systemsNear(gal, world.loc.s, K.TIP_RANGES[i])).slice(0, K.TIP_SYSTEMS).forEach(function (s) {
                const sys = gal.systems[s];
                ST.galaxy.dockables(sys).forEach(function (dock) {
                    if (ST.law && typeof ST.law.canDock === 'function' && !ST.law.canDock(world, dock.id).ok) return;
                    ST.economy.market(world, dock).rows.forEach(function (m) {
                        const base = ST.goods.get(m.id).base;
                        const ratio = m.mid / base;
                        if (m.legal !== 'legal' || m.room !== 'front' || known[dock.id + '|' + m.id]) return;
                        const side = m.canSell && ratio >= K.TIP_SELL ? 'sell' : (m.available && ratio <= K.TIP_BUY ? 'buy' : null);
                        if (!side) return;
                        const units = side === 'sell' && m.held > 0 ? m.held : Math.min(room, Math.floor(world.player.credits / Math.min(base, m.mid)));
                        const score = Math.abs(m.mid - base) * units + Math.abs(ratio - 1);
                        found.push({ side: side, dockId: dock.id, dock: dock.name, system: sys.name, commodity: m.id, score: score });
                    });
                });
            });
            found.sort(function (a, b) { return b.score - a.score || (a.dockId + a.commodity < b.dockId + b.commodity ? -1 : 1); });
            // one row per good: the best port for it
            const seen = {};
            const pool = found.filter(function (x) { return seen[x.commodity] ? false : (seen[x.commodity] = true); }).slice(0, K.TIP_POOL);
            if (pool.length) return ctx.r.pick(pool);
        }
        return null;
    }

    function tip(ctx) {
        const x = findTip(ctx);
        if (!x || !ST.events.noteTip(ctx.world, { kind: 'price', truth: true, side: x.side, dockId: x.dockId, commodity: x.commodity })) {
            ctx.chips.push(creditChip(credits(ctx, K.TIP_CASH)));
            return;
        }
        const c = chip('tip', 1, true, x.side === 'sell' ? 'tip_sell' : 'tip_buy', { goods: { commodity: x.commodity }, dock: x.dock, system: x.system });
        c.commodity = x.commodity;
        c.dockId = x.dockId;
        ctx.chips.push(c);
    }

    // A lead to the hunted legend; without an open one the same source is worth a price tip.
    function lead(ctx) {
        const ref = ST.legends && typeof ST.legends.addLead === 'function' ? ST.legends.addLead(ctx.world, 'signal') : null;
        if (!ref) return tip(ctx);
        ctx.chips.push(chip('lead', 1, true, 'lead', { lead: ref }));
    }

    function crew(ctx) {
        const aboard = crewList(ctx.world).map(function (m) { return m && m.role; });
        const open = ((ST.crew && ST.crew.ROLES) || []).filter(function (x) { return aboard.indexOf(x) < 0; });
        const role = ctx.r.pick(open);
        const res = role && typeof ST.crew.join === 'function' ? ST.crew.join(ctx.world, role) : null;
        if (!res || !res.ok) {
            const n = credits(ctx, K.CREW_CASH);
            ctx.chips.push(chip('cr', n, true, 'cr_berth', { cr: { cr: n } }));
            return;
        }
        // the new hand works from now on, not only after the next docking
        ctx.sim.ents[0].stats = ST.ships.stats(ctx.world.player.ship);
        const c = chip('crew', 1, true, 'crew', { role: text('role.' + role) });
        c.role = role;
        ctx.chips.push(c);
    }

    // A free spot ahead of the ship, clear of every body.
    function spotAhead(sim) {
        const p = sim.ents[0];
        for (let i = 0; i < 9; i++) {
            const a = p.heading + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.7;
            const x = p.x + Math.cos(a) * K.ROCK_DIST;
            const y = p.y + Math.sin(a) * K.ROCK_DIST;
            if (sim.bodies.every(function (b) { return Math.hypot(b.x - x, b.y - y) > b.r + K.ROCK_CLEAR; })) return { x: x, y: y };
        }
        return { x: p.x + Math.cos(p.heading) * K.ROCK_DIST, y: p.y + Math.sin(p.heading) * K.ROCK_DIST };
    }

    function rocks(ctx, kinds) {
        const at = spotAhead(ctx.sim);
        let n = 0;
        kinds.forEach(function (x) { n += ST.simMining ? num(ST.simMining.cluster(ctx.sim, x[0], x[1], at.x, at.y)) : 0; });
        if (n > 0) ctx.chips.push(chip('rocks', n, true, 'rocks', { n: n }));
        else ctx.chips.push(creditChip(credits(ctx, K.ROCKS_CASH)));
    }

    const EFFECTS = {
        cr: function (ctx, k) {
            const n = credits(ctx, k);
            if (n) ctx.chips.push(creditChip(n));
        },
        goods: goods,
        fuel: fuel,
        hull: hull,
        // good for the ship whatever it lacks: hull first, fuel when the hull is whole
        mend: function (ctx, f) {
            const p = ctx.sim.ents[0];
            if (p.maxHp - p.hp >= 0.005 * p.maxHp) hull(ctx, f); else fuel(ctx, f);
        },
        rep: function (ctx, n) { standing(ctx, 'rep', n); },
        clan: function (ctx, n) { standing(ctx, 'clan', n); },
        heat: heat,
        days: function (ctx, d) {
            const left = ST.util.round(d * mercy(ctx), 2);
            addDays(ctx, left);
            ctx.chips.push(daysChip(left));
        },
        tip: tip,
        lead: lead,
        crew: crew,
        rocks: rocks,
        fight: function (ctx, n) {
            ctx.sg.fight = num(ctx.sg.fight) + n;
            ctx.chips.push(chip('fight', n, false, 'fight'));
        },
        wake: function (ctx, how) {
            ctx.sg.wake = how;
            ctx.chips.push(chip('wake', 1, how === 'soft', how === 'soft' ? 'wake_soft' : 'wake'));
        },
        // nothing happens on the card: ST.signals.close stops the ship
        leave: function () {}
    };

    function apply(ctx, list) {
        (list || []).forEach(function (e) { EFFECTS[e[0]].apply(null, [ctx].concat(e.slice(1))); });
    }

    function pay(ctx, cost) {
        const world = ctx.world;
        if (cost.cr) ST.player.addCredits(world, -cost.cr, 'signal');
        if (cost.fuel) world.player.ship.fuel = Math.max(0, ST.util.round(num(world.player.ship.fuel) - cost.fuel, 3));
        if (cost.goods) ST.player.removeCargo(world, cost.goods.commodity, cost.goods.qty, { unmarked: true });
        if (cost.days) addDays(ctx, cost.days);
        ctx.paid = cost.cr;
        ctx.chips = costChips(cost);
    }

    // Takes the choice: the price is paid, the odds are rolled, everything but a fight happens at once.
    // { ok, reason, result }: reason is null, 'closed', 'none', 'credits', 'fuel' or 'goods'.
    function choose(sim, world, choiceId) {
        const sg = sim.signal;
        if (!sg || sg.state !== 'open') return { ok: false, reason: 'closed', result: null };
        const c = row(sg.id).choices.find(function (x) { return x.id === choiceId; });
        if (!c || !offered(world, c)) return { ok: false, reason: 'none', result: null };
        const U = unit(world);
        const cost = costOf(sim, world, c, U);
        const no = lacking(world, cost);
        if (no) return { ok: false, reason: no.code, result: null };
        const r = ST.rng.stream(world.seed, 'signal-out', sim.info.systemId, num(flagsOf(world).sigT), sg.id, c.id);
        const p = chanceOf(sim, c);
        const ok = r.next() < (p === null ? 1 : p);
        const ctx = { sim: sim, world: world, sg: sg, r: r, U: U, paid: 0, chips: [] };
        pay(ctx, cost);
        apply(ctx, ok ? c.good : c.bad);
        if (!ctx.chips.length) ctx.chips.push(chip('none', 0, true, 'none'));
        sg.state = 'result';
        sg.result = { choice: c.id, ok: ok, chips: ctx.chips };
        const out = resultView(sg);
        if (sg.id !== 'lair') ST.player.log(world, text('log', { title: text(sg.id + '.title'), result: out.text }));
        return { ok: true, reason: null, result: out };
    }

    // ---- closing the card -----------------------------------------------------------------------------------------

    // The pirates of a bad outcome: they open fire, or make their demand where the captain is still protected (Easy, a fresh start).
    function fight(sim, world, sg) {
        const r = ST.rng.stream(world.seed, 'signal-out', sim.info.systemId, num(flagsOf(world).sigT), sg.id, sg.result.choice, 'fight');
        const mild = H().starterProtected(sim);
        let made = 0;
        for (let i = 0; i < sg.fight; i++) {
            const spec = ST.simTraffic.pirateSpec(sim, world, r, { kind: 'near', id: 1, dist: K.FIGHT_DIST + K.FIGHT_STEP * i });
            spec.ai = { state: mild ? 'pursue' : 'attack', target: 1 };
            if (ST.sim.spawnWith(sim, world, spec, r, true)) made += 1;
        }
        if (made) H().msg(sim, 'startrader.sim.travel.enc.' + (mild ? 'pirate' : 'pirate_attack'), {}, 'alert');
    }

    function close(sim, world) {
        const sg = sim.signal;
        sim.signal = null;
        if (!sg) return;
        if (sg.fight > 0) fight(sim, world, sg);
        if (sg.id !== 'lair' || (sg.state !== 'open' && sg.state !== 'result')) return;
        if (sg.wake) {
            wake(sim, world, sg.wake === 'soft');
            return;
        }
        // retreat: the ship stops, so that it does not drift into the guns it has just turned down
        const p = sim.ents[0];
        if (sim.autopilot) ST.sim.setAutopilot(sim, false);
        ST.simFlight.dropCruise(sim, 'auto');
        p.vx = 0;
        p.vy = 0;
        if (sim.lair) sim.lair.left = true;
    }

    ST.signals = {
        K: K,
        afterJump: afterJump,
        afterTravel: afterTravel,
        encounter: encounter,
        lair: lair,
        drop: drop,
        tick: tick,
        open: open,
        view: view,
        choose: choose,
        close: close,
        unit: unit
    };
})(typeof window !== 'undefined' ? window : globalThis);

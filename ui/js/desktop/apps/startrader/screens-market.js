/* StarTrader screens-market: the commodity market of the docked port (merchant card, goods grid, trade bar, fuel, back room). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const ODDS_KEYS = { good: 'startrader.market.odds_good', fair: 'startrader.market.odds_fair', poor: 'startrader.market.odds_poor', risky: 'startrader.market.odds_risky' };
    const SITUATIONS = ['greet', 'greet_cold', 'buy_ok', 'sell_ok', 'haggle_better', 'haggle_same', 'haggle_insult', 'no_credits',
        'no_space', 'no_stock', 'illegal', 'black_market', 'hot_goods'];
    const SPEECH_FAIL = ['no_credits', 'no_space', 'no_stock', 'illegal'];
    const FRONT_CATS = ['basics', 'raw', 'refined', 'manufactured', 'luxury', 'hightech', 'restricted'];
    const MOOD_EVENT_MS = 2500;
    const SPEECH_CPS = 45;
    const SPEECH_MAX = 220;
    const REDUCED_TALK_MS = 1200;
    const PORTRAIT_W = 480;
    const PORTRAIT_H = 600;

    // ---- pure helpers ----

    function roomOf(legality) {
        if (!legality) return 'none';
        if (legality.room === 'front' || legality.room === 'back' || legality.room === 'none') return legality.room;
        if (legality.black) return 'back';
        return legality.canBuy || legality.canSell ? 'front' : 'none';
    }

    // The price against the galactic norm (the goods base price): {pct, tone, strong} or null. A price at least 10 % off the norm
    // is 'good' when it helps the player (cheap to buy, dear to sell) and 'bad' when it works against; 25 % and more is strong.
    function normBand(price, base, side) {
        if (!(base > 0) || !(price >= 0)) return null;
        const pct = Math.round((price - base) / base * 100);
        const help = side === 'sell' ? pct : -pct;
        return { pct: pct, tone: Math.abs(pct) < 10 ? 'norm' : (help > 0 ? 'good' : 'bad'), strong: Math.abs(pct) >= 25 };
    }

    function supplyDir(stock, s0, trend) {
        if (typeof trend === 'number' && Number.isFinite(trend)) return trend > 0 ? 'up' : (trend < 0 ? 'down' : 'flat');
        if (stock < 0.8 * s0) return 'up';
        if (stock > 1.2 * s0) return 'down';
        return 'flat';
    }

    function portraitMood(base, event, ms, talking) {
        if (talking) return 1;
        if (event && ms >= 0 && ms < MOOD_EVENT_MS) {
            if (event === 'deal' || event === 'win') return 2;
            if (event === 'fail' || event === 'insult') return 3;
            if (event === 'none') return 0;
        }
        if (base >= 0.4) return 2;
        if (base <= -0.4) return 3;
        return 0;
    }

    function rowsFor(world, dock, room, filter) {
        const m = ST.economy.market(world, dock);
        if (!m) return [];
        const ids = m.order && m.order.length ? m.order : ST.goods.LIST.map((g) => g.id);
        const out = [];
        ids.forEach((id) => {
            const g = m.goods ? m.goods[id] : null;
            const def = ST.goods.get(id);
            if (!g || !def || (filter && filter !== 'all' && def.cat !== filter)) return;
            const legality = ST.economy.legality(world, dock, id);
            const entry = world.player.cargo[id];
            const total = entry ? entry.qty : 0;
            const qty = entry ? Math.min(total, ST.player && ST.player.cargoQty ? ST.player.cargoQty(world, id) : total) : 0;
            const marked = total - qty;
            const rowRoom = roomOf(legality);
            if (rowRoom !== room && total <= 0) return;
            out.push({
                id: id, cat: def.cat, buy: g.buy, sell: g.sell, stock: g.stock, eq: g.s0, dir: supplyDir(g.stock, g.s0, g.trend),
                legality: legality, room: rowRoom, qty: qty, marked: marked, cost: entry && entry.qty > 0 ? Math.round(entry.cost * qty / entry.qty) : 0, hot: entry ? entry.hot || 0 : 0,
                specialty: g.specialty || null
            });
        });
        return out;
    }

    function sameKeys(a, b) {
        return a.length === b.length && a.every((v, i) => v === b[i]);
    }

    // ---- screen ----

    function create(ctx) {
        const el = ctx.el;
        const kit = ctx.kit;
        const t = ctx.t;
        const fill = ctx.fill;
        const fmt = ctx.fmt;

        let room = 'front';
        let filter = 'all';
        let selected = null;
        let qty = 1;
        let rows = [];
        let rowKeys = [];
        let gridKey = '';
        let npc = null;
        let ownerKey = null;
        let shown = false;
        let clock = 0;
        let moodEvent = null;
        let lastMood = -1;
        let portraitDirty = true;
        let unsubArt = null;
        let speech = { full: '', shown: 0, talkUntil: 0 };
        const cards = new Map();
        const allCards = new Map();
        const tradeIcons = new Map();
        const filterTabs = {};
        const preferSide = new Map();
        let roomBtn = null;
        let roomBtnLabel = null;
        let fitRaf = 0;

        const portrait = el('canvas', { className: 'stt-market__portrait', attrs: { width: PORTRAIT_W, height: PORTRAIT_H, 'aria-hidden': 'true' } });
        const nameEl = el('h2', { className: 'stt-h2 stt-market__npc' });
        const kindEl = el('p', { className: 'stt-market__npc-meta' });
        const sayText = el('span', { className: 'stt-market__say', attrs: { 'aria-hidden': 'true' } });
        const sayFull = el('span', { className: 'stt-market__sr' });
        const bubble = el('div', {
            className: 'stt-bubble stt-market__bubble', attrs: { 'aria-live': 'polite' }, signal: ctx.signal,
            on: { click: () => completeSpeech() }
        }, [sayText, sayFull]);
        const merchant = el('aside', { className: 'stt-market__merchant', attrs: { 'aria-label': t('startrader.market.merchant') } }, [
            el('div', { className: 'stt-market__bust' }, portrait), nameEl, kindEl, bubble
        ]);
        const filterHost = el('div', { className: 'stt-market__filter' });
        const roomHost = el('div', { className: 'stt-market__room' });
        const bar = el('header', { className: 'stt-market__bar' }, [filterHost, roomHost]);
        const grid = el('div', { className: 'stt-grid stt-market__grid stt-scroll', attrs: { role: 'listbox', 'aria-label': t('startrader.market.goodsList') } });
        const deals = ST.screens.marketDeals.create(ctx, { world: () => ctx.world(), dock: () => ctx.dock(), done: dealDone });
        const main = el('div', { className: 'stt-market__main' }, [bar, deals.root, grid]);

        // The lines show marginal unit prices, never a fictional price history.
        const bookTitle = 'startrader.market.depth';
        const chart = el('canvas', { attrs: { width: 300, height: 92, 'aria-hidden': 'true' } });
        const bookLabel = el('span', { className: 'stt-depth__name', text: t(bookTitle) });
        const route = el('span', { className: 'stt-depth__route' });
        const book = el('button', {
            className: 'stt-depth', attrs: { type: 'button', 'aria-haspopup': 'dialog' },
            on: { click: showBook }
        }, [chart, el('span', { className: 'stt-depth__caption' }, [bookLabel, route])]);
        let bookNow = null;

        function graph(node, data) {
            const c = node.getContext && node.getContext('2d');
            if (!c || !c.lineTo) return;
            const w = node.width, h = node.height, samples = data.points;
            const values = samples.flatMap(p => [p.bid, p.ask]).filter(Number.isFinite);
            const max = Math.max(1, ...values), min = Math.min(max, ...values);
            const scale = (h - 20) / Math.max(1, max - min);
            const x = n => 4 + (w - 8) * (n - 1) / (data.count - 1);
            c.clearRect(0, 0, w, h);
            c.lineWidth = 2;
            c.strokeStyle = '#7394bf44';
            c.beginPath();
            for (let i = 1; i < 5; i++) {
                c.moveTo(i * w / 5, 0); c.lineTo(i * w / 5, h);
                c.moveTo(0, i * h / 5); c.lineTo(w, i * h / 5);
            }
            c.stroke();
            for (const key of ['ask', 'bid']) {
                c.beginPath();
                c.strokeStyle = key === 'ask' ? '#ffc06a' : '#50e6cf';
                c.lineWidth = 4;
                let last = null;
                samples.forEach(p => {
                    if (p[key] === null) return;
                    const y = 10 + (max - p[key]) * scale;
                    if (last !== null) c.lineTo(x(p.n), last);
                    c.lineTo(x(p.n), y);
                    last = y;
                });
                c.stroke();
            }
            c.strokeStyle = '#fff4d8';
            c.lineWidth = 2;
            c.beginPath(); c.moveTo(x(qty), 0); c.lineTo(x(qty), h); c.stroke();
        }

        function showBook() {
            if (!bookNow || !shown) return;
            const info = bookNow;
            const large = el('canvas', { attrs: { width: 820, height: 180, 'aria-hidden': 'true' } });
            graph(large, info);
            const body = el('div', { className: 'stt-orderbook' }, [
                large, el('p', { className: 'stt-orderbook__axis', text: '1 ×   ⟶   ' + fmt.num(info.count) + ' ×' })
            ]);
            for (const side of ['buy', 'sell']) {
                const quote = ST.economy.quote(world(), dock(), selected, qty, side);
                const start = info.points[0][side === 'buy' ? 'ask' : 'bid'];
                const result = quote.ok ? fmt.credits(quote.total) + '  (' + fmt.credits(quote.first) + ' → ' + fmt.credits(quote.last) + ')' :
                    (start ? '1 × ' + fmt.credits(start) : '—');
                body.appendChild(el('div', { className: 'stt-orderbook__row', data: { side } }, [
                    el('b', { text: t('startrader.ui.' + side) + (quote.ok ? ' × ' + qty : '') }), el('span', { text: result })
                ]));
            }
            body.appendChild(el('p', { text: fill('startrader.market.fees', { tax: fmt.pct(info.tax), spread: fmt.pct(info.spread) }) }));
            if (info.best) body.appendChild(el('p', { text: fill('startrader.market.localBid', {
                qty, place: info.best.name, cr: fmt.credits(info.best.revenue), profit: fmt.signed(info.best.margin)
            }) }));
            kit.modal({
                title: t(ST.goods.nameKey(selected)) + ' · ' + t(bookTitle), body,
                actions: [{ value: null, labelKey: 'startrader.ui.close', kind: 'primary' }]
            });
        }

        // trade bar
        const tradeIcon = el('div', { className: 'stt-market__trade-icon' });
        const tradeName = el('h3', { className: 'stt-h2 stt-market__trade-name' });
        const tradeInfo = el('p', { className: 'stt-market__trade-info' });
        const tradeNorm = el('p', { className: 'stt-market__norm stt-num' });
        const tradeBest = el('p', { className: 'stt-market__best' });
        const tradeCheap = el('p', { className: 'stt-market__best stt-market__cheap' });
        const tradeWhy = el('p', { className: 'stt-market__why' });
        const stepper = kit.stepper({ value: 1, min: 1, max: 1, labelKey: 'startrader.market.quantity', onChange: (v) => { qty = v; updateTotals(); } });
        const maxBtn = kit.button({ kind: 'ghost', size: 'sm', labelKey: 'startrader.ui.max', hotkey: 'X', onClick: () => maxQty('buy') });
        const allBtn = kit.button({ kind: 'ghost', size: 'sm', labelKey: 'startrader.ui.all', hotkey: 'A', onClick: () => maxQty('sell') });
        const totalEl = el('span', { className: 'stt-market__total' });
        const buyBtn = kit.button({ kind: 'primary', size: 'md', labelKey: 'startrader.ui.buy', hotkey: 'B', onClick: () => trade('buy') });
        const sellBtn = kit.button({ kind: 'secondary', size: 'md', labelKey: 'startrader.ui.sell', hotkey: 'S', onClick: () => trade('sell') });
        const haggleBtn = kit.button({ kind: 'ghost', size: 'md', labelKey: 'startrader.market.haggle', hotkey: 'H', onClick: () => haggle() });
        const oddsEl = el('span', { className: 'stt-market__odds' });
        oddsEl.hidden = true;
        const noSell = el('p', { className: 'stt-market__nosell', text: t('startrader.market.noSell') });
        const cargoBar = kit.bar({ value: 0, max: 1, tone: 'cargo', showText: true });
        const fuelText = el('span', { className: 'stt-market__fuel-text' });
        const fuelBtn = kit.button({ kind: 'secondary', size: 'sm', labelKey: 'startrader.market.fillUp', onClick: () => refuel() });
        const trade$ = el('section', { className: 'stt-market__trade' }, [
            el('div', { className: 'stt-market__trade-head' }, [tradeIcon, el('div', { className: 'stt-market__trade-text' }, [tradeName, tradeInfo, tradeNorm, tradeBest, tradeCheap, tradeWhy]), book]),
            el('div', { className: 'stt-market__trade-act' }, [
                stepper.root, maxBtn, allBtn, el('span', { className: 'stt-label', text: t('startrader.market.total') }), totalEl, buyBtn, sellBtn, haggleBtn, oddsEl, noSell
            ]),
            el('div', { className: 'stt-market__trade-foot' }, [
                el('div', { className: 'stt-market__cargo' }, [el('span', { className: 'stt-label', text: t('startrader.hub.cargo') }), cargoBar.root]),
                el('div', { className: 'stt-market__fuel' }, [fuelText, fuelBtn])
            ])
        ]);
        const rootEl = el('section', { className: ['stt-screen', 'stt-market'] }, [merchant, main, trade$]);

        // Fades at the edges that have more: the category row scrolls sideways and the goods list downwards, and both say so.
        function updateEdges() {
            const maxL = filterHost.scrollWidth - filterHost.clientWidth;
            filterHost.classList.toggle('stt-is-more-end', maxL > 2 && filterHost.scrollLeft < maxL - 2);
            filterHost.classList.toggle('stt-is-more-start', maxL > 2 && filterHost.scrollLeft > 2);
            grid.classList.toggle('stt-is-more', grid.scrollHeight - grid.clientHeight - grid.scrollTop > 2);
        }
        filterHost.addEventListener('scroll', updateEdges, { passive: true, signal: ctx.signal });
        grid.addEventListener('scroll', updateEdges, { passive: true, signal: ctx.signal });
        if (typeof ResizeObserver === 'function') {
            const edgeWatch = new ResizeObserver(updateEdges);
            edgeWatch.observe(filterHost);
            edgeWatch.observe(grid);
            ctx.signal.addEventListener('abort', () => edgeWatch.disconnect(), { once: true });
        }

        // ---- helpers ----

        const world = () => ctx.world();
        const dock = () => ctx.dock();
        const play = (name) => { if (ctx.sfx) ctx.sfx.play(name); };
        const rowOf = (id) => rows.find((r) => r.id === id) || null;
        // A locked control looks locked but stays clickable: the click explains why (the same text as the keyboard path).
        const lock = (btn, off) => {
            btn.disabled = false;
            btn.classList.toggle('stt-is-disabled', !!off);
            if (off) btn.setAttribute('aria-disabled', 'true');
            else btn.removeAttribute('aria-disabled');
        };

        function say(situation, params) {
            const ref = npc ? ST.npc.line(npc, situation, params) : null;
            const full = ref ? String(ctx.text(ref)).slice(0, SPEECH_MAX) : '';
            speech = { full: full, shown: ctx.reduced() ? full.length : 0, talkUntil: ctx.reduced() && full ? clock + REDUCED_TALK_MS : 0 };
            sayFull.textContent = full;
            sayText.textContent = full.slice(0, speech.shown);
        }

        function completeSpeech() {
            speech.shown = speech.full.length;
            sayText.textContent = speech.full;
        }

        function setEvent(type) {
            moodEvent = { type: type, at: clock };
        }

        function talking() {
            return speech.shown < speech.full.length || clock < speech.talkUntil;
        }

        function currentMood() {
            const w = world();
            const d = dock();
            const base = w && d ? ST.npc.mood(w, d.id) : 0;
            return portraitMood(base, moodEvent ? moodEvent.type : null, moodEvent ? clock - moodEvent.at : -1, talking());
        }

        function drawFallbackBust(c2d, mood) {
            c2d.save();
            const tones = ['#7d93a8', '#d0763a', '#7cc46a', '#e05a43'];
            c2d.fillStyle = tones[mood] || tones[0];
            c2d.beginPath();
            c2d.arc(PORTRAIT_W / 2, PORTRAIT_H * 0.36, PORTRAIT_W * 0.22, 0, Math.PI * 2);
            c2d.fill();
            c2d.beginPath();
            c2d.ellipse(PORTRAIT_W / 2, PORTRAIT_H * 0.98, PORTRAIT_W * 0.42, PORTRAIT_H * 0.4, 0, Math.PI, 0);
            c2d.fill();
            c2d.restore();
        }

        function drawPortrait(mood) {
            const c2d = portrait.getContext ? portrait.getContext('2d') : null;
            if (!c2d) return;
            c2d.clearRect(0, 0, PORTRAIT_W, PORTRAIT_H);
            let ok = false;
            try {
                ok = !!(npc && ctx.portraits && ctx.portraits.draw(c2d, npc.char, mood, PORTRAIT_W / 2, PORTRAIT_H - 8, PORTRAIT_H - 16));
            } catch (e) {
                ok = false;
            }
            if (!ok) drawFallbackBust(c2d, mood);
            lastMood = mood;
            portraitDirty = false;
        }

        // ---- limits and totals ----

        function limits() {
            const w = world();
            const d = dock();
            const row = rowOf(selected);
            if (!w || !d || !row) return { maxBuy: 0, maxSell: 0, canBuy: false, canSell: false, row: row };
            const here = row.room === room;
            const canBuy = !!row.legality.canBuy && here;
            const canSell = !!row.legality.canSell && here;
            let maxBuy = 0;
            if (canBuy) {
                const limit = Math.min(Math.floor(row.stock), ST.ships.cargoFree(w.player, w));
                maxBuy = ST.kit.maxAffordable((q) => {
                    const r = ST.economy.quote(w, d, row.id, q, 'buy');
                    return r && Number.isFinite(r.total) && (r.ok || r.reason === 'no_credits') ? r.total : Infinity;
                }, limit, w.player.credits);
            }
            let maxSell = 0;
            if (canSell) {
                const sq = ST.economy.quote(w, d, row.id, 1, 'sell');
                maxSell = Math.max(0, Math.floor((sq && sq.max) || 0));
            }
            return { maxBuy: maxBuy, maxSell: maxSell, canBuy: canBuy, canSell: canSell, row: row };
        }

        // The active side: the one the player last used on this good (Buy, Sell, Max buy, Sell all) while it still works,
        // otherwise buying, or selling when only that is possible. The quantity stepper follows it.
        function sideNow(l) {
            const pref = l.row ? preferSide.get(l.row.id) : null;
            if (pref === 'sell' && l.maxSell > 0) return 'sell';
            if (pref === 'buy' && l.maxBuy > 0) return 'buy';
            return l.maxBuy === 0 && l.maxSell > 0 ? 'sell' : 'buy';
        }

        function useSide(side) {
            if (!selected || preferSide.get(selected) === side) return;
            preferSide.set(selected, side);
            updateTrade();
        }

        function setQty(v) {
            const n = Math.max(1, Math.floor(v) || 1);
            qty = n;
            stepper.set(n);
            qty = stepper.get();
            updateTotals();
        }

        function updateTotals() {
            const w = world();
            const d = dock();
            const l = limits();
            if (!w || !d || !l.row) {
                totalEl.textContent = '';
                book.hidden = true;
                return;
            }
            const q = ST.economy.quote(w, d, l.row.id, qty, sideNow(l));
            totalEl.replaceChildren(kit.creditsEl(q && Number.isFinite(q.total) ? q.total : 0));
            bookNow = ST.economy.depth && ST.economy.depth(w, d, l.row.id, qty);
            book.hidden = !bookNow;
            if (!bookNow) return;
            graph(chart, bookNow);
            const best = bookNow.best;
            route.dataset.loss = best && best.margin < 0 ? 'yes' : 'no';
            route.textContent = best ? '↗ ' + best.name + '  ' + fmt.signed(best.margin) + ' cr' :
                fill('startrader.market.priceShort', { buy: l.row.buy, sell: l.row.sell });
        }

        // ---- cards ----

        function levelOf(r) {
            return r.stock < 0.5 * r.eq ? 'low' : (r.stock > 1.5 * r.eq ? 'high' : 'mid');
        }

        // The best remembered price at another port (what the player has seen; the Trade Computer adds whole systems on arrival).
        function bestFor(id, side) {
            const w = world();
            const d = dock();
            if (!w) return null;
            const list = ST.economy.bestKnown(w, id, side || 'sell') || [];
            return list.find((e) => !d || e.dockId !== d.id) || null;
        }

        // The age of a remembered price; prices older than the stale limit are marked as old.
        function agoOld(b, w) {
            return fmt.ago(b.day, w.day) + (b.stale ? ' · ' + t('startrader.market.oldPrice') : '');
        }

        function placeName(b) {
            const pl = b ? ST.galaxy.dock(world().seed, b.dockId) : null;
            return pl ? pl.name : '';
        }

        // The margin per unit when the good is bought here and sold at the best remembered port; null below 10 % of the price here.
        function marginOf(r) {
            if (r.qty > 0 || !r.legality || !r.legality.canBuy || r.buy <= 0) return null;
            const b = bestFor(r.id, 'sell');
            if (!b || b.stale || b.price - r.buy < 0.1 * r.buy) return null;
            return { margin: b.price - r.buy, best: b };
        }

        function baseOf(id) {
            const g = ST.goods.get(id);
            return g && g.base > 0 ? g.base : 0;
        }

        function makeCard(r) {
            const trend = el('i', { className: 'stt-trend' });
            const prices = el('span', { className: 'stt-good__prices stt-num' });
            const norm = el('span', { className: 'stt-good__norm stt-num' });
            const stock = kit.bar({ value: r.stock, max: Math.max(1, 2 * r.eq), tone: 'stock' });
            const hold = el('span', { className: 'stt-good__hold stt-num' });
            const hint = el('span', { className: 'stt-good__hint stt-num' });
            const badges = el('span', { className: 'stt-good__badges' });
            const spec = el('span', { className: 'stt-card__meta stt-good__spec' });
            const best = el('i', { className: 'stt-good__best', text: '◆', attrs: { 'aria-hidden': 'true' } });
            const title = el('span', { className: 'stt-card__title', text: t(ST.goods.nameKey(r.id)) });
            const btn = el('button', {
                className: ['stt-card', 'stt-good'], data: { id: r.id }, attrs: { type: 'button', role: 'option', tabindex: -1 }, signal: ctx.signal,
                on: { click: () => select(r.id, false), dblclick: () => { select(r.id, false); trade(sideNow(limits())); } }
            }, [
                el('span', { className: 'stt-good__icon' }, [kit.goodsIcon(r.id, 72), best]),
                el('span', { className: 'stt-good__body' }, [
                    el('span', { className: 'stt-good__head' }, [title, trend]),
                    spec, el('span', { className: 'stt-good__priceline' }, [prices, norm]), stock.root, el('span', { className: 'stt-good__foot' }, [hold, hint]), badges
                ])
            ]);
            const card = { id: r.id, btn: btn, title: title, trend: trend, prices: prices, norm: norm, stock: stock, hold: hold, hint: hint, badges: badges, spec: spec, best: best };
            updateCard(card, r);
            return card;
        }

        function reservedNote(r) {
            return r.marked > 0 ? fill('startrader.market.reserved', { n: r.marked }) : '';
        }

        function updateCard(c, r) {
            c.trend.dataset.dir = r.dir;
            c.prices.textContent = fill('startrader.market.priceShort', { buy: fmt.num(r.buy), sell: fmt.num(r.sell) });
            const nb = r.qty > 0 || (r.legality && r.legality.canBuy) ? normBand(r.qty > 0 ? r.sell : r.buy, baseOf(r.id), r.qty > 0 ? 'sell' : 'buy') : null;
            c.norm.hidden = !nb;
            if (nb) {
                c.norm.textContent = fill('startrader.fmt.pct', { n: fmt.signed(nb.pct) });
                c.norm.title = fill('startrader.market.normTip', { base: { cr: baseOf(r.id) } });
                c.norm.dataset.tone = nb.tone;
                c.norm.dataset.strong = nb.strong ? '1' : '0';
            }
            c.stock.set(r.stock, Math.max(1, 2 * r.eq));
            c.stock.root.dataset.level = levelOf(r);
            c.spec.textContent = r.specialty && r.specialty.localName ? r.specialty.localName : '';
            const reserved = reservedNote(r);
            if (r.qty > 0) {
                const avg = Math.round(r.cost / r.qty);
                const profit = (r.sell - avg) * r.qty;
                // quantity and average price stay together: a break may fall between the parts, never inside one number
                const nb = String.fromCodePoint(0xa0);
                c.hold.textContent = fill('startrader.market.hold', { qty: r.qty, avg: avg }).replace(/ /g, nb) + (reserved ? ' · ' + reserved : '');
                c.hint.textContent = fmt.signed(profit);
                c.hint.dataset.tone = profit >= 0 ? 'good' : 'bad';
                c.hint.title = '';
            } else {
                c.hold.textContent = reserved;
                const m = marginOf(r);
                c.hint.textContent = m ? fmt.signed(m.margin) + ' ' + String.fromCodePoint(0x25c6) : '';
                c.hint.title = m ? fill('startrader.market.marginTip', { place: placeName(m.best), ago: fmt.ago(m.best.day, world().day) }) : '';
                if (m) c.hint.dataset.tone = 'good';
                else delete c.hint.dataset.tone;
            }
            const kids = [];
            const state = r.legality ? r.legality.state : 'legal';
            if (state && state !== 'legal') kids.push(kit.badge(t('startrader.legal.' + state), state === 'illegal' || state === 'embargo' ? 'bad' : 'amber'));
            if (r.hot > 0) kids.push(kit.badge(t('startrader.market.hot'), 'bad'));
            c.badges.replaceChildren.apply(c.badges, kids);
            const b = bestFor(r.id, 'sell');
            c.best.hidden = !(b && b.price >= r.buy * 1.25);
            c.btn.classList.toggle('stt-is-held', r.qty > 0);
            c.btn.classList.toggle('stt-is-off', r.room !== room);
        }

        // A goods name wraps only between words; a single word that is still too wide for its card gets a smaller size.
        function fitTitles() {
            fitRaf = 0;
            if (!shown) return;
            cards.forEach((c) => {
                const node = c.title;
                node.style.removeProperty('font-size');
                let px = 14;
                for (let guard = 0; guard < 8 && px > 8 && node.scrollWidth > node.clientWidth + 0.5; guard++) {
                    px -= 1;
                    node.style.setProperty('font-size', px + 'px');
                }
            });
        }

        function scheduleFit() {
            if (fitRaf || !shown || typeof root.requestAnimationFrame !== 'function') return;
            fitRaf = root.requestAnimationFrame(fitTitles);
        }

        function paintSelection() {
            cards.forEach((c, id) => {
                const on = id === selected;
                c.btn.setAttribute('aria-selected', on ? 'true' : 'false');
                c.btn.classList.toggle('stt-is-selected', on);
                c.btn.tabIndex = on ? 0 : -1;
            });
        }

        function buildGrid(force) {
            const w = world();
            const d = dock();
            if (!w || !d) return;
            rows = rowsFor(w, d, room, filter);
            const keys = rows.map((r) => r.id);
            const key = d.id + '|' + room + '|' + filter;
            if (force || key !== gridKey || !sameKeys(keys, rowKeys)) {
                gridKey = key;
                rowKeys = keys;
                cards.clear();
                const nodes = rows.map((r) => {
                    let c = allCards.get(r.id);
                    if (!c) {
                        c = makeCard(r);
                        allCards.set(r.id, c);
                    }
                    cards.set(r.id, c);
                    return c.btn;
                });
                if (!nodes.length) nodes.push(el('p', { className: 'stt-empty', text: t('startrader.market.empty') }));
                grid.replaceChildren.apply(grid, nodes);
            }
            rows.forEach((r) => updateCard(cards.get(r.id), r));
            scheduleFit();
            if (!selected || !rowOf(selected)) selected = rows.length ? rows[0].id : null;
            paintSelection();
            updateEdges();
        }

        function select(id, focus) {
            if (!rowOf(id)) return;
            selected = id;
            paintSelection();
            qty = 1;
            preferSide.delete(id);
            updateTrade();
            if (focus) cards.get(id).btn.focus();
        }

        // ---- trade bar ----

        function updateTrade() {
            const w = world();
            const d = dock();
            if (!w || !d) return;
            const l = limits();
            const r = l.row;
            if (r) {
                let ic = tradeIcons.get(r.id);
                if (!ic) {
                    ic = kit.goodsIcon(r.id, 48);
                    tradeIcons.set(r.id, ic);
                }
                if (tradeIcon.firstChild !== ic) tradeIcon.replaceChildren(ic);
            } else {
                tradeIcon.replaceChildren();
            }
            tradeName.textContent = r ? t(ST.goods.nameKey(r.id)) : '';
            if (r) {
                const avg = r.qty > 0 ? Math.round(r.cost / r.qty) : 0;
                const parts = [fill('startrader.market.priceLong', { buy: fmt.num(r.buy), sell: fmt.num(r.sell) })];
                parts.push(r.qty > 0 ? fill('startrader.market.hold', { qty: r.qty, avg: avg }) : fill('startrader.market.stock', { n: fmt.num(Math.floor(r.stock)) }));
                if (r.marked > 0) parts.push(reservedNote(r));
                tradeInfo.textContent = parts.join(' · ');
                const side = sideNow(l);
                const nb = normBand(side === 'sell' ? r.sell : r.buy, baseOf(r.id), side);
                const nk = !nb ? '' : (nb.tone === 'norm' ? 'normAbout' : (side === 'sell' ? (nb.pct > 0 ? 'normSellAbove' : 'normSellBelow') : (nb.pct < 0 ? 'normCheaper' : 'normDearer')));
                tradeNorm.textContent = nk ? fill('startrader.market.' + nk, { base: { cr: baseOf(r.id) }, pct: Math.abs(nb.pct) }) : '';
                tradeNorm.hidden = !nk;
                if (nk) tradeNorm.dataset.tone = nb.tone;
                const b = bestFor(r.id, 'sell');
                tradeBest.textContent = b ? fill('startrader.market.bestSell', { cr: { cr: b.price }, place: placeName(b), ago: agoOld(b, w) }) : '';
                const c = l.canBuy ? bestFor(r.id, 'buy') : null;
                const cheaper = c && c.price < r.buy;
                tradeCheap.textContent = cheaper ? fill('startrader.market.cheapest', { cr: { cr: c.price }, place: placeName(c), ago: agoOld(c, w) }) : '';
                tradeCheap.hidden = !cheaper;
            } else {
                tradeInfo.textContent = '';
                tradeNorm.textContent = '';
                tradeNorm.hidden = true;
                tradeBest.textContent = '';
                tradeCheap.textContent = '';
                tradeCheap.hidden = true;
            }
            const stepMax = Math.max(sideNow(l) === 'sell' ? l.maxSell : l.maxBuy, 1);
            stepper.setMax(stepMax);
            qty = Math.min(Math.max(1, qty), stepMax);
            stepper.set(qty);
            lock(buyBtn, l.maxBuy === 0);
            lock(sellBtn, l.maxSell === 0);
            lock(maxBtn, l.maxBuy === 0);
            lock(allBtn, l.maxSell === 0);
            const rec = w.merchants && w.merchants[d.id];
            const haggled = rec && rec.haggled && (rec.haggledDay === undefined || rec.haggledDay === Math.floor(w.day)) ? rec.haggled[selected] : undefined;
            lock(haggleBtn, !r || haggled !== undefined || !(l.canBuy || l.canSell));
            const odds = r && haggled === undefined && (l.canBuy || l.canSell) && ST.economy.haggleOdds ? ST.economy.haggleOdds(w, d, selected) : null;
            oddsEl.hidden = !odds;
            oddsEl.textContent = odds ? fill('startrader.market.haggle_odds', { odds: t(ODDS_KEYS[odds.word]) }) : '';
            noSell.hidden = !(r && r.qty > 0 && !l.canSell);
            const why = r && l.maxBuy === 0 ? buyReason(l) : null;
            tradeWhy.textContent = why ? reasonString(why) : '';
            tradeWhy.hidden = !why;
            updateTotals();
            updateFuel();
        }

        function updateFuel() {
            const w = world();
            const d = dock();
            if (!w || !d) return;
            const stats = ST.ships.stats(w.player.ship);
            const price = ST.economy.fuelPrice(w, d);
            cargoBar.set(ST.ships.cargoUsed(w.player, w), stats.cargo);
            fuelText.textContent = fill('startrader.market.fuel', { have: fmt.num(w.player.ship.fuel, 1), cap: fmt.num(stats.fuel, 1), price: fmt.num(price) });
            lock(fuelBtn, w.player.ship.fuel >= stats.fuel - 1e-6 || w.player.credits < price);
        }

        // ---- actions ----

        function reasonString(reason) {
            const g = ST.screensG;
            const key = 'startrader.reason.' + (reason || 'generic');
            return g && typeof g.reasonText === 'function' ? g.reasonText(ctx, reason, {}) : (t(key) === key ? t('startrader.reason.generic') : t(key));
        }

        function reasonToast(reason) {
            ctx.kit.toast(reasonString(reason), 'warn');
        }

        function keyToast(key) {
            ctx.kit.toast({ key: key, params: {} }, 'warn');
        }

        // Why nothing can be bought of the selected good (null when something can): the same reasons the trade itself gives.
        function buyReason(l) {
            const w = world();
            const d = dock();
            const r = l.row;
            if (!w || !d || !r) return null;
            if (!l.canBuy) {
                const why = r.legality ? r.legality.reason : null;
                return why && why !== 'no_demand' ? why : (r.room !== room ? 'illegal' : 'tech');
            }
            const q = ST.economy.quote(w, d, r.id, 1, 'buy');
            return q && !q.ok ? q.reason : null;
        }

        function sellReason(l) {
            const w = world();
            const d = dock();
            const r = l.row;
            if (!w || !d || !r) return null;
            const q = ST.economy.quote(w, d, r.id, 1, 'sell');
            if (q && !q.ok) return q.reason;
            return !l.canSell ? 'no_demand' : null;
        }

        // Max and All: a locked one says why instead of doing nothing.
        function maxQty(side) {
            useSide(side);
            const l = limits();
            const n = side === 'buy' ? l.maxBuy : l.maxSell;
            if (n > 0) {
                setQty(n);
                return;
            }
            if (!l.row) return;
            play('error');
            reasonToast(side === 'buy' ? buyReason(l) : sellReason(l));
        }

        // The trade journal: one captain's log line per trade, and after a sale a toast with the realised gain; the gain also
        // adds to the result of the current trip (cleared when the ship launches).
        function journal(w, row, r, side) {
            const gain = Math.round(r.profit) || 0;
            const gainRef = { key: 'startrader.fmt.credits', params: { n: fmt.signed(gain) } };
            if (typeof ST.player.logTrade === 'function') ST.player.logTrade(w, side, row.id, r.qty, r.total, side === 'sell' ? gainRef : '');
            if (side !== 'sell') return;
            if (typeof ST.player.addTripGain === 'function') ST.player.addTripGain(w, gain);
            ctx.kit.toast({ key: 'startrader.market.sold', params: { qty: { qty: r.qty }, good: { commodity: row.id }, gain: gainRef } }, gain < 0 ? 'bad' : 'good');
        }

        // After a sale the crew gets what it is owed, as long as some money for the way stays in the till.
        function payCrew(w, paid = ST.crew.settle(w, ST.crew.K.KEEP).paid) {
            if (paid > 0) ctx.kit.toast({ key: 'startrader.crew.done.paid', params: { cr: { cr: paid } } }, 'info');
        }

        // A deal of the strip: the goods in question are shown below, and the merchant answers as after any other trade.
        function dealDone(row, action, result) {
            if (rowOf(row.commodity)) {
                select(row.commodity, false);
                const card = cards.get(row.commodity);
                if (card && card.btn.scrollIntoView) card.btn.scrollIntoView({ block: 'nearest' });
            }
            if (action === 'buy' || action === 'sell') {
                if (action === 'sell') payCrew(world(), result && result.wagesPaid);
                say(action + '_ok');
                setEvent('deal');
            }
            ctx.actions.commit('trade');
        }

        function trade(side) {
            const w = world();
            const d = dock();
            const row = rowOf(selected);
            if (!w || !d || !row) return;
            useSide(side);
            const hotBefore = row.hot;
            const r = ST.economy.trade(w, d, row.id, qty, side);
            if (r && r.ok) {
                journal(w, row, r, side);
                if (side === 'sell') payCrew(w);
                play(side === 'buy' ? 'buy' : 'sell');
                say(side === 'sell' && hotBefore > 0 ? 'hot_goods' : side + '_ok');
                setEvent('deal');
                ctx.actions.commit('trade');
            } else {
                play('error');
                if (r && SPEECH_FAIL.indexOf(r.reason) >= 0) say(r.reason);
                setEvent('fail');
                reasonToast(r && r.reason);
            }
        }

        function haggle() {
            const w = world();
            const d = dock();
            if (!w || !d || !selected) return;
            const l = limits();
            if (!l.canBuy && !l.canSell) {
                play('error');
                reasonToast(buyReason(l) || 'illegal');
                return;
            }
            const h = ST.economy.haggle(w, d, selected);
            if (!h || !h.ok || !h.outcome) {
                play('error');
                if (h && h.reason === 'done') keyToast('startrader.market.haggleDone');
                else reasonToast(h && h.reason);
                return;
            }
            say('haggle_' + h.outcome);
            setEvent(h.outcome === 'better' ? 'win' : (h.outcome === 'insult' ? 'insult' : 'none'));
            play(h.outcome === 'better' ? 'sell' : (h.outcome === 'insult' ? 'error' : 'click'));
            ctx.actions.commit('haggle');
        }

        function refuel() {
            const w = world();
            const d = dock();
            if (!w || !d) return;
            const stats = ST.ships.stats(w.player.ship);
            if (w.player.ship.fuel >= stats.fuel - 1e-6) {
                play('error');
                keyToast('startrader.market.tankFull');
                return;
            }
            const r = ST.player.refuel(w, d, stats.fuel - w.player.ship.fuel);
            if (r && r.units > 0) {
                ctx.kit.toast({ key: 'startrader.market.refuelled', params: { n: r.units, cr: { cr: r.paid } } }, 'good');
                ctx.actions.commit('fuel');
            } else {
                play('error');
                reasonToast((r && r.reason) || 'no_credits');
            }
        }

        function buildFilter() {
            // under rough rule illegal goods trade at the front counter, so the category shows there too
            const withIllegal = room === 'back' || rowsFor(world(), dock(), 'front', 'illegal').some((r) => r.room === 'front');
            const cats = withIllegal ? FRONT_CATS.concat(['illegal']) : FRONT_CATS;
            const tabKey = room + (withIllegal ? '+i' : '');
            if (cats.indexOf(filter) < 0) filter = 'all';
            let w = filterTabs[tabKey];
            if (!w) {
                const items = [{ id: 'all', labelKey: 'startrader.market.filter.all' }].concat(cats.map((c) => ({
                    id: c, labelKey: ST.goods.catKey ? ST.goods.catKey(c) : 'startrader.goods.cat.' + c
                })));
                w = kit.tabs({ items: items, value: filter, onChange: (id) => { filter = id; buildGrid(false); updateTrade(); } });
                filterTabs[tabKey] = w;
            }
            w.set(filter);
            if (filterHost.firstChild !== w.root) filterHost.replaceChildren(w.root);
            updateEdges();
        }

        function applyRoom() {
            const d = dock();
            const hasBack = !!(d && d.services && d.services.blackMarket);
            roomHost.hidden = !hasBack;
            if (!roomBtn) {
                roomBtn = kit.button({ kind: 'secondary', size: 'sm', labelKey: 'startrader.market.backRoom', hotkey: 'R', onClick: () => toggleRoom() });
                roomBtnLabel = roomBtn.querySelector('.stt-btn__label');
                roomHost.replaceChildren(roomBtn);
            }
            if (roomBtnLabel) roomBtnLabel.textContent = t(room === 'back' ? 'startrader.market.frontRoom' : 'startrader.market.backRoom');
            rootEl.classList.toggle('stt-market--back', room === 'back');
            rootEl.dataset.room = room;
        }

        function toggleRoom() {
            const d = dock();
            if (!d || !d.services || !d.services.blackMarket) return;
            room = room === 'front' ? 'back' : 'front';
            selected = null;
            preferSide.clear();
            filter = 'all';
            applyRoom();
            buildFilter();
            buildGrid(true);
            if (room === 'back') say('black_market');
            updateTrade();
        }

        function npcInfo() {
            nameEl.textContent = npc ? npc.name : '';
            const sp = npc && ST.species.BY_ID[npc.species] ? t(ST.species.BY_ID[npc.species].nameKey) : '';
            kindEl.textContent = npc ? [sp, t('startrader.temper.' + npc.temper)].filter(Boolean).join(' · ') : '';
        }

        // ---- screen api ----

        function show(params) {
            const p = params || {};
            const w = world();
            const d = dock();
            shown = true;
            if (!w || !d) {
                grid.replaceChildren(el('p', { className: 'stt-empty', text: t('startrader.market.empty') }));
                return;
            }
            ST.economy.remember(w, d);
            npc = ST.npc.merchant(w.seed, d);
            ownerKey = d.clan || ST.diplomacy.ownerKey(w.seed, ST.world.diplo(w), w.loc.s);
            room = p.room === 'back' && d.services && d.services.blackMarket ? 'back' : 'front';
            filter = 'all';
            selected = p.commodity || null;
            preferSide.clear();
            qty = 1;
            gridKey = '';
            moodEvent = null;
            npcInfo();
            applyRoom();
            buildFilter();
            buildGrid(true);
            if (p.commodity && rowOf(p.commodity)) selected = p.commodity;
            paintSelection();
            updateTrade();
            deals.refresh();
            const law = ownerKey ? ST.law.status(w, ownerKey) : null;
            const cold = (law && (law.state === 'wanted' || law.state === 'fugitive')) || ST.npc.mood(w, d.id) <= -0.4;
            say(cold ? 'greet_cold' : 'greet');
            portraitDirty = true;
            drawPortrait(currentMood());
            if (unsubArt) unsubArt();
            unsubArt = ctx.art && ctx.art.onChange ? ctx.art.onChange(() => { portraitDirty = true; }) : null;
        }

        function hide() {
            shown = false;
            if (fitRaf && typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(fitRaf);
            fitRaf = 0;
            if (unsubArt) {
                unsubArt();
                unsubArt = null;
            }
        }

        function refresh() {
            if (!shown || !world() || !dock()) return;
            buildGrid(false);
            updateTrade();
            deals.refresh();
            drawPortrait(currentMood());
        }

        function frame(dt) {
            if (!shown) return;
            clock += dt * 1000;
            if (speech.shown < speech.full.length) {
                const next = Math.min(speech.full.length, speech.shown + dt * SPEECH_CPS);
                if (Math.floor(next) !== Math.floor(speech.shown)) sayText.textContent = speech.full.slice(0, Math.floor(next));
                speech.shown = next;
            }
            const mood = currentMood();
            if (portraitDirty || mood !== lastMood) drawPortrait(mood);
        }

        function columns() {
            const first = grid.firstElementChild;
            if (!first) return 1;
            let n = 0;
            const top = first.offsetTop;
            for (let c = grid.firstElementChild; c && c.offsetTop === top; c = c.nextElementSibling) n += 1;
            return Math.max(1, n);
        }

        function move(delta) {
            if (!rows.length) return;
            const i = Math.max(0, rows.findIndex((r) => r.id === selected));
            const j = Math.max(0, Math.min(rows.length - 1, i + delta));
            select(rows[j].id, true);
        }

        function key(ev) {
            const k = ev.key;
            if (k === 'ArrowLeft') move(-1);
            else if (k === 'ArrowRight') move(1);
            else if (k === 'ArrowUp') move(-columns());
            else if (k === 'ArrowDown') move(columns());
            else if (k === '+' || k === '=') setQty(qty + (ev.shiftKey ? 10 : 1));
            else if (k === '-' || k === '_') setQty(qty - (ev.shiftKey ? 10 : 1));
            else if (k === 'b' || k === 'B') trade('buy');
            else if (k === 's' || k === 'S') trade('sell');
            else if (k === 'h' || k === 'H') haggle();
            else if (k === 'x' || k === 'X') maxQty('buy');
            else if (k === 'a' || k === 'A') maxQty('sell');
            else if (k === 'r' || k === 'R') toggleRoom();
            else return false;
            return true;
        }

        function dispose() {
            hide();
            cards.clear();
            allCards.clear();
            tradeIcons.clear();
            rootEl.remove();
        }

        return { root: rootEl, show: show, hide: hide, refresh: refresh, key: key, frame: frame, resize: () => { portraitDirty = true; scheduleFit(); updateEdges(); }, dispose: dispose };
    }

    ST.screens.market = { create: create, roomOf: roomOf, rowsFor: rowsFor, portraitMood: portraitMood, supplyDir: supplyDir, normBand: normBand, SITUATIONS: SITUATIONS };
})(typeof window !== 'undefined' ? window : globalThis);

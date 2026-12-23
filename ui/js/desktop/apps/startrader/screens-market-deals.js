/* StarTrader screens-market-deals: the strip with the best deals above the market grid: one press buys, sells, sets the course or launches. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const KEY = 'startrader.deals.';
    // After a deal the next offer stands under the same pointer: a double click must not take that one as well.
    const PAUSE_MS = 700;

    // What a press on a row does. 'launch': the goods are aboard and the way is known, so the next step is to take off.
    function actionOf(row) {
        if (row.kind === 'buy') return 'buy';
        if (row.here) return 'sell';
        return row.set || !row.jumps ? 'launch' : 'course';
    }
    const ACT = { buy: 'startrader.ui.buy', sell: 'startrader.ui.sell', course: KEY + 'act.course', launch: 'startrader.hub.launch' };
    const SAY = { buy: KEY + 'take', sell: KEY + 'take_sell', course: KEY + 'take_course', launch: 'startrader.hub.launch' };

    // The tab that helps when there is no deal: a job brings money, the map shows ports further away.
    function wayOut(note) {
        const k = String(note && note.key);
        return /note\.(money|jobs)$/.test(k) ? 'cantina' : 'map';
    }

    // env: { world(), dock(), done(row, action, result) }: done is called after a deal that changed the hold or the course.
    function create(ctx, env) {
        const el = ctx.el;
        const kit = ctx.kit;
        const t = ctx.t;
        const fill = ctx.fill;
        const fmt = ctx.fmt;
        const list = el('div', { className: 'stt-deals__list' });
        const rootEl = el('section', { className: 'stt-deals', attrs: { 'aria-label': t(KEY + 'title') } }, [
            el('span', { className: 'stt-deals__title', text: t(KEY + 'title'), attrs: { 'aria-hidden': 'true' } }), list
        ]);
        let shown = '';
        let lockUntil = 0;

        const now = () => (root.performance && root.performance.now ? root.performance.now() : Date.now());
        const play = (name) => { if (ctx.sfx) ctx.sfx.play(name); };

        // A trip that needs more fuel than the tank holds is no deal until the tank is filled: the price has left money for it.
        function fuelUp(world, dock, missing) {
            if (!(missing > 0)) return;
            const room = ST.ships.stats(world.player.ship).fuel - world.player.ship.fuel;
            const r = ST.player.refuel(world, dock, Math.min(room, Math.ceil(missing * 1.25 * 10) / 10));
            if (r && r.units > 0) kit.toast({ key: 'startrader.market.refuelled', params: { n: r.units, cr: { cr: r.paid } } }, 'good');
            else kit.toast({ key: 'startrader.reason.' + ((r && r.reason) || 'no_credits'), params: {} }, 'warn');
        }

        function press(row) {
            const world = env.world();
            const dock = env.dock();
            if (!world || !dock || now() < lockUntil) return;
            const action = actionOf(row);
            if (action === 'launch') {
                (ctx.hubLaunch || ctx.actions.launch)();
                return;
            }
            const r = ST.deals.take(world, dock, row);
            lockUntil = now() + PAUSE_MS;
            if (!r.ok) {
                play('error');
                kit.toast(r.text, 'warn');
                refresh();
                return;
            }
            play(action === 'course' ? 'click' : 'deal');
            kit.toast(r.text, 'good');
            if (r.course) fuelUp(world, dock, r.refuel);
            env.done(row, action, r);
        }

        function chip(row) {
            const action = actionOf(row);
            const loss = row.profit < 0;
            const gain = (row.estimate ? '≈ ' : '') + (loss ? '−' : '+') + fmt.credits(Math.abs(row.profit));
            const say = ctx.text(row.text) + ' ' + t(SAY[action]) + '.';
            return el('button', {
                className: ['stt-deal', loss && 'stt-is-loss'], data: { act: action, commodity: row.commodity }, attrs: { type: 'button', 'aria-label': say, title: say },
                on: { click: () => press(row) }, signal: ctx.signal
            }, [
                el('span', { className: 'stt-deal__icon' }, kit.goodsIcon(row.commodity, 30)),
                el('span', { className: 'stt-deal__text' }, [
                    el('span', { className: 'stt-deal__what' }, [
                        el('b', { text: fmt.qty(row.qty) + ' t ' + t(ST.goods.nameKey(row.commodity)) }),
                        row.here ? null : el('i', { text: '→', attrs: { 'aria-hidden': 'true' } }), row.here ? null : el('span', { text: row.name })
                    ]),
                    el('span', { className: 'stt-deal__gain stt-num' }, [
                        el('b', { text: gain }), row.here ? null : el('span', { text: row.jumps ? fill(KEY + 'trip', { jumps: row.jumps }) : t(KEY + 'near') })
                    ])
                ]),
                el('span', { className: 'stt-deal__act', text: t(ACT[action]) })
            ]);
        }

        function noteRow(note) {
            const tab = wayOut(note);
            return [
                el('p', { className: 'stt-deals__note', text: ctx.text(note) }),
                kit.button({ kind: 'secondary', size: 'sm', labelKey: 'startrader.hub.tab.' + tab, onClick: () => ctx.actions.tab(tab) })
            ];
        }

        function refresh() {
            const world = env.world();
            const dock = env.dock();
            let best = null;
            try { best = world && dock ? ST.deals.best(world, dock) : null; } catch (e) { best = null; }
            rootEl.hidden = !best || (!best.rows.length && !best.note);
            const key = rootEl.hidden ? '' : JSON.stringify(best);
            if (key === shown) return;
            shown = key;
            const at = rootEl.ownerDocument.activeElement;
            const held = !!at && list.contains(at);
            const nodes = rootEl.hidden ? [] : (best.rows.length ? best.rows.map(chip) : noteRow(best.note));
            list.replaceChildren(...nodes);
            const next = held ? list.querySelector('button') : null;
            if (next) next.focus({ preventScroll: true });
        }

        return { root: rootEl, refresh: refresh };
    }

    ST.screens = ST.screens || {};
    ST.screens.marketDeals = { create: create, actionOf: actionOf, wayOut: wayOut };
})(typeof window !== 'undefined' ? window : globalThis);

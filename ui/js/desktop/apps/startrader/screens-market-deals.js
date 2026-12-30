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
        const planner = el('button', { className: 'stt-deals__title', attrs: { type: 'button' }, on: { click: preview }, signal: ctx.signal },
            [el('span', { text: t(KEY + 'planner') }), el('i', { text: '↗', attrs: { 'aria-hidden': 'true' } })]);
        const rootEl = el('section', { className: 'stt-deals', attrs: { 'aria-label': t(KEY + 'title') } }, [planner, list]);
        let shown = '';
        let lockUntil = 0;

        const now = () => (root.performance && root.performance.now ? root.performance.now() : Date.now());
        const play = (name) => { if (ctx.sfx) ctx.sfx.play(name); };

        const gain = (plan) => (plan.kind === 'buy' ? '≈ ' : '') + '+' + fmt.credits(plan.net);

        function details(world, plan) {
            const buy = plan.kind === 'buy';
            const body = ST.galaxy.body(world.seed, plan.dockId);
            const art = body && body.kind === 'station' ? ST.screens.hub.stationThumb(el, { body: body }, 72)
                : (body && ctx.planetArt && ctx.planetArt.thumb ? ctx.planetArt.thumb(body, 72) : null);
            const trip = plan.jumps ? fill(KEY + 'trip', { jumps: plan.jumps }) : t(KEY + 'near');
            const metric = (key, value) => el('div', {}, [el('span', { text: t(KEY + key) }), el('b', { className: 'stt-num', text: value })]);
            const line = (row) => el('li', {}, [
                kit.goodsIcon(row.commodity, 30),
                el('span', { text: t(ST.goods.nameKey(row.commodity)) }),
                el('b', { className: 'stt-num', text: fmt.qty(row.qty) + ' t' }),
                el('strong', { className: 'stt-num', text: fmt.credits(row.total) })
            ]);
            return [
                el('div', { className: 'stt-freight__port' }, [
                    art, el('div', {}, [
                        el('span', { text: buy ? plan.system + '  /  ' + trip + '  ·  ' + fmt.days(plan.days) : t('startrader.ui.sell') }),
                        el('h3', { text: plan.name }),
                        el('small', { text: buy ? fill(KEY + 'safety', { n: plan.security }) : fill('startrader.hub.security', { n: plan.security, max: 5 }),
                            data: { risk: plan.security <= 2 ? 'high' : 'low' } })
                    ])
                ]),
                el('div', { className: 'stt-freight__head' }, [
                    el('b', { text: t(buy ? 'startrader.ui.buy' : 'startrader.ui.sell') + '  ·  ' + fmt.qty(plan.qty) + ' t' }),
                    el('strong', { className: 'stt-num', text: fmt.credits(buy ? plan.cost : plan.revenue) })
                ]),
                el('ul', { className: 'stt-freight__lines' }, plan.items.map(line)),
                el('div', { className: 'stt-freight__figures' }, [
                    buy ? metric('forecast', '≈ ' + fmt.credits(plan.revenue)) : metric('basis', fmt.credits(plan.cost)),
                    buy && (plan.fuel || plan.wages) ? metric('expenses', '−' + fmt.credits(plan.fuel + plan.wages)) : null,
                    plan.topUp ? metric('topup', fmt.credits(plan.topUp)) : null,
                    plan.wagesPaid ? metric('arrears', '−' + fmt.credits(plan.wagesPaid)) : null,
                    metric('balance', fmt.credits(plan.balance)),
                    metric(buy ? 'net' : 'realized', gain(plan))
                ]),
                el('p', { className: 'stt-freight__note', text: buy ? fill(KEY + 'review', { cr: { cr: plan.cost + plan.topUp }, dock: plan.name }) : t(KEY + 'sell_clean') })
            ];
        }

        async function preview() {
            const world = env.world();
            const dock = env.dock();
            if (!world || !dock || now() < lockUntil) return;
            let options = ST.deals.plans(world, dock);
            if (!options.length) {
                kit.toast({ key: KEY + 'empty', params: {} }, 'info');
                return;
            }
            let plan = options[0];
            const panel = el('div', { attrs: { 'aria-live': 'polite' } });
            const amount = el('strong', { className: 'stt-freight__amount stt-num' });
            const choices = el('div', { className: 'stt-freight__picks' });
            let picks;
            function choose(index) {
                plan = options[index];
                picks.forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
                choices.hidden = !picks.length || (picks.length === 1 && !!plan);
                const box = panel.closest('.stt-modal__box');
                const submit = box && box.querySelector('.stt-modal__actions .stt-btn--primary');
                if (submit) submit.disabled = !plan;
                if (!plan) {
                    amount.textContent = '';
                    panel.replaceChildren(el('p', { className: 'stt-freight__note', text: t(KEY + 'low_budget') }));
                    return;
                }
                const buy = plan.kind === 'buy';
                amount.textContent = t(buy ? 'startrader.ui.buy' : 'startrader.ui.sell') + '  ·  ' +
                    fmt.qty(plan.qty) + ' t  ·  ' + fmt.credits(buy ? plan.cost + plan.topUp : plan.revenue);
                panel.replaceChildren(...details(world, plan));
            }
            const shares = [25, 50, 100];
            const buttons = shares.map((share) => el('button', {
                text: share + '%', attrs: { type: 'button' }, on: { click: () => compare(share) }
            }));
            function compare(share) {
                if (share) options = ST.deals.plans(world, dock, share);
                buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(shares[i] === (share || 100))));
                picks = options.map((p, i) => el('button', {
                    attrs: { type: 'button', title: p.name }, data: { side: p.kind }, on: { click: () => choose(i) }
                }, [
                    el('span', { text: p.kind === 'sell' ? t('startrader.ui.sell') : p.name }),
                    el('b', { className: 'stt-num', text: gain(p) })
                ]));
                choices.replaceChildren(...picks);
                const keep = options.findIndex((p) => plan && p.dockId === plan.dockId && p.kind === 'buy');
                choose(share ? (keep >= 0 ? keep : options.findIndex((p) => p.kind === 'buy')) : 0);
            }
            compare();
            const budget = options.some((p) => p.kind === 'buy') ? el('div', {
                className: 'stt-freight__budget', attrs: { role: 'group', 'aria-label': t(KEY + 'budget') }
            }, [el('span', { text: t(KEY + 'budget') }), ...buttons]) : null;
            const off = ST.propArt && ST.propArt.onChange ? ST.propArt.onChange(() => {
                const body = plan && ST.galaxy.body(world.seed, plan.dockId);
                if (!body || body.kind !== 'station') return;
                const port = panel.querySelector('.stt-freight__port');
                if (!port || port.querySelector('canvas')) return;
                const art = ST.screens.hub.stationThumb(el, { body: body }, 72);
                if (art) port.insertBefore(art, port.firstChild);
            }) : null;
            const ok = await kit.modal({
                titleKey: KEY + 'planner',
                body: el('div', { className: 'stt-freight' }, [
                    amount, budget, choices, panel
                ]),
                actions: [
                    { labelKey: 'startrader.ui.cancel', kind: 'ghost', value: false },
                    { labelKey: KEY + 'confirm', kind: 'primary', value: true }
                ]
            });
            if (off) off();
            if (!ok || !plan || (ctx.signal && ctx.signal.aborted) || world !== env.world()) return;
            const r = ST.deals.execute(world, dock, plan);
            lockUntil = now() + PAUSE_MS;
            play(r.ok ? 'deal' : 'error');
            kit.toast(r.text, r.ok ? 'good' : 'warn');
            if (r.ok) env.done(plan.items[0], plan.kind, r);
            else refresh();
        }

        // A trip that needs more fuel than the tank holds is no deal until the tank is filled: the price has left money for it.
        function fuelUp(world, dock, missing) {
            if (!(missing > 0)) return;
            const room = ST.ships.stats(world.player.ship).fuel - world.player.ship.fuel;
            const r = ST.player.refuel(world, dock, Math.min(room, Math.ceil(missing * 1.25 * 10) / 10));
            if (r && r.units > 0) kit.toast({ key: 'startrader.market.refuelled', params: { n: r.units, cr: { cr: r.paid } } }, 'good');
            else kit.toast({ key: 'startrader.reason.' + ((r && r.reason) || 'no_credits'), params: {} }, 'warn');
        }

        function take(world, dock, row) {
            const r = ST.deals.take(world, dock, row);
            lockUntil = now() + PAUSE_MS;
            if (r.ok) return r;
            play('error');
            kit.toast(r.text, 'warn');
            refresh();
            return null;
        }

        function press(row) {
            const world = env.world();
            const dock = env.dock();
            if (!world || !dock || now() < lockUntil) return;
            const action = actionOf(row);
            if (action === 'launch') {
                if (ctx.hubLaunch) ctx.hubLaunch(false, () => take(world, dock, row));
                else if (take(world, dock, row)) ctx.actions.launch();
                return;
            }
            const r = take(world, dock, row);
            if (!r) return;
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
            // A single deal can qualify when a freight plan cannot. Check on market refresh, not on each coach tick.
            if (ST.guide && ST.guide.flightOn(world)) {
                const first = best && best.rows.length && ST.deals.plans(world, dock)[0];
                planner.dataset.guide = String(!!first && first.kind === best.rows[0].kind);
            }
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

/* StarTrader end screens: game over and victory share one implementation with key art and the career in numbers. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const COUNT_MS = 1500;
    const KINDS = { gameover: true, victory: true };

    // ---- pure model ------------------------------------------------------------------------------------

    function stat(field, value, fmt) {
        return { key: 'startrader.end.stat_' + field, value: value, fmt: fmt };
    }

    function endModel(world, kind) {
        const k = KINDS[kind] ? kind : 'gameover';
        const s = ST.world.summary(world) || {};
        const c = s.stats || {};
        return {
            kind: k,
            art: 'key-' + k,
            titleKey: 'startrader.end.' + k,
            stats: [
                stat('days', Number(s.days) || 0, 'date'),
                stat('netWorth', s.netWorth | 0, 'credits'),
                stat('profit', c.profit | 0, 'credits'),
                stat('trades', c.trades | 0, 'num'),
                stat('jumps', c.jumps | 0, 'num'),
                stat('systems', s.systems | 0, 'num'),
                stat('galaxies', s.galaxies | 0, 'num'),
                stat('kills', c.kills | 0, 'num'),
                stat('bounties', c.bounties | 0, 'num'),
                stat('missions', c.missions | 0, 'num'),
                stat('tradeRank', ST.util.text(s.trade && s.trade.key), 'text'),
                stat('combatRank', ST.util.text(s.combat && s.combat.key), 'text')
            ]
        };
    }

    // ---- screen ------------------------------------------------------------------------------------------

    function nowMs() {
        return root.performance && typeof root.performance.now === 'function' ? root.performance.now() : Date.now();
    }

    function makeScreen(kind) {
        return function create(ctx) {
            const el = ctx.el;
            const kit = ctx.kit;
            const t = ctx.t;
            const ac = new AbortController();
            const sig = ac.signal;
            if (ctx.signal) {
                if (ctx.signal.aborted) ac.abort();
                else ctx.signal.addEventListener('abort', function () { ac.abort(); }, { once: true, signal: sig });
            }
            const st = { shown: false, raf: 0, start: 0, cells: [], model: null };

            const artBox = el('div', { className: 'stt-end__art', attrs: { 'aria-hidden': 'true' } });
            const content = el('div', { className: 'stt-end__content' });
            const rootEl = el('section', { className: 'stt-screen stt-g stt-end stt-end--' + kind }, [
                artBox,
                el('div', { className: 'stt-end__vignette', attrs: { 'aria-hidden': 'true' } }),
                content
            ]);

            function clear(node) {
                while (node.firstChild) node.removeChild(node.firstChild);
            }

            function stop() {
                if (st.raf) {
                    root.cancelAnimationFrame(st.raf);
                    st.raf = 0;
                }
            }

            function formatStat(s, f) {
                if (s.fmt === 'text') return ctx.text(s.value);
                const v = (typeof s.value === 'number' ? s.value : 0) * f;
                if (s.fmt === 'credits') return ctx.fmt.credits(Math.round(v));
                if (s.fmt === 'date') return v >= 10 ? ctx.fmt.num(Math.round(v)) : ctx.fmt.num(v, 1);
                return ctx.fmt.num(Math.round(v));
            }

            function paint(f) {
                st.cells.forEach(function (c) { c.node.textContent = formatStat(c.stat, f); });
            }

            function loop() {
                st.raf = 0;
                if (!st.shown) return;
                if (ctx.isActive && !ctx.isActive()) {
                    st.raf = root.requestAnimationFrame(loop);
                    return;
                }
                const p = Math.min(1, (nowMs() - st.start) / COUNT_MS);
                paint(ST.util.smooth(p));
                if (p < 1) st.raf = root.requestAnimationFrame(loop);
            }

            function buttons(params) {
                const list = [];
                if (kind === 'gameover') {
                    if (params && params.canLoad) {
                        list.push(kit.button({
                            labelKey: 'startrader.end.load', kind: 'primary', size: 'lg',
                            onClick: function () { ctx.actions.loadSlot('auto'); }
                        }));
                    }
                    list.push(kit.button({
                        labelKey: 'startrader.end.newgame', kind: list.length ? 'secondary' : 'primary', size: 'lg',
                        onClick: function () {
                            // The flow only reaches the new game screen from the title, so a refused jump goes there first.
                            if (ctx.actions.goto('newgame') === false && ctx.actions.quitToTitle) ctx.actions.quitToTitle();
                        }
                    }));
                } else {
                    list.push(kit.button({
                        labelKey: 'startrader.end.keep_flying', kind: 'primary', size: 'lg',
                        onClick: function () { ctx.actions.back(); }
                    }));
                }
                list.push(kit.button({
                    labelKey: 'startrader.end.title', kind: 'secondary', size: 'lg',
                    onClick: function () {
                        if (ctx.actions.goto('title') === false && ctx.actions.quitToTitle) ctx.actions.quitToTitle();
                    }
                }));
                return list;
            }

            function render(params) {
                const world = ctx.world();
                clear(content);
                st.cells = [];
                if (!world) return;
                const m = endModel(world, kind);
                st.model = m;
                const url = ctx.art && ctx.art.url ? ctx.art.url(m.art) : null;
                artBox.style.backgroundImage = url ? 'url("' + url + '")' : '';
                const lead = kind === 'gameover'
                    ? (params && params.cause ? ctx.text(params.cause) : t('startrader.end.cause_unknown'))
                    : t('startrader.end.victory_line');
                const cells = m.stats.map(function (s) {
                    const node = el('dd', { className: ['stt-end__value', s.fmt === 'text' && 'stt-is-text'] });
                    st.cells.push({ node: node, stat: s });
                    return el('div', { className: 'stt-end__stat' }, [
                        el('dt', { className: 'stt-end__label', text: t(s.key) }),
                        node
                    ]);
                });
                content.appendChild(el('header', { className: 'stt-end__head' }, [
                    el('span', { className: 'stt-end__bars', attrs: { 'aria-hidden': 'true' } }),
                    el('h1', { className: 'stt-end__title', text: t(m.titleKey) }),
                    el('p', { className: 'stt-end__lead', text: lead })
                ]));
                content.appendChild(el('dl', { className: 'stt-end__stats' }, cells));
                content.appendChild(el('div', { className: 'stt-end__buttons' }, buttons(params)));
            }

            return {
                root: rootEl,
                show: function (params) {
                    st.shown = true;
                    stop();
                    render(params || {});
                    if (ctx.reduced && ctx.reduced()) {
                        paint(1);
                    } else {
                        paint(0);
                        st.start = nowMs();
                        st.raf = root.requestAnimationFrame(loop);
                    }
                    const first = content.querySelector('button');
                    if (first) {
                        try { first.focus({ preventScroll: true }); } catch (e) { /* focus is a convenience only */ }
                    }
                },
                hide: function () {
                    st.shown = false;
                    stop();
                },
                refresh: function () {
                    if (st.shown) paint(1);
                },
                dispose: function () {
                    st.shown = false;
                    stop();
                    ac.abort();
                }
            };
        };
    }

    ST.screens.endModel = endModel;
    ST.screens.gameover = {
        create: makeScreen('gameover'),
        model: function (world) { return endModel(world, 'gameover'); }
    };
    ST.screens.victory = {
        create: makeScreen('victory'),
        model: function (world) { return endModel(world, 'victory'); }
    };
})(typeof window !== 'undefined' ? window : globalThis);

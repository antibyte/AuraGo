/* StarTrader screens-map-side: the side panel, the legend line, the hover texts and the "fly there" of the star map screen. Presentation module. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const SERVICES = ['shipyard', 'outfitter', 'cantina', 'admin', 'blackMarket'];
    const SERVICE_KEY = { shipyard: 'shipyard', outfitter: 'outfitter', cantina: 'cantina', admin: 'admin', blackMarket: 'black' };

    const WATCH_MS = 200; // the start from port is watched this often, for two minutes at most (the hull question, loading)
    const WATCH_TRIES = 600;

    function safe(fn, fallback) {
        try {
            return fn();
        } catch (e) {
            return fallback;
        }
    }

    // Small builders the screen and its cards share. h = { ctx, el, E, T }.
    function builders(h) {
        const ctx = h.ctx;
        const el = h.el;
        const E = h.E;
        const T = h.T;

        function iconCanvas(ref, px, list) {
            const ratio = Math.min(2, root.devicePixelRatio || 1);
            const c = el('canvas', { className: 'stt-map__icon', attrs: { width: Math.round(px * ratio), height: Math.round(px * ratio) }, style: { width: px + 'px', height: px + 'px' } });
            const g2 = c.getContext && c.getContext('2d');
            const paint = function () {
                if (!g2 || !ctx.art) return;
                g2.setTransform(ratio, 0, 0, ratio, 0, 0);
                g2.clearRect(0, 0, px, px);
                ctx.art.draw(g2, ref[0], ref[1], 0, 0, px, px, { fit: 'contain' });
            };
            paint();
            list.push(paint);
            return c;
        }

        function emblemCanvas(faction, px, list) {
            const e = ST.factions.emblem(faction);
            const ratio = Math.min(2, root.devicePixelRatio || 1);
            const c = el('canvas', { className: 'stt-map__icon stt-emblem', attrs: { width: Math.round(px * ratio), height: Math.round(px * ratio) }, style: { width: px + 'px', height: px + 'px' } });
            const g2 = c.getContext && c.getContext('2d');
            const paint = function () {
                if (!g2 || !ctx.art) return;
                g2.setTransform(ratio, 0, 0, ratio, 0, 0);
                g2.clearRect(0, 0, px, px);
                ctx.art.draw(g2, e.sheet, e.frame, 0, 0, px, px, { tint: faction.colors.a, fit: 'contain' });
            };
            paint();
            list.push(paint);
            return c;
        }

        // The mark of a mining field or a lair as the chart draws it, on a small canvas of its own.
        function markCanvas(kind, model, px, list) {
            const ratio = Math.min(2, root.devicePixelRatio || 1);
            const c = el('canvas', { className: 'stt-map__icon', attrs: { width: Math.round(px * ratio), height: Math.round(px * ratio), 'aria-hidden': 'true' }, style: { width: px + 'px', height: px + 'px' } });
            const g2 = c.getContext && c.getContext('2d');
            const paint = function () {
                if (!g2) return;
                g2.setTransform(ratio, 0, 0, ratio, 0, 0);
                g2.clearRect(0, 0, px, px);
                if (kind === 'lair') ST.mapMath.lairMark(g2, px / 2, px / 2, px * 0.38, !!model.hunted);
                else ST.mapMath.fieldMark(g2, ST.propArt, model, px / 2, px / 2, px * 0.46);
            };
            safe(paint, null);
            list.push(paint);
            return c;
        }

        function swatch(color) {
            return el('span', { className: 'stt-map__sw', style: { 'background-color': color } });
        }

        function pips(value, color, of) {
            const kids = [];
            for (let i = 0; i < (of || 5); i++) {
                const on = i < value;
                kids.push(el('span', { className: on ? 'stt-map__pip stt-is-on' : 'stt-map__pip', style: on ? { 'background-color': color } : {} }));
            }
            return el('span', { className: 'stt-map__pips', attrs: { 'aria-label': String(value) } }, kids);
        }

        function button(label, kind, onClick, disabled) {
            return E('button', {
                className: 'stt-btn stt-btn--' + kind + ' stt-btn--sm', text: label, attrs: { type: 'button' },
                on: { click: onClick }, ref: function (n) { n.disabled = !!disabled; }
            });
        }

        function section(titleKey) {
            return E('h3', { className: 'stt-map__sec', text: T(titleKey) });
        }

        function kv(labelKey, value) {
            return E('div', { className: 'stt-map__kv' }, [
                E('span', { className: 'stt-map__k', text: T(labelKey) }),
                value instanceof Object ? value : E('span', { className: 'stt-map__v stt-num', text: String(value) })
            ]);
        }

        return { iconCanvas: iconCanvas, emblemCanvas: emblemCanvas, swatch: swatch, pips: pips, button: button, section: section, kv: kv, markCanvas: markCanvas };
    }

    // The legend line under the chart. h = { node, paints, kit, E, T, F, clear, world, now }; now() tells what the chart shows.
    function legend(h) {
        const E = h.E;
        const T = h.T;
        const F = h.F;
        const legend = h.node;
        const legendPaints = h.paints;
        const swatch = h.kit.swatch;
        const iconCanvas = h.kit.iconCanvas;
        const emblemCanvas = h.kit.emblemCanvas;
        let warpEl = null;

        function markLine(kind, model, key) {
            return E('span', { className: 'stt-map__lg' }, [h.kit.markCanvas(kind, model, 20, legendPaints), E('span', { text: T(key) })]);
        }

        function render() {
            h.clear(legend);
            legendPaints.length = 0;
            const w = h.world();
            if (!w) return;
            const st = h.now();
            const mode = st.mode;
            const overlay = st.overlay;
            const commodity = st.commodity;
            const side = st.side;
            const sim = st.sim;
            const items = [];
            const chip = function (color, text, title) {
                return E('span', { className: 'stt-map__lg', attrs: title ? { title: title } : {} }, [swatch(color), E('span', { text: text })]);
            };
            if (mode === 'galaxy') {
                if (overlay === 'political') {
                    const galaxy = ST.galaxy.galaxy(w.seed, st.g);
                    const state = ST.mapModel.diploFor(w, st.g);
                    const list = ST.factions.list(w.seed, st.g);
                    const counts = {};
                    if (galaxy) galaxy.systems.forEach(function (sys, s) {
                        const idx = state && ST.diplomacy ? ST.diplomacy.ownerOf(state, s) : galaxy.owner0[s];
                        if (idx >= 0) counts[idx] = (counts[idx] || 0) + 1;
                    });
                    Object.keys(counts).map(Number).sort(function (a, b) { return counts[b] - counts[a] || a - b; }).forEach(function (idx) {
                        const f = list[idx];
                        if (!f) return;
                        items.push(E('span', { className: 'stt-map__lg stt-map__lg--faction' }, [
                            emblemCanvas(f, 18, legendPaints), E('span', { text: f.short + ' ' + f.name }), swatch(f.colors.a)
                        ]));
                    });
                    const wars = state && state.wars ? state.wars : [];
                    wars.forEach(function (war) {
                        const a = list[war.a];
                        const b = list[war.b];
                        if (a && b) items.push(E('span', { className: 'stt-map__lg stt-map__lg--war', text: F('startrader.map.war', { a: a.name, b: b.name }) }));
                    });
                } else if (overlay === 'security') {
                    items.push(E('span', { className: 'stt-map__lg', text: T('startrader.map.legend_security_low') }));
                    for (let i = 0; i <= 5; i++) items.push(swatch(ST.mapMath.securityColor(i)));
                    items.push(E('span', { className: 'stt-map__lg', text: T('startrader.map.legend_security_high') }));
                } else if (overlay === 'economy') {
                    ST.goods.ECONOMIES.forEach(function (id) {
                        items.push(chip(ST.mapMath.economyColor(id), T(ST.goods.econKey(id)), ST.mapModel.econLabel(id, T, F)));
                    });
                } else if (overlay === 'price') {
                    const good = commodity ? ST.goods.get(commodity) : null;
                    if (good) {
                        items.push(E('span', { className: 'stt-map__lg stt-map__lg--good' }, [
                            iconCanvas(good.icon, 20, legendPaints), E('span', { text: T(ST.goods.nameKey(good.id)) + ' · ' + T(side === 'sell' ? 'startrader.map.sell' : 'startrader.map.buy') })
                        ]));
                    }
                    items.push(E('span', { className: 'stt-map__lg', text: T('startrader.map.legend_price_cheap') }));
                    for (let i = 0; i <= 6; i++) items.push(swatch(ST.util.mixHex('#3fbf6a', '#e04a3a', side === 'sell' ? 1 - i / 6 : i / 6)));
                    items.push(E('span', { className: 'stt-map__lg', text: T('startrader.map.legend_price_dear') }));
                    items.push(E('span', { className: 'stt-map__lg stt-map__lg--note', text: T('startrader.map.price_age') }));
                } else {
                    ['startrader.map.legend_range', 'startrader.map.legend_fuel', 'startrader.map.legend_course', 'startrader.map.legend_planned', 'startrader.map.legend_gate'].forEach(function (k) {
                        items.push(E('span', { className: 'stt-map__lg stt-map__lg--' + k.split('legend_')[1], text: T(k) }));
                    });
                    if (ST.mapModel.lairMarks(w, st.g).some(function (m) { return m.kind === 'lair'; })) items.push(markLine('lair', { hunted: false }, 'startrader.map.lair.name'));
                }
            } else if (mode === 'system') {
                ['startrader.map.legend_dock', 'startrader.map.legend_zone'].forEach(function (k) {
                    items.push(E('span', { className: 'stt-map__lg stt-map__lg--' + k.split('legend_')[1], text: T(k) }));
                });
                const field = ST.mapModel.fieldOf(w, st.g, st.s, sim);
                const lair = ST.mapModel.lairOf(w, st.g, st.s, sim);
                if (field) items.push(markLine('field', field, 'startrader.map.field.name'));
                if (lair) items.push(markLine('lair', lair, 'startrader.map.lair.name'));
                if (sim) {
                    ['hostile', 'neutral', 'friendly'].forEach(function (stance) {
                        items.push(chip(ST.mapMath.STANCE[stance], T('startrader.stance.' + stance)));
                    });
                }
            } else {
                ['startrader.map.legend_home', 'startrader.map.legend_links', 'startrader.map.legend_unknown'].forEach(function (k) {
                    items.push(E('span', { className: 'stt-map__lg stt-map__lg--' + k.split('legend_')[1], text: T(k) }));
                });
            }
            items.forEach(function (n) { legend.appendChild(n); });
            syncWarp();
        }

        // The legend line "inner orbits are drawn apart" is there only while the system chart is drawn that way.
        function syncWarp() {
            if (!warpEl) warpEl = E('span', { className: 'stt-map__lg stt-map__lg--inner', text: T('startrader.map.legend_inner') });
            const now = h.now();
            const want = now.warp && now.mode === 'system';
            if (want && warpEl.parentNode !== legend) legend.appendChild(warpEl);
            else if (!want && warpEl.parentNode === legend) legend.removeChild(warpEl);
        }

        return { render: render, syncWarp: syncWarp };
    }

    function build(h) {
        const ctx = h.ctx;
        const E = h.E;
        const T = h.T;
        const F = h.F;
        const num = h.num;
        const repaints = h.repaints;
        const sideHead = h.head;
        const sideBody = h.body;
        const iconCanvas = h.iconCanvas;
        const emblemCanvas = h.emblemCanvas;
        const pips = h.pips;
        const kv = h.kv;
        const section = h.section;
        const markCanvas = h.markCanvas;
        const simNow = function () { return h.sim ? h.sim() : null; };
        const say = function (ref) { return !ref ? '' : (ctx.text ? ctx.text(ref) : F(ref.key, ref.params || {})); };
        const panel = function (w, g, s) { return ST.mapModel.panel(w, g, s); };
        const tooltip = function (w, g, s) { return ST.mapModel.tooltip(w, g, s); };
        const checkLabel = function (m, here) { return ST.mapModel.checkLabel(m, here); };

        // A planet picture as a canvas element of our own: the art module may return an OffscreenCanvas or a
        // canvas that is still being painted, so the picture is copied in and copied again when art changes.
        function thumbNode(body, px) {
            if (!ctx.planetArt || !ctx.planetArt.thumb || !body || body.kind === 'station') return null;
            const ratio = Math.min(2, root.devicePixelRatio || 1);
            const size = Math.round(px * ratio);
            const c = h.el('canvas', { className: 'stt-map__thumb', attrs: { width: size, height: size }, style: { width: px + 'px', height: px + 'px' } });
            const g2 = c.getContext && c.getContext('2d');
            if (!g2) return null;
            const paint = function () {
                const src = ctx.planetArt.thumb(body, size);
                g2.clearRect(0, 0, size, size);
                if (src) g2.drawImage(src, 0, 0, size, size);
            };
            safe(paint, null);
            repaints.push(function () { safe(paint, null); });
            return c;
        }

        // In system mode a row or card selects its body like the icon on the canvas: button semantics, focusable, Enter and Space.
        function pickable(props, g, s, bodyId) {
            if (typeof g !== 'number' || typeof s !== 'number' || !bodyId || !h.selectBody) return props;
            return asButton(props, { body: bodyId }, function () { h.selectBody(g, s, bodyId); });
        }

        function asButton(props, data, go, after) {
            props.className += ' stt-map__pick';
            props.attrs = { role: 'button', tabindex: '0' };
            props.data = data;
            props.on = {
                click: go,
                keydown: function (ev) {
                    if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Spacebar') {
                        if (ev.preventDefault) ev.preventDefault();
                        go();
                        if (after) after();
                    }
                }
            };
            return props;
        }

        function bodyRow(b, g, s) {
            const thumb = thumbNode(b.body, 40);
            return E('div', pickable({ className: 'stt-map__row' }, g, s, b.body.id), [
                thumb ? thumb : E('span', { className: 'stt-map__thumb stt-map__thumb--station' }),
                E('div', { className: 'stt-map__row-text' }, [E('span', { className: 'stt-map__row-name', text: b.body.name }), E('span', { className: 'stt-map__muted', text: T(b.kindKey) })]),
                b.dock ? E('span', { className: 'stt-map__tag', text: T('startrader.map.port') }) : null
            ]);
        }

        function dockBlock(entry, visited, g, s) {
            const dock = entry.dock;
            const box = E('div', pickable({ className: 'stt-map__dock' }, g, s, dock.id));
            box.appendChild(E('div', { className: 'stt-map__dock-head' }, [
                E('strong', { className: 'stt-map__dock-name', text: dock.name }),
                E('span', { className: 'stt-map__dock-line', text: F('startrader.map.dock_line', { economy: T(ST.goods.econKey(dock.economy)), government: T('startrader.gov.' + dock.government) }) })
            ]));
            box.appendChild(E('div', { className: 'stt-map__muted', text: ST.mapModel.econLabel(dock.economy, T, F) }));
            if (visited) {
                const tags = [E('span', { className: 'stt-map__tag stt-num', text: F('startrader.map.tech', { tech: dock.tech }) })];
                SERVICES.forEach(function (key) {
                    const v = dock.services[key];
                    if (v) tags.push(E('span', { className: 'stt-map__tag', text: T('startrader.map.svc_' + SERVICE_KEY[key]) }));
                });
                box.appendChild(E('div', { className: 'stt-map__tags' }, tags));
            } else {
                box.appendChild(E('div', { className: 'stt-map__muted', text: T('startrader.map.no_survey') }));
            }
            if (entry.prices) {
                const age = entry.prices.age;
                box.appendChild(E('div', { className: 'stt-map__age', text: age < 1 ? T('startrader.map.today') : F('startrader.map.age', { days: Math.floor(age) }) }));
                const table = E('div', { className: 'stt-map__prices' });
                table.appendChild(E('span', { className: 'stt-map__ph' }));
                table.appendChild(E('span', { className: 'stt-map__ph' }));
                table.appendChild(E('span', { className: 'stt-map__ph', text: T('startrader.map.buy') }));
                table.appendChild(E('span', { className: 'stt-map__ph', text: T('startrader.map.sell') }));
                entry.prices.rows.forEach(function (row) {
                    const good = ST.goods.get(row.id);
                    table.appendChild(iconCanvas(good.icon, 30, repaints));
                    table.appendChild(E('span', { className: 'stt-map__pn', text: T(ST.goods.nameKey(row.id)) }));
                    table.appendChild(E('span', { className: 'stt-map__pv stt-num', text: row.buy === null ? '-' : num(row.buy) }));
                    table.appendChild(E('span', { className: 'stt-map__pv stt-num', text: row.sell === null ? '-' : num(row.sell) }));
                });
                box.appendChild(table);
            }
            return box;
        }

        // ---- the mining field and the lair of a legend ----

        function markOf(w, kind, g, s) {
            return kind === 'lair' ? ST.mapModel.lairOf(w, g, s, simNow()) : ST.mapModel.fieldOf(w, g, s, simNow());
        }

        function goodsOf(field) {
            return field.kinds.map(function (k) { return T(ST.goods.nameKey(k.commodity)); }).join(', ');
        }

        function rocks(n) {
            return n === 1 ? T('startrader.map.field.rocks_one') : F('startrader.map.field.rocks', { n: num(n) });
        }

        function fieldLine(field) {
            return field.left ? F('startrader.map.field.row', { rocks: rocks(field.left), goods: goodsOf(field) }) : T('startrader.map.field.empty_row');
        }

        // The row of a mark in the card of its system. It opens the card of the mark, from the galaxy chart too; with the keyboard the focus
        // goes on to the big button.
        function markRow(kind, model, g, s, name, line) {
            const go = function () { h.selectMark(kind, g, s); };
            return E('div', asButton({ className: 'stt-map__row stt-map__row--' + kind }, { mark: kind }, go, function () { h.focusGo(); }), [
                markCanvas(kind, model, 40, repaints),
                E('div', { className: 'stt-map__row-text' }, [E('span', { className: 'stt-map__row-name', text: name }), E('span', { className: 'stt-map__muted', text: line })])
            ]);
        }

        function fieldRow(field, g, s, rich) {
            return markRow('field', field, g, s, T(rich && field.rich ? 'startrader.map.field.rich' : 'startrader.map.field.name'), fieldLine(field));
        }

        function lairRow(lair, g, s) {
            return markRow('lair', lair, g, s, F('startrader.map.lair.of', { name: say(lair.name) }), lair.poster ? say(lair.poster.title) : '');
        }

        // On the system chart: whatever the chart marks.
        function marksOnSystem(w, g, s) {
            const lair = markOf(w, 'lair', g, s);
            const field = markOf(w, 'field', g, s);
            return (lair ? [lairRow(lair, g, s)] : []).concat(field ? [fieldRow(field, g, s)] : []);
        }

        // On the galaxy chart: the lair, the trail of a legend, and a mining field when it is a rich one or the captain is there.
        function marksOnGalaxy(w, g, s) {
            const out = [];
            const lair = markOf(w, 'lair', g, s);
            if (lair) out.push(lairRow(lair, g, s));
            ST.mapModel.lairMarks(w, g).forEach(function (m) {
                if (m.s === s && m.kind === 'region') out.push(E('div', { className: 'stt-map__trail', text: F('startrader.map.lair.trail', { name: say(m.name) }) }));
            });
            const field = markOf(w, 'field', g, s);
            if (field && field.left && (field.rich || (g === w.loc.g && s === w.loc.s))) out.push(fieldRow(field, g, s, true));
            return out;
        }

        function markHead(picture, name, sub) {
            sideHead.appendChild(E('div', { className: 'stt-map__head-row' }, [
                picture, E('div', { className: 'stt-map__head-text' }, [E('h3', { className: 'stt-map__name', text: name }), E('span', { className: 'stt-map__sub', text: sub })])
            ]));
        }

        function systemName(w, g, s) {
            const sys = ST.galaxy.system(w.seed, g, s);
            return sys ? sys.name : '';
        }

        function word(text, level) {
            return E('span', { className: 'stt-map__v stt-map__level', data: { level: level }, text: text });
        }

        // An item of the outfitter with its picture beside a sentence about it.
        function itemBox(icon, text) {
            return E('div', { className: 'stt-map__gate stt-map__item' }, [iconCanvas(icon, 34, repaints), E('span', { text: text })]);
        }

        function drillLine(w) {
            const d = ST.mapModel.drill(w);
            const price = ctx.fmt.credits(d.price);
            if (d.has) return F('startrader.map.field.laser_has', { s: num(d.now) });
            if (!d.now) return F('startrader.map.field.laser_none', { s: num(d.laser), price: price });
            if (d.now <= d.laser + 1) return F('startrader.map.field.laser_fine', { s: num(d.now) });
            return F('startrader.map.field.laser_better', { now: num(d.now), s: num(d.laser), price: price });
        }

        function fieldCard(w, pick) {
            const f = markOf(w, 'field', pick.g, pick.s);
            if (!f) return false;
            markHead(E('span', { className: 'stt-map__medal' }, [markCanvas('field', f, 56, repaints)]), T('startrader.map.field.name'), F('startrader.map.field.sub', { system: systemName(w, pick.g, pick.s) }));
            if (f.left) {
                sideBody.appendChild(E('div', { className: 'stt-map__finds' }, f.kinds.map(function (k) {
                    return E('div', { className: 'stt-map__find' }, [
                        iconCanvas(ST.goods.get(k.commodity).icon, 34, repaints),
                        E('span', { className: 'stt-map__row-text' }, [E('span', { className: 'stt-map__find-name', text: T(ST.goods.nameKey(k.commodity)) }), E('span', { className: 'stt-map__muted stt-num', text: rocks(k.count) })])
                    ]);
                })));
            } else {
                sideBody.appendChild(E('p', { className: 'stt-map__hint', text: T('startrader.map.field.empty') }));
            }
            sideBody.appendChild(kv('startrader.map.field.stock', F('startrader.map.field.stock_value', { n: num(f.left), all: num(f.total) })));
            sideBody.appendChild(E('div', { className: 'stt-map__fill', attrs: { 'aria-hidden': 'true' } }, [E('i', { style: { width: Math.round(100 * f.left / f.total) + '%' } })]));
            sideBody.appendChild(kv('startrader.map.field.pirates', word(T('startrader.map.field.pirates_' + f.danger), f.danger)));
            shipLines(f);
            if (f.volatile) {
                sideBody.appendChild(E('div', { className: 'stt-map__warn stt-map__hot', text: f.volatile === 1 ? T('startrader.map.field.volatile_one') : F('startrader.map.field.volatile', { n: num(f.volatile) }) }));
            }
            if (f.left) sideBody.appendChild(itemBox(ST.mapModel.drill(w).icon, drillLine(w)));
            sideBody.appendChild(E('div', { className: 'stt-map__note', text: f.days === 1 ? T('startrader.map.field.next_one') : F('startrader.map.field.next', { n: num(f.days) }) }));
            return true;
        }

        // The face of the legend in a round frame: the upper part of her portrait sheet.
        function faceCanvas(poster, px) {
            const ratio = Math.min(2, root.devicePixelRatio || 1);
            const c = h.el('canvas', { className: 'stt-map__face', attrs: { width: Math.round(px * ratio), height: Math.round(px * ratio), 'aria-hidden': 'true' }, style: { width: px + 'px', height: px + 'px' } });
            const g2 = c.getContext && c.getContext('2d');
            const paint = function () {
                if (!g2) return;
                g2.setTransform(ratio, 0, 0, ratio, 0, 0);
                g2.clearRect(0, 0, px, px);
                const full = px / 0.64;
                ctx.art.draw(g2, 'char-' + poster.portrait, 0, (px - full) / 2, 0, full, full, { fit: 'contain' });
            };
            safe(paint, null);
            repaints.push(function () { safe(paint, null); });
            return c;
        }

        function lairCard(w, pick) {
            const l = markOf(w, 'lair', pick.g, pick.s);
            if (!l) return false;
            const p = l.poster;
            const place = F('startrader.map.lair.sub', { system: systemName(w, pick.g, pick.s) });
            markHead(p ? faceCanvas(p, 72) : markCanvas('lair', l, 56, repaints), say(l.name), place);
            if (p) {
                sideBody.appendChild(E('div', { className: 'stt-map__owner', text: say(p.title) }));
                sideBody.appendChild(kv('startrader.map.lair.ship', p.ship + ' (' + T(ST.hulls.nameKey(p.hull)) + ')'));
                sideBody.appendChild(kv('startrader.map.lair.bounty', ctx.fmt.credits(p.bounty)));
            }
            shipLines(l);
            if (p && p.threat) sideBody.appendChild(E('div', { className: 'stt-map__state', data: { state: p.threat.id === 'ready' ? 'ok' : (p.threat.id === 'close' ? 'warn' : 'bad') }, text: say(p.threat.text) }));
            if (p) {
                sideBody.appendChild(section('startrader.map.lair.trick'));
                sideBody.appendChild(E('p', { className: 'stt-map__hint', text: say(p.trick) }));
                sideBody.appendChild(section('startrader.map.lair.prize'));
                sideBody.appendChild(itemBox(ST.equipment.get(p.prize.item).icon, T(ST.equipment.nameKey(p.prize.item)) + ': ' + say(p.prize.effect)));
            }
            return true;
        }

        // The big button under a mark: { label, off, run }. In flight it flies there, in port it starts first, elsewhere it sets the course.
        function goal(w, pick) {
            const m = markOf(w, pick.kind, pick.g, pick.s);
            if (!m) return null;
            const here = pick.g === w.loc.g && pick.s === w.loc.s;
            const empty = pick.kind === 'field' && !m.left;
            if (!here) {
                const c = w.course;
                const set = !!c && c.g === pick.g && !c.toG && c.path[c.path.length - 1] === pick.s;
                return { label: 'startrader.map.set_course', off: empty || set || pick.g !== w.loc.g, run: h.setCourse };
            }
            const nav = { kind: 'field', id: pick.kind };
            if (h.from() === 'space') return { label: 'startrader.map.fly_there', off: empty, run: function () { flyThere(nav); } };
            return { label: 'startrader.map.field.launch', off: empty || !w.loc.dock, run: function () { launchTo(nav); } };
        }

        // The hover text of whatever is under the pointer: the name and a line or two.
        function tip(w, pick) {
            const kids = [];
            if (!w || !pick) return kids;
            const name = function (text) { kids.push(E('strong', { className: 'stt-map__tip-name', text: text })); };
            const line = function (text) { if (text) kids.push(E('span', { className: 'stt-map__tip-line', text: text })); };
            if (pick.kind === 'system') {
                const m = tooltip(w, pick.g, pick.s);
                name(m.name);
                if (h.canSelect()) return kids;
                if (m.dist !== null) {
                    const here = pick.g === w.loc.g && pick.s === w.loc.s;
                    if (!here) {
                        kids.push(E('span', { className: 'stt-map__tip-line stt-num', text: F('startrader.map.tip_line', { dist: num(m.dist, 1), days: num(m.days, 2), fuel: num(m.fuel || 0, 2) }) }));
                    }
                    const key = checkLabel(m, here);
                    if (key) kids.push(E('span', { className: 'stt-map__tip-state', data: { state: m.check && m.check.ok ? 'ok' : 'bad' }, text: T(key) }));
                } else {
                    line(T('startrader.map.other_galaxy'));
                }
                ST.mapModel.lairMarks(w, pick.g).forEach(function (e) {
                    if (e.s === pick.s) line(F(e.kind === 'lair' ? 'startrader.map.lair.of' : 'startrader.map.lair.trail', { name: say(e.name) }));
                });
            } else if (pick.kind === 'body') {
                const body = ST.galaxy.body(w.seed, pick.bodyId);
                if (body) {
                    name(body.name);
                    line(T('startrader.body.' + body.kind));
                }
            } else if (pick.kind === 'galaxy') {
                const stub = ST.galaxy.stub(w.seed, pick.g);
                if (stub) {
                    name(stub.name);
                    line(T('startrader.galaxy.shape.' + stub.shape));
                }
            } else if (pick.kind === 'gate') {
                const info = gateInfo(w, pick.g, pick.s);
                name(info ? F('startrader.map.gate_to', { galaxy: info.toName }) : T('startrader.map.legend_gate'));
            } else if (pick.kind === 'ship') {
                const c = simNow() && ST.sim ? safe(function () { return ST.sim.ent(simNow(), pick.entId); }, null) : null;
                if (c) {
                    name(c.name || '');
                    line(T('startrader.stance.' + (c.stance || 'neutral')));
                }
            } else if (pick.kind === 'field') {
                const f = markOf(w, 'field', pick.g, pick.s);
                if (f) {
                    name(T('startrader.map.field.name'));
                    line(fieldLine(f));
                    line(T('startrader.map.field.pirates') + ': ' + T('startrader.map.field.pirates_' + f.danger));
                }
            } else if (pick.kind === 'lair') {
                const l = markOf(w, 'lair', pick.g, pick.s);
                if (l) {
                    name(F('startrader.map.lair.of', { name: say(l.name) }));
                    line(l.poster ? say(l.poster.title) : '');
                }
            }
            return kids;
        }

        function gateInfo(w, g, s) {
            const galaxy = ST.galaxy.galaxy(w.seed, g);
            const info = galaxy ? ST.routes.gateOf(galaxy, s) : null;
            if (!info) return null;
            const stub = ST.galaxy.stub(w.seed, info.toG);
            return { toG: info.toG, toName: stub ? stub.name : '' };
        }

        function systemCard(w, g, s) {
            const model = panel(w, g, s);
            if (!model) return false;
            const sys = model.system;
            const owner = model.owner;
            sideHead.appendChild(E('div', { className: 'stt-map__head-row' }, [
                owner ? emblemCanvas(owner, 40, repaints) : E('span', { className: 'stt-map__head-star' }),
                E('div', { className: 'stt-map__head-text' }, [
                    E('h3', { className: 'stt-map__name', text: sys.name }),
                    E('span', { className: 'stt-map__sub', text: T('startrader.star.' + sys.star.cls) + (sys.star.binary ? ' · ' + T('startrader.map.binary') : '') })
                ]),
                E('span', { className: model.visited ? 'stt-map__badge stt-is-on' : 'stt-map__badge', text: T(model.visited ? 'startrader.map.visited' : 'startrader.map.unvisited') })
            ]));
            sideBody.appendChild(E('div', { className: 'stt-map__owner', text: owner ? F('startrader.map.owner', { faction: owner.name }) : T('startrader.map.unclaimed') }));
            sideBody.appendChild(kv('startrader.map.security', pips(model.security, ST.mapMath.securityColor(model.security))));
            sideBody.appendChild(kv('startrader.map.traffic', pips(model.traffic, 'var(--stt-h-accent)')));
            if (g === w.loc.g) {
                const tm = tooltip(w, g, s);
                const here = s === w.loc.s;
                if (!here && tm.dist !== null) {
                    sideBody.appendChild(E('div', { className: 'stt-map__jump stt-num', text: F('startrader.map.tip_line', { dist: num(tm.dist, 1), days: num(tm.days, 2), fuel: num(tm.fuel || 0, 2) }) }));
                }
                const key = checkLabel(tm, here);
                if (key) sideBody.appendChild(E('div', { className: 'stt-map__state', data: { state: here || (tm.check && tm.check.ok) ? 'ok' : 'bad' }, text: T(key) }));
            }
            if (model.poi) {
                if (model.poi.debris) sideBody.appendChild(E('div', { className: 'stt-map__muted', text: T('startrader.map.poi_debris') }));
                if (model.poi.storm) sideBody.appendChild(E('div', { className: 'stt-map__muted', text: T('startrader.map.poi_storm') }));
            }
            if (model.gate) {
                const lines = [E('strong', { text: F('startrader.map.gate_to', { galaxy: model.gate.toName }) })];
                lines.push(E('span', { text: model.gate.fee === null ? T('startrader.map.gate_pass') : F('startrader.map.gate_fee', { fee: ctx.fmt.credits(model.gate.fee) }) }));
                sideBody.appendChild(E('div', { className: 'stt-map__gate' }, lines));
            }
            safe(function () { return h.canSelect && h.canSelect() ? marksOnSystem(w, g, s) : marksOnGalaxy(w, g, s); }, []).forEach(function (row) { sideBody.appendChild(row); });
            sideBody.appendChild(section('startrader.map.bodies'));
            model.bodies.forEach(function (b) {
                const row = safe(function () { return bodyRow(b, g, s); }, null);
                if (row) sideBody.appendChild(row);
            });
            if (model.docks.length) {
                sideBody.appendChild(section('startrader.map.ports'));
                model.docks.forEach(function (d) {
                    const blk = safe(function () { return dockBlock(d, model.visited, g, s); }, null);
                    if (blk) sideBody.appendChild(blk);
                });
            }
            if (g !== w.loc.g) sideBody.appendChild(E('div', { className: 'stt-map__note', text: T('startrader.map.other_galaxy') }));
            return true;
        }

        // From flight: how far the ship is from a body (its id) or from a mark, and about how long the autopilot needs (cruise counts past its
        // start range).
        function shipLines(at) {
            const sim = simNow();
            const p = sim && Array.isArray(sim.ents) ? sim.ents[0] : null;
            const b = typeof at !== 'string' ? (at.live ? at : null) : (sim && Array.isArray(sim.bodies) ? sim.bodies.find(function (e) { return e.id === at; }) : null);
            if (!p || !b || !p.stats || !(p.stats.speed > 0)) return;
            const d = Math.hypot(b.x - p.x, b.y - p.y);
            sideBody.appendChild(kv('startrader.map.ship_dist', F('startrader.map.dist_value', { dist: num(Math.round(d)) })));
            const mult = ST.sim && ST.sim.C && ST.sim.C.CRUISE_MULT > 1 && d > 2500 + 12 * p.stats.speed ? ST.sim.C.CRUISE_MULT : 1;
            const secs = Math.round(d / (p.stats.speed * mult));
            if (secs > 0 && secs <= 99 * 60) {
                const time = String(Math.floor(secs / 60)).padStart(2, '0') + ':' + String(secs % 60).padStart(2, '0');
                sideBody.appendChild(kv('startrader.map.ship_eta', time));
            }
        }

        // The name of the navigation point the ship flies to (a body, a jump point or the gate), or null.
        function navName(w) {
            const sim = h.sim ? h.sim() : null;
            const nv = sim && sim.nav;
            if (!nv || !nv.kind) return null;
            if (nv.kind === 'gate') return T('startrader.hud.nav_gate');
            if (nv.kind === 'ship') return T('startrader.hud.nav_ship');
            if (nv.kind === 'field') return ST.hudRadar.placeName(nv.id, sim, T, F);
            if (nv.kind === 'jump') {
                const sys = safe(function () { return ST.galaxy.system(w.seed, w.loc.g, nv.id); }, null);
                return sys && sys.name ? sys.name : T('startrader.hud.nav_jump');
            }
            const body = safe(function () { return ST.galaxy.body(w.seed, nv.id); }, null);
            return body && body.name ? body.name : null;
        }

        function bodyCard(w, pick) {
            const body = ST.galaxy.body(w.seed, pick.bodyId);
            if (!body) return false;
            const thumb = safe(function () { return thumbNode(body, 56); }, null);
            sideHead.appendChild(E('div', { className: 'stt-map__head-row' }, [
                thumb || E('span', { className: 'stt-map__thumb stt-map__thumb--station' }),
                E('div', { className: 'stt-map__head-text' }, [E('h3', { className: 'stt-map__name', text: body.name }), E('span', { className: 'stt-map__sub', text: T('startrader.body.' + body.kind) })])
            ]));
            sideBody.appendChild(kv('startrader.map.radius', F('startrader.map.radius_value', { radius: num(Math.round(body.radius)) })));
            shipLines(pick.bodyId);
            if (body.dock) {
                const model = panel(w, pick.g, ST.galaxy.parseId(body.id).s);
                const entry = model && model.docks.find(function (d) { return d.dock.id === body.dock.id; });
                if (entry) sideBody.appendChild(dockBlock(entry, model.visited));
            }
            return true;
        }

        function galaxyCard(w, g) {
            const stub = ST.galaxy.stub(w.seed, g);
            if (!stub) return false;
            const known = !!(w.known && w.known[g]);
            sideHead.appendChild(E('div', { className: 'stt-map__head-row' }, [
                E('span', { className: 'stt-map__head-star', style: { 'background-color': stub.palette.a } }),
                E('div', { className: 'stt-map__head-text' }, [E('h3', { className: 'stt-map__name', text: stub.name }), E('span', { className: 'stt-map__sub', text: T('startrader.galaxy.shape.' + stub.shape) })]),
                E('span', { className: known ? 'stt-map__badge stt-is-on' : 'stt-map__badge', text: T(known ? 'startrader.map.visited' : 'startrader.map.unvisited') })
            ]));
            if (typeof stub.size === 'number') sideBody.appendChild(kv('startrader.map.g_systems', num(stub.size)));
            if (g === w.loc.g) {
                sideBody.appendChild(E('div', { className: 'stt-map__state', data: { state: 'ok' }, text: T('startrader.map.home_galaxy') }));
            } else {
                const path = ST.course.galaxyPath(ST.galaxy.universe(w.seed), w.loc.g, g);
                sideBody.appendChild(kv('startrader.map.hops', path ? String(path.length - 1) : '-'));
                const gp = ST.course.gatePlan(w, w.loc.g, w.loc.s, g);
                if (gp) {
                    const sys = ST.galaxy.system(w.seed, w.loc.g, gp.gate.s);
                    const next = ST.galaxy.stub(w.seed, gp.gate.toG);
                    sideBody.appendChild(kv('startrader.map.gate_jumps', String(gp.jumps)));
                    sideBody.appendChild(E('div', { className: 'stt-map__gate' }, [E('span', { text: F('startrader.map.gate_hint', { system: sys ? sys.name : '', galaxy: next ? next.name : '' }) })]));
                } else {
                    sideBody.appendChild(E('div', { className: 'stt-map__note', text: T('startrader.map.no_route') }));
                }
            }
            const links = Array.isArray(stub.links) ? stub.links : [];
            if (links.length) {
                sideBody.appendChild(section('startrader.map.g_links'));
                links.forEach(function (j) {
                    const other = ST.galaxy.stub(w.seed, j);
                    if (!other) return;
                    const row = asButton({ className: 'stt-map__row' }, { galaxy: j }, () => h.selectGalaxy(j));
                    sideBody.appendChild(E('div', row, [
                        E('span', { className: 'stt-map__head-star', style: { 'background-color': other.palette.a } }),
                        E('div', { className: 'stt-map__row-text' }, [E('span', { className: 'stt-map__row-name', text: other.name }), E('span', { className: 'stt-map__muted', text: T('startrader.galaxy.shape.' + other.shape) })])
                    ]));
                });
            }
            return true;
        }

        function courseLine(w) {
            const c = ST.course.get(w);
            if (!c) {
                const nn = navName(w);
                if (nn) return E('div', { className: 'stt-map__course', text: F('startrader.map.nav_line', { name: nn }) });
                return E('div', { className: 'stt-map__course stt-is-none', text: T('startrader.map.no_course') });
            }
            const finalStop = ST.course.destination(w);
            let text;
            if (c.toG !== null && c.toG !== undefined) {
                const stub = ST.galaxy.stub(w.seed, c.toG);
                const n = ST.course.counts(w) || { hops: 0, jumps: 0 };
                text = F('startrader.map.course_gate', { galaxy: stub ? stub.name : '', hops: n.hops, jumps: n.jumps });
                if (finalStop) text = finalStop.name + ' · ' + text;
            } else {
                const dest = finalStop || ST.galaxy.system(w.seed, c.g, c.path[c.path.length - 1]);
                const n = ST.course.counts(w) || { jumps: 0 };
                text = F('startrader.map.course_line', { name: dest ? dest.name : '', jumps: n.jumps });
            }
            // what the rest of the course asks of this ship: a hop out of its range, or more fuel than the tanks hold
            const out = ST.course.outlook ? ST.course.outlook(w) : null;
            const warn = out && out.blocked ? 'startrader.map.course_range' : (out && out.short ? 'startrader.map.route_fuel' : null);
            return E('div', { className: 'stt-map__course' }, [text, warn ? E('div', { className: 'stt-map__warn', text: T(warn) }) : null]);
        }

        // The cards of a gate and of a ship picked on the canvas.
        function gateCard(w, g, s) {
            const info = gateInfo(w, g, s);
            if (!info) return false;
            sideHead.appendChild(E('h3', { className: 'stt-map__name', text: F('startrader.map.gate_to', { galaxy: info.toName }) }));
            sideBody.appendChild(E('div', { className: 'stt-map__gate' }, [E('span', { text: T('startrader.map.gate_note') })]));
            return true;
        }

        function shipCard(entId) {
            const sim = h.sim ? h.sim() : null;
            const ent = sim && ST.sim ? safe(function () { return ST.sim.ent(sim, entId); }, null) : null;
            if (!ent) return false;
            sideHead.appendChild(E('h3', { className: 'stt-map__name', text: ent.name || '' }));
            sideBody.appendChild(E('div', { className: 'stt-map__sub', text: T('startrader.stance.' + (ent.stance || 'neutral')) }));
            return true;
        }

        // The reason a refused quick travel gives, said the way the P key says it.
        function travelRefusal(r) {
            const ref = ST.hud && ST.hud.refusal ? safe(function () { return ST.hud.refusal('travel', r); }, null) : null;
            const use = ref || { key: 'startrader.reason.generic', params: {} };
            refused();
            h.toast(F(use.key, use.params || {}), 'warn');
        }

        function refused() {
            safe(function () { if (ctx.sfx && typeof ctx.sfx.play === 'function') ctx.sfx.play('error'); }, null);
        }

        // Fly there: the body (its id), the field or the lair becomes the navigation point and quick travel starts at once (the P action). A
        // refusal is shown; where P would fall back to the autopilot, so does this.
        function flyThere(target) {
            const busy = h.sim();
            if (busy && busy.travel) {
                travelRefusal({ ok: false, reason: 'busy' });
                return Promise.resolve(false);
            }
            return h.setNav(target, true).then(function (ok) {
                const w = h.world();
                const sim = h.sim();
                if (!ok || !w || !sim || !ST.sim || typeof ST.sim.quickTravel !== 'function' || sim.travel) {
                    if (!ok) refused();
                    return false;
                }
                if (!setOff(sim, w)) return false;
                h.close();
                return true;
            });
        }

        // Quick travel to the navigation point, or the autopilot where quick travel is not possible. False after a refusal, which is shown.
        function setOff(sim, w) {
            const r = safe(function () { return ST.sim.quickTravel(sim, w); }, { ok: false, reason: 'generic', fallback: false });
            if (r && r.ok) return true;
            if (r && r.fallback) {
                if (!r.silent) h.toast(T('startrader.sim.travel.fallback'), 'warn');
                safe(function () { return ST.sim.setAutopilot(sim, true); }, null);
                return true;
            }
            travelRefusal(r);
            return false;
        }

        // From port: the start button of the port is pressed (it may ask about a damaged hull first), then the goal becomes the navigation point,
        // and once the ship is out it sets off. Whoever stays in port, steers or picks another goal meanwhile is left alone.
        function launchTo(nav) {
            const w = h.world();
            const box = h.root.closest ? h.root.closest('.stt-app') : null;
            const start = box ? box.querySelector('.stt-hub__launch') : null;
            const asking = function () { return !!(box && box.querySelector('.stt-modal')); };
            let flying = null;
            let tries = 0;
            const watch = function () {
                if (ctx.signal && ctx.signal.aborted) return;
                const sim = h.world() === w ? ctx.sim() : null;
                tries += 1;
                if (!flying) {
                    if (!sim && (tries > WATCH_TRIES || (tries > 3 && !asking()))) return;
                    if (sim) {
                        flying = sim;
                        ctx.actions.setNav(nav);
                    }
                } else {
                    if (sim !== flying || flying.end || flying.travel || flying.autopilot || flying.nav.id !== nav.id || tries > WATCH_TRIES) return;
                    if (flying.t > 1) {
                        setOff(flying, w);
                        return;
                    }
                }
                root.setTimeout(watch, WATCH_MS);
            };
            if (start) start.click();
            else ctx.actions.launch();
            watch();
        }

        return {
            fieldCard: fieldCard, lairCard: lairCard, goal: goal, tip: tip,
            gateCard: gateCard, shipCard: shipCard, flyThere: flyThere, dockBlock: dockBlock, systemCard: systemCard, bodyCard: bodyCard, galaxyCard: galaxyCard, courseLine: courseLine
        };
    }

    ST.mapSide = { build: build, builders: builders, legend: legend };
})(typeof window !== 'undefined' ? window : globalThis);

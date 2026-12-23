/* StarTrader screens-shipyard: the shipyard screen (hull list, hero picture, spec bars, blueprint, turntable, trade-in and paint shop). Pure at load time. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const SWATCHES = ['#f2ead8', '#d8d4c8', '#8c8f94', '#2b2d33', '#e0752d', '#f2b632', '#c8402c', '#8e2b3a', '#e86f8a', '#7a4fa0',
        '#2f5fa8', '#4fa3c7', '#1f7a6e', '#6c9a3a', '#a3b23a', '#7a5232', '#c49a6c', '#f0e050', '#1c3a5e', '#ffffff'];
    const GLOWS = ['#ffb060', '#ff6a3a', '#ffe680', '#7fe0ff', '#7f9bff', '#c07fff', '#7fff9e', '#ffffff'];
    const PRESETS = [
        { id: 'sunset', a: '#f2b632', b: '#c8402c', glow: '#ffb060' },
        { id: 'checker', a: '#f2ead8', b: '#2b2d33', glow: '#7fe0ff' },
        { id: 'navy', a: '#1c3a5e', b: '#d8d4c8', glow: '#7f9bff' },
        { id: 'desert', a: '#c49a6c', b: '#7a5232', glow: '#ff6a3a' }
    ];

    // The 3D toggle is remembered for the session only.
    let want3d = false;

    function G() {
        return ST.screensG;
    }

    // ---- pure model -----------------------------------------------------------------------------

    function previewLivery(world, hullId) {
        const ship = world && world.player && world.player.ship;
        if (ship && hullId === ship.hull && ship.livery) return ship.livery;
        return ST.ships && typeof ST.ships.defaultLivery === 'function' ? ST.ships.defaultLivery(hullId) : null;
    }

    function model(world, dock) {
        const player = world.player;
        const ship = player.ship;
        const curStats = ST.ships.stats(ship);
        const value = ST.ships.value(ship);
        const stock = (ST.player.shipyardStock(world, dock) || []).filter(function (r) { return !r.kind || r.kind === 'hull'; });
        const stockById = {};
        stock.forEach(function (r) { stockById[r.id] = r; });

        function build(id, price, ok, reason, current) {
            const hull = ST.hulls.get(id);
            let tradeIn = value;
            if (!current && typeof ST.player.shipOffer === 'function') {
                try {
                    const offer = ST.player.shipOffer(world, dock, id);
                    if (offer && typeof offer.tradeIn === 'number') tradeIn = offer.tradeIn;
                } catch (e) {
                    tradeIn = value;
                }
            }
            const stats = current ? curStats : ST.ships.stats(ST.ships.create(id, {}));
            let length = 2 * hull.radius;
            if (ST.shipArt && typeof ST.shipArt.info === 'function') {
                const inf = ST.shipArt.info(id, 'side');
                if (inf && inf.length > 0) length = inf.length;
            }
            const net = price - tradeIn;
            return {
                hull: id, price: price, tradeIn: tradeIn, net: net, ok: ok, reason: reason, current: current,
                affordable: current ? false : player.credits >= Math.max(0, net),
                stats: stats, specs: G().specs(stats, curStats), length: length
            };
        }

        const curId = ship.hull;
        const curStock = stockById[curId];
        const rows = [build(curId, curStock ? curStock.price : ST.hulls.get(curId).price, false, 'current', true)];
        stock.filter(function (r) { return r.id !== curId && ST.hulls.get(r.id); })
            .sort(function (a, b) { return a.price - b.price || (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0)); })
            .forEach(function (r) {
                const avail = r.available !== undefined ? !!r.available : !!r.ok;
                // a rank lock names the rank the core asks for
                const why = r.reason === 'rank' && r.rankNeed
                    ? { key: 'startrader.reason.rank_need', params: { rank: { key: r.rankNeed.key } } }
                    : (r.reason || null);
                rows.push(build(r.id, r.price, avail, avail ? null : why, false));
            });
        return {
            credits: player.credits,
            tradeIn: value,
            current: { hull: curId, stats: curStats, specs: G().specs(curStats, null) },
            rows: rows
        };
    }

    function roomFor(dock) {
        const rough = G().ROUGH_ECONOMIES;
        const frontier = dock && (dock.tech <= 4 || rough.indexOf(dock.economy) >= 0);
        return frontier ? 'room-shipyard-frontier' : 'room-shipyard-core';
    }

    // ---- screen -----------------------------------------------------------------------------------

    function create(ctx) {
        const g = G();
        const ac = g.scope(ctx);
        const signal = ac.signal;
        const b = g.builder(ctx, signal);
        const h = b.h;
        const state = {
            shown: false, sel: null, m: null, paint: false, work: null, saved: null, viewer: null, viewerFailed: false,
            tok: null, t: 0, thumbs: [], busy: false, motion: true
        };

        // -- skeleton
        const bd = g.backdrop(ctx, b, signal);
        const listBody = h('div', { className: 'stt-yard-list stt-g-scroll', attrs: { role: 'listbox' } });
        const tradeLine = h('div', { className: 'stt-yard-tradein' });
        const listPanel = b.panel({ titleKey: 'startrader.yard.title', className: 'stt-yard-listpanel', children: [listBody, tradeLine] });

        const heroC = g.canvas(ctx, 320, 200, 'stt-yard-herocanvas');
        const heroBox = h('div', { className: 'stt-yard-herobox' }, [heroC.el]);
        const heroName = h('h3', { className: 'stt-yard-heroname' });
        const heroRole = h('span', { className: 'stt-yard-herorole' });
        const heroYours = h('span', { className: 'stt-yard-heroyours', text: ctx.t('startrader.yard.yours') });
        heroYours.hidden = true;
        const paintBtn = b.btn({ labelKey: 'startrader.yard.paint', size: 'sm', className: 'stt-yard-paintbtn', onClick: function () { togglePaint(); } });
        const toggle3d = b.btn({ labelKey: 'startrader.yard.toggle3d', size: 'sm', className: 'stt-yard-3dbtn', onClick: function () { toggleViewer(); } });
        const heroBar = h('div', { className: 'stt-yard-herobar' }, [
            h('div', { className: 'stt-yard-heroplate' }, [heroName, h('div', { className: 'stt-yard-herometa' }, [heroRole, heroYours])]),
            h('div', { className: 'stt-yard-herotools' }, [paintBtn, toggle3d])
        ]);
        const hero = h('div', { className: 'stt-yard-hero' }, [heroBox, heroBar]);

        const bpC = g.canvas(ctx, 320, 120, 'stt-yard-bpcanvas');
        const bpBox = h('div', { className: 'stt-yard-bpbox' }, [bpC.el]);
        const bpPanel = b.panel({ titleKey: 'startrader.yard.blueprint', className: 'stt-yard-bppanel', children: [bpBox] });
        const offC = g.canvas(ctx, 320, 120, 'stt-yard-off', true);

        const paintUi = buildPaint();
        paintUi.panel.root.hidden = true;

        const descEl = h('p', { className: 'stt-yard-desc' });
        const bars = g.specBars(ctx, b);
        const facts = h('div', { className: 'stt-yard-facts' });
        const staff = g.staffStrip(ctx, b, signal, 'shipwright', 'startrader.yard.shipwright_role');
        const detail = b.panel({ title: '', className: 'stt-yard-detail', children: [descEl, bars.root, facts, staff.root] });

        const kv = {};
        const kvBox = {};
        function kvRow(id, labelKey, cls) {
            kv[id] = h('span', { className: ['stt-yard-kv__v', cls || null] });
            kvBox[id] = h('div', { className: 'stt-yard-kv' }, [h('span', { className: 'stt-yard-kv__k', text: ctx.t(labelKey) }), kv[id]]);
            return kvBox[id];
        }
        const buyBtn = b.btn({ labelKey: 'startrader.yard.buy', kind: 'primary', size: 'lg', className: 'stt-yard-buybtn', onClick: function () { buy(); } });
        const buyNote = h('div', { className: 'stt-yard-buynote' });
        const buyBar = h('section', { className: 'stt-g-panel stt-yard-buybar' }, [
            h('div', { className: 'stt-yard-prices' }, [
                kvRow('price', 'startrader.yard.price'),
                kvRow('tradein', 'startrader.yard.trade_in'),
                kvRow('net', 'startrader.yard.net', 'stt-yard-net')
            ]),
            h('div', { className: 'stt-yard-buyact' }, [buyBtn, buyNote])
        ]);

        const colA = h('div', { className: 'stt-yard-cola' }, [hero, bpPanel.root, paintUi.panel.root]);
        const colB = h('div', { className: 'stt-yard-colb' }, [detail.root, buyBar]);
        const stage = h('div', { className: 'stt-yard-stage' }, [listPanel.root, h('div', { className: 'stt-yard-main' }, [colA, colB])]);
        const rootEl = h('section', { className: 'stt-screen stt-g stt-shipyard' }, [bd.el, h('div', { className: 'stt-g-scrim' }), stage]);

        // -- paint shop ui
        function buildPaint() {
            const presets = h('div', { className: 'stt-yard-presets' });
            const groups = {};
            function swatchRow(field, labelKey, list) {
                const cells = h('div', { className: 'stt-yard-swatches' });
                list.forEach(function (hex) {
                    const cell = h('button', {
                        className: 'stt-yard-swatch', attrs: { type: 'button', title: hex, 'aria-label': ctx.fill('startrader.yard.swatch_name', { part: ctx.t(labelKey), hex: hex }) },
                        on: { click: function () { g.play(ctx, 'ui.click'); setField(field, hex); } }
                    });
                    cell.style.backgroundColor = hex;
                    cell.dataset.hex = hex;
                    cells.appendChild(cell);
                });
                groups[field] = cells;
                return h('div', { className: 'stt-yard-swrow' }, [h('span', { className: 'stt-yard-swlabel', text: ctx.t(labelKey) }), cells]);
            }
            const price = h('span', { className: 'stt-yard-paintprice' });
            const apply = b.btn({ labelKey: 'startrader.yard.apply', kind: 'primary', size: 'sm', onClick: function () { applyPaint(); } });
            const cancel = b.btn({ labelKey: 'startrader.yard.cancel', size: 'sm', onClick: function () { cancelPaint(); } });
            const foot = h('div', { className: 'stt-yard-paintfoot' }, [price, h('span', { className: 'stt-yard-paintbtns' }, [cancel, apply])]);
            const pnl = b.panel({
                titleKey: 'startrader.yard.paint', className: 'stt-yard-paintpanel',
                children: [presets, swatchRow('a', 'startrader.yard.paint_a', SWATCHES), swatchRow('b', 'startrader.yard.paint_b', SWATCHES),
                    swatchRow('glow', 'startrader.yard.glow', GLOWS), foot]
            });
            return { panel: pnl, presets: presets, groups: groups, price: price, apply: apply };
        }

        // -- data
        function rowOf(id) {
            const rows = state.m ? state.m.rows : [];
            for (let i = 0; i < rows.length; i++) if (rows[i].hull === id) return rows[i];
            return null;
        }

        function load(keep, wanted) {
            const world = ctx.world();
            const dock = ctx.dock();
            state.m = null;
            if (world && dock && world.player) {
                try {
                    state.m = model(world, dock);
                } catch (e) {
                    state.m = null;
                }
            }
            if (!state.m) {
                state.sel = null;
                return;
            }
            if (keep && state.sel && rowOf(state.sel)) return;
            if (wanted && rowOf(wanted)) {
                state.sel = wanted;
                return;
            }
            let first = null;
            state.m.rows.forEach(function (r) { if (!first && r.ok) first = r; });
            state.sel = first ? first.hull : state.m.rows[0].hull;
        }

        function heroLivery() {
            if (state.paint) return state.work;
            return state.sel ? previewLivery(ctx.world(), state.sel) : null;
        }

        // -- painting
        function paintThumbs() {
            const world = ctx.world();
            state.thumbs.forEach(function (th) {
                const c = th.c;
                if (!c.c2d) return;
                c.c2d.clearRect(0, 0, c.w, c.h);
                g.shipDraw(ctx, c.c2d, th.hull, 'side', previewLivery(world, th.hull), c.w / 2, c.h / 2, c.w - 8, c.h - 6);
            });
        }

        function paintHero(t) {
            const c = heroC;
            if (!c.c2d) return;
            c.c2d.clearRect(0, 0, c.w, c.h);
            if (!state.sel) return;
            const bob = state.motion && !state.viewer ? 3 * Math.sin((t || 0) * Math.PI * 2 / 4) : 0;
            g.shipDraw(ctx, c.c2d, state.sel, 'hero', heroLivery(), c.w / 2, c.h / 2 + bob, c.w * 0.84, c.h * 0.84);
        }

        // The length is asked from the art at the moment it is drawn or printed (the sprite's real length once it is loaded, the hull
        // radius before), so the dimension line and the chip always give one number for the ship that is selected now.
        function lengthOf(r) {
            let len = r.length;
            if (ST.shipArt && typeof ST.shipArt.info === 'function') {
                try {
                    const inf = ST.shipArt.info(r.hull, 'side');
                    if (inf && inf.length > 0) len = inf.length;
                } catch (e) {
                    len = r.length;
                }
            }
            return len;
        }

        function lengthText(r) {
            return ctx.fill('startrader.yard.length', { m: ctx.fmt.num(ST.util.round(lengthOf(r), 1), 1) });
        }

        // The ship's real side picture as a blueprint: desaturated, tinted from the deep blueprint blue to the light ink by its
        // brightness, with a crisp outline. A canvas that cannot be read keeps the flat ink silhouette.
        function blueprintTint(o, w, h, ink) {
            let img = null;
            try {
                img = o.getImageData(0, 0, w, h);
            } catch (e) {
                return false;
            }
            const d = img.data;
            const n = w * h;
            const light = parseInk(ink);
            const deep = [Math.round(light[0] * 0.12 + 6), Math.round(light[1] * 0.26 + 20), Math.round(light[2] * 0.42 + 30)];
            const lum = new Float32Array(n);
            const alpha = new Uint8Array(n);
            let lo = 1;
            let hi = 0;
            for (let i = 0; i < n; i++) {
                const a = d[i * 4 + 3];
                alpha[i] = a;
                if (a < 8) continue;
                const v = (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255;
                lum[i] = v;
                if (v < lo) lo = v;
                if (v > hi) hi = v;
            }
            const span = Math.max(0.08, hi - lo);
            const reach = Math.max(1, Math.round(w / 260));
            for (let y = 0; y < h; y++) {
                for (let x = 0; x < w; x++) {
                    const i = y * w + x;
                    const a = alpha[i];
                    if (a < 8) continue;
                    const edge = a >= 128 && (x < reach || y < reach || x >= w - reach || y >= h - reach
                        || alpha[i - reach] < 128 || alpha[i + reach] < 128 || alpha[i - reach * w] < 128 || alpha[i + reach * w] < 128);
                    const k = i * 4;
                    if (edge) {
                        d[k] = Math.min(255, light[0] + 30);
                        d[k + 1] = Math.min(255, light[1] + 20);
                        d[k + 2] = 255;
                        d[k + 3] = 255;
                        continue;
                    }
                    const v = Math.max(0, Math.min(1, (lum[i] - lo) / span));
                    const m = 0.12 + 0.78 * Math.pow(v, 0.85);
                    d[k] = Math.round(deep[0] + (light[0] - deep[0]) * m);
                    d[k + 1] = Math.round(deep[1] + (light[1] - deep[1]) * m);
                    d[k + 2] = Math.round(deep[2] + (light[2] - deep[2]) * m);
                    d[k + 3] = Math.round(a * 0.94);
                }
            }
            o.putImageData(img, 0, 0);
            return true;
        }

        function parseInk(text) {
            const m = /^#([0-9a-f]{6})$/i.exec(String(text || '').trim());
            if (!m) return [207, 232, 255];
            const v = parseInt(m[1], 16);
            return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
        }

        function paintBlueprint() {
            const c = bpC;
            const tok = state.tok;
            const r = state.sel ? rowOf(state.sel) : null;
            if (c.c2d) c.c2d.clearRect(0, 0, c.w, c.h);
            if (!c.c2d || !tok || !r) return;
            g.drawBlueprint(c.c2d, c.w, c.h, tok);
            if (offC.w !== c.w || offC.h !== c.h || offC.dpr !== c.dpr) offC.resize(c.w, c.h);
            const o = offC.c2d;
            if (!o) return;
            o.globalCompositeOperation = 'source-over';
            o.clearRect(0, 0, offC.w, offC.h);
            // the silhouette stays above the dimension line and its label
            const avail = Math.max(24, c.h - 46);
            const cy = 6 + avail / 2;
            // the blueprint is a drawing in one ink colour: it has no livery on purpose (null), it need not match the 3D model
            const drawn = g.shipDraw(ctx, o, r.hull, 'side', null, c.w / 2, cy, c.w * 0.74, avail);
            if (!blueprintTint(o, offC.pw, offC.ph, tok.bpInk)) {
                o.globalCompositeOperation = 'source-in';
                o.fillStyle = tok.bpInk || '#ffffff';
                o.fillRect(0, 0, offC.w, offC.h);
                o.globalCompositeOperation = 'source-over';
            }
            c.c2d.drawImage(offC.el, 0, 0, offC.pw, offC.ph, 0, 0, c.w, c.h);
            // dimension line
            const dw = drawn ? drawn.dw : c.w * 0.74;
            const x0 = Math.round(c.w / 2 - dw / 2) + 0.5;
            const x1 = Math.round(c.w / 2 + dw / 2) + 0.5;
            const y = Math.round(c.h - 18) + 0.5;
            const x = c.c2d;
            x.strokeStyle = tok.bpInk;
            x.fillStyle = tok.bpInk;
            x.lineWidth = 1;
            x.beginPath();
            x.moveTo(x0, y);
            x.lineTo(x1, y);
            x.moveTo(x0, y - 5);
            x.lineTo(x0, y + 5);
            x.moveTo(x1, y - 5);
            x.lineTo(x1, y + 5);
            x.moveTo(x0, y);
            x.lineTo(x0 + 6, y - 3);
            x.moveTo(x0, y);
            x.lineTo(x0 + 6, y + 3);
            x.moveTo(x1, y);
            x.lineTo(x1 - 6, y - 3);
            x.moveTo(x1, y);
            x.lineTo(x1 - 6, y + 3);
            x.stroke();
            x.font = '600 11px ' + tok.font;
            x.textAlign = 'center';
            x.textBaseline = 'bottom';
            x.fillText(lengthText(r), c.w / 2, y - 4);
        }

        function paintAll() {
            paintThumbs();
            paintHero(state.t);
            paintBlueprint();
        }

        // A picture that arrives later is painted for the ship that is selected when it arrives: the chip is brought up to date
        // with the dimension line, and nothing is kept from the selection of the moment the picture was asked for.
        function syncLength() {
            const r = state.sel ? rowOf(state.sel) : null;
            if (r && state.lenChip && state.lenFor === r.hull) state.lenChip.textContent = lengthText(r);
        }

        const repaint = g.scheduler(function () {
            if (!state.shown) return;
            syncLength();
            paintAll();
        }, signal);

        // -- render
        function swatchMark() {
            const w = state.work;
            Object.keys(paintUi.groups).forEach(function (field) {
                Array.prototype.forEach.call(paintUi.groups[field].children, function (cell) {
                    const on = !!w && w[field] === cell.dataset.hex;
                    cell.classList.toggle('stt-sel', on);
                    cell.setAttribute('aria-pressed', on ? 'true' : 'false');
                });
            });
        }

        function presetList() {
            const world = ctx.world();
            const out = [{ id: 'default', livery: ST.ships && ST.ships.defaultLivery ? ST.ships.defaultLivery(world.player.ship.hull) : null }];
            try {
                const key = ST.diplomacy.ownerKey(world.seed, ST.world.diplo(world), world.loc.s);
                const fac = key ? ST.factions.get(world.seed, key) : null;
                if (fac) out.push({ id: 'faction', livery: ST.factions.livery(fac) });
            } catch (e) {
                // no owner, no faction preset
            }
            PRESETS.forEach(function (p) { out.push({ id: p.id, livery: { a: p.a, b: p.b, glow: p.glow } }); });
            return out;
        }

        function renderPaint() {
            const world = ctx.world();
            const dock = ctx.dock();
            if (!world || !dock) return;
            paintUi.presets.replaceChildren();
            presetList().forEach(function (p) {
                const strip = h('span', { className: ['stt-yard-pstrip', p.livery ? null : 'stt-yard-pstrip--paint'] });
                if (p.livery) {
                    ['a', 'b', 'glow'].forEach(function (f) {
                        const cell = h('i', { className: 'stt-yard-pcell' });
                        cell.style.backgroundColor = p.livery[f];
                        strip.appendChild(cell);
                    });
                }
                paintUi.presets.appendChild(h('button', {
                    className: 'stt-yard-preset', attrs: { type: 'button' },
                    on: { click: function () { g.play(ctx, 'ui.click'); state.work = p.livery ? Object.assign({}, p.livery) : null; afterPaintChange(); } }
                }, [strip, h('span', { className: 'stt-yard-plabel', text: ctx.t('startrader.yard.preset_' + p.id) })]));
            });
            let cost = null;
            try {
                cost = typeof ST.player.prices === 'function' ? ST.player.prices(world, dock).paint : null;
            } catch (e) {
                cost = null;
            }
            paintUi.price.textContent = typeof cost === 'number' ? ctx.fill('startrader.yard.paint_price', { price: ctx.fmt.credits(cost) }) : '';
            swatchMark();
        }

        function renderList() {
            const m = state.m;
            const keep = listBody.scrollTop;
            listBody.replaceChildren();
            state.thumbs = [];
            if (!m) {
                listBody.appendChild(h('p', { className: 'stt-g-empty', text: ctx.t('startrader.yard.no_yard') }));
                tradeLine.textContent = '';
                return;
            }
            m.rows.forEach(function (r) {
                const thumb = g.canvas(ctx, 84, 40, 'stt-yard-thumb');
                state.thumbs.push({ c: thumb, hull: r.hull });
                const locked = !r.ok && !r.current;
                const info = [
                    h('span', { className: 'stt-yard-row__name', text: ctx.t(ST.hulls.nameKey(r.hull)) }),
                    h('span', { className: 'stt-yard-row__role', text: typeof ST.hulls.roleKey === 'function' ? ctx.t(ST.hulls.roleKey(r.hull)) : '' })
                ];
                const tail = r.current
                    ? h('span', { className: 'stt-yard-row__tag', text: ctx.t('startrader.yard.yours') })
                    : h('span', { className: 'stt-yard-row__price', text: ctx.fmt.credits(r.price) });
                const on = r.hull === state.sel;
                listBody.appendChild(h('button', {
                    className: ['stt-yard-row', on ? 'stt-sel' : null, locked ? 'stt-locked' : null, r.current ? 'stt-yours' : null],
                    attrs: { type: 'button', role: 'option', 'aria-selected': on ? 'true' : 'false' }, data: { hull: r.hull },
                    on: { click: function () { select(r.hull); } }
                }, [thumb.el, h('span', { className: 'stt-yard-row__text' }, info), tail].concat(locked
                    ? [h('span', { className: 'stt-yard-row__lock', text: g.reasonText(ctx, r.reason) })] : [])));
            });
            listBody.scrollTop = keep;
            paintTradeLine();
        }

        // One figure for the trade-in everywhere: the offer the core makes for the selected hull; the own ship (or no
        // selection) shows what the ship is worth.
        function paintTradeLine() {
            const m = state.m;
            if (!m) return;
            const r = state.sel ? rowOf(state.sel) : null;
            const value = r && !r.current ? r.tradeIn : m.tradeIn;
            tradeLine.textContent = ctx.fill('startrader.yard.trade_line', { value: ctx.fmt.credits(value) });
        }

        function chip(label, value, extra, info) {
            return h('span', { className: ['stt-yard-chip', extra || null], attrs: info ? { title: ctx.t('startrader.statinfo.' + info) } : {} }, [h('b', { className: 'stt-yard-chip__k', text: label }), h('span', { className: 'stt-yard-chip__v', text: value })]);
        }

        // Energy line for the hull on offer (4A's ST.ships.energyBudget(stats) -> { use, regen, net }).
        function energyOf(r) {
            try {
                const st = r.stats || null;
                const eb = st ? ST.ships.energyBudget(st) : null;
                return eb && isFinite(eb.use) && isFinite(eb.regen) ? eb : null;
            } catch (e) {
                return null;
            }
        }

        function renderDetail() {
            const r = state.sel ? rowOf(state.sel) : null;
            const hull = r ? ST.hulls.get(r.hull) : null;
            const m = state.m;
            if (!r || !hull) {
                detail.title.textContent = '';
                descEl.textContent = '';
                facts.replaceChildren();
                heroName.textContent = '';
                heroRole.textContent = '';
                heroYours.hidden = true;
                buyBtn.disabled = true;
                paintBtn.disabled = true;
                return;
            }
            const name = ctx.t(ST.hulls.nameKey(r.hull));
            heroName.textContent = name;
            heroRole.textContent = typeof ST.hulls.roleKey === 'function' ? ctx.t(ST.hulls.roleKey(r.hull)) : '';
            heroYours.hidden = !r.current;
            detail.title.textContent = name;
            descEl.textContent = ctx.t(ST.hulls.descKey(r.hull));
            bars.update(r.specs, { ref: r.current ? null : m.current.specs, delta: !r.current });
            const s = hull.slots;
            facts.replaceChildren(
                chip(ctx.t('startrader.stat.slots'), ctx.fill('startrader.yard.slots_code', { p: s.primary, s: s.secondary, t: s.turret, u: s.utility }), null, 'slots'),
                chip(ctx.t('startrader.stat.mass'), ctx.fill('startrader.yard.mass_value', { n: hull.mass }), null, 'mass'),
                chip(ctx.t('startrader.stat.tech'), String(hull.techMin), null, 'tech'),
                chip(ctx.t('startrader.stat.cargo'), hull.hidden > 0
                    ? ctx.fill('startrader.yard.cargo_hidden', { cargo: hull.cargo, hidden: hull.hidden })
                    : ctx.fill('startrader.yard.cargo_plain', { cargo: hull.cargo }), null, 'cargo'),
                chip(ctx.t('startrader.yard.length_label'), lengthText(r), 'stt-yard-chip--len')
            );
            const eb = typeof ST.ships.energyBudget === 'function' ? energyOf(r) : null;
            if (eb) facts.appendChild(chip(ctx.t('startrader.stat.energy'), ctx.fill('startrader.yard.energy_budget', { use: ctx.fmt.num(eb.use, 1), regen: ctx.fmt.num(eb.regen, 1) }), 'stt-yard-chip--energy', 'energy'));
            state.lenChip = facts.querySelector('.stt-yard-chip--len .stt-yard-chip__v');
            state.lenFor = r.hull;
            // price block
            kvBox.price.hidden = !!r.current;
            kvBox.net.hidden = !!r.current;
            if (r.current) {
                kv.price.textContent = '';
                kv.tradein.textContent = ctx.fmt.credits(m.tradeIn);
                kv.net.textContent = '';
                kv.net.classList.remove('stt-gain');
                buyNote.textContent = ctx.t('startrader.yard.current');
                buyBtn.hidden = true;
                buyBtn.disabled = true;
                buyBtn.title = ctx.t('startrader.yard.current');
            } else {
                buyBtn.hidden = false;
                kv.price.textContent = ctx.fmt.credits(r.price);
                kv.tradein.textContent = ctx.fmt.credits(r.tradeIn);
                kv.net.textContent = ctx.fmt.credits(r.net);
                kv.net.classList.toggle('stt-gain', r.net < 0);
                const can = r.ok && r.affordable;
                // an unaffordable hull stays clickable: the shipwright answers and the note says why
                buyBtn.disabled = !r.ok;
                buyBtn.classList.toggle('stt-is-disabled', !can);
                buyBtn.setAttribute('aria-disabled', can ? 'false' : 'true');
                buyBtn.title = can ? '' : (!r.ok ? g.reasonText(ctx, r.reason) : g.reasonText(ctx, 'no_credits'));
                buyNote.textContent = can ? '' : buyBtn.title;
            }
            const dock = ctx.dock();
            const canPaint = r.current && !!dock && !!dock.services && dock.services.shipyard >= 1;
            paintBtn.disabled = !canPaint;
            paintBtn.title = canPaint ? '' : ctx.t('startrader.yard.paint_hint');
            paintTradeLine();
        }

        function updateToggle() {
            const ok = !!ST.shipViewer && typeof ST.shipViewer.create === 'function' && ctx.settings.view !== '2d'
                && ctx.settings.quality !== 'low' && !state.viewerFailed;
            toggle3d.hidden = !ok;
            toggle3d.textContent = ctx.t(want3d && ok ? 'startrader.yard.toggle2d' : 'startrader.yard.toggle3d');
            toggle3d.classList.toggle('stt-sel', want3d && ok);
            return ok;
        }

        function render() {
            const m = state.m;
            rootEl.classList.toggle('stt-noyard', !m);
            rootEl.classList.toggle('stt-yard-painting', state.paint && !!m);
            bd.set(roomFor(ctx.dock()));
            renderList();
            renderDetail();
            const paintOn = state.paint && !!m;
            paintUi.panel.root.hidden = !paintOn;
            bpPanel.root.hidden = paintOn;
            if (paintOn) renderPaint();
            updateToggle();
            syncViewer();
            paintAll();
        }

        // -- turntable
        function stopViewer() {
            const v = state.viewer;
            state.viewer = null;
            if (v) {
                try {
                    v.dispose();
                } catch (e) {
                    // already gone
                }
            }
            heroC.el.hidden = false;
        }

        function syncViewer() {
            if (!state.shown || !want3d || !updateToggle() || !state.sel) {
                if (state.viewer) stopViewer();
                return;
            }
            const spec = { hull: state.sel, livery: heroLivery() };
            if (state.viewer) {
                try {
                    state.viewer.set(spec);
                } catch (e) {
                    viewerLost(true);
                }
                return;
            }
            let v = null;
            try {
                v = ST.shipViewer.create({
                    parent: heroBox, settings: ctx.settings, hull: spec.hull, livery: spec.livery, view: 'hero',
                    isActive: function () { return typeof ctx.isActive !== 'function' || ctx.isActive() !== false; },
                    onLost: function () { viewerLost(false); }, signal: signal
                });
            } catch (e) {
                v = null;
            }
            if (!v) {
                viewerLost(true);
                return;
            }
            state.viewer = v;
            heroC.el.hidden = true;
            try {
                v.set(spec);
                sizeViewer();
            } catch (e) {
                viewerLost(true);
            }
        }

        function viewerLost(notify) {
            stopViewer();
            state.viewerFailed = true;
            want3d = false;
            if (notify) g.toast(ctx, ctx.t('startrader.yard.no3d'), 'info');
            updateToggle();
            paintHero(state.t);
        }

        function toggleViewer() {
            want3d = !want3d;
            updateToggle();
            syncViewer();
            if (!want3d) paintHero(state.t);
        }

        function sizeViewer() {
            const v = state.viewer;
            if (!v || typeof v.resize !== 'function') return;
            const r = heroBox.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) v.resize(Math.round(r.width), Math.round(r.height), Math.min(2, root.devicePixelRatio || 1));
        }

        // -- actions
        function select(id) {
            if (id === state.sel) return;
            g.play(ctx, 'ui.click');
            if (state.paint) {
                state.paint = false;
                state.work = state.saved;
            }
            state.sel = id;
            render();
        }

        function move(dir) {
            const rows = state.m ? state.m.rows : [];
            if (!rows.length) return;
            let i = 0;
            rows.forEach(function (r, k) { if (r.hull === state.sel) i = k; });
            const next = Math.max(0, Math.min(rows.length - 1, i + dir));
            if (rows[next].hull === state.sel) return;
            select(rows[next].hull);
            const node = listBody.querySelector('.stt-sel');
            if (node && node.scrollIntoView) node.scrollIntoView({ block: 'nearest' });
        }

        function buy() {
            const r = state.sel ? rowOf(state.sel) : null;
            const world = ctx.world();
            const dock = ctx.dock();
            if (!r || r.current || !r.ok || state.busy || !world || !dock) return;
            if (!r.affordable) {
                staff.say('cant_afford');
                g.toast(ctx, g.reasonText(ctx, 'no_credits'), 'warn');
                g.play(ctx, 'ui.error');
                return;
            }
            let offer = null;
            try {
                offer = typeof ST.player.shipOffer === 'function' ? ST.player.shipOffer(world, dock, r.hull) : null;
            } catch (e) {
                offer = null;
            }
            if (offer && offer.ok === false) {
                g.result(ctx, offer, 'startrader.yard.bought', {}, 'yard.buy', 'shipyard');
                return;
            }
            const name = ctx.t(ST.hulls.nameKey(r.hull));
            let body = ctx.fill('startrader.yard.confirm_body', {
                hull: name, price: ctx.fmt.credits(r.price), tradein: ctx.fmt.credits(r.tradeIn), net: ctx.fmt.credits(r.net)
            });
            const excess = ST.ships.cargoUsed(world.player, world) - r.stats.cargo;
            if (excess > 0) body += ' ' + ctx.fill('startrader.yard.confirm_cargo', { n: excess });
            const off = ST.crew.leaving(world, r.hull);
            if (off.length) body += ' ' + ctx.fill('startrader.crew.leaving', { names: off.map(function (m) { return m.name; }).join(', ') });
            if (offer && offer.moved && offer.moved.length) body += ' ' + ctx.fill('startrader.yard.confirm_moved', { n: offer.moved.length });
            if (offer && offer.sold && offer.sold.length) {
                const refund = offer.sold.reduce(function (acc, x) { return acc + (x.refund || 0); }, 0);
                body += ' ' + ctx.fill('startrader.yard.confirm_sold', { n: offer.sold.length, refund: ctx.fmt.credits(refund) });
            }
            state.busy = true;
            g.confirm(ctx, 'startrader.yard.confirm_title', body).then(function (ok) {
                state.busy = false;
                if (!ok || !state.shown || signal.aborted) return;
                const w = ctx.world(), d = ctx.dock();
                if (!w || !d) return;
                const res = ST.player.buyShip(w, d, r.hull);
                if (g.result(ctx, res, 'startrader.yard.bought', { hull: name }, 'yard.buy', 'shipyard')) {
                    state.sel = r.hull;
                    state.work = null;
                    load(true);
                    render();
                    staff.say('buy_ship');
                    offerInsurance(w, d);
                }
            });
        }

        // After a purchase the yard offers a policy for the new ship when the core would sell one.
        function offerInsurance(w, d) {
            let offer = null;
            try {
                offer = typeof ST.player.insuranceOffer === 'function' ? ST.player.insuranceOffer(w, d) : null;
            } catch (e) {
                offer = null;
            }
            if (!offer || !offer.ok) return;
            const body = ctx.fill('startrader.yard.insure_body', { cost: ctx.fmt.credits(offer.cost), days: { num: 30 } });
            g.confirm(ctx, 'startrader.yard.insure_title', body).then(function (yes) {
                if (!yes || !state.shown || signal.aborted) return;
                const w2 = ctx.world(), d2 = ctx.dock();
                if (!w2 || !d2) return;
                const res = ST.player.insure(w2, d2, { yard: true });
                if (g.result(ctx, res, 'startrader.yard.insured', { days: { num: 30 } }, 'yard.buy', 'shipyard')) {
                    load(true);
                    render();
                }
            });
        }

        function togglePaint() {
            if (state.paint) {
                cancelPaint();
                return;
            }
            const r = state.sel ? rowOf(state.sel) : null;
            if (!r || !r.current) return;
            state.paint = true;
            state.saved = previewLivery(ctx.world(), r.hull);
            state.work = state.saved ? Object.assign({}, state.saved) : null;
            render();
        }

        function cancelPaint() {
            if (!state.paint) return;
            state.paint = false;
            state.work = state.saved;
            render();
        }

        function afterPaintChange() {
            swatchMark();
            paintHero(state.t);
            syncViewer();
        }

        function setField(field, hex) {
            const base = state.work || { a: SWATCHES[0], b: SWATCHES[3], glow: GLOWS[0] };
            state.work = Object.assign({}, base);
            state.work[field] = hex;
            afterPaintChange();
        }

        function applyPaint() {
            const world = ctx.world();
            const dock = ctx.dock();
            if (!state.paint || !world || !dock) return;
            const res = ST.player.paint(world, dock, state.work);
            if (g.result(ctx, res, 'startrader.yard.painted', {}, 'yard.paint', 'shipyard')) {
                state.paint = false;
                load(true);
                render();
            }
        }

        // -- observers, subscriptions
        g.observe(heroBox, function () {
            const r = heroBox.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) heroC.resize(r.width, r.height);
            sizeViewer();
            repaint();
        }, signal);
        g.observe(bpBox, function () {
            const r = bpBox.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) bpC.resize(r.width, r.height);
            repaint();
        }, signal);
        const unsubs = [];
        [ctx.art, ctx.shipArt].forEach(function (mod) {
            try {
                if (mod && typeof mod.onChange === 'function') unsubs.push(mod.onChange(repaint));
            } catch (e) {
                // lazy art is optional
            }
        });
        const spin = g.loop(ctx, function (t) {
            state.t = t;
            if (!state.viewer) paintHero(t);
        }, signal);

        // -- screen interface
        function show(params) {
            const p = params || {};
            state.shown = true;
            state.paint = false;
            state.work = null;
            state.tok = g.tokens(rootEl);
            state.motion = g.motion(ctx);
            load(false, p.hull);
            staff.load();
            staff.say('greet');
            render();
            const node = listBody.querySelector('.stt-sel');
            if (node && node.scrollIntoView) node.scrollIntoView({ block: 'nearest' });
            if (state.motion) spin.start();
        }

        function hide() {
            state.shown = false;
            state.paint = false;
            spin.stop();
            stopViewer();
        }

        function refresh() {
            if (!state.shown) return;
            state.tok = g.tokens(rootEl);
            load(true);
            const r = state.sel ? rowOf(state.sel) : null;
            if (state.paint && (!r || !r.current)) {
                state.paint = false;
                state.work = state.saved;
            }
            render();
        }

        function dispose() {
            hide();
            unsubs.forEach(function (fn) { if (typeof fn === 'function') fn(); });
            unsubs.length = 0;
            ac.abort();
        }

        function key(ev) {
            if (!state.shown) return false;
            const k = ev.key;
            if (k === 'Escape' && state.paint) {
                cancelPaint();
                return true;
            }
            if (k === 'ArrowUp' || k === 'ArrowDown') {
                move(k === 'ArrowDown' ? 1 : -1);
                return true;
            }
            if (k === 'Enter') {
                const tag = ev.target && ev.target.tagName;
                if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || state.paint) return false;
                buy();
                return true;
            }
            return false;
        }

        return { root: rootEl, show: show, hide: hide, refresh: refresh, dispose: dispose, key: key };
    }

    ST.screens.shipyard = {
        create: create,
        model: model,
        previewLivery: previewLivery,
        SWATCHES: SWATCHES,
        GLOWS: GLOWS,
        PRESETS: PRESETS
    };
})(typeof window !== 'undefined' ? window : globalThis);

/* StarTrader screens-map: the star map screen (mode tabs, overlays, search, side panel, route planning, set course). Presentation module. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const MODES = ['galaxy', 'system', 'universe'];
    const OVERLAYS = ['none', 'political', 'economy', 'security', 'price'];
    const FALLBACK_ACCENT = '#f2a93b';
    const FALLBACK_INK = '#e8e2d0';
    const FALLBACK_DIM = '#9a9686';

    function safe(fn, fallback) {
        try {
            return fn();
        } catch (e) {
            return fallback;
        }
    }

    // ---- pure models (screens-map-model.js), looked up at call time -------------------------------------

    function model() {
        return ST.mapModel;
    }

    function diploFor(world, g) {
        return model().diploFor(world, g);
    }

    function shipStats(world) {
        return model().shipStats(world);
    }

    function panel(world, g, s) {
        return model().panel(world, g, s);
    }

    function tooltip(world, g, s) {
        return model().tooltip(world, g, s);
    }

    function checkLabel(m, here) {
        return model().checkLabel(m, here);
    }

    function search(world, g, query) {
        return model().search(world, g, query);
    }

    // ---- the screen -------------------------------------------------------------------------------------

    function create(ctx) {
        const el = ctx.el;
        const own = new AbortController();
        const sig = own.signal;
        if (ctx.signal) {
            if (ctx.signal.aborted) own.abort();
            else ctx.signal.addEventListener('abort', function () { own.abort(); }, { once: true });
        }
        const E = function (tag, props, kids) {
            return el(tag, Object.assign({ signal: sig }, props || {}), kids);
        };
        const T = function (key) { return ctx.t(key); };
        const F = function (key, params) { return ctx.fill(key, params || {}); };
        const world = function () { return ctx.world(); };
        const reduced = function () { return ctx.reduced ? !!ctx.reduced() : !!(ctx.settings && ctx.settings.reducedMotion); };
        const num = function (v, d) { return ctx.fmt.num(v, d || 0); };
        const play = function (name) { if (ctx.sfx && ctx.sfx.play) ctx.sfx.play(name); };
        const toast = function (text, tone) { if (ctx.kit && ctx.kit.toast) ctx.kit.toast(text, tone); };

        let mode = 'galaxy';
        let overlay = 'none';
        let commodity = null;
        let side = 'buy';
        let picked = false; // the player chose a good or a side: the price layer stops following the hold
        let from = 'hub';
        let asTab = false; // the hub's own tab: the hub keeps Esc, M and the digits
        let sim = null;
        let sel = null;
        let plan = null;
        let pickerOpen = false;
        let shown = false;
        let results = [];
        let resultIndex = 0;
        const repaints = [];
        const legendPaints = [];
        let warpOn = false; // the system chart is drawn apart near the star (the legend says so)
        let warpEl = null;
        const pickerPaints = [];
        const unsubs = [];
        const homed = new Set();

        // ---- skeleton ----
        const root_ = E('section', { className: 'stt-screen stt-h stt-map' });
        const canvas = el('canvas', { className: 'stt-map__canvas', attrs: { role: 'img', 'aria-label': T('startrader.map.canvas_label') } });
        const tip = E('div', { className: 'stt-map__tip', attrs: { role: 'status' } });
        tip.hidden = true;
        const picker = E('div', { className: 'stt-map__picker' });
        picker.hidden = true;
        const legend = E('div', { className: 'stt-map__legend' });
        const view = E('div', { className: 'stt-map__view' }, [canvas, tip, picker]);
        const modeBtns = {};
        MODES.forEach(function (m) {
            modeBtns[m] = E('button', {
                className: 'stt-map__mode', text: T('startrader.map.mode_' + m), attrs: { type: 'button', 'aria-pressed': 'false' },
                data: { mode: m }, on: { click: function () { play('tab'); switchMode(m); } }
            });
        });
        const overlayBtns = {};
        OVERLAYS.forEach(function (o) {
            overlayBtns[o] = E('button', {
                className: 'stt-map__chip', text: T('startrader.map.overlay_' + o), attrs: { type: 'button', 'aria-pressed': 'false' },
                data: { overlay: o }, on: { click: function () { play('tab'); chooseOverlay(o, true); } }
            });
        });
        const input = E('input', {
            className: 'stt-map__input', attrs: { type: 'search', autocomplete: 'off', spellcheck: 'false', placeholder: T('startrader.map.search'), 'aria-label': T('startrader.map.search'), title: T('startrader.map.search'), 'aria-keyshortcuts': '/' },
            on: { input: onSearchInput, keydown: onSearchKey, blur: closeResults }
        });
        // a short placeholder where the field is narrow; the full text stays its accessible name
        const placeholderFor = function () { return input.clientWidth && input.clientWidth < 190 ? T('startrader.map.search_short') : T('startrader.map.search'); };
        const resultBox = E('div', { className: 'stt-map__results stt-scroll', attrs: { role: 'listbox' } });
        resultBox.hidden = true;
        const paused = E('span', { className: 'stt-map__paused', text: T('startrader.map.paused') });
        paused.hidden = true;
        const closeBtn = E('button', {
            className: 'stt-btn stt-btn--ghost stt-btn--sm stt-map__close', attrs: { type: 'button' },
            on: { click: function () { play('click'); close(); } }
        }, [T('startrader.map.close'), el('span', { className: 'stt-hotkey', text: 'M' })]);
        const bar = E('header', { className: 'stt-map__bar' }, [
            E('h2', { className: 'stt-map__title', text: T('startrader.map.title') }),
            E('div', { className: 'stt-map__modes', attrs: { role: 'group' } }, MODES.map(function (m) { return modeBtns[m]; })),
            E('div', { className: 'stt-map__overlays', attrs: { role: 'group' } }, OVERLAYS.map(function (o) { return overlayBtns[o]; })),
            E('div', { className: 'stt-map__search' }, [input, resultBox]),
            paused, closeBtn
        ]);
        const sideHead = E('div', { className: 'stt-map__side-head' });
        const sideBody = E('div', { className: 'stt-map__side-body stt-scroll' });
        const sideFoot = E('div', { className: 'stt-map__side-foot' });
        const footLines = E('div', { className: 'stt-map__foot-lines' });
        let footRow = null;
        const side_ = E('aside', { className: 'stt-map__side' }, [sideHead, sideBody, sideFoot]);
        const stage = E('div', { className: 'stt-map__stage' }, [view, legend]);
        root_.appendChild(bar);
        root_.appendChild(E('div', { className: 'stt-map__main' }, [stage, side_]));

        // ---- map view ----
        const mvOpts = {
            canvas: canvas, world: world, sim: null, art: ctx.art, planetArt: ctx.planetArt, accent: FALLBACK_ACCENT,
            ink: FALLBACK_INK, dim: FALLBACK_DIM, reducedMotion: reduced, onHover: onHover, onSelect: onSelect, signal: sig,
            onWarp: function (on) {
                warpOn = on;
                syncWarpNote();
            },
            isActive: function () { return typeof ctx.isActive === 'function' ? ctx.isActive() !== false : true; },
            labels: { 'startrader.map.jump_zone': T('startrader.map.jump_zone') }
        };
        const mv = ST.mapView && ST.mapView.create ? ST.mapView.create(mvOpts) : null;
        const view_ = mv || {
            setMode: function () {}, setOverlay: function () {}, setRoute: function () {}, focus: function () {}, render: function () {},
            resize: function () {}, dispose: function () {}, key: function () { return false; }, setActive: function () {},
            setSim: function () {}, select: function () {}, invalidate: function () {}, redraw: function () {}, setLabels: function () {},
            state: function () { return { mode: mode, g: 0, s: 0, overlay: overlay, commodity: commodity, side: side, cam: null }; }
        };
        view_.setActive(false);

        let sizeWatch = null;
        if (typeof root.ResizeObserver === 'function') {
            sizeWatch = new root.ResizeObserver(function () { input.placeholder = placeholderFor(); });
            sizeWatch.observe(root_);
            sizeWatch.observe(input);
        }
        if (ctx.art && ctx.art.onChange) unsubs.push(ctx.art.onChange(function () { repaintAll(); }));
        if (ST.shipArt && ST.shipArt.onChange) unsubs.push(ST.shipArt.onChange(function () { view_.redraw(); }));
        if (ctx.planetArt && ctx.planetArt.onChange) unsubs.push(ctx.planetArt.onChange(function () { view_.redraw(); repaintAll(); }));
        if (ST.propArt && ST.propArt.onChange) unsubs.push(ST.propArt.onChange(function () { view_.redraw(); }));

        function repaintAll() {
            [repaints, legendPaints, pickerPaints].forEach(function (list) {
                list.forEach(function (fn) { safe(fn, null); });
            });
        }

        function clear(node) {
            while (node.firstChild) node.removeChild(node.firstChild);
        }

        function token(name, fallback) {
            const v = safe(function () { return root.getComputedStyle(root_).getPropertyValue(name).trim(); }, '');
            return v || fallback;
        }

        // ---- small builders ----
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

        function swatch(color) {
            return el('span', { className: 'stt-map__sw', style: { 'background-color': color } });
        }

        function pips(value, color) {
            const kids = [];
            for (let i = 0; i < 5; i++) {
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

        // ---- legend ----
        function renderLegend() {
            clear(legend);
            legendPaints.length = 0;
            const w = world();
            if (!w) return;
            const st = view_.state();
            const items = [];
            const chip = function (color, text, title) {
                return E('span', { className: 'stt-map__lg', attrs: title ? { title: title } : {} }, [swatch(color), E('span', { text: text })]);
            };
            if (mode === 'galaxy') {
                if (overlay === 'political') {
                    const galaxy = ST.galaxy.galaxy(w.seed, st.g);
                    const state = diploFor(w, st.g);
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
                }
            } else if (mode === 'system') {
                ['startrader.map.legend_dock', 'startrader.map.legend_zone'].forEach(function (k) {
                    items.push(E('span', { className: 'stt-map__lg stt-map__lg--' + k.split('legend_')[1], text: T(k) }));
                });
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
            syncWarpNote();
        }

        // The legend line "inner orbits are drawn apart" is there only while the system chart is drawn that way.
        function syncWarpNote() {
            if (!warpEl) warpEl = E('span', { className: 'stt-map__lg stt-map__lg--inner', text: T('startrader.map.legend_inner') });
            const want = warpOn && mode === 'system';
            if (want && warpEl.parentNode !== legend) legend.appendChild(warpEl);
            else if (!want && warpEl.parentNode === legend) legend.removeChild(warpEl);
        }

        // ---- price picker ----
        function renderPicker() {
            clear(picker);
            pickerPaints.length = 0;
            picker.hidden = !(pickerOpen && overlay === 'price' && mode === 'galaxy');
            if (picker.hidden) return;
            const seg = E('div', { className: 'stt-map__seg', attrs: { role: 'group' } }, ['buy', 'sell'].map(function (sd) {
                return E('button', {
                    className: 'stt-map__segbtn', text: T(sd === 'sell' ? 'startrader.map.sell' : 'startrader.map.buy'), attrs: { type: 'button', 'aria-pressed': side === sd ? 'true' : 'false' },
                    on: { click: function () { side = sd; picked = true; play('tab'); pushOverlay(); renderPicker(); renderLegend(); } }
                });
            }));
            const grid = E('div', { className: 'stt-map__goods' }, ST.goods.LIST.map(function (item) {
                const name = T(ST.goods.nameKey(item.id));
                return E('button', {
                    className: item.id === commodity ? 'stt-map__good stt-is-selected' : 'stt-map__good',
                    attrs: { type: 'button', title: name, 'aria-label': name, 'aria-pressed': item.id === commodity ? 'true' : 'false' },
                    on: { click: function () { commodity = item.id; picked = true; pickerOpen = false; play('tab'); pushOverlay(); renderPicker(); renderLegend(); } }
                }, [E('span', { className: 'stt-map__good-tile' }, [iconCanvas(item.icon, 34, pickerPaints)]), E('span', { className: 'stt-map__good-name', text: name })]);
            }));
            picker.appendChild(E('div', { className: 'stt-map__picker-head' }, [E('span', { className: 'stt-map__sec', text: T('startrader.map.pick_goods') }), seg]));
            picker.appendChild(grid);
        }

        function pushOverlay() {
            if (overlay === 'price' && !picked) { const d = ST.mapModel.pricePick(world()); commodity = d.commodity; side = d.side; }
            view_.setOverlay(overlay, { commodity: commodity, side: side });
        }

        function chooseOverlay(name, fromClick) {
            if (name === 'price') {
                pickerOpen = fromClick && overlay === 'price' ? !pickerOpen : true;
            } else {
                pickerOpen = false;
            }
            overlay = name;
            pushOverlay();
            OVERLAYS.forEach(function (o) { overlayBtns[o].setAttribute('aria-pressed', o === overlay ? 'true' : 'false'); });
            renderPicker();
            renderLegend();
        }

        // ---- modes ----
        function syncModeButtons() {
            MODES.forEach(function (m) { modeBtns[m].setAttribute('aria-pressed', m === mode ? 'true' : 'false'); });
            const gal = mode === 'galaxy';
            OVERLAYS.forEach(function (o) { overlayBtns[o].disabled = !gal; });
            input.disabled = mode === 'universe';
        }

        function focusHome(animate) {
            const w = world();
            if (!w) return;
            if (mode === 'galaxy') {
                view_.focus({ g: w.loc.g, s: w.loc.s, zoom: 1.6 }, animate);
            } else if (mode === 'system') {
                view_.focus({ g: w.loc.g, s: w.loc.s, home: true }, animate);
            } else {
                view_.focus({ g: w.loc.g }, animate);
            }
        }

        function homeOnce(g) {
            const w = world();
            if (!w || g !== w.loc.g || homed.has(g)) return;
            homed.add(g);
            focusHome(false);
        }

        function switchMode(next, target) {
            const w = world();
            if (!w || MODES.indexOf(next) < 0) return;
            if (next === 'system' && !target && sel && sel.kind === 'system' && sel.g === w.loc.g) target = { g: sel.g, s: sel.s };
            mode = next;
            plan = null;
            view_.setRoute(null);
            view_.setMode(next, target);
            pickerOpen = pickerOpen && next === 'galaxy';
            syncModeButtons();
            if (next === 'galaxy') {
                homeOnce(view_.state().g);
                view_.setOverlay(overlay, { commodity: commodity, side: side });
            }
            sel = defaultSelection(next, target);
            view_.select(sel);
            renderPicker();
            renderLegend();
            renderSide();
            hideTip();
        }

        function defaultSelection(m, target) {
            const w = world();
            if (!w) return null;
            if (m === 'galaxy') {
                const g = view_.state().g;
                return g === w.loc.g ? { kind: 'system', g: g, s: w.loc.s } : null;
            }
            if (m === 'system') {
                const st = view_.state();
                return { kind: 'system', g: st.g, s: st.s };
            }
            return { kind: 'galaxy', g: target && typeof target.g === 'number' ? target.g : w.loc.g };
        }

        // ---- hover tooltip ----
        function hideTip() {
            tip.hidden = true;
        }

        function tipContent(pick) {
            const w = world();
            const kids = [];
            if (!w || !pick) return kids;
            if (pick.kind === 'system') {
                const m = tooltip(w, pick.g, pick.s);
                kids.push(E('strong', { className: 'stt-map__tip-name', text: m.name }));
                if (mode === 'system') return kids;
                if (m.dist !== null) {
                    const here = pick.g === w.loc.g && pick.s === w.loc.s;
                    if (!here) {
                        kids.push(E('span', { className: 'stt-map__tip-line stt-num', text: F('startrader.map.tip_line', { dist: num(m.dist, 1), days: num(m.days, 2), fuel: num(m.fuel || 0, 2) }) }));
                    }
                    const key = checkLabel(m, here);
                    if (key) kids.push(E('span', { className: 'stt-map__tip-state', data: { state: m.check && m.check.ok ? 'ok' : 'bad' }, text: T(key) }));
                } else {
                    kids.push(E('span', { className: 'stt-map__tip-line', text: T('startrader.map.other_galaxy') }));
                }
            } else if (pick.kind === 'body') {
                const body = ST.galaxy.body(w.seed, pick.bodyId);
                if (body) {
                    kids.push(E('strong', { className: 'stt-map__tip-name', text: body.name }));
                    kids.push(E('span', { className: 'stt-map__tip-line', text: T('startrader.body.' + body.kind) }));
                }
            } else if (pick.kind === 'galaxy') {
                const stub = ST.galaxy.stub(w.seed, pick.g);
                if (stub) {
                    kids.push(E('strong', { className: 'stt-map__tip-name', text: stub.name }));
                    kids.push(E('span', { className: 'stt-map__tip-line', text: T('startrader.galaxy.shape.' + stub.shape) }));
                }
            } else if (pick.kind === 'gate') {
                const info = gateInfo(w, pick.g, pick.s);
                kids.push(E('strong', { className: 'stt-map__tip-name', text: info ? F('startrader.map.gate_to', { galaxy: info.toName }) : T('startrader.map.legend_gate') }));
            } else if (pick.kind === 'ship') {
                const c = sim && ST.sim ? safe(function () { return ST.sim.ent(sim, pick.entId); }, null) : null;
                if (c) {
                    kids.push(E('strong', { className: 'stt-map__tip-name', text: c.name || '' }));
                    kids.push(E('span', { className: 'stt-map__tip-line', text: T('startrader.stance.' + (c.stance || 'neutral')) }));
                }
            }
            return kids;
        }

        function onHover(pick, sx, sy) {
            const kids = tipContent(pick);
            if (!kids.length) {
                hideTip();
                return;
            }
            clear(tip);
            kids.forEach(function (k) { tip.appendChild(k); });
            tip.hidden = false;
            const vw = view.clientWidth || 0;
            const vh = view.clientHeight || 0;
            const tw = tip.offsetWidth || 0;
            const th = tip.offsetHeight || 0;
            tip.style.left = Math.max(6, Math.min(sx + 16, vw - tw - 8)) + 'px';
            tip.style.top = Math.max(6, Math.min(sy + 16, vh - th - 8)) + 'px';
        }

        function gateInfo(w, g, s) {
            const galaxy = ST.galaxy.galaxy(w.seed, g);
            const info = galaxy ? ST.routes.gateOf(galaxy, s) : null;
            if (!info) return null;
            const stub = ST.galaxy.stub(w.seed, info.toG);
            return { toG: info.toG, toName: stub ? stub.name : '' };
        }

        // ---- selection ----
        function onSelect(pick, dbl) {
            const w = world();
            if (!w) return;
            sel = pick;
            if (pick) play('click');
            if (mode === 'galaxy') {
                if (plan) {
                    plan = null;
                    view_.setRoute(null);
                }
                if (pick && pick.kind === 'system' && dbl) {
                    switchMode('system', { g: pick.g, s: pick.s });
                    return;
                }
            } else if (mode === 'universe') {
                if (pick && pick.kind === 'galaxy' && dbl) {
                    openGalaxy(pick.g);
                    return;
                }
            } else if (pick && pick.kind === 'body' && dbl && from === 'space') {
                setNavBody(pick.bodyId);
            }
            renderSide();
        }

        function openGalaxy(g) {
            mode = 'galaxy';
            plan = null;
            view_.setRoute(null);
            view_.setMode('galaxy', { g: g });
            syncModeButtons();
            homeOnce(g);
            sel = defaultSelection('galaxy');
            view_.select(sel);
            view_.setOverlay(overlay, { commodity: commodity, side: side });
            renderPicker();
            renderLegend();
            renderSide();
        }

        function selectSystem(g, s, animate) {
            sel = { kind: 'system', g: g, s: s };
            plan = null;
            view_.setRoute(null);
            if (mode === 'universe') {
                mode = 'galaxy';
                view_.setMode('galaxy', { g: g });
                syncModeButtons();
                renderLegend();
            }
            view_.select(sel);
            view_.focus({ g: g, s: s, zoom: 2.4 }, animate);
            renderSide();
        }

        // ---- search ----
        function closeResults() {
            resultBox.hidden = true;
            results = [];
        }

        function onSearchInput() {
            const w = world();
            if (!w) return;
            const g = mode === 'universe' ? w.loc.g : view_.state().g;
            results = search(w, g, input.value);
            resultIndex = 0;
            clear(resultBox);
            if (!results.length) {
                resultBox.hidden = !input.value.trim();
                if (!resultBox.hidden) resultBox.appendChild(E('div', { className: 'stt-map__result stt-map__result--empty', text: T('startrader.map.no_results') }));
                return;
            }
            const galaxy = ST.galaxy.galaxy(w.seed, g);
            results.forEach(function (r, i) {
                const sysName = galaxy.systems[r.s].name;
                resultBox.appendChild(E('button', {
                    className: i === resultIndex ? 'stt-map__result stt-is-selected' : 'stt-map__result', attrs: { type: 'button', role: 'option' },
                    on: { mousedown: function (ev) { ev.preventDefault(); }, click: function () { pickResult(i); } }
                }, [E('span', { className: 'stt-map__result-name', text: r.name }), r.dockId ? E('span', { className: 'stt-map__result-sys', text: sysName }) : null]));
            });
            resultBox.hidden = false;
        }

        function pickResult(i) {
            const w = world();
            const r = results[i];
            if (!r || !w) return;
            const g = mode === 'universe' ? w.loc.g : view_.state().g;
            closeResults();
            input.value = '';
            play('tab');
            selectSystem(g, r.s, true);
        }

        function onSearchKey(ev) {
            if (ev.key === 'Enter') {
                ev.preventDefault();
                ev.stopPropagation();
                if (results.length) pickResult(resultIndex);
            } else if (ev.key === 'Escape') {
                ev.preventDefault();
                ev.stopPropagation();
                if (!resultBox.hidden) closeResults();
                else input.blur();
            } else if ((ev.key === 'ArrowDown' || ev.key === 'ArrowUp') && results.length) {
                ev.preventDefault();
                resultIndex = (resultIndex + (ev.key === 'ArrowDown' ? 1 : results.length - 1)) % results.length;
                Array.prototype.forEach.call(resultBox.children, function (n, i) { n.classList.toggle('stt-is-selected', i === resultIndex); });
            } else {
                ev.stopPropagation();
            }
        }

        // ---- route planning and course ----
        // Frames the whole planned route (the camera moves only when part of it is out of view or tiny).
        function frameRoute(galaxy, path) {
            const st = view_.state();
            if (!st || !st.cam || !galaxy || !path.length) return;
            const cw = canvas.clientWidth || 1;
            const ch = canvas.clientHeight || 1;
            let x0 = Infinity;
            let y0 = Infinity;
            let x1 = -Infinity;
            let y1 = -Infinity;
            path.forEach(function (i) {
                const sy = galaxy.systems[i];
                if (!sy) return;
                x0 = Math.min(x0, sy.x);
                y0 = Math.min(y0, sy.y);
                x1 = Math.max(x1, sy.x);
                y1 = Math.max(y1, sy.y);
            });
            if (!(x1 >= x0)) return;
            const zoom = Math.min((cw - 110) / Math.max(40, x1 - x0), (ch - 90) / Math.max(40, y1 - y0));
            const cam = st.cam;
            const inView = ST.mapMath.toScreen(cam, 'galaxy', cw, ch, x0, y0);
            const inView2 = ST.mapMath.toScreen(cam, 'galaxy', cw, ch, x1, y1);
            const fits = inView[0] > 30 && inView[1] > 30 && inView2[0] < cw - 30 && inView2[1] < ch - 30;
            if (fits && cam.zoom <= zoom * 2.2) return;
            view_.focus({ x: (x0 + x1) / 2, y: (y0 + y1) / 2, zoom: Math.min(zoom, 2.5 * cam.z0) / cam.z0 }, true);
        }

        function planRoute() {
            const w = world();
            if (!w || !sel || sel.kind !== 'system' || sel.g !== w.loc.g || sel.s === w.loc.s) return null;
            const galaxy = ST.galaxy.galaxy(w.seed, sel.g);
            const route = galaxy ? ST.routes.plan(galaxy, w.loc.s, sel.s, shipStats(w)) : null;
            if (!route || !route.ok) {
                plan = null;
                view_.setRoute(null);
                toast(T('startrader.map.no_route'), 'warn');
                play('error');
                renderSide();
                return null;
            }
            plan = route;
            plan.target = sel.s;
            view_.setRoute({ g: sel.g, path: route.path });
            frameRoute(galaxy, route.path);
            play('tab');
            renderSide();
            return route;
        }

        // A course set with another hull (a shorter range after a purchase or a respawn) is planned again for this ship, or dropped with a
        // word to the player, before the chart shows it.
        function keepCourseFlyable(w) {
            if (!ST.course || !ST.course.get(w)) return;
            const before = ST.course.get(w).path.join(',');
            const res = safe(function () { return ST.course.step(w); }, 'none');
            if (res === 'lost') toast(T('startrader.map.course_lost'), 'warn');
            else if (res === 'replanned' && ST.course.get(w) && ST.course.get(w).path.join(',') !== before) toast(T('startrader.map.course_replanned'), 'good');
            if ((res === 'lost' || res === 'replanned') && ctx.actions && ctx.actions.changed) ctx.actions.changed('course');
        }

        function afterCourse() {
            plan = null;
            view_.setRoute(null);
            view_.invalidate();
            if (ctx.actions && ctx.actions.changed) ctx.actions.changed('course');
            renderSide();
        }

        function setCourse() {
            const w = world();
            if (!w || !sel || sel.kind !== 'system') return;
            const route = plan && plan.target === sel.s ? plan : planRoute();
            if (!route) return;
            const dest = ST.galaxy.system(w.seed, sel.g, sel.s);
            try {
                ST.course.set(w, { g: sel.g, path: route.path, toG: null });
            } catch (e) {
                toast(T('startrader.map.no_route'), 'warn');
                play('error');
                return;
            }
            play('mission_accept');
            const made = ST.course.counts(w);
            toast(F('startrader.map.course_set', { name: dest ? dest.name : '', jumps: made ? made.total : route.jumps }), 'good');
            if (from === 'space' && ctx.actions && ctx.actions.setNav) {
                const hop = ST.course.nextHop(w);
                if (hop) ctx.actions.setNav(hop.kind === 'gate' ? { kind: 'gate' } : { kind: 'jump', id: hop.s, x: 0, y: 0 });
            }
            afterCourse();
        }

        function setGateCourse() {
            const w = world();
            if (!w || !sel || sel.kind !== 'galaxy') return;
            const gp = ST.course.gatePlan(w, w.loc.g, w.loc.s, sel.g);
            if (!gp) {
                toast(T('startrader.map.no_route'), 'warn');
                play('error');
                return;
            }
            try {
                ST.course.set(w, { g: w.loc.g, path: gp.path, toG: sel.g });
            } catch (e) {
                toast(T('startrader.map.no_route'), 'warn');
                play('error');
                return;
            }
            const stub = ST.galaxy.stub(w.seed, sel.g);
            play('mission_accept');
            const made = ST.course.counts(w);
            toast(F('startrader.map.course_set_gate', { name: stub ? stub.name : '', hops: made ? made.hops : 0, jumps: made ? made.jumps : gp.jumps }), 'good');
            if (from === 'space' && ctx.actions && ctx.actions.setNav) {
                const hop = ST.course.nextHop(w);
                if (hop) ctx.actions.setNav(hop.kind === 'gate' ? { kind: 'gate' } : { kind: 'jump', id: hop.s, x: 0, y: 0 });
            }
            afterCourse();
        }

        function clearCourse() {
            const w = world();
            if (!w) return;
            ST.course.clear(w);
            play('click');
            afterCourse();
        }

        function setNavBody(bodyId, quiet) {
            if (from !== 'space' || !ctx.actions || !ctx.actions.setNav) return Promise.resolve(false);
            const b = sim && Array.isArray(sim.bodies) ? sim.bodies.find(function (e) { return e.id === bodyId; }) : null;
            return Promise.resolve(ctx.actions.setNav({ kind: 'body', id: bodyId, x: b ? b.x : 0, y: b ? b.y : 0 })).then(function (ok) {
                if (ok !== false) {
                    view_.invalidate();
                    if (!quiet) {
                        play('message');
                        toast(T('startrader.map.nav_set'), 'good');
                    }
                }
                return ok !== false;
            });
        }

        // A world row or port card of the side panel selects its body exactly like the icon on the canvas does.
        function selectBody(g, s, bodyId) {
            if (mode !== 'system') return false;
            const pick = { kind: 'body', g: g, s: s, bodyId: bodyId };
            view_.select(pick);
            onSelect(pick, false);
            return true;
        }

        function close() {
            const a = ctx.actions;
            if (!a) return;
            if (a.back) a.back();
            else if (a.closeOverlay) a.closeOverlay();
        }

        // ---- side panel (cards live in screens-map-side.js) ----
        let cardSet = null;
        function cards() {
            if (!cardSet) {
                cardSet = ST.mapSide.build({
                    ctx: ctx, sim: function () { return sim; }, E: E, el: el, T: T, F: F, num: num, head: sideHead, body: sideBody, repaints: repaints,
                    iconCanvas: iconCanvas, emblemCanvas: emblemCanvas, pips: pips, kv: kv, section: section,
                    selectBody: selectBody, canSelect: function () { return mode === 'system'; },
                    setNav: setNavBody, world: world, toast: toast, close: close
                });
            }
            return cardSet;
        }

        // The planned route's numbers open the body of the side panel, above the card.
        function planBlock(w) {
            if (!(plan && sel && sel.kind === 'system' && plan.target === sel.s)) return;
            const box = E('div', { className: 'stt-map__plan' }, [
                E('div', { className: 'stt-map__route stt-num', text: F('startrader.map.route', { jumps: plan.jumps, days: num(plan.days, 1), fuel: num(plan.fuel, 1) }) })
            ]);
            if (plan.fuel > w.player.ship.fuel) box.appendChild(E('div', { className: 'stt-map__warn', text: T('startrader.map.route_fuel') }));
            sideBody.appendChild(box);
        }

        function renderFoot(w) {
            const mine = !!ST.course.get(w);
            const fresh = E('div', {});
            fresh.appendChild(cards().courseLine(w));
            const row = E('div', { className: 'stt-map__actions' });
            if (mode === 'galaxy' && sel && sel.kind === 'system') {
                const home = sel.g === w.loc.g;
                const same = sel.s === w.loc.s;
                row.appendChild(button(T('startrader.map.plan'), 'secondary', function () { planRoute(); }, !home || same));
                row.appendChild(button(T('startrader.map.set_course'), 'primary', setCourse, !home || same));
                if (!home) fresh.appendChild(E('div', { className: 'stt-map__note', text: T('startrader.map.other_galaxy') }));
            } else if (mode === 'universe' && sel && sel.kind === 'galaxy') {
                if (sel.g !== w.loc.g) row.appendChild(button(T('startrader.map.gate_course'), 'primary', setGateCourse, !ST.course.gatePlan(w, w.loc.g, w.loc.s, sel.g)));
                row.appendChild(button(T('startrader.map.open_galaxy'), 'secondary', function () { openGalaxy(sel.g); }, false));
            } else if (mode === 'system' && from === 'space' && sel && sel.kind === 'body') {
                row.appendChild(button(T('startrader.map.set_nav'), 'primary', function () { setNavBody(sel.bodyId); }, false));
                row.appendChild(button(T('startrader.map.fly_there'), 'secondary', function () { cards().flyThere(sel.bodyId); }, false));
            }
            if (mine) row.appendChild(button(T('startrader.map.clear_course'), 'ghost', clearCourse, false));
            // the buttons are kept while the same set is wanted (a press that began on one must end on it);
            // their handlers read the current selection when they run
            const rsig = Array.prototype.map.call(row.children, function (b) {
                return (b.textContent || '') + '/' + (b.disabled ? 1 : 0) + '/' + b.className;
            }).join('|') + '#' + mode + '#' + (sel ? sel.kind : '');
            clear(footLines);
            Array.prototype.slice.call(fresh.children).forEach(function (n) { footLines.appendChild(n); });
            if (!(footRow && footRow.sig === rsig && footRow.node.parentNode === sideFoot)) {
                footRow = { sig: rsig, node: row };
                clear(sideFoot);
                sideFoot.appendChild(footLines);
                sideFoot.appendChild(row);
            }
        }

        function renderSide() {
            repaints.length = 0;
            clear(sideHead);
            clear(sideBody);
            const w = world();
            if (!w) { clear(sideFoot); footRow = null; return; }
            let ok = false;
            planBlock(w);
            try {
                ok = renderCard(w);
            } catch (e) {
                clear(sideHead);
                clear(sideBody);
                planBlock(w);
                ok = false;
            }
            if (!ok) {
                sideHead.appendChild(E('h3', { className: 'stt-map__name', text: T('startrader.map.title') }));
                sideBody.appendChild(E('p', { className: 'stt-map__hint', text: T('startrader.map.hint') }));
                sideBody.appendChild(E('p', { className: 'stt-map__keys', text: T(asTab ? 'startrader.map.keys_hub' : 'startrader.map.keys') }));
            }
            renderFoot(w);
        }

        function renderCard(w) {
            let ok = false;
            if (sel && sel.kind === 'galaxy') ok = cards().galaxyCard(w, sel.g);
            else if (sel && sel.kind === 'body') ok = cards().bodyCard(w, sel);
            else if (sel && sel.kind === 'gate') ok = cards().gateCard(w, sel.g, sel.s);
            else if (sel && sel.kind === 'ship') ok = cards().shipCard(sel.entId);
            else if (sel && sel.kind === 'system') {
                ok = cards().systemCard(w, sel.g, sel.s);
            }
            return ok;
        }

        // ---- keys ----
        function key(ev) {
            if (!shown) return false;
            if (ev.target === input || (root.document && root.document.activeElement === input)) return false;
            if (ev.ctrlKey || ev.metaKey || ev.altKey) return false;
            const k = ev.key;
            if (asTab && (k === 'Escape' || k === 'm' || k === 'M' || (k.length === 1 && k >= '1' && k <= '9'))) return false;
            if (k === 'Escape' || k === 'm' || k === 'M') {
                close();
                return true;
            }
            if (k === '1' || k === '2' || k === '3') {
                switchMode(MODES[Number(k) - 1]);
                return true;
            }
            if (k === 'o' || k === 'O') {
                if (mode === 'galaxy') chooseOverlay(OVERLAYS[(OVERLAYS.indexOf(overlay) + 1) % OVERLAYS.length], false);
                return true;
            }
            if (k === '/') {
                if (!input.disabled) input.focus();
                ev.preventDefault();
                return true;
            }
            if (k === 'Enter') {
                if (mode === 'galaxy' && sel && sel.kind === 'system') {
                    if (plan && plan.target === sel.s) setCourse();
                    else planRoute();
                } else if (mode === 'universe' && sel && sel.kind === 'galaxy' && sel.g !== (world() || { loc: {} }).loc.g) {
                    setGateCourse();
                }
                return true;
            }
            return view_.key(ev);
        }

        // ---- screen interface ----
        function show(params) {
            const p = params || {};
            const w = world();
            if (!w) return;
            from = p.from === 'space' ? 'space' : 'hub';
            asTab = from === 'hub' && p.tab === true;
            closeBtn.hidden = asTab;
            sim = p.sim || (from === 'space' && ctx.sim ? ctx.sim() : null);
            mode = MODES.indexOf(p.mode) >= 0 ? p.mode : (from === 'space' ? 'system' : 'galaxy');
            plan = null;
            keepCourseFlyable(w);
            shown = true;
            mvOpts.accent = token('--stt-h-accent', FALLBACK_ACCENT);
            mvOpts.ink = token('--stt-h-ink', FALLBACK_INK);
            mvOpts.dim = token('--stt-h-ink-dim', FALLBACK_DIM);
            mvOpts.labels = { 'startrader.map.jump_zone': T('startrader.map.jump_zone') };
            input.placeholder = placeholderFor();
            view_.setLabels(mvOpts.labels);
            paused.hidden = from !== 'space';
            view_.setSim(sim);
            view_.setRoute(null);
            view_.setActive(true);
            const target = typeof p.g === 'number' ? { g: p.g, s: typeof p.s === 'number' ? p.s : undefined } : (typeof p.s === 'number' ? { g: w.loc.g, s: p.s } : undefined);
            pickerOpen = pickerOpen && mode === 'galaxy';
            view_.setMode(mode, target);
            view_.setOverlay(overlay, { commodity: commodity, side: side });
            view_.resize();
            homed.clear();
            if (mode === 'galaxy' && (!target || target.g === w.loc.g)) homeOnce(w.loc.g);
            else if (mode === 'system' && !target) view_.focus({ g: w.loc.g, s: w.loc.s }, false);
            if (target && typeof target.s === 'number' && mode === 'galaxy') view_.focus({ g: target.g, s: target.s, zoom: 2.4 }, false);
            sel = target && typeof target.s === 'number' && mode !== 'universe' ? { kind: 'system', g: target.g, s: target.s } : defaultSelection(mode, target);
            view_.select(sel);
            syncModeButtons();
            OVERLAYS.forEach(function (o) { overlayBtns[o].setAttribute('aria-pressed', o === overlay ? 'true' : 'false'); });
            renderPicker();
            renderLegend();
            renderSide();
            hideTip();
            view_.render();
        }

        function hide() {
            shown = false;
            view_.setActive(false);
            hideTip();
            closeResults();
        }

        function refresh() {
            if (!shown) return;
            const w = world();
            if (!w) return;
            if (plan && sel && sel.kind === 'system') {
                plan = null;
                view_.setRoute(null);
            }
            view_.invalidate();
            renderLegend();
            renderSide();
            view_.render();
        }

        function dispose() {
            own.abort();
            unsubs.forEach(function (fn) { if (typeof fn === 'function') safe(fn, null); });
            unsubs.length = 0;
            if (sizeWatch) sizeWatch.disconnect();
            view_.dispose();
        }

        return { root: root_, show: show, hide: hide, refresh: refresh, dispose: dispose, key: key };
    }

    ST.screens.map = { create: create, panel: panel, tooltip: tooltip, search: search };
})(typeof window !== 'undefined' ? window : globalThis);

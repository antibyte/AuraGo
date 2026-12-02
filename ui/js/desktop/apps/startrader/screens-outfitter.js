/* StarTrader screens-outfitter: the outfitter screen (top-view blueprint with slot markers, slot list, item shop, ammunition, repair and refuel). Pure at load time. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const OM = ST.outfitterModel;
    const TABS = OM.TABS;
    const DELTA_DIGITS = OM.DELTA_DIGITS;
    const MARK_GAP = OM.MARK_GAP;
    const MARK_EDGE = OM.MARK_EDGE;
    const HIT_RADIUS = OM.HIT_RADIUS;
    const kindOfTab = OM.kindOfTab;
    const category = OM.category;
    const ammoCap = OM.ammoCap;
    const fillUnits = OM.fillUnits;
    const delta = OM.delta;
    const spread = OM.spread;
    const markers = OM.markers;
    const model = OM.model;

    function G() {
        return ST.screensG;
    }

    // ---- screen -----------------------------------------------------------------------------------

    function create(ctx) {
        const g = G();
        const ac = g.scope(ctx);
        const signal = ac.signal;
        const b = g.builder(ctx, signal);
        const h = b.h;
        const state = {
            shown: false, m: null, sel: null, tab: 'primary', item: null, ammoN: null, tok: null, mk: [], hover: -1,
            slotIcons: [], itemIcons: [], busy: false
        };

        // -- skeleton
        const bd = g.backdrop(ctx, b, signal);
        const bpC = g.canvas(ctx, 360, 320, 'stt-outfit-bpcanvas');
        const tip = h('div', { className: 'stt-outfit-tip' });
        tip.hidden = true;
        const bpBox = h('div', { className: 'stt-outfit-bpbox' }, [bpC.el, tip]);
        const utilStrip = h('div', { className: 'stt-outfit-utilstrip' });
        const bpPanel = b.panel({ titleKey: 'startrader.outfit.blueprint', className: 'stt-outfit-bppanel', children: [bpBox, utilStrip] });

        const slotList = h('div', { className: 'stt-outfit-slotlist stt-g-scroll' });
        const staff = g.staffStrip(ctx, b, signal, 'shipwright', 'startrader.yard.shipwright_role');
        const slotPanel = b.panel({ titleKey: 'startrader.outfit.slots', className: 'stt-outfit-slotpanel', children: [slotList, staff.root] });

        const tabs = {};
        const tabRow = h('div', { className: 'stt-outfit-tabs', attrs: { role: 'tablist' } }, TABS.map(function (tab) {
            tabs[tab] = h('button', {
                className: 'stt-outfit-tab', attrs: { type: 'button', role: 'tab' },
                text: ctx.t('startrader.outfit.cat_' + tab),
                on: { click: function () { g.play(ctx, 'ui.tab'); setTab(tab); } }
            });
            return tabs[tab];
        }));
        const itemList = h('div', { className: 'stt-outfit-itemlist stt-g-scroll', attrs: { role: 'listbox' } });
        const itemPanel = b.panel({ titleKey: 'startrader.outfit.items', className: 'stt-outfit-itempanel', children: [tabRow, itemList] });

        // bottom bar
        const deltaRow = h('div', { className: 'stt-outfit-deltas' });
        const detailLine = h('div', { className: 'stt-outfit-detail' });
        const installBtn = b.btn({ kind: 'primary', label: ctx.t('startrader.outfit.install'), className: 'stt-outfit-installbtn', onClick: function () { install(); } });
        const removeBtn = b.btn({ label: ctx.t('startrader.outfit.remove'), className: 'stt-outfit-removebtn', onClick: function () { remove(); } });
        const ammoMinus = b.btn({ label: '−', size: 'sm', silent: false, className: 'stt-outfit-step', onClick: function () { stepAmmo(-1); } });
        const ammoPlus = b.btn({ label: '+', size: 'sm', className: 'stt-outfit-step', onClick: function () { stepAmmo(1); } });
        ammoMinus.setAttribute('aria-label', ctx.t('startrader.outfit.ammo_less'));
        ammoPlus.setAttribute('aria-label', ctx.t('startrader.outfit.ammo_more'));
        const ammoVal = h('span', { className: 'stt-outfit-ammoval' });
        const ammoCost = h('span', { className: 'stt-outfit-ammocost' });
        const ammoBuy = b.btn({ label: ctx.t('startrader.outfit.buy_ammo'), size: 'sm', className: 'stt-outfit-ammobuy', onClick: function () { buyAmmo(); } });
        const ammoBox = h('div', { className: 'stt-outfit-ammo' }, [
            h('span', { className: 'stt-outfit-ammolabel', text: ctx.t('startrader.outfit.ammo') }), ammoMinus, ammoVal, ammoPlus, ammoCost, ammoBuy
        ]);
        ammoBox.hidden = true;
        const actions = h('div', { className: 'stt-outfit-actions' }, [installBtn, removeBtn, ammoBox]);

        const repairIcon = b.icon(28);
        const repairText = h('span', { className: 'stt-outfit-svctext' });
        const repairBtn = b.btn({ label: ctx.t('startrader.outfit.repair'), size: 'sm', className: 'stt-outfit-repairbtn', onClick: function () { repair(); } });
        const fuelIcon = b.icon(28);
        const fuelText = h('span', { className: 'stt-outfit-svctext' });
        const fuelOne = b.btn({ label: ctx.t('startrader.outfit.fuel_one'), size: 'sm', className: 'stt-outfit-fuelone', onClick: function () { refuel(true); } });
        const fuelFill = b.btn({ label: ctx.t('startrader.outfit.fill'), size: 'sm', className: 'stt-outfit-fuelfill', onClick: function () { refuel(false); } });
        const services = h('div', { className: 'stt-outfit-services' }, [
            h('span', { className: 'stt-outfit-svclabel', text: ctx.t('startrader.outfit.services') }),
            h('div', { className: 'stt-outfit-svc' }, [repairIcon.el, repairText, repairBtn]),
            h('div', { className: 'stt-outfit-svc' }, [fuelIcon.el, fuelText, fuelOne, fuelFill])
        ]);
        const bottom = h('section', { className: 'stt-g-panel stt-outfit-bottom' }, [deltaRow, detailLine, actions, services]);

        const stage = h('div', { className: 'stt-outfit-stage' }, [bpPanel.root, slotPanel.root, itemPanel.root, bottom]);
        const rootEl = h('section', { className: 'stt-screen stt-g stt-outfitter' }, [bd.el, h('div', { className: 'stt-g-scrim' }), stage]);

        // -- data
        function slotRow(sel) {
            const s = sel || state.sel;
            const rows = state.m ? state.m.slots : [];
            for (let i = 0; i < rows.length; i++) if (s && rows[i].slot === s.slot && rows[i].index === s.index) return rows[i];
            return null;
        }

        function itemRow(id) {
            const rows = state.m ? state.m.items : [];
            for (let i = 0; i < rows.length; i++) if (rows[i].id === id) return rows[i];
            return null;
        }

        function visibleItems() {
            return state.m ? state.m.items.filter(function (r) { return r.cat === state.tab; }) : [];
        }

        function load() {
            const world = ctx.world();
            const dock = ctx.dock();
            state.m = null;
            if (world && dock && world.player) {
                try {
                    state.m = model(world, dock, { slot: kindOfTab(state.tab), index: state.sel ? state.sel.index : 0 });
                } catch (e) {
                    state.m = null;
                }
            }
            if (!state.m) return;
            if (!state.sel) {
                const first = state.m.slots[0] || null;
                state.sel = first ? { slot: first.slot, index: first.index } : null;
                if (first) state.tab = first.slot === 'utility' ? (kindOfTab(state.tab) === 'utility' ? state.tab : 'defence') : first.slot;
            } else if (!slotRow()) {
                const same = state.m.slots.filter(function (r) { return r.slot === state.sel.slot; });
                if (same.length) state.sel = { slot: same[0].slot, index: same[same.length - 1].index < state.sel.index ? same[same.length - 1].index : same[0].index };
            }
            const vis = visibleItems();
            if (!state.item || !vis.some(function (r) { return r.id === state.item; })) {
                let pick = null;
                vis.forEach(function (r) { if (!pick && r.ok && r.fits) pick = r; });
                const cur = slotRow();
                if (!pick && cur && cur.item) pick = vis.filter(function (r) { return r.id === cur.item; })[0] || null;
                if (!pick) pick = vis[0] || null;
                state.item = pick ? pick.id : null;
            }
        }

        // Another empty slot of the same kind that takes the item (the core fits a second copy there).
        function spareSlot(row, cur) {
            const world = ctx.world();
            if (!state.m || !world || !row || !cur) return null;
            const list = state.m.slots.filter(function (r) { return r.slot === cur.slot && !r.item && r.index !== cur.index; });
            for (let i = 0; i < list.length; i++) {
                const chk = ST.ships.canFit(world.player.ship, list[i].slot, list[i].index, row.id);
                if (chk && chk.ok) return list[i];
            }
            return null;
        }

        // What an install costs: the listed price plus the ammunition fill of a new launcher, less the refund of the replaced item.
        function canInstall(row, cur) {
            const world = ctx.world();
            if (!state.m || state.m.tier < 1 || !row || !cur || !world) return { ok: false, reason: null };
            let target = cur;
            let spare = null;
            if (cur.item === row.id) {
                // the item sits in the selected slot: a second copy goes into another free slot of the same kind, else nothing is offered
                spare = spareSlot(row, cur);
                if (!spare || !row.ok) return { ok: false, reason: 'fitted' };
                target = spare;
            }
            // the core's quote is the only price: its refusal (stock, tech, fit, space, credits) is the reason shown
            const q = OM.quoteInstall(world, target.slot, target.index, row);
            if (!q.ok && q.reason && q.reason !== 'no_credits') return { ok: false, reason: q.reason, quote: q };
            if (!q.ok) return spare ? { ok: false, reason: 'fitted' } : { ok: false, reason: 'no_credits', quote: q };
            return spare ? { ok: true, reason: null, second: true, target: spare, quote: q } : { ok: true, reason: null, quote: q };
        }

        // -- icons and painting
        const staticIcons = [{ c: repairIcon, ref: ['equip-7', 5] }, { c: fuelIcon, ref: ['goods-2', 1] }];

        function iconCanvas(bucket, ref, px) {
            const c = b.icon(px);
            bucket.push({ c: c, ref: ref });
            return c;
        }

        function paintIcons() {
            state.slotIcons.concat(state.itemIcons, staticIcons).forEach(function (ic) {
                if (!ic.c.c2d) return;
                ic.c.c2d.clearRect(0, 0, ic.c.w, ic.c.h);
                if (ic.ref) g.drawIcon(ic.c.c2d, ic.ref, 0, 0, ic.c.w);
            });
        }

        function itemIcon(id) {
            const eq = id ? ST.equipment.get(id) : null;
            return eq ? eq.icon : null;
        }

        function paintBlueprint() {
            const c = bpC;
            const tok = state.tok;
            const world = ctx.world();
            if (!c.c2d || !tok || !world || !world.player) return;
            const ship = world.player.ship;
            g.drawBlueprint(c.c2d, c.w, c.h, tok);
            const drawn = g.shipDraw(ctx, c.c2d, ship.hull, 'top', ship.livery, c.w / 2, c.h / 2, c.w * 0.78, c.h * 0.86);
            const info = drawn ? drawn.info : null;
            const iw = info ? info.w : 384;
            const ih = info ? info.h : 384;
            const k = drawn ? drawn.k : Math.min(c.w * 0.78 / iw, c.h * 0.86 / ih);
            const pts = markers(ship.hull, info).map(function (m) {
                return { slot: m.slot, index: m.index, x: c.w / 2 + (m.x - iw / 2) * k, y: c.h / 2 + (m.y - ih / 2) * k };
            });
            spread(pts, c.w, c.h, MARK_GAP, MARK_EDGE);
            state.mk = pts;
            const x = c.c2d;
            x.font = '700 9px ' + tok.font;
            x.textAlign = 'center';
            x.textBaseline = 'middle';
            pts.forEach(function (p, i) {
                const row = slotRow({ slot: p.slot, index: p.index });
                const sel = !!state.sel && state.sel.slot === p.slot && state.sel.index === p.index;
                const full = !!(row && row.item);
                const ring = sel ? tok.accent : tok.bpInk;
                x.beginPath();
                x.arc(p.x, p.y, 10, 0, Math.PI * 2);
                if (full) {
                    x.globalAlpha = sel ? 1 : 0.88;
                    x.fillStyle = ring;
                    x.fill();
                    x.globalAlpha = 1;
                } else {
                    x.globalAlpha = 0.28;
                    x.fillStyle = tok.bg;
                    x.fill();
                    x.globalAlpha = 1;
                }
                x.lineWidth = sel ? 3 : (i === state.hover ? 2 : 1.5);
                x.strokeStyle = ring;
                x.setLineDash(full ? [] : [3, 3]);
                x.stroke();
                x.setLineDash([]);
                x.fillStyle = full ? tok.bg : ring;
                x.fillText(ctx.t('startrader.outfit.abbr_' + p.slot) + (p.index + 1), p.x, p.y + 0.5);
            });
        }

        function paintAll() {
            paintBlueprint();
            paintIcons();
        }

        const repaint = g.scheduler(function () { if (state.shown) paintAll(); }, signal);

        // -- render
        function slotLabel(slot, index) {
            return ctx.fill('startrader.outfit.slot_' + slot, { n: index + 1 });
        }

        function itemName(id) {
            return ctx.t(ST.equipment.nameKey(id));
        }

        function renderSlots() {
            const m = state.m;
            slotList.replaceChildren();
            utilStrip.replaceChildren();
            state.slotIcons = [];
            if (!m) return;
            m.slots.forEach(function (r) {
                const on = !!state.sel && state.sel.slot === r.slot && state.sel.index === r.index;
                const ic = iconCanvas(state.slotIcons, itemIcon(r.item), 32);
                const lines = [
                    h('span', { className: 'stt-outfit-slot__name', text: slotLabel(r.slot, r.index) }),
                    h('span', { className: 'stt-outfit-slot__item', text: r.item ? itemName(r.item) : ctx.t('startrader.outfit.empty') })
                ];
                const kids = [ic.el, h('span', { className: 'stt-outfit-slot__text' }, lines)];
                if (r.ammoCap) {
                    kids.push(h('span', {
                        className: ['stt-outfit-slot__ammo', r.ammo < r.ammoCap ? 'stt-low' : null],
                        text: ctx.fill('startrader.outfit.ammo_count', { n: r.ammo, cap: r.ammoCap })
                    }));
                }
                slotList.appendChild(h('button', {
                    className: ['stt-outfit-slot', on ? 'stt-sel' : null, r.item ? 'stt-full' : null], attrs: { type: 'button', 'aria-pressed': on ? 'true' : 'false' },
                    on: { click: function () { selectSlot(r.slot, r.index); } }
                }, kids));
                if (r.slot === 'utility') {
                    utilStrip.appendChild(h('button', {
                        className: ['stt-outfit-chip', on ? 'stt-sel' : null, r.item ? 'stt-full' : null], attrs: { type: 'button' },
                        text: ctx.t('startrader.outfit.abbr_utility') + (r.index + 1) + (r.item ? ' ' + itemName(r.item) : ''),
                        on: { click: function () { selectSlot(r.slot, r.index); } }
                    }));
                }
            });
            utilStrip.hidden = !utilStrip.childNodes.length;
        }

        function renderItems() {
            const m = state.m;
            itemList.replaceChildren();
            state.itemIcons = [];
            TABS.forEach(function (tab) {
                tabs[tab].classList.toggle('stt-sel', tab === state.tab);
                tabs[tab].setAttribute('aria-selected', tab === state.tab ? 'true' : 'false');
            });
            // the active tab stays in view when the row scrolls sideways
            const act = tabs[state.tab];
            if (act && tabRow.scrollWidth > tabRow.clientWidth) {
                if (act.offsetLeft < tabRow.scrollLeft) tabRow.scrollLeft = act.offsetLeft;
                else if (act.offsetLeft + act.offsetWidth > tabRow.scrollLeft + tabRow.clientWidth) tabRow.scrollLeft = act.offsetLeft + act.offsetWidth - tabRow.clientWidth;
            }
            if (!m) return;
            if (m.tier < 1) {
                itemList.appendChild(h('p', { className: 'stt-g-empty', text: ctx.t('startrader.outfit.no_outfitter') }));
                return;
            }
            const vis = visibleItems();
            const cur = slotRow();
            if (!vis.length) {
                itemList.appendChild(h('p', { className: 'stt-g-empty', text: ctx.t('startrader.outfit.no_items') }));
                return;
            }
            if (!cur) itemList.appendChild(h('p', { className: 'stt-g-note', text: ctx.t('startrader.outfit.no_slots') }));
            vis.forEach(function (r) {
                const eq = ST.equipment.get(r.id);
                const on = r.id === state.item;
                const chk = canInstall(r, cur);
                const fitted = !!cur && cur.item === r.id;
                let status = '';
                if (fitted) status = ctx.t('startrader.outfit.fitted');
                else if (!r.ok) status = g.reasonText(ctx, r.reason);
                else if (cur && !r.fits) status = g.reasonText(ctx, r.fitReason);
                const ic = iconCanvas(state.itemIcons, eq.icon, 36);
                const info = [
                    h('span', { className: 'stt-outfit-item__name', text: itemName(r.id) }),
                    h('span', { className: 'stt-outfit-item__meta', text: ctx.fill('startrader.outfit.item_meta', { tier: eq.tier, mass: eq.mass }) })
                ];
                if (r.elite) info.push(h('span', { className: 'stt-outfit-item__elite', text: ctx.t('startrader.outfit.elite') }));
                if (status) info.push(h('span', { className: 'stt-outfit-item__status', text: status }));
                itemList.appendChild(h('button', {
                    className: ['stt-outfit-item', on ? 'stt-sel' : null, !chk.ok && !fitted ? 'stt-locked' : null, fitted ? 'stt-full' : null],
                    attrs: { type: 'button', role: 'option', 'aria-selected': on ? 'true' : 'false', title: ctx.t(ST.equipment.descKey(r.id)) },
                    on: { click: function () { selectItem(r.id); } }
                }, [ic.el, h('span', { className: 'stt-outfit-item__text' }, info), h('span', { className: 'stt-outfit-item__price', text: ctx.fmt.credits(r.price) })]));
            });
        }

        function fmtDelta(d) {
            const digits = DELTA_DIGITS[d.stat] || 0;
            const v = ST.util.round(Math.abs(d.to - d.from), digits);
            const arrow = d.better > 0 ? ' ▲' : (d.better < 0 ? ' ▼' : '');
            return ctx.t('startrader.stat.' + d.stat) + ' ' + (d.to >= d.from ? '+' : '−') + ctx.fmt.num(v, digits) + arrow;
        }

        function renderBottom() {
            const m = state.m;
            const world = ctx.world();
            deltaRow.replaceChildren();
            detailLine.textContent = '';
            ammoBox.hidden = true;
            if (!m || !world) return;
            const cur = slotRow();
            const row = itemRow(state.item);
            const ship = world.player.ship;
            const credits = world.player.credits;
            const locked = m.tier < 1;
            // deltas
            let ds = [];
            let removal = false;
            if (cur && row && cur.item !== row.id && row.fits && !locked) {
                ds = delta(ship, cur.slot, cur.index, row.id);
            } else if (cur && cur.item) {
                ds = delta(ship, cur.slot, cur.index, null);
                removal = true;
            }
            if (ds.length) {
                deltaRow.appendChild(h('span', { className: 'stt-outfit-deltalabel', text: ctx.t(removal ? 'startrader.outfit.if_removed' : 'startrader.outfit.if_installed') }));
                ds.forEach(function (d) {
                    deltaRow.appendChild(h('span', { className: ['stt-outfit-delta', d.better > 0 ? 'stt-up' : (d.better < 0 ? 'stt-down' : null)], text: fmtDelta(d), attrs: { title: ctx.t('startrader.statinfo.' + d.stat) } }));
                });
            }
            if (row && !locked) detailLine.textContent = itemName(row.id) + ' — ' + ctx.t(ST.equipment.descKey(row.id));
            // install / remove
            const chk = canInstall(row, cur);
            const rq = cur && cur.item ? OM.quoteRemove(world, cur.slot, cur.index) : null;
            const refund = rq ? rq.refund : 0;
            // a refusal for lack of credits stays clickable: the shipwright answers
            const poor = !chk.ok && chk.reason === 'no_credits';
            installBtn.disabled = !chk.ok && !poor;
            installBtn.classList.toggle('stt-is-disabled', poor);
            installBtn.setAttribute('aria-disabled', chk.ok ? 'false' : 'true');
            // what the button says is what the core does: a second copy, the plain install, or "Already fitted" with no price
            const gross = chk.quote ? chk.quote.price + chk.quote.ammoCost : (row ? row.price : 0);
            if (chk.second) installBtn.textContent = ctx.fill('startrader.outfit.install_second_price', { price: ctx.fmt.credits(gross) });
            else if (chk.reason === 'fitted') installBtn.textContent = ctx.t('startrader.outfit.fitted');
            else installBtn.textContent = row ? ctx.fill('startrader.outfit.install_price', { price: ctx.fmt.credits(gross) }) : ctx.t('startrader.outfit.install');
            installBtn.title = chk.ok || !chk.reason ? '' : (chk.reason === 'fitted' ? ctx.t('startrader.outfit.fitted') : g.reasonText(ctx, chk.reason));
            if (!installBtn.title && chk.quote && chk.quote.ammoCost > 0) installBtn.title = ctx.fill('startrader.outfit.install_ammo_note', { ammo: ctx.fmt.credits(chk.quote.ammoCost) });
            removeBtn.disabled = locked || !rq || !rq.ok;
            removeBtn.title = rq && !rq.ok && rq.reason ? g.reasonText(ctx, rq.reason) : '';
            removeBtn.textContent = cur && cur.item ? ctx.fill('startrader.outfit.remove_refund', { credits: ctx.fmt.credits(refund) }) : ctx.t('startrader.outfit.remove');
            // ammunition
            const eq = cur && cur.item ? ST.equipment.get(cur.item) : null;
            if (eq && eq.weapon && eq.weapon.ammo > 0 && cur.ammoCap) {
                const room = cur.ammoCap - (cur.ammo || 0);
                const price = eq.weapon.ammoPrice || 0;
                const afford = price > 0 ? Math.floor(credits / price) : room;
                const max = locked ? 0 : Math.max(0, room);
                if (max < 1) {
                    state.ammoN = 0;
                } else {
                    if (state.ammoN === null) state.ammoN = Math.min(max, afford);
                    state.ammoN = Math.max(1, Math.min(state.ammoN, max));
                }
                ammoBox.hidden = false;
                ammoVal.textContent = ctx.fmt.num(state.ammoN);
                ammoCost.textContent = ctx.fmt.credits(state.ammoN * price);
                ammoMinus.disabled = max < 1 || state.ammoN <= 1;
                ammoPlus.disabled = max < 1 || state.ammoN >= max;
                const broke = max >= 1 && state.ammoN * price > credits;
                ammoBuy.disabled = max < 1 || broke;
                ammoBuy.title = max < 1 ? g.reasonText(ctx, 'full') : (broke ? g.reasonText(ctx, 'no_credits') : '');
            } else {
                state.ammoN = null;
            }
            // services
            const sv = m.services;
            repairText.textContent = ctx.fill('startrader.outfit.hull_line', { hp: ctx.fmt.num(Math.floor(sv.hp)), max: ctx.fmt.num(sv.maxHp) });
            repairBtn.textContent = sv.repairCost > 0 ? ctx.fill('startrader.outfit.repair_price', { price: ctx.fmt.credits(sv.repairCost) }) : ctx.t('startrader.outfit.repair');
            repairBtn.disabled = sv.repairCost <= 0;
            fuelText.textContent = ctx.fill('startrader.outfit.fuel_line', { fuel: ctx.fmt.num(ST.util.round(sv.fuel, 1), 1), cap: ctx.fmt.num(ST.util.round(sv.fuelCap, 1), 1) });
            const one = Math.min(1, sv.fillUnits);
            fuelOne.disabled = one <= 0;
            // a full tank disables both buttons and shows no price at all
            fuelOne.textContent = one > 0 ? ctx.fill('startrader.outfit.fuel_one_price', { price: ctx.fmt.credits(Math.ceil(one * sv.fuelPrice)) }) : ctx.t('startrader.outfit.fuel_one');
            fuelFill.disabled = sv.fillUnits <= 0;
            fuelFill.textContent = sv.fillUnits > 0 ? ctx.fill('startrader.outfit.fill_price', { price: ctx.fmt.credits(Math.ceil(sv.fillUnits * sv.fuelPrice)) }) : ctx.t('startrader.outfit.fill');
        }

        function render() {
            const world = ctx.world();
            bd.set('room-outfitter');
            rootEl.classList.toggle('stt-readonly', !!state.m && state.m.tier < 1);
            renderSlots();
            renderItems();
            renderBottom();
            if (world) paintAll();
        }

        // -- selection
        function selectSlot(slot, index) {
            g.play(ctx, 'ui.click');
            state.sel = { slot: slot, index: index };
            if (slot === 'utility') {
                if (kindOfTab(state.tab) !== 'utility') state.tab = 'defence';
            } else {
                state.tab = slot;
            }
            state.item = null;
            state.ammoN = null;
            load();
            render();
        }

        function setTab(tab) {
            state.tab = tab;
            const kind = kindOfTab(tab);
            if (!state.sel || state.sel.slot !== kind) {
                const first = state.m ? state.m.slots.filter(function (r) { return r.slot === kind; })[0] : null;
                state.sel = first ? { slot: first.slot, index: first.index } : { slot: kind, index: 0 };
                state.ammoN = null;
            }
            state.item = null;
            load();
            render();
        }

        function selectItem(id) {
            if (id === state.item) return;
            g.play(ctx, 'ui.click');
            state.item = id;
            renderItems();
            renderBottom();
            paintIcons();
        }

        function moveItem(dir) {
            const vis = visibleItems();
            if (!vis.length) return;
            let i = -1;
            vis.forEach(function (r, k) { if (r.id === state.item) i = k; });
            const next = Math.max(0, Math.min(vis.length - 1, i + dir));
            state.item = vis[next].id;
            renderItems();
            renderBottom();
            paintIcons();
            const node = itemList.querySelector('.stt-sel');
            if (node && node.scrollIntoView) node.scrollIntoView({ block: 'nearest' });
        }

        function cycleSlot(dir) {
            const rows = state.m ? state.m.slots : [];
            if (!rows.length) return;
            let i = -1;
            rows.forEach(function (r, k) { if (state.sel && r.slot === state.sel.slot && r.index === state.sel.index) i = k; });
            const next = rows[(i + dir + rows.length) % rows.length];
            selectSlot(next.slot, next.index);
        }

        // -- actions
        function done(res, okKey, params, sfx) {
            const ok = g.result(ctx, res, okKey, params, sfx, 'outfitter');
            if (ok) {
                load();
                render();
            }
            return ok;
        }

        function install() {
            const world = ctx.world();
            const dock = ctx.dock();
            const row = itemRow(state.item);
            const cur = slotRow();
            const chk = canInstall(row, cur);
            if (!chk.ok) {
                if (chk.reason && chk.reason !== 'fitted') {
                    g.toast(ctx, g.reasonText(ctx, chk.reason), 'warn');
                    g.play(ctx, 'ui.error');
                    if (chk.reason === 'no_credits') staff.say('cant_afford');
                }
                return;
            }
            if (state.busy) return;
            const name = itemName(row.id);
            const run = function () {
                const target = chk.target || cur;
                const res = ST.player.buyItem(world, dock, target.slot, target.index, row.id);
                if (done(res, 'startrader.outfit.installed', { item: name }, 'outfit.install')) staff.say('buy_ship');
                else if (res && res.reason === 'no_credits') staff.say('cant_afford');
            };
            if (!chk.second && cur.item && cur.item !== row.id) {
                state.busy = true;
                const q = chk.quote;
                const params = { old: itemName(cur.item), 'new': name, refund: ctx.fmt.credits(q ? q.refund : 0), ammo: ctx.fmt.credits(q ? q.ammoCost : 0) };
                g.confirm(ctx, 'startrader.outfit.replace_title', ctx.fill(q && q.ammoCost > 0 ? 'startrader.outfit.replace_ammo' : 'startrader.outfit.replace', params)).then(function (ok) {
                    state.busy = false;
                    if (ok && state.shown && !signal.aborted) run();
                });
            } else {
                run();
            }
        }

        function remove() {
            const world = ctx.world();
            const dock = ctx.dock();
            const cur = slotRow();
            if (!cur || !cur.item || !state.m || state.m.tier < 1 || state.busy) return;
            const rq = OM.quoteRemove(world, cur.slot, cur.index);
            if (!rq.ok) {
                if (rq.reason) g.toast(ctx, g.reasonText(ctx, rq.reason), 'warn');
                g.play(ctx, 'ui.error');
                return;
            }
            const name = itemName(cur.item);
            const run = function () {
                const res = ST.player.sellItem(world, dock, cur.slot, cur.index);
                done(res, 'startrader.outfit.removed', { item: name, credits: ctx.fmt.credits(res && res.refund ? res.refund : 0) }, 'outfit.remove');
            };
            // selling a module is not undone: it is asked, as the replacement is
            state.busy = true;
            g.confirm(ctx, 'startrader.outfit.remove_title', ctx.fill('startrader.outfit.remove_confirm', {
                item: name, credits: ctx.fmt.credits(rq.refund)
            })).then(function (ok) {
                state.busy = false;
                if (ok && state.shown && !signal.aborted) run();
            });
        }

        function stepAmmo(d) {
            if (state.ammoN === null) return;
            state.ammoN += d;
            renderBottom();
        }

        function buyAmmo() {
            const cur = slotRow();
            if (!cur || !cur.item || !state.ammoN) return;
            const n = state.ammoN;
            state.ammoN = null;
            const res = ST.player.buyAmmo(ctx.world(), ctx.dock(), cur.item, n);
            done(res, 'startrader.outfit.ammo_bought', { n: res && res.n >= 0 ? res.n : n }, 'outfit.install');
        }

        function repair() {
            if (!state.m || state.m.services.repairCost <= 0) return;
            const res = ST.player.repair(ctx.world(), ctx.dock());
            const part = !!res && res.ok && res.reason === 'partial';
            done(res, part ? 'startrader.outfit.repaired_partial' : 'startrader.outfit.repaired', { hp: res && res.hp ? ctx.fmt.num(Math.round(res.hp)) : '0' }, 'outfit.repair');
        }

        function refuel(one) {
            if (!state.m) return;
            const sv = state.m.services;
            const units = one ? Math.min(1, sv.fillUnits) : sv.fillUnits;
            if (units <= 0) return;
            const res = ST.player.refuel(ctx.world(), ctx.dock(), units);
            const got = res && res.units > 0 ? res.units : units;
            const part = !!res && res.ok && res.reason === 'partial';
            done(res, part ? 'startrader.outfit.refuelled_partial' : 'startrader.outfit.refuelled', { units: ctx.fmt.num(ST.util.round(got, 1), 1) }, 'outfit.refuel');
        }

        // -- blueprint pointer
        function hit(ev) {
            const r = bpC.el.getBoundingClientRect();
            const k = r.width > 0 && bpC.el.clientWidth > 0 ? bpC.el.clientWidth / r.width : 1; // text size zoom: visual px -> layout px
            const px = (ev.clientX - r.left) * k;
            const py = (ev.clientY - r.top) * k;
            let best = -1;
            let bd2 = HIT_RADIUS * HIT_RADIUS;
            state.mk.forEach(function (p, i) {
                const d2 = (p.x - px) * (p.x - px) + (p.y - py) * (p.y - py);
                if (d2 <= bd2) {
                    bd2 = d2;
                    best = i;
                }
            });
            return best;
        }

        bpC.el.addEventListener('pointermove', function (ev) {
            const i = hit(ev);
            if (i !== state.hover) {
                state.hover = i;
                bpC.el.style.cursor = i >= 0 ? 'pointer' : '';
                const p = i >= 0 ? state.mk[i] : null;
                const row = p ? slotRow({ slot: p.slot, index: p.index }) : null;
                tip.hidden = !p;
                if (p) {
                    tip.textContent = row && row.item ? itemName(row.item) : ctx.t('startrader.outfit.empty');
                    tip.style.left = Math.round(p.x) + 'px';
                    tip.style.top = Math.round(p.y - 18) + 'px';
                }
                paintBlueprint();
            }
        }, { signal: signal });
        bpC.el.addEventListener('pointerleave', function () {
            state.hover = -1;
            tip.hidden = true;
            bpC.el.style.cursor = '';
            paintBlueprint();
        }, { signal: signal });
        bpC.el.addEventListener('click', function (ev) {
            const i = hit(ev);
            if (i >= 0) selectSlot(state.mk[i].slot, state.mk[i].index);
        }, { signal: signal });

        g.observe(bpBox, function () {
            const r = bpBox.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) bpC.resize(r.width, r.height);
            repaint();
        }, signal);
        // the shipwright only shows while the slot panel is tall enough to keep the slot list readable
        g.observe(slotPanel.root, function () {
            staff.root.classList.toggle('stt-is-hidden', slotPanel.root.getBoundingClientRect().height < 330);
        }, signal);
        const unsubs = [];
        [ctx.art, ctx.shipArt].forEach(function (mod) {
            try {
                if (mod && typeof mod.onChange === 'function') unsubs.push(mod.onChange(repaint));
            } catch (e) {
                // lazy art is optional
            }
        });

        // -- screen interface
        function show(params) {
            const p = params || {};
            state.shown = true;
            state.tok = g.tokens(rootEl);
            state.item = null;
            state.ammoN = null;
            state.hover = -1;
            state.sel = p.slot ? { slot: p.slot, index: p.index || 0 } : null;
            state.tab = p.slot ? (p.slot === 'utility' ? 'defence' : p.slot) : 'primary';
            load();
            staff.load();
            staff.say('greet');
            render();
        }

        function hide() {
            state.shown = false;
            tip.hidden = true;
        }

        function refresh() {
            if (!state.shown) return;
            state.tok = g.tokens(rootEl);
            load();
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
            const tag = ev.target && ev.target.tagName;
            const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
            if (typing || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
            const k = ev.key;
            // Tab keeps its job (it walks through the tabs, the list and the buttons), so a keyboard player reaches every control
            const go = OM.keyIntent(k, !!(ev.target && tabRow.contains(ev.target)));
            if (go && go.type === 'slot') {
                cycleSlot(go.dir);
                return true;
            }
            if (go && go.type === 'tab') {
                const next = TABS[(TABS.indexOf(state.tab) + go.dir + TABS.length) % TABS.length];
                g.play(ctx, 'ui.tab');
                setTab(next);
                if (tabs[next].focus) tabs[next].focus();
                return true;
            }
            if (go && go.type === 'item') {
                moveItem(go.dir);
                return true;
            }
            if (k === 'Enter') {
                if (tag === 'BUTTON') return false;
                install();
                return true;
            }
            if (k === 'Delete') {
                remove();
                return true;
            }
            if (k === 'r' || k === 'R') {
                repair();
                return true;
            }
            if (k === 'f' || k === 'F') {
                refuel(false);
                return true;
            }
            return false;
        }

        return { root: rootEl, show: show, hide: hide, refresh: refresh, dispose: dispose, key: key };
    }

    ST.screens.outfitter = {
        create: create,
        model: model,
        quoteInstall: OM.quoteInstall,
        quoteRemove: OM.quoteRemove,
        keyIntent: OM.keyIntent,
        category: category,
        markers: markers,
        delta: delta,
        ammoCap: ammoCap,
        fillUnits: fillUnits
    };
})(typeof window !== 'undefined' ? window : globalThis);

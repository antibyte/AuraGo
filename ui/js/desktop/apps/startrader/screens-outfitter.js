/* StarTrader screens-outfitter: the outfitter screen (top-view blueprint with slot markers, slot list, item shop, ammunition, repair and refuel). Pure at load time. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    ST.screens = ST.screens || {};

    const SLOTS = ['primary', 'secondary', 'turret', 'utility'];
    const WEAPON_SLOTS = ['primary', 'secondary', 'turret'];
    const TABS = ['primary', 'secondary', 'turret', 'defence', 'drive', 'cargo', 'systems'];
    const DELTA_STATS = ['hp', 'shield', 'energy', 'speed', 'accel', 'turn', 'cargo', 'hidden', 'fuel', 'range', 'mass', 'dps'];
    const DELTA_DIGITS = { turn: 2, accel: 1, mass: 1, dps: 1, fuel: 1 };
    const CATS = {
        defence: ['shield_1', 'shield_2', 'shield_3', 'armour_1', 'armour_2', 'armour_3', 'ecm', 'point_defence', 'cloak'],
        drive: ['engine_1', 'engine_2', 'engine_3', 'afterburner', 'jump_drive_1', 'jump_drive_2', 'jump_drive_3', 'fuel_scoop'],
        cargo: ['cargo_rack', 'hidden_compartment', 'cargo_scoop', 'tractor_beam'],
        systems: ['scanner_1', 'scanner_2', 'scanner_3', 'trade_computer', 'repair_drone', 'escape_pod', 'docking_computer']
    };
    const MARK_GAP = 22;
    const MARK_EDGE = 11;
    const HIT_RADIUS = 14;

    function G() {
        return ST.screensG;
    }

    function sign(v) {
        return v > 0 ? 1 : (v < 0 ? -1 : 0);
    }

    function kindOfTab(tab) {
        return tab === 'primary' || tab === 'secondary' || tab === 'turret' ? tab : 'utility';
    }

    // ---- pure helpers -----------------------------------------------------------------------------

    function category(itemId) {
        const item = ST.equipment.get(itemId);
        if (item && item.slot !== 'utility') return item.slot;
        const names = Object.keys(CATS);
        for (let i = 0; i < names.length; i++) if (CATS[names[i]].indexOf(itemId) >= 0) return names[i];
        return 'systems';
    }

    function ammoCap(ship, itemId) {
        const item = ST.equipment.get(itemId);
        const per = item && item.weapon ? Number(item.weapon.ammo) || 0 : 0;
        if (per <= 0) return 0;
        let n = 0;
        WEAPON_SLOTS.forEach(function (slot) {
            ((ship.fit && ship.fit[slot]) || []).forEach(function (id) { if (id === itemId) n++; });
        });
        return per * n;
    }

    function fillUnits(fuel, cap, credits, price) {
        const room = Math.floor((cap - fuel) * 10 + 1e-9) / 10;
        let afford = room;
        if (price > 0) afford = Math.floor(credits / price * 10 + 1e-9) / 10;
        return Math.max(0, Math.min(room, afford));
    }

    function delta(ship, slot, index, itemId) {
        const from = ST.ships.stats(ship);
        const copy = ST.util.deepCopy(ship);
        ST.ships.fit(copy, slot, index, itemId);
        const to = ST.ships.stats(copy);
        const out = [];
        DELTA_STATS.forEach(function (stat) {
            const a = Number(from[stat]) || 0;
            const b = Number(to[stat]) || 0;
            if (Math.abs(b - a) < 0.005 * Math.max(1, Math.abs(a))) return;
            let better = sign(b - a);
            if (stat === 'mass') better = -better;
            out.push({ stat: stat, from: a, to: b, better: better });
        });
        return out;
    }

    function clampTo(v, lo, hi) {
        return v < lo ? lo : (v > hi ? hi : v);
    }

    // Pushes marker pairs apart along x until they are `gap` apart; results stay inside [edge, size - edge].
    function spread(list, w, h, gap, edge) {
        list.forEach(function (m) {
            m.x = clampTo(m.x, edge, w - edge);
            m.y = clampTo(m.y, edge, h - edge);
        });
        for (let pass = 0; pass < 8; pass++) {
            let moved = false;
            for (let i = 0; i < list.length; i++) {
                for (let j = i + 1; j < list.length; j++) {
                    const a = list[i];
                    const b = list[j];
                    const dx = b.x - a.x;
                    const dy = b.y - a.y;
                    if (Math.hypot(dx, dy) >= gap) continue;
                    const need = Math.sqrt(Math.max(0, gap * gap - dy * dy)) + 1e-6;
                    const dir = dx >= 0 ? 1 : -1;
                    b.x = clampTo(a.x + dir * need, edge, w - edge);
                    if (Math.hypot(b.x - a.x, b.y - a.y) < gap) a.x = clampTo(b.x - dir * need, edge, w - edge);
                    moved = true;
                }
            }
            if (!moved) break;
        }
        return list;
    }

    function markers(hullId, info) {
        const hull = ST.hulls.get(hullId);
        const slots = hull ? hull.slots : { primary: 0, secondary: 0, turret: 0 };
        const w = info && info.w > 0 ? info.w : 384;
        const h = info && info.h > 0 ? info.h : 384;
        const cx = w / 2;
        const cy = h / 2;
        const real = info && info.hardpoints && info.mpp > 0 ? info.hardpoints : null;
        const out = [];
        ['primary', 'secondary', 'turret'].forEach(function (slot) {
            const n = slots[slot] || 0;
            for (let k = 0; k < n; k++) {
                let x;
                let y;
                const hp = real && real[slot] ? real[slot][k] : null;
                if (hp) {
                    x = (typeof info.cx === 'number' ? info.cx : cx) + hp[0] / info.mpp;
                    y = (typeof info.cy === 'number' ? info.cy : cy) - hp[1] / info.mpp;
                } else if (slot === 'primary') {
                    x = cx + (k - (n - 1) / 2) * 0.16 * w;
                    y = cy - 0.38 * h;
                } else if (slot === 'secondary') {
                    x = cx + (k % 2 ? 1 : -1) * 0.30 * w;
                    y = cy + (0.02 + 0.12 * Math.floor(k / 2)) * h;
                } else {
                    x = cx;
                    y = cy + (-0.06 + 0.16 * k) * h;
                }
                out.push({ slot: slot, index: k, x: x, y: y });
            }
        });
        return spread(out, w, h, MARK_GAP, MARK_EDGE);
    }

    function model(world, dock, sel) {
        const player = world.player;
        const ship = player.ship;
        const hull = ST.hulls.get(ship.hull);
        const stats = ST.ships.stats(ship);
        const slots = [];
        SLOTS.forEach(function (slot) {
            const n = hull.slots[slot] || 0;
            for (let i = 0; i < n; i++) {
                const item = ship.fit && ship.fit[slot] && ship.fit[slot][i] ? ship.fit[slot][i] : null;
                const eq = item ? ST.equipment.get(item) : null;
                const has = !!(eq && eq.weapon && eq.weapon.ammo > 0);
                slots.push({
                    slot: slot, index: i, item: item,
                    ammo: has ? (ship.ammo && ship.ammo[item]) || 0 : null,
                    ammoCap: has ? ammoCap(ship, item) : null
                });
            }
        });
        const stock = (ST.player.outfitterStock(world, dock) || []).filter(function (r) { return !r.kind || r.kind === 'item'; });
        const items = [];
        stock.forEach(function (r) {
            const eq = ST.equipment.get(r.id);
            if (!eq || (sel && eq.slot !== sel.slot)) return;
            let fits = false;
            let fitReason = null;
            if (sel) {
                const chk = ST.ships.canFit(ship, sel.slot, sel.index, r.id);
                fits = !!(chk && chk.ok);
                fitReason = fits ? null : (chk && chk.reason) || null;
            }
            const avail = r.available !== undefined ? !!r.available : !!r.ok;
            items.push({
                id: r.id, cat: category(r.id), price: r.price, sell: ST.player.itemSellPrice(world, dock, r.id),
                ok: avail, reason: avail ? null : (r.reason || null), fits: fits, fitReason: fitReason
            });
        });
        items.sort(function (a, b) {
            const ta = ST.equipment.get(a.id).tier;
            const tb = ST.equipment.get(b.id).tier;
            return ta - tb || a.price - b.price || (a.id < b.id ? -1 : (a.id > b.id ? 1 : 0));
        });
        let repairCost = ST.ships.repairCost(ship);
        if (typeof ST.player.prices === 'function' && ship.hp < stats.hp) {
            try {
                const pr = ST.player.prices(world, dock);
                if (pr && typeof pr.repair === 'number') repairCost = pr.repair;
            } catch (e) {
                // the catalogue cost stays
            }
        }
        if (ship.hp >= stats.hp) repairCost = 0;
        const fuelPrice = ST.economy.fuelPrice(world, dock);
        return {
            tier: dock.services ? dock.services.outfitter : 0,
            slots: slots,
            items: items,
            services: {
                hp: ship.hp, maxHp: stats.hp, repairCost: repairCost, fuel: ship.fuel, fuelCap: stats.fuel, fuelPrice: fuelPrice,
                fillUnits: fillUnits(ship.fuel, stats.fuel, player.credits, fuelPrice)
            }
        };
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

        function installedSell(cur) {
            if (!cur || !cur.item) return 0;
            return ST.player.itemSellPrice(ctx.world(), ctx.dock(), cur.item) || 0;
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

        function canInstall(row, cur) {
            const world = ctx.world();
            if (!state.m || state.m.tier < 1 || !row || !cur || !world) return { ok: false, reason: null };
            if (cur.item === row.id) {
                // the item sits in the selected slot: a second copy goes into another free slot of the same kind, else nothing is offered
                const spare = spareSlot(row, cur);
                if (spare && row.ok && world.player.credits >= row.price) return { ok: true, reason: null, second: true, target: spare };
                return { ok: false, reason: 'fitted' };
            }
            if (!row.ok) return { ok: false, reason: row.reason };
            if (!row.fits) return { ok: false, reason: row.fitReason };
            if (world.player.credits < row.price - installedSell(cur)) return { ok: false, reason: 'no_credits' };
            return { ok: true, reason: null };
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
                    deltaRow.appendChild(h('span', { className: ['stt-outfit-delta', d.better > 0 ? 'stt-up' : (d.better < 0 ? 'stt-down' : null)], text: fmtDelta(d) }));
                });
            }
            if (row && !locked) detailLine.textContent = itemName(row.id) + ' — ' + ctx.t(ST.equipment.descKey(row.id));
            // install / remove
            const chk = canInstall(row, cur);
            const refund = installedSell(cur);
            // a refusal for lack of credits stays clickable: the shipwright answers
            const poor = !chk.ok && chk.reason === 'no_credits';
            installBtn.disabled = !chk.ok && !poor;
            installBtn.classList.toggle('stt-is-disabled', poor);
            installBtn.setAttribute('aria-disabled', chk.ok ? 'false' : 'true');
            // what the button says is what the core does: a second copy, the plain install, or "Already fitted" with no price
            if (chk.second) installBtn.textContent = ctx.fill('startrader.outfit.install_second_price', { price: ctx.fmt.credits(row.price) });
            else if (chk.reason === 'fitted') installBtn.textContent = ctx.t('startrader.outfit.fitted');
            else installBtn.textContent = row ? ctx.fill('startrader.outfit.install_price', { price: ctx.fmt.credits(row.price) }) : ctx.t('startrader.outfit.install');
            installBtn.title = chk.ok || !chk.reason ? '' : (chk.reason === 'fitted' ? ctx.t('startrader.outfit.fitted') : g.reasonText(ctx, chk.reason));
            removeBtn.disabled = locked || !cur || !cur.item;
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
                g.confirm(ctx, 'startrader.outfit.replace_title', ctx.fill('startrader.outfit.replace', {
                    old: itemName(cur.item), 'new': name, refund: ctx.fmt.credits(installedSell(cur))
                })).then(function (ok) {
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
            if (!cur || !cur.item || !state.m || state.m.tier < 1) return;
            const name = itemName(cur.item);
            const res = ST.player.sellItem(world, dock, cur.slot, cur.index);
            done(res, 'startrader.outfit.removed', { item: name, credits: ctx.fmt.credits(res && res.refund ? res.refund : 0) }, 'outfit.remove');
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
            const px = ev.clientX - r.left;
            const py = ev.clientY - r.top;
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
            if (k === 'Tab') {
                if (ev.preventDefault) ev.preventDefault();
                cycleSlot(ev.shiftKey ? -1 : 1);
                return true;
            }
            if (k === 'ArrowUp' || k === 'ArrowDown') {
                moveItem(k === 'ArrowDown' ? 1 : -1);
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
        category: category,
        markers: markers,
        delta: delta,
        ammoCap: ammoCap,
        fillUnits: fillUnits
    };
})(typeof window !== 'undefined' ? window : globalThis);

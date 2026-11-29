/* StarTrader screens-outfitter-model: pure helpers of the outfitter (slot markers, deltas, stock model, price quotes). Pure at load time. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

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

    // ---- price quotes -----------------------------------------------------------------------------
    // The core answers what an install or a removal costs (ST.player.quoteItem / quoteRemove); where a core without
    // these is loaded, the same arithmetic as the core's buyItem and sellItem is done here, so a button never promises
    // a price the core will not charge.

    function ammoRefund(before, after) {
        let total = 0;
        Object.keys(before.ammo || {}).forEach(function (id) {
            const item = ST.equipment.get(id);
            const lost = before.ammo[id] - ((after.ammo || {})[id] || 0);
            if (item && item.weapon && lost > 0) total += Math.floor(lost * item.weapon.ammoPrice * 0.5);
        });
        return total;
    }

    function quoteInstall(world, slot, index, row) {
        const P = ST.player;
        if (P && typeof P.quoteItem === 'function') {
            const q = P.quoteItem(world, slot, index, row.id);
            if (q) return q;
        }
        const ship = world.player.ship;
        const copy = ST.util.deepCopy(ship);
        const res = ST.ships.fit(copy, slot, index, row.id);
        if (!res || !res.ok) return { ok: false, reason: res ? res.reason : 'generic', price: row.price, ammoCost: 0, refund: 0, total: row.price };
        const st = ST.ships.stats(copy);
        const item = ST.equipment.get(row.id);
        let ammoCost = 0;
        if (item && item.weapon && item.weapon.ammo > 0) {
            ammoCost = Math.max(0, (st.ammoCap[item.id] || 0) - ((copy.ammo || {})[item.id] || 0)) * item.weapon.ammoPrice;
        }
        const removed = res.removed ? ST.equipment.get(res.removed) : null;
        const refund = removed ? Math.round(0.5 * removed.price) : 0;
        const total = Math.max(0, row.price + ammoCost - refund);
        return { ok: total <= world.player.credits, reason: total <= world.player.credits ? null : 'no_credits', price: row.price, ammoCost: ammoCost, refund: refund, total: total };
    }

    function quoteRemove(world, slot, index) {
        const P = ST.player;
        if (P && typeof P.quoteRemove === 'function') {
            const q = P.quoteRemove(world, slot, index);
            if (q) return q;
        }
        const ship = world.player.ship;
        const id = ship.fit && ship.fit[slot] ? ship.fit[slot][index] : null;
        if (!id) return { ok: false, reason: 'empty', refund: 0 };
        const copy = ST.util.deepCopy(ship);
        ST.ships.fit(copy, slot, index, null);
        return { ok: true, reason: null, refund: Math.round(0.5 * ST.equipment.get(id).price) + ammoRefund(ship, copy) };
    }

    // What a navigation key does at the outfitter. Tab is not among them: it keeps walking through the tabs, the list and the
    // buttons; the brackets walk through the slots, the arrows through the tabs (while the focus is in the tab row) and the items.
    function keyIntent(key, inTabs) {
        if (key === '[' || key === ']') return { type: 'slot', dir: key === ']' ? 1 : -1 };
        if ((key === 'ArrowLeft' || key === 'ArrowRight') && inTabs) return { type: 'tab', dir: key === 'ArrowRight' ? 1 : -1 };
        if (key === 'ArrowUp' || key === 'ArrowDown') return { type: 'item', dir: key === 'ArrowDown' ? 1 : -1 };
        return null;
    }

    ST.outfitterModel = {
        SLOTS: SLOTS, WEAPON_SLOTS: WEAPON_SLOTS, TABS: TABS, DELTA_DIGITS: DELTA_DIGITS, MARK_GAP: MARK_GAP, MARK_EDGE: MARK_EDGE, HIT_RADIUS: HIT_RADIUS,
        sign: sign, kindOfTab: kindOfTab, category: category, ammoCap: ammoCap, fillUnits: fillUnits, delta: delta, clampTo: clampTo,
        spread: spread, markers: markers, model: model, quoteInstall: quoteInstall, quoteRemove: quoteRemove, keyIntent: keyIntent
    };
})(typeof window !== 'undefined' ? window : globalThis);

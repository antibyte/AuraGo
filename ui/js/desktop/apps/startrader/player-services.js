/* StarTrader player-services: shipyard and outfitter stock, buying and selling ships and items, repairs, fuel, loans and passes. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const SLOTS = ['primary', 'secondary', 'turret', 'utility'];
    const HEX_RE = /^#[0-9a-f]{6}$/;
    const PRESENT_P = 0.85;

    function P() { return ST.player; }
    function K() { return ST.player.K; }

    function fail(reason, extra) {
        return Object.assign({ ok: false, reason: reason }, extra || {});
    }

    function dockOf(world, dock) {
        return typeof dock === 'string' ? ST.galaxy.dock(world.seed, dock) : dock;
    }

    function lawState(world, owner) {
        if (!owner || !ST.law || typeof ST.law.status !== 'function') return 'clean';
        const st = ST.law.status(world, owner);
        return st && st.state ? st.state : 'clean';
    }

    // Common facts of one dock for a purchase: the owner of the system and the standing with that owner.
    function site(world, dock) {
        const jur = ST.economy.core.jurisdiction(world, dock.systemId);
        return { owner: jur.owner, rep: ST.player.rep(world, jur.owner) };
    }

    function textOf(key, params) { return ST.util.text(key, params || {}); }

    // ---- war and bank context -----------------------------------------------------------------

    // True when the major faction owns a war partner right now (clans and null never are at war).
    function atWarOwner(world, owner) {
        const m = typeof owner === 'string' ? /^g(\d+)-f(\d+)$/.exec(owner) : null;
        if (!m || !ST.diplomacy || !ST.world || typeof ST.world.diplo !== 'function') return false;
        const st = ST.world.diplo(world, Number(m[1]));
        return !!st && ST.diplomacy.enemiesOf(st, Number(m[2])).length > 0;
    }

    // The faction behind the admin office or port of one dock: its clan, else the system owner.
    function officeOwner(world, dock) {
        if (!dock) return null;
        if (dock.clan) return dock.clan;
        const parsed = ST.galaxy.parseId(dock.systemId);
        if (!parsed || !ST.world || typeof ST.world.diplo !== 'function') return null;
        const st = ST.world.diplo(world, parsed.g);
        return st ? ST.diplomacy.ownerKey(world.seed, st, parsed.s) : null;
    }

    // ---- stock lists --------------------------------------------------------------------------

    function yardEntries(world, dock) {
        const out = [];
        const tier = dock.services.shipyard;
        if (tier < 1) return out;
        const here = site(world, dock);
        const rng = ST.rng.stream(world.seed, 'yard', dock.id, Math.floor(world.day / 30));
        ST.hulls.LIST.forEach(function (hull) {
            const presence = rng.next();
            const jitter = rng.range(-1, 1);
            if (tier < hull.yardTier || !ST.hulls.saleOk(hull.sale, dock, here.owner)) return;
            const always = hull.yardTier <= 1 && hull.sale === 'any';
            const price = Math.round(ST.hulls.listPrice(hull.id) * (1 + 0.1 * jitter) * (1 - 0.001 * Math.max(0, here.rep)));
            out.push({ hull: hull, present: always || presence < PRESENT_P, price: price, rep: here.rep, owner: here.owner });
        });
        return out;
    }

    // The rank a hull asks for and the captain lacks: { kind: 'trade'|'combat', index, key } or null.
    function rankBlock(world, hullId) {
        const hull = ST.hulls.get(hullId);
        const need = hull ? hull.rankMin : null;
        if (!need) return null;
        if (P().ranks(world)[need.kind].index >= need.index) return null;
        return { kind: need.kind, index: need.index, key: 'startrader.rank.' + need.kind + '.' + need.index };
    }

    function shipyardStock(world, dockArg) {
        const dock = dockOf(world, dockArg);
        if (!dock) return [];
        return yardEntries(world, dock).map(function (e) {
            let reason = null;
            const block = rankBlock(world, e.hull.id);
            if (e.hull.techMin > dock.tech) reason = 'tech';
            else if (e.rep < e.hull.repMin) reason = 'rep';
            else if (block) reason = 'rank';
            else if (!e.present) reason = 'stock';
            const row = { id: e.hull.id, kind: 'hull', price: e.price, available: reason === null, reason: reason };
            if (reason === 'rank') row.rankNeed = block;
            return row;
        });
    }

    // The faction quartermaster: a major faction that holds the captain in the highest standing sells all its gear.
    function quartermaster(world, dock) {
        const owner = site(world, dock).owner;
        return typeof owner === 'string' && owner.indexOf('-f') > 0 && P().repTier(world, owner) >= 3;
    }

    // The captain's own trophies (ST.legends): every outfitter refits one for nothing while it is not on the ship.
    function trophyEntries(world) {
        const own = ST.legends && typeof ST.legends.owned === 'function' ? ST.legends.owned(world) : [];
        if (!own.length) return [];
        const fitted = ST.ships.fittedItems(world.player.ship).map(function (e) { return e.item.id; });
        return own.map(ST.equipment.get).filter(function (item) { return item && item.unique && fitted.indexOf(item.id) < 0; })
            .map(function (item) { return { item: item, present: true, elite: false, price: 0 }; });
    }

    function outfitEntries(world, dock) {
        const out = [];
        const tier = dock.services.outfitter;
        if (tier < 1) return out;
        const rng = ST.rng.stream(world.seed, 'outfit', dock.id, Math.floor(world.day / 30));
        const elite = quartermaster(world, dock);
        ST.equipment.LIST.forEach(function (item) {
            const presence = rng.next();
            const jitter = rng.range(-1, 1);
            if (item.unique) return;
            if (elite) {
                out.push({ item: item, present: true, elite: true, price: Math.round(item.price * 0.9) });
                return;
            }
            if (item.tier > tier) return;
            out.push({
                item: item, present: item.tier <= 1 || presence < PRESENT_P, elite: false, price: Math.round(item.price * (1 + 0.08 * jitter))
            });
        });
        return out.concat(trophyEntries(world));
    }

    function outfitterStock(world, dockArg) {
        const dock = dockOf(world, dockArg);
        if (!dock) return [];
        return outfitEntries(world, dock).map(function (e) {
            const reason = e.item.techMin > dock.tech && !e.elite ? 'tech' : !e.present ? 'stock' : null;
            const row = { id: e.item.id, kind: 'item', price: e.price, available: reason === null, reason: reason, elite: e.elite };
            if (e.item.unique) row.unique = true;
            return row;
        });
    }

    function itemSellPrice(world, dock, itemId) {
        const item = ST.equipment.get(itemId);
        return item ? Math.round(0.5 * item.price) : 0;
    }

    // ---- ships (rule 11) ----------------------------------------------------------------------

    function sameKind(a, b) {
        // ungrouped items (all weapons) share the null group, so a better weapon replaces a cheaper one of the same slot
        return (a.group || null) === (b.group || null) && a.slot === b.slot;
    }

    function ammoRefundOf(before, after) {
        let total = 0;
        Object.keys(before.ammo).forEach(function (id) {
            const item = ST.equipment.get(id);
            const lost = before.ammo[id] - (after.ammo[id] || 0);
            if (item && item.weapon && lost > 0) total += Math.floor(lost * item.weapon.ammoPrice * 0.5);
        });
        return total;
    }

    function carryOver(world, hullId) {
        const old = world.player.ship;
        const next = ST.ships.create(hullId, { fit: 'default', name: old.name });
        const fit0 = {};
        const moved = [];
        const sold = [];
        const movedFrom = [];
        const movedAmmo = {};
        let replacedRefund = 0;
        SLOTS.forEach(function (slot) { next.fit[slot].forEach(function (id, j) { if (id) fit0[slot + ':' + j] = true; }); });
        const hull = ST.hulls.get(hullId);
        SLOTS.forEach(function (slot) {
            (old.fit[slot] || []).forEach(function (id, i) {
                if (!id) return;
                const item = ST.equipment.get(id);
                let placed = false;
                for (let j = 0; j < hull.slots[slot] && !placed; j++) {
                    if (!next.fit[slot][j] && ST.ships.canFit(next, slot, j, id).ok) {
                        next.fit[slot][j] = id;
                        moved.push({ slot: slot, index: j, item: id });
                        placed = true;
                    }
                }
                for (let j = 0; j < hull.slots[slot] && !placed; j++) {
                    const cur = fit0[slot + ':' + j] ? ST.equipment.get(next.fit[slot][j]) : null;
                    if (!cur || cur.price >= item.price || !sameKind(cur, item) || !ST.ships.canFit(next, slot, j, id).ok) continue;
                    const refund = Math.round(0.5 * cur.price);
                    sold.push({ slot: slot, index: j, item: cur.id, refund: refund });
                    replacedRefund += refund;
                    next.fit[slot][j] = id;
                    delete fit0[slot + ':' + j];
                    moved.push({ slot: slot, index: j, item: id });
                    placed = true;
                }
                if (placed) {
                    movedFrom.push({ slot: slot, index: i });
                    if (item.weapon && item.weapon.ammo > 0) movedAmmo[id] = true;
                } else {
                    sold.push({ slot: slot, index: i, item: id, refund: Math.round(0.5 * item.price) });
                }
            });
        });
        const stats = ST.ships.stats(next);
        Object.keys(stats.ammoCap).forEach(function (id) {
            const item = ST.equipment.get(id);
            let base = 0;
            SLOTS.forEach(function (slot) {
                next.fit[slot].forEach(function (cur, j) { if (cur === id && fit0[slot + ':' + j]) base += item.weapon.ammo; });
            });
            const carried = movedAmmo[id] ? Math.min(old.ammo[id] || 0, stats.ammoCap[id]) : 0;
            next.ammo[id] = Math.min(stats.ammoCap[id], base + carried);
        });
        Object.keys(next.ammo).forEach(function (id) { if (!stats.ammoCap[id]) delete next.ammo[id]; });
        const stripped = ST.util.deepCopy(old);
        const hpRatio = old.hp / ST.ships.stats(old).hp;
        movedFrom.forEach(function (m) { ST.ships.fit(stripped, m.slot, m.index, null); });
        // Damage stays a fraction of the old hull: a moved hull-point multiplier must not turn damage into a lower maximum.
        stripped.hp = Math.max(1, Math.round(hpRatio * ST.ships.stats(stripped).hp));
        Object.keys(stripped.ammo).forEach(function (id) {
            if (movedAmmo[id]) stripped.ammo[id] = Math.max(0, (old.ammo[id] || 0) - (next.ammo[id] || 0));
        });
        ST.ships.clamp(stripped);
        return { ship: next, moved: moved, sold: sold, tradeIn: ST.ships.value(stripped) + replacedRefund, stats: stats };
    }

    function offerCore(world, dockArg, hullId) {
        const dock = dockOf(world, dockArg);
        const hull = ST.hulls.get(hullId);
        const empty = { ok: false, reason: null, hullId: hullId, price: 0, tradeIn: 0, net: 0, moved: [], sold: [], cargoOk: true };
        if (!dock || !hull) return { offer: Object.assign(empty, { reason: dock ? 'stock' : 'no_market' }), carry: null };
        const entry = yardEntries(world, dock).filter(function (e) { return e.hull.id === hullId; })[0] || null;
        const co = carryOver(world, hullId);
        const price = entry ? entry.price : ST.hulls.listPrice(hullId);
        const out = {
            ok: false, reason: null, hullId: hullId, price: price, tradeIn: co.tradeIn, net: price - co.tradeIn,
            moved: co.moved, sold: co.sold, cargoOk: ST.ships.cargoUsed(world.player, world) <= co.stats.cargo
        };
        let reason = null;
        if (world.loc.dock !== dock.id) reason = 'not_docked';
        else if (dock.services.shipyard < 1) reason = 'service';
        else if (!entry) reason = 'stock';
        else if (hull.techMin > dock.tech) reason = 'tech';
        else if (entry.rep < hull.repMin) reason = 'rep';
        else if (rankBlock(world, hullId)) reason = 'rank';
        else if (!entry.present) reason = 'stock';
        else if (['wanted', 'fugitive'].indexOf(lawState(world, entry.owner)) >= 0) reason = 'legal';
        else if (!out.cargoOk) reason = 'no_space';
        else if (out.net > world.player.credits) reason = 'no_credits';
        out.reason = reason;
        out.ok = reason === null;
        return { offer: out, carry: co };
    }

    function shipOffer(world, dockArg, hullId) {
        return offerCore(world, dockArg, hullId).offer;
    }

    function buyShip(world, dockArg, hullId) {
        const both = offerCore(world, dockArg, hullId);
        const offer = both.offer;
        if (!offer.ok) return fail(offer.reason, { paid: 0, tradeIn: 0, moved: [], sold: [] });
        const p = world.player;
        P().addCredits(world, -offer.net, 'ship');
        p.ship = both.carry.ship;
        p.insurance = 0;
        if (ST.crew) ST.crew.apply(world);
        // the new hull may have another jump range or tank: a planned course it cannot fly is planned anew or dropped (course.js is optional)
        if (typeof ST.course === 'object' && ST.course !== null && typeof ST.course.step === 'function') ST.course.step(world);
        P().log(world, textOf('startrader.log.ship_bought', { hull: { hull: hullId } }));
        return { ok: true, reason: null, paid: offer.price, tradeIn: offer.tradeIn, moved: offer.moved, sold: offer.sold };
    }

    // ---- items --------------------------------------------------------------------------------

    function listedItem(world, dock, itemId) {
        const hit = outfitEntries(world, dock).filter(function (e) { return e.item.id === itemId; });
        return hit.length ? hit[0] : null;
    }

    function swapPlan(world, slot, index, itemId) {
        const copy = ST.util.deepCopy(world.player.ship);
        const before = ST.util.deepCopy(world.player.ship);
        const res = ST.ships.fit(copy, slot, index, itemId);
        return { copy: copy, before: before, res: res };
    }

    // The one price rule of the outfitter: quoteItem is what buyItem charges, quoteRemove is what sellItem pays.
    function quoteAt(world, dockArg, slot, index, itemId) {
        const none = { ok: false, reason: null, price: 0, ammoCost: 0, refund: 0, total: 0, net: 0 };
        const bad = function (reason) { return Object.assign({}, none, { reason: reason }); };
        const dock = dockOf(world, dockArg);
        if (!dock) return bad('no_market');
        if (world.loc.dock !== dock.id) return bad('not_docked');
        if (dock.services.outfitter < 1) return bad('service');
        const entry = listedItem(world, dock, itemId);
        if (!entry || !entry.present) return bad('stock');
        if (entry.item.techMin > dock.tech && !entry.elite) return bad('tech');
        const plan = swapPlan(world, slot, index, itemId);
        if (!plan.res.ok) return bad(plan.res.reason);
        const st = ST.ships.stats(plan.copy);
        if (st.cargo < ST.ships.cargoUsed(world.player, world)) return bad('no_space');
        const item = entry.item;
        let ammoCost = 0;
        // a trophy launcher costs nothing and comes empty; its ammunition is bought like any other (buyAmmo)
        if (item.weapon && item.weapon.ammo > 0 && item.unique) {
            plan.copy.ammo[item.id] = 0;
        } else if (item.weapon && item.weapon.ammo > 0) {
            const fill = st.ammoCap[item.id] - (plan.copy.ammo[item.id] || 0);
            ammoCost = Math.max(0, fill) * item.weapon.ammoPrice;
            plan.copy.ammo[item.id] = st.ammoCap[item.id];
        }
        const removed = plan.res.removed ? ST.equipment.get(plan.res.removed) : null;
        const refund = (removed ? Math.round(0.5 * removed.price) : 0);
        const net = entry.price + ammoCost - refund;
        const out = { ok: net <= world.player.credits, reason: null, price: entry.price, ammoCost: ammoCost, refund: refund, total: Math.max(0, net), net: net };
        if (!out.ok) out.reason = 'no_credits';
        Object.defineProperty(out, 'plan', { value: plan.copy, enumerable: false });
        return out;
    }

    // Public quotes for the dock the player is docked at (the hub shows these, it has no price formula of its own).
    function quoteItem(world, slot, index, itemId) {
        const q = world.loc && world.loc.dock ? quoteAt(world, world.loc.dock, slot, index, itemId) : null;
        return q || { ok: false, reason: 'not_docked', price: 0, ammoCost: 0, refund: 0, total: 0, net: 0 };
    }

    function quoteRemove(world, slot, index) {
        const q = world.loc && world.loc.dock ? removeAt(world, world.loc.dock, slot, index) : fail('not_docked', { refund: 0 });
        return { ok: q.ok, reason: q.reason, refund: q.refund };
    }

    function buyItem(world, dockArg, slot, index, itemId) {
        const q = quoteAt(world, dockArg, slot, index, itemId);
        if (!q.ok) return fail(q.reason, { paid: 0, refund: 0 });
        world.player.ship = q.plan;
        P().addCredits(world, -q.net, 'outfit');
        P().log(world, textOf('startrader.log.item_bought', { item: { item: itemId } }));
        return { ok: true, reason: null, paid: q.price + q.ammoCost, refund: q.refund };
    }

    function removeAt(world, dockArg, slot, index) {
        const none = { refund: 0 };
        const dock = dockOf(world, dockArg);
        if (!dock) return fail('no_market', none);
        if (world.loc.dock !== dock.id) return fail('not_docked', none);
        if (dock.services.outfitter < 1) return fail('service', none);
        const ship = world.player.ship;
        const chk = ST.ships.canFit(ship, slot, index, null);
        if (!chk.ok) return fail(chk.reason, none);
        const id = ship.fit[slot][index];
        if (!id) return fail('empty', none);
        const plan = swapPlan(world, slot, index, null);
        if (ST.ships.stats(plan.copy).cargo < ST.ships.cargoUsed(world.player, world)) return fail('no_space', none);
        const refund = Math.round(0.5 * ST.equipment.get(id).price) + ammoRefundOf(plan.before, plan.copy);
        const out = { ok: true, reason: null, refund: refund };
        Object.defineProperty(out, 'plan', { value: plan.copy, enumerable: false });
        return out;
    }

    function sellItem(world, dockArg, slot, index) {
        const q = removeAt(world, dockArg, slot, index);
        if (!q.ok) return fail(q.reason, { refund: 0 });
        world.player.ship = q.plan;
        P().addCredits(world, q.refund, 'outfit');
        return { ok: true, reason: null, refund: q.refund };
    }

    function buyAmmo(world, dockArg, itemId, n) {
        const dock = dockOf(world, dockArg);
        const none = { n: 0, paid: 0 };
        if (!dock) return fail('no_market', none);
        if (world.loc.dock !== dock.id) return fail('not_docked', none);
        if (dock.services.outfitter < 1) return fail('service', none);
        const st = ST.ships.stats(world.player.ship);
        const item = ST.equipment.get(itemId);
        if (!item || !item.weapon || !(st.ammoCap[itemId] > 0)) return fail('not_fitted', none);
        const free = st.ammoCap[itemId] - (world.player.ship.ammo[itemId] || 0);
        if (free <= 0) return fail('full', none);
        const want = Number.isFinite(n) && n >= 1 ? Math.floor(n) : free;
        const afford = Math.floor(world.player.credits / item.weapon.ammoPrice);
        const got = Math.min(want, free, afford);
        if (got < 1) return fail('no_credits', none);
        const paid = got * item.weapon.ammoPrice;
        P().addCredits(world, -paid, 'ammo');
        world.player.ship.ammo[itemId] = (world.player.ship.ammo[itemId] || 0) + got;
        return { ok: true, reason: null, n: got, paid: paid };
    }

    // ---- repair, fuel, paint ------------------------------------------------------------------

    function perHpEffective(world, dock) {
        let unit = ST.ships.repairPerHp(world.player.ship.hull);
        if (dock.tech >= 7) unit *= 0.9;
        if (dock.services.shipyard < 1) unit *= 1.2;
        if (atWarOwner(world, site(world, dock).owner)) unit *= 1.25;
        return unit;
    }

    function repair(world, dockArg) {
        const dock = dockOf(world, dockArg);
        const none = { hp: 0, paid: 0 };
        if (!dock) return fail('no_market', none);
        if (world.loc.dock !== dock.id) return fail('not_docked', none);
        if (dock.services.shipyard < 1 && dock.services.outfitter < 1) return fail('service', none);
        const ship = world.player.ship;
        const max = ST.ships.stats(ship).hp;
        const missing = max - ship.hp;
        if (missing <= 0) return fail('full', none);
        if (world.player.credits <= 0) return fail('no_credits', none);
        const unit = perHpEffective(world, dock);
        const full = Math.ceil(missing * unit);
        if (world.player.credits >= full) {
            ship.hp = max;
            P().addCredits(world, -full, 'repair');
            return { ok: true, reason: null, hp: missing, paid: full };
        }
        const hp = Math.floor(world.player.credits / unit);
        if (hp < 1) return fail('no_credits', none);
        const paid = Math.min(world.player.credits, Math.ceil(hp * unit));
        ship.hp += hp;
        P().addCredits(world, -paid, 'repair');
        return { ok: true, reason: 'partial', hp: hp, paid: paid };
    }

    function refuel(world, dockArg, units) {
        const dock = dockOf(world, dockArg);
        const none = { units: 0, paid: 0 };
        if (!dock) return fail('no_market', none);
        if (world.loc.dock !== dock.id) return fail('not_docked', none);
        const ship = world.player.ship;
        const free = ST.ships.stats(ship).fuel - ship.fuel;
        if (free <= 1e-9) return fail('full', none);
        const price = ST.economy.fuelPrice(world, dock);
        let want = Number.isFinite(units) && units > 0 ? Math.min(units, free) : free;
        let paid = Math.ceil(want * price - 1e-9);
        let reason = null;
        if (paid > world.player.credits) {
            want = Math.floor((world.player.credits / price) * 100) / 100;
            if (want < 0.01) return fail('no_credits', none);
            paid = Math.min(world.player.credits, Math.ceil(want * price - 1e-9));
            reason = 'partial';
        }
        ship.fuel = ST.util.round(Math.min(ST.ships.stats(ship).fuel, ship.fuel + want), 3);
        P().addCredits(world, -paid, 'fuel');
        return { ok: true, reason: reason, units: want, paid: paid };
    }

    // What a rescue tanker charges for `units` of fuel (all the free tank space when units is not a positive number).
    function emergencyFuelQuote(world, units) {
        const ship = world.player.ship;
        const free = Math.max(0, ST.ships.stats(ship).fuel - ship.fuel);
        const ref = world.flags.lastDock || world.loc.dock;
        const base = ref ? ST.economy.fuelPrice(world, ref) : 10;
        const unit = Math.ceil(3 * (base || 10));
        const want = Number.isFinite(units) && units > 0 ? Math.min(units, free) : free;
        return { free: free, unit: unit, units: want, paid: Math.ceil(want * unit - 1e-9) };
    }

    function emergencyFuel(world, units) {
        const ship = world.player.ship;
        const none = { units: 0, paid: 0 };
        const q = emergencyFuelQuote(world, units);
        if (q.free <= 1e-9) return fail('full', none);
        if (!P().addCredits(world, -q.paid, 'emergency_fuel', { overdraft: 'debt' })) return fail('debt', none);
        ship.fuel = ST.util.round(Math.min(ST.ships.stats(ship).fuel, ship.fuel + q.units), 3);
        P().log(world, textOf('startrader.log.emergency_fuel', { cr: { cr: q.paid } }));
        return { ok: true, reason: null, units: q.units, paid: q.paid };
    }

    function validLivery(l) {
        return !!l && typeof l === 'object' && HEX_RE.test(l.a) && HEX_RE.test(l.b) && HEX_RE.test(l.glow);
    }

    function paint(world, dockArg, livery) {
        const dock = dockOf(world, dockArg);
        const none = { paid: 0 };
        if (!dock) return fail('no_market', none);
        if (world.loc.dock !== dock.id) return fail('not_docked', none);
        if (dock.services.shipyard < 1) return fail('service', none);
        if (livery !== null && !validLivery(livery)) return fail('livery', none);
        const price = K().PAINT_PER_SIZE * ST.hulls.get(world.player.ship.hull).size;
        if (price > world.player.credits) return fail('no_credits', none);
        P().addCredits(world, -price, 'paint');
        world.player.ship.livery = livery === null ? null : { a: livery.a, b: livery.b, glow: livery.glow };
        return { ok: true, reason: null, paid: price };
    }

    // ---- loans, insurance, passes, charter ----------------------------------------------------

    const LOAN_BASE = { corporate: 0.20, commune: 0.22, democracy: 0.25, monarchy: 0.30, theocracy: 0.30, military: 0.35 };
    const LOAN_MIN_RATE = 0.08;
    const LOAN_MAX_RATE = 1.2;
    const INSOLVENT_DAYS = 90;

    // The owner of the start system, for a debt the career begins with.
    function startLender(world) {
        const id = ST.galaxy.startDock(world.seed, world.player.scenario);
        const dock = typeof id === 'string' ? ST.galaxy.dock(world.seed, id) : id;
        return dock ? officeOwner(world, dock) : null;
    }

    // The faction key that holds the debt, or null (a neutral bank). A debt without a recorded lender is the start debt.
    function lenderOf(world) {
        const p = world.player;
        if (p.debtLender === undefined) {
            if (!(p.debt > 0)) return null;
            p.debtLender = startLender(world) || null;
        }
        return typeof p.debtLender === 'string' ? p.debtLender : null;
    }

    // Rule: the base follows the government of the lender's capital port (neutral banks and clans: 0.30).
    function lenderBase(world, key) {
        const f = key ? ST.factions.get(world.seed, key) : null;
        const dock = f && f.capitalDock ? ST.galaxy.dock(world.seed, f.capitalDock) : null;
        const gov = dock ? dock.government : null;
        return gov && Object.prototype.hasOwnProperty.call(LOAN_BASE, gov) ? LOAN_BASE[gov] : 0.30;
    }

    // The credit base: 2000 + 2500 per trade rank index + half the assets, clamped to 2000..2e6 (loanLimit and debtCeiling share it).
    function creditBase(world) {
        const assets = Math.max(0, P().netWorth(world) + world.player.debt);
        return ST.util.clamp(2000 + Math.floor(0.5 * assets) + 2500 * P().ranks(world).trade.index, 2000, 2e6);
    }

    // The debt at which interest stops: four times the credit base, at least 20000 and at most the debt cap (K.DEBT_CAP).
    function debtCeiling(world) {
        return Math.min(P().K.DEBT_CAP, Math.max(20000, 4 * creditBase(world)));
    }

    // The daily interest in percent a lender asks of the player now: { rate, factors } with the multiplier of each driver.
    function loanQuote(world, lenderArg) {
        const p = world.player;
        const key = lenderArg === undefined ? lenderOf(world) : lenderArg;
        const nw = Math.max(0, P().netWorth(world));
        const leverage = p.debt / Math.max(1, p.debt + nw);
        const noto = typeof P().notoriety === 'function' ? P().notoriety(world) : P().ranks(world).notoriety;
        const factors = {
            leverage: 1 + 1.5 * leverage,
            rank: 1 - 0.04 * P().ranks(world).trade.index,
            rep: 1 - P().rep(world, key) / 250,
            war: atWarOwner(world, key) ? 1.25 : 1,
            notoriety: 1 + noto / 200
        };
        // above the debt ceiling the bank stops adding interest to the lender it holds the debt for (the arrears)
        if (lenderArg === undefined && p.debt >= debtCeiling(world)) {
            return { rate: 0, lender: key, factors: Object.assign({}, factors, { arrears: 0 }) };
        }
        const raw = lenderBase(world, key) * factors.leverage * factors.rank * factors.rep * factors.war * factors.notoriety;
        return { rate: ST.util.round(ST.util.clamp(raw, LOAN_MIN_RATE, LOAN_MAX_RATE), 4), lender: key, factors: factors };
    }

    function loanRate(world, lenderArg) { return loanQuote(world, lenderArg).rate; }

    function loanLimit(world) {
        const p = world.player;
        if (typeof world.flags.insolvent === 'number' && world.day < world.flags.insolvent + INSOLVENT_DAYS) return 0;
        return Math.max(0, creditBase(world) - p.debt);
    }

    function currentDock(world) {
        return world.loc.dock ? ST.galaxy.dock(world.seed, world.loc.dock) : null;
    }

    function loan(world, amount) {
        const dock = currentDock(world);
        const none = { debt: world.player.debt };
        if (!dock) return fail('not_docked', none);
        if (!dock.services.admin) return fail('service', none);
        if (!Number.isInteger(amount) || amount < K().LOAN_MIN) return fail('qty', none);
        const limit = loanLimit(world);
        if (amount > limit) return fail('limit', Object.assign({ params: { limit: { cr: limit } } }, none));
        world.player.debt += amount;
        world.player.debtLender = officeOwner(world, dock);
        P().addCredits(world, amount, 'loan');
        P().log(world, textOf('startrader.log.loan', { cr: { cr: amount } }));
        return { ok: true, reason: null, debt: world.player.debt };
    }

    // Moves the whole debt to the bank of this office when it asks less interest than the current lender; no fee.
    function refinance(world, dockArg) {
        const none = { debt: world.player.debt };
        const gate = adminGate(world, dockArg, none);
        if (gate.fail) return gate.fail;
        if (world.player.debt <= 0) return fail('debt', none);
        const owner = officeOwner(world, gate.dock);
        const now = loanRate(world);
        const here = loanRate(world, owner);
        if (!(here < now)) return fail('rate', none);
        world.player.debtLender = owner;
        P().log(world, textOf('startrader.log.refinanced', { rate: { num: ST.util.round(here, 2), digits: 2 } }));
        return { ok: true, reason: null, debt: world.player.debt, rate: here, was: now };
    }

    function repay(world, amount) {
        const p = world.player;
        if (p.debt <= 0) return fail('debt', { paid: 0 });
        if (p.credits <= 0) return fail('no_credits', { paid: 0 });
        if (!Number.isFinite(amount) || amount < 1) return fail('qty', { paid: 0 });
        const paid = Math.min(Math.floor(amount), p.credits, p.debt);
        p.credits -= paid;
        p.debt -= paid;
        P().log(world, textOf('startrader.log.repay', { cr: { cr: paid } }));
        return { ok: true, reason: null, paid: paid };
    }

    // 5 % of the hull's list price plus the list price of everything fitted, at least 200.
    function insuredValue(world) {
        let total = ST.hulls.listPrice(world.player.ship.hull);
        ST.ships.fittedItems(world.player.ship).forEach(function (e) { total += e.item.price; });
        return total;
    }

    function insuranceCost(world) {
        let cost = Math.max(200, Math.round(0.05 * insuredValue(world)));
        if (atWarOwner(world, officeOwner(world, currentDock(world)))) cost = Math.round(cost * 1.5);
        return cost;
    }

    // Why a policy is pointless right now ('easy' or 'no_pod'), or null. The policy only pays with an escape pod on Normal and Hard.
    function insureBlock(world) {
        if (world.settings.difficulty === 'easy') return 'insure_easy';
        if (!(ST.ships.stats(world.player.ship).escape > 0)) return 'insure_pod';
        return null;
    }

    function adminGate(world, dockArg, none) {
        const dock = dockOf(world, dockArg);
        if (!dock) return { fail: fail('no_market', none) };
        if (world.loc.dock !== dock.id) return { fail: fail('not_docked', none) };
        if (!dock.services.admin) return { fail: fail('service', none) };
        return { dock: dock };
    }

    // The gate of insure(): the admin office, or with opts.yard any dock with a shipyard.
    function yardGate(world, dockArg, none) {
        const dock = dockOf(world, dockArg);
        if (!dock) return { fail: fail('no_market', none) };
        if (world.loc.dock !== dock.id) return { fail: fail('not_docked', none) };
        if (!(dock.services.shipyard >= 1)) return { fail: fail('service', none) };
        return { dock: dock };
    }

    // What a policy bought at the shipyard of this dock would be: { ok, cost, reason } (reason: service, not_docked, insure_easy,
    // insure_pod, insured when a policy is running, no_credits).
    function insuranceOffer(world, dockArg) {
        const cost = insuranceCost(world);
        const gate = yardGate(world, dockArg, {});
        if (gate.fail) return { ok: false, cost: cost, reason: gate.fail.reason };
        const block = insureBlock(world);
        if (block) return { ok: false, cost: cost, reason: block };
        if (world.player.insurance >= world.day) return { ok: false, cost: cost, reason: 'insured' };
        if (cost > world.player.credits) return { ok: false, cost: cost, reason: 'no_credits' };
        return { ok: true, cost: cost, reason: null };
    }

    function insure(world, dockArg, opts) {
        const gate = (opts && opts.yard ? yardGate : adminGate)(world, dockArg, { paid: 0, until: world.player.insurance });
        if (gate.fail) return gate.fail;
        const block = insureBlock(world);
        if (block) return fail(block, { paid: 0, until: world.player.insurance });
        if (world.player.insurance >= world.day) return fail('insured', { paid: 0, until: world.player.insurance });
        const price = insuranceCost(world);
        if (price > world.player.credits) return fail('no_credits', { paid: 0, until: world.player.insurance });
        P().addCredits(world, -price, 'insurance');
        world.player.insurance = Math.max(world.player.insurance, world.day) + 30;
        P().log(world, textOf('startrader.log.insured', { cr: { cr: price } }));
        return { ok: true, reason: null, paid: price, until: world.player.insurance };
    }

    // The gate pass price at one dock: 40 % off from standing tier 2 with the faction behind the office.
    function gatePassPrice(world, dockArg) {
        const dock = dockOf(world, dockArg);
        const owner = dock ? officeOwner(world, dock) : null;
        return Math.round(K().GATE_PASS * (owner && P().repTier(world, owner) >= 2 ? 0.6 : 1));
    }

    function buyGatePass(world, dockArg) {
        const gate = adminGate(world, dockArg, { paid: 0 });
        if (gate.fail) return gate.fail;
        if (gate.dock.tech < 6) return fail('tech', { paid: 0 });
        if (world.player.passes.gate) return fail('done', { paid: 0 });
        const price = gatePassPrice(world, gate.dock);
        if (price > world.player.credits) return fail('no_credits', { paid: 0 });
        P().addCredits(world, -price, 'gate_pass');
        world.player.passes.gate = true;
        return { ok: true, reason: null, paid: price };
    }

    // ---- insolvency: hand everything over to clear the debt ----------------------------------------

    function cargoAssets(world) {
        let total = 0;
        Object.keys(world.player.cargo).forEach(function (cid) {
            const c = ST.goods.get(cid);
            if (c) total += Math.floor(P().cargoQty(world, cid) * c.base * 0.8);
        });
        return total;
    }

    // Can the captain declare insolvency at this office? The assets (credits, unmarked cargo, the ship above a bare Sparrow)
    // must not cover the debt, and no job may hold given cargo. { ok, reason, debt, assets, hull, lender }.
    function insolvencyQuote(world, dockArg) {
        const p = world.player;
        const none = { debt: p.debt, assets: 0, hull: p.ship.hull, lender: null };
        const gate = adminGate(world, dockArg, none);
        if (gate.fail) return gate.fail;
        if (!(p.debt > 0)) return fail('debt', none);
        const jobs = world.missions && Array.isArray(world.missions.active) ? world.missions.active : [];
        if (jobs.some(function (m) { return m && (m.state === 'active' || m.state === 'ready') && m.data && m.data.given > 0; })) {
            return fail('insolvency_missions', none);
        }
        const bare = ST.ships.value(ST.ships.create('sparrow', { fit: 'default' }));
        const assets = p.credits + cargoAssets(world) + Math.max(0, ST.ships.value(p.ship) - bare) + P().unpaidClaims(world);
        const out = { ok: assets < p.debt, reason: null, debt: p.debt, assets: assets, hull: 'sparrow', lender: lenderOf(world) };
        if (!out.ok) out.reason = 'insolvency_solvent';
        return out;
    }

    function declareInsolvency(world, dockArg) {
        const q = insolvencyQuote(world, dockArg);
        if (!q.ok) return fail(q.reason, { debt: world.player.debt });
        const p = world.player;
        const cleared = p.debt;
        p.credits = 0;
        Object.keys(p.cargo).forEach(function (cid) {
            const n = P().cargoQty(world, cid);
            if (n > 0) P().removeCargo(world, cid, n, { unmarked: true });
        });
        p.claims = {};
        p.ship = ST.ships.create('sparrow', { fit: 'default', name: p.ship.name });
        if (ST.crew) ST.crew.apply(world);
        if (typeof ST.course === 'object' && ST.course !== null && typeof ST.course.step === 'function') ST.course.step(world);
        p.insurance = 0;
        p.debt = 0;
        delete p.debtLender;
        delete world.flags.interestCarry;
        if (q.lender) P().addRep(world, q.lender, -15);
        world.flags.insolvent = world.day;
        P().log(world, textOf('startrader.log.insolvent', { cr: { cr: cleared } }));
        if (ST.events && typeof ST.events.pushNews === 'function') {
            ST.events.pushNews(world, { id: 'insolvent:' + world.day, kind: 'player.insolvent', text: textOf('startrader.news.insolvent', { name: p.name }) });
        }
        return { ok: true, reason: null, debt: cleared, hull: 'sparrow' };
    }

    // The conditions of the charter in the order buyCharter checks them: [{ key, ok }] with the failure reason as key.
    function charterChecks(world, dockArg) {
        const dock = dockOf(world, dockArg);
        if (!dock) return [];
        const here = site(world, dock);
        const parsed = ST.galaxy.parseId(dock.systemId);
        const faction = here.owner ? ST.factions.get(world.seed, here.owner) : null;
        return [
            { key: 'tech', ok: !!(dock.tech >= 8 || (faction && faction.capital === parsed.s)) },
            { key: 'rep', ok: here.rep >= 0 },
            { key: 'legal', ok: ['clean', 'offender'].indexOf(lawState(world, here.owner)) >= 0 },
            { key: 'debt', ok: world.player.debt === 0 },
            { key: 'no_credits', ok: K().CHARTER <= world.player.credits }
        ];
    }

    // The dock whose conditions the charter screens show: the current dock, else the last one the ship used.
    function charterDock(world) {
        const id = world.loc.dock || world.flags.lastDock;
        return id ? ST.galaxy.dock(world.seed, id) : null;
    }

    function buyCharter(world, dockArg) {
        const gate = adminGate(world, dockArg, { paid: 0 });
        if (gate.fail) return gate.fail;
        const dock = gate.dock;
        const none = { paid: 0 };
        if (world.flags.victory !== undefined) return fail('done', none);
        const unmet = charterChecks(world, dock).find(function (c) { return !c.ok; });
        if (unmet) return fail(unmet.key, none);
        P().addCredits(world, -K().CHARTER, 'charter');
        world.flags.victory = world.day;
        world.flags.charterDock = dock.id;
        P().log(world, textOf('startrader.log.charter', {}));
        return { ok: true, reason: null, paid: K().CHARTER };
    }

    function prices(world, dockArg) {
        const dock = dockOf(world, dockArg);
        if (!dock) return null;
        const ship = world.player.ship;
        const missing = Math.max(0, ST.ships.stats(ship).hp - ship.hp);
        return {
            paint: K().PAINT_PER_SIZE * ST.hulls.get(ship.hull).size, insurance: insuranceCost(world), gatePass: gatePassPrice(world, dock),
            charter: K().CHARTER, loanMax: loanLimit(world), interest: loanRate(world, officeOwner(world, dock)),
            repair: Math.ceil(missing * perHpEffective(world, dock)), fuel: ST.economy.fuelPrice(world, dock)
        };
    }

    // The four first steps of a career, derived from the world: [{ id, done }]. Landing elsewhere keeps a small marker in
    // world.flags (set by ST.world.land) because the position alone cannot tell a visited port from the start port.
    function firstSteps(world) {
        const p = world.player;
        const stats = p.stats || {};
        const held = Object.keys(p.cargo || {}).some(function (id) { return p.cargo[id] && p.cargo[id].qty > 0; });
        const course = ST.course && typeof ST.course.get === 'function' ? ST.course.get(world) : null;
        const start = ST.galaxy.startDock(world.seed, p.scenario);
        const flags = world.flags || {};
        // old saves have no marker: a remembered market of any other dock means the player has been there (a Trade Computer
        // remembers whole systems on arrival, so it does not count as evidence)
        let seenElsewhere = false;
        if (!(ST.ships.stats(p.ship).trade > 0)) {
            Object.keys(world.known || {}).forEach(function (g) {
                const prices = world.known[g] && world.known[g].prices ? world.known[g].prices : {};
                if (Object.keys(prices).some(function (id) { return id !== start; })) seenElsewhere = true;
            });
        }
        const landed = !!flags.landedElsewhere || seenElsewhere || (!!world.loc.dock && world.loc.dock !== start);
        // a buyer in this very system needs no route
        const near = function () { return held && !!world.loc.dock && !!ST.deals && !!ST.deals.bound(world); };
        return [
            { id: 'buy', done: stats.trades > 0 || held },
            { id: 'plan', done: !!course || stats.jumps > 0 || landed || near() },
            { id: 'land', done: landed },
            { id: 'sell', done: stats.profit > 0 }
        ];
    }

    Object.assign(ST.player, {
        charterChecks: charterChecks,
        charterDock: charterDock,
        firstSteps: firstSteps,
        shipyardStock: shipyardStock,
        rankBlock: rankBlock,
        gatePassPrice: gatePassPrice,
        debtCeiling: debtCeiling,
        insolvencyQuote: insolvencyQuote,
        declareInsolvency: declareInsolvency,
        insuranceOffer: insuranceOffer,
        outfitterStock: outfitterStock,
        itemSellPrice: itemSellPrice,
        shipOffer: shipOffer,
        buyShip: buyShip,
        quoteItem: quoteItem,
        quoteRemove: quoteRemove,
        buyItem: buyItem,
        sellItem: sellItem,
        buyAmmo: buyAmmo,
        repair: repair,
        refuel: refuel,
        emergencyFuel: emergencyFuel,
        emergencyFuelQuote: emergencyFuelQuote,
        paint: paint,
        loan: loan,
        repay: repay,
        insure: insure,
        buyGatePass: buyGatePass,
        buyCharter: buyCharter,
        prices: prices,
        loanLimit: loanLimit,
        loanRate: loanRate,
        loanQuote: loanQuote,
        debtLender: lenderOf,
        officeOwner: officeOwner,
        refinance: refinance,
        insuranceCost: insuranceCost,
        insureBlock: insureBlock
    });
})(typeof window !== 'undefined' ? window : globalThis);

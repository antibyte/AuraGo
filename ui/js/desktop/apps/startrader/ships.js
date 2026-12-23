/* StarTrader ships: ship state, derived stats, fitting rules, value, repair cost and NPC loadouts. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const SLOTS = ['primary', 'secondary', 'turret', 'utility'];
    const CACHE_MAX = 64;
    const NAME_MAX = 24;

    function deepFreeze(o) {
        if (o && typeof o === 'object' && !Object.isFrozen(o)) {
            Object.freeze(o);
            const keys = Object.keys(o);
            for (let i = 0; i < keys.length; i++) deepFreeze(o[keys[i]]);
        }
        return o;
    }

    const K = deepFreeze({
        SPEED_CAP: 1.6,
        SCENARIO_EXTRAS: {
            trader: [], smuggler: [], hunter: ['seeker_missile', 'scanner_1'], pirate: ['cargo_scoop']
        },
        // Tier tables of the NPC loadouts (rule 10). Tier 0 keeps the default fit of the hull.
        LOADOUT: {
            navyBoost: 1,
            primary: [[], ['pulse_laser', 'beam_laser'], ['beam_laser', 'plasma_cannon', 'railgun'],
                ['plasma_cannon', 'railgun', 'beam_laser']],
            ion: { roles: ['police', 'navy'], item: 'ion_disruptor', tier: 1 },
            missile: { roles: ['pirate', 'hunter'], first: 'seeker_missile', firstTier: 1, second: 'torpedo', secondTier: 3 },
            turret: { item: 'gun_turret', tier: 1, navyItem: 'point_defence', navyTier: 3 },
            shield: ['shield_1', 'shield_1', 'shield_2', 'shield_3'],
            armour: { item: 'armour_1', tier: 2 },
            scanner: { roles: ['police', 'navy'], item: 'scanner_1' },
            ecm: { roles: ['navy'], item: 'ecm', tier: 2 },
            afterburner: { roles: ['pirate', 'hunter', 'police'], tier: 3, item: 'afterburner' }
        }
    });

    // Stat keys that ShipStats consumes by name; every other key of STAT_KEYS passes through (rule 2h).
    const CONSUMED = {
        hp: 1, shield: 1, shieldRegen: 1, energy: 1, energyRegen: 1, range: 1, fuel: 1, cargo: 1, hidden: 1, scan: 1,
        scoop: 1, repair: 1, boostEnergy: 1, cloakEnergy: 1, boost: 1, scanCargo: 1, scanHidden: 1, cargoScoop: 1,
        tractor: 1, trade: 1, escape: 1, autodock: 1, cloak: 1, ecm: 1, pd: 1,
        hpMul: 1, speedMul: 1, accelMul: 1, turnMul: 1, dmgMul: 1
    };

    const cache = new Map();
    let modeCacheSrc = null;
    let modeCache = null;

    function round1(v) { return ST.util.round(v, 1); }
    function round3(v) { return ST.util.round(v, 3); }

    function slotsOf(hull) {
        return hull.slots;
    }

    // Accepts both forms of STAT_KEYS: { key: mode } and { add: [], mul: [], max: [] }.
    function modes() {
        const src = ST.equipment.STAT_KEYS;
        if (src === modeCacheSrc && modeCache) return modeCache;
        const out = {};
        if (Array.isArray(src.add) || Array.isArray(src.mul) || Array.isArray(src.max)) {
            ['add', 'mul', 'max'].forEach(function (mode) {
                (src[mode] || []).forEach(function (key) { out[key] = mode; });
            });
        } else {
            Object.keys(src).forEach(function (key) { out[key] = src[key]; });
        }
        modeCacheSrc = src;
        modeCache = out;
        return out;
    }

    function fittedItems(fit) {
        const out = [];
        for (let s = 0; s < SLOTS.length; s++) {
            const arr = (fit && fit[SLOTS[s]]) || [];
            for (let i = 0; i < arr.length; i++) {
                const item = arr[i] ? ST.equipment.get(arr[i]) : null;
                if (item) out.push({ slot: SLOTS[s], index: i, item: item });
            }
        }
        return out;
    }

    // extra: a stats object that belongs to no item (ship.mods: the crew, a legend's own strength), counted like one more item.
    function aggregate(items, extra) {
        const m = modes();
        const A = {};
        const keys = Object.keys(m);
        for (let k = 0; k < keys.length; k++) A[keys[k]] = m[keys[k]] === 'mul' ? 1 : 0;
        for (let i = 0; i < items.length + (extra ? 1 : 0); i++) {
            const st = (i < items.length ? items[i].item.stats : extra) || {};
            for (let k = 0; k < keys.length; k++) {
                const v = st[keys[k]];
                if (typeof v !== 'number' || !Number.isFinite(v)) continue;
                const mode = m[keys[k]];
                if (mode === 'add') A[keys[k]] += v;
                else if (mode === 'mul') A[keys[k]] *= v;
                else if (mode === 'max') A[keys[k]] = Math.max(A[keys[k]], v);
            }
        }
        return { A: A, modes: m };
    }

    function weaponDps(weapon) {
        if (!weapon) return 0;
        if (weapon.kind === 'bolt') return weapon.dmg * weapon.rate;
        if (weapon.kind === 'beam') return weapon.dmg;
        return 0;
    }

    // Energy per second a ship burns firing every primary and turret mount (bolts: energy x rate, beams: energy per second)
    // against its regeneration; point defence only fires at missiles and is left out. Used for the shipyard line.
    function energyBudget(st) {
        let use = 0;
        ((st && st.mounts) || []).forEach(function (m) {
            const w = m.weapon;
            if (!w || m.slot === 'secondary' || w.pd) return;
            use += w.kind === 'beam' ? w.energy : (w.kind === 'bolt' ? w.energy * w.rate : 0);
        });
        const regen = (st && st.energyRegen) || 0;
        return { use: round1(use), regen: round1(regen), net: round1(regen - use) };
    }

    function computeStats(hull, fit, mods) {
        const R = ST.hulls.RULES;
        const Q = ST.equipment.RULES;
        const items = fittedItems(fit);
        const agg = aggregate(items, mods);
        const A = agg.A;
        const num = function (v) { return typeof v === 'number' && Number.isFinite(v) ? v : 0; };
        let mass = hull.mass;
        let scanTier = 0;
        const mounts = [];
        const ammoCap = {};
        let dps = 0;
        for (let i = 0; i < items.length; i++) {
            const it = items[i].item;
            mass += it.mass;
            if (it.group === 'scanner') scanTier = Math.max(scanTier, it.tier);
        }
        ['primary', 'secondary', 'turret'].forEach(function (slot) {
            items.forEach(function (e) {
                if (e.slot !== slot || !e.item.weapon) return;
                mounts.push({ slot: slot, index: e.index, item: e.item.id, weapon: Object.assign({}, e.item.weapon) });
                if (slot !== 'secondary') dps += weaponDps(e.item.weapon);
                if (e.item.weapon.ammo > 0) ammoCap[e.item.id] = (ammoCap[e.item.id] || 0) + e.item.weapon.ammo;
            });
        });
        const hp = Math.round((hull.hp + A.hp) * A.hpMul);
        const shield = Math.round(hull.shield + A.shield);
        const energy = Math.round(hull.energy + A.energy);
        const out = {
            hull: hull.id, size: hull.size, radius: hull.radius, mass: round3(mass),
            hp: hp, shield: shield,
            shieldRegen: round1(R.shieldRegenFrac * shield + A.shieldRegen), shieldDelay: R.shieldDelay,
            energy: energy, energyRegen: round1(R.energyRegenFrac * energy + A.energyRegen),
            speed: Math.round(Math.min(K.SPEED_CAP * hull.speed, hull.speed * A.speedMul)),
            accel: round1(hull.accel * A.accelMul * hull.mass / mass),
            turn: round3(hull.turn * A.turnMul), cruise: R.cruiseMul,
            cargo: hull.cargo + A.cargo, hidden: 0,
            fuel: hull.fuel + A.fuel, fuelRate: hull.fuelRate,
            range: ST.util.clamp(hull.range + A.range, R.rangeMin, R.rangeMax),
            scan: R.sensor + A.scan, scanTier: ST.util.clamp(scanTier, 0, 3), scanCargo: A.scanCargo, scanHidden: A.scanHidden,
            scoop: A.scoop, repair: A.repair, ecm: A.ecm, pd: A.pd, tractor: A.tractor, cargoScoop: A.cargoScoop,
            boost: A.boost > 0 ? Q.afterburnerMult : 0, boostEnergy: A.boost > 0 ? Q.afterburnerEnergy : 0,
            cloak: A.cloak, cloakEnergy: A.cloak > 0 ? Math.max(0, Q.cloakDrain + A.cloakEnergy) : 0,
            autodock: A.autodock, trade: A.trade, escape: A.escape,
            ionDecay: Q.ionDecay, dmg: A.dmgMul, dps: round1(dps * A.dmgMul), mounts: mounts, ammoCap: ammoCap
        };
        out.hidden = Math.min(out.cargo, hull.hidden + A.hidden);
        out.hidden = Math.max(0, out.hidden);
        // Rule 2h: keys the formulas above do not know pass through under their own name.
        const m = agg.modes;
        Object.keys(m).forEach(function (key) {
            if (CONSUMED[key]) return;
            if (m[key] === 'mul') {
                const base = key.replace(/Mul$/, '');
                if (base !== key && typeof out[base] === 'number') out[base] = out[base] * A[key];
            } else if (!Object.prototype.hasOwnProperty.call(out, key)) {
                out[key] = num(A[key]);
            }
        });
        return out;
    }

    function copyStats(src) {
        const out = Object.assign({}, src);
        out.mounts = src.mounts.map(function (m) { return { slot: m.slot, index: m.index, item: m.item, weapon: Object.assign({}, m.weapon) }; });
        out.ammoCap = Object.assign({}, src.ammoCap);
        return out;
    }

    function fitKey(ship) {
        const f = ship.fit || {};
        const key = ship.hull + '|' + SLOTS.map(function (s) { return (f[s] || []).join(','); }).join('/');
        return ship.mods ? key + '|' + JSON.stringify(ship.mods) : key;
    }

    function stats(ship) {
        const hull = ST.hulls.get(ship && ship.hull);
        if (!hull) return null;
        const key = fitKey(ship);
        let hit = cache.get(key);
        if (!hit) {
            hit = computeStats(hull, ship.fit, ship.mods);
            if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
            cache.set(key, hit);
        }
        return copyStats(hit);
    }

    function canFit(ship, slot, index, itemId) {
        const hull = ST.hulls.get(ship && ship.hull);
        if (!hull || SLOTS.indexOf(slot) < 0) return { ok: false, reason: 'index' };
        if (!Number.isInteger(index) || index < 0 || index >= slotsOf(hull)[slot]) return { ok: false, reason: 'index' };
        if (itemId === null || itemId === undefined) return { ok: true, reason: null };
        const item = ST.equipment.get(itemId);
        if (!item) return { ok: false, reason: 'item' };
        if (item.slot !== slot) return { ok: false, reason: 'slot' };
        const fitted = fittedItems(ship.fit);
        let same = 0;
        for (let i = 0; i < fitted.length; i++) {
            const e = fitted[i];
            if (e.slot === slot && e.index === index) continue;
            if (item.group && e.item.group === item.group) return { ok: false, reason: 'max' };
            if (e.item.id === item.id) same++;
        }
        const max = typeof item.max === 'number' ? item.max : 99;
        if (same >= max) return { ok: false, reason: 'max' };
        return { ok: true, reason: null };
    }

    function clampToStats(ship) {
        const st = stats(ship);
        ship.hp = Math.min(ship.hp, st.hp);
        ship.fuel = Math.min(ship.fuel, st.fuel);
        const ammo = ship.ammo || (ship.ammo = {});
        Object.keys(ammo).forEach(function (id) {
            const cap = st.ammoCap[id] || 0;
            if (cap <= 0) delete ammo[id];
            else ammo[id] = Math.min(Math.max(0, Math.floor(ammo[id])), cap);
        });
        return st;
    }

    function fit(ship, slot, index, itemId) {
        const chk = canFit(ship, slot, index, itemId);
        if (!chk.ok) return { ok: false, reason: chk.reason, removed: null };
        if (!ship.fit) ship.fit = {};
        const arr = ship.fit[slot] || (ship.fit[slot] = []);
        while (arr.length <= index) arr.push(null);
        const removed = arr[index] || null;
        arr[index] = itemId === undefined ? null : itemId;
        clampToStats(ship);
        return { ok: true, reason: null, removed: removed };
    }

    function emptyFit(hull) {
        const out = {};
        SLOTS.forEach(function (s) { out[s] = new Array(hull.slots[s]).fill(null); });
        return out;
    }

    // Builds a fit from a candidate object; every item must pass canFit in slot order, others become null.
    function sanitizeFit(hull, candidate) {
        const probe = { hull: hull.id, fit: emptyFit(hull) };
        SLOTS.forEach(function (slot) {
            const src = candidate && Array.isArray(candidate[slot]) ? candidate[slot] : [];
            for (let i = 0; i < hull.slots[slot]; i++) {
                const id = src[i] || null;
                if (id && canFit(probe, slot, i, id).ok) probe.fit[slot][i] = id;
            }
        });
        return probe.fit;
    }

    function placeFirstEmpty(ship, slot, itemId) {
        const hull = ST.hulls.get(ship.hull);
        for (let i = 0; i < hull.slots[slot]; i++) {
            if (ship.fit[slot][i]) continue;
            if (canFit(ship, slot, i, itemId).ok) {
                ship.fit[slot][i] = itemId;
                return true;
            }
        }
        return false;
    }

    function copyLivery(l) {
        return l && typeof l === 'object' ? { a: l.a, b: l.b, glow: l.glow } : null;
    }

    function create(hullId, opts) {
        const hull = ST.hulls.get(hullId);
        if (!hull) throw new TypeError('startrader: unknown hull ' + hullId);
        const o = opts || {};
        let layout;
        if (o.fit === 'empty') {
            layout = emptyFit(hull);
        } else if (o.fit && typeof o.fit === 'object') {
            layout = sanitizeFit(hull, o.fit);
        } else {
            layout = sanitizeFit(hull, hull.fit0);
            const extras = (o.scenario && K.SCENARIO_EXTRAS[o.scenario]) || [];
            const probe = { hull: hull.id, fit: layout };
            extras.forEach(function (id) {
                const item = ST.equipment.get(id);
                if (item) placeFirstEmpty(probe, item.slot, id);
            });
        }
        const ship = {
            hull: hull.id, name: String(o.name || '').slice(0, NAME_MAX), livery: copyLivery(o.livery),
            hp: 0, fuel: 0, fit: layout, ammo: {}
        };
        if (o.mods && typeof o.mods === 'object') ship.mods = Object.assign({}, o.mods);
        const st = stats(ship);
        ship.hp = st.hp;
        ship.fuel = st.fuel;
        Object.keys(st.ammoCap).forEach(function (id) { ship.ammo[id] = st.ammoCap[id]; });
        return ship;
    }

    function ammoValue(ship) {
        let total = 0;
        const ammo = ship.ammo || {};
        Object.keys(ammo).forEach(function (id) {
            const item = ST.equipment.get(id);
            if (item && item.weapon) total += Math.floor(ammo[id] * item.weapon.ammoPrice * 0.5);
        });
        return total;
    }

    function value(ship) {
        const hull = ST.hulls.get(ship.hull);
        const st = stats(ship);
        let total = Math.round(hull.price * 0.6 * (0.5 + 0.5 * ST.util.clamp(ship.hp / st.hp, 0, 1)));
        fittedItems(ship.fit).forEach(function (e) { total += Math.round(e.item.price * 0.5); });
        return total + ammoValue(ship);
    }

    function repairPerHp(hull) {
        return Math.max(2, Math.round(hull.price * 0.04 / hull.hp));
    }

    function repairCost(ship) {
        const hull = ST.hulls.get(ship.hull);
        const st = stats(ship);
        return Math.max(0, Math.ceil((st.hp - ship.hp) * repairPerHp(hull)));
    }

    function reservedUnits(world) {
        if (!world || !ST.missions || typeof ST.missions.reserved !== 'function') return 0;
        const n = ST.missions.reserved(world);
        return typeof n === 'number' && Number.isFinite(n) ? n : 0;
    }

    function cargoUsed(player, world) {
        let used = 0;
        const cargo = (player && player.cargo) || {};
        Object.keys(cargo).forEach(function (cid) { used += cargo[cid].qty || 0; });
        return used + reservedUnits(world);
    }

    function cargoFree(player, world) {
        return stats(player.ship).cargo - cargoUsed(player, world);
    }

    function defaultLivery() {
        // Part 0.9 / registry X1: the default livery is the untouched painting (null), whatever the hull.
        return null;
    }

    function hiddenSplit(player, isContraband) {
        const st = stats(player.ship);
        const hidden = {};
        const visible = {};
        const bad = [];
        const cargo = player.cargo || {};
        Object.keys(cargo).forEach(function (cid) {
            const qty = cargo[cid].qty || 0;
            if (qty <= 0) return;
            if (isContraband(cid)) bad.push(cid);
            else visible[cid] = qty;
        });
        const base = function (cid) { const c = ST.goods.get(cid); return c ? c.base : 0; };
        bad.sort(function (a, b) { return base(b) - base(a) || (a < b ? -1 : a > b ? 1 : 0); });
        let room = st.hidden;
        bad.forEach(function (cid) {
            const qty = cargo[cid].qty;
            const inHold = Math.min(room, qty);
            room -= inHold;
            if (inHold > 0) hidden[cid] = inHold;
            if (qty - inHold > 0) visible[cid] = qty - inHold;
        });
        return { hidden: hidden, visible: visible };
    }

    // ---- NPC loadouts (rule 10) ---------------------------------------------------------------

    function priceOf(id) {
        const item = id ? ST.equipment.get(id) : null;
        return item ? item.price : -1;
    }

    // Puts item into the first slot of its type that is empty or holds something cheaper and passes canFit.
    function upgradeInto(ship, itemId, cheaper) {
        const item = ST.equipment.get(itemId);
        if (!item) return false;
        const hull = ST.hulls.get(ship.hull);
        const arr = ship.fit[item.slot];
        for (let i = 0; i < hull.slots[item.slot]; i++) {
            if (arr[i] && !(cheaper && priceOf(arr[i]) < item.price)) continue;
            if (canFit(ship, item.slot, i, itemId).ok) {
                arr[i] = itemId;
                return true;
            }
        }
        return false;
    }

    function upgradeShield(ship, itemId) {
        const item = ST.equipment.get(itemId);
        const arr = ship.fit.utility;
        for (let i = 0; i < arr.length; i++) {
            const cur = arr[i] ? ST.equipment.get(arr[i]) : null;
            if (cur && !(cur.group === 'shield' && cur.tier < item.tier)) continue;
            if (canFit(ship, 'utility', i, itemId).ok) {
                arr[i] = itemId;
                return true;
            }
        }
        return false;
    }

    function loadout(hullId, role, tier, rng) {
        const hull = ST.hulls.get(hullId);
        if (!hull) return null;
        const L = K.LOADOUT;
        const ship = { hull: hull.id, fit: sanitizeFit(hull, hull.fit0) };
        let t = ST.util.clamp(Math.floor(Number(tier) || 0), 0, 3);
        if (role === 'navy') t = Math.min(3, t + L.navyBoost);
        const gen = rng || ST.rng.stream('loadout', hullId, String(role), t);
        if (t >= 1) {
            if (L.ion.roles.indexOf(role) >= 0 && t >= L.ion.tier) upgradeInto(ship, L.ion.item, true);
            if (role !== 'trader' && role !== 'civ') {
                const pick = gen.pick(L.primary[t]);
                if (pick) upgradeInto(ship, pick, true);
            }
            if (L.missile.roles.indexOf(role) >= 0) {
                if (t >= L.missile.firstTier) upgradeInto(ship, L.missile.first, false);
                if (t >= L.missile.secondTier && hull.slots.secondary > 1 && !ship.fit.secondary[1]) {
                    if (canFit(ship, 'secondary', 1, L.missile.second).ok) ship.fit.secondary[1] = L.missile.second;
                }
            }
            if (t >= L.turret.tier) {
                for (let i = 0; i < hull.slots.turret; i++) {
                    if (!ship.fit.turret[i] && canFit(ship, 'turret', i, L.turret.item).ok) ship.fit.turret[i] = L.turret.item;
                }
                if (role === 'navy' && t >= L.turret.navyTier) upgradeInto(ship, L.turret.navyItem, true);
            }
            upgradeShield(ship, L.shield[Math.min(3, t)]);
            if (t >= L.armour.tier) upgradeInto(ship, L.armour.item, false);
            if (L.scanner.roles.indexOf(role) >= 0) upgradeInto(ship, L.scanner.item, false);
            if (L.ecm.roles.indexOf(role) >= 0 && t >= L.ecm.tier) upgradeInto(ship, L.ecm.item, false);
            if (L.afterburner.roles.indexOf(role) >= 0 && t >= L.afterburner.tier) upgradeInto(ship, L.afterburner.item, false);
        }
        return sanitizeFit(hull, ship.fit);
    }

    ST.ships = {
        K: K,
        create: create,
        stats: stats,
        energyBudget: energyBudget,
        canFit: canFit,
        fit: fit,
        value: value,
        repairCost: repairCost,
        cargoUsed: cargoUsed,
        cargoFree: cargoFree,
        defaultLivery: defaultLivery,
        loadout: loadout,
        hiddenSplit: hiddenSplit,
        repairPerHp: function (hullId) { const h = ST.hulls.get(hullId); return h ? repairPerHp(h) : 0; },
        ammoValue: ammoValue,
        sanitizeFit: function (hullId, candidate) { const h = ST.hulls.get(hullId); return h ? sanitizeFit(h, candidate) : null; },
        fittedItems: function (ship) { return fittedItems(ship.fit); },
        clamp: clampToStats
    };
})(typeof window !== 'undefined' ? window : globalThis);

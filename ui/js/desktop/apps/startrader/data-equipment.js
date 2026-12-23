/* StarTrader data-equipment: the 46 fittable items (six of them unique), weapon parameters, service icons and stat vocabulary. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const SLOTS = ['primary', 'secondary', 'turret', 'utility'];

    const STAT_KEYS = {
        hp: 'add', shield: 'add', shieldRegen: 'add', energy: 'add', energyRegen: 'add', range: 'add', fuel: 'add',
        cargo: 'add', hidden: 'add', scan: 'add', scoop: 'add', repair: 'add', boostEnergy: 'add', cloakEnergy: 'add',
        hpMul: 'mul', speedMul: 'mul', accelMul: 'mul', turnMul: 'mul', dmgMul: 'mul', fuelRateMul: 'mul', scanMul: 'mul',
        boost: 'max', scanCargo: 'max', scanHidden: 'max', cargoScoop: 'max', tractor: 'max', trade: 'max',
        escape: 'max', autodock: 'max', cloak: 'max', ecm: 'max', pd: 'max', feeCut: 'max', ram: 'max'
    };

    const RULES = {
        aimAssist: 0.105, turretTrack: 2.5, missileLifeMul: 1.25, mineArm: 1.5, mineLife: 60,
        maxMinesPerOwner: 8, ionDisableFrac: 0.5, ionDecay: 8, ecmRange: 400,
        mineTrigger: 70, afterburnerMult: 1.6, afterburnerEnergy: 22, cloakDrain: 21
    };

    // [id, slot, tier, group, max, price, techMin, mass, [sheet, frame], stats]
    // New rows go to the end: an outfitter draws two numbers per row in this order, so an insertion would reshuffle every shop.
    const ITEMS = [
        ['pulse_laser', 'primary', 1, null, 99, 900, 0, 2, [1, 0], {}],
        ['beam_laser', 'primary', 2, null, 99, 9500, 4, 3, [1, 1], {}],
        ['plasma_cannon', 'primary', 2, null, 99, 24000, 5, 5, [1, 2], {}],
        ['railgun', 'primary', 3, null, 99, 30000, 7, 7, [1, 3], {}],
        ['ion_disruptor', 'primary', 2, null, 99, 16000, 4, 3, [1, 4], {}],
        ['flak_cannon', 'primary', 1, null, 99, 3000, 3, 4, [1, 5], {}],
        ['seeker_missile', 'secondary', 1, null, 99, 8000, 3, 3, [2, 0], {}],
        ['torpedo', 'secondary', 3, null, 99, 32000, 6, 8, [2, 1], {}],
        ['emp_missile', 'secondary', 2, null, 99, 21000, 5, 4, [2, 2], {}],
        ['mine', 'secondary', 2, null, 99, 8000, 4, 4, [2, 3], {}],
        ['gun_turret', 'turret', 2, null, 99, 14000, 3, 5, [2, 4], {}],
        ['point_defence', 'turret', 2, null, 99, 22000, 5, 4, [2, 5], { pd: 1 }],
        ['shield_1', 'utility', 1, 'shield', 99, 4500, 1, 3, [3, 0], { shield: 60, shieldRegen: 2 }],
        ['shield_2', 'utility', 2, 'shield', 99, 22000, 4, 5, [3, 1], { shield: 160, shieldRegen: 5 }],
        ['shield_3', 'utility', 3, 'shield', 99, 85000, 7, 8, [3, 2], { shield: 360, shieldRegen: 10 }],
        ['armour_1', 'utility', 1, 'armour', 99, 3500, 1, 8, [3, 3], { hpMul: 1.20 }],
        ['armour_2', 'utility', 2, 'armour', 99, 19000, 4, 14, [3, 4], { hpMul: 1.45 }],
        ['armour_3', 'utility', 3, 'armour', 99, 72000, 7, 20, [3, 5], { hpMul: 1.80 }],
        ['engine_1', 'utility', 1, 'engine', 99, 6500, 2, 3, [4, 0], { speedMul: 1.08, accelMul: 1.12 }],
        ['engine_2', 'utility', 2, 'engine', 99, 28000, 5, 4, [4, 1], { speedMul: 1.16, accelMul: 1.25 }],
        ['engine_3', 'utility', 3, 'engine', 99, 90000, 7, 5, [4, 2], { speedMul: 1.25, accelMul: 1.40, turnMul: 1.10 }],
        ['afterburner', 'utility', 2, 'afterburner', 99, 12000, 3, 3, [4, 3], { boost: 1 }],
        ['fuel_scoop', 'utility', 1, 'scoop', 99, 8500, 2, 2, [4, 4], { scoop: 1.5 }],
        ['jump_drive_1', 'utility', 1, 'jump', 99, 11000, 3, 4, [4, 5], { range: 20, fuel: 4 }],
        ['jump_drive_2', 'utility', 2, 'jump', 99, 42000, 5, 6, [5, 0], { range: 45, fuel: 10 }],
        ['jump_drive_3', 'utility', 3, 'jump', 99, 140000, 8, 8, [5, 1], { range: 80, fuel: 18 }],
        ['cargo_rack', 'utility', 1, null, 4, 2500, 0, 2, [5, 2], { cargo: 5 }],
        ['hidden_compartment', 'utility', 2, null, 2, 15000, 2, 1, [5, 3], { hidden: 4 }],
        ['cargo_scoop', 'utility', 1, 'cargoscoop', 99, 5500, 2, 2, [5, 4], { cargoScoop: 1 }],
        ['tractor_beam', 'utility', 2, 'tractor', 99, 17000, 4, 3, [5, 5], { tractor: 300 }],
        ['scanner_1', 'utility', 1, 'scanner', 99, 2500, 1, 1, [6, 0], { scan: 1500 }],
        ['scanner_2', 'utility', 2, 'scanner', 99, 12000, 4, 2, [6, 1], { scan: 3000, scanCargo: 1 }],
        ['scanner_3', 'utility', 3, 'scanner', 99, 38000, 7, 2, [6, 2], { scan: 5000, scanCargo: 1, scanHidden: 1 }],
        ['trade_computer', 'utility', 2, 'trade', 99, 11000, 4, 1, [6, 3], { trade: 1 }],
        ['repair_drone', 'utility', 3, 'repair', 99, 28000, 6, 3, [6, 4], { repair: 1.5 }],
        ['escape_pod', 'utility', 1, 'escape', 99, 3000, 1, 2, [6, 5], { escape: 1 }],
        ['docking_computer', 'utility', 1, 'dock', 99, 6500, 3, 1, [7, 0], { autodock: 1 }],
        ['cloak', 'utility', 3, 'cloak', 99, 240000, 9, 6, [7, 1], { cloak: 1 }],
        ['ecm', 'utility', 2, 'ecm', 99, 19000, 4, 2, [7, 2], { ecm: 0.6 }],
        ['mining_laser', 'primary', 1, null, 99, 1800, 1, 3, [8, 0], {}],
        // the six trophies of the legends (UNIQUE below): never for sale, one each, free to refit for the captain who won them
        ['kettle_core', 'utility', 3, 'reactor', 1, 0, 0, 4, [8, 1], { energy: 80, energyRegen: 10 }],
        ['ram_prow', 'utility', 3, 'prow', 1, 0, 0, 12, [8, 2], { ram: 1, hpMul: 1.10 }],
        ['brood_rack', 'secondary', 3, null, 1, 0, 0, 5, [8, 3], {}],
        ['storm_coil', 'utility', 3, 'coil', 1, 0, 0, 5, [8, 4], { shield: 80, shieldRegen: 8 }],
        ['porcelain_drone', 'utility', 3, 'repair', 1, 0, 0, 2, [8, 5], { repair: 3.5 }],
        ['abbots_lantern', 'utility', 3, 'cloak', 1, 0, 0, 4, [9, 0], { cloak: 1, cloakEnergy: -21 }]
    ];
    const UNIQUE = { kettle_core: 1, ram_prow: 1, brood_rack: 1, storm_coil: 1, porcelain_drone: 1, abbots_lantern: 1 };

    // id -> [kind, dmg, ion, rate, speed, range, energy, arc, ammo, ammoPrice, homing, blast, color]
    const WEAPONS = {
        pulse_laser: ['bolt', 9, 0, 3.0, 900, 520, 4, 0.105, 0, 0, 0, 0, '#ff4a3d'],
        beam_laser: ['beam', 34, 0, 0, 0, 380, 18, 0.105, 0, 0, 0, 0, '#ffb347'],
        plasma_cannon: ['bolt', 34, 0, 1.2, 650, 480, 14, 0.105, 0, 0, 0, 0, '#6dff7a'],
        railgun: ['bolt', 68, 0, 0.6, 1600, 900, 26, 0.035, 0, 0, 0, 0, '#a8e0ff'],
        ion_disruptor: ['bolt', 3, 24, 1.5, 750, 420, 10, 0.105, 0, 0, 0, 0, '#5aa0ff'],
        flak_cannon: ['bolt', 14, 0, 2.0, 700, 380, 6, 0.105, 0, 0, 0, 60, '#ffd27a'],
        seeker_missile: ['missile', 70, 0, 0.5, 420, 800, 0, 0.6, 8, 240, 2.6, 0, '#ffe9b0'],
        torpedo: ['missile', 320, 0, 0.2, 220, 900, 0, 0.4, 4, 1500, 0.9, 60, '#ff7040'],
        emp_missile: ['missile', 10, 140, 0.33, 360, 750, 0, 0.6, 4, 800, 2.0, 50, '#8fd0ff'],
        // a mine goes off 70 units from the hull (mineTrigger): its blast has to reach well past that, or nobody feels it
        mine: ['mine', 160, 0, 0.5, 20, 70, 0, 0, 8, 400, 0, 160, '#ff3050'],
        gun_turret: ['bolt', 7, 0, 2.5, 850, 480, 4, 3.1416, 0, 0, 0, 0, '#ff8a5c'],
        point_defence: ['bolt', 4, 0, 6.0, 1200, 300, 2, 3.1416, 0, 0, 0, 0, '#f4f1e6'],
        mining_laser: ['beam', 12, 0, 0, 0, 300, 10, 0.105, 0, 0, 0, 0, '#7dffd0'],
        brood_rack: ['mine', 190, 0, 0.8, 20, 70, 0, 0, 16, 300, 0, 190, '#d774ff']
    };

    const SERVICE_ROWS = [['gate_pass', 3], ['paint_job', 4], ['repair_kit', 5]];

    function deepFreeze(o) {
        if (o && typeof o === 'object' && !Object.isFrozen(o)) {
            Object.freeze(o);
            const keys = Object.keys(o);
            for (let i = 0; i < keys.length; i++) deepFreeze(o[keys[i]]);
        }
        return o;
    }

    function weaponOf(id) {
        const w = WEAPONS[id];
        if (!w) return null;
        return {
            kind: w[0], dmg: w[1], ion: w[2], rate: w[3], speed: w[4], range: w[5], energy: w[6], arc: w[7],
            ammo: w[8], ammoPrice: w[9], homing: w[10], blast: w[11], color: w[12], pd: id === 'point_defence'
        };
    }

    const LIST = ITEMS.map(function (r) {
        return {
            id: r[0], slot: r[1], tier: r[2], price: r[5], techMin: r[6], mass: r[7],
            icon: ['equip-' + r[8][0], r[8][1]], stats: r[9], weapon: weaponOf(r[0]), group: r[3], max: r[4], unique: UNIQUE[r[0]] === 1
        };
    });
    deepFreeze(LIST);

    const BY_ID = {};
    for (let i = 0; i < LIST.length; i++) {
        if (BY_ID[LIST[i].id]) throw new Error('startrader: duplicate id ' + LIST[i].id);
        BY_ID[LIST[i].id] = LIST[i];
    }
    Object.freeze(BY_ID);

    const SERVICES = {};
    SERVICE_ROWS.forEach(function (r) {
        SERVICES[r[0]] = { id: r[0], icon: ['equip-7', r[1]], nameKey: 'startrader.service.' + r[0] + '.name' };
    });

    function get(id) {
        return Object.prototype.hasOwnProperty.call(BY_ID, id) ? BY_ID[id] : null;
    }

    function forSlot(slot) {
        return LIST.filter(function (item) { return item.slot === slot; });
    }

    ST.equipment = {
        LIST: LIST,
        BY_ID: BY_ID,
        get: get,
        nameKey: function (id) { return 'startrader.equip.' + id + '.name'; },
        descKey: function (id) { return 'startrader.equip.' + id + '.desc'; },
        slotKey: function (slot) { return 'startrader.slot.' + slot; },
        statKey: function (key) { return 'startrader.stat.' + key; },
        forSlot: forSlot,
        SERVICES: deepFreeze(SERVICES),
        STAT_KEYS: deepFreeze(STAT_KEYS),
        SLOTS: deepFreeze(SLOTS),
        RULES: deepFreeze(RULES)
    };
})(typeof window !== 'undefined' ? window : globalThis);

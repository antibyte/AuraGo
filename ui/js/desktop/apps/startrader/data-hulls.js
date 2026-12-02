/* StarTrader data-hulls: the 14 hulls with flight and trade numbers, default fittings and shared flight rules. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const RULES = {
        energyRegenFrac: 0.14, shieldRegenFrac: 0.08, shieldDelay: 3.0, cargoMass: 0.5, sensor: 6000,
        massLock: 1500, cruiseMul: 8, jumpClear: 2500, jumpCharge: 3.0, landExtra: 400,
        rangeMin: 60, rangeMax: 220, tankHops: 2
    };

    // id | role | size | price | techMin | yardTier | sale | repMin | npcRoles | cargo | hidden | rankMin
    // rankMin: "-" or t<n> (trade rank index n) / c<n> (combat rank index n) needed to buy the hull
    const TRADE = [
        'sparrow|starter|1|1500|0|1|any|0|civ,trader|10|0|-',
        'mule|freighter|2|14000|1|1|any|0|trader,civ|28|0|-',
        'drifter|smuggler|1|38000|3|1|any|0|trader,pirate,hunter|18|6|-',
        'packhorse|freighter|2|72000|2|2|any|0|trader|55|0|-',
        'caravel|armed_merchant|2|160000|4|2|any|0|trader,hunter|45|0|-',
        'leviathan|bulk|3|640000|5|3|any|0|trader|130|0|t4',
        'argosy|flagship|3|4500000|7|3|any|0|trader|220|0|t6',
        'stiletto|yacht|1|260000|6|2|any|0|civ,hunter|16|0|-',
        'wasp|fighter|1|26000|2|1|any|0|hunter,pirate|4|0|-',
        'corsair|raider|1|58000|3|1|shady|0|pirate,hunter|14|0|-',
        'marauder|frigate|2|420000|5|3|shady|0|pirate|36|0|c3',
        'lancer|interceptor|1|120000|5|2|faction|40|police,navy|6|0|-',
        'warden|corvette|2|520000|6|3|faction|60|police,navy|20|0|c5',
        'bastion|cruiser|4|9000000|8|3|faction|85|navy|40|0|c7'
    ];

    // id | hp | shield | energy | speed | accel | turn | fuel | fuelRate | range | P | S | T | U | mass | radius
    const FLIGHT = [
        'sparrow|80|40|80|170|120|2.6|14|0.10|70|1|0|0|2|18|9',
        'mule|160|60|90|130|70|1.8|22|0.13|65|1|1|0|3|46|14',
        'drifter|120|80|120|230|160|2.8|20|0.09|90|2|0|0|3|30|13',
        'packhorse|260|100|120|115|55|1.4|30|0.15|70|1|1|1|4|90|22',
        'caravel|340|180|200|145|80|1.7|34|0.14|85|3|1|1|4|85|20',
        'leviathan|700|260|220|95|35|0.9|50|0.22|60|1|1|2|5|260|42',
        'argosy|1200|600|420|120|50|1.0|80|0.25|80|2|2|3|7|380|50',
        'stiletto|150|160|220|260|190|2.9|40|0.08|140|2|0|0|4|32|16',
        'wasp|110|70|140|240|200|3.4|12|0.10|60|2|1|0|2|20|9',
        'corsair|180|110|160|225|165|3.0|20|0.11|85|2|1|0|2|34|15',
        'marauder|520|260|260|160|90|1.9|36|0.15|75|3|2|1|4|120|28',
        'lancer|170|150|200|250|200|3.2|18|0.10|80|2|1|0|2|28|11',
        'warden|480|300|300|175|100|2.0|36|0.14|85|3|2|1|4|110|24',
        'bastion|2400|1600|800|110|40|0.7|90|0.30|90|4|3|4|7|900|60'
    ];

    // id -> [primary, secondary, turret, utility]; "id*n" repeats an item n times
    const FIT0 = {
        sparrow: [['pulse_laser'], [], [], []],
        mule: [['pulse_laser'], [], [], []],
        drifter: [['pulse_laser*2'], [], [], []],
        packhorse: [['pulse_laser'], [], [], ['shield_1']],
        caravel: [['pulse_laser*2'], [], ['gun_turret'], ['shield_1']],
        leviathan: [['pulse_laser'], [], ['gun_turret'], ['shield_1']],
        argosy: [['beam_laser'], [], ['gun_turret*2'], ['shield_2', 'armour_1']],
        stiletto: [['pulse_laser'], [], [], ['shield_1', 'jump_drive_1']],
        wasp: [['pulse_laser*2'], [], [], ['shield_1']],
        corsair: [['pulse_laser*2'], ['seeker_missile'], [], ['shield_1']],
        marauder: [['plasma_cannon', 'pulse_laser*2'], ['seeker_missile', 'mine'], ['gun_turret'], ['shield_2', 'armour_1']],
        lancer: [['pulse_laser', 'ion_disruptor'], ['seeker_missile'], [], ['shield_2']],
        warden: [['beam_laser', 'pulse_laser*2'], ['seeker_missile*2'], ['gun_turret'], ['shield_2', 'scanner_2']],
        bastion: [['railgun*2', 'beam_laser*2'], ['torpedo', 'seeker_missile*2'], ['point_defence*2', 'gun_turret*2'],
            ['shield_3', 'armour_2', 'scanner_3']]
    };

    // Part A rule 3: default livery colours a / b / glow.
    const LIVERY = {
        sparrow: ['#d8d4c8', '#e0752d', '#ffb060'],
        mule: ['#c9b48a', '#3d6e8c', '#ffc070'],
        drifter: ['#2b2f3a', '#d94f8a', '#ff6fd0'],
        packhorse: ['#b7b9b0', '#e2b02e', '#ffd080'],
        caravel: ['#e6dfcf', '#2f7d5b', '#9effc0'],
        leviathan: ['#8e8a7c', '#c4462d', '#ff9050'],
        argosy: ['#efe6d2', '#b8862b', '#ffe0a0'],
        stiletto: ['#f2f0ea', '#2c5fa8', '#8fd0ff'],
        wasp: ['#c7c2b0', '#d8322a', '#ff7050'],
        corsair: ['#2a2622', '#c8302a', '#ff4030'],
        marauder: ['#3b3530', '#e0a020', '#ff6020'],
        lancer: ['#e8e8e8', '#1f4fa0', '#60a0ff'],
        warden: ['#d0d4d8', '#1f4fa0', '#60a0ff'],
        bastion: ['#a8adb4', '#28334a', '#80b0ff']
    };

    function deepFreeze(o) {
        if (o && typeof o === 'object' && !Object.isFrozen(o)) {
            Object.freeze(o);
            const keys = Object.keys(o);
            for (let i = 0; i < keys.length; i++) deepFreeze(o[keys[i]]);
        }
        return o;
    }

    function expand(entries, size, label) {
        const out = [];
        entries.forEach(function (e) {
            const parts = e.split('*');
            const n = parts.length > 1 ? Number(parts[1]) : 1;
            for (let i = 0; i < n; i++) out.push(parts[0]);
        });
        if (out.length > size) throw new Error('startrader: fit0 overflow ' + label);
        while (out.length < size) out.push(null);
        return out;
    }

    // 't4' / 'c3' -> { kind: 'trade'|'combat', index }; '-' -> null
    function parseRankMin(cell, id) {
        if (cell === '-') return null;
        const kind = cell && cell.charAt(0) === 't' ? 'trade' : cell && cell.charAt(0) === 'c' ? 'combat' : null;
        const index = Number(cell ? cell.slice(1) : NaN);
        if (!kind || !Number.isInteger(index) || index < 1 || index > 9) throw new Error('startrader: bad rankMin at ' + id);
        return { kind: kind, index: index };
    }

    function buildHull(tradeRow, flightRow) {
        const t = tradeRow.split('|');
        const f = flightRow.split('|');
        if (t[0] !== f[0]) throw new Error('startrader: hull tables out of step at ' + t[0]);
        const slots = { primary: Number(f[10]), secondary: Number(f[11]), turret: Number(f[12]), utility: Number(f[13]) };
        const fit = FIT0[t[0]];
        return {
            id: t[0], role: t[1], size: Number(t[2]), price: Number(t[3]), techMin: Number(t[4]),
            hp: Number(f[1]), shield: Number(f[2]), energy: Number(f[3]), speed: Number(f[4]),
            accel: Number(f[5]), turn: Number(f[6]), cargo: Number(t[9]), hidden: Number(t[10]),
            fuel: Number(f[7]), fuelRate: Number(f[8]), range: Number(f[9]), slots: slots,
            mass: Number(f[14]), radius: Number(f[15]), repMin: Number(t[7]), rankMin: parseRankMin(t[11], t[0]), npcRoles: t[8].split(','),
            fit0: {
                primary: expand(fit[0], slots.primary, t[0]), secondary: expand(fit[1], slots.secondary, t[0]),
                turret: expand(fit[2], slots.turret, t[0]), utility: expand(fit[3], slots.utility, t[0])
            },
            livery: { a: LIVERY[t[0]][0], b: LIVERY[t[0]][1], glow: LIVERY[t[0]][2] },
            sale: t[6], yardTier: Number(t[5])
        };
    }

    const LIST = TRADE.map(function (row, i) { return buildHull(row, FLIGHT[i]); });
    deepFreeze(LIST);

    const BY_ID = {};
    for (let i = 0; i < LIST.length; i++) {
        if (BY_ID[LIST[i].id]) throw new Error('startrader: duplicate id ' + LIST[i].id);
        BY_ID[LIST[i].id] = LIST[i];
    }
    Object.freeze(BY_ID);

    function get(id) {
        return Object.prototype.hasOwnProperty.call(BY_ID, id) ? BY_ID[id] : null;
    }

    function listPrice(id) {
        const hull = get(id);
        if (!hull) return 0;
        const equipment = ST.equipment;
        let total = hull.price;
        ['primary', 'secondary', 'turret', 'utility'].forEach(function (slot) {
            hull.fit0[slot].forEach(function (itemId) {
                const item = itemId && equipment ? equipment.get(itemId) : null;
                if (item) total += item.price;
            });
        });
        return total;
    }

    function saleOk(sale, dock, ownerKey) {
        if (sale === 'any') return true;
        const gov = dock && dock.government;
        const rough = gov === 'anarchy' || gov === 'pirate';
        if (sale === 'shady') return !!(rough || (dock && dock.services && dock.services.blackMarket));
        if (sale === 'faction') return ownerKey !== null && ownerKey !== undefined && !rough;
        return false;
    }

    ST.hulls = {
        LIST: LIST,
        BY_ID: BY_ID,
        get: get,
        nameKey: function (id) { return 'startrader.hull.' + id + '.name'; },
        descKey: function (id) { return 'startrader.hull.' + id + '.desc'; },
        roleKey: function (id) { return 'startrader.hull.' + id + '.role'; },
        listPrice: listPrice,
        saleOk: saleOk,
        RULES: deepFreeze(RULES)
    };
})(typeof window !== 'undefined' ? window : globalThis);

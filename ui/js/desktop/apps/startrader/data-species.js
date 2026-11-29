/* StarTrader data-species: the 10 species, 40 character art ids, merchant tempers and the portrait picker. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const TEMPERS = ['generous', 'greedy', 'shrewd', 'naive', 'hothead', 'jovial'];
    const ROLES = ['merchant', 'pirate', 'police', 'navy', 'bartender', 'shipwright', 'official', 'giver'];
    const ROLE_PREFIX = {
        merchant: 'm', pirate: 'p', police: 'c', navy: 'n', bartender: 'b', shipwright: 'w', official: 'o', giver: 'g'
    };
    const MOODS = ['neutral', 'talk', 'pleased', 'annoyed'];

    const TEMPER_INFO = {
        generous: { spread: -0.015, haggleWin: 0.55, haggleInsult: 0.05, bluff: 0.05, aggression: 0.15, mood0: 0.3 },
        greedy: { spread: 0.020, haggleWin: 0.20, haggleInsult: 0.20, bluff: 0.00, aggression: 0.40, mood0: -0.1 },
        shrewd: { spread: 0.010, haggleWin: 0.30, haggleInsult: 0.10, bluff: -0.20, aggression: 0.35, mood0: 0.0 },
        naive: { spread: -0.010, haggleWin: 0.60, haggleInsult: 0.05, bluff: 0.25, aggression: 0.10, mood0: 0.2 },
        hothead: { spread: 0.000, haggleWin: 0.35, haggleInsult: 0.40, bluff: 0.00, aggression: 0.70, mood0: -0.2 },
        jovial: { spread: -0.005, haggleWin: 0.45, haggleInsult: 0.08, bluff: 0.10, aggression: 0.20, mood0: 0.4 }
    };

    // id | weight | pitch | rate | econBias | portraits ("role:char,char role:char")
    const TABLE = [
        'human|30|1.00|1.00||merchant:m-human-1,m-human-2 pirate:p-human-1 police:c-human-1 navy:n-human-1 bartender:b-human-1 shipwright:w-human-1 official:o-human-1 giver:g-human-1',
        'saurid|12|0.80|0.85|agri:2,trade_hub:1.5|merchant:m-saurid-1,m-saurid-2 pirate:p-saurid-1 police:c-saurid-1',
        'aveni|12|1.35|1.20|trade_hub:2,tourism:1.5|merchant:m-aveni-1,m-aveni-2 pirate:p-aveni-1 police:c-aveni-1 giver:g-aveni-1',
        'chitari|10|1.50|1.40|industrial:2,hightech:1.5|merchant:m-chitari-1,m-chitari-2 pirate:p-chitari-1 official:o-chitari-1',
        'ossari|8|0.70|0.75|tourism:2,research:1.5|merchant:m-ossari-1,m-ossari-2 bartender:b-ossari-1',
        'myrr|6|0.60|0.60|agri:2,frontier:1.5|merchant:m-myrr-1 bartender:b-myrr-1',
        'vitrae|5|1.20|0.80|research:2,mining:1.5|merchant:m-vitrae-1 navy:n-vitrae-1 giver:g-vitrae-1',
        'synth|8|1.00|1.10|hightech:2,industrial:1.5|merchant:m-synth-1 pirate:p-synth-1 police:c-synth-1 official:o-synth-1',
        'gorr|6|0.50|0.70|mining:2,refinery:1.5|merchant:m-gorr-1 pirate:p-gorr-1 shipwright:w-gorr-1',
        'pell|8|1.60|1.35|frontier:2,pirate_haven:1.5|merchant:m-pell-1,m-pell-2 shipwright:w-pell-1'
    ];

    function deepFreeze(o) {
        if (o && typeof o === 'object' && !Object.isFrozen(o)) {
            Object.freeze(o);
            const keys = Object.keys(o);
            for (let i = 0; i < keys.length; i++) deepFreeze(o[keys[i]]);
        }
        return o;
    }

    function parseBias(spec) {
        const out = {};
        if (!spec) return out;
        spec.split(',').forEach(function (p) {
            const kv = p.split(':');
            out[kv[0]] = Number(kv[1]);
        });
        return out;
    }

    function parsePortraits(spec) {
        const out = {};
        spec.split(' ').forEach(function (p) {
            const kv = p.split(':');
            out[kv[0]] = kv[1].split(',');
        });
        return out;
    }

    const CHARACTERS = {};
    const LIST = TABLE.map(function (row) {
        const f = row.split('|');
        const portraitRoles = parsePortraits(f[5]);
        Object.keys(portraitRoles).forEach(function (role) {
            portraitRoles[role].forEach(function (charId) {
                if (CHARACTERS[charId]) throw new Error('startrader: duplicate character ' + charId);
                CHARACTERS[charId] = { species: f[0], role: role };
            });
        });
        return {
            id: f[0], nameKey: 'startrader.species.' + f[0] + '.name', portraitRoles: portraitRoles,
            voice: { pitch: Number(f[2]), rate: Number(f[3]) }, culture: f[0], weight: Number(f[1]),
            econBias: parseBias(f[4])
        };
    });
    deepFreeze(LIST);
    deepFreeze(CHARACTERS);

    const BY_ID = {};
    LIST.forEach(function (s) { BY_ID[s.id] = s; });
    Object.freeze(BY_ID);

    function pickChar(rng, role, speciesId, economy) {
        const r = ROLE_PREFIX[role] ? role : 'merchant';
        const own = speciesId && BY_ID[speciesId] ? BY_ID[speciesId].portraitRoles[r] : null;
        if (own && own.length) return { char: rng.pick(own), species: speciesId };
        const candidates = LIST.filter(function (s) { return s.portraitRoles[r] && s.portraitRoles[r].length; });
        const chosen = rng.weighted(candidates, function (s) { return s.weight * (s.econBias[economy] || 1); });
        return { char: rng.pick(chosen.portraitRoles[r]), species: chosen.id };
    }

    ST.species = {
        LIST: LIST,
        BY_ID: BY_ID,
        TEMPERS: deepFreeze(TEMPERS),
        TEMPER_INFO: deepFreeze(TEMPER_INFO),
        ROLES: deepFreeze(ROLES),
        ROLE_PREFIX: deepFreeze(ROLE_PREFIX),
        MOODS: deepFreeze(MOODS),
        CHARACTERS: CHARACTERS,
        sheetOf: function (charId) { return 'char-' + charId; },
        pickChar: pickChar,
        temperKey: function (t) { return 'startrader.temper.' + t; },
        temperDescKey: function (t) { return 'startrader.temper.' + t + '.desc'; },
        nameKey: function (id) { return 'startrader.species.' + id + '.name'; },
        descKey: function (id) { return 'startrader.species.' + id + '.desc'; },
        roleKey: function (role) { return 'startrader.role.' + role; },
        moodKey: function (mood) { return 'startrader.mood.' + mood; }
    };
})(typeof window !== 'undefined' ? window : globalThis);

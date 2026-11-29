/* StarTrader names: syllable-table name generators for places, people, factions and ships. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const MAX = Object.freeze({
        galaxy: 14, system: 12, body: 16, station: 20, faction: 28, short: 4, clan: 24,
        person: 22, ship: 20, specialty: 24
    });

    const BLOCK = Object.freeze([
        'shit', 'fuck', 'nazi', 'arsch', 'kack', 'piss', 'cunt', 'dick', 'cock', 'twat', 'slut', 'whore',
        'rape', 'hitler', 'nigg', 'fick', 'scheiss', 'hure', 'wichs', 'fotze', 'kanak', 'nutte', 'bitch', 'kike'
    ]);

    function words(s) {
        return s.split(' ');
    }

    const AVENI_ONSETS = words('Kee Ri Ta Lo Wi Pi Sha Ree Tu Vi');

    const TABLES = {
        stellar: {
            onsets: words('Al Ar Bel Cor Dra El Fen Gal Hel Ix Ka Lu Mir Nor Or Pol Quin Ry Sol Tau Ul Ve Xa Zan Ced Ty'),
            mids: words('a e i o u ae ia or an el is ar en ul'),
            ends: words('n r s x th ra on is ar us ia os ex um el ta')
        },
        human: {
            onsets: words('Ash Bren Cal Dun Fair Grim Hart Kess Lind Mor Noll Penn Rook Stan Thorn Wey'),
            mids: [],
            ends: words('ford wick ley mann ton ova ez sen berg well ard ski')
        },
        saurid: {
            onsets: words('Ss Th Kr Zh Ssa Ix Hss Var Tz'),
            mids: words('a i e aa ith'),
            ends: words('rak ss sh th zar kesh ix')
        },
        aveni: {
            onsets: AVENI_ONSETS,
            mids: AVENI_ONSETS.map(function (s) { return '-' + s.toLowerCase(); }),
            ends: words('ow an ys ira el')
        },
        chitari: {
            onsets: words('Tk Kt Xk Tch Ck Zz Krr'),
            mids: words('i ix a e'),
            ends: words('tik trix zz kch rit')
        },
        ossari: {
            onsets: words('Ou Lia Ssa Mau Eo Nai Ula Ri'),
            mids: words('li ua ssa no ae ri'),
            ends: words('ssa oun ael ira uun ea')
        },
        myrr: {
            onsets: words('Mm Nn Rr Mo Ul Ny'),
            mids: words('orr uun ell umm ir'),
            ends: words('un um ell yr oss')
        },
        vitrae: {
            onsets: words('Il Qu Xi Sel Tir Vae Ys Cael'),
            mids: words('i ae y ith ar'),
            ends: words('th ren ine ys al ex')
        },
        gorr: {
            onsets: words('Gr Br Dr Kr Gor Bul Thok Mog'),
            mids: words('u o a um og'),
            ends: words('k g rk mok dar bok')
        },
        pell: {
            onsets: words('Tumble Bramble Thistle Copper Moss Burrow Quick Nettle Hazel Puddle'),
            mids: [],
            ends: words('by foot wick ton kin whistle')
        }
    };

    const SYNTH_LETTERS = 'ABCDEGHJKLMNPRSTVXZ'.split('');
    const HUMAN_GIVEN = words('Ada Bram Cyra Dax Elin Faro Greta Hal Ines Jory Kael Lena Milo Nadia Oren Pia Quill Rosa Sven Tamsin Ulla Vik Wren Yara Zeke Amos Bea Cass Dov Esme');
    const PELL_GIVEN = words('Pip Tilly Nim Bix Wisp Tock Juno Fen Mags Rue Dot Kip');
    const CHITARI_SUFFIX = words('Va Ko Ti Ra Zu');
    const GORR_FAMILY_END = ['o', 'a', 'u', 'ash'];
    const GALAXY_ENDS = words('a is on ar ea ix um');
    const MID_COUNTS = [0, 1, 2];
    const MID_WEIGHTS = [30, 50, 20];
    const STATION_NOUNS = words('Station Ring Hub Port Anchorage Spire Depot Haven Wharf Dock');
    const STATION_PREFIXES = ['Port ', 'Fort ', 'Camp '];

    const FACTION_WORDS = {
        league: words('League Concord Compact'),
        empire: words('Empire Dominion Hegemony'),
        republic: words('Republic Commonwealth Federation'),
        technocracy: words('Technate Directorate Collegium'),
        theocracy: words('Covenant Ascendancy Synod'),
        syndicate: words('Syndicate Consortium Combine'),
        union: words('Union Cooperative Collective'),
        nomads: words('Flotilla Wanderers Caravan'),
        clans: words('Clans Kinship Houses')
    };

    const CLAN_ADJ = words('Red Black Iron Crimson Grey Hollow Silent Burning Broken Rust');
    const CLAN_NOUN = words('Fang Talons Knives Reavers Brotherhood Wake Maw Hand Banner Jackals Crows Serpents');
    const CLAN_SUFFIX = ['Reavers', 'Raiders', 'Corsairs'];

    const SHIP_WORDS = {
        trader: {
            adj: words('Prosperous Lucky Steady Golden Patient Honest Distant Quiet Bright Faithful'),
            noun: words('Dawn Venture Horizon Fortune Promise Star Harvest Voyager Lantern Meridian')
        },
        pirate: {
            adj: words('Black Red Grim Savage Rusty Howling Cruel Wicked'),
            noun: words('Maw Fang Razor Widow Jackal Viper Reaper Ghost')
        },
        police: words('Vigilant Sentinel Warden Resolute Justice Steadfast Guardian Arbiter'),
        navy: words('Indomitable Valiant Thunder Defiance Retribution Sovereign Tempest Bulwark'),
        hunter: ['Tracker', 'Long Shot', 'Nemesis', 'Hound', 'Lasso', 'Bounty', 'Patience', 'Iron Will'],
        civ: ['Wanderer', 'Little Comet', 'Seabird', 'Daydream', 'Pilgrim', 'Kestrel', 'Breeze', 'Holiday']
    };

    const SPECIAL = {
        spices: ['Fire', 'Saffron', 'Pepper'],
        spirits: ['Brandy', 'Rum', 'Gin'],
        art: ['Masters', 'Carvings', 'Glass'],
        gems: ['Amber', 'Opal', 'Star Sapphire'],
        exotic_fabrics: ['Silk', 'Velvet', 'Gauze'],
        exotic_creatures: ['Songbirds', 'Glowmoths', 'Drakes'],
        textiles: ['Weave', 'Tweed', 'Linen'],
        protein: ['Prime Cuts', 'Smokefish', 'Cured Meat'],
        grain: ['Gold', 'Wheat', 'Barley'],
        crystals: ['Clearstone', 'Prisms', 'Geodes'],
        dreamdust: ['Dust', 'Haze', 'Bloom'],
        medicine: ['Tonic', 'Balm', 'Elixir']
    };

    const QUALITY = words('Prime Select Reserve Royal Old Fine');

    const BASE_NOUN = {
        water: 'Water', grain: 'Grain', protein: 'Protein', textiles: 'Textiles', ore: 'Ore',
        rare_metals: 'Metals', crystals: 'Crystals', fuel_gas: 'Gas', biomass: 'Biomass', alloys: 'Alloys',
        fuel_cells: 'Cells', chemicals: 'Chemicals', polymers: 'Polymers', machinery: 'Machinery',
        tools: 'Tools', electronics: 'Electronics', robots: 'Robots', medicine: 'Medicine',
        consumer_goods: 'Goods', ship_parts: 'Parts', spices: 'Spices', spirits: 'Spirits', art: 'Art',
        gems: 'Gems', exotic_fabrics: 'Fabrics', exotic_creatures: 'Creatures', ai_cores: 'Cores',
        quantum_chips: 'Chips', antimatter: 'Antimatter', nanites: 'Nanites', small_arms: 'Arms',
        munitions: 'Munitions', combat_drones: 'Drones', dreamdust: 'Dust', stolen_data: 'Data',
        forbidden_relics: 'Relics'
    };

    const CULTURES = Object.freeze(['stellar', 'human', 'saurid', 'aveni', 'chitari', 'ossari', 'myrr', 'vitrae',
        'synth', 'gorr', 'pell']);

    const ROMAN = [[1000, 'M'], [900, 'CM'], [500, 'D'], [400, 'CD'], [100, 'C'], [90, 'XC'], [50, 'L'],
        [40, 'XL'], [10, 'X'], [9, 'IX'], [5, 'V'], [4, 'IV'], [1, 'I']];

    const TRIPLE = /(.)\1\1/i;
    const CHARSET = /^[A-Za-z0-9' -]+$/;

    // ---- validation -------------------------------------------------------------------------

    function isBlocked(s) {
        const letters = s.toLowerCase().replace(/[^a-z]/g, '');
        for (let i = 0; i < BLOCK.length; i++) {
            if (letters.indexOf(BLOCK[i]) >= 0) return true;
        }
        return false;
    }

    function isValid(s, max, min) {
        if (typeof s !== 'string' || s.length === 0 || s.length > max || s.length < (min || 1)) return false;
        if (!CHARSET.test(s) || !/^[A-Z]/.test(s)) return false;
        if (s.charAt(0) === ' ' || s.charAt(s.length - 1) === ' ') return false;
        if (s.indexOf('  ') >= 0 || s.indexOf('--') >= 0 || s.indexOf("''") >= 0) return false;
        return !TRIPLE.test(s) && !isBlocked(s);
    }

    function trimEdges(s) {
        return s.replace(/[\s'-]+$/, '').replace(/^[\s'-]+/, '');
    }

    function capital(s) {
        return s.length ? s.charAt(0).toUpperCase() + s.slice(1) : s;
    }

    function titled(s) {
        return capital(s.toLowerCase());
    }

    /** Draws candidates from fn until one is valid for its kind; after 8 tries the last one is cut to MAX. */
    function generate(kind, fn, min) {
        const max = MAX[kind];
        let last = '';
        for (let i = 0; i < 8; i++) {
            last = fn();
            if (isValid(last, max, min)) return last;
        }
        const cut = trimEdges(last.slice(0, max));
        return isValid(cut, max, min) ? cut : 'Solara'.slice(0, max);
    }

    // ---- coined words -----------------------------------------------------------------------

    function coin(rng, culture, mids) {
        const t = TABLES[culture] || TABLES.stellar;
        let n = 0;
        if (t.mids.length) {
            n = mids === undefined ? rng.weighted(MID_COUNTS, function (v, i) { return MID_WEIGHTS[i]; }) : mids;
        }
        let s = rng.pick(t.onsets);
        for (let i = 0; i < n; i++) s += rng.pick(t.mids);
        s += rng.pick(t.ends);
        return titled(s);
    }

    /** A coined word that fits maxLen: up to 6 draws, then the last one is cut. */
    function fitted(rng, culture, maxLen, mids) {
        let w = '';
        for (let i = 0; i < 6; i++) {
            w = coin(rng, culture, mids);
            if (w.length <= maxLen && !TRIPLE.test(w)) return w;
        }
        const cut = trimEdges(w.slice(0, Math.max(2, maxLen)));
        return TRIPLE.test(cut) ? cut.slice(0, 2) : cut;
    }

    function synthCode(rng) {
        return rng.pick(SYNTH_LETTERS) + rng.pick(SYNTH_LETTERS);
    }

    function coinedRoot(rng, culture) {
        const c = (TABLES[culture] || culture === 'synth') ? culture : 'stellar';
        if (c === 'synth') return synthCode(rng) + '-' + rng.irange(1, 99);
        return generate('person', function () { return coin(rng, c); }, 2);
    }

    function roman(n) {
        if (!(n >= 1 && n <= 3999) || Math.floor(n) !== n) return String(n);
        let rest = n;
        let out = '';
        for (let i = 0; i < ROMAN.length; i++) {
            while (rest >= ROMAN[i][0]) {
                out += ROMAN[i][1];
                rest -= ROMAN[i][0];
            }
        }
        return out;
    }

    // ---- places -----------------------------------------------------------------------------

    function galaxy(rng) {
        return generate('galaxy', function () {
            let s = rng.pick(TABLES.stellar.onsets);
            const n = rng.irange(1, 2);
            for (let i = 0; i < n; i++) s += rng.pick(TABLES.stellar.mids);
            return titled(s + rng.pick(GALAXY_ENDS));
        }, 5);
    }

    function system(rng) {
        return generate('system', function () {
            if (rng.chance(0.06)) return rng.pick(TABLES.stellar.onsets) + '-' + rng.irange(10, 999);
            return coin(rng, 'stellar');
        }, 3);
    }

    function body(rng, systemName, i) {
        return generate('body', function () {
            const numbered = rng.chance(0.7);
            const candidate = systemName + ' ' + roman(i + 1);
            if (numbered && candidate.length <= MAX.body) return candidate;
            return coin(rng, 'stellar', 1);
        }, 3);
    }

    function stationRoot(rng, noun) {
        return fitted(rng, 'stellar', MAX.station - noun.length - 1) + ' ' + noun;
    }

    function station(rng, systemName) {
        return generate('station', function () {
            const r = rng.next();
            const noun = rng.pick(STATION_NOUNS);
            let name;
            if (r < 0.65) name = systemName + ' ' + noun;
            else if (r < 0.85) name = rng.pick(STATION_PREFIXES) + systemName;
            else return stationRoot(rng, noun);
            return name.length <= MAX.station ? name : stationRoot(rng, noun);
        }, 3);
    }

    // ---- organisations -----------------------------------------------------------------------

    function faction(rng, archetype) {
        const list = FACTION_WORDS[archetype] || FACTION_WORDS.league;
        let rootWord = '';
        const name = generate('faction', function () {
            rootWord = fitted(rng, 'stellar', 10);
            const word = rng.pick(list);
            return rng.chance(0.6) ? rootWord + ' ' + word : word + ' of ' + rootWord;
        }, 5);
        return { name: name, short: rootWord.slice(0, 3).toUpperCase(), root: rootWord };
    }

    function clan(rng) {
        let rootWord = '';
        let short = '';
        const name = generate('clan', function () {
            if (rng.chance(0.7)) {
                const adj = rng.pick(CLAN_ADJ);
                const noun = rng.pick(CLAN_NOUN);
                rootWord = noun;
                short = (adj.charAt(0) + noun.charAt(0) + noun.charAt(1)).toUpperCase();
                return 'The ' + adj + ' ' + noun;
            }
            rootWord = fitted(rng, 'stellar', 10);
            short = rootWord.slice(0, 3).toUpperCase();
            return rootWord + ' ' + rng.pick(CLAN_SUFFIX);
        }, 5);
        return { name: name, short: short, root: rootWord };
    }

    // ---- people -----------------------------------------------------------------------------

    function humanFamily(rng) {
        return coin(rng, 'human');
    }

    function aveniSyllable(rng) {
        return rng.pick(AVENI_ONSETS).toLowerCase();
    }

    function personBy(rng, species) {
        switch (species) {
            case 'saurid': {
                const a = coin(rng, 'saurid', 0);
                const b = coin(rng, 'saurid', 0).toLowerCase();
                const first = a + "'" + b;
                if (!rng.chance(0.5) || first.length > MAX.person - 4) return first;
                return first + ' ' + fitted(rng, 'saurid', MAX.person - first.length - 1);
            }
            case 'aveni': {
                const given = capital(aveniSyllable(rng)) + '-' + aveniSyllable(rng);
                return given + ' ' + fitted(rng, 'aveni', MAX.person - given.length - 1);
            }
            case 'chitari':
                return coin(rng, 'chitari', 0) + "'" + (rng.pick(TABLES.chitari.mids) + rng.pick(TABLES.chitari.ends)) + '-' +
                    rng.pick(CHITARI_SUFFIX);
            case 'ossari': {
                const n = rng.irange(1, 2);
                return fitted(rng, 'ossari', 14, n);
            }
            case 'myrr':
                return coin(rng, 'myrr');
            case 'vitrae': {
                const first = fitted(rng, 'vitrae', 11);
                return first + ' ' + fitted(rng, 'vitrae', MAX.person - first.length - 1);
            }
            case 'synth': {
                const code = synthCode(rng) + '-' + rng.irange(1, 99);
                return rng.chance(0.6) ? code + ' ' + rng.pick(HUMAN_GIVEN) : code;
            }
            case 'gorr': {
                const given = fitted(rng, 'gorr', 10);
                const family = titled(rng.pick(TABLES.gorr.onsets) + rng.pick(TABLES.gorr.mids) + rng.pick(GORR_FAMILY_END));
                return given + ' ' + family;
            }
            case 'pell':
                return rng.pick(PELL_GIVEN) + ' ' + coin(rng, 'pell');
            default:
                return rng.pick(HUMAN_GIVEN) + ' ' + humanFamily(rng);
        }
    }

    function person(rng, speciesId) {
        return generate('person', function () { return personBy(rng, speciesId); }, 3);
    }

    // ---- ships ------------------------------------------------------------------------------

    function ship(rng, role) {
        return generate('ship', function () {
            const w = SHIP_WORDS[role];
            if (role === 'trader' || role === 'pirate') return rng.pick(w.adj) + ' ' + rng.pick(w.noun);
            if (role === 'police') return rng.pick(w) + ' ' + rng.irange(1, 99);
            if (role === 'navy') {
                const word = rng.pick(w);
                if (!rng.chance(0.4)) return word;
                return word + ' of ' + fitted(rng, 'stellar', MAX.ship - word.length - 4);
            }
            return rng.pick(w || SHIP_WORDS.civ);
        }, 3);
    }

    // ---- specialties ------------------------------------------------------------------------

    function specialty(rng, commodityId, placeName) {
        const first = String(placeName || '').split(' ')[0].replace(/[^A-Za-z]/g, '').slice(0, 10) || 'Local';
        const special = SPECIAL[commodityId];
        const base = BASE_NOUN[commodityId] || 'Goods';
        return generate('specialty', function () {
            if (special) return first + ' ' + rng.pick(special);
            let name = first + ' ' + rng.pick(QUALITY) + ' ' + base;
            if (name.length > MAX.specialty) name = first + ' ' + base;
            if (name.length > MAX.specialty) name = first.slice(0, 8) + ' ' + base;
            return name;
        }, 3);
    }

    // ---- uniqueness -------------------------------------------------------------------------

    /** Calls fn until a name outside `used` appears, else numbers the last candidate (II, III, ...). */
    function unique(fn, used, maxTries, limit) {
        // limit: a name kind ('system', 'station', ...) whose MAX applies, or an explicit length;
        // without it the kind is read from the first candidate's length via the largest MAX so
        // that the contract call unique(fn, used, tries) keeps the result within MAX.system.
        const maxLen = typeof limit === 'string' ? (MAX[limit] || 0) : (limit > 0 ? limit : MAX.system);
        const tries = maxTries > 0 ? maxTries : 8;
        let last = '';
        for (let i = 0; i < tries; i++) {
            last = fn();
            if (!used.has(last.toLowerCase())) {
                used.add(last.toLowerCase());
                return last;
            }
        }
        for (let k = 2; ; k++) {
            const suffix = ' ' + roman(k);
            let base = last;
            if (maxLen > 0 && base.length + suffix.length > maxLen) {
                base = trimEdges(base.slice(0, Math.max(1, maxLen - suffix.length)));
            }
            const candidate = base + suffix;
            if (!used.has(candidate.toLowerCase())) {
                used.add(candidate.toLowerCase());
                return candidate;
            }
        }
    }

    ST.names = {
        galaxy: galaxy, system: system, body: body, station: station, faction: faction, clan: clan,
        person: person, ship: ship, specialty: specialty,
        unique: unique, roman: roman, root: coinedRoot, CULTURES: CULTURES, MAX: MAX, BLOCK: BLOCK
    };
})(typeof window !== 'undefined' ? window : globalThis);

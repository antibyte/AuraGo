/* StarTrader missions-data: mission templates, chain definitions and threat pools as plain data. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    function deepFreeze(o) {
        if (o && typeof o === 'object' && !Object.isFrozen(o)) {
            Object.freeze(o);
            const keys = Object.keys(o);
            for (let i = 0; i < keys.length; i++) deepFreeze(o[keys[i]]);
        }
        return o;
    }

    const TYPES = ['courier', 'cargo_supply', 'passenger', 'bounty_hunt', 'smuggling_run', 'escort', 'rescue',
        'blockade_run', 'privateer', 'pirate_raid', 'recon', 'freight'];
    const MROLES = ['target', 'wing', 'escortee', 'survivor', 'blockade', 'prey', 'convoy_lead', 'convoy_guard',
        'patrol', 'ambush', 'wreck', 'trap'];
    const ALL = ['clean', 'offender', 'wanted', 'fugitive'];
    const LAWFUL = ['democracy', 'corporate', 'monarchy', 'theocracy', 'military', 'commune'];

    // Template fields beyond the registry (additions): minPop, minTraffic, qtyKind, vip, trap, reward.perPerson,
    // reward.perWaypoint, reward.perKill. `qty` means units (cargo), persons or kills according to qtyKind.
    function tpl(type, source, weight, minTech, o) {
        return Object.assign({
            type: type, source: source, weight: weight, minTech: minTech, govs: null, needs: null, minRep: 0,
            allow: ['clean', 'offender'], hops: [1, 3], sameSystem: false, qty: null, qtyKind: null, reserve: 0,
            reward: { base: 0, perHop: 0, perUnit: 0, perFoe: 0, perLeaderSize: 0, perPerson: 0, perWaypoint: 0, perKill: 0 },
            slack: [2, 3], minDays: 3, rep: { ok: 2, fail: -4 }, collateral: false, giver: 'giver', art: null,
            threat: null, minPop: 0, minTraffic: 0, vip: null, trap: null
        }, o);
    }

    function rw(o) {
        return Object.assign({ base: 0, perHop: 0, perUnit: 0, perFoe: 0, perLeaderSize: 0, perPerson: 0, perWaypoint: 0, perKill: 0 }, o);
    }

    const TEMPLATES = {
        courier: tpl('courier', 'cantina', 10, 0, {
            hops: [1, 5], reward: rw({ base: 300, perHop: 260 }), slack: [1.6, 2.6], minDays: 3, minRep: -15, rep: { ok: 2, fail: -4 }
        }),
        cargo_supply: tpl('cargo_supply', 'cantina', 8, 1, {
            allow: ['clean', 'offender', 'wanted'], hops: [1, 4], qty: [5, 40], qtyKind: 'units',
            reward: rw({ base: 200, perHop: 150 }), slack: [2.0, 3.5], minDays: 4, minRep: -15, rep: { ok: 3, fail: -5 }
        }),
        passenger: tpl('passenger', 'cantina', 7, 2, {
            hops: [1, 6], qty: [1, 4], qtyKind: 'persons', reserve: 2, minPop: 3,
            reward: rw({ base: 400, perHop: 300, perPerson: 150, perFoe: 400 }), slack: [1.4, 2.4], minDays: 3,
            minRep: -15, rep: { ok: 2, fail: -5 }, vip: { chance: 0.2, mul: 1.5 },
            threat: { pool: 'pirate', min: 1, max: 2, maxRatio: 2.0, when: 'vip' }
        }),
        bounty_hunt: tpl('bounty_hunt', 'admin', 6, 2, {
            govs: LAWFUL, allow: ['clean'], hops: [0, 4],
            reward: rw({ base: 1500, perHop: 300, perFoe: 600, perLeaderSize: 2500 }), slack: [2.5, 4.0], minDays: 6,
            rep: { ok: 4, fail: -3 }, giver: 'official', art: 'police',
            threat: { pool: 'pirate', min: 1, max: 3, maxRatio: 2.0, when: 'always' }
        }),
        smuggling_run: tpl('smuggling_run', 'cantina', 6, 0, {
            needs: 'shady', allow: ALL.slice(), hops: [1, 4], qty: [4, 20], qtyKind: 'units',
            reward: rw({ base: 400, perHop: 400, perUnit: 0.12 }), slack: [1.5, 2.5], minDays: 3,
            rep: { ok: 5, fail: -8 }, collateral: true
        }),
        escort: tpl('escort', 'admin', 5, 1, {
            allow: ['clean'], minTraffic: 1, hops: [0, 0], sameSystem: true,
            reward: rw({ base: 900, perFoe: 400 }), slack: null, minDays: 1, rep: { ok: 4, fail: -6 },
            giver: 'official', art: 'convoy',
            threat: { pool: 'pirate', min: 2, max: 4, maxRatio: 2.0, when: 'ambush' }
        }),
        rescue: tpl('rescue', 'admin', 4, 1, {
            govs: LAWFUL.concat(['anarchy']), hops: [0, 3], qty: [1, 3], qtyKind: 'persons', reserve: 2,
            reward: rw({ base: 1200, perHop: 350 }), slack: [2.0, 3.0], minDays: 4, rep: { ok: 5, fail: -3 },
            giver: 'official', art: 'distress', trap: { chance: 0.25 },
            threat: { pool: 'pirate', min: 1, max: 2, maxRatio: 2.0, when: 'trap' }
        }),
        blockade_run: tpl('blockade_run', 'admin', 3, 2, {
            needs: 'war', allow: ['clean'], hops: [1, 3], qty: [10, 30], qtyKind: 'units',
            reward: rw({ base: 3000, perHop: 500, perUnit: 0.1, perFoe: 300 }), slack: [1.5, 2.0], minDays: 4,
            rep: { ok: 8, fail: -6 }, collateral: true, giver: 'official', art: 'battle',
            threat: { pool: 'navy', min: 2, max: 3, maxRatio: 1.667, when: 'always' }
        }),
        privateer: tpl('privateer', 'admin', 3, 2, {
            needs: 'war', allow: ['clean'], minRep: 10, hops: [1, 4], qty: [3, 6], qtyKind: 'kills',
            reward: rw({ perKill: 1200 }), slack: null, minDays: 12, rep: { ok: 6, fail: -4 },
            giver: 'official', art: 'war'
        }),
        pirate_raid: tpl('pirate_raid', 'cantina', 6, 0, {
            govs: ['pirate', 'anarchy'], needs: 'clan', allow: ALL.slice(), hops: [0, 3],
            reward: rw({ base: 2500, perHop: 300, perFoe: 400 }), slack: [2.0, 4.0], minDays: 5,
            rep: { ok: 8, fail: -6 }, giver: 'pirate', art: 'ambush',
            threat: { pool: 'guard', min: 1, max: 3, maxRatio: 1.667, when: 'always' }
        }),
        recon: tpl('recon', 'admin', 4, 1, {
            hops: [1, 5], reward: rw({ base: 700, perHop: 300, perWaypoint: 300 }), slack: [2.0, 3.0], minDays: 4,
            rep: { ok: 3, fail: -3 }, giver: 'official', art: 'anomaly'
        }),
        // Bulk freight for big holds (needs 'hold': a hold of 62 or more): the load is handed over like a smuggling package.
        freight: tpl('freight', 'admin', 4, 2, {
            needs: 'hold', minPop: 5, hops: [1, 4], qty: [60, 200], qtyKind: 'units',
            reward: rw({ base: 800, perHop: 300, perUnit: 0.15 }), slack: [2, 3], minDays: 4, rep: { ok: 3, fail: -5 },
            collateral: true, giver: 'official', art: 'convoy'
        })
    };

    // Chain steps carry template overrides plus chain keys read by ST.missionsGen: mrole, leaderMin, maxSecurity,
    // near ('prev': within the step hops of the previous step's system), place ('asteroid'), returnTo ('origin'),
    // pickup ('hostile'), debrief ('capital'), cargo, given, sealed, fence, minSecurity, clanFoes.
    // Optional chain fields: career (only that scenario is offered the chain), giverClan (the giver is a haven clan and every
    // step is owed to it).
    const CHAINS = {
        missing_freighter: {
            id: 'missing_freighter', source: 'cantina', weight: 2, minTech: 3, needs: null, blackMarket: false,
            steps: [
                { type: 'recon', reward: 2500, overrides: { hops: [1, 3], mrole: 'wreck', rep: { ok: 5, fail: -3 } } },
                { type: 'bounty_hunt', reward: 5000, overrides: {
                    hops: [0, 3], leaderMin: 'corsair', maxSecurity: 2, near: 'prev', rep: { ok: 5, fail: -3 },
                    threat: { pool: 'pirate', min: 2, max: 3, maxRatio: 2.0, when: 'always' } } },
                { type: 'rescue', reward: 8000, overrides: {
                    hops: [0, 1], place: 'asteroid', returnTo: 'origin', near: 'prev', rep: { ok: 5, fail: -3 } } }
            ],
            bonus: 5000, rep: { giver: 10 }
        },
        defector: {
            id: 'defector', source: 'admin', weight: 1, minTech: 2, needs: 'pair', blackMarket: false,
            steps: [
                { type: 'courier', reward: 3000, overrides: { hops: [1, 4], pickup: 'hostile', rep: { ok: 3, fail: -4 } } },
                { type: 'passenger', reward: 4000, overrides: { hops: [2, 4], qty: [1, 1], ownedBy: 'giver', ambushChance: 0.4, rep: { ok: 3, fail: -5 } } },
                { type: 'courier', reward: 10000, overrides: { hops: [1, 4], debrief: 'capital', rep: { ok: 4, fail: -4 } } }
            ],
            bonus: 0, rep: { giver: 12, A: -12 }
        },
        relic_hunt: {
            id: 'relic_hunt', source: 'cantina', weight: 1, minTech: 2, needs: 'shady', blackMarket: true,
            steps: [
                { type: 'cargo_supply', reward: 2000, overrides: { hops: [1, 3], cargo: 'forbidden_relics', qty: [3, 3], fence: true } },
                { type: 'smuggling_run', reward: 6000, overrides: {
                    hops: [1, 4], cargo: 'forbidden_relics', qty: [1, 1], sealed: true, minSecurity: 3, rep: { ok: 4, fail: -6 } } },
                { type: 'bounty_hunt', reward: 9000, overrides: {
                    hops: [0, 0], clanFoes: true, returnTo: 'prevTo', rep: { ok: 4, fail: -3 },
                    threat: { pool: 'pirate', min: 1, max: 2, maxRatio: 2.0, when: 'always' } } }
            ],
            bonus: 0, rep: { clan: 6 }
        },
        trade_contract: {
            id: 'trade_contract', source: 'cantina', weight: 3, minTech: 2, needs: null, blackMarket: false, career: 'trader',
            steps: [
                { type: 'cargo_supply', reward: 3000, overrides: { hops: [1, 3], qty: [10, 25] } },
                { type: 'cargo_supply', reward: 6000, overrides: { hops: [2, 4], qty: [20, 40] } },
                { type: 'courier', reward: 10000, overrides: { hops: [1, 4], debrief: 'capital' } }
            ],
            bonus: 5000, rep: { giver: 10 }
        },
        smuggler_ring: {
            id: 'smuggler_ring', source: 'cantina', weight: 3, minTech: 0, needs: 'shady', blackMarket: false, career: 'smuggler',
            giverClan: true,
            steps: [
                { type: 'smuggling_run', reward: 4000, overrides: { hops: [1, 3], sealed: true } },
                { type: 'smuggling_run', reward: 7000, overrides: { hops: [1, 4], minSecurity: 2 } },
                { type: 'smuggling_run', reward: 12000, overrides: { hops: [2, 4], minSecurity: 3 } }
            ],
            bonus: 6000, rep: { giver: 8 }
        },
        wanted_posters: {
            id: 'wanted_posters', source: 'admin', weight: 3, minTech: 2, needs: null, blackMarket: false, career: 'hunter',
            steps: [
                { type: 'bounty_hunt', reward: 4000, overrides: {
                    hops: [0, 3], maxSecurity: 3, threat: { pool: 'pirate', min: 1, max: 2, maxRatio: 2.0, when: 'always' } } },
                { type: 'bounty_hunt', reward: 8000, overrides: {
                    hops: [1, 4], near: 'prev', leaderMin: 'corsair',
                    threat: { pool: 'pirate', min: 2, max: 3, maxRatio: 2.0, when: 'always' } } },
                { type: 'bounty_hunt', reward: 15000, overrides: {
                    hops: [1, 4], leaderMin: 'corsair', threat: { pool: 'pirate', min: 2, max: 4, maxRatio: 2.2, when: 'always' } } }
            ],
            bonus: 8000, rep: { giver: 10 }
        },
        ransom: {
            id: 'ransom', source: 'cantina', weight: 3, minTech: 0, needs: 'shady', blackMarket: false, career: 'pirate',
            giverClan: true,
            steps: [
                { type: 'pirate_raid', reward: 5000, overrides: { hops: [0, 3] } },
                { type: 'passenger', reward: 6000, overrides: { hops: [1, 4], qty: [1, 1], haven: true } },
                { type: 'courier', reward: 9000, overrides: { hops: [1, 4], dockable: true } }
            ],
            bonus: 6000, rep: { giver: 8 }
        }
    };

    // Career weights: multipliers on a template's weight by the player's starting career (type, unlisted = 1).
    const CAREER_WEIGHTS = {
        trader: {},
        smuggler: { smuggling_run: 2.0, cargo_supply: 1.2, bounty_hunt: 0.5, privateer: 0.5 },
        hunter: { bounty_hunt: 2.0, escort: 1.5, privateer: 1.5, rescue: 1.2, smuggling_run: 0.4, pirate_raid: 0.3 },
        pirate: { pirate_raid: 2.5, smuggling_run: 1.5, escort: 0.5, privateer: 0.5, bounty_hunt: 0.3 }
    };

    // Variants are full templates (a base type with other numbers); `variant` names them, `type` stays the base type.
    // payMul scales the service part of the reward. needs 'owner': the dock's system has a major owner.
    const VARIANT_DEFS = {
        urgent_dispatch: {
            type: 'courier', weight: 3, minTech: 3, hops: [1, 3], slack: [1.1, 1.5], minDays: 2, payMul: 1.5,
            rep: { ok: 3, fail: -6 }
        },
        pilgrims: {
            type: 'passenger', weight: 2, govs: ['theocracy', 'monarchy', 'democracy'], minPop: 4, qty: [3, 6], reserve: 3, payMul: 0.8
        },
        convoy_escort: {
            type: 'escort', weight: 2, minTech: 4, minTraffic: 2, payMul: 1.5,
            threat: { pool: 'pirate', min: 3, max: 4, maxRatio: 2.0, when: 'ambush' }
        },
        faction_contract: {
            type: 'courier', source: 'admin', weight: 4, needs: 'owner', minRep: 25, hops: [1, 4], payMul: 1.35,
            rep: { ok: 4, fail: -6 }, giver: 'official'
        },
        // The jobs half of the blockade event: the same run without a war, against a pirate picket (data.evt 'blockade').
        blockade_relief: {
            type: 'blockade_run', weight: 4, needs: 'blockade', allow: ['clean', 'offender'],
            threat: { pool: 'pirate', min: 2, max: 3, maxRatio: 1.667, when: 'always' }
        }
    };
    const VARIANTS = {};
    Object.keys(VARIANT_DEFS).forEach(function (id) {
        VARIANTS[id] = Object.assign({}, TEMPLATES[VARIANT_DEFS[id].type], VARIANT_DEFS[id], { variant: id });
    });

    // Goods a running or coming event makes dear, by event kind (cargo_supply jobs with data.evt). null: the event names it
    // (shortage: its commodity; strike: a good the dock produces). Only legal goods the dock buys at its front counter are ever picked.
    const EVENT_GOODS = {
        shortage: null, strike: null,
        plague: ['medicine'],
        festival: ['spirits', 'spices', 'art', 'exotic_fabrics'],
        boom: ['machinery', 'tools', 'electronics', 'robots'],
        war_demand: ['medicine', 'ship_parts', 'alloys', 'fuel_cells'],
        blockade: ['medicine', 'munitions', 'alloys', 'fuel_cells']
    };

    const POOLS = {
        pirate: ['wasp', 'corsair', 'marauder'],
        navy: ['lancer', 'warden', 'bastion'],
        hunter: ['wasp', 'lancer'],
        guard: ['lancer', 'warden']
    };

    ST.missionsData = deepFreeze({ TYPES: TYPES, TEMPLATES: TEMPLATES, VARIANTS: VARIANTS, CAREER_WEIGHTS: CAREER_WEIGHTS, CHAINS: CHAINS,
        EVENT_GOODS: EVENT_GOODS, POOLS: POOLS, MROLES: MROLES });
})(typeof window !== 'undefined' ? window : globalThis);

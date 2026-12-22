/* StarTrader signals-data: the 20 signals of deep space: where they occur, their choices, odds and effects. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    function deepFreeze(o) {
        if (o && typeof o === 'object' && !Object.isFrozen(o)) {
            Object.freeze(o);
            Object.keys(o).forEach(function (k) { deepFreeze(o[k]); });
        }
        return o;
    }

    // One row per signal: { id, art, w, when: { secMin, secMax, owner, belt }, friendly, tone, choices: [choice] }.
    //   art       the picture 'event-<art>' of the atlas; w the weight of the draw; friendly: may be the first signal of a career
    //   when      system security from secMin to secMax, owner: a faction holds the system, belt: it has an asteroid belt
    // A choice: { id, cost, p, good, bad, role }.
    //   cost      null or { cr (in U), fuel (share of the tank), days, goods: { commodity, qty } }
    //   p         chance of `good`; absent: `good` always happens. { speed: true, plus } takes it from the speed of the ship
    //   role      the choice is offered only with this crew member aboard
    // U is the reward unit (ST.signals.unit): it grows with the captain's wealth. The effects:
    //   ['cr', k] k x U credits              ['goods', group, k, hot] cargo worth k x U from GOODS     ['fuel', f] ['hull', f] shares of the maximum
    //   ['mend', f] hull, or fuel when the hull is whole
    //   ['rep', n] ['clan', n] ['heat', n]   ['days', d] time lost            ['tip'] a true price tip        ['lead'] a lead to a legend
    //   ['crew'] someone joins               ['rocks', [[kind, n], ...]]      ['fight', n] pirates after the card is closed
    //   ['wake', how] the owner of the lair comes out, 'loud' or 'soft' (shield half down)            ['leave'] the ship stops short of the lair

    // What a find consists of, cheapest first. The dearest entry that fits the value is taken, so a rich captain finds dearer things and not
    // a hold full of the same. null: any legal good of a fitting price.
    const GOODS = deepFreeze({
        fruit: ['grain', 'protein', 'spices'],
        medicine: ['medicine'],
        contraband: ['crystals', 'rare_metals', 'gems'],
        art: ['crystals', 'gems', 'art'],
        crystals: ['crystals', 'gems'],
        engine: ['rare_metals', 'ship_parts', 'quantum_chips'],
        scrap: ['ore', 'alloys', 'rare_metals', 'ship_parts'],
        wreck: ['ore', 'alloys', 'rare_metals', 'ship_parts', 'robots'],
        heirlooms: ['spirits', 'spices', 'exotic_fabrics', 'gems', 'art'],
        any: null
    });

    const MEDICINE = { commodity: 'medicine', qty: 1 };

    // The order is part of the save format: flags.sigLast holds one letter per row.
    const LIST = deepFreeze([
        {
            id: 'whale', art: 'whale', w: 0.6, when: {}, friendly: true, tone: 'wonder', choices: [
                { id: 'watch', good: [['fuel', 0.10]] },
                { id: 'ride', p: 0.75, good: [['fuel', 0.35]], bad: [['hull', -0.15]] },
                { id: 'sell', p: 0.6, good: [['cr', 1.5], ['rep', -3]], bad: [['hull', -0.2]] },
                { id: 'follow', role: 'navigator', good: [['fuel', 0.35], ['tip']] }
            ]
        },
        {
            id: 'lifepod', art: 'lifepod', w: 1, when: {}, friendly: true, tone: 'mercy', choices: [
                { id: 'rescue', cost: { days: 0.5 }, good: [['rep', 4], ['cr', 0.6]] },
                { id: 'sell', p: 0.7, good: [['cr', 2], ['rep', -8], ['heat', 4]], bad: [['fight', 1]] },
                { id: 'relay', good: [['rep', 1]] },
                { id: 'treat', role: 'medic', good: [['rep', 8], ['cr', 1.2]] }
            ]
        },
        {
            id: 'oldprobe', art: 'oldprobe', w: 1, when: {}, friendly: false, tone: 'wonder', choices: [
                { id: 'read', p: 0.6, good: [['tip'], ['lead']], bad: [['days', 1]] },
                { id: 'dismantle', good: [['goods', 'scrap', 0.8]] },
                { id: 'charge', cost: { fuel: 0.10 }, good: [['rep', 3], ['cr', 0.4]] },
                { id: 'repair', role: 'engineer', good: [['tip'], ['cr', 1]] }
            ]
        },
        {
            id: 'greenhouse', art: 'greenhouse', w: 1, when: {}, friendly: true, tone: 'mercy', choices: [
                { id: 'pick', good: [['goods', 'fruit', 0.7]] },
                { id: 'lab', p: 0.55, good: [['goods', 'medicine', 1.8]], bad: [['days', 1], ['hull', -0.1]] },
                { id: 'tow', cost: { fuel: 0.15, days: 1 }, good: [['cr', 1.3], ['rep', 5]] },
                { id: 'herbs', role: 'medic', good: [['goods', 'medicine', 1.5]] }
            ]
        },
        {
            id: 'cache', art: 'cache', w: 1.2, when: { secMax: 3 }, friendly: false, tone: 'greed', choices: [
                { id: 'empty', p: 0.5, good: [['goods', 'contraband', 2.5, true]], bad: [['fight', 1]] },
                { id: 'one', p: 0.85, good: [['goods', 'contraband', 0.9, true]], bad: [['fight', 1]] },
                { id: 'report', good: [['rep', 4], ['cr', 0.4]] },
                { id: 'cover', role: 'gunner', p: 0.9, good: [['goods', 'contraband', 2.5, true]], bad: [['fight', 1]] }
            ]
        },
        {
            id: 'race', art: 'race', w: 1, when: { secMax: 4 }, friendly: false, tone: 'danger', choices: [
                { id: 'enter', cost: { cr: 1 }, p: { speed: true }, good: [['cr', 2.2]], bad: [] },
                { id: 'bet', cost: { cr: 1 }, p: 0.55, good: [['cr', 1.9]], bad: [] },
                { id: 'report', good: [['rep', 3], ['clan', -4]] },
                { id: 'line', role: 'navigator', cost: { cr: 1 }, p: { speed: true, plus: 0.2 }, good: [['cr', 2.2]], bad: [] }
            ]
        },
        {
            id: 'flare', art: 'flare', w: 1, when: {}, friendly: false, tone: 'danger', choices: [
                { id: 'hide', cost: { days: 0.5 }, good: [] },
                { id: 'surf', p: 0.5, good: [['fuel', 0.4], ['cr', 0.5]], bad: [['hull', -0.2]] },
                { id: 'shield', p: 0.75, good: [['rep', 5], ['cr', 1]], bad: [['hull', -0.15]] },
                { id: 'gap', role: 'navigator', good: [['fuel', 0.25], ['rep', 2]] }
            ]
        },
        {
            id: 'ghostship', art: 'ghostship', w: 0.8, when: {}, friendly: false, tone: 'danger', choices: [
                { id: 'board', p: 0.45, good: [['goods', 'art', 3], ['lead']], bad: [['hull', -0.2], ['days', 1]] },
                { id: 'log', p: 0.8, good: [['tip']], bad: [['days', 0.5]] },
                { id: 'bell', good: [['cr', 0.5]] },
                { id: 'window', role: 'scout', good: [['lead'], ['cr', 1]] }
            ]
        },
        {
            id: 'comet', art: 'comet', w: 1, when: {}, friendly: true, tone: 'wonder', choices: [
                { id: 'drill', good: [['rocks', [['ice', 3], ['crystal', 1]]]] },
                { id: 'head', p: 0.5, good: [['goods', 'crystals', 1.8]], bad: [['hull', -0.2]] },
                { id: 'name', good: [['cr', 0.6]] },
                { id: 'refuel', role: 'engineer', good: [['fuel', 0.5]] }
            ]
        },
        {
            id: 'artvault', art: 'artvault', w: 0.8, when: { secMin: 1 }, friendly: false, tone: 'greed', choices: [
                { id: 'cut', p: 0.5, good: [['goods', 'art', 2.8]], bad: [['hull', -0.1]] },
                { id: 'return', cost: { fuel: 0.08 }, good: [['cr', 1], ['rep', 4]] },
                { id: 'sell', p: 0.7, good: [['cr', 1.8], ['heat', 3]], bad: [['rep', -4]] },
                { id: 'auction', role: 'broker', good: [['cr', 1.6], ['rep', 2]] }
            ]
        },
        {
            id: 'monolith', art: 'monolith', w: 0.7, when: {}, friendly: false, tone: 'wonder', choices: [
                { id: 'touch', p: 0.5, good: [['lead'], ['fuel', 1]], bad: [['days', 2]] },
                { id: 'scan', p: 0.85, good: [['tip']], bad: [['days', 0.5]] },
                { id: 'biscuit', cost: { cr: 0.3 }, good: [['mend', 0.2]] },
                { id: 'marks', role: 'scout', good: [['tip'], ['lead']] }
            ]
        },
        {
            id: 'stowaway', art: 'stowaway', w: 0.9, when: {}, friendly: false, tone: 'humour', choices: [
                { id: 'work', p: 0.6, good: [['crew']], bad: [['cr', -1]] },
                { id: 'report', good: [['rep', 2], ['cr', 0.5]] },
                { id: 'help', cost: { cr: 0.4 }, good: [['clan', 5], ['tip']] },
                { id: 'contract', role: 'broker', good: [['crew']] }
            ]
        },
        {
            id: 'engine', art: 'engine', w: 1, when: {}, friendly: false, tone: 'greed', choices: [
                { id: 'catch', p: 0.5, good: [['goods', 'engine', 2.4]], bad: [['hull', -0.2]] },
                { id: 'shoot', good: [['goods', 'scrap', 0.7]] },
                { id: 'call', cost: { days: 0.5 }, good: [['cr', 1]] },
                { id: 'stop', role: 'engineer', good: [['fuel', 0.35], ['cr', 1.2]] }
            ]
        },
        {
            id: 'crystalsong', art: 'crystalsong', w: 0.8, when: {}, friendly: false, tone: 'wonder', choices: [
                { id: 'listen', cost: { days: 0.5 }, good: [['hull', 0.15], ['tip']] },
                { id: 'break', p: 0.6, good: [['goods', 'crystals', 2]], bad: [['hull', -0.15]] },
                { id: 'record', p: 0.8, good: [['cr', 1.1]], bad: [['days', 0.5]] },
                { id: 'silent', role: 'scout', good: [['goods', 'crystals', 1.5]] }
            ]
        },
        {
            id: 'distress', art: 'distress', w: 1, when: { secMax: 4 }, friendly: false, tone: 'mercy', choices: [
                { id: 'help', cost: { fuel: 0.15 }, p: 0.8, good: [['rep', 8], ['cr', 0.8]], bad: [['fight', 1]] },
                { id: 'throw', cost: { fuel: 0.15 }, good: [['rep', 3]] },
                { id: 'sell', cost: { fuel: 0.15 }, p: 0.9, good: [['cr', 1.6], ['rep', -2]], bad: [['fight', 1]] },
                { id: 'treat', role: 'medic', good: [['rep', 8], ['tip']] }
            ]
        },
        {
            id: 'convoy', art: 'convoy', w: 1, when: { owner: true }, friendly: false, tone: 'humour', choices: [
                { id: 'guard', cost: { days: 1 }, p: 0.7, good: [['cr', 2]], bad: [['fight', 1]] },
                { id: 'buy', cost: { cr: 1 }, good: [['goods', 'any', 1.4]] },
                { id: 'listen', good: [['tip']] },
                { id: 'bulk', role: 'broker', cost: { cr: 1 }, good: [['goods', 'any', 2]] }
            ]
        },
        {
            id: 'derelict', art: 'derelict', w: 1, when: {}, friendly: false, tone: 'greed', choices: [
                { id: 'strip', p: 0.65, good: [['goods', 'wreck', 1.9]], bad: [['hull', -0.2]] },
                { id: 'report', good: [['cr', 0.7]] },
                { id: 'recorder', cost: { days: 0.5 }, good: [['lead'], ['tip']] },
                { id: 'shoot', role: 'gunner', good: [['goods', 'wreck', 1.4]] }
            ]
        },
        {
            id: 'plague', art: 'plague', w: 0.8, when: { owner: true }, friendly: false, tone: 'mercy', choices: [
                { id: 'give', cost: { goods: MEDICINE }, good: [['rep', 10], ['cr', 1.2]] },
                { id: 'samples', p: 0.7, good: [['cr', 1.8], ['rep', 2]], bad: [['days', 2]] },
                { id: 'relay', good: [['rep', 1]] },
                { id: 'treat', role: 'medic', good: [['rep', 8], ['cr', 1]] }
            ]
        },
        {
            id: 'police', art: 'police', w: 0.9, when: { owner: true, secMin: 2 }, friendly: false, tone: 'humour', choices: [
                { id: 'buy', cost: { cr: 1 }, p: 0.7, good: [['goods', 'heirlooms', 2.2]], bad: [['heat', 4]] },
                { id: 'report', p: 0.6, good: [['rep', 6]], bad: [['rep', -4]] },
                { id: 'coffee', good: [['tip']] },
                { id: 'receipt', role: 'broker', cost: { cr: 1 }, good: [['goods', 'heirlooms', 1.9]] }
            ]
        },
        {
            id: 'festival', art: 'festival', w: 1, when: {}, friendly: true, tone: 'humour', choices: [
                { id: 'stay', cost: { days: 1 }, good: [['rep', 5], ['mend', 0.1]] },
                { id: 'salute', p: 0.75, good: [['cr', 1.4]], bad: [['rep', -4]] },
                { id: 'present', cost: { cr: 0.5 }, p: 0.5, good: [['crew']], bad: [['rep', 3]] },
                { id: 'finale', role: 'gunner', good: [['cr', 1.4], ['rep', 3]] }
            ]
        }
    ]);

    // The card in front of a legend's lair (ST.signals.lair). Not drawn by chance and not part of the twenty.
    const LAIR = deepFreeze({
        id: 'lair', art: 'lair', w: 0, when: {}, friendly: false, tone: 'danger', choices: [
            { id: 'attack', good: [['wake', 'loud']] },
            { id: 'retreat', good: [['leave']] },
            { id: 'sneak', role: 'scout', good: [['wake', 'soft']] }
        ]
    });

    // The word shown for a chance: the first bound it reaches, else 'risky'.
    const ODDS = Object.freeze({ safe: 0.95, good: 0.72, even: 0.5 });

    function get(id) {
        if (id === LAIR.id) return LAIR;
        for (let i = 0; i < LIST.length; i++) if (LIST[i].id === id) return LIST[i];
        return null;
    }

    ST.signalsData = {
        LIST: LIST,
        LAIR: LAIR,
        GOODS: GOODS,
        ODDS: ODDS,
        get: get
    };
})(typeof window !== 'undefined' ? window : globalThis);

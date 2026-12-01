/* StarTrader dialogue-data-port: the port conversation trees (bartender and admin official) as plain data. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    function choice(id, o) { return Object.assign({ id: id }, o || {}); }
    function node(mood, o) { return Object.assign({ mood: mood, choices: [] }, o || {}); }
    const OK = { if: { var: 'lastOk' } };
    const NOT_OK = { if: { not: { var: 'lastOk' } } };
    const RUMOUR_HINTS = [{ ok: { credits: 'drink' }, name: 'no_credits' }, { ok: { var: 'rumoursLeft' }, name: 'no_rumours' }];
    const BYE = choice('bye', { text: 'c.bye_port', to: 'bye' });

    const bartender = {
        id: 'bartender', scene: null, vars: ['drink', 'rumoursLeft', 'rumour', 'shady', 'forgeAvail', 'forgeCost', 'forgeKey', 'forgeName'],
        start: [{ to: 'greet' }], abort: null,
        nodes: {
            greet: node(1, {
                tempered: true, params: ['drink'],
                choices: [
                    choice('rumour', { enable: { var: 'rumoursLeft', credits: 'drink' }, hint: RUMOUR_HINTS, to: 'rumour' }),
                    choice('fixer', { enable: { var: 'shady' }, hint: 'not_shady', to: 'fixer' }),
                    BYE
                ]
            }),
            // The rumours topic of the cantina opens here: nothing is charged until the player picks the drink.
            ask: node(1, {
                params: ['drink'],
                choices: [
                    choice('rumour', { enable: { var: 'rumoursLeft', credits: 'drink' }, hint: RUMOUR_HINTS, to: 'rumour' }),
                    BYE
                ]
            }),
            rumour: node(1, {
                textVar: 'rumour', params: ['drink'],
                enter: [{ rumour: true }], auto: [{ if: { not: { var: 'lastOk' } }, to: 'no_rumour' }],
                choices: [
                    choice('more', { enable: { var: 'rumoursLeft', credits: 'drink' }, hint: RUMOUR_HINTS, to: 'rumour' }),
                    BYE
                ]
            }),
            no_rumour: node(0),
            fixer: node(3, {
                params: ['forgeCost', 'forgeName'],
                choices: [
                    choice('forge', {
                        if: { var: 'forgeAvail' }, enable: { credits: 'forgeCost' }, hint: 'no_credits', effects: [{ forge: true }],
                        pick: [Object.assign({ w: 1, to: 'forged' }, OK), Object.assign({ w: 1, to: 'fixer' }, NOT_OK)]
                    }),
                    BYE
                ]
            }),
            forged: node(2, { params: ['forgeName'] }), bye: node(0)
        }
    };

    const official = {
        id: 'official', scene: null, vars: ['owes', 'payAmount', 'payKey', 'canBribe', 'bribeCost'],
        start: [{ to: 'greet' }], abort: null,
        nodes: {
            greet: node(1, {
                params: ['payAmount', 'bribeCost', 'fine', 'bounty'],
                choices: [
                    choice('pay_fine', {
                        if: { var: 'owes' }, enable: { credits: 'payAmount' }, hint: 'no_credits', effects: [{ payFine: true }],
                        pick: [Object.assign({ w: 1, to: 'paid' }, OK), Object.assign({ w: 1, to: 'no_need' }, NOT_OK)]
                    }),
                    choice('bribe', {
                        if: { var: 'canBribe' }, enable: { credits: 'bribeCost' }, hint: 'no_credits', effects: [{ bribePort: true }],
                        pick: [Object.assign({ w: 1, to: 'bribe_ok' }, OK), Object.assign({ w: 1, to: 'bribe_fail' }, NOT_OK)]
                    }),
                    BYE
                ]
            }),
            paid: node(2, { params: ['payAmount'] }), bribe_ok: node(2, { params: ['bribeCost'] }), bribe_fail: node(3), no_need: node(0), bye: node(0)
        }
    };

    ST.dialogueData = ST.dialogueData || { TREES: {}, PORT: {}, HAIL_TREE: {} };
    ST.dialogueData.PORT = { bartender: bartender, official: official };
})(typeof window !== 'undefined' ? window : globalThis);

/* StarTrader dialogue-data: the hail conversation trees as plain data (port trees live in dialogue-data-port.js). DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // ---- construction helpers -----------------------------------------------------------------

    function out(kind, o) { return { out: Object.assign({ kind: kind }, o || {}) }; }
    function attack(delay) { return out('attack', { delay: delay }); }
    // The captain chooses to fight: the ship on the line is locked, and the big button attacks it (ST.nextStep).
    const STRIKE = out('attack', { delay: 0, duel: true });
    function leave(calm) { return out('leave', { calm: !!calm }); }
    function choice(id, o) { return Object.assign({ id: id }, o || {}); }
    function node(mood, o) { return Object.assign({ mood: mood, choices: [] }, o || {}); }
    function ifVar(name) { return { var: name }; }
    function ifNot(cond) { return { not: cond }; }
    function okFail(p, okEffects, okTo, failEffects, failTo) {
        return { p: p, ok: { effects: okEffects, to: okTo }, fail: { effects: failEffects, to: failTo } };
    }

    const REINFORCE = out('reinforce', { role: 'police', n: '$reinforceN', faction: '$owner', delay: '$reinforceDelay', target: 'partner' });
    const ULTIMATUM = out('ultimatum', { seconds: 90, radius: 6000 });

    function payPick(to, doubleTo) {
        if (!doubleTo) return [{ w: 1, to: to }];
        return [
            { w: 0.85, if: { temper: ['greedy'] }, to: to },
            { w: 0.15, if: { temper: ['greedy'] }, to: doubleTo },
            { w: 1, if: ifNot({ temper: ['greedy'] }), to: to }
        ];
    }

    // Running from a pirate demand is a roll on the speed ratio (pFlee): the pirate breaks off, or attacks at once.
    function fleeChoice() {
        return choice('flee', {
            text: 'c.flee',
            roll: okFail('pFlee', [out('stance', { stance: 'neutral', calm: true }), out('release')], 'flee_ok', [attack(0)], 'fled')
        });
    }

    // The five choices every pirate demand shares (pay is node specific, the rest is the same text).
    function pirateChoices(withSurrender, payTo) {
        const list = [choice('pay', {
            enable: { credits: 'toll' }, hint: 'no_credits', effects: [{ pay: 'toll' }, { rep: 1, who: 'clan' }], pick: payPick('paid', payTo)
        })];
        if (withSurrender) list.push(choice('surrender', { if: ifVar('cargoMode'), effects: [{ give: 'demandCargo' }], to: 'surrendered' }));
        list.push(
            choice('bluff', { text: 'c.bluff', roll: okFail('pBluff', [out('flee')], 'bluff_ok', [attack(0)], 'bluff_fail') }),
            choice('call_help', {
                enable: { security: [1, 5] }, hint: 'no_police',
                roll: okFail('pHelp', [REINFORCE, attack(0)], 'help_coming', [attack(0)], 'help_none')
            }),
            fleeChoice(),
            choice('fight', { text: 'c.fight', effects: [STRIKE], to: 'fight' })
        );
        return list;
    }

    const PIRATE_VARS = ['toll', 'cargoMode', 'demandCargo', 'demandValue', 'pBluff', 'pHelp', 'pFlee', 'reinforceN', 'reinforceDelay'];
    const OFFER_VARS = ['offerGood', 'offerPrice', 'offerMax', 'offerList'];

    const TREES = {};

    // ---- pirate demand ------------------------------------------------------------------------

    TREES.pirate_demand = {
        id: 'pirate_demand', scene: 'ambush', vars: PIRATE_VARS,
        start: [{ if: { repMin: 30 }, to: 'friendly' }, { if: ifVar('cargoMode'), to: 'demand' }, { to: 'toll' }],
        abort: { effects: [attack(0)], to: null },
        nodes: {
            friendly: node(2, { enter: [out('stance', { stance: 'neutral', calm: true }), out('release')] }),
            demand: node(3, { tempered: true, params: ['cargo:demandCargo', 'toll'], choices: pirateChoices(true, 'double') }),
            toll: node(3, { tempered: true, params: ['toll'], choices: pirateChoices(false, 'double') }),
            paid: node(1, { enter: [leave(false)] }),
            double: node(3, {
                tempered: true, params: ['toll'],
                choices: [
                    choice('pay', { enable: { credits: 'toll' }, hint: 'no_credits', effects: [{ pay: 'toll' }, { rep: 1, who: 'clan' }], to: 'paid' }),
                    choice('fight', { text: 'c.fight', effects: [STRIKE], to: 'fight' }),
                    fleeChoice()
                ]
            }),
            surrendered: node(1), bluff_ok: node(2), bluff_fail: node(3), help_coming: node(1), help_none: node(3),
            flee_ok: node(2), fled: node(3), fight: node(3)
        }
    };

    // ---- police scan --------------------------------------------------------------------------

    function bribeBranch(costVar, failTo) {
        // eligible per the office rules (bribeElig), once per faction and 5-day window (bribeOk); every attempt uses the window
        const mark = { bribeMark: 1 };
        return {
            enable: { credits: costVar, var: 'bribeOk' },
            hint: [{ ok: { credits: costVar }, name: 'no_credits' }, { ok: { var: 'bribeElig' }, name: 'no_bribe' }, { ok: { var: 'bribeOk' }, name: 'once' }],
            roll: okFail('pBribe', [mark, { pay: costVar, quiet: true }, leave(false)], 'bribed', [mark, { lawCrime: 'bribery' }], failTo)
        };
    }

    TREES.police_scan = {
        id: 'police_scan', scene: 'police',
        vars: ['pBribe', 'bribeCost', 'bribeWanted', 'bribeCostWanted', 'settleCost', 'scanOutcome', 'scanFine', 'scanValue', 'bigBounty', 'scanFound', 'forgedBounty'],
        start: [{ if: { state: ['fugitive'] }, to: 'fugitive' }, { if: { state: ['wanted'] }, to: 'wanted' }, { to: 'request' }],
        abort: { if: ifNot(ifVar('scanOutcome')), effects: [{ lawCrime: 'scan_refusal' }, attack(3)], to: null },
        nodes: {
            fugitive: node(3, { enter: [attack(0)] }),
            wanted: node(3, {
                params: ['fine', 'bounty', 'settleCost'],
                choices: [
                    choice('surrender', { if: { state: ['wanted'] }, effects: [{ settle: 1, debt: true }, leave(false)], to: 'surrendered' }),
                    choice('bribe', Object.assign({ if: ifVar('bribeWanted') }, bribeBranch('bribeCostWanted', 'bribe_fail'))),
                    choice('run', { effects: [{ lawCrime: 'scan_refusal' }, attack(3)], to: 'ran' }),
                    choice('fight', { text: 'c.fight', effects: [{ lawCrime: 'scan_refusal' }, STRIKE], to: 'fight' })
                ]
            }),
            request: node(1, {
                params: ['fine'],
                choices: [
                    choice('comply', { text: 'c.comply', to: 'scanning' }),
                    choice('bribe', bribeBranch('bribeCost', 'bribe_fail')),
                    choice('run', { effects: [{ lawCrime: 'scan_refusal' }, attack(3)], to: 'ran' }),
                    choice('fight', { text: 'c.fight', effects: [{ lawCrime: 'scan_refusal' }, STRIKE], to: 'fight' })
                ]
            }),
            scanning: node(1, {
                enter: [{ scan: true }, out('hold', { seconds: 4 })],
                auto: [
                    { if: { varIs: { scanOutcome: 'forged' } }, to: 'forged' }, { if: { varIs: { scanOutcome: 'found' } }, to: 'found' },
                    { if: { varIs: { scanOutcome: 'hidden' } }, to: 'hidden_ok' }, { to: 'clean' }
                ]
            }),
            clean: node(2, { enter: [out('release')] }),
            hidden_ok: node(2, { enter: [out('release')] }),
            found: node(3, {
                params: ['scanFine', 'cargo:scanFound'],
                auto: [{ if: ifVar('bigBounty'), effects: [{ lawCrime: 'smuggling', value: 'scanValue' }], to: 'wanted' }],
                choices: [
                    choice('pay_now', { enable: { credits: 'scanFine' }, hint: 'no_credits', effects: [{ lawCrime: 'smuggling', value: 'scanValue', paid: true }], to: null }),
                    choice('pay_later', { effects: [{ lawCrime: 'smuggling', value: 'scanValue' }], to: null })
                ]
            }),
            forged: node(3, { enter: [{ lawCrime: 'forgery', value: 'forgedBounty' }], auto: [{ to: 'wanted' }] }),
            bribed: node(2),
            bribe_fail: node(3, {
                choices: [
                    choice('comply', { text: 'c.comply', to: 'scanning' }),
                    choice('run', { effects: [{ lawCrime: 'scan_refusal' }, attack(3)], to: 'ran' }),
                    choice('fight', { text: 'c.fight', effects: [{ lawCrime: 'scan_refusal' }, STRIKE], to: 'fight' })
                ]
            }),
            surrendered: node(1), ran: node(3), fight: node(3)
        }
    };

    // ---- trader greeting, trade, help and robbery ---------------------------------------------

    const ROB = [
        out('jettison', { from: 'partner', cargo: '$robCargo', hot: true }), out('crime', { crime: 'piracy', value: '$robValue' }),
        { stat: 'piracy' }, { rep: 2, who: 'clan' }, out('flee')
    ];
    const FUEL_PICK = [{ w: 1, if: ifVar('lastOk'), to: 'fueled' }, { w: 1, if: ifNot(ifVar('lastOk')), to: 'fuel_refused' }];
    const BUY_HINTS = [{ ok: { var: 'offerMax' }, name: 'no_credits' }, { ok: { free: 1 }, name: 'no_space' }];

    TREES.trader_greet = {
        id: 'trader_greet', scene: null, vars: ['hasOffer', 'askedHelp', 'wantsHelp', 'helpKind', 'helpReward', 'pComply', 'reaction', 'robCargo', 'robValue', 'fuelWanted', 'fuelFree', 'fuelUnit', 'fuelTotal', 'fuelSome', 'fuelSomeTotal', 'fuelBought', 'fuelPaid'].concat(OFFER_VARS),
        start: [{ if: ifVar('askedHelp'), to: 'fuel_offer' }, { if: ifVar('wantsHelp'), to: 'help' }, { to: 'greet' }],
        abort: { effects: [out('release')], to: null },
        nodes: {
            greet: node(1, {
                tempered: true,
                choices: [
                    choice('trade', { if: ifVar('hasOffer'), to: 'offer' }),
                    choice('fuel', { if: ifVar('fuelWanted'), to: 'fuel_offer' }),
                    choice('demand', { to: 'demand' }),
                    choice('bye', { text: 'c.bye', effects: [out('release')], to: null })
                ]
            }),
            fuel_offer: node(1, {
                params: ['units:fuelFree', 'unit:fuelUnit', 'total:fuelTotal', 'some:fuelSome', 'someTotal:fuelSomeTotal'],
                choices: [
                    choice('fill', { effects: [{ fuel: 'fuelFree' }], pick: FUEL_PICK }),
                    choice('some', { if: ifVar('fuelSome'), effects: [{ fuel: 'fuelSome' }], pick: FUEL_PICK }),
                    choice('back', { text: 'c.back', to: 'greet' }),
                    choice('bye', { text: 'c.bye', effects: [out('release')], to: null })
                ]
            }),
            fueled: node(2, { params: ['units:fuelBought', 'paid:fuelPaid'] }),
            fuel_refused: node(3),
            offer: node(1, {
                params: ['cargo:offerGood', 'price:offerPrice', 'max:offerMax'],
                choices: [
                    choice('buy_some', { enable: { var: 'offerMax' }, hint: BUY_HINTS, effects: [{ buy: 'some' }], to: 'bought' }),
                    choice('buy_all', { enable: { var: 'offerMax' }, hint: BUY_HINTS, effects: [{ buy: 'all' }], to: 'bought' }),
                    choice('back', { text: 'c.back', to: 'greet' }),
                    choice('bye', { text: 'c.bye', effects: [out('release')], to: null })
                ]
            }),
            bought: node(2),
            help: node(0, {
                tempered: true, params: ['reward:helpReward'],
                choices: [
                    choice('give', {
                        if: { varIs: { helpKind: 'fuel' } }, enable: { fuel: 2 }, hint: 'no_fuel',
                        effects: [{ fuel: -1 }, { gain: 'helpReward' }, { rep: 3, who: 'npc' }], to: 'thanks'
                    }),
                    choice('give_med', {
                        if: { varIs: { helpKind: 'medicine' } }, enable: { has: 'medicine' }, hint: 'no_medicine',
                        effects: [{ remove: 'medicine' }, { gain: 'helpReward' }, { rep: 3, who: 'npc' }], to: 'thanks'
                    }),
                    choice('refuse', { effects: [{ rep: -1, who: 'npc' }], to: 'refused' }),
                    choice('demand', { to: 'demand' })
                ]
            }),
            thanks: node(2), refused: node(3),
            demand: node(3, {
                auto: [
                    { if: { varIs: { reaction: 'comply' } }, effects: ROB, to: 'comply' },
                    { if: { varIs: { reaction: 'flee' } }, effects: [out('flee')], to: 'flee' },
                    { effects: [attack(0)], to: 'fight' }
                ]
            }),
            comply: node(1), flee: node(3), fight: node(3)
        }
    };

    // ---- distress call ------------------------------------------------------------------------

    // Help only marks the ship on the navigation; the reward (or the trap) comes when the player reaches it (sim-hails rescueTick).
    const HELP = choice('help', {
        effects: [out('beacon', { trap: '$trap', reward: '$reward', specs: '$trapSpecs', owner: '$owner' }), out('release')], to: 'coming'
    });
    const IGNORE = choice('ignore', { effects: [out('release')], to: 'ignored' });

    TREES.distress = {
        id: 'distress', scene: 'distress', vars: ['trap', 'reward', 'scanned', 'trapSpecs'],
        start: [{ to: 'call' }],
        abort: { effects: [out('release')], to: null },
        nodes: {
            call: node(3, {
                choices: [
                    HELP,
                    choice('scan', {
                        enable: { scanner: 2, not: ifVar('scanned') }, effects: [{ set: 'scanned', value: true }],
                        hint: [{ ok: { scanner: 2 }, name: 'needs_scanner' }, { ok: ifNot(ifVar('scanned')), name: 'once' }],
                        pick: [
                            { w: 0.75, if: ifVar('trap'), to: 'scanned_trap' }, { w: 0.25, if: ifVar('trap'), to: 'scanned_ok' },
                            { w: 0.75, if: ifNot(ifVar('trap')), to: 'scanned_ok' }, { w: 0.25, if: ifNot(ifVar('trap')), to: 'scanned_trap' }
                        ]
                    }),
                    IGNORE
                ]
            }),
            scanned_ok: node(1, { choices: [HELP, IGNORE] }),
            scanned_trap: node(3, { choices: [HELP, IGNORE] }),
            coming: node(2), ignored: node(0)
        }
    };

    // ---- derelict ------------------------------------------------------------------------------

    TREES.derelict = {
        id: 'derelict', scene: 'derelict', vars: ['salvage', 'survivorReward'],
        start: [{ to: 'found' }],
        abort: { effects: [], to: null },
        nodes: {
            found: node(0, {
                choices: [
                    choice('board', {
                        pick: [
                            { w: 55, effects: [out('jettison', { from: 'partner', cargo: '$salvage', hot: false })], to: 'salvage' },
                            { w: 15, effects: [{ gain: 'survivorReward' }, { rep: 3, who: 'owner' }, out('despawn')], to: 'survivors' },
                            { w: 20, to: 'empty' },
                            { w: 10, effects: [out('damage', { target: 'player', frac: 0.25, ion: false })], to: 'booby' }
                        ]
                    }),
                    choice('report', { enable: { security: [1, 5] }, hint: 'no_police', effects: [{ rep: 1, who: 'owner' }, out('despawn')], to: 'reported' }),
                    choice('leave', { text: 'c.leave', to: 'left' })
                ]
            }),
            salvage: node(2, { params: ['cargo:salvage'] }), survivors: node(2, { params: ['reward:survivorReward'] }),
            empty: node(0), booby: node(3), reported: node(1), left: node(0)
        }
    };

    // ---- boarding a disabled ship -------------------------------------------------------------

    const LOOT_CRIME = [out('crime', { crime: 'piracy', value: '$takenValue' }), { stat: 'piracy' }, { rep: 2, who: 'clan' }, { rep: -5, who: 'npc' }];

    function takeChoice(id, enableFree, mode, to) {
        return choice(id, {
            enable: { free: enableFree }, hint: 'no_space', effects: [{ take: mode }],
            pick: [{ w: 1, if: { lawful: true }, effects: LOOT_CRIME, to: to }, { w: 1, if: { lawful: false }, to: to }]
        });
    }

    TREES.boarded = {
        id: 'boarded', scene: null, vars: ['entLots', 'takenList', 'mrole'],
        start: [
            { if: { entFlag: 'mrole:survivor' }, to: 'rescue_crew' }, { if: { entFlag: 'mrole:wreck' }, to: 'wreck_log' },
            { if: ifNot(ifVar('hasEntCargo')), to: 'empty' }, { to: 'aboard' }
        ],
        abort: { effects: [], to: null },
        nodes: {
            aboard: node(0, {
                tempered: true, params: ['cargo:entLots'],
                choices: [takeChoice('take_all', 'entCargo', 'all', 'taken_all'), takeChoice('take_some', 1, 'some', 'taken_some'),
                    choice('leave', { text: 'c.leave', to: 'left' })]
            }),
            empty: node(0), taken_all: node(2, { params: ['cargo:takenList'] }), taken_some: node(2, { params: ['cargo:takenList'] }),
            left: node(0), rescue_crew: node(2, { enter: [out('despawn')] }), wreck_log: node(0)
        }
    };

    // ---- bounty hunter ------------------------------------------------------------------------

    TREES.hunter = {
        id: 'hunter', scene: null, vars: ['payoff', 'mistaken', 'pBluff', 'pFlee'],
        start: [{ if: ifVar('mistaken'), to: 'mistaken' }, { to: 'claim' }],
        abort: { effects: [attack(0)], to: null },
        nodes: {
            mistaken: node(0, { enter: [leave(false)] }),
            claim: node(3, {
                tempered: true, params: ['payoff'],
                choices: [
                    choice('payoff', { enable: { credits: 'payoff' }, hint: 'no_credits', effects: [{ pay: 'payoff', quiet: true }], to: 'paid' }),
                    choice('bluff', { text: 'c.bluff', roll: okFail('pBluff', [out('flee')], 'bluff_ok', [attack(0)], 'bluff_fail') }),
                    choice('fight', { text: 'c.fight', effects: [STRIKE], to: 'fight' }),
                    fleeChoice()
                ]
            }),
            paid: node(1, { enter: [leave(false)] }), bluff_ok: node(2), bluff_fail: node(3), fight: node(3), flee_ok: node(2), fled: node(3)
        }
    };

    // ---- navy warning -------------------------------------------------------------------------

    TREES.navy_warning = {
        id: 'navy_warning', scene: 'battle', vars: ['navyHostile', 'navyAlly', 'pPapers'],
        start: [{ if: ifVar('navyHostile'), to: 'hostile' }, { if: ifVar('navyAlly'), to: 'ally' }, { to: 'warning' }],
        abort: { effects: [ULTIMATUM, out('release')], to: null },
        nodes: {
            hostile: node(3, { enter: [attack(0)] }),
            ally: node(2, { enter: [out('stance', { stance: 'friendly', calm: true }), out('release')] }),
            warning: node(3, {
                choices: [
                    choice('comply', { text: 'c.comply', effects: [ULTIMATUM, leave(false)], to: 'complied' }),
                    choice('papers', { enable: { repMin: 0 }, hint: 'too_wanted', roll: okFail('pPapers', [leave(false)], 'cleared', [], 'warning2') }),
                    choice('refuse', { effects: [attack(0), { rep: -5, who: 'npc' }], to: 'refused' })
                ]
            }),
            cleared: node(2),
            warning2: node(3, {
                choices: [
                    choice('comply', { text: 'c.comply', effects: [ULTIMATUM, leave(false)], to: 'complied' }),
                    choice('refuse', { effects: [attack(0), { rep: -5, who: 'npc' }], to: 'refused' })
                ]
            }),
            complied: node(1), refused: node(3)
        }
    };

    // ---- smuggler offer -----------------------------------------------------------------------

    TREES.smuggler_offer = {
        id: 'smuggler_offer', scene: null, vars: ['slotsFree', 'canGrant'].concat(OFFER_VARS),
        start: [{ to: 'pitch' }],
        abort: { effects: [out('release')], to: null },
        nodes: {
            pitch: node(0, {
                tempered: true, params: ['cargo:offerGood', 'price:offerPrice'],
                choices: [
                    choice('buy', { enable: { var: 'offerMax' }, hint: BUY_HINTS, effects: [{ buy: 'all' }], to: 'bought' }),
                    choice('carry', {
                        enable: { var: 'canGrant' }, hint: [{ ok: ifVar('slotsFree'), name: 'slots_full' }, { ok: { free: 4 }, name: 'no_space' }],
                        effects: [{ grant: 'package' }],
                        pick: [{ w: 1, if: ifVar('lastOk'), to: 'deal' }, { w: 1, if: ifNot(ifVar('lastOk')), to: 'declined' }]
                    }),
                    choice('report', { enable: { security: [1, 5] }, hint: 'no_police', effects: [{ rep: 2, who: 'owner' }, out('flee')], to: 'reported' }),
                    choice('decline', { to: 'declined' })
                ]
            }),
            bought: node(2, { params: ['cargo:offerList'] }), deal: node(1), reported: node(3), declined: node(0)
        }
    };

    // ---- the player hails somebody ------------------------------------------------------------

    TREES.hail_police = {
        id: 'hail_police', scene: null, vars: [],
        start: [{ if: { state: ['wanted'] }, to: 'surrender_offer' }, { if: { state: ['offender'], stance: 'hostile' }, to: 'surrender_offer' }, { if: { state: ['fugitive'] }, to: 'reminder_fugitive' }, { if: { state: ['offender'] }, to: 'reminder' }, { to: 'chat' }],
        abort: { effects: [], to: null },
        nodes: {
            surrender_offer: node(1, {
                params: ['settleCost'],
                choices: [
                    choice('surrender', { effects: [{ settle: 1, debt: true }, leave(false)], to: 'surrendered' }),
                    choice('bye', { text: 'c.bye', to: null })
                ]
            }),
            reminder: node(3, { params: ['fine', 'bounty'] }), reminder_fugitive: node(3, { params: ['bounty', 'limit'] }), chat: node(1), surrendered: node(1)
        }
    };

    const PASSAGE = [{ pay: 'toll', quiet: true }, { rep: 1, who: 'clan' }, out('stance', { stance: 'neutral', calm: true }), out('release')];

    TREES.hail_pirate = {
        id: 'hail_pirate', scene: null, vars: ['toll', 'pBluff'],
        start: [{ if: { repMin: 20 }, to: 'friendly' }, { to: 'taunt' }],
        abort: { effects: [], to: null },
        nodes: {
            friendly: node(2, {
                params: ['toll'],
                choices: [
                    choice('buy_passage', { enable: { credits: 'toll' }, hint: 'no_credits', effects: PASSAGE, to: 'passage' }),
                    choice('bye', { text: 'c.bye', to: null })
                ]
            }),
            taunt: node(3, {
                tempered: true, params: ['toll'],
                choices: [
                    choice('offer_toll', { enable: { credits: 'toll' }, hint: 'no_credits', effects: PASSAGE, to: 'paid' }),
                    choice('threaten', { roll: okFail('pBluff', [out('flee')], 'bluff_ok', [attack(0)], 'bluff_fail') }),
                    choice('bye', { text: 'c.bye', to: null })
                ]
            }),
            passage: node(2), paid: node(1), bluff_ok: node(2), bluff_fail: node(3)
        }
    };

    TREES.hail_generic = {
        id: 'hail_generic', scene: null, vars: [],
        start: [{ to: 'hello' }],
        abort: { effects: [], to: null },
        nodes: { hello: node(1, { tempered: true }) }
    };

    const HAIL_TREE = {
        pirate: 'pirate_demand', police: 'police_scan', trader: 'trader_greet', distress: 'distress', derelict: 'derelict',
        hunter: 'hunter', navy: 'navy_warning', smuggler: 'smuggler_offer',
        player: { board: 'boarded', trader: 'trader_greet', police: 'hail_police', navy: 'hail_police', pirate: 'hail_pirate', '*': 'hail_generic' }
    };

    ST.dialogueData = { TREES: TREES, PORT: {}, HAIL_TREE: HAIL_TREE };
})(typeof window !== 'undefined' ? window : globalThis);

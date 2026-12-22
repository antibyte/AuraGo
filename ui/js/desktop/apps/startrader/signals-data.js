/* StarTrader signals-data: the 20 signals of deep space: where they occur, their choices, odds and effects. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // One row per signal: { id, art, w, when: { secMin, secMax, owner, belt }, friendly, choices: [{ id, cost, p, good, bad, role }] }.
    const LIST = Object.freeze([]);

    // The word shown for a chance: the first bound it reaches, else 'risky'.
    const ODDS = Object.freeze({ safe: 0.95, good: 0.72, even: 0.5 });

    ST.signalsData = {
        LIST: LIST,
        ODDS: ODDS
    };
})(typeof window !== 'undefined' ? window : globalThis);

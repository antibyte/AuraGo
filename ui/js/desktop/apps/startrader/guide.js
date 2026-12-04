/* StarTrader guide: the starter help of a new career (world.flags.guide), its steps and transitions. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // world.flags.guide: absent on old saves (the help stays as it was), 1 fresh career, 2 welcome card, 3 running, 4 done
    const STAGE = { FRESH: 1, WELCOME: 2, RUN: 3, DONE: 4 };

    // The flight panel shows while the help runs and is switched on.
    function flightOn(world) {
        const f = world && world.flags;
        return !!f && !f.tipsOff && (f.guide === STAGE.WELCOME || f.guide === STAGE.RUN);
    }

    ST.guide = { STAGE: STAGE, flightOn: flightOn };
})(typeof window !== 'undefined' ? window : globalThis);

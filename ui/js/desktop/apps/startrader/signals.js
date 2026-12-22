/* StarTrader signals: the signals after a jump or a quick travel: when one comes, which one, and what a choice does. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // sim.signal is null or { id, state: 'pending' | 'ready' | 'open' | 'result', at, readyAt, from: 'jump' | 'travel', legend }.
    // Only 'open' and 'result' stop the simulation (ST.sim.step).

    // ST.sim.create calls this once for a sim that starts with a jump or a gate passage.
    function afterJump(sim, world) {}

    // ST.simTravel calls this when a quick travel reached its target; tv is the finished travel record.
    function afterTravel(sim, world, tv) {}

    // ST.simTravel calls this when an encounter cut a quick travel short.
    function encounter(world) {}

    // Once per simulation tick, after the traffic and before the hails.
    function tick(sim, world) {}

    function open(sim, world) {
        return null;
    }

    function view(sim, world) {
        return null;
    }

    function choose(sim, world, choiceId) {
        return { ok: false, reason: 'none', result: null };
    }

    function close(sim, world) {
        sim.signal = null;
    }

    function unit(world) {
        return 0;
    }

    ST.signals = {
        afterJump: afterJump,
        afterTravel: afterTravel,
        encounter: encounter,
        tick: tick,
        open: open,
        view: view,
        choose: choose,
        close: close,
        unit: unit
    };
})(typeof window !== 'undefined' ? window : globalThis);

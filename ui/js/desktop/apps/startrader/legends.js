/* StarTrader legends: the six legendary pirates: posters, leads, lairs, their tricks and their unique items. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // sim.lair is null or { legend, x, y, r, state: 'hidden' | 'awake' | 'dead', ent }.
    const LIST = Object.freeze([]);

    function posters(world) {
        return [];
    }

    function hunt(world, id) {
        return { ok: false, reason: 'none' };
    }

    function addLead(world, source) {
        return null;
    }

    // ST.dialogueVars asks before it tells a bought rumour: a text reference here replaces the normal rumour.
    function rumour(world, dockId) {
        return null;
    }

    function marks(world) {
        return [];
    }

    // ST.sim.create calls this once, after the traffic and before the signals.
    function onCreate(sim, world) {}

    // Once per simulation tick, after the rocks and before the signals.
    function tick(sim, world) {}

    function wake(sim, world, opts) {
        return null;
    }

    // ST.simAi.step calls this for a ship with flags.legend, after its normal steering of the tick.
    function step(sim, world, ent, r) {}

    function killed(sim, world, ent) {}

    // The ids of the unique items the captain has won.
    function owned(world) {
        return [];
    }

    function modsFor(id, n) {
        return null;
    }

    ST.legends = {
        LIST: LIST,
        posters: posters,
        hunt: hunt,
        addLead: addLead,
        rumour: rumour,
        marks: marks,
        onCreate: onCreate,
        tick: tick,
        wake: wake,
        step: step,
        killed: killed,
        owned: owned,
        modsFor: modsFor
    };
})(typeof window !== 'undefined' ? window : globalThis);

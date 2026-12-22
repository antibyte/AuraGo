/* StarTrader crew: the crew on board: roles, candidates, wages, levels and what they change on the ship. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const ROLES = Object.freeze(['gunner', 'engineer', 'navigator', 'broker', 'scout', 'medic']);
    // Days served from which level 1, 2 and 3 count.
    const LEVELS = Object.freeze([0, 20, 60]);

    function berths(hullId) {
        return 0;
    }

    function candidates(world, dockId) {
        return [];
    }

    function list(world) {
        return [];
    }

    function hire(world, dockId, candId) {
        return { ok: false, reason: 'none' };
    }

    function join(world, role) {
        return { ok: false, reason: 'none' };
    }

    function dismiss(world, id) {
        return { ok: false, reason: 'none' };
    }

    // The one place that writes ship.mods. Called after every new ship and at the end of loading a save.
    function apply(world) {
        const ship = world && world.player ? world.player.ship : null;
        if (ship && ship.mods) delete ship.mods;
    }

    // ST.world.advance calls this with the whole days that went by (1 or more).
    function payday(world, days) {}

    // ST.world.land calls this after the docking is written to the log; the text references join the landing messages.
    function onLand(world) {
        return [];
    }

    function has(world, role) {
        return false;
    }

    function wage(world, member) {
        return 0;
    }

    function modsOf(members) {
        return null;
    }

    // The crew rows of a loaded save for this hull; always an array.
    function sanitize(raw, hullId) {
        return [];
    }

    ST.crew = {
        ROLES: ROLES,
        LEVELS: LEVELS,
        berths: berths,
        candidates: candidates,
        list: list,
        hire: hire,
        join: join,
        dismiss: dismiss,
        apply: apply,
        payday: payday,
        onLand: onLand,
        has: has,
        wage: wage,
        modsOf: modsOf,
        sanitize: sanitize
    };
})(typeof window !== 'undefined' ? window : globalThis);

/* StarTrader next-step: the one sensible next action of the captain, in flight and in port. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // { id, key, params, action, targetId, tone }: action is none, hail, fight, sweep, dock, mine, jump, autopilot, map, refuel,
    // launch or market; tone is normal, good, warn or fight. Pure: it changes neither the world nor the sim.
    function of(world, sim, dockId) {
        return { id: 'choose', key: 'startrader.hud.nav_none', params: {}, action: 'map', targetId: null, tone: 'normal' };
    }

    ST.nextStep = {
        of: of
    };
})(typeof window !== 'undefined' ? window : globalThis);

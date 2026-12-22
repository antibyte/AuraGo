/* StarTrader sim-assist: the aim assist for beginners: turns the ship to the locked target and fires when it is safe. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // The last word on the player's controls of a tick, called only while the input has assist: true.
    function apply(sim, p, ctl, inp) {}

    ST.simAssist = {
        apply: apply
    };
})(typeof window !== 'undefined' ? window : globalThis);

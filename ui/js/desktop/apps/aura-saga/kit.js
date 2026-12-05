/* AuraSaga kit: element creation, events, clock, randomness, motion and activity watchers; the only file that touches browser globals. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    SG.kit = {};
})(typeof window !== 'undefined' ? window : globalThis);

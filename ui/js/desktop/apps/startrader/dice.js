/* StarTrader dice: the cantina dice game Comet: stakes, throws, scores and the house cut. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // A game: { stake, dockId, you, them, keepThem, phase: 'keep' | 'done', result, pay }.

    function limits(world, dockId) {
        return { left: 0, stakes: [] };
    }

    function start(world, dockId, stake) {
        return { ok: false, reason: 'none', game: null };
    }

    function reroll(world, game, keep) {
        return game;
    }

    function score(dice) {
        return 0;
    }

    function edge(strategy, n, seed) {
        return 0;
    }

    ST.dice = {
        limits: limits,
        start: start,
        reroll: reroll,
        score: score,
        edge: edge
    };
})(typeof window !== 'undefined' ? window : globalThis);

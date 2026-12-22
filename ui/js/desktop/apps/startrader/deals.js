/* StarTrader deals: the best trades a captain can start or finish at a port. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // A row: { commodity, qty, cost, revenue, profit, dockId, name, systemId, s, jumps, days, estimate, seen }.

    function best(world, dockId) {
        return { mode: 'buy', exact: false, reserve: 0, rows: [] };
    }

    function take(world, dockId, row) {
        return { ok: false, reason: 'none', qty: 0, paid: 0 };
    }

    ST.deals = {
        best: best,
        take: take
    };
})(typeof window !== 'undefined' ? window : globalThis);

/* StarTrader screens-signal: the signal card: picture, text, choices, result. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    // ST.screens.signal = { create(ctx) } -> { root, show(params), hide(), refresh(), dispose() } and, as needed, key(ev), frame(dt), resize(w, h).
    // Opened with openOverlay('signal') in flight.
    void ST;
}(typeof window !== 'undefined' ? window : globalThis));

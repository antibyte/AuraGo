/* StarTrader view3d-wonders: mining rocks, the space whale and lairs in the 3D view. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};
    // ST.view3dWonders = { create(K) } -> { setSystem(spec), update(fr), setTier(q), restore(), dispose(), stats() }, a part like the others
    // of the 3D view, but one the view can do without. fr.events carries the sim events of the frame; stats() -> { shown, standIns }.
    void ST;
}(typeof window !== 'undefined' ? window : globalThis));

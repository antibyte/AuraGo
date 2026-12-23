// The games on the cabinets' screens: mount, focus, scores.
// NS.createArcade(inst) -> {start(id, rect) -> Promise, resize(rect), stop(), dispose()}
// start() is called when the camera rests in front of cabinet `id`; rect is the glass in pixels of the canvas host.
// The games load on demand (loader entry 'system-world-arcade'). Leaving: inst.city.leaveScreen(); while playing
// inst.city.pace(fps) slows the city and inst.city.setDuck(0..1) quiets it. Attract: inst.city.setScreenCanvas.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    NS.createArcade = function () {
        return { start: () => Promise.resolve(), resize() {}, stop() {}, dispose() {} };
    };
})();

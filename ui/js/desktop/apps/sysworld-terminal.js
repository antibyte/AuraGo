// What runs on a terminal: data, pointer hits and the hidden buttons over the glass.
// NS.createTerminals(inst) -> {open(id, rect), resize(rect), close(), tick(now), dispose()}
// open() is called when the camera rests in front of terminal `id`; rect is the glass in pixels of the canvas host
// {left, top, width, height}. Leaving: inst.city.leaveScreen(). Idle pages: inst.city.setScreenCanvas(id, canvas).
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    NS.createTerminals = function () {
        return { open() {}, resize() {}, close() {}, tick() {}, dispose() {} };
    };
})();

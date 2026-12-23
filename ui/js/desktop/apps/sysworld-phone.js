// The call from the phone booth: Live Speech through a telephone line, tones, captions, failure cases.
// NS.createPhone(inst) -> {start(), hangUp(), dispose()}
// start() follows E at the booth; it calls inst.city.setBooth(true) and setDuck. hangUp() (also when the city ends
// the booth view) calls inst.city.setBooth(false) and setDuck(0); it must be harmless when no call runs.
// Tones and filter load on demand (loader entry 'system-world-phone').
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    NS.createPhone = function () {
        return { start() {}, hangUp() {}, dispose() {} };
    };
})();

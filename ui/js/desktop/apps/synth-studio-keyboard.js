(function () {
    'use strict';
    // The on-screen keyboard. Stub of package F; package S owns it. Today's audition keys are drawn by the
    // sound module inside the inspector.
    function create() {
        return { render() {}, dispose() {} };
    }
    window.SynthStudioKeyboard = { create };
})();

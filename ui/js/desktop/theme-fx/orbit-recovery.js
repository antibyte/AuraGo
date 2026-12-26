(function () {
    'use strict';

    // Orbit context recovery (global AuraOrbitRecovery). The scene keeps everything that lives in GPU memory only (the
    // baked plates, the filtered environment, the post chain) and rebuilds it when the browser restores a lost WebGL
    // context. A context that never comes back (a driver reset, a sleep) needs a new canvas, because a canvas cannot
    // hand out a second context; the scene's rebuild does that. This part owns the two context events and the timer.
    // window.AuraOrbitRecovery = { watch }.
    const REBUILD_MS = 2500;

    // watch(canvas, hooks) binds the context events of one canvas. hooks: current() while this canvas is the live one,
    // lost() on a loss, restored() -> boolean for a restored context, rebuilt() -> boolean for a fresh canvas, visible()
    // once the scene can show again, noteError(stage, error). Returns the function that unbinds and stops the timer.
    function watch(canvas, hooks) {
        let timer = 0;
        function clear() { if (timer) { clearTimeout(timer); timer = 0; } }
        // A hook that throws must not swallow the recovery: the failure is reported and the next way is tried.
        function attempt(stage, run) {
            try { return !!run(); } catch (error) { hooks.noteError(stage, error); return false; }
        }
        // The restore path tries the context the browser gave back first; the timer path goes straight to a new canvas.
        function back(stage, restored) {
            clear();
            if (!hooks.current()) return;
            if (!(restored && attempt('context restore', hooks.restored)) && !attempt('context rebuild', hooks.rebuilt)) {
                hooks.noteError(stage, 'no WebGL context after the loss');
                return;
            }
            attempt(stage, hooks.visible);
        }
        function onLost(event) {
            event.preventDefault();
            if (!hooks.current()) return;
            hooks.lost();
            clear();
            timer = setTimeout(() => { timer = 0; back('context rebuild', false); }, REBUILD_MS);
        }
        function onRestored() { back('context restore', true); }
        canvas.addEventListener('webglcontextlost', onLost);
        canvas.addEventListener('webglcontextrestored', onRestored);
        return function unwatch() {
            clear();
            canvas.removeEventListener('webglcontextlost', onLost);
            canvas.removeEventListener('webglcontextrestored', onRestored);
        };
    }

    window.AuraOrbitRecovery = { watch };
}());

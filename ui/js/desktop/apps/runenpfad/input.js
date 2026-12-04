/* Runenpfad input state: keyboard/touch maps, one-shot edges and the per-tick snapshot the simulation reads. DOM-free. */
(function (root) {
    'use strict';

    function create(opts) {
        opts = opts || {};
        const dialogOpen = typeof opts.dialogOpen === 'function' ? opts.dialogOpen : function () { return false; };
        const keyState = Object.create(null);
        const touchState = Object.create(null);
        const edgeState = { jumpPressed: false, attackPressed: false, dashPressed: false, healPressed: false, talkPressed: false };

        function clearEdges() {
            edgeState.jumpPressed = false;
            edgeState.spaceHit = false;
            edgeState.attackPressed = false;
            edgeState.dashPressed = false;
            edgeState.healPressed = false;
            edgeState.talkPressed = false;
        }

        function reset() {
            Object.keys(keyState).forEach(function (k) { keyState[k] = false; });
            Object.keys(touchState).forEach(function (k) { touchState[k] = false; });
            clearEdges();
        }

        // `consume` clears the edges after the read; `sim` lets a building turn jump edges into dash-only (Space).
        function read(consume, sim) {
            const inp = {
                left: !!(keyState.ArrowLeft || keyState.KeyA || touchState.ArrowLeft),
                right: !!(keyState.ArrowRight || keyState.KeyD || touchState.ArrowRight),
                up: !!(keyState.ArrowUp || keyState.KeyW || touchState.ArrowUp),
                down: !!(keyState.ArrowDown || keyState.KeyS || touchState.ArrowDown),
                jump: !!(keyState.Space || keyState.ArrowUp || keyState.KeyW || touchState.Space || touchState.ArrowUp),
                // Inside a building jumpPressed is the dash: only Space (or the touch jump button) may start it, not Up or W.
                jumpCut: true, // releasing jump early shortens the hop (sim.js reads it)
                jumpPressed: edgeState.jumpPressed && !(sim && sim.interior && !edgeState.spaceHit && !touchState.Space),
                jumpKey: !!(keyState.Space || touchState.Space || edgeState.spaceHit),
                attackPressed: edgeState.attackPressed,
                attackHeld: !!(keyState.KeyJ || keyState.KeyZ || keyState.Enter || touchState.KeyJ),
                dashPressed: edgeState.dashPressed,
                healPressed: edgeState.healPressed,
                talkPressed: edgeState.talkPressed,
                moves: true // the wall, ledge and charge moves are enabled for live play (sim.js also checks stage and state)
            };
            // Edges survive frames without a simulation substep (high refresh rates).
            if (consume) clearEdges();
            return inp;
        }

        function keyDown(ev) {
            const code = ev.code;
            if (!ev.repeat) {
                if (code === 'Space' || code === 'ArrowUp' || code === 'KeyW') edgeState.jumpPressed = true;
                if (code === 'Space') edgeState.spaceHit = true;
                if (code === 'KeyJ' || code === 'KeyZ' || code === 'Enter') {
                    if (!dialogOpen()) edgeState.attackPressed = true;
                }
                if (code === 'KeyK' || code === 'ShiftLeft' || code === 'ShiftRight' || code === 'KeyX') edgeState.dashPressed = true;
                if (code === 'KeyQ' || code === 'KeyH') edgeState.healPressed = true;
                if (code === 'KeyE') edgeState.talkPressed = 'e';
                else if (code === 'ArrowUp' || code === 'KeyW') edgeState.talkPressed = 'up';
            }
            keyState[code] = true;
        }

        function keyUp(ev) {
            keyState[ev.code] = false;
        }

        return { keyState: keyState, touchState: touchState, edgeState: edgeState, read: read, clearEdges: clearEdges, reset: reset, keyDown: keyDown, keyUp: keyUp };
    }

    root.RunenpfadInput = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);

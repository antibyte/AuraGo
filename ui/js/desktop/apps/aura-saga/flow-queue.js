/* AuraSaga flow-queue: plays presentation steps with timers: typewriter, pauses, fades, marks, skip, flush, pause and resume. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MAX_STEPS = 200;
    const INPUT_STEPS = ['choices', 'topics', 'window', 'windowPage', 'ending'];

    // parts.exec(step, opts) shows one step. It returns null for an instant step, or a handle { finish(), done(), onDone(fn) }
    // for a step that takes time (a typed line, a fade). opts.instant asks for the finished form at once.
    function create(session, parts) {
        const kit = SG.kit;
        const steps = [];
        const idleFns = [];
        let current = null;       // { step, handle, cancel, left, startedAt }
        let running = false;      // inside pump()
        let paused = false;
        let inputOpen = false;
        let disposed = false;
        let wasBusy = false;

        function exec(step, instant) {
            try {
                return parts.exec(step, { instant: !!instant }) || null;
            } catch (err) {
                if (typeof console !== 'undefined' && console && typeof console.warn === 'function') console.warn('aura-saga: step failed ' + String(step && step.s));
                return null;
            }
        }

        function notifyIdle() {
            if (!wasBusy) return;
            wasBusy = false;
            idleFns.slice().forEach(function (fn) { fn(); });
        }

        function markInput(step) {
            if (step.wait === 'input' && INPUT_STEPS.indexOf(step.s) >= 0) inputOpen = step.s !== 'topics';
            else if (step.s === 'say' || step.s === 'heading' || step.s === 'refuse') inputOpen = false;
        }

        function startPause(ms) {
            const mine = { step: { s: 'pause' }, handle: null, cancel: null, left: ms, startedAt: kit.clock.now() };
            current = mine;
            mine.cancel = kit.clock.after(ms, function () {
                if (current !== mine) return;
                current = null;
                next();
            });
        }

        function next() {
            if (disposed || paused) return;
            pump();
        }

        function pump() {
            if (running || disposed || paused) return;
            running = true;
            while (steps.length && !paused && !disposed) {
                const step = steps.shift();
                if (step.s === 'pause') {
                    inputOpen = false;
                    startPause(step.ms);
                    break;
                }
                const handle = exec(step, false);
                markInput(step);
                if (handle && !handle.done()) {
                    const mine = { step: step, handle: handle, cancel: null, left: 0, startedAt: kit.clock.now() };
                    current = mine;
                    handle.onDone(function () {
                        if (current !== mine) return;
                        current = null;
                        next();
                    });
                    break;
                }
            }
            running = false;
            if (!current && !steps.length && !paused) notifyIdle();
        }

        const queue = {
            push: function (list) {
                if (disposed) return;
                const add = (Array.isArray(list) ? list : []).filter(function (s) { return s && typeof s.s === 'string'; });
                if (!add.length) return;
                wasBusy = true;
                inputOpen = false;
                add.forEach(function (s) { steps.push(s); });
                if (steps.length > MAX_STEPS) {
                    queue.flush();
                    return;
                }
                if (!current) pump();
            },
            // Ends the paragraph or fade that runs, or the pause that runs, and goes on with the next step.
            skip: function () {
                if (!current || disposed) return false;
                const c = current;
                current = null;
                // Held across finish(): a handle finished from outside may push steps, which then only append.
                running = true;
                if (c.cancel) c.cancel();
                if (c.handle && !c.handle.done()) c.handle.finish();
                running = false;
                next();
                return true;
            },
            // Everything that is left appears at once; marks and cues are applied in order.
            flush: function () {
                if (disposed) return;
                const c = current;
                current = null;
                running = true;
                if (c && c.cancel) c.cancel();
                if (c && c.handle && !c.handle.done()) c.handle.finish();
                while (steps.length) {
                    const step = steps.shift();
                    if (step.s === 'pause') continue;
                    exec(step, true);
                    markInput(step);
                }
                running = false;
                if (!paused) notifyIdle();
            },
            busy: function () { return !!current || steps.length > 0; },
            waiting: function () {
                if (current) {
                    if (current.step.s === 'pause') return 'pause';
                    return current.step.wait === 'fade' ? 'fade' : 'type';
                }
                if (steps.length) return 'type';
                return inputOpen ? 'input' : 'none';
            },
            onIdle: function (fn) {
                if (typeof fn === 'function') idleFns.push(fn);
            },
            clear: function () {
                steps.length = 0;
                if (current && current.cancel) current.cancel();
                current = null;
                inputOpen = false;
                wasBusy = false;
            },
            // Nothing advances until resume(). A typed paragraph is completed; a pause keeps its rest.
            pause: function () {
                if (paused || disposed) return;
                paused = true;
                const c = current;
                if (!c) return;
                if (c.step.s === 'pause') {
                    c.left = Math.max(0, c.left - (kit.clock.now() - c.startedAt));
                    if (c.cancel) c.cancel();
                    c.cancel = null;
                } else if (c.handle && !c.handle.done() && c.step.wait === 'type') {
                    c.handle.finish();
                }
            },
            resume: function () {
                if (!paused || disposed) return;
                paused = false;
                const c = current;
                if (c && c.step.s === 'pause') {
                    startPause(c.left);
                    return;
                }
                if (c && c.handle && !c.handle.done()) return;
                current = null;
                pump();
            },
            paused: function () { return paused; },
            dispose: function () {
                if (disposed) return;
                queue.clear();
                disposed = true;
                idleFns.length = 0;
            }
        };
        return queue;
    }

    // A handle that finishes with the promise (a stage fade), or after ms + 60 at the latest. `lock(on)` holds the command line meanwhile.
    function fadeHandle(promise, ms, lock) {
        let done = false;
        let cancel = null;
        const subs = [];
        const fin = function () {
            if (done) return;
            done = true;
            if (cancel) cancel();
            lock(false);
            subs.splice(0).forEach(function (fn) { fn(); });
        };
        lock(true);
        cancel = SG.kit.clock.after(ms + 60, fin);
        promise.then(fin);
        return { finish: fin, done: function () { return done; }, onDone: function (fn) { if (done) fn(); else subs.push(fn); } };
    }

    SG.flowQueue = { create: create, fadeHandle: fadeHandle };
})(typeof window !== 'undefined' ? window : globalThis);

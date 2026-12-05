/* AuraSaga flow-ai: prefetch plan after each turn, the window wait, cache and outstanding requests. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const WAIT_MS = 450;

    function own(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function takenKey(window, instance) {
        return window + '|' + instance;
    }

    // `parts` gives { pack(), state(), locale(), mode() } of the play flow.
    function create(session, parts) {
        let cache = SG.director.createCache();
        let out = Object.create(null);        // cache key -> request that is on its way
        let taken = Object.create(null);      // 'window|instance' of every window that was asked for in this run of the story
        let epoch = 0;
        let disposed = false;

        function client() {
            return session.aiClient || null;
        }

        // The player's own switch decides; read it at the moment of the call (settings is replaced on every change).
        function aiOn() {
            return !!session.settings && session.settings.ai === true;
        }

        function start(entry) {
            const rec = { key: entry.key, window: entry.window, instance: entry.instance, mine: epoch, dead: false, subs: [] };
            out[entry.key] = rec;
            client().window(parts.pack(), parts.state(), entry, parts.locale()).then(function (res) {
                if (out[rec.key] === rec) delete out[rec.key];
                if (rec.dead || disposed || rec.mine !== epoch) return;
                const value = aiOn() && res && res.ok && res.value ? res.value : null;
                const waiters = rec.subs.splice(0);
                if (waiters.length) waiters.forEach(function (fn) { fn(value); });
                else if (value && !own(taken, takenKey(rec.window, rec.instance))) cache.put(rec.key, value);
            });
        }

        // A handle that calls done(value) when the answer arrives within WAIT_MS, else done(null); done runs once and before the handle reports done.
        function waitHandle(rec, done) {
            let finished = false;
            let called = false;
            let cancel = null;
            const subs = [];
            const call = function (v) {
                if (called) return;
                called = true;
                done(v);
            };
            const arrive = function (v) {
                call(v);
                end();
            };
            function end() {
                if (finished) return;
                finished = true;
                if (cancel) cancel();
                cancel = null;
                const at = rec.subs.indexOf(arrive);
                if (at >= 0) rec.subs.splice(at, 1);
                subs.splice(0).forEach(function (fn) { fn(); });
            }
            rec.subs.push(arrive);
            cancel = SG.kit.clock.after(WAIT_MS, function () {
                cancel = null;
                call(null);
                end();
            });
            return {
                done: function () { return finished; },
                onDone: function (fn) {
                    if (typeof fn !== 'function') return;
                    if (finished) fn(); else subs.push(fn);
                },
                finish: function () {
                    call(null);
                    end();
                }
            };
        }

        const flowAi = {
            begin: function () {
                flowAi.cancel();
                taken = Object.create(null);
                cache = SG.director.createCache();
                if (client()) client().reset();
            },
            // The step queue became idle: ask for the windows that are near.
            idle: function () {
                const c = client();
                const m = parts.mode();
                const pack = parts.pack();
                if (disposed || !c || !c.usable() || (m !== 'explore' && m !== 'talk') || !pack.ai || Object.keys(pack.ai.windows).length === 0) return;
                SG.director.plan(pack, parts.state(), cache, parts.locale(), Object.keys(out)).forEach(start);
            },
            // done(value) runs exactly once; the returned handle (or null) is for the queue.
            take: function (windowId, instance, done, instant) {
                const pack = parts.pack();
                const hash = SG.director.inputsHash(pack, parts.state(), windowId);
                const key = SG.director.cacheKey(pack, windowId, instance, parts.locale(), hash);
                taken[takenKey(windowId, instance)] = true;
                if (!aiOn()) {
                    done(null);
                    return null;
                }
                if (cache.has(key)) {
                    done(cache.take(key));
                    return null;
                }
                if (!instant && !disposed && own(out, key)) return waitHandle(out[key], done);
                done(null);
                return null;
            },
            // The steps of an open window view, for a hand-written and for a generated one.
            viewSteps: function (view) {
                const steps = [];
                if (view.source !== 'ai') {
                    view.lines.forEach(function (l) { steps.push({ s: 'say', wait: 'type', key: l.key, speaker: null, cls: 'window', words: 0 }); });
                    return steps;
                }
                if (view.image) steps.push({ s: 'stageImage', wait: 'none', image: view.image });
                if (view.grade) steps.push({ s: 'cue', kind: 'grade', id: view.grade });
                view.sprites.forEach(function (sp) { steps.push({ s: 'cue', kind: 'sprite', id: sp.sheet }); });
                view.lines.forEach(function (l) {
                    steps.push({ s: 'say', wait: 'type', text: l.text, speaker: null, cls: 'window', ai: view.aiId, n: l.n, words: SG.text.wordCount(l.text) });
                });
                return steps;
            },
            // Story end and dispose: answers that arrive later are ignored.
            cancel: function () {
                epoch += 1;
                Object.keys(out).forEach(function (k) { out[k].dead = true; });
                out = Object.create(null);
            },
            dispose: function () {
                if (disposed) return;
                flowAi.cancel();
                disposed = true;
            }
        };
        return flowAi;
    }

    SG.flowAi = { create: create, WAIT_MS: WAIT_MS };
})(typeof window !== 'undefined' ? window : globalThis);

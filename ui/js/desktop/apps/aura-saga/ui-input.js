/* AuraSaga ui-input: the command line: history, Tab completion, pending ghost and writing a sentence. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MAX_CHARS = 200;
    const HISTORY_MAX = 50;
    const WRITE_MS = 160;
    const BUFFER_MS = 600;
    const PULSE_MS = 600;
    const BUSY_FLIP_MS = 1300;
    const KIND_RE = /^[a-z]{1,16}$/;

    function chars(text) {
        return Array.from(typeof text === 'string' ? text : '');
    }

    function create(parent, session, cb) {
        const kit = SG.kit;
        const T = session.T;
        const handlers = cb || {};
        const wrap = kit.el('div', 'sg-cmd');
        const prompt = kit.el('span', 'sg-cmd-prompt', String.fromCodePoint(0x203a));
        kit.attr(prompt, 'aria-hidden', 'true');
        const field = kit.el('input', 'sg-cmd-input');
        kit.attr(field, 'type', 'text');
        kit.attr(field, 'maxlength', MAX_CHARS);
        kit.attr(field, 'autocomplete', 'off');
        kit.attr(field, 'autocapitalize', 'off');
        kit.attr(field, 'spellcheck', 'false');
        kit.attr(field, 'aria-label', T.p('input.label'));
        const ghost = kit.el('span', 'sg-cmd-ghost');
        kit.attr(ghost, 'aria-hidden', 'true');
        wrap.appendChild(prompt);
        wrap.appendChild(field);
        const live = kit.el('span', 'sg-sr');
        kit.attr(live, 'aria-live', 'polite');
        wrap.appendChild(ghost);
        wrap.appendChild(live);
        parent.appendChild(wrap);

        const history = [];
        let cursor = -1;
        let draft = '';
        let names = [];
        let cycle = null;
        let pendingText = null;
        let locked = false;
        let cancelBuffer = null;
        let cancelWrite = null;
        let cancelPulse = null;
        let cancelBusy = null;
        let busyOn = false;
        let writing = null;
        let disposed = false;
        const offs = [];

        function reduced() {
            return kit.reduced(session.settings);
        }

        // Stops the animation; a handle that was still writing ends as cancelled and never calls its onDone functions.
        function stopWrite() {
            if (cancelWrite) cancelWrite();
            cancelWrite = null;
            const w = writing;
            writing = null;
            if (w) w.cancel();
        }

        // While busy the mark flips between two poses (data-sg-busy 1 and 2); the style sheet turns that into a slow motion.
        function flipBusy() {
            cancelBusy = kit.clock.after(BUSY_FLIP_MS, function () {
                cancelBusy = null;
                if (!busyOn || disposed) return;
                kit.attr(wrap, 'data-sg-busy', wrap.getAttribute('data-sg-busy') === '1' ? '2' : '1');
                flipBusy();
            });
        }

        function stopBusy() {
            if (cancelBusy) cancelBusy();
            cancelBusy = null;
        }

        function showGhost() {
            const typed = field.value;
            let rest = '';
            if (pendingText) {
                if (!typed) rest = pendingText;
                else if (pendingText.toLowerCase().indexOf(typed.toLowerCase()) === 0) rest = pendingText.slice(typed.length);
            }
            ghost.textContent = rest;
        }

        function setValue(text) {
            field.value = chars(text).slice(0, MAX_CHARS).join('');
            showGhost();
        }

        // ---- submit and history -----------------------------------------------------------------

        function remember(text) {
            if (history[history.length - 1] !== text) history.push(text);
            while (history.length > HISTORY_MAX) history.shift();
            cursor = -1;
        }

        function doSubmit() {
            const text = field.value.trim();
            if (!text) return;
            remember(text);
            stopWrite();
            setValue('');
            cycle = null;
            if (typeof handlers.submit === 'function') handlers.submit(text);
        }

        function stopBuffer() {
            if (cancelBuffer) cancelBuffer();
            cancelBuffer = null;
        }

        function enter() {
            if (writing) writing.finish();
            if (!field.value.trim()) return false;
            if (!locked) {
                doSubmit();
                return true;
            }
            // A lock holds the line for a short while; one Enter is remembered and sent when the lock ends.
            stopBuffer();
            cancelBuffer = kit.clock.after(BUFFER_MS, function () {
                cancelBuffer = null;
            });
            return true;
        }

        function walk(dir) {
            if (!history.length) return;
            if (cursor < 0) {
                if (dir > 0) return;
                draft = field.value;
                cursor = history.length - 1;
            } else {
                cursor += dir > 0 ? 1 : -1;
                if (cursor < 0) cursor = 0;
                if (cursor >= history.length) {
                    cursor = -1;
                    setValue(draft);
                    return;
                }
            }
            setValue(history[cursor]);
        }

        // ---- Tab completion ---------------------------------------------------------------------

        function commonPrefix(list) {
            let out = chars(list[0]);
            list.forEach(function (s) {
                const c = chars(s);
                let n = 0;
                while (n < out.length && n < c.length && out[n].toLowerCase() === c[n].toLowerCase()) n += 1;
                out = out.slice(0, n);
            });
            return out.join('');
        }

        // The earliest word start of the input from which the rest is a prefix of some name wins (longest fragment).
        function complete() {
            const value = field.value;
            if (cycle && cycle.result === value) {
                cycle.at = (cycle.at + 1) % cycle.list.length;
                cycle.result = cycle.base + cycle.list[cycle.at];
                setValue(cycle.result);
                return true;
            }
            cycle = null;
            const lower = value.toLowerCase();
            for (let i = 0; i < value.length; i += 1) {
                if (i > 0 && value.charAt(i - 1) !== ' ') continue;
                const frag = lower.slice(i);
                if (!frag.trim()) continue;
                const hits = names.filter(function (n) { return n.toLowerCase().indexOf(frag) === 0; });
                if (!hits.length) continue;
                const base = value.slice(0, i);
                const common = commonPrefix(hits);
                if (hits.length === 1 || common.length > frag.length) {
                    setValue(base + (hits.length === 1 ? hits[0] : common));
                    if (hits.length > 1) cycle = { base: base, list: hits, at: -1, result: field.value };
                } else {
                    cycle = { base: base, list: hits, at: 0, result: base + hits[0] };
                    setValue(cycle.result);
                }
                return true;
            }
            return false;
        }

        // ---- events -----------------------------------------------------------------------------

        offs.push(kit.on(field, 'keydown', function (ev) {
            if (disposed) return;
            if (typeof handlers.key === 'function' && handlers.key(ev) === true) return;
            if (ev.isComposing) return;
            if (ev.key === 'Enter') {
                if (enter()) ev.preventDefault();
            } else if (ev.key === 'ArrowUp' || ev.key === 'ArrowDown') {
                if (!ev.defaultPrevented) {
                    walk(ev.key === 'ArrowUp' ? -1 : 1);
                    ev.preventDefault();
                }
            } else if (ev.key === 'Tab' && !ev.shiftKey && field.value.trim()) {
                if (complete()) ev.preventDefault();
            }
        }, session.signal));

        offs.push(kit.on(field, 'input', function () {
            stopWrite();
            cycle = cycle && cycle.result === field.value ? cycle : null;
            if (chars(field.value).length > MAX_CHARS) field.value = chars(field.value).slice(0, MAX_CHARS).join('');
            showGhost();
        }, session.signal));

        // ---- public -----------------------------------------------------------------------------

        const input = {
            el: wrap,
            field: field,
            value: function () { return field.value; },
            // The sentence appears letter by letter within WRITE_MS (at once with reduced motion). The handle tells
            // the caller when the whole sentence is in the line; typing into the line cancels the animation.
            write: function (sentence) {
                stopWrite();
                cycle = null;
                const text = chars(sentence).slice(0, MAX_CHARS);
                const waiting = [];
                let finished = false;
                let dead = false;
                const done = function () {
                    if (finished) return;
                    finished = true;
                    waiting.splice(0).forEach(function (fn) { fn(); });
                };
                const handle = {
                    done: function () { return finished; },
                    cancelled: function () { return dead; },
                    cancel: function () {
                        if (finished || dead) return;
                        dead = true;
                        waiting.length = 0;
                        if (writing === handle) stopWrite();
                    },
                    onDone: function (fn) {
                        if (typeof fn !== 'function' || dead) return;
                        if (finished) fn();
                        else waiting.push(fn);
                    },
                    finish: function () {
                        if (finished || dead) return;
                        if (writing === handle) {
                            if (cancelWrite) cancelWrite();
                            cancelWrite = null;
                            writing = null;
                        }
                        setValue(text.join(''));
                        done();
                    }
                };
                if (reduced() || text.length < 2) {
                    handle.finish();
                    return handle;
                }
                writing = handle;
                const start = kit.clock.now();
                setValue('');
                const step = function () {
                    const n = Math.min(text.length, Math.ceil(((kit.clock.now() - start) / WRITE_MS) * text.length));
                    setValue(text.slice(0, n).join(''));
                    if (n >= text.length) {
                        cancelWrite = null;
                        writing = null;
                        done();
                    } else {
                        cancelWrite = kit.clock.after(20, step);
                    }
                };
                cancelWrite = kit.clock.after(20, step);
                return handle;
            },
            // True while a sentence is still being written into the line: a flow ignores further clicks until it is in.
            writing: function () { return writing !== null; },
            cancelPending: function () {
                stopBuffer();
                if (writing) input.clear();
            },
            clear: function () {
                stopWrite();
                cycle = null;
                cursor = -1;
                setValue('');
            },
            focus: function () {
                if (typeof handlers.canFocus === 'function' && handlers.canFocus() === false) return;
                field.focus();
            },
            hint: function (text) { kit.attr(field, 'placeholder', text || null); },
            pending: function (text) {
                pendingText = typeof text === 'string' && text ? text : null;
                showGhost();
            },
            complete: function (list) {
                names = (Array.isArray(list) ? list : []).filter(function (n) { return typeof n === 'string' && n; });
                cycle = null;
            },
            pulse: function (kind) {
                if (!KIND_RE.test(String(kind))) return;
                if (cancelPulse) cancelPulse();
                kit.attr(wrap, 'data-sg-pulse', kind);
                wrap.classList.add('sg-pulse');
                cancelPulse = kit.clock.after(PULSE_MS, function () {
                    cancelPulse = null;
                    kit.attr(wrap, 'data-sg-pulse', null);
                    wrap.classList.remove('sg-pulse');
                });
            },
            // The line is never disabled: a lock only holds Enter back (one press is remembered for BUFFER_MS).
            lock: function (on) {
                locked = !!on;
                kit.attr(wrap, 'data-sg-locked', locked ? '1' : null);
                if (!locked && cancelBuffer) {
                    stopBuffer();
                    doSubmit();
                }
            },
            // The mark of a request that is out (free talk, intent): data-sg-busy and aria-busy on the line, announced once.
            busy: function (on) {
                const next = !!on;
                if (disposed || next === busyOn) return;
                busyOn = next;
                stopBusy();
                kit.attr(wrap, 'data-sg-busy', next ? '1' : null);
                kit.attr(wrap, 'aria-busy', next ? 'true' : null);
                live.textContent = next ? T.p('input.pending') : '';
                if (next) flipBusy();
            },
            history: function () { return history.slice(); },
            dispose: function () {
                if (disposed) return;
                disposed = true;
                stopBusy();
                stopWrite();
                stopBuffer();
                if (cancelPulse) cancelPulse();
                offs.forEach(function (off) { off(); });
                if (wrap.parentNode) wrap.parentNode.removeChild(wrap);
            }
        };
        return input;
    }

    SG.uiInput = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);

/* AuraSaga narrator: turns log lines into speech requests, order, look-ahead, clip cache. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const GIVE_UP_MS = 2500;          // speech must have started this long after the typing ended
    const RETRY_MS = 500;             // one retry after `busy`
    const MAX_FAILED_LINES = 3;       // in a row: the narrator is off until begin()
    const CACHE_CLIPS = 24;
    const CACHE_BYTES = 12 * 1024 * 1024;
    const MAX_PART = 63;
    const MAX_READ = 32;
    const MARKER = /\{(meter|record):([a-z0-9_.]+)\}|\[\[word:([a-z0-9_]+)\.([a-z0-9_]+)\]\]/g;
    // Codes that switch the narrator off with its reason until the next refresh; they do not count as a failed line.
    const OFF_CODES = ['daily_limit', 'narrator_off', 'language', 'not_configured'];

    function hasOwn(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    // A handle that is done at once, with the members of both kinds of handle.
    function doneHandle() {
        return {
            done: function () { return true; },
            onDone: function (fn) { if (typeof fn === 'function') fn(); },
            finish: function () {},
            stop: function () {}
        };
    }

    function validRef(ref) {
        if (!ref || typeof ref !== 'object') return false;
        if (typeof ref.key === 'string' && ref.key && ref.ai === undefined) return true;
        return typeof ref.ai === 'string' && !!ref.ai && ref.key === undefined && Number.isInteger(ref.n) && ref.n >= 0;
    }

    function create(session) {
        const kit = SG.kit;
        const cache = new Map();      // least recently used first
        const lines = new Set();
        const reads = new Set();
        let cacheBytes = 0;
        let pack = null;
        let lang = '';
        let tables = [];
        let epoch = 0;
        let failed = 0;
        let off = false;
        let disposed = false;

        function on() {
            if (disposed || off || !pack || !session || !session.settings || !session.settings.narrator) return false;
            const ai = session.aiClient;
            const st = ai && typeof ai.state === 'function' ? ai.state() : null;
            if (!st || !st.narrator || !st.narrator.available) return false;
            const au = session.audio;
            return !!(au && au.voice && typeof au.live === 'function' && au.live());
        }

        // ---- clip cache ----

        function cacheGet(k) {
            const e = cache.get(k);
            if (!e) return null;
            cache.delete(k);
            cache.set(k, e);
            return e;
        }

        function cachePut(k, e) {
            if (e.bytes > CACHE_BYTES) return;
            const old = cache.get(k);
            if (old) {
                cache.delete(k);
                cacheBytes -= old.bytes;
            }
            cache.set(k, e);
            cacheBytes += e.bytes;
            while (cache.size > CACHE_CLIPS || cacheBytes > CACHE_BYTES) {
                const first = cache.keys().next().value;
                cacheBytes -= cache.get(first).bytes;
                cache.delete(first);
            }
        }

        function cacheClear() {
            cache.clear();
            cacheBytes = 0;
        }

        // ---- what the server needs to know about a key ----

        // The meters, records and learned words whose markers occur in the text of the key.
        function varsOf(key, state) {
            const out = {};
            const text = SG.text && typeof SG.text.lookup === 'function' ? SG.text.lookup(tables, key) : null;
            if (typeof text !== 'string' || !state || typeof state !== 'object') return out;
            const meters = {};
            const records = {};
            const known = [];
            const re = new RegExp(MARKER.source, 'g');
            let m = re.exec(text);
            while (m !== null) {
                if (m[3] !== undefined) {
                    const learned = hasOwn(state.sets, m[3]) && Array.isArray(state.sets[m[3]]) ? state.sets[m[3]] : [];
                    const word = m[3] + '.' + m[4];
                    if (learned.indexOf(m[4]) >= 0 && known.indexOf(word) < 0) known.push(word);
                } else if (m[1] === 'meter') {
                    if (hasOwn(state.meters, m[2]) && Number.isFinite(state.meters[m[2]])) meters[m[2]] = Math.trunc(state.meters[m[2]]);
                } else if (hasOwn(state.records, m[2]) && typeof state.records[m[2]] === 'string') {
                    records[m[2]] = state.records[m[2]];
                }
                m = re.exec(text);
            }
            if (Object.keys(meters).length) out.meters = meters;
            if (Object.keys(records).length) out.records = records;
            if (known.length) out.known = known;
            return out;
        }

        function speakRef(ref, state) {
            if (typeof ref.key === 'string') {
                const vars = ref.vars && typeof ref.vars === 'object' && !state ? ref.vars : varsOf(ref.key, state);
                return { key: ref.key, vars: vars };
            }
            return { ai: ref.ai, n: ref.n };
        }

        function keyOf(line, part) {
            const r = line.ref;
            const what = r.key !== undefined ? r.key + '|' + JSON.stringify(r.vars) : 'ai:' + r.ai + ':' + r.n;
            return [pack ? pack.id : '', lang, what, part].join('|');
        }

        // ---- one line ----

        function check(line) {
            if (!line.over || !line.typed || line.fired) return;
            line.fired = true;
            line.subs.splice(0).forEach(function (fn) { fn(); });
        }

        function cancelTimers(line) {
            if (line.cancelGive) line.cancelGive();
            if (line.cancelRetry) line.cancelRetry();
            line.cancelGive = null;
            line.cancelRetry = null;
        }

        // The speech of a line is over: spoken, failed, given up or stopped.
        function endSpeech(line) {
            if (line.over) return;
            line.over = true;
            cancelTimers(line);
            lines.delete(line);
            const h = line.playing;
            line.playing = null;
            if (h) {
                try { h.stop(); } catch (err) { /* the player is gone */ }
            }
            check(line);
        }

        function failLine(line) {
            failed += 1;
            if (failed >= MAX_FAILED_LINES) off = true;
            endSpeech(line);
        }

        // Starts the give-up clock once the typing is over and nothing plays.
        function arm(line) {
            if (line.over || !line.typed || line.playing || line.cancelGive) return;
            line.cancelGive = kit.clock.after(GIVE_UP_MS, function () {
                line.cancelGive = null;
                if (!line.over && !line.playing) endSpeech(line);
            });
        }

        function playPart(line, entry) {
            const idx = line.next;
            line.next += 1;
            if (line.cancelGive) line.cancelGive();
            line.cancelGive = null;
            failed = 0;
            let h = null;
            try {
                h = session.audio.voice.play(entry.buf.slice(0));
            } catch (err) {
                h = null;
            }
            if (!h || h.done()) {
                endSpeech(line);
                return;
            }
            line.playing = h;
            h.onDone(function () {
                if (line.playing !== h) return;
                line.playing = null;
                pump(line);
                arm(line);
            });
            // The next part is asked for while this one plays (after `playing` is set, so a cached part waits its turn).
            if (idx + 1 < line.parts) request(line, idx + 1);
        }

        function pump(line) {
            if (line.over || line.playing) return;
            const entry = line.ready[line.next];
            if (entry) playPart(line, entry);
            else if (line.parts > 0 && line.next >= line.parts) endSpeech(line);
        }

        function arrive(line, part, entry) {
            if (!line.parts) line.parts = Math.min(MAX_PART + 1, entry.parts);
            line.ready[part] = entry;
            pump(line);
        }

        function onAnswer(line, part, k, ep, retried, res) {
            if (ep !== epoch || disposed) return;
            if (res && res.ok && res.value && res.value.byteLength > 0) {
                const entry = { buf: res.value, parts: res.parts > 0 ? res.parts : 1, bytes: res.value.byteLength };
                cachePut(k, entry);
                if (!line.over) arrive(line, part, entry);
                return;
            }
            if (res && res.ok) {
                endSpeech(line);          // nothing speakable
                return;
            }
            const code = res && typeof res.code === 'string' ? res.code : 'network';
            if (OFF_CODES.indexOf(code) >= 0) {
                if (session.aiClient && typeof session.aiClient.unavailable === 'function') session.aiClient.unavailable('narrator', code);
                endSpeech(line);
                return;
            }
            if (code === 'unknown_text' || code === 'abort') {
                endSpeech(line);
                return;
            }
            if (line.over) return;
            if (code === 'busy' && !retried) {
                line.cancelRetry = kit.clock.after(RETRY_MS, function () {
                    line.cancelRetry = null;
                    if (!line.over && ep === epoch) ask(line, part, k, true);
                });
                return;
            }
            failLine(line);
        }

        function ask(line, part, k, retried) {
            const ep = epoch;
            let p = null;
            try {
                p = session.aiClient.speak(pack, line.ref, part, lang);
            } catch (err) {
                p = null;
            }
            if (!p || typeof p.then !== 'function') {
                onAnswer(line, part, k, ep, retried, { ok: false, code: 'invalid' });
                return;
            }
            p.then(function (res) { onAnswer(line, part, k, ep, retried, res); },
                function () { onAnswer(line, part, k, ep, retried, { ok: false, code: 'network' }); });
        }

        function request(line, part) {
            if (line.over || part > MAX_PART || line.asked[part]) return;
            if (line.parts > 0 && part >= line.parts) return;
            line.asked[part] = true;
            const k = keyOf(line, part);
            const hit = cacheGet(k);
            if (hit) arrive(line, part, hit);
            else ask(line, part, k, false);
        }

        function makeLine(ref, state, typed) {
            const line = {
                ref: speakRef(ref, state), parts: 0, next: 0, ready: {}, asked: {}, playing: null,
                typed: typed, over: false, fired: false, subs: [], cancelGive: null, cancelRetry: null
            };
            lines.add(line);
            return line;
        }

        // `handle` is the typing handle of the line (done(), onDone(fn), finish()); `ref` is { key, vars? } or { ai, n }; `state`
        // is the game state at the time the line is typed (for the variables of a key).
        function wrap(handle, ref, state) {
            if (!handle || typeof handle.done !== 'function' || handle.done() || !validRef(ref) || !on()) return handle;
            const line = makeLine(ref, state, false);
            const out = {
                done: function () { return line.fired; },
                onDone: function (fn) {
                    if (typeof fn !== 'function') return;
                    if (line.fired) fn(); else line.subs.push(fn);
                },
                finish: function () {
                    if (line.fired) return;
                    endSpeech(line);
                    if (!handle.done()) handle.finish();
                    typingEnded(line);
                }
            };
            handle.onDone(function () { typingEnded(line); });
            request(line, 0);
            return out;
        }

        function typingEnded(line) {
            if (line.typed) return;
            line.typed = true;
            if (!line.over) {
                pump(line);
                arm(line);
            }
            check(line);
        }

        // Lines shown without typing (the ending page), spoken one after the other.
        function read(refs, state) {
            const list = (Array.isArray(refs) ? refs : []).filter(validRef).slice(0, MAX_READ);
            if (!list.length || !on()) return doneHandle();
            const subs = [];
            let over = false;
            let current = null;
            const rd = {
                done: function () { return over; },
                onDone: function (fn) {
                    if (typeof fn !== 'function') return;
                    if (over) fn(); else subs.push(fn);
                },
                stop: function () {
                    list.length = 0;
                    const c = current;
                    current = null;
                    if (c) endSpeech(c);
                    end();
                }
            };
            rd.finish = rd.stop;
            function end() {
                if (over) return;
                over = true;
                reads.delete(rd);
                subs.splice(0).forEach(function (fn) { fn(); });
            }
            function next() {
                if (over) return;
                const ref = list.shift();
                if (!ref || !on()) {
                    list.length = 0;
                    end();
                    return;
                }
                const line = makeLine(ref, state, true);
                current = line;
                line.subs.push(function () {
                    if (current !== line) return;
                    current = null;
                    next();
                });
                request(line, 0);
                arm(line);
            }
            reads.add(rd);
            next();
            return rd;
        }

        function stop() {
            Array.from(reads).forEach(function (rd) { rd.stop(); });
            Array.from(lines).forEach(function (line) { endSpeech(line); });
        }

        return {
            // Story start: `pack` and `lang` name the story, `textTables` are the text tables of the shown language
            // (as SG.text.lookup takes them); the clip cache and the failure count start over.
            begin: function (newPack, newLang, textTables) {
                stop();
                epoch += 1;
                cacheClear();
                failed = 0;
                off = false;
                pack = newPack || null;
                lang = typeof newLang === 'string' ? newLang : '';
                tables = textTables || [];
            },
            on: on,
            wrap: wrap,
            read: read,
            stop: stop,
            dispose: function () {
                if (disposed) return;
                stop();
                disposed = true;
                epoch += 1;
                cacheClear();
            }
        };
    }

    SG.narrator = { GIVE_UP_MS: GIVE_UP_MS, RETRY_MS: RETRY_MS, create: create };
})(typeof window !== 'undefined' ? window : globalThis);

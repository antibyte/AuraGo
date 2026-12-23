/* StarTrader sfx-samples: the list of the recorded sounds, and the bank of recorded effects (loading, decoding, choice, memory). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const DIR = 'audio/';
    const LIST = DIR + 'manifest.json';
    const LIST_RETRY_MS = 60000;
    const LIST_TRIES = 3;
    const CAP_BYTES = 16 * 1048576;     // decoded sound kept in memory (32-bit float at the rate of the audio context)
    const PARALLEL = 3;
    const WAIT_MS = 120;                // a file that is here but not decoded may delay its sound by this much, then the recipe plays
    const MAX_BROKEN = 4;               // so many effects that cannot be decoded: the browser does not know the format

    // The order in which the files come in after the first click. WARM is decoded at once: these sounds must not wait.
    const WARM = Object.freeze([
        'buy', 'sell', 'launch', 'engine', 'laser_pulse', 'laser_beam', 'flak', 'plasma', 'railgun', 'ion', 'point_defence', 'missile_launch',
        'mine_drop', 'hull_hit', 'shield_hit', 'explosion_small', 'explosion_large', 'missile_lock', 'alarm_once', 'siren', 'afterburner'
    ]);
    // Sounds that carry a melody or a machine's own pitch are never detuned; everything else varies by a few percent.
    const SPREAD = Object.freeze({
        laser_pulse: 0.03, laser_beam: 0.03, plasma: 0.03, railgun: 0.03, ion: 0.03, flak: 0.03, point_defence: 0.03, missile_launch: 0.03,
        mine_drop: 0.03, hull_hit: 0.03, shield_hit: 0.03, explosion_small: 0.03, explosion_large: 0.03, mining_hit: 0.03, mining_crack: 0.03,
        afterburner: 0.02, dock_clamp: 0.02, launch: 0.02, dice_roll: 0.02, deal: 0.01
    });
    // hold: [from, to, blend] in seconds: the stretch that repeats while a sound is held, blended into itself at its end.
    // shot: a long recording that is played once is faded out after so many seconds.
    const SHAPE = Object.freeze({
        engine: Object.freeze({ hold: Object.freeze([0.45, 7.2, 0.35]) }),
        mining_laser: Object.freeze({ hold: Object.freeze([0.7, 2.85, 0.35]), shot: 0.9 })
    });

    // ---- the list, one for the whole page ----

    let listP = null, listAt = -1e9, listTries = 0;

    function now() { return root.performance && root.performance.now ? root.performance.now() : 0; }

    function validList(m) {
        const box = (o) => !!o && typeof o === 'object';
        return box(m) && m.version === 1 && box(m.music) && box(m.stings) && box(m.sfx);
    }

    // Resolves to the list, or to null when it cannot be had. A failure is remembered: it is asked for again a minute later at the earliest.
    function manifest() {
        if (listP) return listP;
        if (!ST.models || typeof ST.models.bytes !== 'function') return Promise.resolve(null);
        if (listTries >= LIST_TRIES || (listTries > 0 && now() - listAt < LIST_RETRY_MS)) return Promise.resolve(null);
        listTries++;
        listAt = now();
        listP = ST.models.bytes(LIST).then((buf) => {
            const m = JSON.parse(new root.TextDecoder().decode(buf));
            if (!validList(m)) throw new Error('bad audio list');
            listTries = 0;
            return m;
        }).catch(() => { listP = null; return null; });
        return listP;
    }

    function playable() {
        if (typeof root.Audio !== 'function') return false;
        try { return new root.Audio().canPlayType('audio/ogg; codecs="vorbis"') !== ''; } catch (e) { return false; }
    }

    // ---- decoded sound ----

    // Makes the stretch [from, to) repeat without a seam: its last moments turn into what stands before its beginning.
    function blendHold(buffer, hold) {
        const sr = buffer.sampleRate;
        const a = Math.round(hold[0] * sr), n = Math.round(hold[2] * sr);
        const b = Math.min(Math.round(hold[1] * sr), buffer.length);
        if (a < n || b - a < 2 * n) return null;
        for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
            const d = buffer.getChannelData(ch);
            const lead = d.slice(a - n, a);
            for (let i = 0; i < n; i++) {
                const x = (i / n) * Math.PI / 2;
                d[b - n + i] = d[b - n + i] * Math.cos(x) + lead[i] * Math.sin(x);
            }
        }
        return [a / sr, b / sr];
    }

    // The bank belongs to one audio context. Nothing in it throws: what is not there yet, or never comes, is simply not offered.
    function create(ctx) {
        const rows = {};                // name -> { name, files, gain, raw, bufs, hold, state, last, used, pins, waiters }
        const queue = [];
        let running = 0, bytes = 0, clock = 0, broken = 0, came = false, off = false, disposed = false;
        const control = typeof root.AbortController === 'function' ? new root.AbortController() : null;
        const timers = new Set();

        function pump() {
            while (!disposed && !off && running < PARALLEL && queue.length) {
                const job = queue.shift();
                running++;
                job().then(() => { running--; pump(); });
            }
        }

        // One request per file for the life of the bank: a file that did not come is left out and never asked for again.
        function fetchRow(row, urgent) {
            if (row.raw) return row.raw;
            const signal = control ? control.signal : undefined;
            const jobs = row.files.map((file) => new Promise((resolve) => {
                const job = () => ST.models.bytes(DIR + file, signal).then(resolve, () => resolve(null));
                if (urgent) queue.unshift(job); else queue.push(job);
            }));
            row.raw = Promise.all(jobs).then((list) => {
                row.here = list.filter(Boolean);
                if (row.here.length) came = true;
                else {
                    row.state = 'failed';
                    // nothing at all comes: the rest is not asked for
                    if (!came && !disposed && ++broken >= MAX_BROKEN) off = true;
                }
                return row.here;
            });
            pump();
            return row.raw;
        }

        // The oldest decoded effects make room. What is being held (a running loop) stays.
        function trim(keep) {
            while (bytes > CAP_BYTES) {
                let old = null;
                Object.keys(rows).forEach((n) => {
                    const r = rows[n];
                    if (r.bufs && r !== keep && r.pins === 0 && (!old || r.used < old.used)) old = r;
                });
                if (!old) return;
                bytes -= old.size;
                old.bufs = null;
                old.hold = null;
                old.state = 'idle';
            }
        }

        // decodeAudioData takes its buffer away, so it always gets a copy: the small file stays for the next time.
        function decode(row, urgent) {
            if (row.job) return row.job;
            row.state = 'loading';
            row.job = fetchRow(row, urgent).then((list) => Promise.all(list.map((raw) => ctx.decodeAudioData(raw.slice(0)).catch(() => null)))).then((bufs) => {
                row.job = null;
                if (disposed) return null;
                const good = bufs.filter(Boolean);
                if (!good.length) {
                    row.state = 'failed';
                    if (row.here && row.here.length && ++broken >= MAX_BROKEN) off = true;
                    return null;
                }
                row.bufs = good;
                row.size = good.reduce((sum, b) => sum + b.length * b.numberOfChannels * 4, 0);
                const shape = SHAPE[row.name];
                row.hold = shape && shape.hold ? blendHold(good[0], shape.hold) : null;
                row.state = 'ready';
                row.used = ++clock;
                bytes += row.size;
                trim(row);
                return row;
            }).catch(() => { row.job = null; row.state = 'failed'; return null; });
            return row.job;
        }

        const listed = manifest().then((m) => {
            if (!m || disposed) return;
            Object.keys(m.sfx).forEach((name) => {
                const src = m.sfx[name];
                if (!src || !Array.isArray(src.files) || !src.files.length) return;
                const db = Number(src.gainDb);
                rows[name] = {
                    name: name, files: src.files.filter((f) => typeof f === 'string').slice(0, 4), gain: Math.pow(10, (Number.isFinite(db) ? db : 0) / 20),
                    raw: null, here: null, bufs: null, hold: null, size: 0, state: 'idle', last: -1, used: 0, pins: 0, job: null
                };
            });
            WARM.forEach((name) => { if (rows[name]) decode(rows[name], false); });
            Object.keys(rows).forEach((name) => { if (WARM.indexOf(name) < 0) fetchRow(rows[name], false); });
        });

        // One of the takes, never the one before it (a single take can only repeat).
        function choose(row) {
            const n = row.bufs.length;
            let i = 0;
            if (n > 1) {
                i = Math.floor(Math.random() * (row.last < 0 ? n : n - 1));
                if (row.last >= 0 && i >= row.last) i++;
            }
            row.last = i;
            row.used = ++clock;
            const spread = SPREAD[row.name] || 0;
            const shape = SHAPE[row.name];
            return {
                buffer: row.bufs[i], gain: row.gain, rate: spread ? 1 - spread + Math.random() * 2 * spread : 1,
                shot: shape && shape.shot ? shape.shot : 0
            };
        }

        // What plays now under this name: { buffer, gain, rate, shot }; { wait } when the file is here and only has to be decoded (the
        // promise gives the same object or null within WAIT_MS); null when the recipe has to do it. A missing file is asked for once.
        function take(name) {
            const row = disposed || off ? null : rows[name];
            if (!row || row.state === 'failed') return null;
            if (row.bufs) return choose(row);
            const near = !!(row.here && row.here.length);
            const job = decode(row, true);
            if (!near) return null;
            return {
                wait: new Promise((resolve) => {
                    const id = root.setTimeout(() => { timers.delete(id); resolve(null); }, WAIT_MS);
                    timers.add(id);
                    job.then((r) => {
                        root.clearTimeout(id);
                        timers.delete(id);
                        resolve(r && r.bufs ? choose(r) : null);
                    });
                })
            };
        }

        // The recording behind a held sound: { buffer, gain, from, to } or a promise of it (null when there is none). It stays in memory
        // until letGo(name).
        function hold(name) {
            const row = disposed || off ? null : rows[name];
            if (!row || row.state === 'failed') return null;
            row.pins++;
            const give = () => {
                if (disposed || !row.bufs || !row.hold) return null;
                row.used = ++clock;
                return { buffer: row.bufs[0], gain: row.gain, from: row.hold[0], to: row.hold[1] };
            };
            return row.bufs ? give() : decode(row, true).then(give);
        }

        function letGo(name) {
            const row = rows[name];
            if (row && row.pins > 0) row.pins--;
        }

        function stats() {
            const names = Object.keys(rows);
            const at = (state) => names.filter((n) => rows[n].state === state);
            return {
                listed: names.length, ready: at('ready'), failed: at('failed'), here: names.filter((n) => rows[n].here && rows[n].here.length).length,
                bytes: bytes, waiting: queue.length + running, off: off
            };
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            if (control) control.abort();
            timers.forEach((id) => root.clearTimeout(id));
            timers.clear();
            queue.length = 0;
            Object.keys(rows).forEach((n) => { delete rows[n]; });
            bytes = 0;
        }

        return { take: take, hold: hold, letGo: letGo, listed: listed, stats: stats, dispose: dispose };
    }

    // A bank only where it can work: a real audio context, a browser that plays the format, and a loader.
    function open(ctx) {
        if (!ctx || typeof ctx.decodeAudioData !== 'function' || !ST.models || typeof ST.models.bytes !== 'function' || !playable()) return null;
        return create(ctx);
    }

    ST.sfxSamples = { manifest: manifest, playable: playable, open: open, CAP_BYTES: CAP_BYTES, WAIT_MS: WAIT_MS };
}(typeof window !== 'undefined' ? window : globalThis));

/* StarTrader music-recorded: recorded music with crossfades; the synthesised music stays as the second choice. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const DIR = 'audio/';
    const PORTS = Object.freeze({ core: 'port-core', frontier: 'port-frontier', pirate: 'port-pirate' });
    const TRACKS = Object.freeze({
        title: 'title', win: 'title', loss: 'title', cruise: 'cruise', approach: 'cruise', travel: 'cruise', victory: 'cruise',
        deep_space: 'deep-space', tension: 'tension', combat: 'combat', combat_heavy: 'boss', hyper: 'hyper'
    });
    const STINGS = Object.freeze({ win: 'win', loss: 'loss', victory: 'win' });
    // What is likely to be wanted after a track. It is loaded while the track plays, so that a change does not have to wait.
    const NEXT = Object.freeze({
        title: [], 'port-core': ['cruise'], 'port-frontier': ['cruise'], 'port-pirate': ['cruise'], cruise: ['tension', 'combat'],
        'deep-space': ['tension', 'combat'], tension: ['combat', 'cruise'], combat: ['boss', 'cruise'], boss: ['combat', 'cruise'], hyper: ['cruise']
    });
    const FIGHT = Object.freeze(['tension', 'combat', 'boss']);
    const RANK = Object.freeze({ cruise: 0, tension: 1, combat: 2, combat_heavy: 3 });
    const AT_ONCE = Object.freeze(['title', 'win', 'loss', 'hyper']);

    const SEAM = 2.5;               // seconds of the crossfade from the end of a track into its own middle
    const LISTEN = 16;              // seconds before the seam: the sound around both of its ends is looked up in the file
    const PREPARE = 4;              // the second deck is made ready
    const LEAD = 1.2;               // and runs silently for so long before it is heard, to be lined up with the first
    const EARLY = 0.12;             // it starts this much too early; the delay of its deck takes the rest away exactly
    const LAG = 0.08, LAG_MAX = 0.5;
    const WINDOW = 8192;            // samples of the running sound that are compared with the file
    const SEARCH_S = 0.07;          // the clock of an audio element is wrong by up to so much
    const STING_TAIL = 2.6;         // the calm track comes in under the last seconds of a sting
    const LIFT = Object.freeze({ 'sting-win': Object.freeze([2, 4.3]) });   // begins softly: twice as loud at first, then down to its own level
    const KEEP_TRACKS = 3;
    const RESUME_FIGHT_S = 45;      // a fight that flares up again goes on in its music; a later one starts it anew
    const SLOW_MS = 8000;           // a track that is not here after this time is played by the synthesiser until it is
    const HUSH_S = 0.03;
    const RETRY_MS = 60000, MAX_TRIES = 3, MAX_BROKEN = 3;
    const STEPS = 32;

    function clamp(v, lo, hi) {
        const n = Number(v);
        if (!Number.isFinite(n)) return lo;
        return n < lo ? lo : (n > hi ? hi : n);
    }

    // The track and the sting of a situation. A map opened in flight has no port: it leaves the music of the flight alone.
    function choose(name, params, playing) {
        if (typeof name !== 'string') return null;
        if (name.indexOf('port_') === 0) {
            const own = { port_core: 'core', port_frontier: 'frontier', port_pirate: 'pirate' }[name];
            const port = own || (params && params.port);
            if (Object.prototype.hasOwnProperty.call(PORTS, port)) return { track: PORTS[port], sting: null };
            if (name === 'port_map') return { track: playing === 'deep-space' ? playing : 'cruise', sting: null };
            return { track: PORTS.frontier, sting: null };
        }
        if (!Object.prototype.hasOwnProperty.call(TRACKS, name)) return null;
        return { track: TRACKS[name], sting: STINGS[name] || null };
    }

    // Seconds of the crossfade between two tracks.
    function fadeOf(from, to) {
        if (to === 'combat' || to === 'boss') return 0.6;
        if (to === 'hyper') return 0.4;
        if (FIGHT.indexOf(from) >= 0 && FIGHT.indexOf(to) < 0) return 3;
        return 1.5;
    }

    // The equal-power law: the squares of a deck coming in and one going out add up to one at every moment.
    function gainAt(env, t) {
        const x = env.t1 > env.t0 ? clamp((t - env.t0) / (env.t1 - env.t0), 0, 1) : (t >= env.t1 ? 1 : 0);
        const a = Math.asin(clamp(env.from, 0, 1)), b = Math.asin(clamp(env.to, 0, 1));
        return Math.sin(a + (b - a) * x);
    }

    // Where in ref (sound out of the file) does the window win stand? at: the expected sample, reach: how far off it may be.
    // First on every fourth sample, then exactly. Returns the sample, or -1 when the sound is not there.
    function locate(win, ref, at, reach) {
        const n = win.length;
        const lo = Math.max(0, Math.round(at - reach)), hi = Math.min(ref.length - n, Math.round(at + reach));
        if (hi < lo) return -1;
        const score = (off, step) => {
            let ab = 0, aa = 0, bb = 0;
            for (let i = 0; i + 3 < n; i += step) {
                const j = off + i;
                const a = step === 4 ? win[i] + win[i + 1] + win[i + 2] + win[i + 3] : win[i];
                const b = step === 4 ? ref[j] + ref[j + 1] + ref[j + 2] + ref[j + 3] : ref[j];
                ab += a * b;
                aa += a * a;
                bb += b * b;
            }
            return aa > 1e-9 && bb > 1e-9 ? ab / Math.sqrt(aa * bb) : 0;
        };
        let best = -1, top = 0;
        for (let off = lo; off <= hi; off += 2) {
            const s = score(off, 4);
            if (s > top) { top = s; best = off; }
        }
        if (best < 0) return -1;
        const mid = best;
        top = 0;
        for (let off = Math.max(lo, mid - 3); off <= Math.min(hi, mid + 3); off++) {
            const s = score(off, 1);
            if (s > top) { top = s; best = off; }
        }
        return top > 0.9 ? best : -1;
    }

    function defaultTimers() {
        return {
            setTimeout: (fn, ms) => root.setTimeout(fn, ms),
            clearTimeout: (id) => root.clearTimeout(id),
            now: () => (root.performance && root.performance.now ? root.performance.now() : Date.now())
        };
    }

    function create(opts) {
        const o = opts || {};
        const timers = Object.assign(defaultTimers(), o.timers || {});
        const control = typeof root.AbortController === 'function' ? new root.AbortController() : null;
        let volume = clamp(o.volume === undefined ? 0.6 : o.volume, 0, 1);
        let muted = o.muted === true;
        let mode = typeof o.mode === 'function' && o.mode() === 'synth' ? 'synth' : 'recorded';
        let situation = null, params = null, plan = null, scheduled = null;
        let suspended = false, disposed = false, blocked = false, gestured = false, opening = false, dead = false;
        let ctx = null, out = null, list = null, listAsked = false;
        let cur = null, coming = null, sting = null, stingDone = true;      // decks: the one heard, the one about to start, the sting
        let held = null;                                                    // where the music stopped when it went silent
        let synth = null, slowFor = null, shown = 'off', lastTrack = null, broken = 0;
        const decks = [];
        const files = new Map();        // key -> { blob, at, tries, hard, loading }
        const places = {};              // track -> { at, when }
        const ends = {};                // track -> the sound just before both ends of its seam: { out, outAt, in, inAt } or null
        const t = {};

        function level() { return muted ? 0 : volume * volume * 0.85; }
        function quiet() { return suspended || level() <= 0; }

        function clear(name) {
            if (t[name] !== undefined && t[name] !== null) timers.clearTimeout(t[name]);
            t[name] = null;
        }
        function later(name, fn, ms) {
            clear(name);
            t[name] = timers.setTimeout(() => { t[name] = null; if (!disposed) fn(); }, ms);
        }

        // ---- what the outside sees ----

        function stateName() {
            if (disposed) return 'off';
            if (suspended) return 'suspended';
            if (level() <= 0 || !situation) return 'off';
            if (synth) return synth.state().state;
            if (blocked) return 'blocked';
            if (cur || (sting && sting.phase === 'on')) return 'playing';
            return dead && !ST.music ? 'unavailable' : 'loading';
        }

        function snapshot() {
            const now = ctx ? ctx.currentTime : 0;
            return {
                state: stateName(), situation: situation, target: plan ? plan.track : null, mode: mode, player: synth ? 'synth' : 'recorded',
                volume: volume, muted: muted, frame: synth ? synth.state().frame : false, failures: broken,
                decks: decks.filter((d) => d.key).map((d) => ({ key: d.key, phase: d.phase, gain: Math.round(gainAt(d.env, now) * 1000) / 1000, at: d.el.currentTime, lag: d.lag, exact: !!d.exact })),
                files: Array.from(files.keys()).filter((k) => files.get(k).blob),
                urls: decks.filter((d) => d.url).length, timers: Object.keys(t).filter((k) => t[k] !== null)
            };
        }

        function report() {
            const next = stateName();
            if (next === shown) return;
            shown = next;
            if (typeof o.onChange !== 'function') return;
            try { o.onChange(snapshot()); } catch (e) { /* a listener must not break the music */ }
        }

        // ---- files: the running track, the likely next ones and the last one stay in memory ----

        function rowOf(key) {
            if (!list) return null;
            const row = key.indexOf('sting-') === 0 ? list.stings[key.slice(6)] : list.music[key];
            return row && typeof row.file === 'string' ? row : null;
        }

        function usable(key) {
            const f = files.get(key);
            if (!f || f.blob || f.loading) return true;
            return !f.hard && f.tries < MAX_TRIES && timers.now() - f.at >= RETRY_MS * f.tries;
        }

        function failed(key, hard) {
            const f = files.get(key) || { tries: 0 };
            f.blob = null;
            f.loading = false;
            f.hard = f.hard || hard;
            f.tries = (f.tries || 0) + 1;
            f.at = timers.now();
            files.set(key, f);
            // several tracks that cannot be played at all: the session stays with the synthesiser and asks for nothing more
            if (hard && ++broken >= MAX_BROKEN) dead = true;
        }

        function fetchFile(key) {
            const row = rowOf(key);
            const old = files.get(key);
            if (!row || (old && (old.blob || old.loading)) || !usable(key)) return;
            const f = old || { blob: null, at: 0, tries: 0, hard: false, loading: false };
            f.loading = true;
            files.set(key, f);
            ST.models.bytes(DIR + row.file, control ? control.signal : undefined).then((buf) => {
                if (disposed) return;
                f.loading = false;
                f.blob = new root.Blob([buf], { type: 'audio/ogg' });
                if (slowFor === key) slowFor = null;
                apply();
            }, (e) => {
                if (disposed) return;
                failed(key, /asset 4\d\d/.test(String(e && e.message)));
                apply();
            });
        }

        function prune() {
            if (!plan) return;
            const wanted = [plan.track, cur ? cur.key : null].concat(NEXT[plan.track] || [], [lastTrack]).filter((k, i, all) => k && all.indexOf(k) === i).slice(0, KEEP_TRACKS);
            files.forEach((f, key) => {
                if (key.indexOf('sting-') === 0 || !f.blob || wanted.indexOf(key) >= 0 || decks.some((d) => d.key === key)) return;
                files.delete(key);
            });
        }

        function ahead() {
            if (quiet() || synth || !plan) return;
            prune();
            (NEXT[plan.track] || []).forEach(fetchFile);
            if (FIGHT.indexOf(plan.track) >= 0) { fetchFile('sting-win'); fetchFile('sting-loss'); }
        }

        // ---- decks: an audio element, a delay that lines it up, its gain ----

        function newDeck() {
            const el = new root.Audio();
            el.preload = 'auto';
            const d = { el: el, src: ctx.createMediaElementSource(el), delay: ctx.createDelay(LAG_MAX), gain: ctx.createGain(), ear: ctx.createAnalyser(), key: null, phase: 'idle', url: null, env: null };
            d.gain.gain.value = 0;
            d.ear.fftSize = WINDOW;
            d.src.connect(d.ear);
            d.src.connect(d.delay);
            d.delay.connect(d.gain);
            d.gain.connect(out);
            el.addEventListener('ended', () => ended(d));
            // the media keys of a keyboard can move the running track: the seam is worked out again
            el.addEventListener('seeked', () => { if (d === cur && !disposed) arm(); });
            el.addEventListener('error', () => {
                if (!d.key || disposed) return;
                const key = d.key;
                release(d);
                failed(key, true);
                apply();
            });
            decks.push(d);
            return d;
        }

        // A silent deck that stands at the given second of a file.
        function cue(key, at) {
            const row = rowOf(key), f = files.get(key);
            let d = decks.find((x) => x.phase === 'idle');
            if (!d && decks.length >= 5) {
                d = decks.filter((x) => x.phase === 'leaving').sort((a, b) => gainAt(a.env, ctx.currentTime) - gainAt(b.env, ctx.currentTime))[0];
                if (d) release(d);
            }
            d = d || newDeck();
            d.key = key;
            d.row = row;
            d.level = Math.pow(10, clamp(row.gainDb, -40, 12) / 20);
            d.phase = 'cue';
            d.from = at;
            d.mate = null;
            d.ready = false;
            d.exact = false;
            d.lift = null;
            d.env = { from: 0, to: 0, t0: 0, t1: 0 };
            setLag(d, LAG);
            d.gain.gain.cancelScheduledValues(0);
            d.gain.gain.setValueAtTime(0, ctx.currentTime);
            d.url = root.URL.createObjectURL(f.blob);
            d.el.src = d.url;
            if (at > 0) {
                const url = d.url;
                const seek = () => { if (d.url === url && Math.abs(d.el.currentTime - at) > 0.05) d.el.currentTime = at; };
                try { d.el.currentTime = at; } catch (e) { /* not before the file is known */ }
                if (d.el.readyState < 1) d.el.addEventListener('loadedmetadata', seek, { once: true });
            }
            return d;
        }

        // In whole samples: a delay between two samples would dull the sound.
        function setLag(d, lag) {
            d.lag = Math.round(lag * ctx.sampleRate) / ctx.sampleRate;
            d.delay.delayTime.cancelScheduledValues(0);
            d.delay.delayTime.setValueAtTime(d.lag, ctx.currentTime);
        }

        // The second of the file that is heard now.
        function placeOf(d) { return d.el.currentTime - d.lag; }

        function remember(d) {
            if (d.key && d.phase !== 'cue' && d.key.indexOf('sting-') !== 0) places[d.key] = { at: Math.max(0, placeOf(d)), when: timers.now() };
        }

        function release(d) {
            if (d.mate) { release(d.mate); d.mate = null; }
            if (d === cur) cur = null;
            if (d === coming) coming = null;
            if (d === sting) sting = null;
            d.key = null;
            d.phase = 'idle';
            d.el.pause();
            d.el.removeAttribute('src');
            d.el.load();
            if (d.url) root.URL.revokeObjectURL(d.url);
            d.url = null;
            d.gain.gain.cancelScheduledValues(0);
            d.gain.gain.setValueAtTime(0, ctx.currentTime);
        }

        // The level of a deck at a moment, without its fade.
        function levelAt(d, at) {
            if (!d.lift) return d.level;
            return d.level * (1 + (d.lift[0] - 1) * (1 - clamp((at - d.liftAt) / d.lift[1], 0, 1)));
        }

        // Drawn as short straight lines on the clock of the audio context: a busy page cannot make a fade stutter.
        function ramp(d, to, seconds, at) {
            const now = ctx.currentTime, t0 = Math.max(at || 0, now), p = d.gain.gain;
            const env = { from: gainAt(d.env, now), to: to, t0: t0, t1: t0 + Math.max(0.005, seconds) };
            d.env = env;
            p.cancelScheduledValues(now);
            p.setValueAtTime(env.from * levelAt(d, now), now);
            if (t0 > now) p.setValueAtTime(env.from * levelAt(d, t0), t0);
            for (let i = 1; i <= STEPS; i++) {
                const at1 = t0 + (env.t1 - t0) * i / STEPS;
                p.linearRampToValueAtTime(gainAt(env, at1) * levelAt(d, at1), at1);
            }
            if (to > 0 && d.lift && d.liftAt + d.lift[1] > env.t1) p.linearRampToValueAtTime(to * d.level, d.liftAt + d.lift[1]);
        }

        function leave(d, seconds) {
            if (d.mate) { release(d.mate); d.mate = null; }
            if (d === cur) cur = null;
            if (d === sting) sting = null;
            if (d.phase === 'cue' || d.phase === 'start' || d.phase === 'roll') { release(d); return; }
            const until = ctx.currentTime + seconds + 0.05;
            if (d.phase === 'leaving' && d.until <= until) return;
            if (d.phase === 'on') remember(d);
            d.phase = 'leaving';
            d.until = until;
            ramp(d, 0, seconds);
        }

        function leaveAll(seconds, except) {
            decks.forEach((d) => { if (d.key && d !== except && !d.tail) leave(d, seconds); });
        }

        function startPlace(key) {
            if (held && held.key === key) return held.at;
            const p = places[key], row = rowOf(key);
            if (!p || key === 'title' || key === 'hyper') return 0;
            if (FIGHT.indexOf(key) >= 0 && timers.now() - p.when > RESUME_FIGHT_S * 1000) return 0;
            return p.at > row.loopAt - 6 ? row.loopFrom : p.at;
        }

        // Starts a cued deck. then() runs when it really sounds: only then do the others make room.
        function begin(d, then) {
            d.phase = 'start';
            coming = d;
            const key = d.key, url = d.url;
            const p = d.el.play();
            (p && typeof p.then === 'function' ? p : Promise.resolve()).then(() => {
                if (disposed || d.url !== url || d.phase !== 'start') return;
                coming = null;
                d.phase = 'on';
                then();
                clear('slow');
                arm();
                report();
            }, (e) => {
                if (disposed || d.url !== url || d.phase !== 'start') return;
                release(d);
                const name = e && e.name;
                if (name === 'NotAllowedError') blocked = true;
                else if (name !== 'AbortError') failed(key, true);
                if (name === 'AbortError') return;
                report();
                if (!blocked) apply();
            });
        }

        // The wanted track comes in and everything else goes out. A track that is still fading out turns round where it is.
        function bring(key, under) {
            const now = ctx.currentTime;
            const from = cur ? cur.key : (decks.find((d) => d.phase === 'leaving') || { key: null }).key;
            const busy = decks.some((d) => (d.phase === 'on' || d.phase === 'leaving') && !d.tail);
            const fade = under || fadeOf(from, key);
            const enter = (d) => {
                if (cur && cur !== d) lastTrack = cur.key;
                leaveAll(fade, d);
                cur = d;
                d.phase = 'on';
                held = null;
                ramp(d, 1, under || busy ? fade : (d.from > 0 ? 0.6 : 0.06));
                later('ahead', ahead, 700);
            };
            const old = decks.filter((d) => d.key === key && d.phase === 'leaving' && !d.el.paused).sort((a, b) => gainAt(b.env, now) - gainAt(a.env, now))[0];
            if (old) {
                enter(old);
                arm();
                report();
                return;
            }
            if (coming) release(coming);
            const d = cue(key, startPlace(key));
            begin(d, () => enter(d));
        }

        function playSting(key) {
            if (coming) release(coming);
            const d = cue(key, 0);
            begin(d, () => {
                leaveAll(0.5, d);
                sting = d;
                stingDone = true;
                d.lift = LIFT[key] || null;
                d.liftAt = ctx.currentTime;
                ramp(d, 1, 0.01);
            });
        }

        // ---- the seam: a track goes on in its own middle, heard from a second deck that was lined up with the first in silence ----

        // The clock of an audio element is not exact enough: two drums twenty milliseconds apart are heard as two. So the file is decoded
        // once, two seconds of it are kept, and both decks are looked up in them. Without this the clocks have to do.
        function learnEnds(d) {
            const key = d.key, row = d.row, f = files.get(key);
            if (ends[key] !== undefined || !f || !f.blob || typeof ctx.decodeAudioData !== 'function' || typeof f.blob.arrayBuffer !== 'function') return;
            ends[key] = null;
            f.blob.arrayBuffer().then((raw) => (ctx && !disposed ? ctx.decodeAudioData(raw) : null)).then((b) => {
                if (!b || disposed) return;
                const piece = (from, to) => {
                    const i = Math.max(0, Math.round(from * b.sampleRate)), j = Math.min(b.length, Math.round(to * b.sampleRate));
                    const mono = new Float32Array(Math.max(0, j - i));
                    for (let ch = 0; ch < b.numberOfChannels; ch++) {
                        const part = b.getChannelData(ch);
                        for (let k = 0; k < mono.length; k++) mono[k] += part[i + k];
                    }
                    return { at: i, data: mono };
                };
                const a = piece(row.loopAt - 1.3, row.loopAt + 0.2), c = piece(row.loopFrom - LEAD - 0.1, row.loopFrom + 0.4);
                ends[key] = { out: a.data, outAt: a.at, in: c.data, inAt: c.at };
            }).catch(() => null);
        }

        // The samples both decks have reached, heard at one and the same moment, or null.
        function listenTo(d, m) {
            const e = ends[d.key], sr = ctx.sampleRate;
            if (!e) return null;
            const a = new Float32Array(WINDOW), b = new Float32Array(WINDOW), again = new Float32Array(WINDOW);
            for (let i = 0; i < 4; i++) {
                d.ear.getFloatTimeDomainData(a);
                m.ear.getFloatTimeDomainData(b);
                d.ear.getFloatTimeDomainData(again);
                if (a[0] !== again[0] || a[WINDOW - 1] !== again[WINDOW - 1]) continue;
                const pa = locate(a, e.out, d.el.currentTime * sr - WINDOW - e.outAt, SEARCH_S * sr);
                const pb = pa < 0 ? -1 : locate(b, e.in, m.el.currentTime * sr - WINDOW - e.inAt, SEARCH_S * sr);
                return pb < 0 ? null : { a: (pa + e.outAt + WINDOW) / sr, b: (pb + e.inAt + WINDOW) / sr };
            }
            return null;
        }

        function seam(d, now) {
            const row = d.row, left = row.loopAt - placeOf(d);
            if (!(row.loopAt > row.loopFrom) || left > LISTEN) return;
            learnEnds(d);
            if (left > PREPARE) return;
            if (!d.mate) {
                const late = Math.max(0, -left);
                d.mate = cue(d.key, Math.max(0, row.loopFrom + late - (late ? 0 : LEAD)));
            }
            const m = d.mate;
            if (m.phase === 'cue') {
                if (left - (row.loopFrom - m.from) - EARLY > 0.004) return;
                m.phase = 'roll';
                const p = m.el.play();
                if (p && p.catch) p.catch(() => { /* the end of the first deck starts it again */ });
                return;
            }
            if (!m.el.paused && !m.el.seeking && m.el.currentTime - m.from > 0.05) {
                const lag = m.el.currentTime - row.loopFrom - (placeOf(d) - row.loopAt);
                if (lag < 0.002 || lag > LAG_MAX - 0.01) {
                    m.from = m.el.currentTime - lag + 0.15;
                    m.el.currentTime = m.from;
                } else {
                    // until the file has been heard, the clocks tell; what was heard is exact and stays
                    if (!m.exact) {
                        const run = m.el.currentTime - m.from > WINDOW / ctx.sampleRate + 0.03 ? listenTo(d, m) : null;
                        const true1 = run ? run.b - row.loopFrom - (run.a - d.lag - row.loopAt) : lag;
                        if (true1 > 0 && true1 < LAG_MAX) setLag(m, true1);
                        m.exact = !!run;
                    }
                    m.ready = m.exact || !ends[d.key] || left < 0.1;
                }
            }
            if (!m.ready || left > 0.3) return;
            const at = now + Math.max(0, left);
            const fade = clamp(row.seconds - 0.08 - Math.max(placeOf(d), row.loopAt), 0.05, SEAM);
            d.mate = null;
            ramp(d, 0, fade, at);
            ramp(m, 1, fade, at);
            d.phase = 'leaving';
            d.until = at + fade + LAG_MAX;
            m.phase = 'on';
            cur = m;
        }

        // A deck reached the end of its file. The seam is long over then, except when the page stood still for seconds.
        function ended(d) {
            if (disposed || !d.key) return;
            if (d !== cur) {
                if (d.phase === 'leaving' || d === sting) { release(d); apply(); }
                return;
            }
            if (d.mate) { release(d.mate); d.mate = null; }
            ramp(d, 0, 0.005);
            d.el.currentTime = d.row.loopFrom;
            const p = d.el.play();
            if (p && p.catch) p.catch(() => { /* the next change of situation tries again */ });
            ramp(d, 1, 0.08, ctx.currentTime + 0.02);
            arm();
        }

        function pulse() {
            if (!ctx || quiet()) return;
            const now = ctx.currentTime;
            decks.forEach((d) => { if (d.phase === 'leaving' && now >= d.until) release(d); });
            if (sting && sting.phase === 'on' && plan) {
                const left = (sting.el.duration || 9) - sting.el.currentTime;
                if (left <= STING_TAIL) {
                    const tail = sting;
                    sting = null;
                    tail.phase = 'leaving';
                    tail.tail = true;
                    tail.until = now + Math.max(0, left) + 0.2;
                    apply();
                }
            } else if (cur && cur.phase === 'on') seam(cur, now);
            decks.forEach((d) => { if (!d.key) d.tail = false; });
            prune();
            arm();
        }

        // One timer for all of it, set to the next moment that needs a look. Nothing runs between those moments.
        function arm() {
            if (!ctx || quiet()) { clear('pulse'); return; }
            const now = ctx.currentTime;
            let wait = Infinity;
            decks.forEach((d) => { if (d.phase === 'leaving') wait = Math.min(wait, d.until - now); });
            if (sting && sting.phase === 'on') wait = Math.min(wait, (sting.el.duration || 9) - sting.el.currentTime - STING_TAIL);
            if (cur && cur.phase === 'on') {
                const left = cur.row.loopAt - placeOf(cur), m = cur.mate;
                if (cur.el.paused) wait = Math.min(wait, 1);
                else if (!m) wait = Math.min(wait, left - (left > LISTEN ? LISTEN : PREPARE));
                else if (m.phase === 'cue') wait = Math.min(wait, left - (cur.row.loopFrom - m.from) - EARLY);
                else wait = Math.min(wait, 0.02);
            }
            if (wait < Infinity) later('pulse', pulse, clamp(wait * 1000, 4, 20000)); else clear('pulse');
        }

        // ---- the audio context: made only when the browser lets it sound ----

        function openCtx() {
            if (ctx) return true;
            const AC = root.AudioContext || root.webkitAudioContext;
            if (!AC) return false;
            try {
                ctx = new AC({ latencyHint: 'playback' });
                out = ctx.createGain();
                out.gain.value = level();
                out.connect(ctx.destination);
            } catch (e) {
                ctx = null;
                return false;
            }
            const made = ctx;
            if (typeof made.addEventListener === 'function') {
                made.addEventListener('statechange', () => {
                    if (disposed || quiet() || opening || made.state === 'closed') return;
                    // a busy computer opens its sound device late: go on as soon as it is there
                    if (made.state === 'running') {
                        if (blocked) { blocked = false; apply(); report(); }
                        return;
                    }
                    // the system took the sound away (a call, another app): the next click brings it back
                    if (!cur) return;
                    blocked = true;
                    report();
                });
            }
            return true;
        }

        function allowed() {
            const ua = root.navigator && root.navigator.userActivation;
            return gestured || !!(ua && ua.hasBeenActive);
        }

        // Without a click so far, a silent try with a plain element tells whether this page may sound, without a warning in the console.
        function probe(key) {
            const url = root.URL.createObjectURL(files.get(key).blob);
            const el = new root.Audio();
            const end = (ok) => {
                el.pause();
                el.removeAttribute('src');
                el.load();
                root.URL.revokeObjectURL(url);
                return ok;
            };
            el.volume = 0;
            el.src = url;
            return Promise.resolve(el.play()).then(() => end(true), (e) => end(!(e && e.name === 'NotAllowedError')));
        }

        function wake(key) {
            if (opening) return;
            opening = true;
            const done = (ok) => {
                opening = false;
                if (disposed) return;
                if (ok) { apply(); return; }
                blocked = true;
                report();
            };
            const run = () => {
                if (!openCtx()) { opening = false; dead = true; apply(); return; }
                // a context that may not sound never answers, so it is not waited for
                const tired = new Promise((r) => { later('open', r, 1200); });
                Promise.race([Promise.resolve(ctx.resume()).catch(() => null), tired]).then(() => { clear('open'); done(!!ctx && ctx.state === 'running'); });
            };
            if (ctx || allowed()) run();
            else probe(key).then((ok) => { if (ok && !disposed) run(); else done(false); });
        }

        // ---- the synthesised music: the player's choice, or the stand-in for what has no file ----

        function wantSynth() {
            if (mode === 'synth' || dead) return true;
            return !!list && (!rowOf(plan.track) || !usable(plan.track) || slowFor === plan.track);
        }

        function synthOn() {
            clear('slow');
            if (coming) release(coming);
            if (ctx) leaveAll(0.8, null);
            clear('ahead');
            if (!ST.music || !ST.music.create) { arm(); report(); return; }
            if (!synth) {
                endOldSynth();
                if (o.host) o.host.hidden = false;
                const mine = ST.music.create({ host: o.host, volume: volume, muted: muted, label: o.label, title: o.title, timers: o.timers, onChange: () => { if (synth === mine) report(); } });
                synth = mine;
            }
            synth.setSituation(situation, params, { immediate: true, quick: true });
            arm();
            report();
        }

        let oldSynth = null;
        function endOldSynth() {
            clear('synthOff');
            if (oldSynth) oldSynth.dispose();
            oldSynth = null;
        }
        // The frame fades out by itself when it is muted; then it is taken away.
        function synthOff() {
            if (!synth) return;
            endOldSynth();
            oldSynth = synth;
            synth = null;
            oldSynth.setMuted(true);
            later('synthOff', () => { endOldSynth(); hideHost(); }, 400);
        }
        // The box of the frame is empty while the recordings play, and a held-back browser would show it.
        function hideHost() { if (o.host && !synth) o.host.hidden = true; }

        // ---- what should sound now ----

        function askList() {
            if (listAsked) return;
            listAsked = true;
            const S = ST.sfxSamples;
            const ok = S && S.manifest && S.playable && S.playable() && ST.models && ST.models.bytes && root.URL && root.Blob;
            (ok ? S.manifest() : Promise.resolve(null)).then((m) => {
                if (disposed) return;
                list = m;
                if (!m) dead = true;
                slowFor = null;
                apply();
            });
        }

        function slowly() {
            later('slow', () => {
                if (quiet() || !plan || (cur && cur.key === plan.track)) return;
                // the file is here: it waits for a click or for the sound device, and the synthesiser would wait for the same
                if (blocked || (files.get(plan.track) || {}).blob) return;
                slowFor = plan.track;
                if (list) apply(); else synthOn();
            }, SLOW_MS);
        }

        function apply() {
            if (disposed || quiet() || !plan) return;
            if (wantSynth()) { synthOn(); return; }
            if (!list) {
                askList();
                if (!list && !synth && !t.slow) slowly();
                report();
                return;
            }
            const track = plan.track;
            const f = files.get(track);
            const stingKey = plan.sting && !stingDone ? 'sting-' + plan.sting : null;
            if (stingKey) {
                fetchFile(stingKey);
                fetchFile(track);
                const s = files.get(stingKey);
                if (s && s.loading) { report(); return; }
                if (!s || !s.blob) stingDone = true;
                else if (!ctx || ctx.state !== 'running') { wake(stingKey); return; }
                else {
                    if (synth) synthOff();
                    if (!coming || coming.key !== stingKey) playSting(stingKey);
                    return;
                }
            }
            if (sting) return;                                      // the calm track follows by itself
            if (coming && coming.key === track) return;
            if (cur && cur.key === track && cur.phase === 'on') {
                if (coming) release(coming);
                clear('slow');
                if (cur.el.paused) { const p = cur.el.play(); if (p && p.catch) p.catch(() => null); }
                report();
                return;
            }
            if (!f || !f.blob) {
                fetchFile(track);
                // the stand-in follows the situation while the file is on its way
                if (synth) synth.setSituation(situation, params, { immediate: true, quick: true });
                else if (!t.slow) slowly();
                // a heavy fight whose track is still on its way starts with the music of a light one
                if (track === 'boss' && !t.bridge) {
                    later('bridge', () => {
                        const c = files.get('combat'), b = files.get('boss');
                        if (quiet() || synth || !plan || plan.track !== 'boss' || (b && b.blob) || !c || !c.blob || coming || !ctx || ctx.state !== 'running') return;
                        if (!cur || cur.key !== 'combat') bring('combat');
                    }, 250);
                }
                report();
                return;
            }
            if (!ctx || ctx.state !== 'running') { wake(track); return; }
            blocked = false;
            if (synth) synthOff();
            bring(track, decks.some((d) => d.tail) ? SEAM : 0);
        }

        function change(s) {
            clear('change');
            scheduled = null;
            const same = plan && s.plan.track === plan.track && !s.plan.sting;
            situation = s.name;
            params = s.params;
            if (synth) { plan = s.plan; stingDone = true; apply(); return; }
            if (!same) {
                slowFor = null;
                clear('slow');
                stingDone = !s.plan.sting;
                // a sting that is still playing belongs to what is over now
                if (sting && ctx) leave(sting, 0.4);
            }
            plan = s.plan;
            apply();
            report();
        }

        function setSituation(name, p, opt) {
            if (disposed) return false;
            const next = choose(name, p, cur ? cur.key : null);
            if (!next) return false;
            const o2 = opt || {};
            if (situation === name && plan && plan.track === next.track) {
                if (scheduled) { scheduled = null; clear('change'); }
                params = p;
                return synth ? synth.setSituation(name, p, o2) : false;
            }
            const M = ST.music || {};
            let wait = M.DEBOUNCE_MS || 400;
            const down = RANK[name] < RANK[situation];
            if (o2.immediate === true || AT_ONCE.indexOf(name) >= 0) wait = 0;
            else if (down) wait = scheduled && scheduled.down ? Math.max(0, scheduled.due - timers.now()) : M.DOWNGRADE_HOLD_MS || 6000;
            const s = { name: name, params: p, plan: next, down: down, due: timers.now() + wait };
            if (wait <= 0) { change(s); return true; }
            scheduled = s;
            later('change', () => { if (scheduled) change(scheduled); }, wait);
            return true;
        }

        function setMode(value) {
            const next = value === 'synth' ? 'synth' : 'recorded';
            if (disposed || next === mode) return;
            mode = next;
            slowFor = null;
            stingDone = true;
            if (synth && mode === 'recorded' && quiet()) { synth.dispose(); synth = null; }
            apply();
            hideHost();
        }

        // ---- silence and back ----

        // Silent within a few hundredths of a second, then everything stops: no element plays, no timer runs, no address is left.
        function hush() {
            ['pulse', 'slow', 'ahead', 'open', 'bridge'].forEach(clear);
            if (scheduled) change(scheduled);       // decided in silence, heard when the sound comes back
            if (synth) { if (suspended) synth.suspend(); else synth.setMuted(true); }
            if (oldSynth) { endOldSynth(); hideHost(); }
            if (!ctx) { report(); return; }
            const now = ctx.currentTime;
            if (cur) { remember(cur); held = { key: cur.key, at: places[cur.key].at }; }
            out.gain.cancelScheduledValues(now);
            out.gain.setValueAtTime(out.gain.value, now);
            out.gain.linearRampToValueAtTime(0, now + HUSH_S);
            later('hush', settle, HUSH_S * 1000 + 40);
            report();
        }

        function settle() {
            decks.forEach((d) => { if (d.key) release(d); });
            if (ctx && ctx.state === 'running') Promise.resolve(ctx.suspend()).catch(() => null);
        }

        function wakeUp() {
            clear('hush');
            if (synth) { synth.setMuted(false); synth.setVolume(volume); synth.resume(); }
            if (ctx) {
                // whatever was still running when the silence was short is stopped as well: the music starts again where it was
                decks.forEach((d) => { if (d.key) release(d); });
                out.gain.cancelScheduledValues(0);
                out.gain.setValueAtTime(level(), ctx.currentTime);
            }
            blocked = false;
            stingDone = true;
            apply();
            report();
        }

        function changed(was) {
            if (quiet()) { if (!was) hush(); return; }
            if (was) { wakeUp(); return; }
            if (synth) synth.setVolume(volume);
            if (out) {
                out.gain.cancelScheduledValues(ctx.currentTime);
                out.gain.setTargetAtTime(level(), ctx.currentTime, 0.03);
            }
        }

        function setVolume(value) {
            if (disposed) return;
            const was = quiet();
            volume = clamp(value, 0, 1);
            changed(was);
        }

        function setMuted(value) {
            if (disposed) return;
            const was = quiet();
            muted = value === true;
            // Only a player at the game can switch the sound on: a pause from the time the window was away is over then.
            if (!muted) suspended = false;
            changed(was);
        }

        function suspend() {
            if (disposed || suspended) return;
            const was = quiet();
            suspended = true;
            if (was) { if (synth) synth.suspend(); report(); } else hush();
        }

        function resume() {
            if (disposed || !suspended) return;
            suspended = false;
            if (quiet()) { if (synth) synth.resume(); report(); } else wakeUp();
        }

        // Called from inside a click or a key press.
        function unlock() {
            gestured = true;
            if (disposed || quiet()) return;
            if (synth) { synth.unlock(); return; }
            if (mode === 'synth' || dead) { apply(); return; }
            if (!openCtx()) { dead = true; apply(); return; }
            if (ctx.state === 'running' && !blocked) return;
            Promise.resolve(ctx.resume()).then(() => {
                if (disposed || quiet() || ctx.state !== 'running') return;
                blocked = false;
                apply();
                report();
            }, () => null);
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            Object.keys(t).forEach(clear);
            if (control) control.abort();
            if (out) { try { out.disconnect(); } catch (e) { /* the context is closing */ } }
            decks.forEach((d) => { if (d.key) release(d); d.src.disconnect(); d.ear.disconnect(); d.delay.disconnect(); d.gain.disconnect(); });
            decks.length = 0;
            files.clear();
            if (oldSynth) oldSynth.dispose();
            if (synth) synth.dispose();
            oldSynth = synth = null;
            if (ctx && ctx.state !== 'closed') Promise.resolve(ctx.close()).catch(() => null);
            ctx = out = null;
            report();
        }

        if (mode !== 'synth') hideHost();
        return {
            setSituation: setSituation, setVolume: setVolume, setMuted: setMuted, setMode: setMode, suspend: suspend, resume: resume,
            unlock: unlock, state: snapshot, dispose: dispose
        };
    }

    ST.musicRecorded = { create: create, choose: choose, fadeOf: fadeOf, gainAt: gainAt, SEAM: SEAM, NEXT: NEXT };
}(typeof window !== 'undefined' ? window : globalThis));

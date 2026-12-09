/* AuraSaga audio-music: procedural music presets and their moods; sparse, soft and seeded by the story. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const LOOK_AHEAD = 0.25;     // seconds scheduled ahead of the context clock
    const PUMP_MS = 100;
    const CROSSFADE_MS = 2500;
    const SILENCE_MS = 2000;
    const SCALES = {
        dorian: [0, 2, 3, 5, 7, 9, 10], aeolian: [0, 2, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11],
        phrygian: [0, 1, 3, 5, 7, 8, 10], minorPent: [0, 3, 5, 7, 10], majorPent: [0, 2, 4, 7, 9],
        harmonicMinor: [0, 2, 3, 5, 7, 8, 11]
    };
    const VOICE_NAMES = ['pad', 'pluck', 'bell', 'bass', 'pulse'];
    const MOOD_NAMES = ['calm', 'tense', 'end'];
    const LEVEL_CAP = 0.12;      // no voice is ever louder than this, whatever a story asks for
    const SONG_LEVEL = 0.4;      // songs are normalised to -16 LUFS, the synth voices stay below 0.12
    const MAX_SONG_S = 240;      // a decoded song is about 23 MB per minute
    const SONG_CACHE = 2;

    // The built-in preset. Numbers live here, the scheduler below has none of its own.
    const CALM = {
        id: 'calm', root: 50, scale: 'dorian', bpm: 50, density: 0.5,
        prog: [[0, 2, 4], [3, 5, 7], [0, 2, 4], [6, 8, 10], [0, 2, 4], [3, 5, 7], [6, 8, 10], [4, 6, 8]],
        voices: {
            pad:   { wave: 'sine', level: 0.045, attack: 2.4, release: 3.2, octave: 0, lp: 900 },
            pluck: { wave: 'triangle', level: 0.05, attack: 0.02, release: 2.6, octave: 1, lp: 1400 },
            bell:  { wave: 'sine', level: 0.035, attack: 0.015, release: 4.6, octave: 2 },
            bass:  { wave: 'sine', level: 0.07, attack: 1.4, release: 2.8, octave: -1 },
            pulse: { wave: 'sine', level: 0.03, attack: 0.25, release: 1, octave: -1 }
        },
        moods: {
            calm:  { density: 0.5, bpmScale: 1, voices: ['pad', 'pluck', 'bell'] },
            tense: { density: 0.4, bpmScale: 1.2, voices: ['pad', 'bass', 'pulse', 'bell'], scale: 'phrygian' },
            end:   { density: 0.25, bpmScale: 0.8, voices: ['pad', 'bell', 'bass'] }
        }
    };
    const PRESETS = { calm: CALM };

    // Event odds per beat, scaled by the mood density. Tuning only changes this table.
    const ODDS = { pluck: 0.45, pluckRun: 0.25, bell: 0.14, bass: 0.8, pulse: 0.8, restBar: 0.25, padSkip: 0.15, swing: 0.45 };

    function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
    function num(v, lo, hi, def) { return SG.audioSynth.num(v, lo, hi, def); }

    function cleanVoice(v, base) {
        const s = obj(v);
        const b = obj(base);
        const out = {
            wave: s.wave === 'triangle' || s.wave === 'sine' ? s.wave : (b.wave || 'sine'),
            level: num(s.level, 0, LEVEL_CAP, b.level === undefined ? 0.04 : b.level),
            attack: num(s.attack, 0.01, 8, b.attack === undefined ? 0.5 : b.attack),
            release: num(s.release, 0.1, 8, b.release === undefined ? 1.5 : b.release),
            octave: Math.round(num(s.octave, -2, 3, b.octave === undefined ? 0 : b.octave))
        };
        const lp = s.lp !== undefined ? s.lp : b.lp;
        if (lp !== undefined) out.lp = num(lp, 100, 4000, 1200);
        return out;
    }

    function cleanProg(p, base) {
        if (!Array.isArray(p)) return base;
        const out = p.slice(0, 16).map(function (chord) {
            return Array.isArray(chord) ? chord.slice(0, 6).filter(Number.isFinite).map(function (d) { return Math.round(num(d, -7, 21, 0)); }) : [];
        }).filter(function (c) { return c.length > 0; });
        return out.length ? out : base;
    }

    function cleanMood(m, base) {
        const s = obj(m);
        const b = obj(base);
        const names = Array.isArray(s.voices) ? s.voices.filter(function (n) { return VOICE_NAMES.indexOf(n) >= 0; }).slice(0, 5) : null;
        const out = {
            density: num(s.density, 0, 1, b.density === undefined ? 0.4 : b.density),
            bpmScale: num(s.bpmScale, 0.5, 1.5, b.bpmScale === undefined ? 1 : b.bpmScale),
            voices: names && names.length ? names : (b.voices || ['pad'])
        };
        const scale = s.scale !== undefined ? s.scale : b.scale;
        if (typeof scale === 'string' && own(SCALES, scale)) out.scale = scale;
        if (s.prog !== undefined || b.prog) out.prog = cleanProg(s.prog, b.prog);
        return out;
    }

    // Merges `src` field by field over `base` and clamps everything. Returns a complete preset.
    function build(base, src, id) {
        const s = obj(src);
        const out = {
            id: id, root: Math.round(num(s.root, 24, 84, base.root)), scale: typeof s.scale === 'string' && own(SCALES, s.scale) ? s.scale : base.scale,
            bpm: num(s.bpm, 30, 120, base.bpm), density: num(s.density, 0, 1, base.density),
            prog: cleanProg(s.prog, base.prog), voices: {}, moods: {}
        };
        VOICE_NAMES.forEach(function (n) {
            const sv = obj(s.voices)[n];
            if (own(base.voices, n) || sv) out.voices[n] = cleanVoice(sv, base.voices[n]);
        });
        const sm = obj(s.moods);
        const names = MOOD_NAMES.concat(Object.keys(sm).filter(function (k) { return MOOD_NAMES.indexOf(k) < 0 && SG.util.isId(k); }).slice(0, 8));
        names.forEach(function (n) {
            const bm = own(base.moods, n) ? base.moods[n] : base.moods.calm;
            out.moods[n] = cleanMood(own(sm, n) ? sm[n] : null, bm);
        });
        Object.keys(out.moods).forEach(function (n) {
            out.moods[n].voices = out.moods[n].voices.filter(function (v) { return own(out.voices, v); });
            if (!out.moods[n].voices.length) out.moods[n].voices = ['pad'];
        });
        return out;
    }

    // story.synth: a built-in id, or an object merged over a built-in (`preset`, default calm). Unknown ids give calm.
    function resolve(synth) {
        if (typeof synth === 'string') return own(PRESETS, synth) ? PRESETS[synth] : CALM;
        if (!synth || typeof synth !== 'object' || Array.isArray(synth)) return CALM;
        const id = typeof synth.preset === 'string' && own(PRESETS, synth.preset) ? synth.preset : 'calm';
        return build(PRESETS[id], synth, id);
    }

    function moodOf(cfg, mood) {
        return own(cfg.moods, mood) ? cfg.moods[mood] : cfg.moods.calm;
    }

    // ---- pitch ---------------------------------------------------------------------------------

    function midiOf(cfg, scale, degree, octave) {
        const iv = SCALES[scale] || SCALES.dorian;
        const d = Math.round(degree);
        return cfg.root + iv[((d % iv.length) + iv.length) % iv.length] + 12 * (Math.floor(d / iv.length) + octave);
    }

    function hzOf(midi) {
        return 440 * Math.pow(2, (midi - 69) / 12);
    }

    // ---- the scheduler ---------------------------------------------------------------------------

    function create(audio) {
        let story = { id: '', cfg: null };
        let wanted = null;        // the last musicDesc asked for, kept for the unlock
        let layer = null;
        let canRun = true;
        let pumpOff = null;
        let disposed = false;
        let layerCount = 0;
        let gen = 0;              // bumped when the wanted music changes, so a late song load does nothing
        let loading = null;       // URL of the song being loaded for the current wish
        let controller = null;
        const cache = [];         // { url, promise }: in-flight or decoded songs, oldest first
        const failed = Object.create(null);
        const timers = [];
        const retired = [];       // layers fading out, killed by a timer or by dispose

        function ctx() { return audio.ctx(); }
        function ready() { return !disposed && !!ctx() && !!audio.bus('music'); }

        function later(ms, fn) {
            const cancel = SG.kit.clock.after(ms, function () {
                const i = timers.indexOf(cancel);
                if (i >= 0) timers.splice(i, 1);
                fn();
            });
            timers.push(cancel);
        }

        function fade(l, to, ms) {
            const c = ctx();
            if (!c || !l) return;
            l.gain.gain.setTargetAtTime(to, c.currentTime, Math.max(0.05, ms / 4000));
        }

        function kill(l) {
            l.handles.forEach(function (h) { h.stop(0); });
            l.handles = [];
            try { l.gain.disconnect(); } catch (err) { /* gone */ }
        }

        function retire(l, ms) {
            fade(l, 0, ms);
            l.dead = true;
            retired.push(l);
            later(ms + 600, function () {
                const i = retired.indexOf(l);
                if (i >= 0) retired.splice(i, 1);
                kill(l);
            });
        }

        function configOf(desc) {
            const cfg = story.cfg || (own(PRESETS, desc.preset) ? PRESETS[desc.preset] : CALM);
            return cfg;
        }

        function keyOf(desc) { return (story.cfg ? story.id : String(desc.preset)) + '|' + desc.mood; }

        function startLayer(desc, ms) {
            const c = ctx();
            const cfg = configOf(desc);
            const mood = moodOf(cfg, desc.mood);
            const g = c.createGain();
            g.gain.value = 0;
            g.connect(audio.bus('music'));
            layerCount += 1;
            const l = {
                key: keyOf(desc), gain: g, cfg: cfg, mood: mood, handles: [], dead: false, beat: 0,
                scale: mood.scale || cfg.scale, prog: mood.prog || cfg.prog,
                beatDur: 60 / (cfg.bpm * mood.bpmScale), nextT: c.currentTime + 0.3, rest: false,
                rnd: SG.rng.fromSeed(story.id || 'story', 'music', desc.mood)
            };
            fade(l, 1, ms);
            return l;
        }

        function put(l, name, t, hz, extra) {
            const v = l.cfg.voices[name];
            const o = Object.assign({ wave: v.wave, level: v.level, attack: v.attack, release: v.release, lp: v.lp, hz: hz }, extra || {});
            // Never in the past: a note with a fast attack would start with its attack already over.
            const c = ctx();
            l.handles.push(SG.audioSynth.note(c, l.gain, Math.max(t, c.currentTime + 0.01), o));
        }

        function chordTone(l, chord, octave) {
            const d = chord[l.rnd.int(chord.length)];
            return midiOf(l.cfg, l.scale, d, octave);
        }

        function beatEvents(l, t) {
            const rnd = l.rnd;
            const has = function (n) { return l.mood.voices.indexOf(n) >= 0; };
            const chord = l.prog[Math.floor(l.beat / 4) % l.prog.length];
            const beatInBar = l.beat % 4;
            const dens = l.mood.density;
            if (beatInBar === 0) {
                l.rest = rnd.next() < ODDS.restBar;
                if (has('pad')) {
                    const v = l.cfg.voices.pad;
                    const total = l.beatDur * 4;
                    chord.forEach(function (d) {
                        if (chord.length > 2 && rnd.next() < ODDS.padSkip) return;
                        const hz = hzOf(midiOf(l.cfg, l.scale, d, v.octave));
                        const hold = Math.max(0.2, total - v.attack);
                        put(l, 'pad', t, hz, { hold: hold, detune: -4 });
                        put(l, 'pad', t, hz, { hold: hold, detune: 5, wave: 'triangle', level: v.level * 0.35, lp: 700 });
                    });
                }
                if (has('bass') && rnd.next() < ODDS.bass) {
                    put(l, 'bass', t, hzOf(midiOf(l.cfg, l.scale, chord[0], l.cfg.voices.bass.octave)), { hold: l.beatDur * 2 });
                }
            }
            if (has('pulse') && rnd.next() < ODDS.pulse) {
                put(l, 'pulse', t, hzOf(midiOf(l.cfg, l.scale, chord[0], l.cfg.voices.pulse.octave)), { hold: 0.05 });
            }
            const swing = (rnd.next() - 0.5) * 2 * ODDS.swing * l.beatDur;
            if (!l.rest && has('pluck') && rnd.next() < dens * ODDS.pluck) {
                const oct = l.cfg.voices.pluck.octave + (rnd.next() < 0.3 ? 1 : 0);
                const at = t + Math.max(0, swing);
                put(l, 'pluck', at, hzOf(chordTone(l, chord, oct)), { detune: (rnd.next() - 0.5) * 8 });
                if (rnd.next() < ODDS.pluckRun) {
                    put(l, 'pluck', at + l.beatDur * 0.5, hzOf(chordTone(l, chord, oct)), { level: l.cfg.voices.pluck.level * 0.7 });
                }
            }
            if (!l.rest && has('bell') && (beatInBar === 0 || beatInBar === 2) && rnd.next() < dens * ODDS.bell) {
                const hz = hzOf(chordTone(l, chord, l.cfg.voices.bell.octave));
                const at = t + Math.max(0, swing);
                put(l, 'bell', at, hz, { detune: (rnd.next() - 0.5) * 6 });
                put(l, 'bell', at, hz * 2.76, { level: l.cfg.voices.bell.level * 0.22, release: l.cfg.voices.bell.release * 0.4 });
            }
        }

        function schedule(l) {
            const c = ctx();
            const now = c.currentTime;
            if (l.nextT < now) {
                const skip = Math.ceil((now - l.nextT) / l.beatDur);
                l.beat += skip;
                l.nextT += skip * l.beatDur;
            }
            let guard = 0;
            while (l.nextT < now + LOOK_AHEAD && guard < 16) {
                beatEvents(l, l.nextT);
                l.beat += 1;
                l.nextT += l.beatDur;
                guard += 1;
            }
            l.handles = l.handles.filter(function (h) { return !h.stopped && h.end > now; });
        }

        function pump() {
            pumpOff = null;
            if (!layer || layer.dead || layer.song || !canRun || !ready()) return;
            schedule(layer);
            pumpOff = SG.kit.clock.after(PUMP_MS, pump);
        }

        function arm() {
            if (pumpOff || !layer || layer.dead || layer.song || !canRun || !ready()) return;
            pumpOff = SG.kit.clock.after(PUMP_MS, pump);
        }

        function disarm() {
            if (pumpOff) { pumpOff(); pumpOff = null; }
        }

        function silence() {
            if (layer) { retire(layer, SILENCE_MS); layer = null; }
            disarm();
        }

        function applySynth(d) {
            const key = keyOf(d);
            if (layer && !layer.dead && layer.key === key) { arm(); return; }
            if (layer) retire(layer, CROSSFADE_MS);
            layer = startLayer(d, CROSSFADE_MS);
            disarm();
            arm();
        }

        // ---- songs: decoded once per URL, looped (the loop is baked into the file) ------------------

        function songFail(error) { return { ok: false, buffer: null, error: error }; }

        function decode(bytes) {
            return new Promise(function (resolve) {
                const c = ctx();
                if (!c) { resolve(songFail('context')); return; }
                let p;
                try { p = c.decodeAudioData(bytes); } catch (err) { resolve(songFail('decode')); return; }
                Promise.resolve(p).then(function (buf) {
                    if (!buf || !(buf.duration > 0)) resolve(songFail('decode'));
                    else if (buf.duration > MAX_SONG_S) resolve(songFail('long'));
                    else resolve({ ok: true, buffer: buf, error: '' });
                }, function () { resolve(songFail('decode')); });
            });
        }

        // The cached promise of a song's decoded buffer; only successes stay cached.
        function songBuffer(url) {
            for (let i = 0; i < cache.length; i++) if (cache[i].url === url) return cache[i].promise;
            if (!controller && typeof AbortController === 'function') controller = new AbortController();
            const entry = { url: url, promise: null };
            entry.promise = SG.net.bytes(url, { signal: controller ? controller.signal : undefined }).then(function (r) {
                return r.ok ? decode(r.value) : songFail(r.error || 'network');
            }).then(function (r) {
                if (!r.ok) {
                    const i = cache.indexOf(entry);
                    if (i >= 0) cache.splice(i, 1);
                }
                return r;
            });
            cache.push(entry);
            if (cache.length > SONG_CACHE) cache.shift();
            return entry.promise;
        }

        function startSong(url, buffer) {
            const c = ctx();
            const g = c.createGain();
            g.gain.value = 0;
            g.connect(audio.bus('music'));
            const src = c.createBufferSource();
            src.buffer = buffer;
            src.loop = true;
            src.connect(g);
            src.start(0);
            const l = { key: url, gain: g, handles: [src], dead: false, song: true };
            if (layer) retire(layer, CROSSFADE_MS);
            layer = l;
            disarm();
            fade(l, SONG_LEVEL, CROSSFADE_MS);
        }

        function songFailed(w) {
            if (w.fallback) applySynth(w.fallback); else silence();
        }

        function applySong(w) {
            const url = w.url;
            if (!url || failed[url] === true) { songFailed(w); return; }
            if (layer && !layer.dead && layer.key === url) return;
            if (loading === url) return;
            loading = url;
            const mine = gen;
            songBuffer(url).then(function (r) {
                if (mine !== gen || disposed) return;
                loading = null;
                if (!r.ok) {
                    // Our own abort or a vanished context is no verdict on the file.
                    if (r.error === 'abort' || r.error === 'context') return;
                    failed[url] = true;
                    songFailed(w);
                    return;
                }
                if (ready()) startSong(url, r.buffer);
            });
        }

        function apply() {
            if (!ready()) return;
            if (!wanted) { loading = null; silence(); return; }
            if (wanted.kind === 'song') { applySong(wanted); return; }
            loading = null;
            applySynth(wanted);
        }

        function synthOf(d) {
            return d && d.kind === 'synth' ? { kind: 'synth', preset: String(d.preset || 'calm'), mood: String(d.mood || 'calm') } : null;
        }

        function wantedOf(desc) {
            if (desc && desc.kind === 'song') {
                const file = typeof desc.file === 'string' ? desc.file : '';
                const url = SG.net && SG.net.paths ? SG.net.paths.audio(story.id, file) : '';
                return { kind: 'song', id: String(desc.id || ''), url: url, fallback: synthOf(desc.fallback) };
            }
            return synthOf(desc);
        }

        function wishKey(w) {
            if (!w) return '';
            return w.kind === 'song' ? 'song|' + w.url + '|' + w.id : keyOf(w);
        }

        return {
            setStory: function (pack) {
                const s = pack && pack.story ? pack.story : {};
                story = { id: typeof s.id === 'string' ? s.id : '', cfg: s.synth === undefined ? null : resolve(s.synth) };
            },
            play: function (desc) {
                const next = wantedOf(desc);
                if (wishKey(next) !== wishKey(wanted)) { gen += 1; loading = null; }
                wanted = next;
                apply();
            },
            stop: function (fadeMs) {
                wanted = null;
                gen += 1;
                loading = null;
                if (!ready() || !layer) return;
                retire(layer, num(fadeMs, 0, 20000, SILENCE_MS));
                layer = null;
                disarm();
            },
            setActive: function (b) {
                canRun = !!b;
                if (canRun) arm(); else disarm();
            },
            // Called by audio after the context exists: starts what was asked for before the unlock.
            ready: apply,
            preset: function () { return story.cfg || CALM; },
            state: function () {
                const w = wanted;
                const live = function (key) { return !!layer && !layer.dead && layer.key === key; };
                if (!w) return { kind: 'none', id: null, status: 'idle' };
                if (w.kind === 'song') {
                    let status = 'idle';
                    if (!w.url || failed[w.url] === true) status = 'failed';
                    else if (live(w.url)) status = 'playing';
                    else if (loading === w.url) status = 'loading';
                    return { kind: 'song', id: w.id, status: status };
                }
                return { kind: 'synth', id: w.mood, status: live(keyOf(w)) ? 'playing' : 'idle' };
            },
            dispose: function () {
                disposed = true;
                gen += 1;
                loading = null;
                if (controller) controller.abort();
                cache.length = 0;
                disarm();
                timers.splice(0).forEach(function (cancel) { cancel(); });
                retired.splice(0).forEach(function (l) { try { kill(l); } catch (err) { /* context closed */ } });
                if (layer) { try { kill(layer); } catch (err) { /* context closed */ } }
                layer = null;
                wanted = null;
            }
        };
    }

    SG.audioMusic = { PRESETS: PRESETS, SCALES: SCALES, ODDS: ODDS, resolve: resolve, create: create };
})(typeof window !== 'undefined' ? window : globalThis);

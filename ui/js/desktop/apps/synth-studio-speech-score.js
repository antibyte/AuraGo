// SPDX-License-Identifier: MIT
// synth-studio-speech-score.js - syllables and notes to rs_event timelines per chip voice (plan 0 contract 4g).
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechScore = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    const VERSION = 1;
    const RATE = 44100;
    const REST_MS = 150;
    const PAUSE_MS = Object.freeze({ ',': 150, '.': 300, '!': 300, '?': 300 });
    const EV = Object.freeze({ PHONE: 1, PHONE_WAIT: 2, FRAME: 3, F0: 4, GAIN: 5, STOP: 6, INFLECTION: 7 });
    const PHONE_CUT = 1;
    const VOICES = 4;
    const MIN_VOWEL_MS = 25;
    const CUT_TOL = 44;              // 1 ms: a planned start further than this from the queued chain gets an al2 cut
    const AL2_LOOKAHEAD_MS = 320;    // queued al2 phones are handed over this long before they are due
    const JOIN_FILL = 0.7;           // '_' units: the non-last syllables take at most 70% of the note
    const LIVE_HEAD_S = 4;
    const TAIL_VOWEL_MS = 40;
    const TAIL_PAD_MS = 50;
    const SPEAK_PAD_MS = 200;
    const GAIN_STEP_DB = 0.25;
    const DEFAULT_VELOCITY = 0.8;
    const AH = Object.freeze({ unit: -1, onset: Object.freeze([]), nucleus: 'AA', coda: Object.freeze([]), stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null });

    const ms = (x) => x * RATE / 1000;
    function need(name) {
        const m = root[name];
        if (!m) throw new Error('speech score: ' + name + ' is not loaded');
        return m;
    }
    function num(x, lo, hi, d) {
        const n = Number(x);
        return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
    }
    function voiceOf(v) {
        const s = v || {};
        return { speed: num(s.speed, 0.5, 2, 1), glide: num(s.glide, 0, 0.5, 0), vibratoDepth: num(s.vibratoDepth, 0, 1, 0),
            vibratoRate: num(s.vibratoRate, 1, 10, 5.5), clock: Math.round(num(s.clock, -12, 12, 0)) };
    }
    function velocityOf(v) { return Number.isFinite(Number(v)) && v !== null ? Number(v) : DEFAULT_VELOCITY; }

    // ---- setup and mapping ----
    function setup(chip, voice, model, syllables) {
        const C = need('SynthStudioSpeechChips');
        const P = need('SynthStudioSpeechPitch');
        if (!C.CHIPS[chip]) throw new Error('speech score: unknown chip ' + chip);
        if (chip === 'ti99' && !model) throw new Error('speech score: ti99 needs the TI-99 model');
        const v = voiceOf(voice);
        const cs = Math.pow(2, -v.clock / 12);
        const lead = C.lead(chip, v.clock);
        const S = {
            C, P, Ti99: chip === 'ti99' ? need('SynthStudioSpeechTi99') : null, chip, v, model: model || null, cs, lead,
            trim: Math.max(0, lead), lag: C.lag(chip, v.clock), periodOut: 1102.5 * cs, periodMs: 25 * cs,
            consScale: chip === 'ti99' ? cs / v.speed : cs, vowScale: cs / v.speed,
            spt: 0, ctrl: null, cache: new Map(), order: new Map(), plain: [], breakS: 0,
        };
        const rest = ms(REST_MS);
        if (chip === 'sc01') {
            const pa0 = C.SC01_CODES.indexOf('PA0'), stop = C.SC01_CODES.indexOf('STOP');
            S.breakS = Math.max(rest, ms((C.DUR.sc01[pa0] || 0) + (C.DUR.sc01[stop] || 0)) * cs + (S.lead - S.lag) + ms(10));
        } else if (chip === 'ti99') {
            S.breakS = Math.max(rest, 3 * S.periodOut + S.lead);
        } else {
            S.breakS = rest;
        }
        S.plain = (Array.isArray(syllables) ? syllables : []).filter((s) => s && !s.melisma);
        S.plain.forEach((s, i) => S.order.set(s, i));
        return S;
    }
    function mapOf(S, syl) {
        let m = S.cache.get(syl);
        if (m) return m;
        const i = S.order.has(syl) ? S.order.get(syl) : -1;
        const prev = i > 0 ? S.plain[i - 1] : null;
        const next = i >= 0 && i + 1 < S.plain.length ? S.plain[i + 1] : null;
        m = S.C.map(S.chip, syl, { prev: syl.wordStart === false ? prev : null, next: syl.wordEnd === false ? next : null,
            stress: syl.stress, wordStart: syl.wordStart !== false, wordEnd: syl.wordEnd !== false, ti99: S.model });
        S.cache.set(syl, m);
        return m;
    }
    function lens(segs, scale) { return segs.reduce((a, g) => a + ms(g.ms) * scale, 0); }
    function natural(S, m) {
        return lens(m.onset, S.consScale) + lens(m.nucleus.filter((g) => !g.opt), S.vowScale) + lens(m.offglide, S.consScale) + lens(m.coda, S.consScale);
    }
    function controllersOf(list) {
        const by = {};
        for (const c of (Array.isArray(list) ? list : [])) {
            if (!c || !Number.isFinite(c.tick)) continue;
            (by[c.type] = by[c.type] || []).push(c);
        }
        for (const k of Object.keys(by)) by[k].sort((a, b) => a.tick - b.tick);
        return (type, tick) => {
            const l = by[type];
            if (!l) return 0;
            let lo = 0, hi = l.length;
            while (lo < hi) { const mid = (lo + hi) >> 1; if (l[mid].tick <= tick) lo = mid + 1; else hi = mid; }
            return lo ? Number(l[lo - 1].value) || 0 : 0;
        };
    }

    // ---- U1: syllables to notes ----
    function slotsOf(syllables, units) {
        const list = Array.isArray(syllables) && syllables.length ? syllables : [AH];
        const out = [];
        for (const s of list) {
            if (!s) continue;
            if (s.melisma) { out.push({ melisma: true, syls: [] }); continue; }
            const u = Array.isArray(units) ? units[s.unit] : null;
            const joined = !!(u && typeof u.text === 'string' && u.text.includes('_'));
            const last = out[out.length - 1];
            if (joined && last && !last.melisma && last.joined && last.unit === s.unit) last.syls.push(s);
            else out.push({ melisma: false, joined, unit: s.unit, syls: [s] });
        }
        return out.length ? out : [{ melisma: false, joined: false, unit: -1, syls: [AH] }];
    }
    function chordsOf(notes) {
        const list = (Array.isArray(notes) ? notes : [])
            .filter((n) => n && Number.isFinite(n.start) && Number.isFinite(n.duration) && n.duration > 0 && Number.isFinite(n.pitch))
            .map((n) => (n.pitch < 0 || n.pitch > 127 ? Object.assign({}, n, { pitch: Math.max(0, Math.min(127, n.pitch)) }) : n))
            .sort((a, b) => a.start - b.start || b.pitch - a.pitch);
        const chords = [];
        for (const n of list) {
            const last = chords[chords.length - 1];
            if (last && last.start === n.start) { if (last.notes.length < VOICES) last.notes.push(n); }
            else chords.push({ start: n.start, notes: [n] });
        }
        return chords;
    }
    function assign(chords, slots) {
        let cur = 0;
        let prevSyl = null;
        const items = chords.map((chord) => {
            const slot = slots[cur % slots.length];
            cur++;
            if (slot.melisma && prevSyl) return { chord, cont: true, syls: [prevSyl] };
            if (slot.melisma) { prevSyl = AH; return { chord, cont: false, syls: [AH] }; }
            prevSyl = slot.syls[slot.syls.length - 1];
            return { chord, cont: false, syls: slot.syls };
        });
        items.forEach((it, i) => {
            const nextCont = !!(items[i + 1] && items[i + 1].cont);
            it.part = it.cont ? (nextCont ? 'mid' : 'tail') : (nextCont ? 'head' : 'full');
        });
        return items;
    }
    function expand(S, notes) {
        const out = [];
        for (const n of notes) {
            if (n.syls.length === 1) { n.syl = n.syls[0]; out.push(n); continue; }
            const nat = n.syls.slice(0, -1).map((s) => natural(S, mapOf(S, s)));
            const sum = nat.reduce((a, b) => a + b, 0);
            const f = sum > 0 ? Math.min(1, JOIN_FILL * (n.t1 - n.t0) / sum) : 1;
            let t = n.t0;
            n.syls.forEach((s, i) => {
                const last = i === n.syls.length - 1;
                const t1 = last ? n.t1 : Math.round(t + nat[i] * f);
                out.push(Object.assign({}, n, { syl: s, t0: Math.round(t), t1, part: last ? n.part : 'full',
                    legatoIn: i > 0 ? true : n.legatoIn, legatoOut: last ? n.legatoOut : true }));
                t = t1;
            });
        }
        return out;
    }
    function layoutWith(S, input) {
        const timing = input.timing || {};
        const tempo = Number(timing.tempo) > 0 ? Number(timing.tempo) : 120;
        const ppq = Number(timing.ppq) > 0 ? Number(timing.ppq) : 480;
        S.spt = 60 / (tempo * ppq) * RATE;
        S.ctrl = controllersOf(input.controllers);
        const frames = Math.max(0, Math.round((Number(input.length) || 0) * S.spt));
        const items = assign(chordsOf(input.notes), slotsOf(input.syllables, input.units));
        const voices = [[], [], [], []];
        items.forEach((it, i) => {
            const next = items[i + 1];
            const t0 = Math.max(0, Math.round(it.chord.start * S.spt));
            const nextS = next ? Math.round(next.chord.start * S.spt) : Infinity;
            if (t0 >= frames) return;
            it.chord.notes.forEach((note, k) => {
                const endS = Math.round((note.start + note.duration) * S.spt);
                const t1 = Math.min(endS, nextS, frames);
                if (!(t1 > t0)) return;
                const hz0 = S.P.noteHz(note.pitch, 0);
                const hzBase = S.C.foldF0(S.chip, hz0);
                voices[k].push({ item: i, t0, t1, legatoOut: !!next && endS >= nextS && next.chord.notes.length > k,
                    pitch: note.pitch, velocity: velocityOf(note.velocity), n: it.chord.notes.length, fold: hzBase / hz0, hzBase,
                    syls: it.syls, part: it.part });
            });
        });
        const out = voices.filter((v) => v.length).map((notes) => {
            notes.forEach((n, j) => {
                const p = notes[j - 1];
                n.legatoIn = !!(p && p.legatoOut && p.item === n.item - 1);
                n.prevHz = p ? p.hzBase : 0;
            });
            return expand(S, notes);
        });
        out.forEach((notes) => notes.forEach((note, j) => plan(S, note, j === 0 || note.t0 > notes[j - 1].t1)));
        return { frames, voices: out };
    }

    // ---- spec 5.2: segment times inside one note (output samples) ----
    function plan(S, note, silentBefore) {
        const m = mapOf(S, note.syl);
        const head = note.part === 'full' || note.part === 'head';
        const tail = note.part === 'full' || note.part === 'tail';
        const onset = head ? m.onset.slice() : [];
        let off = tail ? m.offglide.slice() : [];
        let coda = tail ? m.coda.slice() : [];
        if (silentBefore) while (onset.length && onset[0].kind === 'closure') onset.shift();
        const total = note.t1 - note.t0;
        const minV = Math.min(ms(MIN_VOWEL_MS), total);
        const cons = () => lens(onset, S.consScale) + lens(off, S.consScale) + lens(coda, S.consScale);
        const fit = () => Math.min(1, (total - minV) / Math.max(1e-9, cons()));
        let f = fit();
        if (f < 0.5) { off = []; f = fit(); }
        if (f < 0.5) { coda = []; f = fit(); }
        f = Math.max(0, f);
        const segs = [];
        let t = note.t0;
        for (const g of onset) { const len = ms(g.ms) * S.consScale * f; segs.push({ g, at: t, len, role: 'onset' }); t += len; }
        const back = off.map((g) => ({ g, role: 'offglide' })).concat(coda.map((g) => ({ g, role: 'coda' })));
        const backLen = back.reduce((a, x) => a + ms(x.g.ms) * S.consScale * f, 0);
        const vEnd = Math.max(t, note.t1 - backLen);
        const all = lens(m.nucleus, S.vowScale);
        const nuc = m.nucleus.filter((g) => !g.opt || vEnd - t >= all);
        const nl = nuc.map((g) => ms(g.ms) * S.vowScale);
        const nsum = nl.reduce((a, b) => a + b, 0);
        const k = nsum > vEnd - t && nsum > 0 ? (vEnd - t) / nsum : 1;
        note.vowelAt = t;
        nuc.forEach((g, i) => {
            const len = i === nuc.length - 1 ? vEnd - t : nl[i] * k;
            segs.push({ g, at: t, len, role: 'nucleus' });
            t += len;
        });
        let extra = nuc.length ? 0 : vEnd - t;
        for (const x of back) {
            const len = ms(x.g.ms) * S.consScale * f + extra;
            extra = 0;
            segs.push({ g: x.g, at: t, len, role: x.role });
            t += len;
        }
        note.segs = segs;
    }

    // ---- emitters (P4: raw = T + trim - latency) ----
    function emitAl2(S, notes, ev) {
        const DUR = S.C.DUR.al2;
        const PA1 = S.C.AL2_CODES.indexOf('PA1');
        const look = ms(AL2_LOOKAHEAD_MS) * S.cs;
        const raw = (t) => Math.max(0, Math.round(t + S.trim - S.lead));
        notes.forEach((note, j) => {
            let cutRaw = 0;
            let pred = -Infinity;
            const lastNuc = note.segs.reduce((a, x, i) => (x.role === 'nucleus' ? i : a), -1);
            const queue = (code, start) => ev.push({ time: Math.max(cutRaw, raw(start - look)), kind: EV.PHONE, code, value: 0, p: [] });
            note.segs.forEach((x, i) => {
                const nat = ms(DUR[x.g.code] || 0) * S.cs;
                if (i === 0 || Math.abs(x.at - pred) > CUT_TOL) {
                    cutRaw = raw(x.at);
                    ev.push({ time: cutRaw, kind: EV.PHONE, code: x.g.code, value: 0, p: [PHONE_CUT] });
                    if (i === 0) note.firstRaw = cutRaw;
                    pred = x.at + nat;
                } else {
                    queue(x.g.code, pred);
                    pred += nat;
                }
                if (i === lastNuc && nat > 0) {
                    const reps = Math.max(0, Math.ceil((x.at + x.len - pred) / nat - 1e-6));
                    for (let r = 0; r < reps; r++) { queue(x.g.code, pred); pred += nat; }
                }
            });
            const next = notes[j + 1];
            if (!next || next.t0 > note.t1) {
                if (pred > note.t1 + CUT_TOL) ev.push({ time: raw(note.t1), kind: EV.PHONE, code: PA1, value: 0, p: [PHONE_CUT] });
                else queue(PA1, pred);
            }
        });
    }
    function emitSc01(S, notes, ev) {
        const PA0 = S.C.SC01_CODES.indexOf('PA0');
        let last = 0;
        let open = false;
        const put = (t, code, lat) => {
            const r = Math.max(last, Math.round(t + S.trim - lat));
            last = r;
            ev.push({ time: r, kind: EV.PHONE, code, value: 0, p: [] });
            return r;
        };
        notes.forEach((note, j) => {
            const start = !open;
            note.segs.forEach((x, i) => {
                const r = put(x.at, x.g.code, start && i === 0 ? S.lead : S.lag);
                if (i === 0) note.firstRaw = start ? r : Math.round(note.t0 + S.trim);
            });
            open = true;
            const next = notes[j + 1];
            const gap = next ? next.t0 - note.t1 : Infinity;
            if (gap > 0) {
                put(note.t1, PA0, S.lag);
                if (next && gap >= S.breakS) {
                    ev.push({ time: last, kind: EV.STOP, code: 0, value: 0, p: [] });
                    open = false;
                }
            }
        });
    }
    function emitTi99(S, notes, ev) {
        const P = S.periodOut;
        let j = 0;
        while (j < notes.length) {
            let e = j + 1;
            while (e < notes.length && notes[e].t0 - notes[e - 1].t1 < S.breakS) e++;
            const U = notes[j].t0;
            const uRaw = Math.max(0, Math.round(U + S.trim - S.lead));
            const list = [];
            let fr = 0;
            for (let i = j; i < e; i++) {
                const note = notes[i];
                const startF = Math.round((note.t0 - U) / P);
                if (startF > fr) { list.push({ phone: 'SIL', n: startF - fr, voiced: false, hz: note.hzBase }); fr = startF; }
                note.firstRaw = i === j ? uRaw : Math.round(U + fr * P + S.trim);
                note.segs.forEach((x, s) => {
                    const endT = s === note.segs.length - 1 ? note.t1 : x.at + x.len;
                    const endF = Math.round((endT - U) / P);
                    const n = Math.max(fr * P < endT - U ? 1 : 0, endF - fr);
                    if (!n) return;
                    list.push({ phone: x.g.phone, n, voiced: x.g.voiced, hz: note.hzBase });
                    fr += n;
                });
            }
            const segs = list.map((x) => ({ phone: x.phone, ms: x.n * S.periodMs, voiced: x.voiced, hz: x.hz }));
            const frames = S.Ti99.frames(S.model, segs, { clock: S.v.clock });
            frames.forEach((f, k) => ev.push({ time: uRaw + Math.round(k * P), kind: EV.FRAME, code: 0, value: 0, p: f.concat([0]) }));
            if (e < notes.length) ev.push({ time: uRaw + Math.round(frames.length * P), kind: EV.STOP, code: 0, value: 0, p: [] });
            j = e;
        }
    }

    // ---- F0 every STEP and GAIN (D6, P23) ----
    function hzAt(S, note, T) {
        const tick = S.spt > 0 ? T / S.spt : 0;
        const bend = S.ctrl ? S.ctrl('bend', tick) : 0;
        const mod = S.ctrl ? S.ctrl('modulation', tick) : 0;
        let hz = note.hzFixed != null ? note.hzFixed : S.P.noteHz(note.pitch, Math.max(-1, Math.min(1, bend))) * note.fold;
        if (note.legatoIn && note.prevHz > 0 && S.v.glide > 0) hz = S.P.glide(note.prevHz, hz, S.v.glide, (T - note.t0) / RATE);
        const depth = S.v.vibratoDepth + Math.max(0, Math.min(1, mod));
        if (depth > 0) hz *= Math.pow(2, S.P.vibrato(depth, S.v.vibratoRate, (T - note.vowelAt) / RATE) / 12);
        const r = S.C.CHIPS[S.chip].range;
        return Math.min(r[1], Math.max(r[0], hz));
    }
    function emitPitch(S, notes, ev) {
        const db = (g) => 20 * Math.log10(Math.max(g, 1e-9));
        notes.forEach((note, j) => {
            const from = Number.isFinite(note.firstRaw) ? note.firstRaw : Math.round(note.t0 + S.trim);   // a note too short for any segment has none
            const nextFrom = j + 1 < notes.length && Number.isFinite(notes[j + 1].firstRaw) ? notes[j + 1].firstRaw : j + 1 < notes.length ? Math.round(notes[j + 1].t0 + S.trim) : Infinity;
            const to = Math.min(Math.round(note.t1 + S.trim), nextFrom);
            const base = S.P.velocityGain(note.velocity) * S.P.voiceGain(note.n);
            const gainOf = (hz) => base * Math.pow(10, (S.C.gainDb(S.chip, hz) + (S.C.LEVEL_DB[S.chip] || 0)) / 20);
            let hz = hzAt(S, note, Math.max(from - S.trim, note.t0));
            let g = gainOf(hz);
            ev.push({ time: from, kind: EV.F0, code: 0, value: hz, p: [] });
            ev.push({ time: from, kind: EV.GAIN, code: 0, value: g, p: [] });
            for (let k = Math.floor(from / S.P.STEP) + 1; ; k++) {
                const r = Math.round(k * S.P.STEP);
                if (r >= to) break;
                if (r <= from) continue;
                hz = hzAt(S, note, r - S.trim);
                ev.push({ time: r, kind: EV.F0, code: 0, value: hz, p: [] });
                const g2 = gainOf(hz);
                if (Math.abs(db(g2) - db(g)) >= GAIN_STEP_DB) { ev.push({ time: r, kind: EV.GAIN, code: 0, value: g2, p: [] }); g = g2; }
            }
        });
    }
    function build(S, notes) {
        const ev = [];
        if (!notes.length) return ev;
        if (S.chip === 'al2') emitAl2(S, notes, ev);
        else if (S.chip === 'sc01') emitSc01(S, notes, ev);
        else emitTi99(S, notes, ev);
        emitPitch(S, notes, ev);
        ev.sort((a, b) => a.time - b.time);
        const end = Math.max(ev.length ? ev[ev.length - 1].time : 0, Math.round(notes[notes.length - 1].t1 + S.trim));
        ev.push({ time: end, kind: EV.STOP, code: 0, value: 0, p: [] });
        return ev;
    }

    // ---- public functions ----
    function layout(input) {
        const src = input || {};
        const S = setup(src.chip, src.voice, src.ti99, src.syllables);
        const lay = layoutWith(S, src);
        return { chip: S.chip, trim: S.trim, frames: lay.frames, breakSamples: S.breakS, voices: lay.voices };
    }
    function sing(input) {
        const src = input || {};
        const S = setup(src.chip, src.voice, src.ti99, src.syllables);
        const lay = layoutWith(S, src);
        return { chip: S.chip, clock: S.v.clock, voices: lay.voices.map((notes) => build(S, notes)), frames: lay.frames, trim: S.trim };
    }
    function speak(input) {
        const src = input || {};
        const voice = Object.assign({}, src.voice || {}, { glide: 0, vibratoDepth: 0 });
        const list = (Array.isArray(src.syllables) ? src.syllables : []).filter((s) => s && !s.melisma);
        const sylls = list.length ? list : [AH];
        const S = setup(src.chip, voice, src.ti99, sylls);
        const hz = S.P.contour(sylls, S.v, S.chip);
        const notes = [];
        let t = 0;
        sylls.forEach((syl, i) => {
            const len = Math.max(1, Math.round(natural(S, mapOf(S, syl))));
            const hzBase = S.C.foldF0(S.chip, hz[i]);
            const prev = notes[notes.length - 1];
            notes.push({ item: i, t0: t, t1: t + len, legatoIn: !!prev && prev.t1 === t, legatoOut: false, prevHz: prev ? prev.hzBase : 0,
                velocity: 1, n: 1, fold: 1, hzBase, hzFixed: hzBase, syl, part: 'full' });
            t += len;
            const pause = syl.mark && PAUSE_MS[syl.mark];
            if (pause) t += Math.round(ms(pause) / S.v.speed);
        });
        notes.forEach((n, j) => { const nx = notes[j + 1]; n.legatoOut = !!nx && nx.t0 === n.t1; });
        notes.forEach((n, j) => plan(S, n, j === 0 || n.t0 > notes[j - 1].t1));
        return { chip: S.chip, clock: S.v.clock, voices: [build(S, notes)], frames: Math.round(t + ms(SPEAK_PAD_MS)), trim: S.trim };
    }
    function live(input, part) {
        const src = input || {};
        const syl = src.syllable && !src.syllable.melisma ? src.syllable : AH;
        const S = setup(src.chip, src.voice, src.ti99, [syl]);
        const pitch = Number.isFinite(Number(src.pitch)) ? Math.max(0, Math.min(127, Number(src.pitch))) : 57;
        const hz0 = S.P.noteHz(pitch, 0);
        const hzBase = S.C.foldF0(S.chip, hz0);
        const note = { item: 0, t0: 0, t1: 0, legatoIn: false, legatoOut: false, prevHz: 0, pitch, velocity: velocityOf(src.velocity),
            n: 1, fold: hzBase / hz0, hzBase, syl, part };
        if (part === 'head') {
            note.t1 = LIVE_HEAD_S * RATE;
        } else {
            const m = mapOf(S, syl);
            note.t1 = Math.max(1, Math.round(ms(TAIL_VOWEL_MS) + lens(m.offglide, S.consScale) + lens(m.coda, S.consScale)));
        }
        plan(S, note, true);
        const frames = part === 'head' ? note.t1 : Math.round(note.t1 + ms(TAIL_PAD_MS));
        return { chip: S.chip, clock: S.v.clock, voices: [build(S, [note])], frames, trim: S.trim };
    }
    function liveHead(input) { return live(input, 'head'); }
    function liveTail(input) { return live(input, 'tail'); }

    return Object.freeze({ VERSION, RATE, REST_MS, PAUSE_MS, EV, PHONE_CUT, sing, speak, liveHead, liveTail, layout });
});

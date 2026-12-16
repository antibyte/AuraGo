// SPDX-License-Identifier: MIT
// Retro Speech demo songs: the notation helpers, the song registry and build(), which turns a song into a validated
// v5 project. The songs are own compositions with own lyrics. Song files call SynthStudioSpeechSongs.add(...).
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechSongs = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
    'use strict';

    const BAR = 1920, STEP = 120; // ticks of a 4/4 bar and of a sixteenth note (480 ppq)
    const SEMI = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
    const DRUM = { kick: 36, snare: 38, clap: 39, rim: 37, hat: 42, open: 46, crash: 49, ride: 51, tomL: 41, tomM: 45, tomH: 50, cow: 56 };
    const LEVEL = { o: 0.35, x: 0.6, X: 0.85 };
    const songs = [];

    // 'c4' -> 60, 'f#3', 'bb2'
    function pitch(name) {
        const m = /^([a-g])([#b]?)(-?\d)$/.exec(String(name).toLowerCase());
        if (!m) throw new Error('Bad note name: ' + name);
        return SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (Number(m[3]) + 1) * 12;
    }

    // Melody text: 'a4/4 c5/2 r/2 c4+e4+g4/8 | e4/4!' = note/length in sixteenths, r = rest, + = chord, | is ignored,
    // ! louder, ? softer. opt: { vel, gap (ticks cut from every note), at (start in bars), up (semitones) }.
    function line(text, opt) {
        const o = Object.assign({ vel: 0.82, gap: 24, at: 0, up: 0 }, opt);
        const out = [];
        let t = Math.round(o.at * BAR);
        for (const token of String(text).split(/[\s|]+/).filter(Boolean)) {
            const m = /^([^/]+)\/(\d+(?:\.\d+)?)([!?]?)$/.exec(token);
            if (!m) throw new Error('Bad token: ' + token);
            const len = Math.round(Number(m[2]) * STEP);
            const vel = Math.min(1, Math.max(0.05, o.vel + (m[3] === '!' ? 0.1 : m[3] === '?' ? -0.14 : 0)));
            if (m[1] !== 'r') for (const n of m[1].split('+')) out.push([pitch(n) + o.up, t, Math.max(30, len - o.gap), vel]);
            t += len;
        }
        return out;
    }

    // Drum rows, one character per sixteenth: { kick: 'X...x...', hat: 'x.o.' }. Short rows repeat up to `bars` bars.
    function drums(rows, bars, vel) {
        const out = [];
        for (const [name, row] of Object.entries(rows)) {
            const steps = row.replace(/[\s|]/g, '');
            for (let i = 0; i < bars * 16; i++) {
                const v = LEVEL[steps[i % steps.length]];
                if (v) out.push([DRUM[name], i * STEP, 90, Math.min(1, v * (vel || 1))]);
            }
        }
        return out.sort((a, b) => a[1] - b[1] || a[0] - b[0]);
    }

    // Shifts notes by whole bars; repeats them.
    const shift = (notes, bars) => notes.map(([p, t, d, v]) => [p, t + Math.round(bars * BAR), d, v]);
    const times = (notes, count, bars) => Array.from({ length: count }, (_, i) => shift(notes, i * bars)).flat();

    // song: { id, title, style, tempo, bars, master, tracks: [{ name, instrument | speech, volume, pan, params, inserts,
    //         automation, clips: [{ at | at: [bars], bars, name, notes, text, lang, controllers }] }] }
    function add(song) { songs.push(song); return song; }
    function list() {
        return songs.map((s) => ({ id: s.id, title: s.title, style: s.style, tempo: s.tempo, seconds: Math.round(s.bars * 4 * 60 / s.tempo) }));
    }

    function build(id, options) {
        const song = songs.find((s) => s.id === id);
        const M = (options && options.model) || root.SynthStudioModel;
        if (!song) throw new Error('Unknown demo song: ' + id);
        const project = M.create(song.title);
        project.tempo = song.tempo;
        for (const entry of song.tracks) {
            const track = M.addTrack(project, entry.speech ? 'speech' : entry.instrument);
            track.name = entry.name;
            if (entry.volume != null) track.volume = entry.volume;
            if (entry.pan != null) track.pan = entry.pan;
            track.params = Object.assign({}, track.params, entry.params);
            if (entry.inserts) track.fx = { inserts: entry.inserts.map((spec) => M.insertSpec(spec.type, spec)) };
            if (entry.speech) track.speech = Object.assign({}, track.speech, entry.speech);
            if (entry.automation) track.automation = entry.automation.map(([bar, parameter, value]) => ({ tick: Math.round(bar * BAR), parameter, value }));
            for (const part of entry.clips) for (const at of [].concat(part.at)) {
                const clip = M.createClip(track.instrument, Math.round(at * BAR));
                clip.name = part.name;
                clip.length = Math.round(part.bars * BAR);
                clip.notes = part.notes.map(([p, start, duration, velocity]) => ({ id: M.newID('note'), pitch: p, start, duration, velocity }));
                if (entry.speech) clip.speech = { text: part.text, lang: part.lang || 'en' };
                if (part.controllers) clip.controllers = part.controllers;
                track.clips.push(clip);
            }
        }
        project.loop = { enabled: true, start: 0, end: song.bars * BAR };
        if (song.master) project.master = Object.assign({}, project.master, song.master);
        return M.validate(project);
    }

    return { add, list, build, line, drums, shift, times, pitch, BAR, STEP };
});

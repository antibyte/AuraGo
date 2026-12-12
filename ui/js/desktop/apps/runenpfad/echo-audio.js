/* Countermelody for the travellers and paired struck/resonant sounds. Uses the shared mixer,
   voice limits and room reverb. The plucked voice leads, the crystal answers in reverse. */
(function (root) {
    'use strict';
    const S = root.RunenpfadSfx;
    const mix = root.RunenpfadAudioMix;
    const PM = root.RunenpfadPlaceMusic;

    function score(th, layer, bar) {
        const { note, deg, chordOf, fold } = PM.tools;
        const chord = chordOf(th, bar);
        const pitch = (d, low) => fold(deg(th, d), low, low + 18);
        const out = [];
        if (layer === 'pad') {
            out.push(note(0, 3.95, pitch(chord, 48), 0.54, 'pad'));
            out.push(note(0.35, 3.6, pitch(chord + 4, 53), 0.48, 'choir'));
        } else if (layer === 'bass') {
            out.push(note(0, 3, pitch(chord, 36), 0.55, 'cello'));
        } else if (layer === 'arp') {
            [0, 4, 7, 9, 7, 4].forEach((d, i) => {
                out.push(note(i * 0.5, 1.2, pitch(chord + d, 54 + Math.floor(d / 7) * 11), i ? 0.4 : 0.6, 'harp'));
            });
        } else if (layer === 'melody') {
            const motif = [[7, 9, 11, 12], [12, 11, 9, 7], [5, 7, 8, 11], [11, 8, 7, 5]][bar % 4];
            const reply = bar % 2;
            motif.forEach((d, i) => {
                out.push(note([0, 1.25, 1.75, 2.5][i] + reply * 0.25, [1.1, 0.42, 0.65, 1.3][i],
                    deg(th, d) + (reply ? 12 : 0), reply ? 0.38 : 0.55, reply ? 'plink' : 'flute'));
            });
        } else if (layer === 'perc') {
            out.push(note(0, 0.4, null, 0.42, 'framedrum'));
            if (bar % 2) out.push(note(2.75, 0.3, null, 0.28, 'shaker'));
        }
        return out;
    }

    if (PM && root.RunenpfadMusic) PM.register(root.RunenpfadMusic, {
        seventh_echo: { root: 50, scale: 'dorian', bpm: 76, prog: [[0, 5, 3, 4], [0, 2, 6, 0]], compose: score, perc: 0.42, vol: 0.94 }
    });
    if (!S?.ROOM_TOOLS || !mix) return;

    function pluck(b, t, f, g, duration) {
        if (!b.model('harp', t, f / 261.626, g * 0.72, duration)) b.o('triangle', f, f, t, duration, g * 0.36);
        if (!b.model('glass', t + 0.027, f / 523.251, g * 0.47, duration * 1.25)) {
            b.o('sine', f * 2.01, f * 2, t + 0.027, duration, g * 0.21);
        }
    }

    function sweep(b, t, g, dur, up) {
        b.n(t, dur, g * 0.7, { color: 'pink', type: 'bandpass', f0: up ? 420 : 3800, f1: up ? 4700 : 240, q: 1.4, atk: dur * 0.27 });
        b.o('sine', up ? 74 : 149, up ? 147 : 56, t, dur * 1.4, g * 0.32, { atk: 0.032 });
    }

    const motifs = {
        echo_open: [0, 7, 12, 14, 19], echo_hint: [12, 19], echo_solve: [0, 7, 15, 19, 24],
        echo_stay: [24, 19, 15, 12, 7, 0], echo_free: [0, 7, 12, 19, 21, 26], echo_gift: [12, 19, 24],
        echo_race: [7, 12, 19], echo_win: [12, 16, 19, 24, 31]
    };
    const trims = {
        echo_open: 0, echo_hint: -1, echo_solve: 1, echo_stay: 1, echo_free: 1,
        echo_gift: -4, echo_beam: -1, echo_lights: 0, echo_twins: 0, echo_block: 1,
        echo_race: -2, echo_win: -3
    };

    for (const [id, trim] of Object.entries(trims)) {
        const phrase = motifs[id];
        mix.TRIM[id] = trim;
        S.CUES[id] = { sound: false, gain: 0.42, sg: 0.48, cooldown: phrase ? 180 : 48, synth: id };
        S.SYNTHS[id] = S.ROOM_TOOLS.wrap(function (b, t, g, sr, o) {
            if (phrase) {
                const spacing = id === 'echo_free' || id === 'echo_stay' ? 0.166 : 0.093;
                if (phrase.length >= 5) sweep(b, t, g, 0.52, id !== 'echo_stay');
                phrase.forEach((semi, i) => {
                    const freq = 146.832 * 2 ** (semi / 12);
                    pluck(b, t + i * spacing, freq, g * 0.66, 1.12);
                    pluck(b, t + 0.31 + i * spacing, freq * 2, g * 0.16, 0.88);
                });
                return;
            }
            const f = [293.66, 329.63, 392, 440, 523.25][(o.count || 0) % 5];
            if (id === 'echo_block') {
                b.model('lute', t, 0.55, g, 0.2);
                b.o('sine', 172, 92, t, 0.18, g * 0.5, { atk: 0.003 });
            } else if (id === 'echo_twins') {
                b.model('lute', t, f / 523.25, g * 0.8, 0.3);
                pluck(b, t + 0.075, 1174.66 / (f / 293.66), g * 0.38, 0.32);
            } else {
                if (id === 'echo_beam') {
                    b.n(t, 0.13, g, { color: 'white', type: 'bandpass', f0: 4200, f1: 1200, q: 2, atk: 0.005 });
                    b.o('sine', f * 1.5, f * 3, t, 0.22, g * 0.18, { atk: 0.018 });
                }
                pluck(b, t, f, g, 0.75);
                pluck(b, t + 0.11, f * 1.5, g * 0.38, 0.59);
            }
        });
    }

    // The same material vocabulary follows the player outside the shrine. Tune to the current world.
    const cues = root.RunenpfadAudio?.CUE_MAP;
    if (!cues) return;
    function enrich(id, gain, recipe) {
        const base = cues[id];
        S.SYNTHS['echo_' + id] = S.ROOM_TOOLS.wrap(recipe);
        S.CUES[id] = Object.assign({}, base, { themeIndex: 0, also: (base.also || []).concat({ synth: 'echo_' + id, sg: gain }) });
    }
    enrich('pickup_gem', 0.27, (b, t, g, sr, o) => {
        [1, 1.5, 2].forEach((r, i) => pluck(b, t + 0.045 + i * 0.082, (o.freq || 330) * r, g, 0.83));
    });
    enrich('pickup_key', 0.52, (b, t, g, sr, o) => {
        sweep(b, t, g, 0.39, true);
        [0.5, 1, 1.5, 2].forEach((r, i) => pluck(b, t + 0.04 + i * 0.092, (o.freq || 330) * r, g, 1.35));
    });
    enrich('checkpoint', 0.18, (b, t, g, sr, o) => {
        [1.5, 1, 0.5].forEach((r, i) => pluck(b, t + i * 0.14, (o.freq || 330) * r, g, 1.5));
    });
    enrich('enemy_kill', 0.34, (b, t, g, sr, o) => {
        sweep(b, t, g, 0.21, false);
        b.model('lute', t + 0.044, (o.freq || 330) / 523.25, g * 0.75, 0.32);
        b.n(t + 0.08, 0.26, g, { color: 'crackle', f0: 3300, f1: 950, q: 1.5, atk: 0.009 });
    });
})(typeof window !== 'undefined' ? window : globalThis);

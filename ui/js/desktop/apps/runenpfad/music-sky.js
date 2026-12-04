/* Runenpfad sky music: the skyreach loop (airy lydian, harp arpeggios, flute tune, celesta plinks, light hand percussion) and the
   sky-eagle boss loop (D dorian, driving strings, brass calls, taiko). Registered through RunenpfadPlaceMusic.register, then bound to the
   skyreach biome. DOM-free and deterministic. Loads after deeps-music.js; does nothing when RunenpfadPlaceMusic or RunenpfadMusic is missing. */
(function (root) {
    'use strict';

    const PM = root.RunenpfadPlaceMusic;
    if (!PM || !PM.tools || typeof PM.register !== 'function' || !root.RunenpfadMusic) return;
    const T = PM.tools;
    const note = T.note;
    const deg = T.deg;
    const fold = T.fold;

    // ---- skyreach: D lydian (the raised fourth gives the open, floating colour), 92 bpm. A wide string pad, a rolling harp arpeggio,
    // a flute tune that leaves air between phrases, celesta plinks like sun on cloud edges, a soft bass on the chord roots, and
    // a light percussion bed (frame drum, shaker, a tambourine on the off-beat). ----
    const SKY_TUNE = [
        [[0, 1, 4], [1, 0.5, 2], [1.5, 0.5, 4], [2, 1.5, 5]],
        [[0, 0.5, 5], [0.5, 0.5, 4], [1, 1, 2], [2.5, 1, 4]],
        [[0, 1, 2], [1, 0.5, 4], [1.5, 0.5, 5], [2, 1, 7], [3, 0.8, 5]],
        [[0, 0.5, 7], [0.5, 0.5, 5], [1, 0.5, 4], [1.5, 0.5, 2], [2, 2, 0]]
    ];

    function composeSky(th, layer, bar, seed) {
        const rng = T.rngFor(th, layer, bar, seed);
        const d = T.chordOf(th, bar);
        const out = [];
        if (layer === 'pad') {
            out.push(note(0, 3.9, fold(deg(th, d), th.root, th.root + 10), 0.74, 'pad'));
            out.push(note(0, 3.9, fold(deg(th, d + 4), th.root + 2, th.root + 14), 0.6, 'pad'));
            if (bar % 4 === 2) out.push(note(0.5, 3.2, fold(deg(th, d + 2), th.root + 12, th.root + 24), 0.42, 'choir'));
        } else if (layer === 'bass') {
            out.push(note(0, 1.8, fold(deg(th, d), th.root - 14, th.root - 3), 0.66, 'cello'));
            if (bar % 2 === 1) out.push(note(2, 1.6, fold(deg(th, d + 4), th.root - 14, th.root - 3), 0.52, 'cello'));
        } else if (layer === 'arp') {
            [0, 1, 2, 3, 4, 5].forEach(function (i) {
                const s = [0, 2, 4, 7, 4, 2][i];
                out.push(note(i * 0.6667, 0.9, fold(deg(th, d + s), th.root + 3, th.root + 24), i % 3 === 0 ? 0.6 : 0.44, 'harp'));
            });
            if (bar % 4 === 3) out.push(note(3.25, 0.7, fold(deg(th, d + 9), th.root + 24, th.root + 36), 0.4, 'plink'));
        } else if (layer === 'melody') {
            if (bar % 4 === 1 && rng() < 0.45) return out;
            const fig = SKY_TUNE[(bar + (Math.floor(bar / 8) % 2)) % 4];
            return T.figure(th, d, fig, 7, bar % 8 >= 4 ? 'flute' : 'lute', 0.84, th.root + 8, th.root + 27);
        } else if (layer === 'perc') {
            out.push(note(0, 0.35, null, 0.46, 'framedrum'));
            if (bar % 2 === 1) out.push(note(2.5, 0.3, null, 0.34, 'framedrum'));
            [0.5, 1.5, 2.5, 3.5].forEach(function (t) { out.push(note(t, 0.08, null, 0.26, 'shaker')); });
            if (bar % 4 === 3) out.push(note(3, 0.14, null, 0.4, 'tamb'));
        } else if (layer === 'drama') {
            [0, 1, 2, 3].forEach(function (t, i) { out.push(note(t, 0.4, null, i === 0 ? 0.82 : 0.6, i % 2 ? 'tom' : 'taiko')); });
            [0, 0, 4, 0, 0, 5, 4, 0].forEach(function (s, i) {
                out.push(note(i * 0.5, 0.4, fold(deg(th, d + s), th.root - 12, th.root + 2), i % 2 === 0 ? 0.8 : 0.62, 'cello'));
            });
        }
        return out;
    }

    // ---- eagle: D dorian, 132 bpm. A driving cello ostinato, sustained strings with a brass call in the second half of each phrase,
    // glassy high plinks for the storm light and a hard taiko pulse; the drama layer is the dive (fast cello, a tom every beat). ----
    const EAGLE_OSTINATO = [0, 0, 4, 0, 0, 5, 4, 0];
    const EAGLE_CALL = [[[0, 1.5, 0], [1.5, 0.5, 2], [2, 1, 4], [3, 1, 2]], [[0, 1, 4], [1, 0.5, 5], [1.5, 0.5, 4], [2, 2, 2]]];

    function composeEagle(th, layer, bar, seed) {
        const rng = T.rngFor(th, layer, bar, seed);
        const d = T.chordOf(th, bar);
        const out = [];
        if (layer === 'pad') {
            out.push(note(0, 3.9, fold(deg(th, d), th.root, th.root + 10), 0.8, 'string'));
            out.push(note(0, 3.9, fold(deg(th, d + 2), th.root + 2, th.root + 14), 0.64, 'string'));
            if (bar % 4 === 3) out.push(note(1, 2.8, fold(deg(th, d + 4), th.root + 12, th.root + 24), 0.5, 'choir'));
        } else if (layer === 'bass') {
            EAGLE_OSTINATO.forEach(function (o, i) {
                out.push(note(i * 0.5, 0.42, fold(deg(th, d + o), th.root - 14, th.root - 2), i % 2 === 0 ? 0.86 : 0.66, 'cello'));
            });
        } else if (layer === 'arp') {
            if (bar % 2 === 0) out.push(note(0, 1.2, fold(deg(th, d), th.root + 14, th.root + 26), 0.54, 'glass'));
            if (bar % 4 === 3) [2, 2.5, 3, 3.5].forEach(function (t, i) { out.push(note(t, 0.5, fold(deg(th, d + i * 2), th.root + 14, th.root + 30), 0.4 + i * 0.05, 'plink')); });
        } else if (layer === 'melody') {
            if (bar % 4 >= 2) return T.figure(th, d, EAGLE_CALL[bar % 2], 0, 'brass', 0.84, th.root + 2, th.root + 19);
            if (rng() < 0.3) out.push(note(3, 0.9, deg(th, 4) + 12, 0.5, 'glass'));
        } else if (layer === 'perc') {
            [0, 2.5].forEach(function (t, i) { out.push(note(t, 0.5, null, i === 0 ? 0.94 : 0.8, 'taiko')); });
            [1.5, 3.25].forEach(function (t) { out.push(note(t, 0.25, null, 0.64, 'tom')); });
            [1, 3].forEach(function (t) { out.push(note(t, 0.1, null, 0.5, 'tamb')); });
        } else if (layer === 'drama') {
            [0, 1, 0, 4, 0, 5, 4, 2].forEach(function (n, i) {
                out.push(note(i * 0.5, 0.38, fold(deg(th, n), th.root - 12, th.root + 2), i % 2 === 0 ? 0.92 : 0.72, 'cello'));
            });
            [0, 1, 2, 3].forEach(function (t, i) { out.push(note(t, 0.5, null, i === 0 ? 0.95 : 0.78, i % 2 ? 'tom' : 'taiko')); });
            if (bar % 4 === 3) [2.5, 2.75, 3, 3.25, 3.5, 3.75].forEach(function (t, i) { out.push(note(t, 0.2, null, 0.6 + i * 0.06, 'tom')); });
        }
        return out;
    }

    const SPECS = {
        skyreach: { root: 50, scale: 'lydian', bpm: 92, prog: [[0, 4, 1, 4], [0, 5, 1, 4]], compose: composeSky, perc: 0.5, vol: 1.1 },
        boss_skyreach: { root: 50, scale: 'dorian', bpm: 132, prog: [[0, 0, 5, 4], [0, 3, 5, 4]], compose: composeEagle, perc: 0.9, vol: 1.1 }
    };
    const IDS = Object.keys(SPECS);

    function install(Music) {
        const made = PM.register(Music, SPECS);
        if (Music && Music.THEMES) {
            IDS.forEach(function (id) {
                const th = Music.THEMES[id];
                if (!th) return;
                th.biome = 'skyreach';
                th.boss = id.indexOf('boss_') === 0;
            });
        }
        return made;
    }
    install(root.RunenpfadMusic);

    root.RunenpfadSkyMusic = { SPECS: SPECS, THEME_IDS: IDS, install: install };
})(typeof window !== 'undefined' ? window : globalThis);

// Electric Horizon - upbeat retro synth-funk & arcade disco for Retro Speech (own composition, own lyrics).
// Written in A minor / C major transposed -5 (sounding in E minor / G major, sweet register for all 3 chips),
// 120 BPM, 4/4, 44 bars (88 s). TI-99 sings the lead, SC-01 answers and joins AL2 in three-chip vocoder choruses.
// Form (bars, 0-based):
//   0-3    intro      funk drums, slapped bass, clav stabs, TI-99 "Read-y, set, go!" at bar 3
//   4-11   verse 1    Am F C G x2 (TI-99 lead, SC-01 answers)
//   12-19  chorus 1   F G Am Em F G C G (three-chip harmony)
//   20-27  verse 2    fuller groove & brass tags
//   28-31  bridge     Dm Em F G (TI-99 + AL2 soaring over Juno pad)
//   32-39  final ch.  three-chip chorus + high brass counter-melody
//   40-43  outro      "E-lec-tric ho-ri-zon" three-part tag
(function (root) {
    const K = root.SynthStudioSpeechSongs;
    const { BAR, STEP } = K;
    const DOWN = -5;

    function melody(text, bars, opt) {
        const total = String(text).split(/[\s|]+/).filter(Boolean).reduce((a, t) => a + Number(t.split('/')[1].replace(/[!?]/, '')), 0);
        if (total !== bars * 16) throw new Error('electric-horizon: melody has ' + total + ' sixteenths, expected ' + bars * 16);
        return K.line(text, Object.assign({ vel: 0.9, up: DOWN }, opt));
    }
    function part(rows, k, bars) {
        return melody(rows.map((r) => (r[0] === 'r' ? 'r/' + r[1] : r[k] + '/' + r[3])).join(' '), bars);
    }
    function perBar(chords, fn) {
        const out = [];
        chords.forEach((name, bar) => fn(CH[name], bar, name).forEach(([p, pos, len, vel]) => out.push([p + DOWN, bar * BAR + Math.round(pos * STEP), Math.max(30, Math.round(len * STEP) - 16), vel])));
        return out;
    }
    const CH = {
        Am: { bass: 45, pad: [45, 52, 57, 60], clav: [60, 64, 69], rhodes: [57, 60, 64, 71] },
        F: { bass: 41, pad: [41, 48, 53, 57], clav: [57, 60, 65], rhodes: [53, 57, 60, 64] },
        C: { bass: 48, pad: [48, 52, 55, 60], clav: [60, 64, 67], rhodes: [55, 60, 64, 71] },
        G: { bass: 43, pad: [43, 50, 55, 59], clav: [59, 62, 67], rhodes: [55, 59, 62, 69] },
        Em: { bass: 40, pad: [40, 47, 52, 55], clav: [55, 59, 64], rhodes: [52, 55, 59, 62] },
        Dm: { bass: 50, pad: [50, 53, 57, 60], clav: [57, 62, 65], rhodes: [53, 57, 60, 62] }
    };
    const INTRO = ['Am', 'F', 'C', 'G'];
    const VERSE = ['Am', 'F', 'C', 'G', 'Am', 'F', 'C', 'G'];
    const CHORUS = ['F', 'G', 'Am', 'Em', 'F', 'G', 'C', 'G'];
    const BRIDGE = ['Dm', 'Em', 'F', 'G'];
    const OUTRO = ['F', 'G', 'Am', 'Am'];

    // ---- voices ----
    const countIn = { text: 'Read-y, set, go!', notes: melody('e4/4 e4/4 g4/4 a4/4!', 1) };
    const verse1 = {
        text: 'Mid-night high-way, ne-on light, cit-y wakes in-to the night, chrome and glass be-neath the sky, watch the gold-en sparks go by.',
        notes: melody(
            'e4/2 e4/2 g4/2 e4/2 d4/2 c4/2 e4/4 | r/16 | '
            + 'c4/2 c4/2 e4/2 d4/2 c4/2 a3/2 c4/4 | r/16 | '
            + 'e4/2 g4/2 a4/2 g4/2 e4/2 d4/2 c4/4 | r/16 | '
            + 'd4/2 d4/2 g4/2 f4/2 e4/2 d4/2 e4/4 | r/16', 8)
    };
    const ans1 = {
        text: 'drive on, bright lights, feel it, so high',
        notes: melody('r/20 c4/4 a3/4 r/4 | r/20 b3/4 g3/4 r/4 | r/20 c4/4 a3/4 r/4 | r/20 b3/4 d4/4 r/4', 8)
    };
    const verse2 = {
        text: 'Sil-ver lines be-gin to glow, mu-sic moves us down the road, each new beat is clear and bright, rac-ing through the star-lit night.',
        notes: melody(
            'e4/2 g4/2 a4/2 g4/2 e4/2 d4/2 e4/4 | r/16 | '
            + 'c4/2 d4/2 e4/2 c4/2 a3/2 c4/2 d4/4 | r/16 | '
            + 'g4/2 g4/2 a4/2 g4/2 e4/2 d4/2 c4/4 | r/16 | '
            + 'd4/2 e4/2 g4/2 e4/2 d4/2 b3/2 d4/4 | r/16', 8)
    };
    const ans2 = {
        text: 'turn up, feel free, keep on, right now',
        notes: melody('r/20 a3/4 c4/4 r/4 | r/20 g3/4 b3/4 r/4 | r/20 a3/4 c4/4 r/4 | r/20 b3/4 d4/4 r/4', 8)
    };

    // Chorus: 34 syllables across 8 bars [top (AL2), mid (TI-99), low (SC-01), sixteenths]
    const chorusRows = [
        ['f4', 'c4', 'a3', 2], ['a4', 'f4', 'c4', 2], ['a4', 'f4', 'c4', 4], ['g4', 'd4', 'b3', 2], ['a4', 'f4', 'c4', 2], ['g4', 'd4', 'b3', 4],
        ['g4', 'd4', 'b3', 4], ['b4', 'g4', 'd4', 4], ['a4', 'e4', 'c4', 4], ['g4', 'd4', 'b3', 4],
        ['e4', 'c4', 'a3', 2], ['a4', 'e4', 'c4', 2], ['a4', 'e4', 'c4', 4], ['g4', 'd4', 'b3', 2], ['a4', 'e4', 'c4', 2], ['g4', 'd4', 'b3', 4],
        ['e4', 'b3', 'g3', 4], ['g4', 'e4', 'b3', 4], ['f4', 'c4', 'a3', 4], ['e4', 'b3', 'g3', 4],
        ['a4', 'f4', 'c4', 4], ['a4', 'f4', 'c4', 2], ['g4', 'd4', 'b3', 2], ['f4', 'c4', 'a3', 2], ['g4', 'd4', 'b3', 2], ['a4', 'f4', 'c4', 4],
        ['g4', 'd4', 'b3', 6], ['r', 10],
        ['g4', 'e4', 'c4', 2], ['a4', 'e4', 'c4', 2], ['g4', 'e4', 'c4', 4], ['e4', 'c4', 'g3', 2], ['g4', 'e4', 'c4', 2], ['a4', 'e4', 'c4', 4],
        ['g4', 'd4', 'b3', 12], ['r', 4]
    ];
    const chorusText = 'E-lec-tric ho-ri-zon, we chase the dawn, e-lec-tric ho-ri-zon, the beat goes on, feel the groove, we nev-er stop, rid-ing high un-til the top.';
    const chorus = (k) => ({ text: chorusText, notes: part(chorusRows, k, 8) });

    // Bridge: 15 syllables across 4 bars
    const bridgeRows = [
        ['f4', 'd4', 'a3', 4], ['e4', 'c4', 'a3', 2], ['d4', 'a3', 'f3', 2], ['e4', 'c4', 'a3', 2], ['f4', 'd4', 'a3', 2], ['a4', 'f4', 'd4', 4],
        ['g4', 'e4', 'b3', 8], ['r', 8],
        ['a4', 'f4', 'c4', 2], ['a4', 'f4', 'c4', 2], ['g4', 'e4', 'c4', 4], ['f4', 'c4', 'a3', 4], ['e4', 'c4', 'a3', 2], ['f4', 'c4', 'a3', 2],
        ['g4', 'd4', 'b3', 4], ['b4', 'g4', 'd4', 12]
    ];
    const bridgeText = 'Hold the beat and see the sun, a brand new day has just be-gun.';
    const bridge = (k) => ({ text: bridgeText, notes: part(bridgeRows, k, 4) });

    // Outro: 6 syllables across 4 bars
    const outroRows = [
        ['f4', 'c4', 'a3', 4], ['a4', 'f4', 'c4', 4], ['a4', 'f4', 'c4', 8],
        ['g4', 'd4', 'b3', 4], ['b4', 'g4', 'd4', 4], ['a4', 'e4', 'c4', 8],
        ['r', 32]
    ];
    const outro = (k) => ({ text: 'E-lec-tric ho-ri-zon.', notes: part(outroRows, k, 4) });

    // ---- drums ----
    const dIntro = K.drums({ kick: 'X...x...X...x...', hat: 'x.o.x.o.x.o.x.o.', cow: '..o.......o.....' }, 4, 0.72);
    const dVerse = K.drums({ kick: 'X.....x.X...x...', snare: '....x.......x...', clap: '....o.......o...', hat: 'x.x.x.x.x.x.x.x.', open: '..o...o...o...o.', cow: '......o.......o.' }, 8, 0.84);
    const dChorus = [...K.drums({ kick: 'X...X...X...X...', snare: '....X.......X...', clap: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', open: '..x...x...x...x.', cow: '..o...o...o...o.' }, 8, 0.92),
        [49, 0, 400, 0.78], [49, 4 * BAR, 400, 0.62]];
    const dBridge = [...K.drums({ kick: 'X.......X.......', snare: '........x.......', hat: 'x...x...x...x...' }, 3, 0.56),
        ...K.shift(K.drums({ kick: 'X...x...X...x...', snare: 'o.o.x.x.x.x.X.X.' }, 1, 0.8), 3)];
    const dOutro = [...K.drums({ kick: 'X...x...X...x...', clap: '....x.......x...', hat: 'x.o.x.o.x.o.x.o.' }, 2, 0.78),
        [36, 2 * BAR, 120, 0.85], [49, 2 * BAR, 480, 0.76]];

    // ---- funk band ----
    const bassSlap = (c) => [[c.bass, 0, 2, 0.9], [c.bass + 12, 2, 2, 0.76], [c.bass, 4, 2, 0.7], [c.bass, 6, 2, 0.84], [c.bass + 12, 8, 2, 0.86], [c.bass + 10, 10, 2, 0.72], [c.bass, 12, 2, 0.82], [c.bass + 7, 14, 2, 0.78]];
    const bassHold = (c) => [[c.bass, 0, 14, 0.7]];
    const clavFunk = (v) => (c) => [2, 5, 10, 14].flatMap((pos) => c.clav.map((p) => [p, pos, 1, pos === 10 ? v + 0.1 : v]));
    const rhodesComp = (v) => (c) => [0, 6, 12].flatMap((pos, i) => c.rhodes.map((p) => [p, pos, i === 0 ? 5 : 3, v]));
    const padSwell = (v) => (c) => c.pad.map((p, i) => [p, 0, 16, v - i * 0.02]);
    const brassCounter = melody(
        'r/8 c5/2 d5/2 f5/4 | r/8 d5/2 e5/2 g5/4 | r/8 e5/2 g5/2 a5/4 | r/8 g5/2 e5/2 d5/4 | '
        + 'r/8 f5/2 a5/2 c6/4 | r/8 g5/2 b5/2 d6/4 | r/8 e5/2 g5/2 c6/4 | r/8 b5/4 g5/4', 8, { vel: 0.68 });

    const speech = (chip, extra) => Object.assign({ chip, speed: 1, glide: 0.03, vibratoDepth: 0.14, vibratoRate: 5.5, clock: 0 }, extra);
    const one = (at, bars, name, v) => ({ at, bars, name, notes: v.notes, text: v.text });

    K.add({
        id: 'electric-horizon', title: 'Electric Horizon', style: 'synth-funk disco', tempo: 120, bars: 44,
        master: { volume: 0.74, low: 1, mid: -0.5, high: 0.5, threshold: -14, ratio: 5, width: 1.08, plateSize: 0.5, plateDecay: 0.6, echoFeedback: 0.24, echoSync: '1/8' },
        tracks: [
            { name: 'Drums', instrument: 'drums-kit', volume: 0.44, params: { tone: 0.78, drive: 0.18, release: 0.12, reverb: 0.05 }, inserts: [{ type: 'softclip', mix: 0.3, drive: 0.25 }], clips: [
                { at: 0, bars: 4, name: 'intro', notes: dIntro },
                { at: [4, 20], bars: 8, name: 'verse', notes: dVerse },
                { at: [12, 32], bars: 8, name: 'chorus', notes: dChorus },
                { at: 28, bars: 4, name: 'bridge', notes: dBridge },
                { at: 40, bars: 4, name: 'outro', notes: dOutro }
            ] },
            { name: 'Slap Bass', instrument: 'bass-slap', volume: 0.24, pan: -0.05, params: { tone: 0.62, resonance: 0.24, drive: 0.22, release: 0.12 }, inserts: [{ type: 'eq3', mix: 1, low: 2, mid: -1.5, high: 1, freq: 900 }], clips: [
                { at: 0, bars: 4, name: 'intro', notes: perBar(INTRO, bassSlap) },
                { at: [4, 20], bars: 8, name: 'verse', notes: perBar(VERSE, bassSlap) },
                { at: [12, 32], bars: 8, name: 'chorus', notes: perBar(CHORUS, bassSlap) },
                { at: 28, bars: 4, name: 'bridge', notes: perBar(BRIDGE, bassHold) },
                { at: 40, bars: 4, name: 'outro', notes: perBar(OUTRO, bassHold) }
            ] },
            { name: 'Clavinet', instrument: 'key-clavinet-mk2', volume: 0.36, pan: -0.26, params: { tone: 0.68, release: 0.12, reverb: 0.14 }, inserts: [{ type: 'phaser', mix: 0.32, rate: 0.8, depth: 0.5 }], clips: [
                { at: 0, bars: 4, name: 'intro', notes: perBar(INTRO, clavFunk(0.28)) },
                { at: [4, 20], bars: 8, name: 'verse', notes: perBar(VERSE, clavFunk(0.32)) },
                { at: [12, 32], bars: 8, name: 'chorus', notes: perBar(CHORUS, clavFunk(0.36)) }
            ] },
            { name: 'Rhodes', instrument: 'key-rhodes-mk2', volume: 0.38, pan: 0.22, params: { tone: 0.72, release: 0.28, reverb: 0.2 }, inserts: [{ type: 'chorus', mix: 0.3, rate: 0.6, depth: 0.4 }], clips: [
                { at: [4, 20], bars: 8, name: 'verse', notes: perBar(VERSE, rhodesComp(0.3)) },
                { at: [12, 32], bars: 8, name: 'chorus', notes: perBar(CHORUS, rhodesComp(0.34)) },
                { at: 28, bars: 4, name: 'bridge', notes: perBar(BRIDGE, padSwell(0.36)) },
                { at: 40, bars: 4, name: 'outro', notes: perBar(OUTRO, padSwell(0.38)) }
            ] },
            { name: 'Juno Pad', instrument: 'pad-juno', volume: 0.34, pan: 0.12, params: { tone: 0.52, attack: 0.25, release: 0.6, reverb: 0.35 }, inserts: [{ type: 'chorus', mix: 0.4, rate: 0.5, depth: 0.42 }], clips: [
                { at: [12, 32], bars: 8, name: 'chorus', notes: perBar(CHORUS, padSwell(0.38)) },
                { at: 28, bars: 4, name: 'bridge', notes: perBar(BRIDGE, padSwell(0.42)) },
                { at: 40, bars: 4, name: 'outro', notes: perBar(OUTRO, padSwell(0.4)) }
            ] },
            { name: 'Brass', instrument: 'lead-brass', volume: 0.38, pan: 0.26, params: { tone: 0.68, attack: 0.025, release: 0.22, reverb: 0.24, delay: 0.16 }, inserts: [{ type: 'delay', mix: 0.18, time: 0.375, feedback: 0.28 }], clips: [
                { at: 32, bars: 8, name: 'final counter', notes: brassCounter }
            ] },
            { name: 'TI-99', speech: speech('ti99', { vibratoRate: 5.2 }), volume: 0.98, pan: -0.06, params: { reverb: 0.18 }, clips: [
                one(3, 1, 'count-in', countIn),
                one(4, 8, 'verse 1', verse1),
                one([12, 32], 8, 'chorus mid', chorus(1)),
                one(20, 8, 'verse 2', verse2),
                one(28, 4, 'bridge mid', bridge(1)),
                one(40, 4, 'outro mid', outro(1))
            ] },
            { name: 'SC-01', speech: speech('sc01', { vibratoRate: 5.8 }), volume: 0.88, pan: 0.18, params: { reverb: 0.18 }, clips: [
                one(4, 8, 'answers 1', ans1),
                one([12, 32], 8, 'chorus low', chorus(2)),
                one(20, 8, 'answers 2', ans2),
                one(40, 4, 'outro low', outro(2))
            ] },
            { name: 'AL2', speech: speech('al2', { vibratoRate: 5.5 }), volume: 0.9, pan: -0.18, params: { reverb: 0.16 }, clips: [
                one([12, 32], 8, 'chorus top', chorus(0)),
                one(28, 4, 'bridge top', bridge(0)),
                one(40, 4, 'outro top', outro(0))
            ] }
        ]
    });
})(globalThis);

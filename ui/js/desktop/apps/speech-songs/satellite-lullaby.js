// Lullaby for a Lost Satellite - a quiet ballad for Retro Speech (own composition, own lyrics).
// Key F major (written in G, sounding a whole tone lower) with borrowed minor chords (Cm, Eb), 72 BPM, 4/4 with a swaying triplet feel in the band, 29 bars (97 s).
// A ground station sings its old satellite to sleep, far out where no signal comes back. The SC-01 carries the song
// (slow vibrato, glide, long open vowels); in the last verse the AL2 joins as a soft second voice, a third below.
// Form (bars, 0-based): 0-1 intro (music box)  | 2-8 verse 1 (2 + 2 + 3-bar refrain)  | 9-15 verse 2 (celesta, shaker)
//   16-19 bridge "Are you there?" over Em Eb Cm D  | 20-26 verse 3 (second voice)  | 27-28 outro "good night".
// Chords: verse G Em C D C Cm G, bridge Em Eb Cm D, intro G D, outro Cm G.
(function (root) {
    const K = root.SynthStudioSpeechSongs;
    const { BAR, STEP } = K;
    const DOWN = -2; // everything sits a whole tone lower than the chord names say (G major sounds as F major): the SC-01 is clearest at E3 to C4
    const TRIP = 4 / 3; // a triplet eighth in sixteenths

    // ---- small local helpers ----
    function melody(text, bars, opt) {
        const total = String(text).split(/[\s|]+/).filter(Boolean).reduce((a, t) => a + Number(t.split('/')[1].replace(/[!?]/, '')), 0);
        if (total !== bars * 16) throw new Error('satellite-lullaby: melody has ' + total + ' sixteenths, expected ' + bars * 16 + ': ' + text.slice(0, 40));
        return K.line(text, Object.assign({ up: DOWN }, opt));
    }
    // Band notes from [pitch, position (sixteenths), length (sixteenths), velocity] per bar.
    const hit = (n, bar, pos, vel, len) => [n, Math.round(bar * BAR + pos * STEP), len || 90, vel];
    function perBar(chords, fn) {
        const out = [];
        chords.forEach((name, bar) => fn(CH[name], bar).forEach(([p, pos, len, vel]) => out.push([p + DOWN, Math.round(bar * BAR + pos * STEP), Math.max(30, Math.round(len * STEP) - 16), vel])));
        return out;
    }
    const CH = {
        G: { bass: 43, pad: [43, 50, 55, 59], box: [74, 79, 83, 86] },
        Em: { bass: 40, pad: [40, 47, 52, 55], box: [76, 79, 83, 88] },
        C: { bass: 36, pad: [48, 52, 55, 60], box: [72, 76, 79, 84] },
        D: { bass: 38, pad: [50, 54, 57, 62], box: [74, 78, 81, 86] },
        Cm: { bass: 36, pad: [48, 51, 55, 60], box: [72, 75, 79, 84] },
        Eb: { bass: 39, pad: [51, 55, 58, 62], box: [75, 79, 82, 87] },
    };
    const INTRO = ['G', 'D'], VERSE = ['G', 'Em', 'C', 'D', 'C', 'Cm', 'G'], BRIDGE = ['Em', 'Eb', 'Cm', 'D'], OUTRO = ['Cm', 'G'];

    // ---- voices ----
    const verse1 = {
        text: 'Ten-der star that went a-stray, no more sig-nals come my way, sleep, lit-tle sat-el-lite, good night.',
        notes: melody('d4/4 b3/4 d4/8 | b3/4 g3/2 a3/2 g3/8 | e4/4 d4/4 c4/4 g3/4 | d4/4 a3/4 f#3/8 | '
            + 'e4/8 d4/4 c4/4 | eb4/4 c4/4 g3/8 | d4/4 g3/12', 7),
    };
    const verse2 = {
        text: 'Once you showed me o-ceans wide, cit-ies glow-ing, side by side, sleep, lit-tle sat-el-lite, good night.',
        notes: melody('g3/4 b3/4 d4/4 b3/4 | e4/4 d4/4 b3/8 | g3/4 c4/4 e4/4 d4/4 | f#3/4 a3/4 d4/8 | '
            + 'e4/8 d4/4 c4/4 | eb4/4 c4/4 g3/8 | d4/4 g3/12', 7),
    };
    const verse3 = {
        text: 'Though no an-swer comes to me, you are held in mem-o-ry, sleep, lit-tle sat-el-lite, good night.',
        notes: melody('d4/4 b3/4 d4/4 e4/4 | e4/4 d4/4 b3/8 | e4/4 d4/4 c4/4 g3/4 | d4/4 a3/4 f#3/8 | '
            + 'e4/8 d4/4 c4/4 | eb4/4 c4/4 g3/8 | d4/4 g3/12', 7),
    };
    // The second voice of the last verse: a third or a fourth below, softer.
    const second = {
        text: verse3.text,
        notes: melody('b3/4 g3/4 b3/4 b3/4 | g3/4 b3/4 g3/8 | c4/4 a3/4 g3/4 e3/4 | a3/4 f#3/4 d3/8 | '
            + 'c4/8 a3/4 g3/4 | c4/4 g3/4 eb3/8 | b3/4 d3/12', 7, { vel: 0.55 }),
    };
    const bridge = {
        text: "Are you there? Can you hear? One soft word, I know you're near.",
        notes: melody('b3/4 e4/4 d4/8 | g3/4 bb3/4 eb4/8 | c4/4 eb4/4 c4/8 | a3/2 a3/2 d4/4 a3/8', 4, { vel: 0.7 }),
    };
    const outroTi = { text: 'good night.', notes: melody('eb4/8 r/8 | b3/12 r/4', 2, { vel: 0.7 }) };
    const outroSc = { text: 'good night.', notes: melody('c4/8 r/8 | g3/12 r/4', 2, { vel: 0.5 }) };

    // ---- band ----
    // Music box: twelve triplet eighths per bar (the 12/8 sway), the first of every beat a little louder.
    const boxIdx = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1];
    const boxFn = (v) => (c) => boxIdx.map((k, i) => [c.box[k], i * TRIP, TRIP, i % 3 === 0 ? v + 0.1 : v]);
    const boxSparse = (v) => (c) => [0, 3, 6, 9].map((i, n) => [c.box[[3, 1, 2, 0][n]], i * TRIP, 3 * TRIP, v]);
    const padFn = (v) => (c) => c.pad.map((p, i) => [p, 0, 16, v - i * 0.03]);
    const bassFn = (v) => (c) => [[c.bass, 0, 8, v], [c.bass + 7, 8, 7, v - 0.2]];
    const celesta = (v) => (c) => [[c.box[3], 0, 7, v], [c.box[1], 6, 6, v - 0.08], [c.box[2], 10, 6, v - 0.1]];
    // Heartbeat: lub-dub on every beat, the dub a triplet later. Shaker on the twelve triplets.
    function heartbeat(bar0, bars, vel, beats) {
        const out = [];
        for (let b = 0; b < bars; b++) for (const beat of beats || [0, 4, 8, 12]) {
            out.push(hit(36, bar0 + b, beat, vel), hit(36, bar0 + b, beat + TRIP, vel * 0.62));
        }
        return out;
    }
    const shaker = (bar0, bars, vel) => Array.from({ length: bars * 12 }, (_, i) => hit(70, bar0, i * TRIP, [vel, vel * 0.45, vel * 0.6][i % 3]));
    const drumsIntro = heartbeat(0, 1, 0.5);
    const drumsV1 = heartbeat(0, 7, 0.5);
    const drumsV2 = heartbeat(0, 7, 0.5).concat(shaker(0, 7, 0.42));
    const drumsBridge = heartbeat(0, 4, 0.45).concat(shaker(0, 4, 0.3));
    const drumsV3 = heartbeat(0, 7, 0.55).concat(shaker(0, 7, 0.45));
    const drumsOutro = heartbeat(0, 1, 0.45).concat(heartbeat(1, 1, 0.38, [0, 8]), [hit(36, 1, 12, 0.2)]);

    const speech = (chip, extra) => Object.assign({ chip, speed: 1, glide: 0.1, vibratoDepth: 0.3, vibratoRate: 4.6, clock: 0 }, extra);
    const one = (at, bars, name, v) => ({ at, bars, name, notes: v.notes, text: v.text });

    K.add({
        id: 'satellite-lullaby', title: 'Lullaby for a Lost Satellite', style: 'ballad', tempo: 72, bars: 29,
        master: { volume: 1.12, low: 1, mid: -0.5, high: -0.5, threshold: -16, ratio: 3, width: 1.1, plateSize: 0.72, plateDecay: 0.74, echoFeedback: 0.3, echoSync: '1/4' },
        tracks: [
            { name: 'Heartbeat', instrument: 'drums-kit', volume: 0.23, params: { tone: 0.35, release: 0.2, reverb: 0.1 }, clips: [
                { at: 1, bars: 1, name: 'intro', notes: drumsIntro }, { at: 2, bars: 7, name: 'verse 1', notes: drumsV1 }, { at: 9, bars: 7, name: 'verse 2', notes: drumsV2 },
                { at: 16, bars: 4, name: 'bridge', notes: drumsBridge }, { at: 20, bars: 7, name: 'verse 3', notes: drumsV3 }, { at: 27, bars: 2, name: 'outro', notes: drumsOutro }] },
            { name: 'Bass', instrument: 'bass-round', volume: 0.21, pan: -0.05, params: { tone: 0.45, drive: 0.3, attack: 0.02, release: 0.4, reverb: 0.05 }, clips: [
                { at: 2, bars: 7, name: 'verse 1', notes: perBar(VERSE, bassFn(0.55)) }, { at: [9], bars: 7, name: 'verse 2', notes: perBar(VERSE, bassFn(0.6)) },
                { at: 16, bars: 4, name: 'bridge', notes: perBar(BRIDGE, bassFn(0.5)) }, { at: 20, bars: 7, name: 'verse 3', notes: perBar(VERSE, bassFn(0.62)) },
                { at: 27, bars: 2, name: 'outro', notes: perBar(OUTRO, (c) => [[c.bass, 0, 15, 0.5]]) }] },
            { name: 'Music box', instrument: 'key-music-box', volume: 0.9, pan: 0.2, params: { tone: 0.6, release: 0.6, reverb: 0.4, delay: 0.25 }, inserts: [{ type: 'delay', mix: 0.2, time: 0.625, feedback: 0.3 }], clips: [
                { at: 0, bars: 2, name: 'intro', notes: perBar(INTRO, boxFn(0.57)) }, { at: 2, bars: 7, name: 'verse 1', notes: perBar(VERSE, boxFn(0.5)) },
                { at: 9, bars: 7, name: 'verse 2', notes: perBar(VERSE, boxFn(0.5)) }, { at: 16, bars: 4, name: 'bridge', notes: perBar(BRIDGE, boxSparse(0.53)) },
                { at: 20, bars: 7, name: 'verse 3', notes: perBar(VERSE, boxFn(0.5)) },
                { at: 27, bars: 2, name: 'outro', notes: perBar(['Cm'], boxSparse(0.26)).concat([[86 + DOWN, BAR, 1500, 0.3], [83 + DOWN, BAR + 6 * STEP, 1200, 0.25], [79 + DOWN, BAR + 12 * STEP, 400, 0.2]]) }] },
            { name: 'Celesta', instrument: 'key-celesta', volume: 1, pan: -0.2, params: { tone: 0.55, release: 0.8, reverb: 0.5 }, clips: [
                { at: 9, bars: 7, name: 'verse 2', notes: perBar(VERSE, celesta(0.3)) }, { at: 16, bars: 4, name: 'bridge', notes: perBar(BRIDGE, (c) => [[c.box[3], 0, 15, 0.38]]) },
                { at: 20, bars: 7, name: 'verse 3', notes: perBar(VERSE, celesta(0.32)) }] },
            { name: 'Pad', instrument: 'pad-warm-swell', volume: 0.7, pan: 0.1, params: { tone: 0.45, attack: 0.6, release: 1, reverb: 0.5 }, inserts: [{ type: 'chorus', mix: 0.4, rate: 0.35, depth: 0.45 }], clips: [
                { at: 0, bars: 2, name: 'intro', notes: perBar(INTRO, padFn(0.28)) }, { at: [2, 9, 20], bars: 7, name: 'verse', notes: perBar(VERSE, padFn(0.34)) },
                { at: 16, bars: 4, name: 'bridge', notes: perBar(BRIDGE, padFn(0.45)) }, { at: 27, bars: 2, name: 'outro', notes: perBar(OUTRO, padFn(0.36)) }] },
            { name: 'SC-01', speech: speech('sc01'), volume: 0.9, pan: -0.05, params: { reverb: 0.3, delay: 0.15 }, clips: [
                one(2, 7, 'verse 1', verse1), one(9, 7, 'verse 2', verse2), one(16, 4, 'bridge', bridge), one(20, 7, 'verse 3', verse3), one(27, 2, 'outro', outroTi)] },
            { name: 'AL2', speech: speech('al2', { glide: 0.12, vibratoDepth: 0.2, vibratoRate: 4.2 }), volume: 0.68, pan: 0.15, params: { reverb: 0.45, delay: 0.3 }, clips: [
                one(20, 7, 'second voice', second), one(27, 2, 'outro', outroSc)] },
        ],
    });
})(globalThis);

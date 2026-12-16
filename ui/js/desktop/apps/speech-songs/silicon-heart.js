// Silicon Heart - synth-pop anthem for Retro Speech (own composition, own lyrics).
// Key C major / A minor, 112 BPM, 4/4, 50 bars (107 s). A machine from 1981 is switched on after forty years in the attic.
// Form (bar numbers, 0-based):  0-3 intro (TI-99 counts in at bar 0)  | 4-11 verse 1 (AL2, SC-01 answers)
//   12-19 chorus (AL2 + TI-99 + SC-01 in three parts)  | 20-27 verse 2 (new words, fuller band)  | 28-35 chorus
//   36-39 half-time bridge (TI-99 alone over a pad)  | 40-47 last chorus (counter-melody, bigger drums)  | 48-49 outro.
// Chords: verse Am F C G Am Dm F G; chorus C G Am F C G F G; bridge Am F Dm G; outro F C.
(function (root) {
    const K = root.SynthStudioSpeechSongs;
    const { BAR, STEP } = K;
    const DOWN = -5; // everything sits a fourth lower than the chord names say (A minor is E minor): the chips are clearest low

    // ---- small local helpers ----
    // A melody string, one bar or phrase per '|', checked to fill whole bars.
    function melody(text, bars, opt) {
        const total = String(text).split(/[\s|]+/).filter(Boolean).reduce((a, t) => a + Number(t.split('/')[1].replace(/[!?]/, '')), 0);
        if (total !== bars * 16) throw new Error('silicon-heart: melody has ' + total + ' sixteenths, expected ' + bars * 16 + ': ' + text.slice(0, 40));
        return K.line(text, Object.assign({ vel: 0.9, up: DOWN }, opt));
    }
    // One part of a harmony table: rows are [top, mid, low, length] or ['r', length].
    function part(rows, k, bars) {
        return melody(rows.map((r) => (r[0] === 'r' ? 'r/' + r[1] : r[k] + '/' + r[3])).join(' '), bars);
    }
    // Band notes from [pitch, position (sixteenths), length (sixteenths), velocity] per bar.
    const hit = (n, bar, pos, vel) => [n, bar * BAR + Math.round(pos * STEP), 90, vel];
    function perBar(chords, fn) {
        const out = [];
        chords.forEach((name, bar) => fn(CH[name], bar, name).forEach(([p, pos, len, vel]) => out.push([p + DOWN, bar * BAR + Math.round(pos * STEP), Math.max(30, Math.round(len * STEP) - 16), vel])));
        return out;
    }
    const CH = {
        Am: { bass: 45, pad: [45, 52, 57, 60], arp: [72, 76, 81], stab: [52, 57, 60] },
        F: { bass: 41, pad: [41, 48, 53, 57], arp: [72, 77, 81], stab: [48, 53, 57] },
        C: { bass: 48, pad: [48, 52, 55, 60], arp: [72, 76, 79], stab: [52, 55, 60] },
        G: { bass: 43, pad: [43, 50, 55, 59], arp: [74, 79, 83], stab: [50, 55, 59] },
        Dm: { bass: 50, pad: [50, 53, 57, 60], arp: [74, 77, 81], stab: [53, 57, 62] },
    };
    const INTRO = ['Am', 'F', 'C', 'G'], VERSE = ['Am', 'F', 'C', 'G', 'Am', 'Dm', 'F', 'G'];
    const CHORUS = ['C', 'G', 'Am', 'F', 'C', 'G', 'F', 'G'], BRIDGE = ['Am', 'F', 'Dm', 'G'], OUTRO = ['F', 'C'];

    // ---- voices ----
    const verse1 = {
        text: 'For-ty years in a box up there, dust on my keys, ice in the air, then a hand and a click, a hum, some-thing in me starts to run.',
        notes: melody('e4/2 e4/2 e4/4 d4/2 c4/2 e4/4 | a3/2 c4/6 r/8 | e4/2 e4/2 g4/2 g4/6 e4/2 d4/2 | b3/2 d4/6 r/8 | '
            + 'a3/2 c4/2 e4/4 e4/2 d4/2 c4/4 | a3/2 d4/6 r/8 | a3/2 c4/2 c4/2 f4/4 f4/2 d4/2 r/2 | g4/8 r/8', 8),
    };
    const answer1 = {
        text: 'so long, no light, hel-lo, wake up',
        notes: melody('r/24 c4/4 f3/4 | r/24 b3/4 g3/4 | r/24 f3/4 a3/4 | r/24 b3/4 d4/4', 8),
    };
    const verse2 = {
        text: 'Mem-o-ry test, one more time, all of the bytes are still in line, deep in my rom, one old song, wait-ing for me to sing a-long.',
        notes: melody('e4/2 e4/2 e4/4 d4/2 c4/2 e4/4 | c4/8 r/8 | g4/2 e4/2 e4/2 g4/6 e4/2 d4/2 | b3/2 d4/6 r/8 | '
            + 'a3/2 c4/2 e4/4 e4/2 d4/2 c4/4 | d4/8 r/8 | a3/2 c4/2 c4/2 f4/4 f4/2 d4/2 r/2 | g4/2 a4/6 r/8', 8),
    };
    const answer2 = {
        text: 'read-y? all clear, play it, sing it',
        notes: melody('r/24 f3/4 a3/4 | r/24 b3/4 g3/4 | r/24 f3/4 a3/4 | r/24 b3/4 d4/4', 8),
    };

    // The chorus as a table: [top (AL2), mid (TI-99), low (SC-01), length in sixteenths].
    const chorusRows = [
        ['e4', 'c4', 'g3', 4], ['e4', 'c4', 'g3', 4], ['g4', 'e4', 'c4', 4], ['a4', 'e4', 'c4', 4], ['g4', 'e4', 'c4', 4], ['e4', 'c4', 'g3', 4],
        ['d4', 'b3', 'g3', 4], ['r', 2], ['e4', 'c4', 'a3', 2],
        ['e4', 'c4', 'a3', 2], ['g4', 'e4', 'c4', 4], ['e4', 'c4', 'a3', 2], ['c4', 'a3', 'e3', 4], ['e4', 'c4', 'a3', 4],
        ['a4', 'c4', 'f3', 12], ['r', 4],
        ['e4', 'c4', 'g3', 4], ['e4', 'c4', 'g3', 4], ['g4', 'e4', 'c4', 4], ['a4', 'e4', 'c4', 4], ['g4', 'e4', 'c4', 4], ['a4', 'e4', 'c4', 4],
        ['g4', 'd4', 'b3', 4], ['r', 2], ['d4', 'b3', 'g3', 2],
        ['a4', 'c4', 'f3', 4], ['a4', 'f4', 'c4', 2], ['f4', 'c4', 'a3', 2], ['f4', 'c4', 'a3', 4], ['a4', 'c4', 'f3', 4],
        ['d4', 'b3', 'g3', 4], ['g4', 'd4', 'b3', 12],
    ];
    const chorusText = 'Sil-i-con heart, start to beat, I re-mem-ber how to speak, sil-i-con heart, can you hear, the voice I was giv-en is here.';
    const chorus = (k) => ({ text: chorusText, notes: part(chorusRows, k, 8) });

    const countIn = { text: 'one, two, three, four!', notes: melody('e3/4 e3/4 e3/4 a3/4!', 1) };
    const bridge = {
        text: "For-ty years of si-lence, can't take my voice a-way.",
        notes: melody('c4/4 c4/4 e4/8 | a3/4 c4/4 a3/8 | a3/4 d4/4 f4/4 d4/4 | b3/4 d4/12', 4, { vel: 0.95 }),
    };
    const outroRows = [['a4', 'c4', 'f3', 4], ['a4', 'f4', 'c4', 4], ['f4', 'c4', 'a3', 8], ['e4', 'c4', 'g3', 12], ['r', 4]];
    const outro = (k) => ({ text: 'Sil-i-con heart.', notes: part(outroRows, k, 2) });

    // ---- drums ----
    const fill = (bar, from) => [hit(38, bar, from, 0.5), hit(38, bar, from + 1, 0.55), hit(38, bar, from + 2, 0.62), hit(38, bar, from + 3, 0.7),
        hit(50, bar, from + 4, 0.7), hit(45, bar, from + 5, 0.7), hit(41, bar, from + 6, 0.75), hit(41, bar, from + 7, 0.8)];
    const roll = (bar) => [hit(38, bar, 8, 0.45), hit(38, bar, 10, 0.5), hit(38, bar, 12, 0.6), hit(38, bar, 13, 0.65), hit(50, bar, 14, 0.7), hit(45, bar, 15, 0.78)];
    const crash = (bar, v) => hit(49, bar, 0, v || 0.7);
    const drumsIntro = [].concat(K.drums({ hat: 'x...x...x...x...' }, 1, 0.5),
        K.shift(K.drums({ hat: 'x.x.x.x.', kick: 'X.......' }, 2, 0.6), 1), K.shift(roll(0), 3));
    const drumsVerse1 = [].concat(
        K.drums({ kick: 'X.......x.x.....', rim: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.' }, 8, 0.8),
        roll(7));
    const drumsVerse2 = [].concat(
        K.drums({ kick: 'X.....x.X.x.....', snare: '....x.......x...', clap: '....o.......o...', hat: 'x.x.x.x.x.x.x.x.', open: '......o.......o.' }, 8, 0.85),
        [crash(0, 0.55)], fill(7, 8));
    const drumsChorus = [].concat(
        K.drums({ kick: 'X...X...X...X...', snare: '....x.......x...', clap: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', open: '..x...x...x...x.' }, 8, 0.9),
        [crash(0, 0.8), crash(4, 0.55)], roll(7).map(([p, t, d, v]) => [p, t, d, v * 0.9]));
    const drumsBridge = [].concat(
        K.drums({ kick: 'X.......', snare: '........x.......', hat: 'x...x...x...x...' }, 4, 0.45),
        K.shift(roll(0), 3).map(([p, t, d, v]) => [p, t, d, v * 0.85]));
    const drumsFinal = [].concat(
        K.drums({ kick: 'X...X...X...X...', snare: '....X.......X...', clap: '....x.......x...', hat: 'x.xxx.xxx.xxx.xx', open: '..x...x...x...x.' }, 8, 0.95),
        [crash(0, 0.9), crash(4, 0.8)], fill(3, 8), fill(7, 8));
    const drumsOutro = [hit(36, 0, 0, 0.9), hit(49, 0, 0, 0.85), hit(36, 1, 0, 0.7), hit(49, 1, 0, 0.5)];

    // ---- bass, pad, arp, stabs ----
    const bassSparse = (c) => [[c.bass, 0, 7, 0.8], [c.bass, 8, 3, 0.6], [c.bass + 12, 12, 3, 0.5]];
    const bassPulse = (c) => [0, 2, 4, 6, 8, 10, 12, 14].map((pos, i) => [c.bass + (i === 2 || i === 6 ? 12 : 0), pos, 2, i % 2 === 0 ? (i === 0 || i === 4 ? 0.85 : 0.72) : 0.55]);
    const bassHold = (c) => [[c.bass, 0, 16, 0.7]];
    const pad = (v) => (c) => c.pad.map((p, i) => [p, 0, 16, v - i * 0.02]);
    const arpFn = (v) => (c) => Array.from({ length: 16 }, (_, i) => [c.arp[[0, 1, 2, 1][i % 4]] , i, 1, i % 4 === 0 ? v + 0.1 : v]);
    const stabFn = (v) => (c) => [2, 6, 10, 14].flatMap((pos) => c.stab.map((p) => [p, pos, 1, pos === 6 ? v + 0.08 : v]));

    // Counter-melody of the last chorus, high above the three voices.
    const counter = melody('e5/4 g5/4 a5/4 g5/4 | d5/8 b4/4 d5/4 | c5/4 e5/4 a5/4 e5/4 | f5/8 c5/4 a4/4 | '
        + 'e5/4 g5/4 a5/4 g5/4 | g5/8 d5/4 b4/4 | a5/4 f5/4 c5/4 f5/4 | d5/4 b4/4 g5/8', 8, { vel: 0.7 });

    // The hook riff: five bright notes (a g e g a over Am), re-pitched to the chord. Written pitches, shifted by DOWN like everything else.
    const RIFF = { Am: [81, 79, 76, 79, 81], C: [79, 76, 72, 76, 79], F: [84, 81, 77, 81, 84], G: [83, 79, 74, 79, 83], Dm: [81, 77, 74, 77, 81] };
    const riffFull = (c, name) => RIFF[name].map((p, i) => [p, [0, 2, 4, 8, 10][i], [2, 2, 4, 2, 6][i], i === 4 ? 1 : 0.92]);
    const riffTag = (c, name) => [[RIFF[name][3], 12, 2, 0.92], [RIFF[name][4], 14, 2, 1]];
    const riffHook = (c, name) => [[RIFF[name][0], 8, 2, 0.9], [RIFF[name][1], 10, 2, 0.9], ...riffTag(c, name)];
    // plan: bars (relative to the clip) -> 'full' (five notes), 'hook' (four) or 'tag' (two)
    const riffNotes = (chords, plan) => perBar(chords, (c, bar, name) => (plan[bar] === 'full' ? riffFull(c, name) : plan[bar] === 'hook' ? riffHook(c, name) : plan[bar] === 'tag' ? riffTag(c, name) : []));
    const riffVerse = (chords) => riffNotes(chords, { 1: 'tag', 3: 'tag', 5: 'tag', 7: 'tag' });
    const riffChorus = (chords) => riffNotes(chords, { 1: 'hook', 3: 'hook', 5: 'hook', 7: 'hook' });
    const softKick = (notes) => notes.map(([p, t, d, v]) => (p === 36 ? [p, t, d, v * 0.62] : [p, t, d, v]));
    const speech = (chip, extra) => Object.assign({ chip, speed: 1, glide: 0.03, vibratoDepth: 0.14, vibratoRate: 5.5, clock: 0 }, extra);
    const one = (at, bars, name, v) => ({ at, bars, name, notes: v.notes, text: v.text });

    K.add({
        id: 'silicon-heart', title: 'Silicon Heart', style: 'synth-pop', tempo: 112, bars: 50,
        master: { volume: 0.7, low: 1, mid: -0.5, high: 0.5, threshold: -14, ratio: 4, width: 1.05, plateSize: 0.5, plateDecay: 0.6, echoFeedback: 0.25, echoSync: '1/8' },
        tracks: [
            { name: 'Drums', instrument: 'drums-kit', volume: 0.5, params: { tone: 0.8, drive: 0.15, release: 0.12, reverb: 0.05 }, inserts: [{ type: 'softclip', mix: 0.3, drive: 0.25 }], clips: [
                { at: 0, bars: 4, name: 'intro', notes: softKick(drumsIntro) }, { at: 4, bars: 8, name: 'verse 1', notes: softKick(drumsVerse1) },
                { at: [12, 28], bars: 8, name: 'chorus', notes: softKick(drumsChorus) }, { at: 20, bars: 8, name: 'verse 2', notes: softKick(drumsVerse2) },
                { at: 36, bars: 4, name: 'bridge', notes: softKick(drumsBridge) }, { at: 40, bars: 8, name: 'last chorus', notes: softKick(drumsFinal) },
                { at: 48, bars: 2, name: 'outro', notes: softKick(drumsOutro) }] },
            { name: 'Bass', instrument: 'bass-saw', volume: 0.17, pan: -0.05, params: { tone: 0.5, resonance: 0.25, drive: 0.4, release: 0.12, reverb: 0.02 }, clips: [
                { at: 2, bars: 2, name: 'intro', notes: perBar(INTRO.slice(2), bassHold) }, { at: 4, bars: 8, name: 'verse 1', notes: perBar(VERSE, bassSparse) },
                { at: [12, 28, 40], bars: 8, name: 'chorus', notes: perBar(CHORUS, bassPulse) }, { at: 20, bars: 8, name: 'verse 2', notes: perBar(VERSE, bassPulse) },
                { at: 36, bars: 4, name: 'bridge', notes: perBar(BRIDGE, bassHold) }, { at: 48, bars: 2, name: 'outro', notes: perBar(OUTRO, bassHold) }] },
            { name: 'Arp', instrument: 'lead-arp-pluck', volume: 0.5, pan: 0.3, params: { tone: 0.62, release: 0.1, reverb: 0.2, delay: 0.25 }, inserts: [{ type: 'delay', mix: 0.18, time: 0.402, feedback: 0.3 }], clips: [
                { at: 0, bars: 4, name: 'intro', notes: perBar(INTRO, arpFn(0.3)).filter((n) => n[1] >= BAR) },
                { at: 4, bars: 8, name: 'verse 1', notes: perBar(VERSE, arpFn(0.18)) }, { at: 20, bars: 8, name: 'verse 2', notes: perBar(VERSE, arpFn(0.24)) }, { at: [12, 28, 40], bars: 8, name: 'chorus', notes: perBar(CHORUS, arpFn(0.26)) }] },
            { name: 'Pad', instrument: 'pad-juno', volume: 0.36, pan: 0.15, params: { tone: 0.5, attack: 0.25, release: 0.6, reverb: 0.35 }, inserts: [{ type: 'chorus', mix: 0.4, rate: 0.5, depth: 0.4 }, { type: 'eq3', mix: 1, low: 0, mid: -3, high: 0, freq: 1800 }], clips: [
                { at: 0, bars: 4, name: 'intro', notes: perBar(INTRO, pad(0.34)) }, { at: [4, 20], bars: 8, name: 'verse', notes: perBar(VERSE, pad(0.36)) },
                { at: [12, 28, 40], bars: 8, name: 'chorus', notes: perBar(CHORUS, pad(0.42)) }, { at: 36, bars: 4, name: 'bridge', notes: perBar(BRIDGE, pad(0.25)) },
                { at: 48, bars: 2, name: 'outro', notes: perBar(OUTRO, pad(0.45)) }],
              automation: [[36, 'reverb', 0.35], [36.2, 'reverb', 0.6], [39.9, 'reverb', 0.6], [40, 'reverb', 0.35]] },
            { name: 'Stabs', instrument: 'key-dx7-tines', volume: 0.5, pan: -0.25, params: { tone: 0.6, release: 0.18, reverb: 0.15 }, clips: [
                { at: 4, bars: 8, name: 'verse 1', notes: perBar(VERSE, stabFn(0.26)) }, { at: 20, bars: 8, name: 'verse 2', notes: perBar(VERSE, stabFn(0.3)) }, { at: [12, 28, 40], bars: 8, name: 'chorus', notes: perBar(CHORUS, stabFn(0.32)) }] },
            { name: 'Lead', instrument: 'lead-pwm', volume: 0.42, pan: 0.2, params: { tone: 0.6, attack: 0.02, release: 0.3, reverb: 0.3, delay: 0.2 }, inserts: [{ type: 'delay', mix: 0.2, time: 0.402, feedback: 0.3 }], clips: [
                { at: 40, bars: 8, name: 'counter-melody', notes: counter }] },
            { name: 'Riff', instrument: 'lead-chiptune', volume: 1, pan: 0.25, params: { tone: 0.75, attack: 0.005, release: 0.15, reverb: 0.15, delay: 0.2 }, inserts: [{ type: 'delay', mix: 0.18, time: 0.402, feedback: 0.25 }], clips: [
                { at: 1, bars: 3, name: 'intro riff', notes: riffNotes(['F', 'C', 'G'], { 0: 'full', 1: 'full', 2: 'full' }) },
                { at: [4, 20], bars: 8, name: 'verse tags', notes: riffVerse(VERSE) }, { at: [12, 28, 40], bars: 8, name: 'chorus tags', notes: riffChorus(CHORUS) },
                { at: 48, bars: 2, name: 'outro riff', notes: riffNotes(OUTRO, { 0: 'full', 1: 'full' }) }] },
            { name: 'TI-99', speech: speech('ti99', { vibratoRate: 5.1 }), volume: 0.95, pan: -0.12, params: { reverb: 0.18 }, clips: [
                one(0, 1, 'count-in', countIn), one([12, 28, 40], 8, 'chorus mid', chorus(1)), one(36, 4, 'bridge solo', bridge), one(48, 2, 'outro', outro(1))] },
            { name: 'SC-01', speech: speech('sc01', { vibratoRate: 5.9 }), volume: 0.95, pan: 0.12, params: { reverb: 0.18 }, clips: [
                one(4, 8, 'verse 1', verse1), one(20, 8, 'verse 2', verse2), one([12, 28, 40], 8, 'chorus melody', chorus(0)), one(48, 2, 'outro', outro(0))] },
            { name: 'AL2', speech: speech('al2', { vibratoRate: 5.5 }), volume: 0.95, params: { reverb: 0.15 }, clips: [
                one(4, 8, 'answers', answer1), one(20, 8, 'answers', answer2), one([12, 28, 40], 8, 'chorus low', chorus(2)), one(48, 2, 'outro', outro(2))] },
        ],
    });
})(globalThis);

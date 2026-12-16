// Nachtstrom - dry electro for three speech chips. A minor, 122 BPM, 44 bars (about 86 s), loops.
// The city sleeps, the machines work on and rather enjoy it. The Votrax sings the lead, the AL2 doubles the hook an octave up,
// the TI-99 speaks single words as percussion, a glass lead answers between the lines.
//
// Form (bars from 0):
//   0-3    intro      bass, "an", count-in "eins zwei drei vier", ticks and kick from bar 2
//   4-11   verse 1    Votrax, sparse words from the TI-99, glass answers (chords Am F Dm E)
//   12-15  hook       Votrax + AL2 octave, tresillo words (chords Am G F E)
//   16-23  verse 2    other words, busier hats, four-on-the-floor kick, other answers
//   24-27  hook       with the full beat
//   28-31  breakdown  only Votrax and bass
//   32-39  hook x2    biggest: all layers, counter melody, crash
//   40-43  outro      layers leave, countdown "vier drei zwei eins aus", then "an" again
(function (root) {
    const K = root.SynthStudioSpeechSongs;
    const { line, drums, shift, times } = K;

    // ---- bass: one steady sequencer bar per chord, root and octave ----
    const bassBar = ([r, o]) => `${r}/2 ${r}/2 ${o}/2 ${r}/2 ${r}/2 ${r}/2 ${o}/2 ${r}/1 ${r}/1`;
    const CH = { Am: ['a1', 'a2'], F: ['f1', 'f2'], Dm: ['d2', 'd3'], E: ['e2', 'e3'], G: ['g1', 'g2'] };
    const bassOf = (names, opt) => line(names.map((n) => bassBar(CH[n])).join(' '), opt);
    const bassVerse = bassOf(['Am', 'F', 'Dm', 'E']);
    const bassHook = bassOf(['Am', 'G', 'F', 'E']);
    const bassSoft = bassOf(['Am', 'F', 'Dm', 'E'], { vel: 0.62 });
    const bassLoud = bassOf(['Am', 'G', 'F', 'E'], { vel: 0.92 });

    // ---- drums ----
    const ticks = drums({ hat: 'o...o...o...o...' }, 2, 0.8);
    const beatSparse = drums({ kick: 'X.......X.....x.', clap: '............x...', hat: '..o...o...o...o.' }, 4);
    const beatVerse2 = drums({ kick: 'X...x...X...x...', clap: '....x.......x...', hat: 'o.o.o.o.o.o.o.oo', open: '..............o.' }, 4, 0.9);
    const beatHook = drums({ kick: 'X...x...X...x...', clap: '....X.......X...', hat: 'o.o.o.o.o.o.o.o.', open: '..o...o...o...o.', rim: '.......x.......x' }, 4);
    const beatFinal = drums({ kick: 'X...X...X...X...', clap: '....X.......X...', hat: 'xoxoxoxoxoxoxoxo', open: '..o...o...o...o.', rim: '.......x.......x' }, 4, 1.02);
    const crash = drums({ crash: 'X' + '.'.repeat(15) }, 1);
    const fill = drums({ snare: 'o.o.o.o.o.o.oxxX' }, 1, 0.8);
    const outroBeat = drums({ kick: 'X.......X.......', hat: '..o...o...o...o.' }, 2, 0.8);

    // ---- glass lead: answers to the voice and a counter melody ----
    const ansF1 = line('c6/2 a5/2 f5/2 a5/2 c6/4 r/4', { vel: 1 });
    const ansE1 = line('b5/2 g#5/2 e5/2 g#5/2 b5/4 r/4', { vel: 1 });
    const ansF2 = line('a5/3 f5/3 c5/2 a4/2 c5/2 f5/4', { vel: 1 });
    const ansE2 = line('g#5/3 e5/3 b4/2 e5/2 g#5/2 b5/4', { vel: 1 });
    const introGlass = [...line('a4/2 c5/2 e5/2 c5/2 a4/2 c5/2 e5/2 c5/2', { at: 2, vel: 0.95 }), ...line('e5/2 g#5/2 b5/2 g#5/2 e5/2 g#5/2 b5/2 g#5/2', { at: 3, vel: 0.95 })];
    const verse1Glass = [...shift(ansF1, 1), ...shift(ansE1, 3), ...shift(ansF1, 5), ...shift(ansE1, 7)];
    const verse2Glass = [...shift(ansF2, 1), ...shift(ansE2, 3), ...shift(ansF2, 5), ...shift(ansE2, 7)];
    const hookAnswer = [...line('r/8 d6/2 b5/2 g5/2 b5/2', { at: 1 }), ...line('r/8 e6/2 b5/2 g#5/2 e5/2', { at: 3 })];
    // big hook: the arpeggio runs under the voice, answers stay in the gaps
    const arpAm = 'e5/1 a5/1 c6/1 a5/1 '.repeat(4), arpG = 'd5/1 g5/1 b5/1 g5/1 '.repeat(4), arpF = 'c5/1 f5/1 a5/1 f5/1 '.repeat(4), arpE = 'b4/1 e5/1 g#5/1 e5/1 '.repeat(4);
    const hookArp = [...line(arpAm, { at: 0, vel: 0.36 }), ...line(arpG, { at: 1, vel: 0.36 }).slice(0, 8), ...line(arpF, { at: 2, vel: 0.36 }), ...line(arpE, { at: 3, vel: 0.36 }).slice(0, 8)];
    const hookBig = [...hookArp, ...shift(hookAnswer, 0)];
    const outroGlass = [...line('a4/2 c5/2 e5/2 c5/2 a4/2 c5/2 e5/2 c5/2', { at: 0, vel: 0.95 }), ...shift(ansF1, 1),
        ...line('d5/2 f5/2 a5/2 f5/2 d5/2 f5/2 a5/2 f5/2', { at: 2, vel: 0.95 }), ...shift(ansE1, 3)];

    // ---- voices (text and notes in the same order). Short lines, long notes on the words that matter, pushes before the beat.
    // The recogniser understood the Votrax best an octave down and in short lines, so it sings at written pitch minus 12;
    // the AL2 doubles the hook at written pitch (an octave above the Votrax) and a TI-99 sings a third below. ----
    const down = (notes) => notes.map(([p, t, d, v]) => [p - 12, t, d, v]);
    const HOOK_TEXT = 'Wir sind noch an, wir sind noch an.';
    const hookNotes = [...line('e3/4 a3/4 c4/4 b3/12 r/8', { at: 0 }), ...line('a3/4 c4/4 a3/4 g#3/12 r/8', { at: 2 })];
    const hookTwice = [...hookNotes, ...shift(hookNotes, 4)];
    // third voice for the repeats: the TI-99 a third below, in chord tones
    const hookLow = [...line('c3/4 e3/4 a3/4 g3/12 r/8', { at: 0 }), ...line('f3/4 a3/4 f3/4 e3/12 r/8', { at: 2 })];
    const hookLowTwice = [...hookLow, ...shift(hookLow, 4)];

    const VERSE1_TEXT = 'Die Stadt schläft ein, kein Mensch ist wach, wir sind noch an, das macht uns Spaß.';
    const verse1 = [
        ...line('r/2 e3/2 a3/4 c4/4 a3/4', { at: 0 }),
        ...line('r/2 f3/2 a3/4 f3/2 d3/6', { at: 2 }),
        ...line('r/1 e3/3 a3/3 c4/3 a3/6', { at: 4 }),
        ...line('r/2 a3/2 g3/3 f3/3 d3/6', { at: 6 }),
    ];
    const VERSE2_TEXT = 'Die Uhr geht still, wir laufen mit, wir lieben das, wir sind zu Haus.';
    const verse2 = [
        ...line('r/1 e3/3 a3/4 c4/2 a3/6', { at: 0 }),
        ...line('r/2 a3/2 f3/4 a3/3 d3/5', { at: 2 }),
        ...line('r/2 e3/3 a3/3 c4/2 a3/6', { at: 4 }),
        ...line('r/1 a3/3 f3/3 a3/2 d3/7', { at: 6 }),
    ];
    const BREAK_TEXT = 'Es ist drei Uhr, kein Mensch sieht zu, wir sind ganz froh, und haben Ruh.';
    const breakNotes = [
        ...line('r/2 e3/2 a3/4 c4/4 a3/4', { at: 0 }),
        ...line('r/1 c4/3 a3/4 a3/3 f3/5', { at: 1 }),
        ...line('r/2 f3/2 a3/4 f3/4 d3/4', { at: 2 }),
        ...line('r/2 g#3/2 b3/4 g#3/2 e3/6', { at: 3 }),
    ];

    // ---- TI-99 words as percussion ----
    // tresillo "Strom Licht an" (3+3+2) on the chord root and fifth, in the second half of a bar
    const tiVerse1 = [...line('a2/4', { at: 1.5 }), ...line('e3/4', { at: 3.5 }), ...line('a2/4', { at: 5.5 }), ...line('e3/4', { at: 7.5 })];
    const tresilloBar = (at) => line('a2/3 e3/3 a2/2 a2/3 e3/3 e3/2', { at });
    const tiVerse2Notes = [...tresilloBar(1), ...tresilloBar(3), ...tresilloBar(5), ...tresilloBar(7)];
    const tiHook1 = [...line('r/8 g3/3 d3/3 g3/2', { at: 1 }), ...line('r/8 e3/3 b2/3 e3/2', { at: 3 })];
    const tiHookBig = [...line('r/8 g3/3 d3/3 g3/2', { at: 1 }), ...line('r/8 e3/3 b2/3 e3/2', { at: 3 }),
        ...line('r/8 g3/3 d3/3 g3/2', { at: 5 }), ...line('r/8 e3/3 b2/3 e3/2', { at: 7 })];
    const tiCountIn = line('a2/4 c3/4 e3/4 a3/4');
    const tiCountDown = line('e3/4 d3/4 c3/4 a2/4');

    const bassClips = [
        { at: 0, bars: 4, name: 'intro', notes: bassSoft },
        { at: [4, 8, 16, 20, 40], bars: 4, name: 'verse line', notes: bassVerse },
        { at: [12, 24], bars: 4, name: 'hook line', notes: bassHook },
        { at: 28, bars: 4, name: 'breakdown', notes: bassVerse },
        { at: [32, 36], bars: 4, name: 'big hook line', notes: bassLoud },
    ];
    const song = {
        id: 'nachtstrom', title: 'Nachtstrom', style: 'electro', tempo: 122, bars: 44,
        master: { volume: 0.7, low: 1, mid: -0.5, high: 0.5, threshold: -14, ratio: 5, width: 1.05, plateSize: 0.45, plateDecay: 0.55, echoFeedback: 0.2, echoSync: '1/8' },
        tracks: [
            { name: 'Drums', instrument: 'drums-kit', volume: 0.3, params: { tone: 0.7, resonance: 0.1, drive: 0.22, attack: 0.002, release: 0.1, reverb: 0.04, delay: 0 },
                inserts: [{ type: 'softclip', mix: 0.3, drive: 0.3 }],
                clips: [
                    { at: 2, bars: 2, name: 'ticks', notes: [...ticks, ...drums({ kick: 'X.......X.......' }, 2, 0.8)] },
                    { at: [4, 8], bars: 4, name: 'beat sparse', notes: beatSparse },
                    { at: 12, bars: 4, name: 'hook beat', notes: beatHook },
                    { at: [16, 20], bars: 4, name: 'beat verse 2', notes: beatVerse2 },
                    { at: 24, bars: 4, name: 'hook beat', notes: beatHook },
                    { at: 31, bars: 1, name: 'fill', notes: shift(fill, 0) },
                    { at: [32, 36], bars: 4, name: 'final beat', notes: beatFinal },
                    { at: [32, 36], bars: 1, name: 'crash', notes: crash },
                    { at: 40, bars: 2, name: 'outro beat', notes: outroBeat },
                ] },
            { name: 'Sub', instrument: 'bass-sub', volume: 0.06, params: { tone: 0.3, resonance: 0.1, drive: 0.1, attack: 0.003, release: 0.1, reverb: 0, delay: 0 },
                clips: bassClips },
            { name: 'Bass', instrument: 'bass-square', volume: 0.2, pan: -0.04, params: { tone: 0.4, resonance: 0.3, drive: 0.3, attack: 0.003, release: 0.1, reverb: 0.02, delay: 0 },
                inserts: [{ type: 'eq3', mix: 1, low: 1.5, mid: -2, high: -1, freq: 700 }],
                automation: [[0, 'tone', 0.5], [3.9, 'tone', 0.5], [4, 'tone', 0.3], [12, 'tone', 0.46], [16, 'tone', 0.32], [24, 'tone', 0.5], [28, 'tone', 0.28], [32, 'tone', 0.58], [40, 'tone', 0.5], [43.9, 'tone', 0.5]],
                clips: bassClips },
            { name: 'Glass', instrument: 'lead-crystal', volume: 0.75, pan: 0.22, params: { tone: 0.62, resonance: 0.2, drive: 0.05, attack: 0.004, release: 0.35, reverb: 0.28, delay: 0.22 },
                inserts: [{ type: 'delay', mix: 0.22, time: 0.369, feedback: 0.3 }],
                clips: [
                    { at: 0, bars: 4, name: 'intro', notes: introGlass },
                    { at: 4, bars: 8, name: 'answers 1', notes: verse1Glass },
                    { at: [12, 24], bars: 4, name: 'hook answers', notes: hookAnswer },
                    { at: 16, bars: 8, name: 'answers 2', notes: verse2Glass },
                    { at: [32, 36], bars: 4, name: 'hook big', notes: hookBig },
                    { at: 40, bars: 4, name: 'outro', notes: outroGlass },
                ] },
            { name: 'Votrax', speech: { chip: 'sc01', speed: 1, glide: 0.02, vibratoDepth: 0, vibratoRate: 5.5, clock: 0 }, volume: 1, pan: -0.1,
                params: { reverb: 0.1, delay: 0.06 },
                clips: [
                    { at: 4, bars: 8, name: 'verse 1', lang: 'de', text: VERSE1_TEXT, notes: down(verse1) },
                    { at: [12, 24], bars: 4, name: 'hook', lang: 'de', text: HOOK_TEXT, notes: down(hookNotes) },
                    { at: 16, bars: 8, name: 'verse 2', lang: 'de', text: VERSE2_TEXT, notes: down(verse2) },
                    { at: 28, bars: 4, name: 'breakdown', lang: 'de', text: BREAK_TEXT, notes: down(breakNotes) },
                    { at: 32, bars: 8, name: 'hook twice', lang: 'de', text: HOOK_TEXT + ' ' + HOOK_TEXT, notes: down(hookTwice) },
                ] },
            { name: 'TI-99 third', speech: { chip: 'ti99', speed: 1, glide: 0.02, vibratoDepth: 0.1, vibratoRate: 5.1, clock: 0 }, volume: 0.85, pan: -0.3,
                params: { reverb: 0.12, delay: 0.06 },
                clips: [
                    { at: 24, bars: 4, name: 'hook third', lang: 'de', text: HOOK_TEXT, notes: hookLow },
                    { at: 32, bars: 8, name: 'hook third twice', lang: 'de', text: HOOK_TEXT + ' ' + HOOK_TEXT, notes: hookLowTwice },
                ] },
            { name: 'AL2 octave', speech: { chip: 'al2', speed: 1, glide: 0.02, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 }, volume: 0.8, pan: 0.16,
                params: { reverb: 0.14, delay: 0.08 },
                clips: [
                    { at: [12, 24], bars: 4, name: 'hook up', lang: 'de', text: HOOK_TEXT, notes: hookNotes },
                    { at: 32, bars: 8, name: 'hook up twice', lang: 'de', text: HOOK_TEXT + ' ' + HOOK_TEXT, notes: hookTwice },
                ] },
            { name: 'TI-99 words', speech: { chip: 'ti99', speed: 1, glide: 0, vibratoDepth: 0, vibratoRate: 5.5, clock: 0 }, volume: 0.95, pan: 0.04,
                params: { reverb: 0.04, delay: 0.1 },
                clips: [
                    { at: 0, bars: 1, name: 'an', lang: 'de', text: 'an', notes: line('a2/6') },
                    { at: 3, bars: 1, name: 'count in', lang: 'de', text: 'eins zwei drei vier', notes: tiCountIn },
                    { at: 4, bars: 8, name: 'verse 1 words', lang: 'de', text: 'Strom Licht an aus', notes: tiVerse1 },
                    { at: 12, bars: 4, name: 'hook words', lang: 'de', text: 'Strom Licht an Strom Licht an', notes: tiHook1 },
                    { at: 16, bars: 8, name: 'verse 2 words', lang: 'de', text: ('Strom Licht an Strom Licht aus ').repeat(4).trim(), notes: tiVerse2Notes },
                    { at: 24, bars: 4, name: 'hook words', lang: 'de', text: 'Strom Licht an Strom Licht an', notes: tiHook1 },
                    { at: 32, bars: 8, name: 'big hook words', lang: 'de', text: 'Strom Licht an Strom Licht an Strom Licht an Strom Licht an', notes: tiHookBig },
                    { at: 41, bars: 1, name: 'outro words', lang: 'de', text: 'Strom Licht an', notes: line('r/8 a2/3 e3/3 a2/2') },
                    { at: 42, bars: 2, name: 'countdown', lang: 'de', text: 'vier drei zwei eins aus', notes: [...tiCountDown, ...line('a2/8', { at: 1 })] },
                ] },
        ],
    };
    // the voices lead: full velocity, the band sits well below them (levels measured on the real render)
    for (const t of song.tracks) if (t.speech) for (const c of t.clips) c.notes = c.notes.map(([p, s, d, v]) => [p, s, d, Math.min(1, v * 1.2)]);
    K.add(song);
})(globalThis);

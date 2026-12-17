// Nachtstrom - dry electro as a keyword song for three speech chips. A minor, 122 BPM, 44 bars (about 86 s), loops.
// At night the machines make music. German sentences are not understood by these chips, single strong words alone are, so the
// song is a call and response: the AL2 (the clearest on words, low around A2-E3) says a word, Votrax and TI-99 answer with the
// same word, and on the hook they stack up. Words: Nacht, Strom, Kontakt, Computer, Laser, Musik. The hook is "Nacht - Strom".
//
// Form (bars from 0):
//   0-3    intro      bass, glass arpeggio, ticks and kick from bar 2, first call "Nacht" / echo "Strom" in bar 3
//   4-11   verse 1    one word per bar: AL2 calls, Votrax (even bars) and TI-99 (odd bars) echo; glass answers (Am F Dm E)
//   12-15  hook       "Nacht - Strom" (AL2) / "Nacht - Strom" (Votrax) / again / "Kontakt" with the Votrax stacked (Am G F E)
//   16-23  verse 2    other order of words, pushed calls, echoes on the off-beat with the chips swapped, busier beat
//   24-27  hook       + AL2 an octave up, TI-99 stacks on "Kontakt"
//   28-31  breakdown  only voices and bass: Nacht, Strom, Computer, Musik
//   32-39  hook x2    biggest: AL2 octave, Votrax and TI-99 both echo, arpeggio and counter melody, crash
//   40-43  outro      layers leave: Computer, Laser, Strom, Nacht, then the loop starts again with "Nacht"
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
    const soft = (notes) => notes.map(([p, t, d, v]) => [p, t, d, v * 0.7]);   // between the sung lines the glass stays below the voice
    const verse1Glass = soft([...shift(ansF1, 1), ...shift(ansE1, 3), ...shift(ansF1, 5), ...shift(ansE1, 7)]);
    const verse2Glass = soft([...shift(ansF2, 1), ...shift(ansE2, 3), ...shift(ansF2, 5), ...shift(ansE2, 7)]);
    const hookAnswer = [...line('r/8 d6/2 b5/2 g5/2 b5/2', { at: 1 }), ...line('r/8 e6/2 b5/2 g#5/2 e5/2', { at: 3 })];
    // big hook: the arpeggio runs under the voice, answers stay in the gaps
    const arpAm = 'e5/1 a5/1 c6/1 a5/1 '.repeat(4), arpG = 'd5/1 g5/1 b5/1 g5/1 '.repeat(4), arpF = 'c5/1 f5/1 a5/1 f5/1 '.repeat(4), arpE = 'b4/1 e5/1 g#5/1 e5/1 '.repeat(4);
    const hookArp = [...line(arpAm, { at: 0, vel: 0.36 }), ...line(arpG, { at: 1, vel: 0.36 }).slice(0, 8), ...line(arpF, { at: 2, vel: 0.36 }), ...line(arpE, { at: 3, vel: 0.36 }).slice(0, 8)];
    const hookBig = [...hookArp, ...shift(hookAnswer, 0)];
    const outroGlass = [...line('a4/2 c5/2 e5/2 c5/2 a4/2 c5/2 e5/2 c5/2', { at: 0, vel: 0.95 }), ...shift(ansF1, 1),
        ...line('d5/2 f5/2 a5/2 f5/2 d5/2 f5/2 a5/2 f5/2', { at: 2, vel: 0.95 }), ...shift(ansE1, 3)];

    // ---- keywords: German sentences are not understood by the chips, single strong words alone are. So the song is written as a
    // call and response in the style of a spoken-word electro: the AL2 says a word first (it is the clearest on words, around
    // A2-E3), Votrax or TI-99 answer with the same word. Words that were understood alone: Nacht, Strom, Kontakt, Computer, Musik, Laser.
    const TONES = {   // low / middle / high chord tone, kept near A2-E2 where the AL2 was understood
        Am: { l: 'e2', m: 'a2', h: 'c3' }, F: { l: 'f2', m: 'a2', h: 'c3' }, Dm: { l: 'f2', m: 'a2', h: 'd3' },
        E: { l: 'e2', m: 'g#2', h: 'b2' }, G: { l: 'g2', m: 'b2', h: 'd3' },
    };
    const SHAPE = { Nacht: 'm/6', Strom: 'h/6', Kontakt: 'm/3 l/5', Computer: 'm/3 h/2 l/3', Laser: 'h/3 m/5', Musik: 'm/3 h/5' };
    // one word on a chord; at = bar position, shape overrides the standard rhythm (l, m, h are chord tones)
    const say = (word, chord, at, shape, up) => ({
        word, notes: line((shape || SHAPE[word]).replace(/[lmh]/g, (c) => TONES[chord][c]), { at, up: up || 0 }),
    });
    const sing = (items) => {
        const sorted = items.slice().sort((a, b) => a.notes[0][1] - b.notes[0][1]);
        return { text: sorted.map((i) => i.word).join(', '), notes: sorted.flatMap((i) => i.notes) };
    };
    const VERSE_CHORDS = ['Am', 'F', 'Dm', 'E', 'Am', 'F', 'Dm', 'E'];
    // eight bars, one word per bar: the AL2 calls in the first half of the bar, the echo answers in the second half
    const verseCalls = (words, push) => words.map((w, i) => say(w, VERSE_CHORDS[i], i, push ? 'r/2 ' + SHAPE[w] : null));
    const verseEchoes = (words, who, offset) => words.map((w, i) => (who(i) ? say(w, VERSE_CHORDS[i], i + offset) : null)).filter(Boolean);
    const VERSE1 = ['Nacht', 'Strom', 'Kontakt', 'Computer', 'Laser', 'Musik', 'Musik', 'Nacht'];
    const VERSE2 = ['Strom', 'Nacht', 'Laser', 'Kontakt', 'Strom', 'Musik', 'Laser', 'Nacht'];
    const BREAK = ['Nacht', 'Strom', 'Computer', 'Musik'];
    const even = (i) => i % 2 === 0, odd = (i) => i % 2 === 1;
    const v1AL2 = sing(verseCalls(VERSE1)), v1Votrax = sing(verseEchoes(VERSE1, even, 0.5)), v1TI = sing(verseEchoes(VERSE1, odd, 0.5));
    // verse 2 is pushed: the calls start an eighth late and the echoes sit on the off-beat, with the chips swapped
    const v2AL2 = sing(verseCalls(VERSE2, true)), v2Votrax = sing(verseEchoes(VERSE2, odd, 0.625)), v2TI = sing(verseEchoes(VERSE2, even, 0.625));
    const brAL2 = sing(BREAK.map((w, i) => say(w, VERSE_CHORDS[i], i)));
    const brVotrax = sing(BREAK.map((w, i) => say(w, VERSE_CHORDS[i], i + 0.5)));
    // the hook, four bars on Am G F E: "Nacht - Strom" (AL2), answered by "Nacht - Strom" (Votrax), again, then "Kontakt" with the stack
    const callHook = (up) => [say('Nacht', 'Am', 0, 'l/6', up), say('Strom', 'Am', 0.5, 'h/6', up), say('Nacht', 'F', 2, 'l/6', up), say('Strom', 'F', 2.5, 'h/6', up), say('Kontakt', 'E', 3, null, up)];
    const echoHook = () => [say('Nacht', 'G', 1, 'l/6'), say('Strom', 'G', 1.5, 'h/6')];
    const stackHook = () => [say('Kontakt', 'E', 3.5)];
    const twice = (items) => items.map((i) => ({ word: i.word, notes: [...i.notes] })).concat(items.map((i) => ({ word: i.word, notes: shift(i.notes, 4) })));
    const hookAL2 = sing(callHook()), hookAL2x2 = sing(twice(callHook()));
    const hookUp = sing(callHook(12).filter((i) => i.word !== 'Kontakt')), hookUpx2 = sing(twice(callHook(12).filter((i) => i.word !== 'Kontakt')));
    const hookVotrax = sing([...echoHook(), ...stackHook()]), hookVotraxx2 = sing(twice([...echoHook(), ...stackHook()]));
    const hookTI = sing(stackHook()), hookTIx2 = sing(twice([...echoHook(), ...stackHook()]));
    const intro = { al2: sing([say('Nacht', 'E', 3)]), votrax: sing([say('Strom', 'E', 3.5)]) };
    const outro = {
        al2: sing([say('Computer', 'Am', 0), say('Laser', 'F', 1), say('Strom', 'Dm', 2), say('Nacht', 'E', 3, 'm/12')]),
        votrax: sing([say('Computer', 'Am', 0.5), say('Strom', 'Dm', 2.5)]), ti: sing([say('Laser', 'F', 1.5)]),
    };

    const bassClips = [
        { at: 0, bars: 4, name: 'intro', notes: bassSoft },
        { at: [4, 8, 16, 20, 40], bars: 4, name: 'verse line', notes: bassVerse },
        { at: [12, 24], bars: 4, name: 'hook line', notes: bassHook },
        { at: 28, bars: 4, name: 'breakdown', notes: bassVerse },
        { at: [32, 36], bars: 4, name: 'big hook line', notes: bassLoud },
    ];
    const song = {
        id: 'nachtstrom', title: 'Nachtstrom', style: 'electro', tempo: 122, bars: 44,
        master: { volume: 0.77, low: 1, mid: -0.5, high: 0.5, threshold: -14, ratio: 5, width: 1.05, plateSize: 0.45, plateDecay: 0.55, echoFeedback: 0.2, echoSync: '1/8' },
        tracks: [
            { name: 'Drums', instrument: 'drums-kit', volume: 0.22, params: { tone: 0.7, resonance: 0.1, drive: 0.22, attack: 0.002, release: 0.1, reverb: 0.04, delay: 0 },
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
            { name: 'AL2 lead', speech: { chip: 'al2', speed: 1, glide: 0.02, vibratoDepth: 0.1, vibratoRate: 5.5, clock: 0 }, volume: 0.91, pan: 0.1,
                params: { reverb: 0.12, delay: 0.06 },
                clips: [
                    { at: 0, bars: 4, name: 'intro call', lang: 'de', ...intro.al2 },
                    { at: 4, bars: 8, name: 'verse 1', lang: 'de', ...v1AL2 },
                    { at: [12, 24], bars: 4, name: 'hook call', lang: 'de', ...hookAL2 },
                    { at: 16, bars: 8, name: 'verse 2', lang: 'de', ...v2AL2 },
                    { at: 28, bars: 4, name: 'breakdown', lang: 'de', ...brAL2 },
                    { at: 32, bars: 8, name: 'hook call twice', lang: 'de', ...hookAL2x2 },
                    { at: 40, bars: 4, name: 'outro', lang: 'de', ...outro.al2 },
                ] },
            { name: 'AL2 octave', speech: { chip: 'al2', speed: 1, glide: 0.02, vibratoDepth: 0.15, vibratoRate: 5.7, clock: 0 }, volume: 0.73, pan: 0.4,
                params: { reverb: 0.14, delay: 0.08 },
                clips: [
                    { at: 24, bars: 4, name: 'hook call up', lang: 'de', ...hookUp },
                    { at: 32, bars: 8, name: 'hook call up twice', lang: 'de', ...hookUpx2 },
                ] },
            { name: 'Votrax', speech: { chip: 'sc01', speed: 1, glide: 0.02, vibratoDepth: 0, vibratoRate: 5.5, clock: 0 }, volume: 0.91, pan: -0.2,
                params: { reverb: 0.1, delay: 0.06 },
                clips: [
                    { at: 0, bars: 4, name: 'intro echo', lang: 'de', ...intro.votrax },
                    { at: 4, bars: 8, name: 'verse 1 echoes', lang: 'de', ...v1Votrax },
                    { at: [12, 24], bars: 4, name: 'hook echo', lang: 'de', ...hookVotrax },
                    { at: 16, bars: 8, name: 'verse 2 echoes', lang: 'de', ...v2Votrax },
                    { at: 28, bars: 4, name: 'breakdown echoes', lang: 'de', ...brVotrax },
                    { at: 32, bars: 8, name: 'hook echo twice', lang: 'de', ...hookVotraxx2 },
                    { at: 40, bars: 4, name: 'outro echoes', lang: 'de', ...outro.votrax },
                ] },
            { name: 'TI-99', speech: { chip: 'ti99', speed: 1, glide: 0.02, vibratoDepth: 0.05, vibratoRate: 5.1, clock: 0 }, volume: 0.73, pan: 0.0,
                params: { reverb: 0.1, delay: 0.1 },
                clips: [
                    { at: 4, bars: 8, name: 'verse 1 echoes', lang: 'de', ...v1TI },
                    { at: 16, bars: 8, name: 'verse 2 echoes', lang: 'de', ...v2TI },
                    { at: 24, bars: 4, name: 'hook stack', lang: 'de', ...hookTI },
                    { at: 32, bars: 8, name: 'hook echo and stack', lang: 'de', ...hookTIx2 },
                    { at: 40, bars: 4, name: 'outro echo', lang: 'de', ...outro.ti },
                ] },
        ],
    };
    // the voices lead: full velocity, the band sits well below them (levels measured on the real render)
    for (const t of song.tracks) if (t.speech) for (const c of t.clips) c.notes = c.notes.map(([p, s, d, v]) => [p, s, d, Math.min(1, v * 1.2)]);
    K.add(song);
})(globalThis);

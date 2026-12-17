// Three Chip Choir - three old speech chips meet again and find out that together they are a choir. English, 96 BPM, 34 bars (about 85 s).
// Almost a cappella: only a soft kick, finger snaps (rim, clap) and a sub bass sit below the three chips.
//
// Form (bars from 0):
//   0-13   round     C major. One 8-bar melody, entries every two bars: Votrax an octave down (0), TI-99 an octave down (2),
//                    AL2 (4), Votrax (6), so that the clearest voices set the words first; every voice sings it once, so the voices drop out in the same order.
//                    The melody is built over the grid |C Am|F G| (two beats each), so it fits itself at any entry.
//                    Snaps from bar 8.
//   14-21  chorale   AL2 sings four-voice chords (one chord per syllable); Votrax sings the words on the tenor line an octave down, TI-99 hums the bass.
//                    Sub bass, soft kick and snaps.
//   22-23  bridge    "oh, ah" on G and A7 turns the key to D major
//   24-33  finale    D major, eight voices: AL2 four-part chords, Votrax doubles bass and tenor at written pitch, TI-99 alto and
//                    soprano an octave down; a tag passes "one, voice, one" from chip to chip before the last chord.
//                    The last chord rings out over bars 32-33; the loop returns to the solo TI-99.
(function (root) {
    const K = root.SynthStudioSpeechSongs;
    const { line, drums, shift } = K;
    const STEP = K.STEP;

    // ---- the round: melody over the grid |C Am|F G| per two bars (a note per syllable) ----
    const ROUND_TEXT = 'Three old chips, three old chips, sing a song, sing a-long, one comes in, one comes in, round and round, we be-gin.';
    const roundMelody = (up, vel) => line([
        'g3/4 c4/4 a3/8 | a3/4 c4/4 b3/8',      // Three old chips, three old chips,
        'e4/4 c4/4 a3/8 | c4/4 a3/4 g3/8',      // sing a song, sing a-long,
        'g3/4 c4/4 e4/8 | c4/4 a3/4 d4/8',      // one comes in, one comes in,
        'e4/4 g3/4 c4/8 | a3/4 c4/4 b3/8',      // round and round, we be-gin.
    ].join(' | '), { up, vel });

    // ---- chorale and finale: one row per syllable "word chord voicing(B,T,A,S) sixteenths"; a trailing '-' joins syllables of a word ----
    const parse = (rows) => rows.map((r) => {
        const [word, chord, voices, len, solo] = r.split(' ');
        return { word, chord, v: voices.split(',').map(Number), len: Number(len), solo };
    });
    const textOf = (rows) => rows.map((r) => r.word + (r.word.endsWith('-') ? '' : ' ')).join('').trim().replace(/-$/, '');
    const chorale = parse([
        'Low C 48,55,60,64 4', 'and Am 45,57,60,64 4', 'high F 53,57,60,65 4', 'and Dm 50,57,62,65 4',
        'in G 47,55,62,67 4', 'be- G7 47,55,62,65 4', 'tween, C 48,55,60,64 8',
        'this Am 45,57,60,64 2', 'is Am 45,57,60,64 2', 'the F 45,57,60,65 4', 'best C 48,55,60,64 8',
        'we\'ve Dm 50,53,57,62 4', 'ev- Dm 50,53,57,62 2', 'er G 50,55,59,62 2', 'been, C 48,55,60,64 8',
        'hold F 53,57,60,65 4', 'the F 53,57,60,65 4', 'chord, C 48,55,60,64 8',
        'hold Am 45,57,60,64 4', 'it Am 45,57,60,64 4', 'long, G 47,55,62,67 8',
        'three C 48,55,60,64 4', 'small Em 52,55,59,64 4', 'chips Am 52,57,60,64 4', 'make F 53,57,60,69 4',
        'one Dm 50,57,62,65 4', 'big G 47,55,62,67 4', 'song. C 48,55,64,67 8',
    ]);
    const bridge = parse(['oh, G 47,55,62,67 16', 'ah A7 45,52,61,67 16']);
    const finale = parse([
        'Sing D 50,57,62,66 4', 'it D 50,57,62,66 4', 'loud, G 55,59,62,67 8',
        'sing Em 52,59,64,67 4', 'it Em 52,59,64,67 4', 'clear, A 52,61,64,69 8',
        'three D 50,62,66,69 4', 'old Em 52,59,64,67 4', 'chips G 55,59,62,67 4', 'are A 52,57,61,69 4',
        'glad A 52,57,61,69 4', 'you\'re A7 52,55,61,64 4', 'here, D 50,57,62,66 8',
        'round G 50,59,62,67 4', 'and D 50,57,62,66 4', 'round, A 52,57,61,64 8',
        'round Em 52,55,59,64 4', 'and A 52,57,61,64 4', 'round, D 50,57,62,66 8',
        'three D 50,57,62,66 4', 'old G 50,59,62,67 4', 'chips, D 50,57,62,66 4', 'one A 45,57,61,64 4 sc01',
        'voice, G 47,55,62,67 4 ti99', 'one A 45,52,61,69 4 al2', 'sound! D 50,54,62,69 40',
    ]);

    const NAMES = ['c', 'c#', 'd', 'd#', 'e', 'f', 'f#', 'g', 'g#', 'a', 'a#', 'b'];
    const nn = (m) => NAMES[m % 12] + (Math.floor(m / 12) - 1);
    // notes of a row list that starts at `bar`: pick(voicing) returns the pitches sung on that syllable
    const notesOf = (rows, pick, opt) => {
        const o = Object.assign({ vel: 0.88, gap: 24 }, opt);
        let t = 0;
        const out = [];
        for (const r of rows) {
            for (const p of pick(r)) out.push([p, t, Math.max(30, r.len * STEP - o.gap), o.vel]);
            t += r.len * STEP;
        }
        return out;
    };
    const SATB = (r) => r.v;
    // Finale: Votrax sings bass and tenor at written pitch, TI-99 alto and soprano an octave down. The tag ("one", "voice", "one")
    // goes round the chips one by one: Votrax, TI-99, AL2, then all eight on "sound".
    const finaleParts = {
        sc01: (r) => (!r.solo ? [r.v[0], r.v[1]] : r.solo === 'sc01' ? [r.v[1]] : []),
        ti99: (r) => (!r.solo ? [r.v[2] - 12, r.v[3] - 12] : r.solo === 'ti99' ? [r.v[2]] : []),
        al2: (r) => (!r.solo || r.solo === 'al2' ? r.v : []),
    };
    const sungBy = (rows, chip) => { const mine = rows.filter((r) => finaleParts[chip](r).length); return { text: textOf(mine), notes: notesOf(rows, finaleParts[chip], { vel: chip === 'al2' ? 0.95 : 0.8 }) }; };
    const tenorDown = (r) => [r.v[1] - 12], bassVoice = (r) => [r.v[0]];
    const ROOT = { C: 0, Am: 9, F: 5, Dm: 2, G: 7, G7: 7, Em: 4, D: 2, A: 9, A7: 9 };
    const rootOf = (r) => [36 + ROOT[r.chord]];
    // a hum: one syllable, every following note continues the vowel
    const hum = (rows, vowel) => vowel + ' ~'.repeat(rows.length - 1);

    // sub bass: the root of every chord
    const bassRound = line('c2/8 a1/8 f2/8 g2/8', { vel: 0.6, gap: 40 });
    const subRoots = (rows, vel) => notesOf(rows, rootOf, { vel, gap: 60 });

    // ---- the band below the chips: kick, finger snaps ----
    const snapsRound = drums({ rim: '....x.......x...', clap: '....o.......o...' }, 6, 1);
    const beatChorale = drums({ kick: 'o.......o.......', rim: '....X.......X...', clap: '....x.......x...' }, 8, 1);
    const bridgeBeat = [...drums({ kick: 'x...............' }, 1, 0.8), ...shift(drums({ kick: 'x...x...x...x...', rim: 'o.o.o.o.o.x.x.xx' }, 1, 0.9), 1)];
    const beatFinale = drums({ kick: 'o...o...o...o...', rim: '....X.......X...', clap: '..x...x...x...x.' }, 8, 1);
    const lastHit = drums({ kick: 'X...............', rim: 'X...............', clap: 'x...............' }, 1, 1);

    K.add({
        id: 'three-chip-choir', title: 'Three Chip Choir', style: 'a cappella', tempo: 96, bars: 34,
        master: { volume: 1.05, low: 1, mid: 0, high: 0.5, threshold: -12, ratio: 4, width: 1.1, plateSize: 0.6, plateDecay: 0.62, echoFeedback: 0.15, echoSync: '1/8' },
        tracks: [
            { name: 'Kick and snaps', instrument: 'drums-kit', volume: 0.45, params: { tone: 0.55, resonance: 0.05, drive: 0.1, attack: 0.002, release: 0.1, reverb: 0.1, delay: 0 },
                clips: [
                    { at: 8, bars: 6, name: 'snaps', notes: snapsRound },
                    { at: 14, bars: 8, name: 'chorale beat', notes: beatChorale },
                    { at: 22, bars: 2, name: 'bridge', notes: bridgeBeat },
                    { at: 24, bars: 8, name: 'finale beat', notes: beatFinale },
                    { at: 32, bars: 1, name: 'last hit', notes: lastHit },
                ] },
            { name: 'Sub bass', instrument: 'bass-round', volume: 0.15, params: { tone: 0.3, resonance: 0.1, drive: 0.1, attack: 0.01, release: 0.2, reverb: 0.02, delay: 0 },
                clips: [
                    { at: [8, 10, 12], bars: 2, name: 'round roots', notes: bassRound },
                    { at: 14, bars: 8, name: 'chorale roots', notes: subRoots(chorale, 0.55) },
                    { at: 22, bars: 2, name: 'bridge roots', notes: subRoots(bridge, 0.6) },
                    { at: 24, bars: 10, name: 'finale roots', notes: subRoots(finale, 0.6) },
                ] },
            { name: 'TI-99 lead', speech: { chip: 'ti99', speed: 1, glide: 0.04, vibratoDepth: 0.12, vibratoRate: 5.2, clock: 0 }, volume: 1, pan: -0.5,
                params: { reverb: 0.22, delay: 0.04 },
                clips: [
                                        { at: 14, bars: 8, name: 'bass hum', lang: 'en', text: hum(chorale, '[UW1]'), notes: notesOf(chorale, bassVoice, { vel: 0.55, gap: 0 }) },
                ] },
            { name: 'AL2 high', speech: { chip: 'al2', speed: 1, glide: 0.04, vibratoDepth: 0.15, vibratoRate: 5.6, clock: 0 }, volume: 0.57, pan: 0.5,
                params: { reverb: 0.22, delay: 0.04 },
                clips: [
                    { at: 4, bars: 8, name: 'round voice 3', lang: 'en', text: ROUND_TEXT, notes: roundMelody(0, 0.8) },
                ] },
            { name: 'Votrax high', speech: { chip: 'sc01', speed: 1, glide: 0.03, vibratoDepth: 0.1, vibratoRate: 5.7, clock: 0 }, volume: 0.78, pan: -0.5,
                params: { reverb: 0.2, delay: 0.04 },
                clips: [
                    { at: 6, bars: 8, name: 'round voice 4', lang: 'en', text: ROUND_TEXT, notes: roundMelody(0, 0.74) },
                ] },
            { name: 'Votrax low', speech: { chip: 'sc01', speed: 1, glide: 0.03, vibratoDepth: 0.1, vibratoRate: 5, clock: 0 }, volume: 0.82, pan: -0.15,
                params: { reverb: 0.2, delay: 0.04 },
                clips: [
                    { at: 0, bars: 8, name: 'round voice 1', lang: 'en', text: ROUND_TEXT, notes: roundMelody(-12, 1) },
                    { at: 14, bars: 8, name: 'tenor words', lang: 'en', text: textOf(chorale), notes: notesOf(chorale, tenorDown, { vel: 0.9 }) },
                    { at: 24, bars: 10, name: 'finale doubles', lang: 'en', text: sungBy(finale, 'sc01').text, notes: sungBy(finale, 'sc01').notes },
                ] },
            { name: 'TI-99 low', speech: { chip: 'ti99', speed: 1, glide: 0.04, vibratoDepth: 0.14, vibratoRate: 4.8, clock: 0 }, volume: 0.78, pan: 0.3,
                params: { reverb: 0.22, delay: 0.04 },
                clips: [
                    { at: 2, bars: 8, name: 'round voice 2', lang: 'en', text: ROUND_TEXT, notes: roundMelody(-12, 0.88) },
                    { at: 24, bars: 10, name: 'finale doubles', lang: 'en', text: sungBy(finale, 'ti99').text, notes: sungBy(finale, 'ti99').notes },
                ] },
            { name: 'AL2 chords', speech: { chip: 'al2', speed: 1, glide: 0, vibratoDepth: 0.1, vibratoRate: 5.3, clock: 0 }, volume: 0.6, pan: 0.05,
                params: { reverb: 0.24, delay: 0.04 },
                clips: [
                    { at: 14, bars: 8, name: 'chorale', lang: 'en', text: textOf(chorale), notes: notesOf(chorale, SATB, { vel: 1 }) },
                    { at: 22, bars: 2, name: 'bridge', lang: 'en', text: textOf(bridge), notes: notesOf(bridge, SATB, { vel: 1 }) },
                    { at: 24, bars: 10, name: 'finale', lang: 'en', text: sungBy(finale, 'al2').text, notes: sungBy(finale, 'al2').notes },
                ] },
        ],
    });
})(globalThis);

// Sternenfunk - German kosmische Italo-electro for three speech chips (own composition, own lyrics).
// Key D minor, 118 BPM, 4/4, 44 bars (about 89 s), loops cleanly.
// Uses clear, crisp single German words and short calls in the chips' sweet low register (A2-E3):
// AL2 leads the call, Votrax SC-01 and TI-99 answer and stack into three-chip vocoder hooks.
// Form (bars, 0-based):
//   0-3    intro      Solina pad, cosmic arp, pulse kick from bar 2, opening call "Stern / Funk / Signal"
//   4-11   verse 1    Dm Bb C Am x2; crisp keyword calls & chip-swapped echoes
//   12-15  hook 1     Gm Dm Bb A; "Sternenfunk" call + three-chip vocoder stack
//   16-23  verse 2    busier electro groove, pushed calls, cosmic counter-melody
//   24-27  hook 2     octave-lifted lead + denser arp
//   28-31  breakdown  half-time cosmic drift with Solina reverb swell ("Raum / Zeit / Licht / Klang")
//   32-39  big hook   double hook with all three chips harmonizing & full band
//   40-43  outro      layers strip back cleanly into the loop restart
(function (root) {
    const K = root.SynthStudioSpeechSongs;
    const { line, drums, shift } = K;

    // ---- driving Italo-electro octave bass ----
    const bassBar = ([r, o]) => `${r}/2 ${r}/2 ${o}/2 ${r}/2 ${r}/2 ${o}/2 ${r}/2 ${o}/1 ${r}/1`;
    const CH = {
        Dm: { b: ['d2', 'd3'], pad: ['d3', 'f3', 'a3', 'c4'], arp: ['d5', 'f5', 'a5', 'c6'], t: { l: 'a2', m: 'd3', h: 'f3' } },
        Bb: { b: ['bb1', 'bb2'], pad: ['bb2', 'd3', 'f3', 'a3'], arp: ['d5', 'f5', 'bb5', 'a5'], t: { l: 'bb2', m: 'd3', h: 'f3' } },
        C: { b: ['c2', 'c3'], pad: ['c3', 'e3', 'g3', 'b3'], arp: ['c5', 'e5', 'g5', 'b5'], t: { l: 'g2', m: 'c3', h: 'e3' } },
        Am: { b: ['a1', 'a2'], pad: ['a2', 'c3', 'e3', 'g3'], arp: ['c5', 'e5', 'a5', 'g5'], t: { l: 'a2', m: 'c3', h: 'e3' } },
        Gm: { b: ['g1', 'g2'], pad: ['g2', 'bb2', 'd3', 'f3'], arp: ['d5', 'g5', 'bb5', 'f5'], t: { l: 'g2', m: 'bb2', h: 'd3' } },
        A: { b: ['a1', 'a2'], pad: ['a2', 'c#3', 'e3', 'g3'], arp: ['c#5', 'e5', 'a5', 'g5'], t: { l: 'a2', m: 'c#3', h: 'e3' } },
    };
    const bassOf = (names, opt) => line(names.map((n) => bassBar(CH[n].b)).join(' '), opt);
    const padOf = (names, vel) => line(names.map((n) => CH[n].pad.join('+') + '/16').join(' '), { vel: vel || 0.42, gap: 40 });
    const arpOf = (names, vel) => line(names.map((n) => {
        const a = CH[n].arp;
        return [a[0], a[1], a[2], a[3], a[2], a[1], a[2], a[3], a[0], a[1], a[2], a[3], a[2], a[1], a[0], a[1]].map((p) => p + '/1').join(' ');
    }).join(' '), { vel: vel || 0.34, gap: 30 });

    const VERSE_CH = ['Dm', 'Bb', 'C', 'Am'];
    const HOOK_CH = ['Gm', 'Dm', 'Bb', 'A'];
    const bassSoft = bassOf(VERSE_CH, { vel: 0.6 });
    const bassVerse = bassOf(VERSE_CH, { vel: 0.8 });
    const bassHook = bassOf(HOOK_CH, { vel: 0.86 });
    const bassBig = bassOf(HOOK_CH, { vel: 0.94 });

    // ---- drums ----
    const introDrums = [...drums({ hat: 'o.o.o.o.o.o.o.o.' }, 2, 0.72), ...shift(drums({ kick: 'X...x...X...x...', hat: 'o.o.o.o.o.o.o.o.' }, 2, 0.78), 2)];
    const beatV1 = drums({ kick: 'X...x...X...x...', clap: '....x.......x...', hat: 'o.x.o.x.o.x.o.x.', open: '..o...o...o...o.' }, 4, 0.84);
    const beatV2 = drums({ kick: 'X...x...X...x...', snare: '....x.......x...', clap: '....o.......o...', hat: 'o.x.o.x.o.x.o.xx', open: '..o...o...o...o.', rim: '.......x.......x' }, 4, 0.9);
    const beatHook = drums({ kick: 'X...X...X...X...', snare: '....X.......X...', clap: '....x.......x...', hat: 'xoxoxoxoxoxoxoxo', open: '..x...x...x...x.' }, 4, 0.94);
    const beatBreak = [...drums({ kick: 'X.......X.......', hat: '..o...o...o...o.' }, 3, 0.56), ...shift(drums({ kick: 'X...x...X...x...', snare: 'o.o.o.o.x.x.x.X.' }, 1, 0.78), 3)];
    const crash = drums({ crash: 'X' + '.'.repeat(15) }, 1, 0.85);
    const outroBeat = drums({ kick: 'X.......X.......', hat: '..o...o...o...o.' }, 2, 0.72);

    // ---- cosmic lead counter-answers ----
    const leadV2 = line('r/8 a5/2 f5/2 d5/4 | r/8 f5/2 d5/2 bb4/4 | r/8 g5/2 e5/2 c5/4 | r/8 a5/2 g5/2 e5/4 | '
        + 'r/8 a5/2 c6/2 d6/4 | r/8 d6/2 c6/2 a5/4 | r/8 g5/2 a5/2 g5/4 | r/8 e5/2 d5/2 c5/4', { vel: 0.72 });
    const leadHook = line('bb5/4 g5/2 d5/2 g5/4 bb5/4 | a5/4 f5/2 d5/2 f5/4 a5/4 | d6/4 bb5/2 f5/2 bb5/4 d6/4 | c#6/4 a5/2 e5/2 a5/8', { vel: 0.84 });

    // ---- German keywords (every syllable count matches SynthStudioSpeechText.parse exactly) ----
    const SHAPE = {
        Stern: 'm/6', Funk: 'h/6', Licht: 'h/6', Raum: 'm/6', Zeit: 'h/6', Klang: 'm/6', Puls: 'h/6',
        'Sig-nal': 'm/3 h/5', 'Kos-mos': 'h/3 m/5', 'Or-bit': 'h/3 m/5', 'Sys-tem': 'm/3 h/5', 'Ra-dar': 'm/3 h/5',
        'Ster-nen-funk': 'l/2 m/2 h/4'
    };
    const say = (word, chord, at, shape, up) => ({
        word, notes: line((shape || SHAPE[word]).replace(/[lmh]/g, (c) => CH[chord].t[c]), { at, up: up || 0 })
    });
    const sing = (items) => {
        const sorted = items.slice().sort((a, b) => a.notes[0][1] - b.notes[0][1]);
        return { text: sorted.map((i) => i.word).join(', '), notes: sorted.flatMap((i) => i.notes) };
    };
    const V8 = [...VERSE_CH, ...VERSE_CH];
    const W1 = ['Stern', 'Funk', 'Sig-nal', 'Kos-mos', 'Or-bit', 'Sys-tem', 'Licht', 'Klang'];
    const W2 = ['Ra-dar', 'Puls', 'Raum', 'Zeit', 'Or-bit', 'Sig-nal', 'Kos-mos', 'Licht'];
    const BRK = ['Raum', 'Zeit', 'Licht', 'Klang'];
    const even = (i) => i % 2 === 0, odd = (i) => i % 2 === 1;
    const calls = (words, push) => words.map((w, i) => say(w, V8[i], i, push ? 'r/2 ' + SHAPE[w] : null));
    const echoes = (words, who, off) => words.map((w, i) => (who(i) ? say(w, V8[i], i + off) : null)).filter(Boolean);

    const introAL2 = sing([say('Stern', 'C', 2), say('Sig-nal', 'Am', 3)]);
    const introSC = sing([say('Funk', 'C', 2.5)]);
    const v1AL2 = sing(calls(W1)), v1SC = sing(echoes(W1, even, 0.5)), v1TI = sing(echoes(W1, odd, 0.5));
    const v2AL2 = sing(calls(W2, true)), v2SC = sing(echoes(W2, odd, 0.625)), v2TI = sing(echoes(W2, even, 0.625));
    const brAL2 = sing(BRK.map((w, i) => say(w, VERSE_CH[i], i)));
    const brTI = sing(BRK.map((w, i) => say(w, VERSE_CH[i], i + 0.5)));

    const hookCall = (up) => [say('Ster-nen-funk', 'Gm', 0, null, up), say('Sig-nal', 'Dm', 1, null, up), say('Ster-nen-funk', 'Bb', 2, null, up), say('Kos-mos', 'A', 3, null, up)];
    const hookEcho = (up) => [say('Ster-nen-funk', 'Gm', 0.5, null, up), say('Or-bit', 'Dm', 1.5, null, up), say('Ster-nen-funk', 'Bb', 2.5, null, up), say('Kos-mos', 'A', 3.5, null, up)];
    const twice = (items) => items.map((i) => ({ word: i.word, notes: [...i.notes] })).concat(items.map((i) => ({ word: i.word, notes: shift(i.notes, 4) })));

    const hAL2 = sing(hookCall()), hAL2x2 = sing(twice(hookCall()));
    const hSC = sing(hookEcho()), hSCx2 = sing(twice(hookEcho()));
    const hTI = sing([say('Ster-nen-funk', 'Bb', 2.5), say('Kos-mos', 'A', 3.5)]);
    const hTIx2 = sing(twice(hookEcho(12)));
    const outroAL2 = sing([say('Or-bit', 'Dm', 0), say('Sig-nal', 'Bb', 1), say('Ster-nen-funk', 'C', 2), say('Stern', 'Am', 3, 'm/12')]);
    const outroSC = sing([say('Or-bit', 'Dm', 0.5), say('Ster-nen-funk', 'C', 2.5)]);
    const outroTI = sing([say('Sig-nal', 'Bb', 1.5)]);

    const bassClips = [
        { at: 0, bars: 4, name: 'intro', notes: bassSoft },
        { at: [4, 8, 16, 20, 40], bars: 4, name: 'verse', notes: bassVerse },
        { at: [12, 24], bars: 4, name: 'hook', notes: bassHook },
        { at: 28, bars: 4, name: 'breakdown', notes: bassSoft },
        { at: [32, 36], bars: 4, name: 'big hook', notes: bassBig },
    ];
    const song = {
        id: 'sternenfunk', title: 'Sternenfunk', style: 'kosmische electro', tempo: 118, bars: 44,
        master: { volume: 0.76, low: 1.5, mid: -0.5, high: 0.5, threshold: -14, ratio: 5, width: 1.08, plateSize: 0.56, plateDecay: 0.66, echoFeedback: 0.24, echoSync: '1/8' },
        tracks: [
            { name: 'Drums', instrument: 'drums-kit', volume: 0.34, params: { tone: 0.74, drive: 0.2, release: 0.11, reverb: 0.05 }, inserts: [{ type: 'softclip', mix: 0.3, drive: 0.26 }], clips: [
                { at: 0, bars: 4, name: 'intro', notes: introDrums },
                { at: [4, 8], bars: 4, name: 'verse 1', notes: beatV1 },
                { at: [12, 24], bars: 4, name: 'hook', notes: beatHook },
                { at: [16, 20], bars: 4, name: 'verse 2', notes: beatV2 },
                { at: 28, bars: 4, name: 'breakdown', notes: beatBreak },
                { at: [32, 36], bars: 4, name: 'big hook', notes: beatHook },
                { at: [12, 32, 36], bars: 1, name: 'crash', notes: crash },
                { at: 40, bars: 2, name: 'outro', notes: outroBeat }
            ] },
            { name: 'Sub', instrument: 'bass-sub', volume: 0.14, params: { tone: 0.32, release: 0.12 }, clips: bassClips },
            { name: 'Bass', instrument: 'bass-outrun', volume: 0.24, pan: -0.05, params: { tone: 0.44, resonance: 0.34, drive: 0.28, release: 0.12, reverb: 0.03 },
                inserts: [{ type: 'eq3', mix: 1, low: 1.5, mid: -2, high: 0, freq: 800 }],
                automation: [[0, 'tone', 0.48], [4, 'tone', 0.36], [12, 'tone', 0.56], [16, 'tone', 0.4], [24, 'tone', 0.6], [28, 'tone', 0.3], [32, 'tone', 0.68], [40, 'tone', 0.44]],
                clips: bassClips },
            { name: 'Solina', instrument: 'pad-solina', volume: 0.34, pan: 0.16, params: { tone: 0.56, attack: 0.3, release: 0.72, reverb: 0.4 },
                inserts: [{ type: 'phaser', mix: 0.34, rate: 0.4, depth: 0.5 }, { type: 'chorus', mix: 0.4, rate: 0.5, depth: 0.4 }],
                automation: [[0, 'reverb', 0.36], [27.8, 'reverb', 0.4], [28.2, 'reverb', 0.68], [31.8, 'reverb', 0.66], [32.2, 'reverb', 0.42]],
                clips: [
                    { at: [0, 4, 8, 16, 20, 28, 40], bars: 4, name: 'verse pad', notes: padOf(VERSE_CH, 0.38) },
                    { at: [12, 24, 32, 36], bars: 4, name: 'hook pad', notes: padOf(HOOK_CH, 0.44) }
                ] },
            { name: 'Arp', instrument: 'lead-arp-pluck', volume: 0.38, pan: -0.26, params: { tone: 0.66, release: 0.12, reverb: 0.22, delay: 0.26 },
                inserts: [{ type: 'delay', mix: 0.24, time: 0.381, feedback: 0.34 }],
                clips: [
                    { at: [0, 4, 8, 16, 20, 40], bars: 4, name: 'verse arp', notes: arpOf(VERSE_CH, 0.3) },
                    { at: [12, 24, 32, 36], bars: 4, name: 'hook arp', notes: arpOf(HOOK_CH, 0.36) }
                ] },
            { name: 'Cosmic Lead', instrument: 'lead-crystal', volume: 0.46, pan: 0.24, params: { tone: 0.7, release: 0.32, reverb: 0.3, delay: 0.22 },
                inserts: [{ type: 'pingpong', mix: 0.24, time: 0.381, feedback: 0.34, spread: 0.8 }],
                clips: [
                    { at: 16, bars: 8, name: 'verse 2 answers', notes: leadV2 },
                    { at: [24, 32, 36], bars: 4, name: 'hook lead', notes: leadHook }
                ] },
            { name: 'AL2', speech: { chip: 'al2', speed: 1, glide: 0.02, vibratoDepth: 0.1, vibratoRate: 5.4, clock: 0 }, volume: 0.92, pan: 0.08, params: { reverb: 0.14, delay: 0.08 }, clips: [
                { at: 0, bars: 4, name: 'intro', lang: 'de', ...introAL2 },
                { at: 4, bars: 8, name: 'verse 1', lang: 'de', ...v1AL2 },
                { at: [12, 24], bars: 4, name: 'hook', lang: 'de', ...hAL2 },
                { at: 16, bars: 8, name: 'verse 2', lang: 'de', ...v2AL2 },
                { at: 28, bars: 4, name: 'breakdown', lang: 'de', ...brAL2 },
                { at: 32, bars: 8, name: 'big hook', lang: 'de', ...hAL2x2 },
                { at: 40, bars: 4, name: 'outro', lang: 'de', ...outroAL2 }
            ] },
            { name: 'Votrax', speech: { chip: 'sc01', speed: 1, glide: 0.03, vibratoDepth: 0.08, vibratoRate: 5.6, clock: 0 }, volume: 0.9, pan: -0.2, params: { reverb: 0.14, delay: 0.08 }, clips: [
                { at: 0, bars: 4, name: 'intro echo', lang: 'de', ...introSC },
                { at: 4, bars: 8, name: 'verse 1 echo', lang: 'de', ...v1SC },
                { at: [12, 24], bars: 4, name: 'hook echo', lang: 'de', ...hSC },
                { at: 16, bars: 8, name: 'verse 2 echo', lang: 'de', ...v2SC },
                { at: 32, bars: 8, name: 'big hook echo', lang: 'de', ...hSCx2 },
                { at: 40, bars: 4, name: 'outro echo', lang: 'de', ...outroSC }
            ] },
            { name: 'TI-99', speech: { chip: 'ti99', speed: 1, glide: 0.03, vibratoDepth: 0.1, vibratoRate: 5.1, clock: 0 }, volume: 0.84, pan: 0.22, params: { reverb: 0.16, delay: 0.1 }, clips: [
                { at: 4, bars: 8, name: 'verse 1 echo', lang: 'de', ...v1TI },
                { at: 16, bars: 8, name: 'verse 2 echo', lang: 'de', ...v2TI },
                { at: [12, 24], bars: 4, name: 'hook stack', lang: 'de', ...hTI },
                { at: 28, bars: 4, name: 'breakdown echo', lang: 'de', ...brTI },
                { at: 32, bars: 8, name: 'big hook high', lang: 'de', ...hTIx2 },
                { at: 40, bars: 4, name: 'outro echo', lang: 'de', ...outroTI }
            ] }
        ]
    };
    for (const t of song.tracks) if (t.speech) for (const c of t.clips) c.notes = c.notes.map(([p, s, d, v]) => [p, s, d, Math.min(1, v * 1.18)]);
    K.add(song);
})(globalThis);

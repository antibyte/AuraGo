// SPDX-License-Identifier: AGPL-3.0-or-later
(function () {
    'use strict';
    const KEY = 'aurago:synth-studio:strudel:1', LIMIT = 65536;
    const fits = value => typeof value === 'string' && new TextEncoder().encode(value).byteLength <= LIMIT;
    const examples = {
        synthwave: [
            '// Neon Horizon — 114 BPM Retro Synthwave',
            'setcpm(114/4)',
            'stack(',
            '  // Four-on-the-floor kick, gated 80s snare/clap, hats & 4-bar tom fill',
            '  s("bd*4").gain(.58).orbit(1),',
            '  s("~ [sd,cp] ~ [sd,cp]").room(.45).roomsize(1.6).gain(.48).orbit(1),',
            '  s("hh*8").hpf(6800).gain(".14 .26 .18 .3").orbit(1),',
            '  s("~ ~ ~ [~ oh]").cut(1).gain(.22).orbit(1),',
            '  s("ht mt lt lt").fast(2).mask("<0 0 0 [0 0 0 1]>").room(.35).gain(.42).orbit(1),',
            '  // Driving 16th-note sawtooth bassline',
            '  note("<a1 f1 c2 g1 a1 f1 d2 e1>*8")',
            '    .s("sawtooth").lpf(sine.range(380, 1400).slow(8)).lpq(4)',
            '    .lpenv(2.2).lpdecay(.12).decay(.18).sustain(.15)',
            '    .distort(.35).gain(.52).orbit(2),',
            '  // Wide detuned supersaw pad chords',
            '  chord("<Am9 FM7 CM9 G6 Am9 FM7 Dm9 E7>").voicing()',
            '    .s("supersaw").unison(5).spread(.85).detune(.22)',
            '    .lpf(sine.range(700, 2200).slow(16))',
            '    .attack(.35).decay(.6).sustain(.7).release(.8)',
            '    .room(.55).roomsize(4).gain(.38).orbit(3),',
            '  // Shimmering PWM stereo 16th-note arpeggio',
            '  n("<[0 2 4 7 4 2 4 7] [0 2 4 6 4 2 4 6] [0 2 4 7 9 7 4 2] [0 2 4 7 4 2 1 0]>*2")',
            '    .scale("<a3:minor f3:major c4:major g3:major a3:minor f3:major d4:dorian e3:phrygian:dominant>")',
            '    .s("pulse").pw(.3).pwrate(1.5).pwsweep(.2)',
            '    .lpf(2600).lpenv(2).lpdecay(.09).decay(.14).sustain(0)',
            '    .delay(.42).delaysync(3/16).delayfeedback(.42)',
            '    .pan(sine.range(.2, .8).slow(4)).gain(.16).orbit(4),',
            '  // Soaring vibrato lead melody',
            '  note("<[e5 ~ d5 c5 ~ b4 c5 e5] [a4 ~ ~ g4 a4 ~ c5 ~] [g5 ~ e5 d5 ~ c5 d5 e5] [d5 ~ ~ b4 d5 ~ ~ ~] [e5 ~ g5 a5 ~ g5 e5 d5] [c5 ~ a4 c5 ~ d5 e5 ~] [f5 ~ e5 d5 ~ c5 b4 a4] [b4 ~ ~ ~ gs4 ~ ~ ~]>")',
            '    .s("sawtooth").lpf(2800).lpenv(1.6).lpdecay(.2)',
            '    .vib(5.5).vibmod(.22).attack(.03).decay(.25).sustain(.65).release(.45)',
            '    .delay(.35).delaysync(3/8).delayfeedback(.38)',
            '    .room(.45).roomsize(3.5).gain(.34).orbit(5)',
            ')'
        ].join('\n'),
        acid: [
            '// Acid Tunnel — 134 BPM TB-303 Acid Techno',
            'setcpm(134/4)',
            'stack(',
            '  // Saturated 909 kick, offbeat open hat, 16th hats, clap & Euclidean rim',
            '  s("bd*4").pdecay(.055).penv(32).distort(.4).gain(.64).orbit(1),',
            '  s("[~ oh]*4").cut(1).hpf(6500).decay(.18).gain(.28).orbit(1),',
            '  s("hh*16").hpf(8000).decay(.03).gain(".1 .22 .14 .26").orbit(1),',
            '  s("~ cp ~ cp").room(.25).roomsize(1.5).gain(.42).orbit(1),',
            '  s("rim(5,16)").pan(.65).delay(.25).delaysync(3/16).delayfeedback(.3).gain(.24).orbit(1),',
            '  // Squelching resonant ladder-filter 303 acid line',
            '  note("<[f2 f2 f3 f2 eb2 f2 ab2 f2 c3 f2 f2 eb2 c2 f2 g2 ab2] [f2 f2 f3 c3 eb2 f2 ab2 f2 c3 f3 eb3 c3 ab2 g2 f2 eb2]>")',
            '    .s("sawtooth").ftype("ladder")',
            '    .lpf(sine.range(240, 1900).slow(8)).lpq(10)',
            '    .lpenv(4.5).lpdecay(.11).lpsustain(0).decay(.16).sustain(.1)',
            '    .distort(.75).delay(.22).delaysync(3/16).delayfeedback(.38)',
            '    .gain(.42).orbit(2),',
            '  // Syncopated Euclidean acid counter-pulse',
            '  note("f3 c4 eb4 g3 ab3").struct("t(7,16)")',
            '    .s("pulse").pw(.22).lpf(perlin.range(500, 2800).slow(6)).lpq(6)',
            '    .lpenv(3).lpdecay(.09).decay(.12).sustain(0)',
            '    .delay(.35).delaysync(3/16).delayfeedback(.45)',
            '    .pan(sine.range(.2, .8).slow(3)).gain(.14).orbit(3),',
            '  // Dark warehouse supersaw rave stabs',
            '  chord("<Fm9 ~ ~ Fm9 ~ ~ Eb6 [DbM7 C7]>").voicing()',
            '    .s("supersaw").unison(4).spread(.8)',
            '    .lpf(1400).lpenv(2.5).lpdecay(.18).decay(.22).sustain(0)',
            '    .room(.65).roomsize(4.5).delay(.4).delaysync(3/16).delayfeedback(.5)',
            '    .gain(.28).orbit(4)',
            ')'
        ].join('\n'),
        dnb: [
            '// Midnight Liquid — 172 BPM Liquid Drum & Bass',
            'setcpm(172/4)',
            'stack(',
            '  // Rolling two-step breakbeat with ghost snares & 4-bar hat roll',
            '  s("bd ~ ~ ~ ~ ~ ~ ~ ~ ~ bd ~ ~ ~ ~ ~").pdecay(.045).gain(.62).orbit(1),',
            '  s("~ ~ ~ ~ sd ~ ~ ~ ~ ~ ~ ~ sd ~ ~ ~").room(.22).roomsize(1.3).gain(.54).orbit(1),',
            '  s("~ ~ ~ ~ ~ ~ ~ sd ~ sd ~ ~ ~ ~ ~ sd").decay(.08).gain(.2).orbit(1),',
            '  s("hh*8").hpf(7500).decay(".03 .02 .04 .02").gain(".22 .12 .26 .14").every(4, x => x.fast(2)).orbit(1),',
            '  s("~ ~ oh ~ ~ ~ ~ ~").cut(1).decay(.16).gain(.18).orbit(1),',
            '  // Deep FM-warmed sub-bass + subtle stereo Reese mid layer',
            '  note("<[f1 ~ ~ ~ ~ ~ f1 ~] [db1 ~ ~ ~ ~ ~ eb1 ~] [bb0 ~ ~ ~ ~ ~ c1 ~] [c1 ~ ~ ~ ~ ~ g1 ~]>")',
            '    .s("sine").fm(.6).fmh(2).lpf(220)',
            '    .attack(.02).decay(.4).sustain(.85).release(.15).gain(.66).orbit(2),',
            '  note("<f2 db2 bb1 c2>")',
            '    .s("supersaw").unison(4).spread(.7).detune(.2)',
            '    .hpf(110).lpf(380).attack(.15).sustain(.8).release(.3).gain(.22).orbit(2),',
            '  // Lush jazz-inflected liquid pad chords',
            '  chord("<Fm9 DbM7 Bbm9 C7b9>").voicing()',
            '    .s("supersaw").unison(5).spread(.9).detune(.18)',
            '    .lpf(sine.range(750, 2100).slow(8))',
            '    .attack(.25).decay(.5).sustain(.7).release(.8)',
            '    .room(.65).roomsize(5).gain(.34).orbit(3),',
            '  // Sparkling FM electric piano Rhodes licks',
            '  n("<[0 ~ 2 4 ~ 7 4 ~] [~ 4 2 0 ~ ~ 2 4] [0 ~ 3 5 ~ 7 9 ~] [~ 7 5 4 ~ 2 0 ~]>")',
            '    .scale("f4:minor:pentatonic")',
            '    .s("sine").fm(2.4).fmh(7).fmdecay(.07).fmsustain(0)',
            '    .decay(.45).sustain(.15).release(.6)',
            '    .delay(.45).delaysync(3/16).delayfeedback(.48)',
            '    .room(.55).roomsize(4).pan(sine.range(.25, .75).slow(5))',
            '    .gain(.36).orbit(4)',
            ')'
        ].join('\n'),
        ambient: [
            '// Solar Drift — 68 BPM Deep Space Ambient',
            'setcpm(68/4)',
            'stack(',
            '  // Slow evolving supersaw modal pad',
            '  chord("<CM9 Am9 FM7#11 G69>").voicing().slow(2)',
            '    .s("supersaw").unison(6).spread(.95).detune(.24)',
            '    .lpf(sine.range(420, 1650).slow(16))',
            '    .attack(1.4).decay(1.2).sustain(.8).release(2.2)',
            '    .room(.8).roomsize(7).roomlp(3200).gain(.34).orbit(1),',
            '  // Additive harmonic organ/choir shimmer with slow phaser',
            '  note("<[c3,g3,b3] [a2,e3,b3] [f2,c3,e3] [g2,d3,a3]>").slow(2)',
            '    .s("user").partials([1, .5, .35, .15, .25, .08, .12, .05])',
            '    .lpf(perlin.range(600, 2000).slow(12))',
            '    .attack(1.8).release(2.4).phaser(.18).phaserdepth(.6)',
            '    .room(.85).roomsize(8).gain(.28).orbit(2),',
            '  // Deep sub-bass horizon drone',
            '  note("<c2 a1 f1 g1>").slow(2)',
            '    .s("sine").attack(.9).sustain(.85).release(1.8)',
            '    .lpf(160).gain(.42).orbit(3),',
            '  // Generative FM glass bells drifting across stereo',
            '  n("<[0 ~ 4 ~ 7 ~ 9 ~] [~ 7 ~ 4 ~ 2 ~ 4] [0 ~ 2 ~ 6 ~ 7 ~] [~ 9 ~ 7 ~ 4 ~ 2]>")',
            '    .scale("c5:lydian")',
            '    .s("sine").fm(2.2).fmh(3.5).fmdecay(.18).fmsustain(0)',
            '    .attack(.01).decay(.9).sustain(0).release(1.4)',
            '    .delay(.55).delaysync(3/8).delayfeedback(.58)',
            '    .room(.85).roomsize(7).pan(perlin.range(.15, .85))',
            '    .sometimesBy(.3, x => x.add(note(12))).gain(.26).orbit(4),',
            '  // Soft filtered pink-noise cosmic breeze',
            '  s("pink").slow(2).lpf(sine.range(300, 900).slow(14)).hpf(180)',
            '    .attack(2).release(2).room(.7).roomsize(6).gain(.05).orbit(5)',
            ')'
        ].join('\n'),
        dub_techno: [
            '// Subterranean Echo — 124 BPM Berlin Dub Techno',
            'setcpm(124/4)',
            'stack(',
            '  // Deep muted sub-kick & hypnotic minimal percussion',
            '  s("bd*4").lpf(180).pdecay(.05).penv(24).gain(.65).orbit(1),',
            '  s("[~ hh]*4").hpf(7000).decay(.04).gain(.2).orbit(1),',
            '  s("hh*16").hpf(8500).decay(.02).gain(".06 .14 .08 .18")',
            '    .pan(sine.range(.35, .65).slow(4)).orbit(1),',
            '  s("rim(3,16,2)").delay(.35).delaysync(3/16).delayfeedback(.42)',
            '    .pan(.35).gain(.22).orbit(1),',
            '  // Rolling subterranean sub-bass',
            '  note("~ c2 ~ [c2 eb2] ~ c2 ~ [g1 bb1]")',
            '    .s("triangle").lpf(260).decay(.22).sustain(.25).gain(.56).orbit(2),',
            '  // Iconic phaser + regenerating dotted-eighth dub chord stabs',
            '  chord("<Cm9 ~ Cm9 ~ [~ Cm9] ~ Fm9 ~>").voicing()',
            '    .s("sawtooth").lpf(sine.range(450, 2200).slow(12)).lpq(5)',
            '    .lpenv(3.2).lpdecay(.16).decay(.2).sustain(0)',
            '    .phaser(.35).phaserdepth(.7)',
            '    .delay(.62).delaysync(3/16).delayfeedback(.68)',
            '    .room(.65).roomsize(5.5).gain(.38).orbit(3),',
            '  // Ghostly stereo pulse counter-echoes',
            '  note("<[~ g4 ~ ~ ~ eb5 ~ ~] [~ ~ ~ bb4 ~ ~ c5 ~]>")',
            '    .s("pulse").pw(.35).lpf(perlin.range(600, 2400).slow(8))',
            '    .decay(.14).sustain(0).delay(.55).delaysync(5/16).delayfeedback(.6)',
            '    .room(.6).roomsize(5).pan(sine.range(.2, .8).slow(6)).gain(.11).orbit(4),',
            '  // Sweeping bandpass noise atmosphere',
            '  s("pink").slow(4).bpf(sine.range(500, 3200).slow(16)).bpq(3.5)',
            '    .attack(1.2).release(1.5).room(.8).roomsize(6).gain(.09).orbit(5)',
            ')'
        ].join('\n'),
        melody: [
            '// Glass Garden — 108 BPM Melodic Electronica',
            'setcpm(108/4)',
            'stack(',
            '  // Gentle organic kick, Euclidean rim & crisp hats',
            '  s("bd ~ ~ [~ bd] ~ ~ bd ~").pdecay(.05).gain(.44).orbit(1),',
            '  s("rim(5,16)").hpf(900).pan(.62).room(.3).roomsize(2).gain(.22).orbit(1),',
            '  s("hh*8").hpf(8000).decay(.025).gain(".1 .18 .12 .2").orbit(1),',
            '  // Warm band-limited cello walking bass',
            '  note("<[d2 ~ d2 a1] [bb1 ~ bb1 f1] [f2 ~ f2 c2] [c2 ~ e2 g2]>")',
            '    .s("sawtooth").partials(10).lpf(520).lpenv(1.2).lpdecay(.25)',
            '    .attack(.02).decay(.35).sustain(.55).release(.25).gain(.48).orbit(2),',
            '  // Silky supersaw harmonic cushion',
            '  chord("<Dm9 BbM7 FM7 C69>").voicing()',
            '    .s("supersaw").unison(4).spread(.75).detune(.14).lpf(1350)',
            '    .attack(.3).decay(.5).sustain(.65).release(.7)',
            '    .room(.55).roomsize(4).gain(.3).orbit(3),',
            '  // Expressive FM kalimba/marimba main motif',
            '  n("<[0 2 4 7 ~ 4 2 0] [4 5 7 9 ~ 7 5 4] [2 4 7 5 ~ 4 2 0] [~ 0 2 4 7 5 4 2]>")',
            '    .scale("d4:minor")',
            '    .s("triangle").fm(1.8).fmh(3).fmdecay(.08).fmsustain(0)',
            '    .decay(.32).sustain(.08).release(.35)',
            '    .delay(.38).delaysync(3/16).delayfeedback(.42)',
            '    .room(.48).roomsize(3.5).gain(.48).orbit(4),',
            '  // Stereo-reversed shimmering counter-melody',
            '  n("<[4 ~ 7 ~ 9 ~ 7 ~] [7 ~ 9 ~ 11 ~ 9 ~] [5 ~ 7 ~ 9 ~ 7 ~] [4 ~ 5 ~ 7 ~ 4 ~]>")',
            '    .scale("d4:minor")',
            '    .s("sine").attack(.04).decay(.4).sustain(.1).release(.6)',
            '    .jux(rev).room(.6).roomsize(4.5).gain(.24).orbit(5)',
            ')'
        ].join('\n'),
        groove: [
            '// Velvet Funk — 118 BPM Nu-Disco & Electro-Funk',
            'setcpm(118/4)',
            'stack(',
            '  // Tight disco pocket with 808 cowbell & handclap',
            '  s("bd*4").pdecay(.055).gain(.58).orbit(1),',
            '  s("~ [sd,cp] ~ [sd,cp]").room(.22).roomsize(1.4).gain(.46).orbit(1),',
            '  s("[hh oh]*4").cut(1).hpf(7000).decay(".035 .16").gain(".2 .26").orbit(1),',
            '  s("~ cb ~ ~ ~ ~ cb [~ rim]").pan(.65).gain(.2).orbit(1),',
            '  // Slapped 24dB-filtered octave funk bassline',
            '  note("<[e2 ~ e2 e3 ~ d2 e2 g2] [a1 ~ a1 a2 ~ g1 a1 b1] [c2 ~ c2 c3 ~ b1 c2 d2] [b1 ~ b1 b2 ~ a1 fs2 ds2]>")',
            '    .s("sawtooth").ftype("24db").lpf(420).lpq(5.5)',
            '    .lpenv(3.6).lpdecay(.11).lpsustain(0).decay(.18).sustain(.15)',
            '    .distort(.3).gain(.52).orbit(2),',
            '  // Talk-box vowel funk clavinet stabs',
            '  note("<[~ [e4,g4,b4] ~ [e4,g4,b4] ~ ~ [d4,fs4,a4] ~] [~ [e4,g4,cs5] ~ [e4,g4,cs5] ~ ~ [d4,g4,b4] ~] [~ [e4,g4,b4] ~ [e4,g4,b4] ~ ~ [d4,g4,b4] ~] [~ [ds4,a4,d5] ~ [ds4,a4,d5] ~ ~ [e4,g4,b4] ~]>")',
            '    .s("pulse").pw(.2).vowel("<a o e i>")',
            '    .lpf(2800).decay(.11).sustain(0).pan(.35)',
            '    .delay(.25).delaysync(3/16).delayfeedback(.25).gain(.16).orbit(3),',
            '  // Phaser-swept FM electric piano chords',
            '  chord("<Em7 A9 CM7 B7#9>").voicing()',
            '    .s("triangle").fm(1.6).fmh(4).fmdecay(.08).fmsustain(0)',
            '    .phaser(.5).phaserdepth(.7).attack(.02).decay(.5).sustain(.4).release(.4)',
            '    .room(.38).roomsize(2.5).gain(.44).orbit(4),',
            '  // Funky call-and-response square lead',
            '  note("<[~ ~ ~ ~ e5 g5 a5 b5] [a5 ~ g5 e5 ~ ~ ~ ~] [~ ~ ~ ~ g5 a5 b5 d6] [b5 ~ a5 fs5 ~ ~ ~ ~]>")',
            '    .s("square").lpf(2200).lpenv(2).lpdecay(.12)',
            '    .vib(6).vibmod(.2).decay(.22).sustain(.45).release(.25)',
            '    .delay(.32).delaysync(3/16).delayfeedback(.35).pan(.62).gain(.28).orbit(5)',
            ')'
        ].join('\n'),
        chiptune: [
            '// Starlight Overdrive — 144 BPM 8-Bit Arcade Chiptune',
            'setcpm(144/4)',
            'stack(',
            '  // Bit-crushed 8-bit arcade drums with 4-bar hi-hat rush',
            '  s("bd ~ [~ bd] ~ bd ~ ~ [~ bd]").pdecay(.04).penv(36).crush(6).gain(.52).orbit(1),',
            '  s("~ sd ~ sd").crush(5).decay(.11).gain(.44).orbit(1),',
            '  s("hh*8").crush(6).hpf(6500).decay(.025).gain(".14 .22").every(4, x => x.fast(2)).orbit(1),',
            '  // Punchy NES triangle octave bassline',
            '  note("<[c2 c3] [a1 a2] [f1 f2] [g1 g2] [e1 e2] [f1 f2] [d1 d2] [g1 g2]>*4")',
            '    .s("triangle").lpf(1400).decay(.12).sustain(.3).gain(.55).orbit(2),',
            '  // Rapid C64-style 16th-note PWM chord arpeggios',
            '  n("0 1 2 1").fast(4).chord("<C Am F G Em F Dm G7>").voicing()',
            '    .s("pulse").pw(.125).pwrate(3).pwsweep(.12)',
            '    .decay(.07).sustain(0).pan(sine.range(.25, .75).slow(2))',
            '    .gain(.11).orbit(3),',
            '  // Heroic 8-bar arcade square/pulse lead with vibrato',
            '  note("<[c5 e5 g5 c6 ~ b5 g5 e5] [a4 c5 e5 a5 ~ g5 e5 c5] [f4 a4 c5 f5 ~ e5 d5 c5] [g4 b4 d5 g5 ~ f5 d5 b4] [e5 g5 b5 e6 ~ d6 b5 g5] [f5 a5 c6 f6 ~ e6 c6 a5] [d5 f5 a5 d6 ~ c6 b5 a5] [g5 ~ b5 d6 g6 ~ ~ ~]>")',
            '    .s("pulse").pw(.25).vib(6.5).vibmod(.25)',
            '    .decay(.14).sustain(.55).release(.08)',
            '    .delay(.25).delaysync(3/16).delayfeedback(.28).gain(.17).orbit(4)',
            ')'
        ].join('\n'),
        cyber_symphony: [
            '// Chronos Engine — 126 BPM Multi-Movement Cyber Symphony (48-cycle Suite)',
            '// I. Clockwork Overture (4) -> II. Ignition (8) -> III. Escalation (8)',
            '// IV. Celestial Interlude (8) -> V. Apex Symphony (12) -> VI. Coda (8)',
            'setcpm(126/4)',
            '',
            '// --- Percussion Architecture (Orbit 1) ---',
            'const introPerc = stack(',
            '  s("rim(5,16)").hpf(900).pan(sine.range(.3, .7).slow(4)).delay(.35).delaysync(3/16).delayfeedback(.42).gain(.22),',
            '  s("hh*8").hpf(8200).decay(.025).gain(".06 .14 .08 .16").mask("<0 1 1 1>")',
            ').orbit(1);',
            'const verseDrums = stack(',
            '  s("bd*4").pdecay(.055).penv(28).gain(.58),',
            '  s("~ [sd,cp] ~ [sd,cp]").room(.32).roomsize(1.8).gain(.44),',
            '  s("hh*16").hpf(7800).decay(".025 .02 .04 .02").gain(".1 .2 .12 .24"),',
            '  s("~ ~ ~ [~ oh]").cut(1).decay(.18).gain(.2),',
            '  s("rim(5,16,2)").pan(.66).delay(.22).delaysync(3/16).delayfeedback(.28).gain(.16)',
            ').orbit(1);',
            'const buildDrums = stack(',
            '  s("bd*4").pdecay(.05).penv(32).distort(.25).gain(.6),',
            '  s("~ [sd,cp] ~ [sd,cp]").room(.35).roomsize(2).gain(.46)',
            '    .lastOf(4, () => s("sd*8").gain(".25 .32 .4 .48 .56 .64 .72 .82")),',
            '  s("hh*16").hpf(7400).decay(.028).gain(".12 .24 .16 .28"),',
            '  s("[~ oh]*4").cut(1).decay(.16).gain(.24),',
            '  s("ht mt lt lt").fast(2).mask("<0 0 0 [0 0 1 1]>").room(.35).gain(.38)',
            ').orbit(1);',
            'const breakDrums = stack(',
            '  s("bd ~ ~ ~ ~ ~ [~ bd] ~").lpf(220).pdecay(.06).gain(.46),',
            '  s("rim(3,16,1)").pan(sine.range(.25, .75).slow(6)).delay(.48).delaysync(3/16).delayfeedback(.52).gain(.2),',
            '  s("~ ~ ~ ~ cb ~ ~ ~").hpf(600).pan(.32).delay(.42).delaysync(5/16).delayfeedback(.45).gain(.12)',
            ').orbit(1);',
            'const apexDrums = stack(',
            '  s("bd*4").pdecay(.055).penv(34).distort(.38).gain(.64),',
            '  s("~ [sd,cp] ~ [sd,cp]").room(.42).roomsize(2.2).gain(.52),',
            '  s("hh*16").hpf(7600).decay(".03 .02 .045 .02").gain(".14 .26 .18 .3").every(4, x => x.fast(2)),',
            '  s("[~ oh]*4").cut(1).hpf(6800).decay(.2).gain(.28),',
            '  s("rim(7,16)").pan(sine.range(.2, .8).slow(3)).delay(.24).delaysync(3/16).delayfeedback(.32).gain(.18),',
            '  s("ht ht mt lt").fast(2).mask("<0 0 0 [0 0 0 1]>").room(.4).gain(.42)',
            ').orbit(1);',
            'const codaDrums = stack(',
            '  s("bd ~ ~ ~ bd ~ ~ ~").lpf(200).mask("<1 1 1 1 1 0 0 0>").gain(.46),',
            '  s("rim(5,16)").mask("<1 1 1 1 0 0 0 0>").delay(.45).delaysync(3/16).delayfeedback(.5).gain(.18)',
            ').orbit(1);',
            '',
            '// --- Bass & Acid Counter-Engine (Orbit 2) ---',
            'const introBass = note("<d1 bb0 g0 a0>").s("sine").fm(.5).fmh(2)',
            '  .lpf(190).attack(.25).sustain(.85).release(.6).gain(.48).orbit(2);',
            'const driveBass = note("<[d2 d2 d3 d2] [bb1 bb1 bb2 bb1] [g1 g1 g2 g1] [a1 a1 a2 g1]>*2")',
            '  .s("sawtooth").ftype("ladder").lpf(sine.range(360, 1450).slow(8)).lpq(4.5)',
            '  .lpenv(2.6).lpdecay(.11).decay(.17).sustain(.16).distort(.32).gain(.46).orbit(2);',
            'const buildBass = note("<g1 a1 bb1 c2 d2 eb2 a1 a1>*8")',
            '  .s("sawtooth").ftype("ladder").lpf(saw.range(320, 2100).slow(8)).lpq(6.5)',
            '  .lpenv(3.2).lpdecay(.1).decay(.15).sustain(.14).distort(.45).gain(.46).orbit(2);',
            'const breakBass = note("<d1 c1 bb0 a0 g0 a0 bb0 c1>").s("triangle")',
            '  .lpf(240).attack(.18).decay(.5).sustain(.75).release(.6).gain(.48).orbit(2);',
            'const apexBass = stack(',
            '  note("<[d1 d2 d1 d2] [bb0 bb1 bb0 bb1] [f1 f2 f1 f2] [c1 c2 g1 a1]>*2")',
            '    .s("sawtooth").ftype("ladder").lpf(sine.range(420, 1850).slow(6)).lpq(5.5)',
            '    .lpenv(3.4).lpdecay(.11).decay(.17).sustain(.18).distort(.42).gain(.46),',
            '  note("<[d3 ~ f3 a3 ~ g3 f3 e3] [bb2 ~ d3 f3 ~ e3 d3 c3] [f3 ~ a3 c4 ~ bb3 a3 g3] [c3 ~ e3 g3 ~ a3 g3 e3]>")',
            '    .s("pulse").pw(.24).ftype("24db").lpf(perlin.range(600, 2400).slow(4)).lpq(6)',
            '    .lpenv(2.8).lpdecay(.09).decay(.13).sustain(0).delay(.28).delaysync(3/16).delayfeedback(.38)',
            '    .pan(sine.range(.22, .78).slow(5)).gain(.14)',
            ').orbit(2);',
            '',
            '// --- Harmonic Pads & Additive Cathedral Choir (Orbit 3) ---',
            'const choirIntro = chord("<Dm9 BbM7 Gm9 A7sus4>").voicing()',
            '  .s("user").partials([1, .55, .38, .22, .3, .14, .16, .08, .1, .04])',
            '  .lpf(sine.range(520, 1850).slow(8)).attack(.6).decay(.8).sustain(.78).release(1.4)',
            '  .phaser(.22).phaserdepth(.55).room(.72).roomsize(6).gain(.3).orbit(3);',
            'const padMain = chord("<Dm9 BbM7 Gm9 A7#9>").voicing()',
            '  .s("supersaw").unison(5).spread(.85).detune(.2)',
            '  .lpf(sine.range(680, 2200).slow(12)).attack(.3).decay(.6).sustain(.72).release(.9)',
            '  .room(.58).roomsize(4.5).gain(.32).orbit(3);',
            'const padBuild = chord("<Gm9 Am7 BbM7 C9 Dm9 EbM7 A7sus4 A7#9>").voicing()',
            '  .s("supersaw").unison(5).spread(.9).detune(.24)',
            '  .lpf(saw.range(600, 2800).slow(8)).attack(.25).decay(.5).sustain(.75).release(.8)',
            '  .phaser(.32).phaserdepth(.6).room(.62).roomsize(5).gain(.34).orbit(3);',
            'const choirBreak = chord("<Dm9 C69 BbM7#11 Am9 Gm9 Am7 BbM7 C69>").voicing()',
            '  .s("supersaw").unison(5).spread(.92).detune(.22).vowel("<a e i o u o e a>")',
            '  .lpf(sine.range(700, 2100).slow(8)).attack(.55).decay(.7).sustain(.78).release(1.4)',
            '  .room(.78).roomsize(6.5).gain(.32).orbit(3);',
            'const padApex = chord("<Dm9 BbM7 FM9 C69 Dm9 BbM7 Gm9 A7#9 BbM7 C69 Dm9 Dm9>").voicing()',
            '  .s("supersaw").unison(6).spread(.92).detune(.24)',
            '  .lpf(sine.range(900, 2900).slow(8)).attack(.22).decay(.5).sustain(.78).release(1)',
            '  .phaser(.28).phaserdepth(.5).room(.62).roomsize(5).gain(.34).orbit(3);',
            'const choirCoda = chord("<BbM7 C69 Dm9 Dm9>").voicing().slow(2)',
            '  .s("user").partials([1, .52, .34, .2, .26, .12, .14, .06])',
            '  .lpf(sine.range(450, 1450).slow(8)).attack(.9).sustain(.75).release(2)',
            '  .room(.8).roomsize(7).gain(.3).orbit(3);',
            '',
            '// --- Clockwork Arpeggios & Shimmering Canons (Orbit 4) ---',
            'const clockMotif = n("<[0 ~ 2 4 ~ 7 4 ~] [~ 4 2 0 ~ 2 4 7] [0 ~ 3 5 ~ 7 9 ~] [~ 7 5 4 ~ 2 0 ~]>")',
            '  .scale("d5:minor").s("sine").fm(2.6).fmh(3.5).fmdecay(.14).fmsustain(0)',
            '  .decay(.38).sustain(.05).release(.45).delay(.48).delaysync(3/16).delayfeedback(.5)',
            '  .room(.62).roomsize(4.5).pan(sine.range(.2, .8).slow(6)).gain(.24).orbit(4);',
            'const pwmArp = n("<[0 2 4 7 4 2 4 7] [0 2 4 6 4 2 4 6] [0 2 4 7 9 7 4 2] [0 2 4 7 4 2 1 0]>*2")',
            '  .scale("<d4:minor bb3:major g3:minor a3:phrygian:dominant>")',
            '  .s("pulse").pw(.28).pwrate(1.8).pwsweep(.22).lpf(2500).lpenv(2.1).lpdecay(.09).decay(.13).sustain(0)',
            '  .off(1/16, x => x.add(note(7)).gain(.45).pan(.78))',
            '  .delay(.36).delaysync(3/16).delayfeedback(.4).pan(.25).gain(.14).orbit(4);',
            'const breakCanon = n("<[0 4 7 9 ~ 7 4 2] [2 5 9 11 ~ 9 5 4] [0 3 7 10 ~ 7 5 3] [1 4 7 9 ~ 7 4 2]>")',
            '  .scale("d4:dorian").s("triangle").fm(1.9).fmh(3).fmdecay(.09).fmsustain(0)',
            '  .decay(.42).sustain(.08).release(.55).jux(rev)',
            '  .delay(.48).delaysync(3/8).delayfeedback(.48).room(.68).roomsize(5.5).gain(.24).orbit(4);',
            'const apexArp = n("0 2 4 7 9 7 4 2").fast(2)',
            '  .scale("<d4:minor bb3:major f4:major c4:major d4:minor bb3:major g3:minor a3:phrygian:dominant bb3:major c4:major d4:minor d4:minor>")',
            '  .s("pulse").pw(.22).pwrate(2.4).pwsweep(.24).lpf(3000).lpenv(2.4).lpdecay(.08).decay(.12).sustain(0)',
            '  .delay(.4).delaysync(3/16).delayfeedback(.44).pan(sine.range(.18, .82).slow(4)).gain(.14).orbit(4);',
            '',
            '// --- Leads, Brass Fanfare & Counter-Melodies (Orbit 5) ---',
            'const leadVerse = note("<[a4 ~ d5 f5 ~ e5 d5 c5] [d5 ~ ~ a4 bb4 ~ d5 ~] [g5 ~ f5 e5 ~ d5 c5 bb4] [a4 ~ ~ ~ cs5 ~ e5 ~]>")',
            '  .s("sawtooth").lpf(2400).lpenv(1.6).lpdecay(.2).vib(5.2).vibmod(.2)',
            '  .attack(.03).decay(.24).sustain(.62).release(.4)',
            '  .delay(.32).delaysync(3/8).delayfeedback(.36).room(.48).roomsize(3.5).gain(.28).orbit(5);',
            'const brassBuild = stack(',
            '  note("<[g4 ~ bb4 d5] [a4 ~ c5 e5] [bb4 ~ d5 f5] [c5 ~ e5 g5] [d5 ~ f5 a5] [eb5 ~ g5 bb5] [e5 ~ d5 c5] [cs5 ~ e5 a5]>")',
            '    .s("sawtooth").ftype("24db").lpf(1900).lpenv(2.4).lpdecay(.18)',
            '    .attack(.04).decay(.28).sustain(.6).release(.35).room(.52).roomsize(4).gain(.26),',
            '  note("<[~ g5 ~ f5] [~ a5 ~ g5] [~ bb5 ~ a5] [~ c6 ~ bb5] [~ a5 ~ f5] [~ bb5 ~ g5] [~ a5 ~ g5] [~ a5 ~ ~]>")',
            '    .s("sine").fm(2.2).fmh(5).fmdecay(.1).fmsustain(0).decay(.35).sustain(.1).release(.4)',
            '    .delay(.35).delaysync(3/16).delayfeedback(.4).pan(.72).gain(.2)',
            ').orbit(5);',
            'const breakSolo = note("<[a5 ~ ~ g5 f5 ~ e5 d5] [e5 ~ ~ ~ c5 ~ ~ ~] [f5 ~ ~ e5 d5 ~ c5 d5] [e5 ~ ~ ~ ~ ~ ~ ~] [g5 ~ ~ f5 e5 ~ d5 c5] [d5 ~ ~ c5 a4 ~ ~ ~] [bb4 ~ d5 f5 ~ g5 a5 ~] [g5 ~ ~ ~ ~ ~ ~ ~]>")',
            '  .s("sine").fm(1.1).fmh(2).vib(5.8).vibmod(.24)',
            '  .attack(.08).decay(.35).sustain(.72).release(.65)',
            '  .delay(.45).delaysync(3/8).delayfeedback(.46).room(.72).roomsize(5.5).gain(.3).orbit(5);',
            'const apexLead = stack(',
            '  note("<[d5 ~ f5 a5 ~ g5 f5 e5] [f5 ~ d5 bb4 ~ d5 f5 a5] [c6 ~ a5 f5 ~ g5 a5 c6] [g5 ~ e5 c5 ~ e5 g5 a5] [a5 ~ g5 f5 ~ e5 d5 c5] [d5 ~ f5 bb5 ~ a5 g5 f5] [g5 ~ bb5 d6 ~ c6 bb5 a5] [a5 ~ ~ e5 cs5 ~ e5 a5] [bb5 ~ a5 g5 ~ f5 d5 f5] [c6 ~ bb5 a5 ~ g5 e5 g5] [a5 ~ f5 d5 ~ f5 a5 d6] [d6 ~ ~ ~ a5 ~ ~ ~]>")',
            '    .s("supersaw").unison(4).spread(.7).detune(.16).lpf(3200).lpenv(1.8).lpdecay(.22)',
            '    .vib(5.5).vibmod(.22).attack(.025).decay(.28).sustain(.68).release(.45)',
            '    .delay(.34).delaysync(3/8).delayfeedback(.38).room(.52).roomsize(4).gain(.32),',
            '  note("<[f5 ~ a5 c6] [d5 ~ f5 bb5] [a5 ~ c6 f6] [e5 ~ g5 c6] [f5 ~ a5 d6] [f5 ~ bb5 d6] [bb5 ~ d6 g6] [e5 ~ a5 cs6] [d6 ~ bb5 f5] [e6 ~ c6 g5] [f6 ~ d6 a5] [a5 ~ ~ ~]>")',
            '    .s("sine").fm(2.8).fmh(4).fmdecay(.12).fmsustain(0).decay(.3).sustain(.06).release(.4)',
            '    .delay(.42).delaysync(3/16).delayfeedback(.44).pan(sine.range(.25, .75).slow(4)).gain(.18)',
            ').orbit(5);',
            '',
            '// --- Atmospheric Sweeps (Orbit 6) ---',
            'const airIntro = s("pink").slow(2).bpf(sine.range(420, 1650).slow(8)).bpq(2.6)',
            '  .attack(1.2).release(1.6).room(.75).roomsize(6).gain(.06).orbit(6);',
            'const airBuild = s("pink").slow(4).bpf(saw.range(500, 4200).slow(8)).bpq(3.8)',
            '  .attack(.8).release(1.2).room(.72).roomsize(5.5).gain(.08).orbit(6);',
            '',
            'stack(',
            '  arrange([4, introPerc], [8, verseDrums], [8, buildDrums], [8, breakDrums], [12, apexDrums], [8, codaDrums]),',
            '  arrange([4, introBass], [8, driveBass], [8, buildBass], [8, breakBass], [12, apexBass], [8, introBass]),',
            '  arrange([4, choirIntro], [8, padMain], [8, padBuild], [8, choirBreak], [12, padApex], [8, choirCoda]),',
            '  arrange([4, clockMotif], [8, pwmArp], [8, pwmArp], [8, breakCanon], [12, apexArp], [8, clockMotif]),',
            '  arrange([4, silence], [8, leadVerse], [8, brassBuild], [8, breakSolo], [12, apexLead], [8, silence]),',
            '  arrange([4, airIntro], [8, silence], [8, airBuild], [8, airIntro], [12, silence], [8, airIntro])',
            ')'
        ].join('\n'),
        polyrhythm_odyssey: [
            '// Polyphonic Labyrinth — 116 BPM Polyrhythmic IDM & Glitch-Jazz Suite (48-cycle Suite)',
            '// I. Polymetric Awakening (4) -> II. Labyrinth Groove (8) -> III. Lydian Improv (8)',
            '// IV. Zero-Gravity Drift (8) -> V. Polyrhythmic Climax (12) -> VI. Maze Echoes (8)',
            'setcpm(116/4)',
            '',
            '// --- Polyrhythmic & Glitch Percussion (Orbit 1) ---',
            'const awakenPerc = stack(',
            '  s("hh*8").swingBy(1/3, 4).hpf(7800).decay(".022 .018 .032 .018").gain(".1 .18 .12 .2"),',
            '  s("rim(5,16)").pan(sine.range(.3, .7).slow(5)).delay(.38).delaysync(3/16).delayfeedback(.42).gain(.18)',
            ').orbit(1);',
            'const grooveDrums = stack(',
            '  s("bd ~ ~ [~ bd] ~ ~ bd ~ ~ [~ bd] ~ ~ bd ~ ~ ~").pdecay(.048).penv(28).gain(.58),',
            '  s("~ ~ ~ ~ sd ~ ~ [~ sd] ~ ~ ~ ~ sd ~ ~ ~").room(.26).roomsize(1.6).gain(.46)',
            '    .every(4, x => x.crush(5)),',
            '  s("hh*8").swingBy(1/3, 4).hpf(7600).decay(".03 .02 .04 .02").gain(".16 .24 .14 .28")',
            '    .every(4, x => x.fast(2)),',
            '  s("rim(5,16,1)").pan(.68).delay(.26).delaysync(3/16).delayfeedback(.32).gain(.2),',
            '  s("cb(3,16,2)").hpf(700).pan(.32).gain(.12),',
            '  s("ht mt lt [~ lt]").mask("<0 0 0 [0 0 1 1]>").room(.32).gain(.36)',
            ').orbit(1);',
            'const improvDrums = stack(',
            '  s("bd ~ ~ bd ~ ~ ~ [~ bd] ~ ~ bd ~ ~ ~ ~ ~").pdecay(.05).gain(.56),',
            '  s("~ ~ ~ ~ [sd,cp] ~ ~ ~ ~ [~ sd] ~ ~ sd ~ [~ sd] ~").room(.3).roomsize(1.8).gain(.46),',
            '  s("hh*16").swingBy(1/4, 4).hpf(8000).decay(".02 .018 .035 .018").gain(".09 .19 .12 .22")',
            '    .degradeBy(.12),',
            '  s("~ ~ oh ~ ~ ~ ~ [~ oh]").cut(1).decay(.18).gain(.19),',
            '  s("rim(7,16)").pan(sine.range(.22, .78).slow(3)).crush(6).gain(.16)',
            ').orbit(1);',
            'const driftPerc = stack(',
            '  s("bd ~ ~ ~ ~ ~ ~ ~").lpf(170).pdecay(.06).gain(.42),',
            '  s("rim(3,16,2)").delay(.52).delaysync(5/16).delayfeedback(.55).pan(perlin.range(.2, .8)).gain(.18),',
            '  s("hh*8").hpf(8600).degradeBy(.35).decay(.02).gain(.12)',
            ').orbit(1);',
            'const climaxDrums = stack(',
            '  s("bd ~ [~ bd] ~ bd ~ ~ [~ bd] ~ ~ bd ~ [~ bd] ~ ~ ~").pdecay(.052).penv(32).distort(.3).gain(.62),',
            '  s("~ ~ ~ ~ [sd,cp] ~ ~ [~ sd] ~ ~ ~ ~ [sd,cp] ~ [sd ~] ~").room(.34).roomsize(2).gain(.5)',
            '    .lastOf(4, () => s("sd*8").crush(5).gain(".24 .32 .4 .48 .56 .64 .72 .8")),',
            '  s("hh*16").swingBy(1/4, 4).hpf(7600).decay(".028 .02 .04 .02").gain(".12 .24 .16 .28")',
            '    .every(3, x => x.fast(2)),',
            '  s("[~ oh]*4").cut(1).decay(.18).gain(.24),',
            '  s("rim(7,16,1)").pan(sine.range(.18, .82).slow(2)).delay(.24).delaysync(3/16).delayfeedback(.32).gain(.19),',
            '  s("ht mt lt lt").fast(2).mask("<0 0 0 [0 0 0 1]>").room(.38).gain(.4)',
            ').orbit(1);',
            '',
            '// --- Slapped & Walking Basslines (Orbit 2) ---',
            'const awakenBass = note("<e1 a1 d2 b1>").s("triangle")',
            '  .lpf(280).attack(.06).decay(.5).sustain(.7).release(.4).gain(.52).orbit(2);',
            'const funkBass = note("<[e2 ~ e2 e3 ~ d2 e2 g2] [a1 ~ a1 a2 ~ g1 a1 b1] [d2 ~ d2 d3 ~ c2 d2 fs2] [b1 ~ b1 b2 ~ a1 b1 d2]>")',
            '  .s("sawtooth").ftype("24db").lpf(sine.range(380, 1250).slow(8)).lpq(5.2)',
            '  .lpenv(3.4).lpdecay(.11).lpsustain(0).decay(.18).sustain(.16).distort(.28).gain(.48).orbit(2);',
            'const lydianBass = note("<[c2 ~ g1 c2 ~ e2 g2 b2] [fs1 ~ cs2 fs2 ~ e2 cs2 a1] [b1 ~ fs2 b2 ~ a2 fs2 ds2] [e1 ~ b1 e2 ~ g2 fs2 d2] [a1 ~ e2 a2 ~ g2 e2 c2] [d2 ~ a1 d2 ~ fs2 a2 c3] [g1 ~ d2 g2 ~ b2 a2 fs2] [b1 ~ fs1 b1 ~ a1 fs1 ds1]>")',
            '  .s("sawtooth").ftype("24db").lpf(560).lpq(4.5).lpenv(2.6).lpdecay(.13)',
            '  .decay(.22).sustain(.24).distort(.22).gain(.48).orbit(2);',
            'const driftBass = note("<e1 ~ b1 ~ a1 ~ d2 ~ c2 ~ g1 ~ b1 ~ e1 ~>")',
            '  .s("sine").fm(.7).fmh(2).lpf(220).attack(.15).decay(.6).sustain(.75).release(.7).gain(.5).orbit(2);',
            'const climaxBass = note("<[e1 e2 ~ e2 g2 ~ fs2 d2] [a1 a2 ~ a2 c3 ~ b2 g2] [c2 c3 ~ c3 e3 ~ d3 b2] [b1 b2 ~ b2 ds3 ~ fs3 ds3]>")',
            '  .s("sawtooth").ftype("ladder").lpf(sine.range(420, 1750).slow(6)).lpq(6)',
            '  .lpenv(3.8).lpdecay(.1).decay(.17).sustain(.18).distort(.38).gain(.5).orbit(2);',
            '',
            '// --- Additive Rhodes, Vowel Clav & Modal Clouds (Orbit 3) ---',
            'const rhodesMain = chord("<Em11 A13 DM9 Bm11>").voicing()',
            '  .struct("t ~ ~ t ~ ~ t ~")',
            '  .s("user").partials([1, .6, .25, .18, .12, .06, .08, .04]).fm(1.4).fmh(4).fmdecay(.08).fmsustain(0)',
            '  .phaser(.42).phaserdepth(.62).attack(.015).decay(.48).sustain(.36).release(.45)',
            '  .room(.45).roomsize(3.2).gain(.38).orbit(3);',
            'const rhodesLydian = stack(',
            '  chord("<CM9#11 F#m11 B7#9 Em9 Am11 D13 GM9#11 B7alt>").voicing()',
            '    .struct("t ~ ~ [~ t] ~ ~ t ~")',
            '    .s("triangle").fm(1.8).fmh(5).fmdecay(.09).fmsustain(0)',
            '    .phaser(.5).phaserdepth(.68).attack(.02).decay(.5).sustain(.38).release(.45)',
            '    .room(.48).roomsize(3.5).gain(.36),',
            '  chord("<Em9 A9 DM9 Bm7>").voicing().struct("~ t ~ t ~ ~ t ~")',
            '    .s("pulse").pw(.2).vowel("<e a o i>").lpf(2600).decay(.11).sustain(0)',
            '    .pan(.32).delay(.25).delaysync(3/16).delayfeedback(.28).gain(.12)',
            ').orbit(3);',
            'const driftCloud = stack(',
            '  chord("<Em11 DM9 CM9#11 Bm11 Am11 GM9 F#m11 B7sus4>").voicing()',
            '    .s("supersaw").unison(6).spread(.95).detune(.24)',
            '    .lpf(perlin.range(480, 1900).slow(10)).attack(.9).decay(.8).sustain(.8).release(1.8)',
            '    .room(.8).roomsize(6.8).gain(.32),',
            '  s("pink").slow(2).bpf(sine.range(400, 2600).slow(12)).bpq(3.2)',
            '    .attack(1.2).release(1.4).room(.78).roomsize(6).gain(.055)',
            ').orbit(3);',
            'const climaxPads = stack(',
            '  chord("<Em11 A13 CM9#11 B7#9>").voicing()',
            '    .s("supersaw").unison(5).spread(.9).detune(.22)',
            '    .lpf(sine.range(720, 2400).slow(8)).attack(.24).decay(.5).sustain(.72).release(.85)',
            '    .room(.56).roomsize(4.5).gain(.3),',
            '  chord("<Em11 A13 CM9#11 B7#9>").voicing().struct("t ~ ~ t ~ t ~ ~")',
            '    .s("user").partials([1, .55, .28, .15, .1, .05]).fm(1.5).fmh(4).fmdecay(.07).fmsustain(0)',
            '    .phaser(.45).phaserdepth(.6).decay(.36).sustain(.24).release(.32).gain(.28)',
            ').orbit(3);',
            '',
            '// --- 5-Against-4 & 7/16 Polymetric Marimba / Crystal Canons (Orbit 4) ---',
            'const polyMarimba5 = n("<[0 2 4 7 9] [2 4 6 9 11] [0 3 5 7 10] [1 4 6 8 11]>")',
            '  .scale("e4:dorian").s("triangle").fm(2.1).fmh(3).fmdecay(.07).fmsustain(0)',
            '  .decay(.28).sustain(.05).release(.32)',
            '  .delay(.38).delaysync(3/16).delayfeedback(.42).room(.48).roomsize(3.5)',
            '  .pan(sine.range(.22, .78).slow(5)).gain(.36).orbit(4);',
            'const polyKalimba7 = stack(',
            '  polyMarimba5.gain(.32),',
            '  n("0 4 7 9 11 7 4").struct("t(7,16)").scale("e5:dorian")',
            '    .s("sine").fm(2.4).fmh(6).fmdecay(.06).fmsustain(0)',
            '    .decay(.22).sustain(0).release(.28).pan(sine.range(.75, .25).slow(7))',
            '    .delay(.35).delaysync(5/16).delayfeedback(.4).gain(.2)',
            ').orbit(4);',
            'const driftBells = n("<[0 ~ 4 ~ 7 ~ 9 ~] [~ 11 ~ 9 ~ 7 ~ 4] [2 ~ 6 ~ 9 ~ 11 ~] [~ 9 ~ 7 ~ 4 ~ 2]>")',
            '  .scale("e5:dorian").s("sine").fm(2.5).fmh(3.5).fmdecay(.16).fmsustain(0)',
            '  .attack(.01).decay(.85).sustain(0).release(1.2).jux(rev)',
            '  .sometimesBy(.35, x => x.add(note(12)))',
            '  .delay(.55).delaysync(3/8).delayfeedback(.55).room(.82).roomsize(6.5).gain(.24).orbit(4);',
            'const climaxPoly = stack(',
            '  polyMarimba5.gain(.34),',
            '  n("0 2 4 7 9 11 9").struct("t(7,16)").scale("e5:dorian")',
            '    .s("pulse").pw(.24).pwrate(2.2).pwsweep(.2).lpf(2800).lpenv(2.2).lpdecay(.08)',
            '    .decay(.14).sustain(0).pan(sine.range(.18, .82).slow(3))',
            '    .delay(.36).delaysync(3/16).delayfeedback(.42).gain(.13)',
            ').orbit(4);',
            '',
            '// --- Expressive Fusion Leads & Delayed Shadows (Orbit 5) ---',
            'const jazzLead = note("<[~ b4 d5 e5 ~ fs5 a5 g5] [e5 ~ cs5 a4 ~ ~ b4 cs5] [d5 ~ fs5 a5 ~ b5 a5 fs5] [e5 ~ d5 b4 ~ ~ ~ ~] [~ e5 g5 b5 ~ a5 g5 fs5] [e5 ~ d5 c5 ~ b4 a4 g4] [fs4 ~ a4 d5 ~ fs5 a5 g5] [fs5 ~ ds5 b4 ~ ~ ~ ~]>")',
            '  .s("square").lpf(2200).lpenv(2).lpdecay(.14).vib(5.8).vibmod(.22)',
            '  .attack(.02).decay(.24).sustain(.52).release(.32)',
            '  .off(3/16, x => x.add(note(7)).gain(.35).pan(.78))',
            '  .delay(.34).delaysync(3/16).delayfeedback(.38).room(.48).roomsize(3.5).pan(.35).gain(.26).orbit(5);',
            'const climaxLead = note("<[e5 ~ g5 b5 ~ a5 g5 fs5] [e5 ~ fs5 a5 ~ g5 fs5 e5] [g5 ~ b5 d6 ~ c6 b5 a5] [fs5 ~ a5 b5 ~ ds6 b5 fs5] [e5 ~ b5 e6 ~ d6 b5 a5] [cs6 ~ a5 e5 ~ g5 a5 b5] [b5 ~ g5 e5 ~ fs5 g5 b5] [b5 ~ a5 fs5 ~ ds5 fs5 b5] [e6 ~ d6 b5 ~ a5 g5 e5] [cs6 ~ b5 a5 ~ g5 e5 cs5] [g5 ~ b5 d6 ~ e6 d6 b5] [e6 ~ ~ ~ b5 ~ ~ ~]>")',
            '  .s("sawtooth").ftype("24db").lpf(2800).lpenv(2.2).lpdecay(.18).vowel("<a e i o>")',
            '  .vib(6).vibmod(.24).attack(.02).decay(.26).sustain(.62).release(.4)',
            '  .delay(.36).delaysync(3/16).delayfeedback(.4).room(.52).roomsize(4).gain(.3).orbit(5);',
            '',
            'stack(',
            '  arrange([4, awakenPerc], [8, grooveDrums], [8, improvDrums], [8, driftPerc], [12, climaxDrums], [8, awakenPerc]),',
            '  arrange([4, awakenBass], [8, funkBass], [8, lydianBass], [8, driftBass], [12, climaxBass], [8, awakenBass]),',
            '  arrange([4, rhodesMain], [8, rhodesMain], [8, rhodesLydian], [8, driftCloud], [12, climaxPads], [8, rhodesMain]),',
            '  arrange([4, polyMarimba5], [8, polyKalimba7], [8, polyMarimba5], [8, driftBells], [12, climaxPoly], [8, polyMarimba5]),',
            '  arrange([4, silence], [8, silence], [8, jazzLead], [8, silence], [12, climaxLead], [8, silence])',
            ')'
        ].join('\n')
    };
    const REF_GROUPS = [
        { key: 'strudel_ref_drums', items: [['bd', 's("bd*4")'], ['sd', 's("~ sd ~ sd")'], ['cp', 's("~ cp ~ cp")'], ['hh', 's("hh*8")'], ['oh', 's("~ ~ ~ oh")'], ['rim', 's("rim(3,8)")'], ['cb', 's("~ cb ~ ~")'], ['lt', 'lt'], ['mt', 'mt'], ['ht', 'ht']] },
        { key: 'strudel_ref_synths', items: [['sawtooth', '.s("sawtooth")'], ['supersaw', '.s("supersaw").unison(4)'], ['pulse', '.s("pulse").pw(.3)'], ['triangle', '.s("triangle")'], ['sine', '.s("sine")'], ['square', '.s("square")']] },
        { key: 'strudel_ref_fx', items: [['lpf', '.lpf(1200)'], ['hpf', '.hpf(240)'], ['lpq', '.lpq(6)'], ['room', '.room(.45)'], ['delay', '.delay(.35)'], ['distort', '.distort(.35)'], ['crush', '.crush(6)'], ['phaser', '.phaser(.4)']] }
    ];

    // Quiet syntax colours for the editor: comments, strings, numbers, calls and punctuation.
    const TOKENS = /(\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$))|("(?:\\.|[^"\\\n])*"?|'(?:\\.|[^'\\\n])*'?|`(?:\\.|[^`\\])*`?)|(\b\d+(?:\.\d+)?\b|(?<![\w\x5d)])\.\d+)|([A-Za-z_$][\w$]*)(?=\s*\()|([()\x5b\x5d{},.;:+\-*/=<>!&|?]+)/g;
    const KINDS = ['comment', 'string', 'number', 'call', 'punct'];
    const escapeCode = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    function highlight(source) {
        let out = '', last = 0;
        source.replace(TOKENS, (match, ...groups) => {
            const at = groups[KINDS.length], kind = KINDS[groups.findIndex(g => g !== undefined)];
            out += escapeCode(source.slice(last, at)) + '<span class="is-' + kind + '">' + escapeCode(match) + '</span>';
            last = at + match.length;
            return match;
        });
        return out + escapeCode(source.slice(last)) + '\n';
    }

    function create(host, options) {
        const { tr, signal } = options;
        let frame = null, request = 0, timer = 0, loading = false, running = false, disposed = false, refOpen = false, painted = null;
        const el = (tag, className, text) => { const node = document.createElement(tag); if (className) node.className = className; if (text) node.textContent = text; return node; };
        const icon = (name, size) => window.SynthStudioIcons?.svg(name, size) || '';
        const button = (className, name, label, size = 16) => {
            const node = el('button', className);
            node.type = 'button';
            node.innerHTML = name ? icon(name, size) : '';
            if (label) node.append(el('span', '', label));
            return node;
        };
        host.className = 'ss-strudel-workbench';
        const app = host.closest('.ss-app');

        // Transport and status sit in the console of the window while this device is shown.
        const deck = el('div', 'ss-dev-console ss-strudel-console');
        const run = button('ss-key is-primary ss-strudel-run', 'play', tr('strudel_run')), stopButton = button('ss-key ss-strudel-stop', 'stop', tr('stop'));
        run.dataset.strudelRun = ''; stopButton.dataset.strudelStop = '';
        run.title = tr('strudel_run') + ' (' + (window.SynthStudioCurves?.keys?.('Ctrl+Enter') ?? 'Ctrl+Enter') + ')';
        const display = el('div', 'ss-glass ss-strudel-display'), lamp = el('i', 'ss-led'), status = el('output');
        lamp.setAttribute('aria-hidden', 'true');
        status.setAttribute('role', 'status');
        display.append(lamp, status);
        deck.append(run, stopButton, display);

        // Everything else in the device bar.
        const tools = el('div', 'ss-dev-bar ss-strudel-tools');
        tools.setAttribute('role', 'toolbar'); tools.setAttribute('aria-label', 'Strudel');
        const plate = el('span', 'ss-strudel-name');
        plate.append(el('b', '', 'STRUDEL'), el('small', '', 'live code'));
        const fileKey = button('ss-key is-small ss-strudel-filekey', 'file', tr('strudel_file'));
        fileKey.insertAdjacentHTML('beforeend', icon('chevron-down', 12));
        const select = el('select', 'ss-field ss-strudel-examples');
        select.setAttribute('aria-label', tr('strudel_examples'));
        select.append(new Option(tr('strudel_examples'), ''));
        for (const key of Object.keys(examples)) select.append(new Option(tr('strudel_' + key), key));
        const refToggle = button('ss-key is-small ss-strudel-refkey', 'library', tr('strudel_ref'));
        refToggle.dataset.strudelRefToggle = ''; refToggle.setAttribute('aria-expanded', 'false');
        refToggle.title = tr('strudel_ref');
        const file = el('input'); file.type = 'file'; file.accept = '.strudel,.txt,text/plain'; file.hidden = true;
        file.dataset.vdPicker = 'synth-studio'; file.dataset.vdPickerPath = 'Music';
        const link = (href, label) => { const node = el('a', 'ss-strudel-link', label); node.href = href; return node; };
        const guide = link('https://strudel.cc/workshop/getting-started/', tr('strudel_guide')); guide.target = '_blank'; guide.rel = 'noopener noreferrer';
        const source = link('/js/vendor/strudel/sources.zip', tr('strudel_source')); source.download = 'strudel-1.4.0-sources.zip';
        const links = el('span', 'ss-strudel-links'); links.append(guide, source);
        tools.append(plate, fileKey, select, refToggle, links);

        const fileMenu = el('div', 'ss-menu ss-strudel-filemenu');
        fileMenu.setAttribute('role', 'menu'); fileMenu.setAttribute('aria-label', tr('strudel_file')); fileMenu.hidden = true;
        const entry = (name, label) => { const node = button('', name, label); node.setAttribute('role', 'menuitem'); return node; };
        const importButton = entry('open', tr('strudel_open')), download = entry('download', tr('strudel_download'));
        fileMenu.append(importButton, download);
        if (app) {
            app.append(fileMenu);
            window.SynthStudioShell?.menu(fileKey, fileMenu, { signal });
        }

        const code = el('textarea'); code.dataset.strudelCode = ''; code.spellcheck = false; code.maxLength = LIMIT; code.setAttribute('aria-label', tr('strudel_code'));
        code.value = examples.synthwave;
        try { const saved = localStorage.getItem(KEY); if (fits(saved)) code.value = saved; } catch (_) {}

        const main = el('div', 'ss-strudel-main');
        const editor = el('div', 'ss-strudel-editor ss-glass'), gutter = el('div', 'ss-strudel-gutter'), box = el('div', 'ss-strudel-codebox'), paintLayer = el('pre', 'ss-strudel-paint');
        gutter.setAttribute('aria-hidden', 'true'); paintLayer.setAttribute('aria-hidden', 'true');
        code.wrap = 'off';
        box.append(paintLayer, code);
        editor.append(gutter, box);
        const follow = () => { gutter.scrollTop = code.scrollTop; paintLayer.style.transform = 'translate(' + -code.scrollLeft + 'px,' + -code.scrollTop + 'px)'; };
        const lines = () => {
            const count = code.value.split('\n').length;
            if (gutter.dataset.lines !== String(count)) { gutter.dataset.lines = String(count); gutter.dataset.numbers = Array.from({ length: count }, (_, i) => i + 1).join('\n'); }
            if (painted !== code.value) { painted = code.value; paintLayer.innerHTML = highlight(code.value); }
            follow();
        };

        const refPane = el('aside', 'ss-strudel-ref ss-plate'); refPane.hidden = true;
        refPane.setAttribute('aria-label', tr('strudel_ref'));
        for (const group of REF_GROUPS) {
            const sec = el('div', 'ss-strudel-ref-group');
            const heading = el('strong', 'ss-eng', tr(group.key));
            const chips = el('div', 'ss-strudel-ref-chips');
            for (const [label, snippet] of group.items) {
                const chip = el('button', 'ss-chip', label);
                chip.type = 'button';
                chip.dataset.strudelSnippet = snippet;
                chip.title = snippet;
                chips.append(chip);
            }
            sec.append(heading, chips);
            refPane.append(sec);
        }

        // One line of fixed height for the hint or the error, so that nothing moves when something goes wrong.
        const line = el('div', 'ss-strudel-line'), hint = el('p', 'ss-strudel-hint', tr('strudel_hint')), problem = el('p', 'ss-strudel-problem');
        problem.dataset.truncate = ''; problem.hidden = true;
        line.append(hint, problem);

        main.append(editor, refPane);
        host.append(deck, tools, main, line, file);
        const TONE = { loading: 'amber', sound: 'amber', playing: 'green', error: 'red', draft_error: 'red' };
        const message = (key, detail = '') => {
            status.dataset.strudelState = key; display.dataset.state = key;
            status.replaceChildren(el('span', 'ss-strudel-state', tr('strudel_' + key)));
            if (detail) status.append(el('span', 'ss-strudel-detail', ': ' + detail));
            lamp.className = TONE[key] ? 'ss-led is-lit' : 'ss-led';
            lamp.dataset.tone = TONE[key] || '';
            const failed = TONE[key] === 'red';
            problem.hidden = !failed; hint.hidden = failed;
            problem.textContent = failed ? tr('strudel_' + key) + (detail ? ': ' + detail : '') : '';
            problem.title = problem.textContent;
        };
        message('idle');
        const persist = () => { lines(); if (!fits(code.value)) { message('error'); return; } try { localStorage.setItem(KEY, code.value); } catch (_) { message('draft_error'); } };
        function refresh() {
            run.disabled = disposed || loading || options.blocked();
            code.readOnly = options.readonly();
            select.disabled = importButton.disabled = options.readonly();
            refPane.querySelectorAll('button').forEach(b => { b.disabled = options.readonly(); });
        }
        function stop() {
            request++; clearTimeout(timer); frame?.remove(); frame = null; loading = running = false;
            if (!disposed) { message('idle'); refresh(); }
        }
        function evaluate() {
            if (disposed || options.blocked() || loading || !code.value.trim()) return;
            if (!fits(code.value)) { message('error'); return; }
            options.beforePlay(); persist(); loading = true; message('loading'); refresh();
            const current = ++request;
            const send = () => frame?.contentWindow?.postMessage({ strudel: 1, type: 'evaluate', request: current, code: code.value, soundLabel: tr('strudel_sound') }, '*');
            clearTimeout(timer);
            timer = setTimeout(() => { stop(); message('error'); }, 15000);
            if (frame) { send(); return; }
            frame = el('iframe', 'ss-strudel-frame'); frame.title = tr('strudel_sound'); frame.sandbox = 'allow-scripts'; frame.allow = 'autoplay'; frame.referrerPolicy = 'no-referrer'; frame.hidden = true;
            frame.src = '/api/desktop/synth-studio/strudel';
            main.append(frame);
            // Ready comes from the initialized engine, rather than the document load event.
            frame._send = send;
        }
        window.addEventListener('message', event => {
            const data = event.data;
            if (!frame || event.source !== frame.contentWindow || event.origin !== 'null' || data?.strudel !== 1) return;
            if (data.type === 'ready') { const send = frame._send; frame._send = null; if (loading) send?.(); return; }
            if (data.request !== request || !['playing', 'sound', 'error'].includes(data.type)) return;
            clearTimeout(timer); loading = false;
            if (data.type === 'error') { const detail = typeof data.message === 'string' ? data.message.slice(0, 500) : ''; stop(); message('error', detail); }
            else { running = true; frame.hidden = data.type !== 'sound'; message(data.type); refresh(); }
        }, { signal });
        run.addEventListener('click', evaluate, { signal });
        stopButton.addEventListener('click', stop, { signal });
        refToggle.addEventListener('click', () => {
            refOpen = !refOpen;
            refPane.hidden = !refOpen;
            refToggle.setAttribute('aria-expanded', String(refOpen));
        }, { signal });
        refPane.addEventListener('click', event => {
            const btn = event.target.closest('[data-strudel-snippet]');
            if (!btn || options.readonly()) return;
            const snippet = btn.dataset.strudelSnippet;
            const start = code.selectionStart ?? code.value.length;
            const end = code.selectionEnd ?? start;
            const next = code.value.slice(0, start) + snippet + code.value.slice(end);
            if (!fits(next)) { message('error'); return; }
            code.value = next;
            code.focus();
            code.setSelectionRange(start + snippet.length, start + snippet.length);
            persist();
        }, { signal });
        code.addEventListener('input', persist, { signal });
        code.addEventListener('keydown', event => { if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') { event.preventDefault(); evaluate(); } }, { signal });
        select.addEventListener('change', async () => {
            const value = examples[select.value], initial = code.value; select.value = '';
            if (!value || options.readonly()) return;
            const isPreset = !initial.trim() || Object.values(examples).includes(initial);
            if (initial !== value && !isPreset && !await options.confirm()) return;
            if (disposed || options.readonly() || code.value !== initial) return;
            code.value = value; persist();
            if (running) evaluate();
        }, { signal });
        importButton.addEventListener('click', () => file.click(), { signal });
        file.addEventListener('change', async () => {
            const selected = file.files[0]; file.value = '';
            if (!selected || options.readonly()) return;
            if (selected.size > LIMIT) { message('error'); return; }
            const generation = request, initial = code.value;
            try { const value = await selected.text(); if (disposed || options.readonly() || generation !== request || !await options.confirm()) return; if (disposed || options.readonly() || generation !== request || code.value !== initial) return; stop(); code.value = value; persist(); }
            catch (_) { if (!disposed) message('error'); }
        }, { signal });
        download.addEventListener('click', () => {
            const url = URL.createObjectURL(new Blob([code.value], { type: 'text/plain;charset=utf-8' })), link = el('a');
            link.href = url; link.download = 'Synth Studio.strudel'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
        }, { signal });
        signal.addEventListener('abort', () => { disposed = true; stop(); fileMenu.remove(); }, { once: true });
        code.addEventListener('scroll', follow, { signal });
        lines(); refresh();
        return { stop, refresh, running: () => running };
    }
    window.SynthStudioStrudel = { create, examples };
})();

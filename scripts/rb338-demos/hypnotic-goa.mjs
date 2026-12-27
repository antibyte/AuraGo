// SPDX-License-Identifier: GPL-3.0-only
// "Hypnotic Goa": acid Goa trance, 136 BPM, F# Phrygian dominant. A rolling sawtooth 303 drives
// the hypnotic 16th-note trance bass while a resonant second 303 weaves exotic Phrygian melodies
// through stereo delay and PCF sweeps over a tight 909 four-on-the-floor pulse.
export default {
    slug: 'hypnotic-goa',
    title: 'Hypnotic Goa',
    style: 'Acid Goa trance',
    bpm: 136,
    shuffle: 0,
    text: 'Original demo for the RB-338 mode of AuraGo Synth Studio. Acid Goa trance, 136 BPM. Press Play in song mode.',

    start: {
        'mix.master': 108,
        'mix.ch1.level': 112, 'mix.ch2.level': 106, 'mix.ch3.level': 114, 'mix.ch4.level': 118,
        'mix.ch1.pan': 58, 'mix.ch2.pan': 78, 'mix.ch3.pan': 70, 'mix.ch4.pan': 64,
        'mix.ch1.send': 16, 'mix.ch2.send': 56, 'mix.ch3.send': 10, 'mix.ch4.send': 0,
        'mix.ch1.dist': 1, 'mix.ch2.dist': 1, 'mix.ch3.dist': 1, 'mix.ch4.dist': 1,
        'mix.comp': 1, 'mix.pcf': 2,
        't1.wave': 0, 't1.tune': 64, 't1.cutoff': 28, 't1.reso': 84, 't1.envmod': 82, 't1.decay': 42, 't1.accent': 72,
        't2.wave': 0, 't2.tune': 64, 't2.cutoff': 68, 't2.reso': 72, 't2.envmod': 70, 't2.decay': 44, 't2.accent': 78,
        'd909.bd_level': 114, 'd909.bd_tune': 52, 'd909.bd_attack': 76, 'd909.bd_decay': 66,
        'd909.sd_level': 86, 'd909.sd_tone': 78, 'd909.sd_snappy': 90, 'd909.cp_level': 96, 'd909.rs_level': 66,
        'd909.hh_level': 86, 'd909.ch_decay': 22, 'd909.oh_decay': 48, 'd909.cc_level': 86, 'd909.rc_level': 68, 'd909.ac_level': 48,
        'd808.bd_level': 0, 'd808.ch_level': 102, 'd808.cb_level': 90, 'd808.oh_level': 0, 'd808.ac_level': 42,
        'delay.on': 1, 'delay.steps': 3, 'delay.triplet': 1, 'delay.feedback': 74, 'delay.pan': 76,
        'dist.on': 1, 'dist.amount': 78, 'dist.shape': 0,
        'comp.on': 1, 'comp.ratio': 84, 'comp.threshold': 88,
        'pcf.on': 1, 'pcf.freq': 68, 'pcf.q': 46, 'pcf.amt': 24, 'pcf.pattern': 14, 'pcf.dec': 76, 'pcf.mode': 1
    },

    patterns: {
        t1: {
            rollA: 'F# F# F#^> F# G F# F#^> F# F# F# C#^> F# A# F# G~ F#',
            rollB: 'F# F# F#^> G F# C#^> A# F# D^> C#^ A# F# G F# E F#',
            rollC: 'F# F#^> F# G> A# F#^> C#^> A# D^> C#^ A# G~ F# E F# G',
            pedal: 'F# . . F# . . F#^> . F# . . G . . F# .',
            sub: 'F#v . . . F#v . . . Gv . . . F#v . . .'
        },
        t2: {
            leadA: 'C#^> . D^~ C#^ A# . G . A#^ . C#^ . D^> . C#^ .',
            leadB: 'F#^> . G^~ F#^ D^ . C#^ . A#^ . G . A#~ C#^ . .',
            leadC: 'C#^ D^ F#^> D^ C#^ A# G~ A# C#^> D^ C#^ A# G F# E F#',
            trance: 'F#^ . A#^ . C#^ . D^> . C#^ . A#^ . G . F#^ .',
            call: 'C#^~ D^ . . . . A#^ . . . G~ F# . . . .'
        },
        d808: {
            shaker: { CH: 'x.xxx.xxx.xxx.xx', AC: 'x...x...x...x...' },
            poly: { CH: 'x.xxx.xxx.xxx.xx', CB: '..x...x.....x...', AC: 'x...x...x...x...' }
        },
        d909: {
            kick: { BD: 'x...x...x...x...' },
            drive: { BD: 'x...x...x...x...', OH: '..x...x...x...x.' },
            full: { BD: 'x...x...x...x...', OH: '..x...x...x...x.', CH: '.x.x.x.x.x.x.x.x', CP: '....x.......x...' },
            full2: { BD: 'x...x...x...x...', OH: '..x...x...x...x.', CH: '.x.x.x.x.x.x.x.x', CP: '....x.......x...', RS: '..x....x..x.....' },
            peak: { BD: 'x...x...x...x...', OH: '..x...x...x...x.', CH: '.x.x.x.x.x.x.x.x', CP: '....x.......x...', RC: 'x.x.x.x.x.x.x.x.', CC: 'x...............' },
            fill: { BD: 'x...x...x...x...', SD: '........x.x.xxxx', CP: '....x...........', OH: '..x...x.........', CH: '.x.x.x.x........' },
            tick: { CH: '.x.x.x.x.x.x.x.x', RS: 'x..x..x..x..x..x' },
            crash: { BD: 'x...x...x...x...', CC: 'x...............', OH: '..x...x...x...x.', CP: '....x.......x...' }
        }
    },

    arrangement: [
        { name: 'intro', bars: 8, t1: '-*4 pedal*4', d909: 'kick*4 drive*4', d808: '-*4 shaker*4',
            auto: [{ to: 't1.cutoff', points: [[4, 24], [8, 56]], curve: 'exp' }] },
        {
            name: 'build', bars: 8, t1: 'rollA*3 rollB rollA*3 rollC', t2: '-*4 call*4', d909: 'full*7 fill', d808: 'shaker*8',
            auto: [
                { to: 't1.cutoff', points: [[0, 34], [8, 76]], curve: 'exp' },
                { to: 't1.reso', points: [[0, 92], [8, 108]] },
                { to: 't2.cutoff', points: [[4, 42], [8, 84]] }
            ]
        },
        {
            name: 'trance', bars: 16, t1: '(rollA rollA rollB rollA rollA rollB rollA rollC)*2', t2: 'leadA leadB leadA trance leadA leadB leadC trance',
            d909: '(crash full*5 full2 fill)*2', d808: '(poly*4 shaker*4)*2',
            set: { 't1.envmod': 94, 'mix.ch2.send': 66 },
            auto: [
                { to: 't1.cutoff', lfo: { center: 62, depth: 24, period: 4, bars: 16 } },
                { to: 't2.cutoff', lfo: { center: 82, depth: 26, period: 4, bars: 16, wave: 'tri' } }
            ]
        },
        {
            name: 'breakdown', bars: 8, t1: 'pedal*4 sub*4', t2: 'call call trance trance leadA leadB leadC leadC', d909: '-*4 tick*4', d808: '-*8',
            set: { 'mix.ch2.send': 82, 'delay.feedback': 84, 'pcf.amt': 76 },
            auto: [
                { to: 't1.cutoff', points: [[0, 40], [8, 28]] },
                { to: 't2.cutoff', points: [[0, 34], [8, 112]], curve: 'exp' },
                { to: 't2.reso', points: [[0, 72], [8, 102]] },
                { to: 'pcf.freq', points: [[0, 32], [4, 106], [8, 42]], curve: 'smooth' }
            ]
        },
        {
            name: 'climax', bars: 16, t1: '(rollA rollB rollA rollC)*4', t2: '(leadA leadB leadC trance)*4',
            d909: '(peak full full2 full)*3 peak full full2 fill', d808: 'poly*16',
            set: { 'pcf.amt': 26, 'mix.ch2.send': 64, 'delay.feedback': 78, 't1.envmod': 102, 't1.decay': 36 },
            auto: [
                { to: 't1.cutoff', points: [[0, 44], [8, 96], [12, 62], [16, 102]] },
                { to: 't2.cutoff', lfo: { center: 92, depth: 24, period: 2, bars: 16 } },
                { to: 't1.reso', points: [[0, 104], [16, 116]] }
            ]
        },
        {
            name: 'outro', bars: 8, t1: 'rollA rollA pedal pedal sub*4', t2: 'call*2 -*6', d909: 'full drive*3 kick*4', d808: 'shaker*4 -*4',
            auto: [
                { to: 't1.cutoff', points: [[0, 76], [8, 20]] },
                { to: 'mix.ch1.level', points: [[4, 114], [8, 44]] },
                { to: 'mix.ch4.level', points: [[4, 122], [8, 68]] }
            ]
        }
    ]
};

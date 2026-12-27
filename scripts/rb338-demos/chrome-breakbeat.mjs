// SPDX-License-Identifier: GPL-3.0-only
// "Chrome Breakbeat": Detroit acid breaks, 126 BPM, C minor with shuffle. Booming 808 broken-beat
// kicks and toms interlock with crisp 909 snares and swung hats under a funky square 303 sub-bass
// and a razor-sharp saw 303 counter-riff swept through delay and bandpass PCF.
export default {
    slug: 'chrome-breakbeat',
    title: 'Chrome Breakbeat',
    style: 'Detroit acid breaks',
    bpm: 126,
    shuffle: 22,
    text: 'Original demo for the RB-338 mode of AuraGo Synth Studio. Detroit acid breaks, 126 BPM. Press Play in song mode.',

    start: {
        'mix.master': 106,
        'mix.ch1.level': 116, 'mix.ch2.level': 108, 'mix.ch3.level': 118, 'mix.ch4.level': 118,
        'mix.ch1.pan': 56, 'mix.ch2.pan': 80, 'mix.ch3.pan': 64, 'mix.ch4.pan': 68,
        'mix.ch1.send': 10, 'mix.ch2.send': 54, 'mix.ch3.send': 10, 'mix.ch4.send': 6,
        'mix.ch1.dist': 1, 'mix.ch2.dist': 1, 'mix.ch3.dist': 1, 'mix.ch4.dist': 1,
        'mix.comp': 1, 'mix.pcf': 2,
        't1.wave': 1, 't1.tune': 64, 't1.cutoff': 44, 't1.reso': 80, 't1.envmod': 64, 't1.decay': 42, 't1.accent': 82,
        't2.wave': 0, 't2.tune': 64, 't2.cutoff': 74, 't2.reso': 76, 't2.envmod': 72, 't2.decay': 38, 't2.accent': 84,
        'd808.bd_level': 122, 'd808.bd_tone': 44, 'd808.bd_decay': 70, 'd808.sd_level': 76, 'd808.sd_tone': 68, 'd808.sd_snappy': 74,
        'd808.cp_level': 84, 'd808.cb_level': 92, 'd808.ac_level': 56,
        'd808.lt_level': 100, 'd808.mt_level': 100, 'd808.ht_level': 100, 'd808.lt_tuning': 48, 'd808.mt_tuning': 64, 'd808.ht_tuning': 82,
        'd808.ch_level': 74, 'd808.oh_level': 80, 'd808.oh_decay': 40, 'd808.cy_level': 80, 'd808.cy_decay': 84,
        'd909.bd_level': 0, 'd909.sd_level': 106, 'd909.sd_tone': 78, 'd909.sd_snappy': 94, 'd909.cp_level': 100, 'd909.rs_level': 76,
        'd909.hh_level': 92, 'd909.ch_decay': 20, 'd909.oh_decay': 40, 'd909.cc_level': 88, 'd909.rc_level': 72, 'd909.ac_level': 52,
        'delay.on': 1, 'delay.steps': 3, 'delay.triplet': 1, 'delay.feedback': 72, 'delay.pan': 80,
        'dist.on': 1, 'dist.amount': 72, 'dist.shape': 0,
        'comp.on': 1, 'comp.ratio': 82, 'comp.threshold': 86,
        'pcf.on': 1, 'pcf.freq': 72, 'pcf.q': 50, 'pcf.amt': 20, 'pcf.pattern': 24, 'pcf.dec': 74, 'pcf.mode': 0
    },

    patterns: {
        t1: {
            funkA: 'C . . C^> . G . C . A# . C^ . D# . G~',
            funkB: 'C . C^ . . G . F . D# . G . A#> . C',
            funkC: 'C . . C^> G~ F . D# . G . A#> . G . F',
            low: 'Cv . . . . . Cv . . . Gv . . . A#v .',
            pulse: 'C . C . . . C^> . . . G . . . A# .'
        },
        t2: {
            hookA: '. G^ . C\'^> . . A#^~ G^ . D#^ . . G^ . . .',
            hookB: 'C\'^> . A#^ . G^ . D#^> . F^ . G^~ A#^ . G^ . .',
            hookC: 'D#^ . G^ . C\'^> . A#^ . G^ . F^~ D#^ . C^ . .',
            stab: '. . C^> . . . D#^ . . . G^> . . . . .',
            seq: 'C^ D#^ G^ C\'^> A#^ G^ D#^ C^ C^ D#^ G^ C\'^> G^ D#^ F^ G^'
        },
        d808: {
            bkA: { BD: 'x.....x...x.....', CB: '..x.......x.....', OH: '..............x.', AC: 'x.......x.......' },
            bkB: { BD: 'x..x..x...x..x..', CB: '..x...x.....x...', LT: '...........x....', AC: 'x...........x...' },
            bkC: { BD: 'x.....x.x.x...x.', CB: '..x.......x...x.', OH: '.............x..', AC: 'x.......x.......' },
            toms: { LT: 'x..x..x.....x...', MT: '....x..x......x.', HT: '..x........x..x.', CB: '....x.......x...', AC: 'x...x...x...x...' },
            fill: { BD: 'x.....x.........', LT: '........x.x.....', MT: '..........x.x...', HT: '............x.x.', CY: 'x...............' },
            hold: { BD: 'x...............', CY: 'x...............' }
        },
        d909: {
            snareA: { SD: '....x.......x...', CP: '....x.......x...', CH: 'x.x.x.x.x.x.x.x.', OH: '.......x........' },
            snareB: { SD: '....X..x....X...', CP: '....x.......x..x', CH: 'x.x.x.x.x.x.x.x.', RS: '..x.......x.....' },
            snareC: { SD: '....X..x....f...', CP: '....x.......x...', CH: 'x.xxx.xxx.xxx.x.', OH: '.............x..', RC: 'x...x...x...x...' },
            fill9: { SD: '....x...x.x.xxxx', CP: '....x...........', CH: 'x.x.x.x.........', CC: 'x...............' },
            hats: { CH: 'x.x.x.x.x.x.x.x.', RS: '..x...x...x...x.' },
            ride: { SD: '....X..x....X...', CP: '....x.......x...', RC: 'x.x.x.x.x.x.x.x.', CC: 'x...............' }
        }
    },

    arrangement: [
        { name: 'intro', bars: 8, t1: '-*4 pulse*4', d808: 'bkA*3 bkB bkA*3 fill', d909: 'hats*4 snareA*4',
            auto: [{ to: 't1.cutoff', points: [[4, 30], [8, 58]], curve: 'exp' }] },
        {
            name: 'groove', bars: 8, t1: 'funkA funkA funkB funkA funkA funkB funkA funkC', t2: '-*4 stab*4',
            d808: 'bkA bkB bkA bkC bkA bkB bkA fill', d909: 'snareA*3 snareB snareA*3 fill9',
            auto: [
                { to: 't1.cutoff', points: [[0, 48], [8, 78]] },
                { to: 't2.cutoff', points: [[4, 52], [8, 86]] }
            ]
        },
        {
            name: 'drive', bars: 16, t1: '(funkA funkB funkA funkC)*4', t2: '(hookA hookB hookA hookC)*4',
            d808: '(bkB bkC bkA bkB bkB bkC bkA fill)*2', d909: '(snareB snareC snareB snareA snareB snareC snareB fill9)*2',
            set: { 't1.envmod': 72, 'mix.ch2.send': 60 },
            auto: [
                { to: 't1.cutoff', lfo: { center: 66, depth: 22, period: 4, bars: 16 } },
                { to: 't2.cutoff', lfo: { center: 84, depth: 26, period: 4, bars: 16, wave: 'tri' } }
            ]
        },
        {
            name: 'break', bars: 8, t1: 'low*4 pulse*4', t2: 'stab*2 seq*6', d808: 'toms*3 hold toms*3 fill', d909: '-*4 hats*3 fill9',
            set: { 'mix.ch2.send': 82, 'delay.feedback': 82, 'pcf.amt': 76 },
            auto: [
                { to: 't1.cutoff', points: [[0, 38], [8, 72]] },
                { to: 't2.cutoff', points: [[0, 36], [8, 112]], curve: 'exp' },
                { to: 't2.reso', points: [[0, 74], [8, 102]] },
                { to: 'pcf.freq', points: [[0, 108], [4, 34], [8, 92]], curve: 'smooth' }
            ]
        },
        {
            name: 'peak', bars: 16, t1: '(funkB funkA funkC funkB)*4', t2: '(hookB hookC hookA seq)*4',
            d808: '(bkB bkC bkB bkC bkB bkA bkC fill)*2', d909: '(ride snareC snareB snareC)*3 ride snareC snareB fill9',
            set: { 'pcf.amt': 24, 'mix.ch2.send': 60, 'delay.feedback': 76, 't1.decay': 36, 't2.decay': 36 },
            auto: [
                { to: 't2.cutoff', lfo: { center: 92, depth: 26, period: 2, bars: 16 } },
                { to: 't1.cutoff', points: [[0, 74], [8, 102], [16, 78]] },
                { to: 'd808.bd_decay', points: [[0, 70], [8, 86], [16, 70]] }
            ]
        },
        {
            name: 'outro', bars: 8, t1: 'funkA funkB low*6', t2: 'stab*2 -*6', d808: 'bkA bkB bkA bkA bkA bkA hold -', d909: 'snareA*2 hats*6',
            auto: [
                { to: 't1.cutoff', points: [[0, 72], [8, 22]] },
                { to: 'mix.ch3.level', points: [[4, 118], [8, 66]] },
                { to: 'mix.ch4.level', points: [[4, 120], [8, 66]] }
            ]
        }
    ]
};

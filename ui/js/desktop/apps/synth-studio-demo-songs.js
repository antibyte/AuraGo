// SPDX-License-Identifier: MIT
// Synth Studio demo songs: the showcase arrangement "Neon Sketch" and the three templates.
// Moved out of synth-studio-model.js (Retro Speech plan 4, Task 0) so the model stays below the line budget.
// createDemoSongs(M) receives the model bindings the songs are built from and returns { demo, template }.
// The model calls it at call time, so this file only has to be loaded before the first demo() or template() call;
// the loaders list it right after the model.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.SynthStudioDemoSongs = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
    'use strict';

    function createDemoSongs(M) {
        const { BAR, create, addTrack, validate, cloneClip, insertSpec, patternById, instrumentFor, makePattern, newID: randomId } = M;

        // Demo-only four-bar phrases in A minor at 112 BPM. The Am-F-C-G cycle builds through
        // Dm-Em-F-E, breaks on F-G-Em-Am and ends on F-G-Am-Am. Factory patterns stay separate.
        function demoPhrases() {
            const phrase = (id, instrument, notes, barsCount = 4) => makePattern(id, `${id.charAt(0).toUpperCase()}${id.slice(1)}`.split('-').join(' '), 'demo', instrument, notes, BAR * barsCount);
            const d = 'drums-kit', chord = (base, pitches, velocity) => pitches.map((pitch, i) => [pitch, base, 1800, velocity[i]]);
            return [
                phrase('demo-drums-intro', d, [[42, 1440, 60, .2],
                    [42, 1920, 60, .2], [42, 2160, 60, .26], [42, 2400, 60, .2], [42, 2640, 60, .26], [42, 2880, 60, .2], [42, 3120, 60, .26], [42, 3360, 60, .22], [42, 3600, 60, .3],
                    [42, 3840, 60, .2], [42, 4080, 60, .26], [42, 4320, 60, .2], [42, 4560, 60, .26], [42, 4800, 60, .22], [42, 5040, 60, .26], [42, 5280, 60, .22], [42, 5520, 60, .3],
                    [36, 3840, 120, .55], [36, 4800, 120, .5],
                    [36, 5760, 120, .58], [38, 6240, 120, .4], [36, 6480, 120, .52],
                    [42, 5760, 60, .2], [42, 6000, 60, .24], [42, 6240, 60, .2], [42, 6480, 60, .24], [42, 6720, 60, .2], [42, 6960, 60, .24], [42, 7200, 60, .2], [46, 7440, 60, .32]]),
                phrase('demo-drums-verse', d, [
                    [36, 0, 120, .7], [36, 960, 120, .62], [38, 480, 120, .64], [38, 1440, 120, .66],
                    [42, 0, 60, .24], [42, 240, 60, .32], [42, 480, 60, .24], [42, 720, 60, .32], [42, 960, 60, .26], [42, 1200, 60, .32], [42, 1440, 60, .24], [42, 1680, 60, .32],
                    [36, 1920, 120, .7], [36, 2880, 120, .62], [38, 2400, 120, .64], [38, 3360, 120, .66], [38, 2160, 60, .14],
                    [42, 1920, 60, .24], [42, 2160, 60, .32], [42, 2400, 60, .24], [42, 2640, 60, .32], [42, 2880, 60, .26], [42, 3120, 60, .32], [42, 3360, 60, .24], [42, 3600, 60, .32],
                    [36, 3840, 120, .7], [36, 4560, 120, .5], [36, 4800, 120, .62], [38, 4320, 120, .64], [38, 5280, 120, .66],
                    [42, 3840, 60, .24], [42, 4080, 60, .32], [42, 4320, 60, .24], [42, 4560, 60, .32], [42, 4800, 60, .26], [42, 5040, 60, .32], [42, 5280, 60, .24], [42, 5520, 60, .32],
                    [36, 5760, 120, .72], [36, 6720, 120, .64], [38, 6000, 60, .14], [38, 6240, 120, .64], [38, 7200, 120, .56], [38, 7320, 60, .48], [38, 7440, 60, .54], [38, 7560, 60, .6],
                    [42, 5760, 60, .24], [42, 6000, 60, .32], [42, 6240, 60, .24], [42, 6480, 60, .32], [42, 6720, 60, .26], [42, 6960, 60, .32]]),
                phrase('demo-drums-build', d, [
                    [36, 0, 120, .72], [36, 960, 120, .64], [38, 480, 120, .68], [38, 1440, 120, .7],
                    [42, 0, 60, .26], [42, 240, 60, .34], [42, 480, 60, .26], [42, 720, 60, .34], [42, 960, 60, .28], [42, 1200, 60, .34], [42, 1440, 60, .26], [42, 1680, 60, .34],
                    [36, 1920, 120, .66], [36, 2400, 120, .58], [36, 2880, 120, .66], [36, 3360, 120, .6], [38, 2400, 120, .7], [38, 3360, 120, .72],
                    [42, 1920, 60, .26], [42, 2160, 60, .34], [42, 2400, 60, .26], [42, 2640, 60, .34], [42, 2880, 60, .28], [42, 3120, 60, .34], [42, 3360, 60, .26], [42, 3600, 60, .34],
                    [36, 3840, 120, .7], [36, 4320, 120, .62], [36, 4800, 120, .7], [36, 5280, 120, .64], [38, 4320, 120, .72], [38, 5280, 120, .74],
                    [42, 3840, 60, .24], [42, 4320, 60, .24], [42, 4800, 60, .24], [42, 5280, 60, .24],
                    [46, 4080, 60, .42], [46, 4560, 60, .42], [46, 5040, 60, .42], [46, 5520, 60, .42],
                    [36, 5760, 120, .72], [36, 6240, 120, .66], [36, 6720, 120, .72], [36, 7200, 120, .68], [38, 6240, 120, .74], [46, 5760, 60, .44],
                    [38, 6720, 100, .45], [38, 6840, 100, .5], [38, 6960, 100, .55], [38, 7080, 100, .6], [38, 7200, 100, .66], [38, 7320, 100, .72], [40, 7440, 100, .8], [40, 7560, 100, .88]]),
                phrase('demo-drums-chorus', d, [
                    [49, 0, 480, .6], [36, 0, 120, .8], [36, 480, 120, .72], [36, 960, 120, .76], [36, 1440, 120, .74], [38, 480, 120, .76], [38, 1440, 120, .78], [39, 480, 60, .32], [39, 1440, 60, .34],
                    [46, 240, 60, .46], [46, 720, 60, .46], [46, 1200, 60, .46], [46, 1680, 60, .46],
                    [36, 1920, 120, .76], [36, 2400, 120, .72], [36, 2880, 120, .76], [36, 3360, 120, .72], [38, 2400, 120, .76], [38, 3360, 120, .78], [38, 2160, 60, .16], [39, 2400, 60, .3],
                    [46, 2160, 60, .44], [46, 2640, 60, .44], [46, 3120, 60, .44], [46, 3600, 60, .44],
                    [42, 1920, 60, .2], [42, 2400, 60, .2], [42, 2880, 60, .2], [42, 3360, 60, .2],
                    [36, 3840, 120, .78], [36, 4320, 120, .72], [36, 4800, 120, .78], [36, 5280, 120, .74], [38, 4320, 120, .78], [38, 5280, 120, .8], [39, 5280, 60, .34],
                    [46, 4080, 60, .48], [46, 4560, 60, .48], [46, 5040, 60, .48],
                    [36, 5760, 120, .76], [36, 6240, 120, .72], [36, 6720, 120, .76], [36, 7200, 120, .74], [38, 6240, 120, .76], [38, 7200, 120, .7],
                    [43, 7320, 60, .5], [43, 7440, 60, .56], [38, 7560, 60, .64],
                    [46, 6000, 60, .46], [46, 6480, 60, .46], [46, 6960, 60, .46]]),
                phrase('demo-drums-break', d, [
                    [35, 0, 480, .5], ...Array.from({ length: 16 }, (_, i) => [42, i * 120, 50, i % 2 ? .16 : .12]),
                    [35, 1920, 480, .5], [38, 2880, 60, .12], ...Array.from({ length: 8 }, (_, i) => [42, 1920 + i * 240, 60, i % 2 ? .16 : .12]),
                    [36, 3840, 120, .48], [36, 4320, 120, .44], [36, 4800, 120, .48], [36, 5280, 120, .44], [39, 4320, 60, .36], [39, 5280, 60, .38],
                    ...Array.from({ length: 8 }, (_, i) => [42, 3840 + i * 240, 60, i % 2 ? .18 : .14]),
                    [36, 5760, 120, .55], [36, 6720, 120, .5],
                    [38, 6720, 100, .28], [38, 6840, 100, .34], [38, 6960, 100, .4], [38, 7080, 100, .46], [38, 7200, 100, .54], [38, 7320, 100, .62], [40, 7440, 100, .74], [40, 7560, 100, .88]]),
                phrase('demo-drums-final', d, [
                    [36, 0, 120, .8], [36, 480, 120, .72], [36, 960, 120, .78], [36, 1440, 120, .76], [38, 480, 120, .78], [38, 1440, 120, .8], [39, 1440, 60, .34],
                    [46, 240, 60, .48], [46, 720, 60, .48], [46, 1200, 60, .48], [42, 0, 60, .2], [42, 480, 60, .2], [42, 960, 60, .2],
                    [36, 1920, 120, .8], [36, 2400, 120, .72], [36, 2880, 120, .8], [36, 3360, 120, .76], [38, 2400, 120, .78], [38, 3360, 120, .8], [38, 2160, 60, .18], [39, 3360, 60, .34],
                    [46, 2160, 60, .48], [46, 2640, 60, .48], [46, 3120, 60, .48], [46, 3600, 60, .48],
                    [49, 3840, 480, .52], [36, 3840, 120, .8], [36, 4320, 120, .74], [36, 4800, 120, .8], [36, 5280, 120, .76], [38, 4320, 120, .8], [38, 5280, 120, .82], [39, 5280, 60, .36],
                    [46, 4080, 60, .5], [46, 4560, 60, .5], [46, 5040, 60, .5],
                    [36, 5760, 120, .8], [49, 5760, 480, .7], [35, 6720, 480, .5], [42, 6720, 60, .14]]),
                phrase('demo-bass-intro', 'bass-sub', [[45, 0, 1800, .45], [45, 1920, 1800, .48], [45, 3840, 1800, .5], [43, 5760, 1440, .52], [45, 7200, 480, .5]]),
                phrase('demo-bass-verse', 'bass-sub', [
                    [45, 0, 360, .68], [45, 720, 240, .52], [57, 1200, 240, .56], [45, 1440, 240, .5], [40, 1680, 240, .46],
                    [41, 1920, 360, .66], [41, 2640, 240, .52], [53, 3120, 240, .55], [41, 3360, 240, .5], [43, 3600, 240, .48],
                    [36, 3840, 360, .68], [36, 4560, 240, .52], [48, 5040, 240, .56], [36, 5280, 240, .5], [38, 5520, 240, .46],
                    [43, 5760, 360, .7], [43, 6480, 240, .52], [55, 6960, 240, .58], [43, 7200, 240, .52], [44, 7440, 240, .48]]),
                phrase('demo-bass-build', 'bass-sub', [
                    [38, 0, 220, .56], [38, 240, 220, .44], [38, 480, 220, .56], [50, 720, 220, .6], [38, 960, 220, .58], [38, 1200, 220, .44], [38, 1440, 220, .6], [50, 1680, 220, .62],
                    [40, 1920, 220, .6], [40, 2160, 220, .48], [40, 2400, 220, .6], [52, 2640, 220, .64], [40, 2880, 220, .62], [40, 3120, 220, .48], [40, 3360, 220, .64], [52, 3600, 220, .66],
                    [41, 3840, 220, .64], [41, 4080, 220, .52], [41, 4320, 220, .64], [53, 4560, 220, .68], [41, 4800, 220, .66], [41, 5040, 220, .52], [41, 5280, 220, .68], [53, 5520, 220, .7],
                    [40, 5760, 220, .66], [40, 6000, 220, .52], [52, 6240, 220, .64], [40, 6480, 220, .7], [40, 6720, 220, .54], [40, 6960, 220, .72], [40, 7200, 220, .76], [40, 7440, 120, .74], [44, 7560, 120, .8]]),
                phrase('demo-bass-chorus', 'bass-sub', [
                    [45, 0, 220, .72], [45, 240, 220, .5], [57, 480, 220, .64], [45, 720, 220, .5], [45, 960, 220, .68], [45, 1200, 220, .5], [57, 1440, 220, .62], [57, 1680, 220, .55],
                    [41, 1920, 220, .7], [41, 2160, 220, .5], [53, 2400, 220, .62], [41, 2640, 220, .5], [41, 2880, 220, .68], [41, 3120, 220, .5], [53, 3360, 220, .6], [53, 3600, 220, .54],
                    [36, 3840, 220, .7], [36, 4080, 220, .5], [48, 4320, 220, .62], [36, 4560, 220, .5], [36, 4800, 220, .66], [36, 5040, 220, .5], [48, 5280, 220, .6], [48, 5520, 220, .55],
                    [43, 5760, 220, .72], [43, 6000, 220, .5], [55, 6240, 220, .64], [43, 6480, 220, .5], [43, 6720, 220, .68], [43, 6960, 220, .52],
                    [55, 7200, 120, .58], [44, 7320, 120, .6], [45, 7440, 120, .68]]),
                phrase('demo-bass-break', 'bass-sub', [
                    [41, 0, 1800, .42], [43, 1920, 1800, .44],
                    [40, 3840, 220, .52], [40, 4080, 220, .44], [40, 4320, 220, .56], [40, 4560, 220, .44], [40, 4800, 220, .52], [40, 5040, 220, .44], [52, 5280, 220, .56], [40, 5520, 220, .48],
                    [45, 5760, 220, .58], [45, 6000, 220, .48], [45, 6240, 220, .6], [45, 6480, 220, .48], [45, 6720, 220, .6], [45, 6960, 220, .52], [45, 7200, 220, .62], [45, 7440, 220, .56]]),
                phrase('demo-bass-final', 'bass-sub', [
                    [41, 0, 220, .74], [41, 240, 220, .52], [53, 480, 220, .66], [41, 720, 220, .52], [41, 960, 220, .7], [41, 1200, 220, .52], [53, 1440, 220, .64], [53, 1680, 220, .58],
                    [43, 1920, 220, .74], [43, 2160, 220, .52], [55, 2400, 220, .66], [43, 2640, 220, .52], [43, 2880, 220, .7], [43, 3120, 220, .52],
                    [43, 3240, 120, .56], [55, 3360, 120, .58], [55, 3480, 120, .6], [44, 3600, 120, .62], [45, 3720, 120, .68],
                    [45, 3840, 220, .76], [45, 4080, 220, .54], [57, 4320, 220, .68], [45, 4560, 220, .54], [45, 4800, 220, .72], [45, 5040, 220, .54], [57, 5280, 220, .66], [57, 5520, 220, .6],
                    [45, 5760, 1900, .74]]),
                phrase('demo-lead-verse', 'lead-supersaw', [
                    [76, 0, 240, .55], [74, 240, 240, .46], [72, 480, 480, .56], [69, 1440, 360, .47],
                    [72, 1920, 240, .5], [74, 2160, 240, .48], [76, 2400, 720, .6],
                    [79, 3840, 240, .52], [76, 4080, 240, .46], [74, 4320, 480, .56], [72, 4800, 480, .5], [71, 5280, 480, .52],
                    [71, 5760, 720, .55], [74, 6480, 240, .46], [76, 6720, 720, .58]]),
                phrase('demo-lead-build', 'lead-supersaw', [
                    [74, 0, 240, .5], [77, 240, 240, .52], [81, 480, 480, .6], [77, 1200, 240, .5], [74, 1440, 360, .48],
                    [76, 1920, 240, .52], [79, 2160, 240, .54], [83, 2400, 480, .62], [79, 3120, 240, .52], [76, 3360, 360, .5],
                    [77, 3840, 240, .55], [81, 4080, 240, .56], [84, 4320, 960, .66],
                    [80, 5760, 360, .6], [83, 6120, 240, .58], [86, 6480, 720, .68], [76, 7200, 120, .56], [80, 7560, 120, .72]]),
                phrase('demo-lead-hook', 'lead-supersaw', [
                    [81, 240, 720, .72], [79, 1200, 240, .55], [76, 1440, 300, .6], [74, 1800, 120, .52],
                    [77, 2160, 720, .68], [72, 3120, 240, .52], [74, 3360, 300, .56], [76, 3720, 120, .54],
                    [76, 3840, 240, .62], [79, 4080, 240, .58], [81, 4320, 480, .7], [84, 4800, 240, .66], [81, 5040, 240, .6], [79, 5280, 240, .58], [76, 5520, 240, .6],
                    [74, 5760, 240, .56], [76, 6000, 240, .54], [79, 6240, 240, .58], [71, 6480, 720, .6], [76, 7200, 120, .56], [80, 7560, 120, .7]]),
                phrase('demo-lead-breath', 'lead-supersaw', [[76, 960, 720, .44], [74, 1680, 240, .4]], 1),
                phrase('demo-lead-final', 'lead-supersaw', [
                    [77, 240, 720, .7], [76, 1200, 240, .54], [74, 1440, 300, .58], [76, 1800, 120, .56],
                    [79, 2160, 720, .7], [76, 3120, 240, .55], [74, 3360, 300, .58], [76, 3600, 120, .56], [80, 3720, 120, .68],
                    [81, 4080, 720, .74], [84, 4800, 240, .68], [81, 5040, 240, .62], [79, 5280, 240, .6], [76, 5520, 240, .62],
                    [84, 5760, 720, .7], [81, 6480, 1200, .78]]),
                phrase('demo-pads-cycle', 'pad-warm', [
                    ...chord(0, [57, 60, 64, 71], [.4, .34, .36, .3]), ...chord(1920, [53, 60, 64, 69], [.38, .33, .35, .3]),
                    ...chord(3840, [55, 60, 64, 69], [.38, .33, .35, .31]), ...chord(5760, [55, 59, 62, 69], [.4, .34, .35, .31])]),
                phrase('demo-pads-chorus', 'pad-warm', [
                    ...chord(0, [57, 60, 64, 71], [.46, .4, .42, .36]), ...chord(1920, [53, 60, 64, 69], [.44, .39, .41, .36]),
                    ...chord(3840, [55, 60, 64, 69], [.44, .39, .41, .37]), ...chord(5760, [55, 59, 62, 69], [.46, .4, .41, .37])]),
                phrase('demo-pads-build', 'pad-warm', [
                    ...chord(0, [57, 60, 62, 65], [.4, .35, .36, .34]), ...chord(1920, [55, 59, 62, 64], [.42, .36, .37, .35]),
                    ...chord(3840, [53, 60, 64, 69], [.44, .38, .4, .38]), ...chord(5760, [56, 59, 64, 68], [.46, .4, .42, .4])]),
                phrase('demo-pads-break', 'pad-warm', [
                    ...chord(0, [53, 60, 64, 69], [.38, .34, .36, .34]), ...chord(1920, [55, 59, 62, 69], [.38, .34, .35, .33]),
                    ...chord(3840, [52, 55, 59, 64], [.38, .34, .36, .34]), ...chord(5760, [57, 60, 64, 71], [.4, .36, .38, .36])]),
                phrase('demo-pads-final', 'pad-warm', [
                    ...chord(0, [53, 60, 64, 69], [.46, .4, .42, .4]), ...chord(1920, [55, 59, 62, 69], [.46, .4, .42, .4]),
                    ...chord(3840, [57, 60, 64, 71], [.48, .42, .44, .42]), ...chord(5760, [60, 64, 69, 71], [.5, .44, .46, .44])]),
                phrase('demo-keys-intro', 'key-electric-piano', [
                    [64, 0, 480, .44], [69, 480, 480, .38], [71, 960, 480, .46], [72, 1440, 480, .4],
                    [65, 1920, 480, .42], [69, 2400, 480, .38], [72, 2880, 480, .44], [76, 3360, 480, .46],
                    [64, 3840, 480, .42], [67, 4320, 480, .38], [72, 4800, 480, .44], [74, 5280, 480, .42],
                    [62, 5760, 480, .42], [67, 6240, 480, .38], [71, 6720, 480, .44], [69, 7200, 480, .38]]),
                phrase('demo-keys-verse', 'key-electric-piano', [
                    [60, 240, 240, .4], [64, 240, 240, .36], [69, 240, 240, .38], [60, 1200, 240, .42], [64, 1200, 240, .38], [69, 1200, 240, .4],
                    [60, 2160, 240, .4], [65, 2160, 240, .36], [69, 2160, 240, .38], [60, 3120, 240, .42], [65, 3120, 240, .38], [69, 3120, 240, .4],
                    [60, 4080, 240, .4], [64, 4080, 240, .36], [67, 4080, 240, .38], [60, 5040, 240, .42], [64, 5040, 240, .38], [67, 5040, 240, .4],
                    [59, 6000, 240, .4], [62, 6000, 240, .36], [67, 6000, 240, .38], [59, 6960, 240, .42], [62, 6960, 240, .38], [67, 6960, 240, .4]]),
                phrase('demo-keys-build', 'key-electric-piano', [
                    [57, 0, 200, .36], [62, 0, 200, .3], [65, 0, 200, .32], [57, 480, 200, .36], [62, 480, 200, .3], [65, 480, 200, .32], [57, 960, 200, .36], [62, 960, 200, .3], [65, 960, 200, .32], [57, 1440, 200, .36], [62, 1440, 200, .3], [65, 1440, 200, .32],
                    [55, 1920, 200, .4], [59, 1920, 200, .34], [64, 1920, 200, .36], [55, 2400, 200, .4], [59, 2400, 200, .34], [64, 2400, 200, .36], [55, 2880, 200, .4], [59, 2880, 200, .34], [64, 2880, 200, .36], [55, 3360, 200, .4], [59, 3360, 200, .34], [64, 3360, 200, .36],
                    [57, 3840, 200, .46], [60, 3840, 200, .4], [65, 3840, 200, .42], [57, 4320, 200, .46], [60, 4320, 200, .4], [65, 4320, 200, .42], [57, 4800, 200, .46], [60, 4800, 200, .4], [65, 4800, 200, .42], [57, 5280, 200, .46], [60, 5280, 200, .4], [65, 5280, 200, .42],
                    [56, 5760, 200, .5], [59, 5760, 200, .44], [64, 5760, 200, .48], [56, 6240, 200, .5], [59, 6240, 200, .44], [64, 6240, 200, .48], [56, 6720, 200, .54], [59, 6720, 200, .46], [64, 6720, 200, .52], [56, 7200, 200, .56], [59, 7200, 200, .48], [64, 7200, 200, .54], [56, 7440, 100, .58], [59, 7440, 100, .5], [64, 7440, 100, .56]]),
                phrase('demo-keys-chorus', 'key-electric-piano', [
                    ...[57, 60, 64, 69, 71, 69, 64, 60].map((pitch, i) => [pitch, i * 240, 200, [.4, .3, .32, .36, .44, .36, .32, .3][i]]),
                    ...[53, 57, 60, 64, 69, 64, 60, 57].map((pitch, i) => [pitch, 1920 + i * 240, 200, [.4, .3, .32, .36, .44, .36, .32, .3][i]]),
                    ...[55, 60, 64, 67, 71, 67, 64, 60].map((pitch, i) => [pitch, 3840 + i * 240, 200, [.4, .3, .32, .36, .44, .36, .32, .3][i]]),
                    ...[55, 59, 62, 67, 71, 67, 62, 59].map((pitch, i) => [pitch, 5760 + i * 240, 200, [.4, .3, .32, .36, .44, .36, .32, .3][i]])]),
                phrase('demo-keys-break', 'key-electric-piano', [
                    [53, 0, 480, .3], [57, 480, 480, .28], [60, 960, 480, .3], [64, 1440, 480, .3],
                    [55, 1920, 480, .3], [59, 2400, 480, .28], [62, 2880, 480, .3], [67, 3360, 480, .3],
                    [52, 3840, 480, .3], [55, 4320, 480, .28], [59, 4800, 480, .3], [64, 5280, 480, .3],
                    [57, 5760, 480, .32], [60, 6240, 480, .3], [64, 6720, 480, .32], [69, 7200, 480, .32]]),
                phrase('demo-keys-final', 'key-electric-piano', [
                    ...[53, 57, 60, 65, 69, 65, 60, 57].map((pitch, i) => [pitch, i * 240, 200, [.42, .32, .34, .38, .46, .38, .34, .32][i]]),
                    ...[55, 59, 62, 67, 71, 67, 62, 59].map((pitch, i) => [pitch, 1920 + i * 240, 200, [.42, .32, .34, .38, .46, .38, .34, .32][i]]),
                    ...[57, 60, 64, 69, 72, 69, 64, 60].map((pitch, i) => [pitch, 3840 + i * 240, 200, [.42, .32, .34, .38, .46, .38, .34, .32][i]]),
                    [57, 5760, 1680, .36], [60, 5820, 1620, .34], [64, 5880, 1560, .32], [71, 5940, 1500, .3]])
            ];
        }

        // A bar range, 0-based and exclusive on the right.
        function span(from, to) {
            const bars = [];
            for (let bar = from; bar < to; bar++) bars.push(bar);
            return bars;
        }

        // The showcase and the three templates share one declarative arrangement format.
        function arrangement(name, tempo, plan) {
            const project = create(name);
            project.tempo = tempo;
            const tracks = plan.tracks.map(entry => {
                const track = addTrack(project, entry.instrument);
                track.name = entry.name;
                track.pan = entry.pan || 0;
                track.volume = entry.volume === undefined ? 0.8 : entry.volume;
                track.params = { ...track.params, ...(entry.params || {}) };
                if (entry.inserts) track.fx = { inserts: entry.inserts.map(spec => insertSpec(spec.type, spec)) };
                return track;
            });
            const lookup = plan.lookup || patternById;
            plan.sections.forEach(section => {
                const track = tracks[section.track];
                const source = lookup(section.pattern);
                if (!source) return;
                section.bars.forEach(bar => {
                    const clip = cloneClip(source.clip, bar * BAR);
                    if (section.velocity) clip.notes.forEach(note => { note.velocity = Math.min(1, note.velocity * section.velocity); });
                    track.clips.push(clip);
                });
            });
            project.loop = { enabled: true, start: 0, end: BAR * plan.bars };
            (plan.scenes || []).forEach(scene => {
                project.scenes.push({ id: randomId('scene'), name: scene.name, start: scene.start * BAR, end: scene.end * BAR });
            });
            (plan.automation || []).forEach(entry => {
                const track = tracks[entry.track];
                track.automation = entry.points.map(point => ({ tick: point[0] * BAR, parameter: entry.parameter, value: point[1] }));
            });
            if (plan.master) project.master = { ...project.master, ...plan.master };
            return validate(project);
        }

        // The showcase arranges composed four-bar phrases into a synthwave song.
        function demo() {
            const phrases = demoPhrases();
            return arrangement('Neon Sketch', 112, {
                bars: 32,
                tracks: [
                    { name: 'Drums', instrument: 'drums-kit', volume: 0.78, pan: 0, params: { tone: 0.78, resonance: 0.1, drive: 0.22, attack: 0.002, release: 0.12, reverb: 0.04, delay: 0 }, inserts: [{ type: 'softclip', mix: 0.35, drive: 0.3 }] },
                    { name: 'Bass', instrument: instrumentFor('bass-sub','bass',0), volume: 0.5, pan: -0.06, params: { tone: 0.44, resonance: 0.36, drive: 0.28, attack: 0.004, release: 0.14, reverb: 0.03, delay: 0.04 }, inserts: [{ type: 'eq3', mix: 1, low: 2.5, mid: -1.5, high: 0, freq: 900 }] },
                    { name: 'Lead', instrument: instrumentFor('lead-supersaw','leads',10), volume: 0.55, pan: 0.24, params: { tone: 0.7, resonance: 0.26, drive: 0.22, attack: 0.008, release: 0.2, reverb: 0.2, delay: 0.2 }, inserts: [{ type: 'delay', mix: 0.2, time: 0.402, feedback: 0.3 }] },
                    { name: 'Pads', instrument: instrumentFor('pad-warm','pads',0), volume: 0.45, pan: 0.2, params: { tone: 0.56, resonance: 0.18, drive: 0.05, attack: 0.3, release: 0.7, reverb: 0.38, delay: 0.12 }, inserts: [{ type: 'chorus', mix: 0.42, rate: 0.6, depth: 0.4 }] },
                    { name: 'Keys', instrument: instrumentFor('key-electric-piano','keys',0), volume: 0.5, pan: -0.26, params: { tone: 0.72, resonance: 0.12, drive: 0.08, attack: 0.004, release: 0.24, reverb: 0.22, delay: 0.14 }, inserts: [{ type: 'tremolo', mix: 0.18, rate: 5.5, depth: 0.3 }] }
                ],
                sections: [
                    { track: 0, pattern: 'demo-drums-intro', bars: [0] },
                    { track: 0, pattern: 'demo-drums-verse', bars: [4, 8] },
                    { track: 0, pattern: 'demo-drums-build', bars: [12] },
                    { track: 0, pattern: 'demo-drums-chorus', bars: [16, 20] },
                    { track: 0, pattern: 'demo-drums-break', bars: [24], velocity: 0.55 },
                    { track: 0, pattern: 'demo-drums-final', bars: [28] },
                    { track: 1, pattern: 'demo-bass-intro', bars: [0], velocity: 0.9 },
                    { track: 1, pattern: 'demo-bass-verse', bars: [4, 8], velocity: 0.95 },
                    { track: 1, pattern: 'demo-bass-build', bars: [12] },
                    { track: 1, pattern: 'demo-bass-chorus', bars: [16, 20] },
                    { track: 1, pattern: 'demo-bass-break', bars: [24], velocity: 0.75 },
                    { track: 1, pattern: 'demo-bass-final', bars: [28] },
                    { track: 2, pattern: 'demo-lead-verse', bars: [8], velocity: 0.85 },
                    { track: 2, pattern: 'demo-lead-build', bars: [12] },
                    { track: 2, pattern: 'demo-lead-hook', bars: [16, 20] },
                    { track: 2, pattern: 'demo-lead-breath', bars: [27], velocity: 0.55 },
                    { track: 2, pattern: 'demo-lead-final', bars: [28] },
                    { track: 3, pattern: 'demo-pads-cycle', bars: [0] },
                    { track: 3, pattern: 'demo-pads-cycle', bars: [4, 8], velocity: 0.85 },
                    { track: 3, pattern: 'demo-pads-build', bars: [12] },
                    { track: 3, pattern: 'demo-pads-chorus', bars: [16, 20] },
                    { track: 3, pattern: 'demo-pads-break', bars: [24] },
                    { track: 3, pattern: 'demo-pads-final', bars: [28] },
                    { track: 4, pattern: 'demo-keys-intro', bars: [0], velocity: 0.9 },
                    { track: 4, pattern: 'demo-keys-verse', bars: [4, 8], velocity: 0.9 },
                    { track: 4, pattern: 'demo-keys-build', bars: [12] },
                    { track: 4, pattern: 'demo-keys-chorus', bars: [16, 20] },
                    { track: 4, pattern: 'demo-keys-break', bars: [24], velocity: 0.85 },
                    { track: 4, pattern: 'demo-keys-final', bars: [28] }
                ],
                scenes: [
                    { name: 'Main', start: 0, end: 24 },
                    { name: 'Break', start: 24, end: 28 }
                ],
                automation: [
                    { track: 2, parameter: 'tone', points: [[0, 0.48], [8, 0.5], [12, 0.52], [14, 0.72], [15.75, 0.9], [16, 0.84], [24, 0.6], [27.9, 0.55], [28, 0.88], [31.5, 0.7]] },
                    { track: 3, parameter: 'reverb', points: [[0, 0.38], [23.75, 0.38], [24.25, 0.68], [27.75, 0.64], [28.25, 0.44]] }
                ],
                master: { volume: 0.5, low: 1, mid: -1, high: 0.5, threshold: -18, ratio: 6, width: 1.06, plateSize: 0.58, plateDecay: 0.7, echoFeedback: 0.26, echoSync: '1/8' },
                lookup: id => phrases.find(pattern => pattern.id === id) || patternById(id)
            });
        }

        const TEMPLATES = {
            electronic: {
                tempo: 124,
                bars: 16,
                tracks: [
                    { name: 'Drums', instrument: 'drums-kit', params: { tone: 0.82, resonance: 0.14, drive: 0.3, attack: 0.002, release: 0.1, reverb: 0.03, delay: 0 }, inserts: [{ type: 'softclip', mix: 0.45, drive: 0.4 }] },
                    { name: 'Bass', instrument: instrumentFor('bass-acid','bass',2), pan: -0.04, params: { tone: 0.34, resonance: 0.62, drive: 0.4, attack: 0.003, release: 0.1, reverb: 0.02, delay: 0.06 }, inserts: [{ type: 'cabinet', mix: 0.5, model: 2 }] },
                    { name: 'Lead', instrument: instrumentFor('lead-supersaw','leads',10), pan: 0.2, params: { tone: 0.74, resonance: 0.3, drive: 0.26, attack: 0.01, release: 0.22, reverb: 0.22, delay: 0.22 }, inserts: [{ type: 'eq3', mix: 1, low: -1, mid: 1.5, high: 2, freq: 1400 }] },
                    { name: 'Pads', instrument: instrumentFor('pad-nebula','pads',11), pan: 0.22, params: { tone: 0.6, resonance: 0.22, drive: 0.08, attack: 0.4, release: 0.8, reverb: 0.4, delay: 0.16 }, inserts: [{ type: 'phaser', mix: 0.4, rate: 0.5, depth: 0.6 }] },
                    { name: 'Keys', instrument: instrumentFor('key-dx7-tines','keys',11), pan: -0.24, params: { tone: 0.8, resonance: 0.1, drive: 0.1, attack: 0.003, release: 0.26, reverb: 0.24, delay: 0.18 }, inserts: [{ type: 'chorus', mix: 0.36, rate: 0.9 }] }
                ],
                sections: [
                    { track: 0, pattern: 'drums-rock', bars: span(0, 8) },
                    { track: 0, pattern: 'drums-offbeat', bars: span(8, 12) },
                    { track: 0, pattern: 'drums-rock', bars: span(12, 16) },
                    { track: 1, pattern: 'bass-pulse', bars: span(0, 16) },
                    { track: 2, pattern: 'leads-steps', bars: span(8, 12) },
                    { track: 2, pattern: 'lead-rise', bars: span(12, 16) },
                    { track: 3, pattern: 'pads-rise', bars: span(0, 8) },
                    { track: 3, pattern: 'pads-open', bars: span(8, 16) },
                    { track: 4, pattern: 'keys-arp16', bars: span(0, 16) }
                ],
                master: { volume: 0.78, low: 1, mid: -1.5, high: 1.5, threshold: -10, ratio: 10, width: 1.15, echoSync: '1/16' }
            },
            chill: {
                tempo: 84,
                bars: 16,
                tracks: [
                    { name: 'Drums', instrument: 'drums-kit', volume: 0.6, params: { tone: 0.62, resonance: 0.08, drive: 0.12, attack: 0.004, release: 0.2, reverb: 0.12, delay: 0 }, inserts: [{ type: 'softclip', mix: 0.2, drive: 0.18 }] },
                    { name: 'Bass', instrument: instrumentFor('bass-sub','bass',0), pan: -0.02, params: { tone: 0.4, resonance: 0.2, drive: 0.16, attack: 0.02, release: 0.3, reverb: 0.06, delay: 0 }, inserts: [] },
                    { name: 'Lead', instrument: instrumentFor('lead-triangle','leads',3), pan: 0.26, params: { tone: 0.7, resonance: 0.14, drive: 0.06, attack: 0.03, release: 0.4, reverb: 0.34, delay: 0.2 }, inserts: [{ type: 'rotary', mix: 0.34, rate: 1.1, depth: 0.5 }] },
                    { name: 'Pads', instrument: instrumentFor('pad-dream','pads',6), pan: 0.18, params: { tone: 0.54, resonance: 0.14, drive: 0.04, attack: 0.6, release: 1, reverb: 0.5, delay: 0.16 }, inserts: [{ type: 'chorus', mix: 0.45, rate: 0.35, depth: 0.5 }] },
                    { name: 'Keys', instrument: instrumentFor('key-marimba','keys',5), pan: -0.22, params: { tone: 0.78, resonance: 0.1, drive: 0.04, attack: 0.004, release: 0.32, reverb: 0.26, delay: 0.1 }, inserts: [] }
                ],
                sections: [
                    { track: 0, pattern: 'drums-offbeat', bars: span(0, 16) },
                    { track: 1, pattern: 'bass-octaves', bars: span(0, 16) },
                    { track: 2, pattern: 'leads-echo', bars: span(8, 16) },
                    { track: 3, pattern: 'pads-open', bars: span(0, 16) },
                    { track: 4, pattern: 'keys-arpeggio', bars: span(0, 8) },
                    { track: 4, pattern: 'keys-chords', bars: span(8, 16) }
                ],
                master: { volume: 0.82, low: 2, mid: -1, high: 0.5, threshold: -14, ratio: 6, width: 1.08, plateSize: 0.66, plateDecay: 0.76, echoFeedback: 0.2, echoSync: '1/8' }
            },
            retro: {
                tempo: 108,
                bars: 16,
                tracks: [
                    { name: 'Drums', instrument: 'drums-kit', params: { tone: 0.74, resonance: 0.2, drive: 0.26, attack: 0.002, release: 0.12, reverb: 0.06, delay: 0 }, inserts: [{ type: 'bitcrush', mix: 0.12, bits: 9 }] },
                    { name: 'Bass', instrument: instrumentFor('bass-round','bass',1), pan: -0.05, params: { tone: 0.5, resonance: 0.3, drive: 0.24, attack: 0.01, release: 0.16, reverb: 0.05, delay: 0.04 }, inserts: [{ type: 'cabinet', mix: 0.42, model: 3 }] },
                    { name: 'Lead', instrument: instrumentFor('lead-pwm','leads',11), pan: 0.22, params: { tone: 0.62, resonance: 0.34, drive: 0.24, attack: 0.008, release: 0.18, reverb: 0.2, delay: 0.2 }, inserts: [{ type: 'phaser', mix: 0.3, rate: 0.7, depth: 0.55 }] },
                    { name: 'Pads', instrument: instrumentFor('pad-analog','pads',7), pan: 0.24, params: { tone: 0.5, resonance: 0.16, drive: 0.1, attack: 0.24, release: 0.6, reverb: 0.32, delay: 0.14 }, inserts: [{ type: 'chorus', mix: 0.52, rate: 0.85, depth: 0.45 }] },
                    { name: 'Keys', instrument: instrumentFor('key-wurli','keys',10), pan: -0.2, params: { tone: 0.7, resonance: 0.18, drive: 0.2, attack: 0.004, release: 0.28, reverb: 0.2, delay: 0.12 }, inserts: [{ type: 'tremolo', mix: 0.22, rate: 4.2, depth: 0.35 }] }
                ],
                sections: [
                    { track: 0, pattern: 'drums-rock', bars: span(0, 16) },
                    { track: 1, pattern: 'bass-octaves', bars: span(0, 16) },
                    { track: 2, pattern: 'leads-steps', bars: span(8, 16) },
                    { track: 3, pattern: 'pads-rise', bars: span(4, 16) },
                    { track: 4, pattern: 'keys-chords', bars: span(0, 8) },
                    { track: 4, pattern: 'keys-arpeggio', bars: span(8, 16) }
                ],
                master: { volume: 0.8, low: 1.5, mid: 0.5, high: -1, threshold: -8, ratio: 12, width: 1.04, plateSize: 0.5, plateDecay: 0.68, echoFeedback: 0.24, echoSync: '1/8' }
            }
        };

        function template(style, name) {
            const plan = TEMPLATES[style] || TEMPLATES.electronic;
            return arrangement(name || style, plan.tempo, plan);
        }

        return { demo, template };
    }

    return { createDemoSongs };
});

(function () {
    'use strict';

    // Where everything stands on the paper stage, in units of the plan (one unit = 1/900 of the screen height on a wide screen),
    // and the few curves that all figures share.

    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const mix = (a, b, k) => a + (b - a) * k;
    const smooth = k => { const q = clamp(k, 0, 1); return q * q * (3 - 2 * q); };
    const hash = n => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
    // 0 → 1 → 0: rises from `a` for `up` seconds, stays for `hold`, falls for `down`.
    const swell = (t, a, up, hold, down) => t < a ? 0 : t < a + up ? smooth((t - a) / up) : t < a + up + hold ? 1 : 1 - smooth((t - a - up - hold) / down);
    // Overshooting arrival of a paper figure that is pushed onto the stage.
    const spring = k => k <= 0 ? 0 : k >= 1 ? 1 : 1 - Math.pow(2, -9 * k) * Math.cos(k * 13);
    // Hop of everything that stands on the floor when something heavy comes down.
    const hop = (t, at, late) => { const k = (t - at - late) / .44; return k <= 0 || k >= 1.7 ? 0 : k < 1 ? Math.sin(Math.PI * k) : .22 * Math.sin(Math.PI * (k - 1) / .7); };

    function create(width, height, floor, left) {
        const u = Math.min(height / 900, width / 760), W = width / u, H = height / u, F = floor / u, L = clamp(left / u, W * .03, W * .3), span = W - L;
        const wide = span >= 1120, narrow = W < 1000, sky = F * (narrow ? .17 : .2);
        const plan = {
            u, W, H, F, L, wide, narrow,
            centre: [L + span * (narrow ? .5 : .44), F * .4],
            professor: { x: narrow ? W * .25 : L + Math.max(150, span * .125), y: F + 46, scale: narrow ? .84 : 1 },
            sky: { x: narrow ? W * .76 : L + span * (wide ? .7 : .78), y: Math.max(sky, 128), scale: narrow ? .84 : 1 },
            foot: { x: narrow ? W * .4 : L + span * .45, y: narrow ? -300 : -272, scale: narrow ? .86 : 1 },
            piano: { x: W - (narrow ? 170 : wide ? 270 : 240), y: F - 2, scale: narrow ? .74 : .94 },
            tower: narrow ? null : { x: L + Math.max(64, span * .06), y: F * .43, scale: .94 },
            giraffe: wide ? { x: W - 122, y: F + 4, scale: .96 } : null,
            lane: { y: F + 5, scale: narrow ? .8 : .86 }
        };
        const p = plan.piano;
        plan.octopus = { x: p.x - 235 * p.scale - 18 * p.scale, y: F - 26 * p.scale, scale: p.scale * .98 };
        plan.rope = { a: plan.tower ? [plan.tower.x + 26, plan.tower.y - 118] : [-14, F * .47], b: plan.giraffe ? null : [W + 14, F * (narrow ? .5 : .42)], sag: narrow ? 26 : 34 };
        plan.eyes = narrow ? [[W * .16, F * .33], [W * .84, F * .4]] : [[L + span * .24, F * .17], [L + span * .6, F * .47], [W - span * .045, F * .15]];
        plan.clouds = [[.12, .10, .8, 5], [.58, .06, .62, 3.4], [.86, .33, .7, 4.2], [.36, .27, .5, 2.6]].map(([x, y, scale, speed]) => ({ x: x * (W + 460), y: y * F + 20, scale, speed }));
        return plan;
    }

    window.AuraPaperTheatrePlan = Object.freeze({ create, clamp, mix, smooth, hash, swell, spring, hop });
})();

// Weather-round sounds: thunder, wind gusts, wet-road spray and the cue when the sky changes.
// Own synthesis, seeded, no clock and no Math.random. The runtime keeps a live Web Audio fallback
// for every group, so a partially loaded pack still sounds like weather.
import {
    SR, mk, secs, filter, svf, add, white, brown, softClip, monoReverb,
    noiseBurst, whoosh, sparkle, chime, thump, fadeEdges
} from './kit.mjs';

const R = [];
const def = (group, variants, render) => R.push({ group, kind: 'sfx', variants, channels: 1, render });




// One airy sweep tells the driver the sky changed: rising into rain, falling into clear.
def('weather.shift', 2, (v, r) => {
    const n = secs(0.9), o = mk(n);
    add(o, whoosh(r, 0.7, v ? 1200 : 700, v ? 280 : 1900, 1.3, 0.5), 0, 0.7);
    add(o, chime(v ? 523 : 392, 0.6, 0.35), 0.06, 0.4);
    add(o, sparkle(r, 0.5, 8, 3200, 8000, 0.1), 0.1, 0.2);
    return [monoReverb(fadeEdges(softClip(o, 1.05)), { size: 0.4, wet: 0.16 })];
});

export const WEATHER_RECIPES = R;

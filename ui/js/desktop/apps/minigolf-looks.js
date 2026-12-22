// Per-look rendering data for AuraGolf (P2). Pure data and math without
// three.js, so the scene modules and the Node tests share it.
const deepFreeze = value => {
    if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.freeze(value); Object.values(value).forEach(deepFreeze); }
    return value;
};

export const LOOK_IDS = Object.freeze(['pirate', 'temple', 'moon', 'volcano', 'frost', 'mars']);

// The world id of a manifest v2 course is its look. A course of an unknown world is a broken
// manifest entry: throw, so the hole fails visibly instead of being drawn in the wrong world.
export function lookOf(course) {
    const world = course?.world;
    if (!LOOK_IDS.includes(world)) throw new Error(`AuraGolf course ${course?.id ?? '(unknown)'} has no look for world "${world ?? ''}".`);
    return world;
}

export const LOOKS = deepFreeze({
    pirate: {
        exposure: 1.0,
        background: 0x9ad8e6,
        sky: { zenith: 0x3fa7e0, horizon: 0xc4f0f2, below: 0x2a9fb0, sun: 0xfff3c9, clouds: .6, cloudColor: 0xffffff, haze: 0, silhouette: 0, silhouetteColor: 0x000000, stars: 0, earth: false },
        fog: { color: 0xa9e2ea, density: .010 },
        sun: { color: 0xffe4bc, intensity: 2.95, direction: [-.55, .81, .21] },
        rim: { color: 0xb9efff, intensity: .42, direction: [.4, .45, -.8] },
        environment: .91,
        bloom: { strength: .14, radius: .4, threshold: .95 },
        grade: { contrast: 1.045, saturation: 1.07, vignette: .10, lift: .07, shadow: 0x2a5c9c, shadowAmount: .09, light: 0xfffcf4 },
        water: { mode: 'lagoon', shallow: 0x2fe6d6, deep: 0x05508f, foam: 0xf8fffc, level: -1.15 },
        fx: { grass: 0x9fd86a, sand: 0xf0d49a, wood: 0x9a6038, stone: 0xb7ab98, wall: 'chips', splash: 0xd4f7f4, ambient: 'glint', ambientColor: 0xfff8d8, gold: 0xffd35a, confetti: [0xd9483b, 0xf2b33d, 0x2ec4c9, 0xf4e9d0, 0x5dbb63] }
    },
    temple: {
        exposure: 1.14,
        background: 0x86cabb,
        sky: { zenith: 0x49a8c9, horizon: 0xf2ecd0, below: 0x1b7f83, sun: 0xffd888, clouds: .45, cloudColor: 0xfff2d5, haze: .24, silhouette: .68, silhouetteColor: 0x19534d, stars: 0, earth: false },
        fog: { color: 0x74ada8, density: .0085 },
        sun: { color: 0xffdcb0, intensity: 3.55, direction: [-.6, .75, .27] },
        rim: { color: 0x8fe6ff, intensity: 1.15, direction: [.66, .52, -.53] },
        environment: 1.02,
        bloom: { strength: .22, radius: .5, threshold: .85 },
        grade: { contrast: 1.055, saturation: .98, vignette: .11, lift: .16, shadow: 0x1c4a86, shadowAmount: .13, light: 0xfffbf6 },
        water: { mode: 'jungle', shallow: 0x22b89a, deep: 0x013630, foam: 0xe4fbf3, mirror: 0x63b4d8, level: -1.15 },
        fx: { grass: 0x7fbf4a, sand: 0xd9b27a, wood: 0x8a5a32, stone: 0xc9b089, wall: 'dust', splash: 0xc7efe2, ambient: 'fireflies', ambientColor: 0xd9ff8a, gold: 0xffc94a, confetti: [0xe8b33a, 0x8cc04a, 0xff8a2a, 0x2aa39a, 0xf4e2c0] }
    },
    moon: {
        exposure: 1.19,
        background: 0x050816,
        sky: { zenith: 0x02040d, horizon: 0x0b1030, below: 0x02040d, sun: 0xcfe0ff, clouds: 0, cloudColor: 0x000000, haze: 0, silhouette: 0, silhouetteColor: 0x000000, stars: 1, earth: true, meteors: 3, galaxy: .92, bandPole: [.42, .72, -.55], galaxyCore: [.28, .62, .73] },
        fog: null,
        sun: { color: 0xffebdc, intensity: 3.05, direction: [-.72, .62, .32] },
        rim: { color: 0x8dbaff, intensity: 1.8, direction: [.6, .5, -.72] },
        environment: .82,
        bloom: { strength: .42, radius: .55, threshold: .75 },
        grade: { contrast: 1.06, saturation: 1.09, vignette: .11, lift: .08, shadow: 0x23307a, shadowAmount: .08, light: 0xfffbff },
        water: { mode: 'void', level: -1.15 },
        fx: { grass: 0x9a98b0, sand: 0xb7b4c8, wood: 0xffd27a, stone: 0xc0bcd6, wall: 'sparks', splash: 0xc9c6dd, ambient: 'dust', ambientColor: 0xb8c4ff, gold: 0x38f2ff, confetti: [0x38f2ff, 0xff4fd8, 0xff8a3d, 0xe8ecf2, 0x7fb4ff] }
    },
    // Magenta twilight and blue skylight separate the jade felt from the firelight.
    volcano: {
        exposure: 1.14,
        background: 0x953653,
        sky: { zenith: 0x5565af, horizon: 0xf6867a, below: 0x552139, sun: 0xffbc82, clouds: .35, cloudColor: 0xffaea8, haze: .45, silhouette: .86, silhouetteColor: 0x3e234d, stars: 0, earth: false },
        fog: { color: 0x9d465f, density: .009 },
        sun: { color: 0xffdcae, intensity: 3.2, direction: [-.68, .76, .32] },
        rim: { color: 0x9ec4ff, intensity: 1.25, direction: [.42, .54, -.84] },
        environment: 1.12,
        bloom: { strength: .31, radius: .53, threshold: .84 },
        grade: { contrast: 1.045, saturation: 1.06, vignette: .12, lift: .24, shadow: 0x43287a, shadowAmount: .12, light: 0xfff8ee },
        water: { mode: 'lava', shallow: 0xff5014, deep: 0x38132d, foam: 0xffc444, level: -1.15 },
        fx: { grass: 0x6b625c, sand: 0x8a7868, wood: 0x8a5a3a, stone: 0x8f8a86, wall: 'dust', splash: 0xff8a2a, ambient: 'embers', ambientColor: 0xffb347, gold: 0xffc94a, confetti: [0xff6a2a, 0xffc94a, 0xffe9a8, 0x8a2a12, 0x4a3a34] }
    },
    // Low winter light on the snow, with open turquoise water between floes.
    frost: {
        exposure: 1.02,
        background: 0xcfe3f2,
        sky: { zenith: 0x446fc2, horizon: 0xffd0bb, below: 0x5188a2, sun: 0xfff4dc, clouds: .4, cloudColor: 0xffede5, haze: .35, silhouette: .7, silhouetteColor: 0x5d7f9f, stars: 0, earth: false },
        fog: { color: 0xb4d8f2, density: .007 },
        sun: { color: 0xffdcae, intensity: 3.05, direction: [-.65, .71, .32] },
        rim: { color: 0x89dcff, intensity: .66, direction: [.62, .36, -.72] },
        environment: .9,
        bloom: { strength: .18, radius: .45, threshold: .91 },
        grade: { contrast: 1.06, saturation: 1.05, vignette: .10, lift: .09, shadow: 0x2b62b8, shadowAmount: .09, light: 0xfffaf0 },
        water: { mode: 'ice', shallow: 0x55c4d4, deep: 0x0f3566, foam: 0xe7fbff, level: -1.15 },
        fx: { grass: 0xe8f2fa, sand: 0xf4fbff, wood: 0x9a7a5a, stone: 0xb8c8d6, wall: 'dust', splash: 0xd8f1ff, ambient: 'snow', ambientColor: 0xffffff, gold: 0x9fe8ff, confetti: [0x9fdcff, 0xffffff, 0x4f9fe0, 0xffd27a, 0xe8f2fa] }
    },
    // A rust-red mesa under a butterscotch dust sky; the chasms hold no liquid at all and a warm rim light keeps the far side readable.
    mars: {
        exposure: 1.0,
        background: 0xd8a47c,
        sky: { zenith: 0x627cce, horizon: 0xffccb3, below: 0x71304a, sun: 0xfff0d8, clouds: .13, cloudColor: 0xf2d6ba, haze: .52, silhouette: .85, silhouetteColor: 0x9d4246, stars: 0, earth: false },
        fog: { color: 0xe99879, density: .009 },
        sun: { color: 0xffd8ac, intensity: 3.05, direction: [-.64, .79, .29] },
        rim: { color: 0xa2c8ff, intensity: .98, direction: [.71, .39, -.54] },
        environment: .94,
        bloom: { strength: .2, radius: .5, threshold: .85 },
        grade: { contrast: 1.05, saturation: 1.06, vignette: .12, lift: .12, shadow: 0x55306c, shadowAmount: .09, light: 0xfff7ea },
        water: { mode: 'void', level: -1.15 },
        fx: { grass: 0xb8664a, sand: 0xcf7d52, wood: 0x9a7a5a, stone: 0xa85a3a, wall: 'dust', splash: 0xdcae88, ambient: 'dust', ambientColor: 0xffc9a0, gold: 0xffd27a, confetti: [0xff6a2a, 0xffd27a, 0xe8ecf2, 0x38f2ff, 0x8a3a22] }
    }
});

export const TIERS = deepFreeze({
    low: { dpr: 1, shadows: 0, bloom: false, shadowRadius: 0, fxaa: false, bloomScale: .5, clouds: false, twinkle: false, waterMotion: false, glints: false, scatter: false, motion: false, particles: 60, trail: false },
    medium: { dpr: 1.5, shadows: 1024, bloom: true, shadowRadius: 1.25, fxaa: true, bloomScale: 1 / 3, clouds: true, twinkle: false, waterMotion: true, glints: false, scatter: true, motion: true, particles: 160, trail: true },
    high: { dpr: 2, shadows: 2048, bloom: true, shadowRadius: 2, fxaa: true, bloomScale: .5, clouds: true, twinkle: true, waterMotion: true, glints: true, scatter: true, motion: true, particles: 320, trail: true }
});

export const tierConfig = tier => TIERS[tier] || TIERS.medium;

// Column-major 4x4 for a manifest placement [name, x, y, z, yaw, scale]; yaw turns about +Y.
export function placementMatrix(entry, out = new Array(16)) {
    const x = entry[1], y = entry[2], z = entry[3], yaw = entry[4] || 0, scale = entry[5] || 1;
    const c = Math.cos(yaw) * scale, s = Math.sin(yaw) * scale;
    out[0] = c; out[1] = 0; out[2] = -s; out[3] = 0;
    out[4] = 0; out[5] = scale; out[6] = 0; out[7] = 0;
    out[8] = s; out[9] = 0; out[10] = c; out[11] = 0;
    out[12] = x; out[13] = y; out[14] = z; out[15] = 1;
    return out;
}

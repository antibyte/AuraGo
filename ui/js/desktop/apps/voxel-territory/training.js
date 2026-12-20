import { clamp } from './maps.js';

// Narrator pauses and insert shots in seconds on the two original takes.
// The camera, performers, action sounds and intertitles share one clock.
const timing = {
    de: { cuts: [2.16, 7.14, 11.74, 16.61, 21.69, 27.56], inserts: [5, 9.18, 14.08, 18.59, 24.27] },
    en: { cuts: [2.05, 6.72, 11.22, 16.30, 20.36, 25.65], inserts: [4.67, 8.44, 13.45, 17.98, 22.95] },
};
export const burst = [0.87, 0.986, 1.102, 1.218, 1.79, 1.906, 2.022];
export const drill = [
    [['3', 'heavy'], ['5', 'launcher']],
    [['6', 'health'], ['5', 'syringe']],
    [['5', 'repair'], ['5', 'defuse']],
    [['6', 'ammo'], ['B', 'support']],
    [['B', 'spot'], ['', 'disguise']],
];

export function classReel(language, subtitles) {
    const { cuts, inserts } = timing[language];
    const duration = 38.85, lead = language === 'de' ? 2.05 : 2.75;
    const voice = 'briefing/' + language + '-9';
    const seconds = typeof VT_SPEECH_SECONDS === 'undefined' ? (language === 'de' ? 30.9038 : 29.1421) : VT_SPEECH_SECONDS[voice];
    const rate = language === 'de' ? 0.905 : 0.885;
    const frame = t => lead + t / rate;
    const edits = [0, ...cuts.map(frame), duration], pick = inserts.map(frame);
    const effects = [
        ...burst.map(t => ['shot1', edits[1] + t, 0.17, 0.28]),
        ['rocket-launch', pick[0] + 1.06, 0.22, 1.3],
        ['blast-metal', pick[0] + 1.29, 0.16, 0.96],
        ['pack-medical', pick[1] + 0.35, 0.23, 0.68],
        ['ratchet', edits[3] + 0.33, 0.26, 1.75],
        ['hammer', edits[3] + 0.69, 0.115, 1.23],
        ['motor', edits[3] + 1.65, 0.18, 0.9],
        ['pack-ammo', edits[4] + 0.87, 0.32, 0.73],
        ['flyby', pick[3] + 0.27, 0.18, 2.24],
        ['click', edits[5] + 1.32, 0.21, 0.35],
    ];
    return { id: 9, training: true, bit: 0, voice, subtitles, duration, lead, rate,
        edits, pick, effects, speechEnd: frame(seconds) };
}

// Film the whole exercise in the same daylight town. Each track ends at a
// hard cut, so the operator never travels through a wall between locations.
export function classShot(m, reel, time, reduced) {
    const { edits, pick } = reel;
    const shot = Math.min(6, edits.filter(cut => time >= cut).length - 1);
    const age = Math.max(0, time - edits[shot]), insert = pick[shot - 1];
    const second = time >= insert, start = second ? insert : edits[shot];
    const end = second ? edits[shot + 1] : insert ?? edits[shot + 1];
    const progress = clamp(age / (edits[shot + 1] - edits[shot]), 0, 1);
    const u = clamp((time - start) / (end - start), 0, 1);
    const q = reduced ? 0.5 : u * (0.75 + u * (0.75 - 0.5 * u));
    const s = { ...m, index: 1, mode: 'training', training: true, shot, age, progress, second,
        elapsed: time - start, u, attack: 0, stage: 0, flag: -1, objective: {} };
    function frame(x, y, z, tx, ty, tz, fov) {
        s.camera = { x, y, z, tx, ty, tz, fov };
    }
    switch (shot) {
        case 0:
            frame(-29 - 0.78 * q, 0.57 + 0.72 * q, 7.07, -35 + q, 1.14, 7.07, 37);
            break;
        case 1:
            if (second) {
                const impact = s.elapsed - 1.29;
                const kick = reduced || impact < 0 ? 0 : Math.exp(-impact * 8) * 0.085;
                frame(-7.83 + 0.34 * q, 1.88, 3.47, -2.24, 1.31 + kick * Math.sin(impact * 47), 6.72, 39 - 6 * q);
            }
            else frame(-3.9 - 0.8 * q, 0.66 + 0.55 * q, 2.38, -5.23, 1.16, 4.29, 37);
            break;
        case 2:
            if (second) frame(-28.33 + 0.18 * q, 1.31, 6.74, -30.58, 0.46 + 0.42 * q, 5.32, 45);
            else frame(-29.6, 3.34 - 1.15 * q, 4.05 - q, -30.52, 0.45, 5.27, 43);
            break;
        case 3:
            if (second) frame(-35.04 + 1.09 * q, 0.84, 4.19, -34.69 + 0.67 * q, 0.21, 5.55, 36);
            else frame(-35.5 - 0.87 * q, 1.06 + 0.34 * q, 3.3, -37.89, 1.16, 5.44, 43);
            break;
        case 4:
            if (second) frame(-7, 3.8, 11, -1, 1.36, 8, 35 - 4 * q);
            else frame(-26.1 + 1.12 * q, 0.7 + 0.34 * q, 4.19, -25.37, 0.91, 6.8, 44);
            break;
        case 5:
            if (second) frame(-33.4 + q * 1.84, 1.26, 4.05, -35.6 + q * 3.04, 1.13, 6.65, 36);
            else frame(-33.2, 1.35, 4.49, -34.69, 0.19, 5.55, 23 - q * 3);
            break;
        case 6:
            frame(-37.43 + q * 0.7, 1.52 + 6.1 * q, 6.48, -32.4 + q * 2.85, 1.24, 6.7, 50);
            break;
    }
    return s;
}

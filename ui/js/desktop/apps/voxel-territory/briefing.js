import { clamp, sites } from './maps.js';
import { classReel, classShot } from './training.js';

// Times are pauses in the two original performances, before projection speed.
const cuts = {
    de: [[3.98, 6.2, 8.4, 11.15], [5.05, 7.9, 10.1, 12.12], [4, 6.1, 8.0, 11.43],
        [4.5, 6.7, 8.25, 12.06], [4.1, 5.94, 7.46, 10.18], [5.77, 8.26, 10.25, 12.78],
        [3.57, 7.18, 10.1, 12.03], [3.06, 4.69, 7.75, 10.24], [2.41, 4.76, 6.9, 11.96]],
    en: [[1.98, 4.42, 6.42, 10.25], [5.58, 8.05, 10.52, 12.6], [3.66, 6.82, 8.8, 12.46],
        [4.2, 6.32, 8.1, 12.58], [4.52, 6.05, 7.52, 11.1], [5.49, 8.22, 10.36, 14],
        [3, 6.92, 8.89, 10.99], [2.31, 4.27, 6.62, 9.16], [2.07, 4.15, 6.12, 10.4]],
};

// Dialogue follows the narrator. Some jokes bridge a camera cut and some
// cuts land between two actions covered by a single translated sentence.
const speechCuts = [
    cuts.en[0], [3.1, 5.58, 8.05, 12.6], [...cuts.en[2], 14.5],
    [2.17, 4.2, 6.32, 10, 12.58], [1.57, 5.01, 6.31, 7.55, 11.1],
    [1.87, 5.49, 8.22, 10.37, 14], cuts.en[6], cuts.en[7], [2.07, 4.15, 6.12, 8.28, 10.4],
];
export function filmCaption(reel, time) {
    if (!reel.subtitles || time < reel.lead || time >= reel.speechEnd) return '';
    if (reel.training) return 'filmLine9_' + (reel.edits.findIndex(t => t > time) - 1);
    const seconds = (time - reel.lead) * reel.rate;
    let cue = 0;
    for (const cut of speechCuts[reel.id]) if (seconds + 1e-8 >= cut) cue++;
    return 'filmLine' + reel.id + '_' + cue;
}

export const runningTime = 20.35;
export function programme(index, mode, locale) {
    const selected = (locale || 'de').toLowerCase().split(/[-_]/)[0];
    const language = selected === 'de' ? 'de' : 'en';
    if (mode === 'training') return classReel(language, selected !== language);
    const id = mode === 'survival' ? 7 : mode === 'panzerfaust' ? 8 : index;
    const rate = language === 'en' && (id === 2 || id === 5) ? 0.965 : 0.928;
    const lead = 1.24;
    const voice = 'briefing/' + language + '-' + id;
    return {
        id, lead, rate, voice, subtitles: selected !== language,
        speechEnd: typeof VT_SPEECH_SECONDS === 'undefined' ? runningTime - 0.6 : lead + VT_SPEECH_SECONDS[voice] / rate,
        bit: 1 << (index + (id === 8 ? 14 : id === 7 ? 7 : 0)),
        edits: [0, ...cuts[language][id].map(t => t / rate + lead), runningTime],
    };
}

// Shots use authored tracks, not random orbit cameras. Each row gives the
// subject, camera origin and end of the tracking move, then vertical FOV.
// Aim along the lane for the convoy close-ups so the load fills the frame.
const shots = [
    [
        [-16, 15, -10, -40, 24, 12, -29, 19, 13, 43],
        [-32, 1, -9, -42, 10, -4, -39, 7, -5, 46],
        [-5, 1.12, 6, -12, 3.6, 9.5, -10, 1.65, 9, 41],
        [15, 1.2, 6, 20, 2.1, 3.2, 22, 2.7, 3.1, 38],
        [40, 13, -24, 17, 18, 1, 29, 14, -4, 45],
    ],
    [
        [-6, 8, 20, -35, 18, 0, -26, 14, 1, 43],
        [-29, 1.1, 11, -34, 8, 19, -31, 5, 18, 45],
        [-4, 1.3, -12, -14, 10, -8, -13, 6, -10, 47],
        [20, 1, -12, 23, 3.4, -5, 23, 2.2, -6, 40],
        [-5, 8, 20, 15, 17, 28, 7, 13, 29, 45],
    ],
    [
        [36, 12, -16, 10, 25, -5, 18, 19, -6, 43],
        [-27, 1, -16, -39, 9, -19, -35, 6, -20, 46],
        [-8, 1.22, 10, -15, 4, 6, -13, 1.9, 6.7, 41],
        [29, 1.75, 11, 22, 5, 8, 23, 2.4, 10, 47],
        [36, 11, -16, 53, 14, 0, 44, 13, 2, 44],
    ],
    [
        [-15, 6, 19, -34, 16, 27, -26, 11, 28, 46],
        [-32, 1, 13, -43, 9, 15, -40, 5, 16, 43],
        [-6, 1.65, 0, -15, 6, 2, -13, 3, 1, 42],
        [17, 1, 0, 21, 2.3, 4, 23, 1.9, 3, 41],
        [16, 5, -5, -9, 20, -2, 5, 16, -1, 49],
    ],
    [
        [31, 12, 23, 7, 17, -4, 16, 15, -3, 44],
        [-27, 1, -7, -37, 10, -11, -34, 6, -11, 47],
        [-7, 1.2, -15, -14, 4.2, -12, -11, 1.7, -12, 43],
        [14, 1.1, -15, 19, 3.6, -10, 20, 2.2, -12, 40],
        [31, 14, 23, 46, 22, 5, 41, 18, 4, 48],
    ],
    [
        [25, 10, -22, -1, 18, 4, 10, 14, 2, 41],
        [-33, 1.4, 5, -41, 8, 2, -38, 4, 2, 46],
        [-5, 1.1, 15, -11, 3, 12, -9, 1.7, 12, 43],
        [35, 1, -10, 23, 14, -5, 26, 9, -4, 47],
        [38, 13.5, -21, 30, 16, -4, 38, 14, -6, 40],
    ],
    [
        [45, 4, 4, 6, 19, -6, 15, 15, -5, 36],
        [-31, 1.65, -3, -40, 3.9, 1, -35, 2.1, 1, 49],
        [32, 2.1, 4, 21, 5.2, -3, 23, 4.4, -2.5, 44],
        [51, 3.4, 3.6, 39, 9, 7, 40, 6.5, 4, 49],
        [16, 3, 13, 34, 17, -6, 26, 12, -7, 45],
    ],
];

export function filmShot(m, reel, time, reduced) {
    if (reel.training) return classShot(m, reel, time, reduced);
    const { edits } = reel, site = sites[m.index];
    const shot = Math.min(4, edits.filter(cut => time >= cut).length - 1);
    const age = Math.max(0, time - edits[shot]);
    const q = reduced ? 0.5 : clamp(age / (edits[shot + 1] - edits[shot]), 0, 1);
    const [tx, ty, tz, x, y, z, endX, endY, endZ, fov] = shots[m.index][shot];
    const move = q * (0.8 + q * (0.6 - 0.4 * q));
    const camera = { tx, ty, tz, x: x + (endX - x) * move, y: y + (endY - y) * move,
        z: z + (endZ - z) * move, fov: fov - 2 * move };
    const step = clamp(shot - 1, 0, 2);
    const [a, b, kind, path] = site.route[step];
    let objective = {}, stage = step;
    if (shot > 0 && shot < 4 && reel.id < 7) {
        objective = { x: a, z: b, path };
        if (site.depot && shot < 3) {
            const x = shot === 1 ? -35 + q * 6 : 29;
            const fire = edits[2] + (edits[3] - edits[2]) * 0.61;
            Object.assign(objective, { kind, tank: true, x, z: shot === 1 ? -3 - q : 4, yaw: shot === 1 ? -0.17 : 0,
                moving: !reduced && shot === 1, fired: shot === 2 ? fire : undefined, odometer: 6 * q });
            if (shot === 2 && !reduced && time > fire + 0.24) {
                stage = 2;
                objective.parked = { ...objective };
            }
        } else if (path) {
            objective.x += q * 5;
            camera.tx = objective.x;
        }
    }
    return { ...m, camera, stage, shot, age, progress: q, objective, attack: m.index % 2, flag: -1 };
}

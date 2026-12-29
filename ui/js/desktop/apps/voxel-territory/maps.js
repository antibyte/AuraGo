import { east, gateX, vessels, overlook } from './frostpass.js';

// Authored sites, in metres. X runs from the first deployment to the last.
export const sites = [
    {
        name: 'Hafenfeuer',
        emplacement: [2, -7, 2.06],
        cathedral: 4,
        time: 21,
        sky: 0x101f3e,
        fog: 0x58718b,
        sun: 0xffe1ad,
        ground: 0x948170,
        mood: 'night',
        route: [
            [-32, -9, 'claim'],
            [-5, 6, 'build'],
            [
                12,
                6,
                'escort',
                [
                    [12, 6],
                    [24, 6],
                    [24, -6],
                    [46, -6],
                ],
            ],
        ],
        flag: [-17, 16],
        gate: [2, 6],
        landmark: [40, -24, 'light'],
        water: 30,
        blocks: [
            [-48, -18, 14, 12, 7],
            [-46, 14, 15, 10, 5],
            [-31, -24, 13, 16, 10],
            [-32, 5, 12, 10, 5],
            [-17, -11, 11, 19, 9.6],
            [-14, 25, 11, 8, 6],
            [-4, -26, 14, 10, 6],
            [10, -14, 10, 13, 8],
            [14, 20, 16, 10, 7],
            [30, -21, 10, 14, 9],
            [36, 9, 13, 11, 6],
            [52, 19, 11, 13, 9],
        ],
        cover: [
            [-39, -3],
            [-23, -20],
            [-23, 13],
            [-9, 0],
            [-5, 12],
            [7, 11],
            [17, 0],
            [20, -17],
            [29, 5],
            [34, -8],
            [44, 1],
            [49, -14],
        ],
        decks: [
            [-20, -34, 18],
            [19, 10, 17],
        ],
        trees: [
            [-39, 20],
            [-28, -12],
            [-9, 18],
            [10, -5],
            [29, 15],
            [41, -15],
        ],
    },
    {
        name: 'Salzpfanne',
        emplacement: [3, -4, -2.29],
        time: 16,
        sky: 0x3982a7,
        fog: 0xf5dfb6,
        sun: 0xffe4ac,
        ground: 0xc9ac83,
        mood: 'heat',
        route: [
            [-29, 11, 'build'],
            [-4, -12, 'claim'],
            [
                17,
                -12,
                'escort',
                [
                    [17, -12],
                    [22, -12],
                    [22, 11],
                    [45, 11],
                ],
            ],
        ],
        flag: [-17, -20],
        gate: [5, -12],
        landmark: [-5, 20, 'pump'],
        water: 34,
        blocks: [
            [-48, -17, 13, 12, 5],
            [-44, 24, 12, 11, 8],
            [-32, -6, 16, 11, 6],
            [-21, 23, 11, 10, 5],
            [-13, 4, 12, 13, 9],
            [-4, -26, 16, 10, 5],
            [8, 11, 11, 14, 6],
            [14, -24, 10, 12, 8],
            [30, -10, 11, 17, 7],
            [38, 23, 14, 11, 5],
            [47, -8, 13, 13, 8],
        ],
        cover: [
            [-43, 7],
            [-33, 18],
            [-22, 10],
            [-20, -15],
            [-9, -16],
            [0, -4],
            [10, -19],
            [16, 5],
            [20, 18],
            [30, 7],
            [40, -18],
            [44, 16],
        ],
        decks: [
            [-29, -28, 20],
            [35, 3, 18],
        ],
        trees: [
            [-32, 26],
            [-17, -9],
            [-4, 13],
            [25, 21],
            [41, -2],
        ],
    },
    {
        name: 'Sternwarte',
        time: 20,
        sky: 0x685272,
        fog: 0xffb478,
        sun: 0xffbb75,
        ground: 0xac795b,
        mood: 'dusk',
        route: [
            [-27, -16, 'claim'],
            [-8, 10, 'build'],
            [29, 11, 'transmit'],
        ],
        flag: [-15, -4],
        gate: [1, 10],
        landmark: [36, -16, 'dome'],
        blocks: [
            [-49, 16, 14, 13, 6],
            [-44, -26, 14, 10, 8],
            [-32, 0, 13, 16, 8],
            [-22, 22, 12, 13, 10],
            [-13, -20, 11, 14, 7],
            [-7, -1, 12, 9, 6],
            [4, 25, 17, 10, 8],
            [10, -10, 11, 15, 8],
            [21, 18, 9, 10, 6],
            [29, -3, 15, 11, 7],
            [43, 23, 14, 11, 9],
            [51, -18, 10, 14, 7],
        ],
        cover: [
            [-42, -8],
            [-36, 15],
            [-30, -20],
            [-21, -8],
            [-15, 13],
            [-3, 18],
            [10, 5],
            [15, 13],
            [20, -14],
            [33, 16],
            [42, 4],
            [45, -10],
        ],
        decks: [
            [-36, -11, 19],
            [15, -24, 17],
        ],
        trees: [
            [-38, -15],
            [-23, 10],
            [-4, -10],
            [12, 24],
            [21, -7],
            [39, 13],
        ],
    },
    {
        name: 'Regental',
        emplacement: [2, -8, 2.36],
        time: 18,
        sky: 0x3e5360,
        fog: 0x899c99,
        sun: 0xffe3b2,
        ground: 0x6a7058,
        mood: 'rain',
        route: [
            [-32, 13, 'build'],
            [-6, 0, 'claim'],
            [
                14,
                0,
                'escort',
                [
                    [14, 0],
                    [22, 0],
                    [22, -14],
                    [44, -14],
                ],
            ],
        ],
        flag: [-18, -16],
        gate: [3, 0],
        landmark: [-15, 19, 'mill'],
        water: 31,
        blocks: [
            [-49, -12, 13, 16, 7],
            [-42, 24, 10, 9, 6],
            [-30, -21, 14, 11, 9],
            [-27, 1, 13, 10, 7],
            [-13, -9, 9, 10, 7],
            [-3, 16, 11, 10, 5],
            [9, -22, 13, 10, 7],
            [14, 14, 12, 14, 9],
            [32, -2, 13, 11, 8],
            [35, 21, 11, 10, 6],
            [48, -26, 12, 11, 6],
            [53, 3, 9, 12, 9],
        ],
        cover: [
            [-42, 10],
            [-35, -6],
            [-25, 12],
            [-17, -22],
            [-13, 5],
            [-4, -7],
            [8, 5],
            [15, -5],
            [23, 11],
            [31, -19],
            [43, -8],
            [48, 13],
        ],
        decks: [
            [-42, -31, 17],
            [12, 25, 16],
        ],
        trees: [
            [-41, 0],
            [-32, 19],
            [-20, -9],
            [-9, 21],
            [12, -12],
            [25, -22],
            [33, 7],
            [44, 16],
        ],
    },
    {
        name: 'Gießerei 7',
        time: 21,
        sky: 0x272435,
        fog: 0x916b63,
        sun: 0xffbb85,
        ground: 0x6a5a55,
        mood: 'ember',
        route: [
            [-27, -7, 'claim'],
            [-7, -15, 'build'],
            [
                11,
                -15,
                'escort',
                [
                    [11, -15],
                    [19, -15],
                    [19, 9],
                    [45, 9],
                ],
            ],
        ],
        flag: [-15, 9],
        gate: [0, -15],
        landmark: [31, 23, 'forge'],
        blocks: [
            [-47, -20, 14, 13, 9],
            [-43, 8, 15, 13, 6],
            [-28, -22, 11, 12, 8],
            [-25, 19, 14, 11, 8],
            [-14, -1, 11, 13, 6],
            [-5, 14, 12, 16, 9],
            [7, -2, 12, 12, 7],
            [12, 23, 12, 11, 8],
            [29, -20, 13, 12, 9],
            [35, -1, 18, 10, 8],
            [49, 22, 15, 10, 7],
        ],
        cover: [
            [-40, -5],
            [-30, 2],
            [-21, -10],
            [-11, 14],
            [-7, -22],
            [5, 9],
            [12, -24],
            [21, 16],
            [26, 5],
            [35, 12],
            [45, -9],
            [52, 2],
        ],
        decks: [
            [-24, 8, 18],
            [31, -9, 20],
        ],
        trees: [],
    },
    {
        name: 'Letzte Bergfahrt',
        time: 22,
        time16: 23,
        sky: 0x697f97,
        fog: 0xcbd6de,
        sun: 0xffeed9,
        ground: 0xd9e1e3,
        mood: 'snow',
        route: [
            [-33, 5, 'claim'],
            [-5, 15, 'build'],
            [35, -10, 'evacuate'],
        ],
        flag: [-18, -12],
        gate: [4, 15],
        landmark: [25, -23, 'cable'],
        blocks: [
            [-48, -17, 14, 14, 6],
            [-43, 20, 13, 10, 9],
            [-30, -8, 11, 12, 7],
            [-21, 14, 11, 12, 6],
            [-12, -23, 14, 10, 9],
            [-5, 2, 12, 10, 7],
            [7, -15, 11, 15, 7],
            [15, 25, 12, 12, 6],
            [23, 5, 14, 13, 8],
            [40, 14, 13, 16, 6],
            [48, -22, 11, 10, 7],
        ],
        cover: [
            [-44, 1],
            [-32, 15],
            [-20, -4],
            [-14, 6],
            [-2, 21],
            [9, 9],
            [15, -5],
            [22, -13],
            [28, 17],
            [35, -4],
            [44, 0],
            [49, -11],
        ],
        decks: [
            [-31, -21, 16],
            [17, 17, 14],
        ],
        trees: [
            [-46, -28],
            [-36, 10],
            [-24, -16],
            [-16, 22],
            [-8, -10],
            [2, 22],
            [16, -20],
            [19, 15],
            [40, -16],
            [49, 7],
        ],
    },
    {
        name: 'Frostpass',
        time: 15,
        sky: 0x394d70,
        fog: 0xa5bacd,
        sun: 0xffe6c6,
        ground: 0xd1dde5,
        mood: 'snow',
        depot: true,
        emplacement: overlook,
        route: [
            [-45, 6, 'escort', [[-45, 6], [-40, 5], [-36, 2], [-31, -3], [-28, -4], [east + 2, -4]]],
            [east + 2, -4, 'escort', [[east + 2, -4], [12, -4], [16, -3], [22, 2], [25, 4], [gateX - 7, 4]]],
            [vessels[0][0] - 4, 4, 'demolish'],
        ],
        flag: [-31, 11],
        gate: [gateX, 4],
        landmark: [14, -27, 'mill'],
        blocks: [
            [-51, -15, 10, 10, 6],
            [-48, 23, 11, 10, 5],
            [-36, -19, 11, 12, 10],
            [2, -29, 10, 9, 6],
            [0, 32, 9, 9, 6],
            [22, -16, 11, 11, 10],
            [43.5, -13, 8, 9, 6],
            [43, 17, 9, 9, 6],
            [52, 18, 7.5, 8, 5],
        ],
        cover: [
            [-45, -4], [-40, 11], [-32, -9], [-30, 2], [-31, 16],
            [13, -9], [15, 1], [21, -6], [26, 8], [29, -1],
            [32, 10], [31, 25], [41, 0], [43, 8], [50, -5],
        ],
        decks: [[-42, -31, 14], [18, 34, 14]],
        trees: [
            [-54, 13], [-51, 31], [-47, -6], [-42, -10], [-44, -23], [-40, 16],
            [-37, 26], [-36, -7], [-32, 19], [-30, -27], [-29, 23], [-29, -15],
            [-4, -26], [11, -19], [8, -30], [3, 28], [7, 30], [26, 27],
            [24, -26], [32, 20], [36, -27], [45, 31], [54, -24], [57, 34],
            [28, 23], [32, 29], [27, 18], [29, -10], [33, -18], [56, 28],
        ],
    },
];
// Site IDs also select terrain tables and saved checkpoints. Only the
// briefing order and progression across a chapter use this itinerary.
const chapters = [[0, 6, 2], [3, 4, 5, 1]];
export const missions = index => chapters.find(ids => ids.includes(index));
export const chapterStart = index => missions(index)[0];
export function nextMission(index) {
    const ids = missions(index);
    return ids[ids.indexOf(index) + 1];
}
export const teamSizes = [8, 16];
export const respawnDelays = [10, 3];
export const maxActors = 2 * Math.max(...teamSizes);
export const teamSizeOf = (size) => teamSizes.includes(size) ? size : teamSizes[0];
export const missionMinutes = (site, size) => size === 16 ? site.time16 ?? site.time : site.time;
export const PANZER_SECONDS = 300;
export const arena = (mode) => mode === 'survival' || mode === 'panzerfaust';

export function spawns(s, team = s.team) {
    const site = sites[s.index],
        attack = team === s.attack;
    const choices = [{ x: attack ? -54 : 51, z: 0, base: true }];
    if (site.depot) {
        if (!attack) {
            if (s.stage === 2 || arena(s.mode)) return [{ x: 55, z: -3, base: true }];
            return [{ x: 53, z: -10, base: true }, { x: gateX - 5, z: -3, base: false }];
        }
        choices[0].z = 5;
        if (arena(s.mode)) return choices;
        if (s.stage === 2) choices.push({ x: 18, z: -2, base: false });
        else if (s.stage === 1) choices.push({ x: east - 8, z: -4, base: false });
        else if (s.flag === team) choices.push({ x: site.flag[0], z: site.flag[1], base: false });
        return choices;
    }
    if (arena(s.mode)) return choices;
    if (attack && s.stage < 2 && s.flag === team) choices.push({ x: site.flag[0], z: site.flag[1], base: false });
    else if (attack ? s.stage > 0 : s.stage < 2) {
        const [x, z] = site.route[s.stage + (attack ? -1 : 1)];
        choices.push({ x: x + (attack ? -5 : 7), z, base: false });
    }
    return choices;
}
export const roles = ['soldier', 'medic', 'engineer', 'field', 'scout'];
export const teams = ['allies', 'axis'];
export const STEP = 1 / 120;
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
// Synchronous consumers drain the same staged builders in a single call.
export function finishBuild(steps) {
    let next;
    do next = steps.next(); while (!next.done);
    return next.value;
}

export function random(seed) {
    return () => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}
export function rank(xp) {
    return +(xp >= 20) + +(xp >= 50) + +(xp >= 90) + +(xp >= 140);
}
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const wrap = (a) => a - Math.round(a / (Math.PI * 2)) * Math.PI * 2;

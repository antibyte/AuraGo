import { bed } from './passages.js';
import { wrap } from './maps.js';
import { snowSlopes } from './frostpass.js';
import { ladderLayout } from './rungs.js';

// The same boxes define walkable floors, solid walls, sight lines and the visible masonry.
const designs = [
    {
        homes: [2, 10],
        towers: [
            [-3, -6],
            [19, -10],
        ],
        hills: [
            [-1, 21],
            [17, -29],
            [37, 22],
        ],
    },
    {
        homes: [2, 8],
        towers: [
            [-3, 0],
            [17, 0],
        ],
        hills: [
            [5, 26],
            [27, -27],
            [-29, -19],
        ],
    },
    {
        homes: [2, 9],
        towers: [
            [-19, -2],
            [6, 1],
        ],
        hills: [
            [21, 31],
            [31, -26],
            [-28, -29],
        ],
    },
    {
        homes: [3, 8],
        towers: [
            [-3, -12],
            [16, -12],
        ],
        hills: [
            [-24, 23],
            [24, -30],
            [-15, -31],
        ],
    },
    {
        homes: [2, 9],
        towers: [
            [-3, -27],
            [26, 14],
        ],
        hills: [
            [-5, 30],
            [44, -20],
            [-14, -31],
        ],
    },
    {
        homes: [3, 8],
        towers: [
            [-16, 1],
            [11, 0],
        ],
        hills: [
            [-5, 30],
            [15, -31],
            [-28, -31],
        ],
    },
    {
        homes: [2, 5],
        towers: [[-36, 10], [31, 15]],
        hills: [[-54, -29], [25, -33], [48, -31]],
    },
];

export const terrainFor = (index) => designs[index];
export const storey = 3.2;
export const towerHeight = 8.4;
export const roofFinish = storey * 4 + 0.085;

// One clear corner per house, in the same order as designs.homes.
// The first sign selects the east/west wall, the second the end of that wall.
const corners = [
    [
        [1, -1],
        [1, -1],
    ],
    [
        [1, -1],
        [-1, 1],
    ],
    [
        [1, 1],
        [-1, 1],
    ],
    [
        [1, -1],
        [-1, 1],
    ],
    [
        [1, -1],
        [-1, 1],
    ],
    [
        [1, -1],
        [-1, 1],
    ],
    [[1, -1], [-1, -1]],
];

export function facadeLadder(index, site, i) {
    const [side, end] = corners[index][designs[index].homes.indexOf(i)];
    const [x, z, width, depth] = site.blocks[i];
    const wall = x + (side * width) / 2;
    return {
        // Negative IDs keep ladder hardware separate from masonry and paving.
        tag: -2 - i,
        side,
        end,
        wall,
        x: wall + side * 1.04,
        z: z + end * (depth / 2 - 0.84),
        exitX: wall - side * 0.94,
        levels: [storey * 4],
    };
}

export function landscape(index, site, box) {
    const { homes, towers, hills } = designs[index];
    const access = [],
        structures = [],
        slopes = [];
    const slab = (x, z, w, d, y) => box(x, z, w, d, 0.18, 'landing', y - 0.18);
    // Keep an actual stairwell clear through each slab. A continuous ladder lets
    // the player step off at any storey and return by the same opening.
    const build = (x, z, w, d, tower) => {
        const lift = {
            x: x + w / 2 - 1.09,
            z: z + d / 2 - 1.09,
            levels: tower ? [towerHeight] : [storey, storey * 2, storey * 3],
            tower,
        };
        const levels = lift.levels;
        access.push(lift);
        const structure = { x, z, w, d, tower, lift, levels, parts: [] };
        structures.push(structure);
        for (const y of levels) {
            slab(x - 0.98, z, w - 1.96, d, y);
            slab(x + w / 2 - 0.98, z - 0.98, 1.96, d - 1.96, y);
        }
        if (!tower) slab(x, z, w, d, storey * 4);
        const block = (...v) => {
            const b = box(...v);
            structure.parts.push(b);
        };
        if (tower) {
            for (const i of [-1, 1])
                for (const j of [-1, 1]) block(x + i * 1.94, z + j * 1.94, 0.26, 0.26, towerHeight, 'pillar');
        }
        for (const axis of [0, 1])
            for (const side of [-1, 1]) {
                const length = axis ? d : w,
                    thick = tower ? 0.19 : 0.42;
                const face = (u, y, l, h, kind = 'upperWall') =>
                    block(
                        x + (axis ? (side * w) / 2 : u),
                        z + (axis ? u : (side * d) / 2),
                        axis ? thick : l,
                        axis ? l : thick,
                        h,
                        kind,
                        y,
                    );
                if (tower) {
                    face(0, towerHeight, length, 0.71, 'rail');
                    continue;
                }
                // The ground floor keeps the old three-metre passage. Some side
                // panels break away completely, leaving the supporting lintel.
                for (const sign of [-1, 1]) {
                    face(
                        (sign * (length + 3)) / 4,
                        0,
                        (length - 3) / 2,
                        2.65,
                        axis && sign < 0 ? 'panel' : 'lowerWall',
                    );
                }
                face(0, 2.65, length, storey - 2.65);
                for (const base of levels) {
                    face(0, base, length, 0.91, 'sill');
                    face(0, base + 2.49, length, storey - 2.49);
                    const opening = length * 0.32;
                    const post = (length - 2 * opening) / 3;
                    for (const sign of [-1, 0, 1]) face(sign * (post + opening), base + 0.91, post, 1.58);
                }
            }
    };
    for (const i of homes) build(...site.blocks[i].slice(0, 4), false);
    for (const [x, z] of towers) build(x, z, 4.2, 4.2, true);
    for (const [n, i] of homes.entries()) {
        const s = structures[n],
            l = facadeLadder(index, site, i);
        s.roof = l;
        access.push(l);
        const y = l.levels[0];
        // Keep the parapet continuous except for the ladder opening.
        for (const k of [-1, 1]) {
            const gap = k === l.side ? 1.68 : 0;
            box(s.x, s.z + (k * s.d) / 2, s.w, 0.32, 0.54, 'rail', y);
            box(s.x + (k * s.w) / 2, s.z - (l.end * gap) / 2, 0.32, s.d - gap, 0.54, 'rail', y);
        }
        s.chimney = box(s.x - l.side * (s.w / 2 - 0.85), s.z - l.end * (s.d / 2 - 0.85), 0.83, 0.72, 1.7, 'pillar', y);
    }
    for (const [x, z] of hills) {
        for (let i = 0; i < 10; i++) {
            const size = 10.72 - 0.93 * i;
            slopes.push(box(x + 0.42 * Math.sin(i * 0.25), z - 0.03 * i, size, size * 0.94, 0.235 * (i + 1), 'hill'));
        }
    }
    if (site.depot) snowSlopes(box, slopes);
    return { homes, access, structures, slopes };
}

export function terrace(w, x, z, y, groundOnly = false, radius = 0) {
    const tiles = w.bins[(Math.round(z) + 40) * 121 + Math.round(x) + 60];
    let best = 0;
    if (!tiles) return 0;
    const balcony = w.pass?.balcony;
    if (balcony && !groundOnly && y >= balcony.y + balcony.h - 0.15 &&
        x >= balcony.x0 && x <= balcony.x1 && z >= balcony.z0 && z <= balcony.z1)
        best = balcony.y + balcony.h;
    for (const b of tiles) {
        if (b.tread) {
            if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) best = Math.max(best, b.h);
            continue;
        }
        // A drop onto street cover must land on the same surviving boxes
        // that block horizontal movement, including each vehicle section.
        if (b.kind !== 'hill' && (groundOnly || (b.kind !== 'landing' && b.kind !== 'loft' && b.kind !== 'roof' && b.kind !== 'rubble' &&
            b.kind !== 'sill' && b.kind !== 'rail' && b.kind !== 'upperWall' && b.kind !== 'vehicle' &&
            b.kind !== 'crate' && b.kind !== 'prop' && b.kind !== 'awning'))) continue;
        if (b.gone || b.parent?.gone) continue;
        // A boot can still overlap a narrow parapet after the body centre
        // has passed its edge. Match the horizontal collider, also after cuts.
        const r = b.kind === 'hill' ? 0 : radius;
        if (x < b.x0 - r || x > b.x1 + r || z < b.z0 - r || z > b.z1 + r) continue;
        if (b.solids) {
            if (b.kind === 'hill') {
                // Match solidEntry's half-open cuts at exact grid points.
                if (b.h <= best) continue;
                for (const s of b.solids)
                    if (s[4] > best && z >= s[2] && z < s[5] && x >= s[0] && x < s[3]) best = s[4];
                continue;
            }
            for (const s of b.solids) {
                if (y >= s[4] - 0.15 &&
                    x >= s[0] - r && x <= s[3] + r && z >= s[2] - r && z <= s[5] + r) best = Math.max(best, s[4]);
            }
        } else if (b.kind === 'hill' || y >= b.y + b.h - 0.15) best = Math.max(best, b.y + b.h);
    }
    return best;
}

// Approach an exterior rail from the street or from its roof opening.
function reachable(a, l) {
    // Only well ladders extend below street level. A matching x/z in
    // the tunnel does not grant access to the building above it.
    if (l.gaps || a.y < -0.06 || a.y > l.levels.at(-1) + 0.15) return false;
    if (l.side) {
        const outside = (a.x - l.wall) * l.side;
        if (Math.abs(a.z - l.z) >= 0.78) return false;
        if (Math.abs(a.y - l.levels[0]) < 0.15 && outside >= -1.32 && outside <= 0.3) return true;
        if (outside <= 0.3) return false;
    }
    return Math.abs(a.x - l.x) < 1.36 && Math.abs(a.z - l.z) < 0.88;
}

function wellAt(w, a) {
    if (!w.tunnel?.ports[0].well) return;
    return w.tunnel.ports.find((p) => {
        const d = (a.x - p.x) * p.side;
        return Math.abs(a.z - p.z) < 0.72 && d >= -0.02 && d <= (a.y < -0.04 ? 1.48 : 2);
    });
}

export function approach(w, a, forward, manual) {
    if (!forward || a.prone || a.vy > 0) return 0;
    if (a.rungs) return a.rungs.well ? forward * a.wellDirection : forward;
    if (a.vy < 0 && !manual) return 0;
    const cos = Math.cos(a.yaw), sin = Math.sin(a.yaw), alignment = manual ? 0.6 : 0.8;
    const well = wellAt(w, a);
    if (well && a.y <= 0.08) {
        const descending = a.y > -0.04;
        const sign = descending ? -1 : 1;
        if (forward * cos * well.side * sign > alignment) {
            a.wellDirection = sign * forward;
            return sign;
        }
    }
    if (a.y < -0.06) return 0;
    const facing = (l) => {
        if (!reachable(a, l)) return false;
        // l.x is where the climber's boots go, up to 48 cm in front of the
        // visible rungs. Test the walking line against the actual ladder.
        const { x, rail, facing } = ladderLayout(l), z = l.z - a.z;
        const toward = cos * facing;
        if (forward < 0) return toward >= alignment && Math.abs(z) <= rail &&
            l.levels.some(y => Math.abs(a.y - y) < 0.15);
        if (a.y >= l.levels.at(-1) - 0.001 && a.topOut !== l) return false;
        const gap = (x - a.x) * facing;
        if (toward < (manual ? 0.32 : 0.5) || gap < -0.09 || Math.abs(z) > rail + 0.18) return false;
        if (gap > 0.8 && !l.levels.some(y => Math.abs(a.y - y) < 0.15)) return false;
        return Math.abs(z - sin * Math.max(0, gap) / toward) <= rail + 0.08;
    };
    return w.access.some(facing) || w.ladders.some(facing) ? forward : 0;
}

// Shared by the 120 Hz player and the 30 Hz bots. Arm and boot poses
// sample height against the real rung positions, including on reversal.
const rungSpeed = climb => climb > 0 ? 1.55 : 1.8;
const rimSpeed = 2.1;

// Walk onto the rung line and across landings at most one stride per tick.
// The rail remains held during a transfer so release, reversal and damage
// work just as they do during the vertical part of the climb.
function transfer(a, x, z, dt) {
    const dx = x - a.x, dz = z - a.z, d = Math.hypot(dx, dz);
    const stride = 5.8 * dt;
    if (d <= stride) {
        a.x = x;
        a.z = z;
        return true;
    }
    a.x += dx * stride / d;
    a.z += dz * stride / d;
    return false;
}

// The ladder is on the outside wall. Ease across its rim before lowering
// the climber, and leave the shaft facing the direction of travel.
function climbWell(a, p, climb, dt) {
    const up = climb > 0;
    a.rungs = p;
    a.vy = 0;
    // The grip frame always faces the rungs, even when W means down.
    a.ladderYaw = p.side < 0 ? Math.PI : 0;
    const d = (a.x - p.x) * p.side;
    if (a.human) {
        const x = a.y > -0.04 && d >= 0.9 ? a.x : p.x + p.side * 0.9;
        if (a.x !== x || a.z !== p.z) {
            transfer(a, x, p.z, dt);
            return;
        }
    }
    a.z = p.z;
    // At the outer edge reversing the first downward step exits the well.
    // Falling through to the vertical branch would pull the player 1.1 m in.
    if (a.y > -0.04 && (up ? a.human || d < 2 : d > 0.91)) {
        a.x = p.x + p.side * Math.max(0.9, Math.min(2, d + Math.sign(climb) * rimSpeed * dt));
        a.apex = a.y = up ? -0.025 : 0;
        if (!up || (a.x - p.x) * p.side < 1.999) return;
    } else {
        a.x = p.x + p.side * 0.9;
        a.apex = a.y = Math.max(bed, Math.min(-0.025, a.y + Math.sign(climb) * dt * rungSpeed(climb)));
        if (up || a.y > bed) return;
    }
    a.apex = a.y = up ? 0 : bed;
    a.rungs = a.way = a.crossing = a.recover = null;
}

// A forward descent starts with the player's back to the ladder. Add only
// the turn made this tick so looking around, stopping and reversing still work.
function turnOnWell(a, well, attaching, dt) {
    if (attaching) {
        a.wellTurn = a.wellDirection < 0 ? { arc: wrap(a.ladderYaw - a.yaw), phase: 0 } : null;
    }
    const turn = a.wellTurn;
    if (!turn) return;
    const inset = 2 - (a.x - well.x) * well.side;
    // Turn on the rim, then face down the passage as the boots reach the
    // floor. Bound the entry rate even when catching a rung mid-shaft.
    const next = Math.max(0, Math.min(1, inset, (a.y - bed) / 0.8, turn.phase + dt / 0.42));
    const ease = t => t * t * (3 - 2 * t);
    a.yaw = wrap(a.yaw + turn.arc * (ease(next) - ease(turn.phase)));
    turn.phase = next;
    if (!a.rungs) a.wellTurn = null;
}

export function climbAccess(w, a, climb, dt) {
    if (!climb) {
        a.topOut = null;
        a.landingDelay = 0;
        if (a.human && a.rungs && (a.rungs.well || reachable(a, a.rungs)) && a.vy === 0) return true;
        a.rungs = null;
        return false;
    }
    const well = a.crossing?.ladder?.well ? a.crossing.ladder : a.rungs?.well ? a.rungs : a.human && wellAt(w, a);
    if (well && (climb > 0 ? a.y < 0 || a.rungs === well : a.y > bed)) {
        const attaching = a.rungs !== well;
        climbWell(a, well, climb, dt);
        if (a.human) turnOnWell(a, well, attaching, dt);
        return true;
    }
    if (a.human && a.topOut && climb > 0 && reachable(a, a.topOut)) return true;
    a.topOut = null;
    if (a.human && a.landingDelay > 0 && a.lastClimb === climb && reachable(a, a.landingAt)) {
        a.landingDelay -= dt;
        return true;
    }
    const test = (l) =>
        reachable(a, l) && (climb > 0 ? a.y < l.levels.at(-1) - 0.001 : a.y > 0.001 && a.y <= l.levels.at(-1) + 0.15);
    const ladder = a.crossing?.ladder || (a.human && a.rungs) || w.access.find(test) || w.ladders.find(test);
    if (!ladder || !test(ladder)) {
        a.rungs = a.crossing = null;
        return false;
    }
    // A bot stays on the same rail through intermediate storeys. The player
    // can still pause, step off at any floor or release the ladder.
    const next =
        a.crossing?.level ??
        (climb > 0 ? ladder.levels.find((y) => y > a.y + 0.001) : ladder.levels.findLast((y) => y < a.y - 0.001) || 0);
    a.rungs = ladder;
    a.ladderYaw = ladder.deck || ladder.side > 0 ? Math.PI : 0;
    a.vy = 0;
    const previous = a.y;
    const rise = dt * rungSpeed(climb);
    if (!a.human) a.z = ladder.z;
    const landingX = ladder.side ? (next > 0 ? ladder.exitX : ladder.x + ladder.side * 0.32)
        : ladder.x - (ladder.deck ? (next > 0 ? 0.91 : 0) : 1.29);
    // Keep hold of the last rung until both feet have crossed the lip.
    // Using the current position allows pausing and reversing halfway across.
    const lip = ladder.levels[0] - 0.025;
    if (ladder.side && (climb > 0 ? a.y + rise >= lip : a.y >= lip)) {
        if (a.human && !transfer(a, a.x, ladder.z, dt)) return true;
        const dx = (climb > 0 ? ladder.exitX : ladder.x) - a.x;
        const stride = rimSpeed * dt;
        if (Math.abs(dx) > stride) {
            a.x += Math.sign(dx) * stride;
            a.apex = a.y = lip;
            return true;
        }
        if (climb > 0) a.y = next;
    } else if (a.human) {
        const landing = Math.abs(next - a.y) <= rise + 0.001;
        if (!transfer(a, landing ? landingX : ladder.x, ladder.z, dt)) return true;
    }
    a.y += Math.sign(climb) * Math.min(Math.abs(a.y - next), rise);
    a.x = ladder.x;
    if (Math.abs(a.y - next) < 0.001) {
        a.y = next;
        a.rungs = null;
        a.x = landingX;
        if (a.crossing) {
            // The foot of a walkway can round to the upper grid cell.
            if (ladder.deck && next === 0) a.x = ladder.foot;
            a.crossing = a.way = a.recover = null;
        }
        a.landingAt = ladder;
        a.landingDelay = 0.48;
        a.lastClimb = climb;
        if (a.human && next === ladder.levels.at(-1)) a.topOut = ladder;
    }
    a.apex = a.y;
    return a.y !== previous;
}

export function syncBreaks(world, ids) {
    if (!ids || (ids.length === world.broken.length && ids.every((id, i) => world.broken[i] === id))) return;
    world.broken = ids.slice();
    const panels = [];
    for (const b of world.fragile) {
        const gone = ids.includes(b.id);
        if (gone && !b.gone && b.kind === 'panel') panels.push(b);
        b.gone = gone;
    }
    if (panels.length) world.carving?.detachPanels?.(panels);
}

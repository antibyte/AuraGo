import { treatment } from './fieldwork.js';
import { ladderLayout, liftTag } from './rungs.js';
import { routeField, updateRoutes } from './physics.js';
import { frames } from './stability.js';
import { indexBreach, solidEntry, streetHeight, windowRows, indexWindows, throughWindow } from './erosion.js';
import { damagedFront } from './ruins.js';
import { sites, clamp, finishBuild } from './maps.js';

import { traceConvoy, separateConvoy } from './convoy.js';
import { passPlan } from './frostpass.js';
import { cathedralPlan } from './cathedral.js';
import { below, opening, passagePlan } from './passages.js';
import { roomPlan } from './rooms.js';
import { foliageBlocks } from './fallen-foliage.js';
import { streetPlan } from './street.js';
import { yardPlan } from './yard.js';
import { landscape, terrainFor, terrace } from './landscape.js';
// One collision description drives movement, line tests, route planning and the scene.
export const WIDTH = 121,
    HEIGHT = 81;
export const cell = (x, z) => (Math.round(z) + 40) * WIDTH + Math.round(x) + 60;
const layer = WIDTH * HEIGHT;
export const point = (i) => ({ x: (i % WIDTH) - 60, z: Math.floor((i % layer) / WIDTH) - 40 });
const ceiling = 3.2;
export function makeWorld(index, launcherOnly = false, open = false) {
    return finishBuild(worldSteps(index, launcherOnly, open));
}

// Only the completed world may enter play. An online host can budget setup
// across intermission ticks without exposing partially built collision bins.
export function* worldSteps(index, launcherOnly, open) {
    const site = sites[index],
        walls = [],
        decks = [],
        ladders = [];
    const breachZones = new Map();
    const bins = Array.from({ length: WIDTH * HEIGHT }, () => []);
    function box(x, z, w, d, h, kind, y = 0) {
        const a = {
            serial: walls.length,
            x,
            z,
            w,
            d,
            h,
            y,
            kind,
            x0: x - w / 2,
            x1: x + w / 2,
            z0: z - d / 2,
            z1: z + d / 2,
        };
        walls.push(a);
        indexBreach(breachZones, a);
        for (let i = Math.max(-60, Math.floor(a.x0 - 1)); i <= Math.min(60, a.x1 + 1); i++)
            for (let j = Math.max(-40, Math.floor(a.z0 - 1)); j <= Math.min(40, a.z1 + 1); j++)
                bins[cell(i, j)].push(a);
        return a;
    }
    for (const [i, [x, z, w, d, h]] of site.blocks.entries()) {
        if (i === site.cathedral || terrainFor(index).homes.includes(i)) continue;
        const start = walls.length;
        for (const k of [-1, 1]) {
            for (const sign of [-1, 1]) {
                box(x + (k * w) / 2, z + (sign * (d + 3)) / 4, 0.42, (d - 3) / 2, h, 'wall');
                box(x + (sign * (w + 3)) / 4, z + (k * d) / 2, (w - 3) / 2, 0.42, h, 'wall');
            }
            box(x + (k * w) / 2, z, 0.42, 3, h - 2.65, 'arch', 2.65);
            box(x, z + (k * d) / 2, 3, 0.42, h - 2.65, 'arch', 2.65);
        }
        for (let n = start; n < walls.length; n++) walls[n].block = i;
        box(x, z, w, d, 0.18, 'loft', 3.29);
        box(x, z, w + 1.12, d + 1.12, 0.22, 'roof', h - 0.07);
    }
    for (const [x, z] of site.cover) box(x, z, 2.4, 1.55, 1.48, 'crate');
    const trees = site.trees.map(([x, z], i) =>
        box(x, z, 0.56, 0.56, 4.65 + ((i * 13 + index * 17) % 17) * 0.089, 'tree'));
    box(site.landmark[0], site.landmark[1], 5, 5, 7, 'base');
    for (const [x, z, length] of site.decks) {
        const start = x - length / 2;
        const lift = {
            x: start + length + 0.45,
            z,
            foot: Math.floor(start + length) + 1,
            deck: true,
            levels: [ceiling],
        };
        ladders.push(lift);
        const supports = [-1, 1].map(s => box(start + length - 1, z + s * 1.1, 0.35, 0.35, ceiling, 'support'));
        const stairs = box(start + 3, z, 6, 2.8, ceiling, 'stairs');
        decks.push({ x, z, length, start, lift, supports, stairs, rails: [] });
    }
    yield;
    const [gx, gz] = site.gate;
    const pass = site.depot && passPlan(site, box);
    const leaf = box(gx, gz, site.depot ? 1.6 : 2, 9, site.depot ? 6.6 : 3.8, 'gate');
    yield;
    const terrain = landscape(index, site, box);
    yield;
    const street = streetPlan(index, box);
    // Thin or elevated parts should occlude rays without sealing an
    // adjacent route cell or changing authored landing clearances.
    const posts = [-1, 1].map(s => box(gx, gz + s * 4.82, 0.7, 0.64, pass ? 6.6 : 4.7, 'trim'));
    const beam = box(gx, gz, 0.54, 10, 0.52, 'trim', 3.97);
    const rotated = site.landmark[2] === 'light';
    const raised = box(gx, gz, rotated ? 9 : 1.08, rotated ? 1.08 : 9, 3.76, 'raisedGate', 4);
    if (pass) {
        // The depot door is destroyed at the breach. There is no raised leaf.
        raised.gone = true;
        for (const b of [...posts, beam]) b.kind = 'perimeter';
        beam.y = 6.6;
    }
    for (const a of decks) {
        const x = a.start + 3 + a.length / 2;
        a.walkway = box(x, a.z, a.length - 6, 2.8, 0.22, 'trim', 2.98);
        for (const s of [-1, 1]) {
            a.rails.push(box(x, a.z + s * 1.35, a.length - 6, 0.08, 0.11, 'trim', 3.895));
            for (let i = 6; i < a.length; i += 2)
                a.rails.push(box(a.start + i, a.z + s * 1.35, 0.1, 0.12, 0.98, 'trim', 3));
        }
    }
    yield;
    const cathedral = cathedralPlan(site, terrain, box);
    yield;
    const rooms = yield* roomPlan(index, site, terrain.homes, box);
    yield;
    const fragile = walls.filter((a) => ['panel', 'crate', 'prop'].includes(a.kind));
    fragile.forEach((b, id) => {
        b.id = id;
        b.gone = false;
        b.wear = 0;
    });
    const world = {
        ...terrain,
        pass,
        cathedral,
        rooms,
        yards: yardPlan(index, box),
        tunnel: passagePlan(index, box),
        street,
        trees,
        fragile,
        broken: [],
        reactions: [],
        debris: [],
        burning: [],
        cuts: [],
        box,
        rubble: [],
        falling: [],
        checkedCuts: 0,
        glass: new Map(),
        smoke: [],
        blasts: [],
        convoy: null,
        site,
        index,
        walls,
        gate: { leaf, raised, posts, beam },
        bins, breachZones,
        decks,
        ladders,
        open,
        fields: new Map(),
        maxZ: site.water ? site.water - 0.4 : 38,
    };
    yield;
    // Keep broad horizontal surfaces out of the street bins. They still need
    // stable solid IDs so the worker and renderer replay exactly the same cuts.
    for (const slab of world.tunnel?.slabs || []) {
        slab.serial = walls.length;
        walls.push(slab);
    }
    for (const [i, block] of site.blocks.entries()) {
        const damage = damagedFront(world, i, windowRows(block[4]));
        if (damage && !world.homes.includes(i)) world.burning.push(damage.source);
    }
    // Keep bearing spans separate from the window and breakaway panel IDs.
    for (const a of walls) if (a.block !== undefined) {
        if (a.kind === 'wall') a.bearing = a.block;
        indexWindows(world, a);
    }
    for (const [n, i] of world.homes.entries())
        for (const a of world.structures[n].parts)
            if (a.kind === 'lowerWall' || a.kind === 'sill') a.bearing = i;
    for (const a of cathedral?.stone || []) if (a.kind === 'wall' && !a.y) a.bearing = site.cathedral;
    yield;
    frames(world);
    world.rungSets = world.frames.flatMap(frame => {
        for (const l of frame.access) l.tag ??= liftTag(site, frame.index);
        return frame.access;
    });
    if (pass) {
        world.rungSets.push(pass.lift);
        world.access.push(pass.lift);
    }
    if (site.landmark[2] === 'mill') {
        // The rim and paddles sweep a drum, including the metal straps.
        // Keep this hull out of the building's bearing/load calculation.
        const [x, z] = site.landmark;
        const wheel = world.wheel = box(x, z - 3, 6.56, 1.48, 6.56, 'wheel', 0.12);
        wheel.hub = wheel.y + wheel.h / 2;
        wheel.radius = wheel.w / 2;
        wheel.parent = world.landmark;
    }
    if (site.emplacement) {
        const [x, z, , y = 0] = site.emplacement;
        // The articulated receiver tilts down over the parapet. Only the
        // stationary lower mount may occlude a downward shot here.
        world.pedestal = box(x, z, 0.39, 0.39, pass ? 0.92 : 1.41, 'emplacement', y);
        world.pedestal.intact = world.pedestal.h;
        world.pedestal.gone = launcherOnly;
    }
    yield;
    yield* buildRoutes(world, false);
    return world;
}
export function floorAt(w, x, z, oldY = 0, groundOnly = false, radius = 0) {
    if (w.tunnel && !groundOnly) {
        const p = opening(w.tunnel, x, z);
        if (p || oldY < -0.8) return below(p, x);
    }
    for (const a of w.decks) {
        if (Math.abs(z - a.z) > 1.4 || x < a.start || x > a.start + a.length) continue;
        if (w.frames[a.frame].gone) continue;
        let h = ceiling * Math.min(1, (x - a.start) / 6);
        const deck = x - a.start < 6 ? a.stairs : a.walkway;
        if (deck.solids) {
            const walkway = deck === a.walkway, r = walkway ? radius : 0;
            let support = -Infinity;
            for (const b of deck.solids) {
                if (x < b[0] - r || x > b[3] + r || z < b[2] - r || z > b[5] + r || h < b[1] ||
                    (walkway ? h - b[4] > deck.h + 0.001 : h > b[4] + 0.001)) continue;
                support = Math.max(support, walkway ? Math.min(h, b[4]) : h);
            }
            if (support === -Infinity) continue;
            if (walkway) h = support;
        }
        if (x - a.start < 6 || oldY > h - 0.46) return h;
    }
    const y = terrace(w, x, z, oldY, groundOnly, radius);
    return y || (groundOnly || !w.paving ? 0 : streetHeight(w, x, z));
}
export function clear(w, x, z, y = 0, r = 0.38, h = 1.77) {
    if (Math.abs(x) > 58.5 || z < -37.5 || z > w.maxZ) return false;
    if (w.tunnel && y < -0.18) {
        const p = opening(w.tunnel, x, z);
        if (p ? y + 0.31 < below(p, x) : y + h > -0.8 && (!w.paving || y < -0.8)) return false;
    }
    for (const a of w.bins[cell(x, z)]) {
        if (!(x > a.x0 - r && x < a.x1 + r && z > a.z0 - r && z < a.z1 + r)) continue;
        // Step across a 14 cm hatch or bonnet ridge just as terrace() does.
        const toe = a.kind === 'vehicle' ? 0.15 : 0.06;
        if (
            a.gone ||
            a.parent?.gone ||
            a.kind === 'trim' ||
            a.kind === 'raisedGate' ||
            ((a.kind === 'hill' || a.tread) && y + 0.295 >= a.h) ||
            (a.kind === 'gate' && w.open) ||
            a.y >= y + h ||
            a.y + a.h <= y + toe
        )
            continue;
        if (a.kind === 'stairs' && y + 0.37 >= ceiling * clamp((x - a.x0) / 6, 0, 1)) continue;
        if (a.kind === 'wheel') {
            const dx = Math.max(0, Math.abs(x - a.x) - r);
            const dy = Math.max(0, a.hub - (y + h), y + 0.06 - a.hub);
            if (dx * dx + dy * dy >= a.radius * a.radius) continue;
        }
        if (!a.solids) return false;
        const low = y + (a.kind === 'hill' ? 0.295 : toe);
        for (const b of a.solids)
            if (low < b[4] && y + h > b[1] && z > b[2] - r && z < b[5] + r &&
                x > b[0] - r && x < b[3] + r) return false;
    }
    return true;
}
// A window is lower than a standing player. Tuck under the lintel only
// after the jump clears an actual sill. Solid posts still block the move.
function passable(w, p, x, z) {
    // Let the player slide along an intact ladder when strafing or coming
    // from behind. Only the climb transfer may cross the rung plane.
    if (p.human && x !== p.x && !p.rungs && p.y + p.height > 0) {
        for (const l of w.rungSets) {
            if (l.gaps || Math.abs(l.x - x) > 1 || Math.abs(z - l.z) > 0.7 || p.y >= l.levels.at(-1) - 0.03) continue;
            const rail = ladderLayout(l);
            if (Math.abs(z - l.z) > rail.rail + 0.12) continue;
            const side = Math.sign(p.x - rail.x);
            if (side && (x - rail.x) * side < Math.min(0.22, Math.abs(p.x - rail.x))) return false;
        }
    }
    if (clear(w, x, z, p.y, 0.34, p.height)) return true;
    if (!p.human || p.height <= 1.18 || p.y < 3 || !clear(w, x, z, p.y, 0.34, 1.18)) return false;
    for (const b of w.bins[cell(x, z)]) {
        if (b.kind !== 'sill' || Math.abs(p.y - (b.y + b.h)) > 0.15) continue;
        if (x <= b.x0 - 0.34 || x >= b.x1 + 0.34 || z <= b.z0 - 0.34 || z >= b.z1 + 0.34) continue;
        if (b.solids && !b.solids.some(s => s[4] === b.y + b.h && x > s[0] - 0.34 &&
            x < s[3] + 0.34 && z > s[2] - 0.34 && z < s[5] + 0.34)) continue;
        p.height = 1.18;
        return true;
    }
    return false;
}

export function sweep(w, p, dx, dz) {
    // Dividing long steps keeps the 120 Hz player and staggered AI on the same collision path.
    const n = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / 0.24));
    for (let i = 0; i < n; i++) {
        const ox = p.x, oz = p.z, x = ox + dx / n, z = oz + dz / n;
        if (passable(w, p, x, p.z)) p.x = x;
        if (passable(w, p, p.x, z)) p.z = z;
        if (w.convoy && !separateConvoy(w, p, clear)) {
            p.x = ox;
            p.z = oz;
        }
        const f = floorAt(w, p.x, p.z, p.y, false, 0.34);
        // A sprint can span several courses before gravity catches up.
        // Follow one descending step only when leaving it with planted feet.
        const stepDown = w.pass && p.vy === 0 && f < p.y - 0.18 && f >= p.y - 0.255 &&
            w.bins[cell(ox, oz)].some(b => b.tread && b.h === p.y &&
                ox >= b.x0 && ox <= b.x1 && oz >= b.z0 && oz <= b.z1);
        if (stepDown || (f >= p.y - 0.18 && f <= p.y + 0.3 && p.vy <= 0)) {
            p.y = f;
            p.vy = 0;
        }
    }
}
// Ray in world units. Returns distance to masonry or cover, bounded by limit.
export function trace(w, x, y, z, dx, dy, dz, limit, impact = null, sight = false, past = null,
    candidates = null, obstruction = 0, hint = null) {
    let reach = limit;
    const open = past ? past.open : w.open;
    const ax = 1 / (dx || 1e-10),
        az = 1 / (dz || 1e-10),
        ay = 1 / (dy || 1e-10);
    if (sight && w.crowns && foliageBlocks(w, x, y, z, ax, ay, az, limit)) return 0;
    const test = (a, x, y, z, ax, ay, az) => {
        if ((a.kind === 'gate' && open) || (a.kind === 'raisedGate' && !open)) return;
        if (past) {
            if (a.bornAt > past.tick || (a.gone && !(a.goneAt > past.tick)) ||
                (a.parent?.gone && !(a.parent.goneAt > past.tick))) return;
            if (w.pass && a === w.pass.door) a = past.door;
        } else if (a.gone || a.parent?.gone) return;
        const l = (a.x0 - x) * ax,
            r = (a.x1 - x) * ax,
            b = (a.z0 - z) * az,
            t = (a.z1 - z) * az;
        let lo = Math.max(0, Math.min(l, r), Math.min(b, t)),
            hi = Math.min(reach, Math.max(l, r), Math.max(b, t));
        if (lo > hi) return;
        const e = (a.y - y) * ay,
            f = (a.y + a.h - y) * ay;
        lo = Math.max(lo, Math.min(e, f));
        hi = Math.min(hi, Math.max(e, f));
        if (lo <= hi && a.kind === 'wheel') {
            const u = x - a.x, v = y - a.hub, speed2 = dx * dx + dy * dy;
            const outside = u * u + v * v - a.radius * a.radius;
            if (speed2 < 1e-14) {
                if (outside > 0) return;
            } else {
                const at = -(u * dx + v * dy), disc = at * at - speed2 * outside;
                if (disc < 0) return;
                lo = Math.max(lo, (at - Math.sqrt(disc)) / speed2);
                hi = Math.min(hi, (at + Math.sqrt(disc)) / speed2);
            }
        }
        if (sight && lo <= hi && a.windows && throughWindow(a, lo, hi, x, y, z, dx, dy, dz)) return;
        if (lo <= hi && a.holes) {
            if (impact) impact.innerAxis = undefined;
            lo = solidEntry(a, lo, hi, x, y, z, dx, dy, dz, impact, past?.tick);
        }
        if (lo <= hi) {
            reach = lo;
            if (impact) {
                impact.box = a.kind === 'wheel' ? a : a.parent || a;
                impact.part = a.serial;
                impact.distance = lo;
                impact.axis =
                    a.holes && impact.innerAxis !== undefined
                        ? impact.innerAxis
                        : lo === Math.min(e, f)
                          ? 1
                          : lo === Math.min(l, r)
                            ? 0
                            : 2;
            }
        }
    };
    if (candidates) {
        for (const a of candidates) test(a, x, y, z, ax, ay, az);
    } else {
        // A previous blocker is only a candidate. Retest this ray against its live cuts.
        const stamp = (w.stamp = (w.stamp || 0) + 1);
        if (hint?.box) {
            const a = hint.box;
            a.stamp = stamp;
            test(a, x, y, z, ax, ay, az);
            if (reach < obstruction) return reach;
            hint.box = null;
        }
        let previous;
        for (let t = 0; t <= reach + 0.75; t += 0.8) {
            const bx = x + dx * t,
                bz = z + dz * t;
            if (Math.abs(bx) > 60 || Math.abs(bz) > 40) break;
            const group = w.bins[cell(bx, bz)];
            if (group === previous) continue;
            previous = group;
            for (const a of group)
                if (a.stamp !== stamp) {
                    a.stamp = stamp;
                    test(a, x, y, z, ax, ay, az);
                    // A blocked sight line needs no nearest hit. Shots still test the full interval.
                    if (reach < obstruction) {
                        if (hint) hint.box = a;
                        return reach;
                    }
                }
        }
    }
    const body = past ? past.convoy : w.convoy;
    if (body) traceConvoy(body, x, y, z, dx, dy, dz, reach, test);
    if (w.tunnel && (y < 0 || y + dy * reach < 0)) {
        for (const slab of w.tunnel.slabs) test(slab, x, y, z, ax, ay, az);
    } else if (w.paving && (y < 0 || y + dy * reach < 0)) {
        // Keep ground contacts independent of wall IDs, including side
        // hits inside a depression and further impacts on its lower floor.
        const enter = y < 0 ? 0 : -y / dy;
        const exit = dy > 0 ? Math.min(reach, -y / dy) : reach;
        reach = Math.min(reach, solidEntry(w.paving, enter, exit, x, y, z, dx, dy, dz, null, past?.tick));
    } else if (dy < 0) reach = Math.min(reach, -y / dy);
    return reach;
}
// Interactions involving physical contact retain the solid distance check
// even when smoke prevents seeing a character at arm's length.
export function withinReach(w, a, b) {
    return lineClear(w, a, b, false);
}
export function visible(w, a, b, hint = null) {
    return lineClear(w, a, b, true, hint);
}

export function focusHeight(b) {
    const h = b.height * (b.height < 1 ? 0.42 : 0.62);
    return b.y + h + (0.62 - h) * treatment(b);
}

function lineClear(w, a, b, sight, hint = null) {
    const dx = b.x - a.x,
        dz = b.z - a.z,
        dy = (b.hp && !a.human ? focusHeight(b) : b.y + b.height * 0.7) - a.y - a.height * 0.9;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 0.001;
    let haze = 0;
    if (sight)
        for (let i = 0; i < w.smoke.length + w.blasts.length; i++) {
            const puff = i < w.smoke.length ? w.smoke[i] : w.blasts[i - w.smoke.length];
            const t = clamp(
                ((puff.x - a.x) * dx + (puff.y - a.y - a.height * 0.9) * dy + (puff.z - a.z) * dz) / (d * d),
                0,
                1,
            );
            const depth = puff.radius ** 2 - (a.x + dx * t - puff.x) ** 2 -
                (a.z + dz * t - puff.z) ** 2 - (a.y + a.height * 0.9 + dy * t - puff.y) ** 2;
            if (depth <= 0) continue;
            if (puff.density === undefined || puff.density >= 1) return false;
            // Accumulate optical depth across overlapping, dissipating clouds.
            const chord = Math.sqrt(depth);
            haze += puff.density * (Math.min(chord, d * t) + Math.min(chord, d * (1 - t)));
            if (haze >= 0.85) return false;
        }
    return trace(w, a.x, a.y + a.height * 0.9, a.z, dx / d, dy / d, dz / d, d, null, sight, null, null, d - 0.02, hint) >= d - 0.02;
}
// Damage replaces a solid list or retires a collider. Keep the last shape
// for each stable wall serial. This also catches new rubble, lost parents
// and several overlapping edits before the same routing pass.
function changedTiles(w, local) {
    const shapes = w.routeShapes ??= [];
    const dirty = local && w.walk ? new Set() : null;
    // The first crater changes clearance only on the tunnel layer.
    if (dirty && w.tunnel && w.routePaved !== !!w.paving)
        for (const { x, z } of w.tunnel.tiles) dirty.add(cell(x, z));
    w.routeLadders = w.ladders;
    w.routeLift = !!w.pass?.lift?.gaps;
    w.routePaved = !!w.paving;
    for (const a of w.walls) {
        const shape = a.gone || a.parent?.gone || (a.kind === 'gate' && w.open) ? null : a.solids || a;
        if (shapes[a.serial] === shape) continue;
        shapes[a.serial] = shape;
        // A first cut makes the outer edges of a hill half-open. Check the
        // full layer if one of those edges passes through a navigation node.
        const box = shape && a.routeDamage && !Number.isInteger(a.x1) && !Number.isInteger(a.z1)
            ? a.routeDamage : a;
        if (a.routeDamage) a.routeDamage = null;
        if (!dirty) continue;
        for (let z = Math.max(-40, Math.ceil(box.z0 - 1)); z <= Math.min(40, box.z1 + 1); z++)
            for (let x = Math.max(-60, Math.ceil(box.x0 - 1)); x <= Math.min(60, box.x1 + 1); x++)
                dirty.add(cell(x, z));
    }
    return dirty;
}

export function rebuild(w, local = false) {
    finishBuild(buildRoutes(w, local));
}

function* buildRoutes(w, local) {
    const ladders = w.routeLadders, oldLift = w.routeLift;
    const dirty = changedTiles(w, local);
    const affected = dirty && new Set();
    // Removing a ladder changes the links between its endpoints even if
    // both surfaces are intact. Reconnect those rows with the damaged tiles.
    if (dirty && ladders !== w.ladders) {
        for (const l of ladders.concat(w.ladders)) {
            const i = cell(l.x, l.z);
            for (let a = i - 1; a <= i + 2; a++) affected.add(a);
        }
    }
    if (dirty && oldLift !== w.routeLift && w.pass?.lift) {
        const l = w.pass.lift;
        affected.add(cell(l.x, l.z));
        affected.add(cell(l.wall, l.z));
    }
    if (dirty && !dirty.size && !affected.size) return;
    const walk = dirty ? w.walk.slice() : new Uint8Array(w.tunnel ? 2 * layer : layer);
    const level = dirty ? w.level.slice() : new Float32Array(walk.length);
    function update(i, y, open) {
        if (dirty && walk[i] === +open && level[i] === Math.fround(y)) return;
        walk[i] = +open;
        level[i] = y;
        // A diagonal can also change when either orthogonal neighbour closes.
        if (affected) for (let j = i - WIDTH; j <= i + WIDTH; j += WIDTH)
            for (let k = j - 1; k <= j + 1; k++) if (k >= 0 && k < walk.length) affected.add(k);
    }
    // Keep the doorway out of public paths even if an explosion forces
    // a rebuild in the middle of its opening animation.
    const shutter = w.pass?.door;
    const threshold = shutter ? cell(shutter.x, shutter.z) : -1;
    function street(i) {
        if (i === threshold) return update(i, 0, false);
        const { x, z } = point(i);
        const y = floorAt(w, x, z, ceiling, true);
        update(i, y, !(w.tunnel && opening(w.tunnel, x, z)) && clear(w, x, z, y, 0.45));
    }
    if (dirty) for (const i of dirty) street(i);
    else for (let i = 0; i < layer; i++) {
        if (i % 192 === 0) yield;
        street(i);
    }
    if (w.tunnel) {
        for (const { x, z } of w.tunnel.tiles) {
            if (dirty && !dirty.has(cell(x, z))) continue;
            if (w.tunnel.ports.some((p) => !p.well && (x - p.x) * p.side >= 4)) continue;
            const y = Math.fround(below(opening(w.tunnel, x, z), x));
            update(layer + cell(x, z), y, clear(w, x, z, y, 0.38));
        }
    }
    if (affected && !affected.size) return;
    if (affected) for (const p of w.tunnel?.ports || []) {
        const top = cell(p.x + p.side * Math.ceil(p.half), p.z);
        const foot = top - p.side + layer;
        if (affected.has(top) || affected.has(foot)) {
            affected.add(top);
            affected.add(foot);
        }
    }
    w.walk = walk;
    w.level = level;
    const previous = w.links;
    // A changed graph needs a fresh identity for the WASM upload and local
    // detours. Share untouched rows, never mutate an older graph's edges.
    const links = w.links = affected ? w.links.slice() : new Array(walk.length);
    function connect(i) {
        const row = links[i] = [];
        if (!walk[i]) return;
        for (const k of [-1, 1, -WIDTH, WIDTH])
            if (walk[i + k] && Math.abs(level[i] - level[i + k]) < (i >= layer ? 0.61 : 0.6)) row.push(i + k);
        for (const a of [-1, 1])
            for (const b of [-WIDTH, WIDTH])
                if (walk[i + a] && walk[i + b] && walk[i + a + b] && Math.abs(level[i] - level[i + a + b]) < 0.45)
                    row.push(i + a + b);
    }
    if (affected) for (const i of affected) connect(i);
    else for (let i = 0; i < walk.length; i++) {
        if (i % 512 === 0) yield;
        connect(i);
    }
    function join(i, j) {
        if (!walk[i] || !walk[j]) return;
        if (!affected || affected.has(i)) links[i].push(j);
        if (!affected || affected.has(j)) links[j].push(i);
    }
    for (const p of w.tunnel?.ports || []) {
        const top = cell(p.x + p.side * Math.ceil(p.half), p.z);
        join(top, top - p.side + layer);
    }
    for (const ladder of w.ladders) {
        const i = cell(ladder.x, ladder.z);
        for (let a = i - 1; a <= i + 1; a++)
            if (Math.abs(level[a] - level[a + 1]) > 2) join(a, a + 1);
    }
    const lift = w.pass?.lift;
    if (lift && !lift.gaps) join(cell(lift.x, lift.z), cell(lift.wall, lift.z));
    if (!affected) w.fields.clear();
    else {
        // A removed shortest-path edge or a new shortcut can change any
        // descendant. Retain a field only if neither is possible anywhere.
        for (const i of affected) {
            const old = previous[i], row = links[i];
            if (row.length === old.length && row.every((v, j) => v === old[j])) continue;
            const lost = old.filter(j => !row.includes(j)), added = row.filter(j => !old.includes(j));
            for (const [goal, costs] of w.fields) {
                if (!walk[goal] || (costs[i] && (lost.some(j => costs[j] === costs[i] + 1) ||
                    added.some(j => !costs[j] || costs[j] > costs[i] + 1)))) w.fields.delete(goal);
            }
        }
        updateRoutes(previous, links, affected);
    }
    if (shutter) {
        // Only two rows change. Give authorised walkers their own shortest
        // paths and cache, without rebuilding the world for each visitor.
        const a = threshold - 1, b = threshold + 1;
        const access = links.slice();
        if (walk[a] && walk[b] && Math.abs(level[a] - level[b]) < 0.6) {
            access[a] = [...links[a], b];
            access[b] = [...links[b], a];
        }
        w.pass.patrol = { walk, level, links: access, maxZ: w.maxZ, fields: new Map(), local: true };
    }
}
// A step down into damaged paving stays on the street navigation layer,
// including the short descent before the actor touches the new surface.
export function onStreet(w, p) {
    return p.y === 0 || (p.y < 0 && p.y >= streetHeight(w, p.x, p.z) &&
        !(w.tunnel && opening(w.tunnel, p.x, p.z)));
}

// The foundry flag sits on a destructible walkway. Follow its actual
// support rather than permanently pinning the capture zone to one storey.
export function flagHeight(w) {
    const [x, z] = w.site.flag;
    return floorAt(w, x, z, ceiling, true);
}
export function atFlag(site, a, height) {
    const [x, z] = site.flag;
    return Math.abs(a.y - height) <= 1 && (a.x - x) ** 2 + (a.z - z) ** 2 < 16;
}

export function nearest(w, x, z, y = 0) {
    const offset = w.tunnel && y < -0.01 && (y < -0.8 || opening(w.tunnel, x, z)) ? layer : 0;
    const i = offset + cell(clamp(x, -58, 58), clamp(z, -37, w.maxZ));
    if (w.walk[i]) return i;
    const column = i % WIDTH;
    for (let r = 1; r < 24; r++)
        for (let d = -r; d <= r; d++) {
            const row = i + d * WIDTH;
            if (row >= offset && row < offset + layer) {
                if (column + r < WIDTH && w.walk[row + r]) return row + r;
                if (column >= r && w.walk[row - r]) return row - r;
            }
            if (column + d < 0 || column + d >= WIDTH) continue;
            const next = i + d + r * WIDTH, prev = i + d - r * WIDTH;
            if (next < offset + layer && w.walk[next]) return next;
            if (prev >= offset && w.walk[prev]) return prev;
        }
    throw Error('Inaccessible position');
}
// Cache shared shortest-path trees. A door change invalidates every tree synchronously.
export function field(w, target) {
    const goal = nearest(w, target.x, target.z, target.y);
    const cached = w.fields.get(goal);
    if (cached) {
        // Keep shared objectives ahead of one-off pursuit targets when full.
        if (w.fields.size >= 64) {
            w.fields.delete(goal);
            w.fields.set(goal, cached);
        }
        return cached;
    }
    const costs = (!w.local && routeField(w.links, goal)) || walkCosts(w, goal);
    if (w.fields.size >= 64) w.fields.delete(w.fields.keys().next().value);
    w.fields.set(goal, costs);
    return costs;
}
export function walkCosts(w, goal) {
    const costs = new Uint16Array(w.walk.length),
        q = new Int32Array(costs.length);
    let at = 0,
        end = 1;
    costs[goal] = 1;
    q[0] = goal;
    while (at < end) {
        const node = q[at++],
            next = costs[node] + 1;
        for (const to of w.links[node])
            if (!costs[to]) {
                costs[to] = next;
                q[end++] = to;
            }
    }
    return costs;
}
export function nextStep(w, p, target, preference) {
    const costs = field(w, target);
    let i = nearest(w, p.x, p.z, p.y);
    if (costs[i] <= 1) return { ...point(i), y: w.level[i] };
    let best = i,
        score = Infinity;
    for (const to of w.links[i]) {
        if (costs[to] >= costs[i] || !costs[to]) continue;
        const next = point(to),
            d = (next.x - p.x) ** 2 + (next.z - p.z) ** 2;
        const penalty = (next.x - target.x) ** 2 + (next.z - target.z) ** 2;
        const value = d + 0.018 * penalty + Math.sin(to + p.id * 3) * 0.14 + (preference ? preference(next) : 0);
        if (value < score) {
            score = value;
            best = to;
        }
    }
    return { ...point(best), y: w.level[best] };
}

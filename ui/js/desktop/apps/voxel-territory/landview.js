import { bulb } from './lamp-damage.js';
import * as T from 'three';
import { snowman } from './snowman.js';
import { streetscape } from './streetview.js';
import { yardView } from './yard-view.js';
import { projectileView } from './projectile-view.js';
import { aftermath } from './aftermath.js';
import { smokeScreens, turbulenceTexture } from './smoke.js';
import { windDrift } from './wind.js';
import { Batch } from './scenery.js';
import { exposedBrick, fracture } from './ruins.js';
import { random } from './maps.js';
import { roofFinish, storey, syncBreaks } from './landscape.js';
import { chimneyMast } from './rooftops.js';
import { ladderLayout } from './rungs.js';

const dark = 0x343b3c,
    beam = 0x67452e,
    brass = 0xe6a13e,
    cream = 0xf4dab3;
export function roofAccess(l, solid, lit) {
    const B = (...v) => solid(...v, 1, l.tag);
    const L = (...v) => lit(...v, 1, l.tag);
    const {
        side,
        wall,
        z,
        exitX,
        levels: [top],
    } = l;
    // Match the two hand positions and the rung spacing of the climbing rig.
    const { x: rail, first, count, pitch, rail: width, returnLength } = ladderLayout(l);
    const paint = 0xffb337;
    for (const k of [-1, 1]) {
        const edge = z + k * width;
        B(rail, top / 2 + 0.47, edge, 0.108, top + 0.94, 0.106, dark);
        for (let h = 0.36; h < top; h += 1.6) {
            B((wall + rail) / 2, h, edge, Math.abs(rail - wall), 0.108, 0.11, dark);
            B(rail + side * 0.018, h, edge, 0.14, 0.16, 0.145, brass);
        }
        // Return grips and painted sleeves stand out from either approach.
        const post = exitX;
        B((post + rail) / 2, top + 0.94, edge, returnLength + 0.11, 0.11, 0.106, paint);
        B(post, top + 0.49, edge, 0.114, 0.94, 0.114, dark);
        B(post, top + 0.125, edge, 0.27, 0.12, 0.21, brass);
        for (const h of [1.32, top + 0.64]) B(rail, h, edge, 0.129, 0.54, 0.128, paint);
        for (const h of [1.12, top + 0.8]) bulb(L(rail, h, edge, 0.132, 0.072, 0.131, 0xffdb81));
    }
    for (let i = 0; i < count; i++) {
        const h = first + i * pitch;
        B(rail, h, z, 0.1, 0.068, 0.94, h < 1.6 || h > top - 0.8 ? paint : 0xc2b599);
    }
    B((wall + exitX) / 2, top + 0.107, z, 1.31, 0.072, 1.09, dark);
    for (let i = 0; i < 5; i++) B(exitX + side * i * 0.24, top + 0.15, z, 0.113, 0.025, 0.98, i % 2 ? 0x686865 : paint);
}

// Drift lips and patches of shale follow only the exposed edge of a course.
// The tops stay within a few centimetres of the walkable snow.
function driftEdges(a, slopes, B, rnd) {
    const buried = (x, z) => slopes.some(b => b !== a && b.h >= a.h &&
        x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);
    for (const sign of [-1, 1]) for (const side of [0, 1]) {
        const span = side ? a.d : a.w;
        const ox = side ? sign : 0, oz = side ? 0 : sign;
        for (let u = -span / 2; u < span / 2;) {
            const length = Math.min(span / 2 - u, 0.34 + rnd() * 1.18);
            const mid = u + length / 2;
            u += length;
            const x = a.x + (side ? ox * a.w / 2 : mid), z = a.z + (side ? mid : oz * a.d / 2);
            if (length < 0.08 || buried(x + ox * 0.04, z + oz * 0.04)) continue;
            const vein = Math.sin(x * 0.84 + z * 0.49) + Math.cos(z * 0.73 - a.h * 1.8);
            const rock = vein > 1.05 && rnd() < 0.83;
            const depth = 0.14 + 0.37 * rnd(), height = 0.088 + 0.145 * rnd();
            const y = a.h + 0.009 + 0.035 * rnd();
            B(x, y - height / 2, z, side ? depth : length, height, side ? length : depth,
                rock ? 0x57616a : 0xd7e3ed, 0.88 + rnd() * 0.18);
            if (rock || rnd() < 0.33) {
                const h = 0.03 + rnd() * 0.044;
                B(x - ox * 0.04, y + h / 2, z - oz * 0.04, side ? depth : length * 0.65,
                    h, side ? length * 0.65 : depth, 0xe7f0f3, 0.92 + rnd() * 0.11);
            }
        }
    }
}

export function highGround(w, scene, mat, light, lamps, field = null, history = {}, noise = turbulenceTexture()) {
    const land = new Batch(field, w.carving),
        lit = new Batch(null, w.carving),
        rand = random(746 + w.index);
    const B = (...v) => land.box(...v);
    const L = (...v) => {
        land.field?.emission?.(...v);
        return lit.box(...v);
    };
    const snow = w.site.mood === 'snow',
        sand = w.index < 3;
    const coping = snow ? 0xe3ecf1 : sand ? 0xd4b288 : 0x9c9081;
    const greens = [0x72804c, 0xd5a66d, 0xbd954e, 0x69763f, 0x78764c, 0xe3ecf1, 0xd8e6ec];
    const grass = greens[w.index];
    const plaster = sand ? 0xd5a37b : w.index === 4 ? 0x9d6451 : 0xb8aa98;
    const shutters = sand ? 0x355d6a : 0x445848;
    const solid = (a, color) => B(a.x, a.y + a.h / 2, a.z, a.w, a.h, a.d, color);
    for (const a of w.walls) {
        if (a.kind === 'landing') {
            land.frame = w.frames[a.member];
            solid(a, beam);
            const n = Math.ceil(a.w / 0.36);
            for (let j = 0; j < n; j++)
                B(
                    a.x0 + ((j + 0.5) * a.w) / n,
                    a.y + a.h + 0.008,
                    a.z,
                    a.w / n - 0.012,
                    0.019,
                    a.d,
                    0xa27d59,
                    0.84 + 0.22 * rand(),
                );
        }
        if (a.kind !== 'hill') continue;
        land.frame = null;
        // A course owns its surface, edge stones and tufts. The same cut
        // must not take a bite out of the neighbouring course or structure.
        const tread = (x, y, z, w, h, d, color, shade) => B(x, y, z, w, h, d, color, shade, a.serial);
        if (a.course) {
            // Tight seams on the cut snow courses. Do not expand adjacent
            // slices into one another or scatter tufts inside the bores.
            const road = a.course < 0.2;
            const shade = road ? 0xb7c9d6 : 0x99aebe;
            tread(a.x, a.h - a.course * 0.66, a.z, a.w, a.course * 0.68, a.d, shade, 0.91 + rand() * 0.12);
            tread(a.x, a.h - a.course * 0.16, a.z, a.w, a.course * 0.32, a.d, grass, 0.95 + rand() * 0.07);
            if (!road) driftEdges(a, w.slopes, tread, rand);
            continue;
        }
        tread(a.x, a.h - 0.154, a.z, a.w, 0.238, a.d, sand ? 0x9f754d : 0x786653);
        tread(a.x, a.h - 0.044, a.z, a.w + 0.017, 0.087, a.d + 0.017, grass, 0.88 + rand() * 0.16);
        // Keep the tread clear. Fine tufts and stone chips break up long terrace edges.
        for (const sign of [-1, 1])
            for (const axis of [0, 1]) {
                for (let j = 0; j < a.w * 2; j++) {
                    const v = rand() - 0.5;
                    const x = a.x + (axis ? sign * (a.w / 2 - 0.09 - rand() * 0.13) : v * a.w);
                    const z = a.z + (axis ? v * a.d : sign * (a.d / 2 - 0.09 - rand() * 0.13));
                    const h = 0.025 + rand() * 0.125;
                    tread(
                        x,
                        a.h + h / 2,
                        z,
                        0.05 + rand() * 0.18,
                        h,
                        0.06 + rand() * 0.18,
                        rand() < 0.25 ? coping : grass,
                        0.6 + 0.65 * rand(),
                    );
                }
            }
    }
    for (const s of w.structures) {
        land.frame = lit.frame = w.frames[s.frame];
        const { x, z, w: width, d: depth, tower, lift, levels } = s;
        const top = levels.at(-1),
            roof = top + storey;
        for (const b of s.parts) {
            if (b.kind === 'panel') continue;
            solid(b, b.kind === 'pillar' ? beam : b.kind === 'rail' ? 0x826145 : plaster);
        }
        // Brass rungs, an amber header at each landing and continuous handrails.
        const ladder = ladderLayout(lift);
        for (const k of [-1, 1]) {
            B(ladder.x, (top + 1) / 2, lift.z + k * ladder.rail, 0.105, top + 1, 0.106, dark, 1, lift.tag);
            for (let h = 0.3; h < top + 0.6; h += 1.24) B(lift.x + 0.56, h, lift.z + k * 0.48, 0.23, 0.09, 0.13, brass, 1, lift.tag);
        }
        for (let i = 0; i < ladder.count; i++)
            B(ladder.x, ladder.first + i * ladder.pitch, lift.z, 0.105, 0.072, 1, brass, 1, lift.tag);
        for (const h of [0, ...levels]) {
            bulb(L(lift.x + 0.464, h + 0.83, lift.z, 0.12, 0.064, 0.88, 0xffcb71, 1, lift.tag));
            if (!tower) {
                B(x, h + 2.94, z, 0.75, 0.115, 0.48, dark);
                bulb(L(x, h + 2.855, z, 0.54, 0.106, 0.29, 0xffcf81), [x, h + 2.58, z], lamps);
                // A stripe per storey, visible on the inside return.
                for (let i = 0; i < Math.round(h / storey); i++)
                    B(lift.x + 0.83, h + 0.28 + i * 0.15, lift.z, 0.16, 0.089, 0.51, brass);
            }
        }
        // The belfry shares the shaft, landing planks and ladder hardware.
        if (s === w.cathedral?.tower) continue;
        for (const axis of [0, 1])
            for (const side of [-1, 1]) {
                const length = axis ? depth : width;
                function face(u, h, v, a, b, c, color, glow = false) {
                    const off = side * ((axis ? width : depth) / 2 + v);
                    (glow ? L : B)(x + (axis ? off : u), h, z + (axis ? u : off), axis ? c : a, b, axis ? a : c, color);
                }
                if (tower) {
                    face(0, top - 0.24, -0.1, length + 0.2, 0.18, 0.33, dark);
                    face(0, top + 0.7, 0, length + 0.18, 0.083, 0.29, brass);
                    for (const k of [-1, 1]) {
                        face(k * 1.94, 0.34, -0.16, 0.52, 0.67, 0.5, coping);
                        face(k * 1.94, top + 0.31, -0.16, 0.29, 0.88, 0.29, beam);
                        for (let i = 1; i <= 3; i++) face(k * 1.94, i * 2.08, -0.16, 0.35, 0.17, 0.35, dark);
                    }
                    for (let j = 0; j < 12; j++) face(-1.925 + j * 0.35, top + 0.35, 0.1, 0.036, 0.65, 0.025, beam);
                    // Stepped X braces in the upper frame leave headroom underneath.
                    for (let j = 0; j < 19; j++)
                        for (const k of [-1, 1])
                            face((j - 9) * 0.198, 5.51 + k * (j - 9) * 0.266, -0.15, 0.235, 0.414, 0.16, 0x785039);
                    continue;
                }
                face(0, roof, 0.055, length + 0.77, 0.24, 0.68, coping);
                face(0, roof - 0.23, 0.07, length + 0.65, 0.18, 0.51, beam);
                const gap = axis && side === s.roof.side ? 1.68 : 0;
                const shift = (-s.roof.end * gap) / 2;
                face(shift, roof + 0.27, 0, length + 0.27 - gap, 0.36, 0.34, plaster);
                face(shift, roof + 0.49, 0.035, length + 0.36 - gap, 0.108, 0.48, coping);
                face(0, 2.7, 0.18, 3.54, 0.18, 0.31, beam);
                for (const k of [-1, 1]) {
                    face(k * 1.55, 1.3, 0.15, 0.159, 2.6, 0.24, beam);
                    face(k * (length / 2 - 0.16), roof / 2, 0.12, 0.42, roof, 0.256, beam);
                    for (let j = 0; j < roof; j++)
                        face(k * (length / 2 - 0.16), j + 0.24, 0.192, 0.51, 0.28, 0.16, coping);
                }
                face(0, 2.55, 0.29, 0.42, 0.13, 0.245, 0xffcf84, true);
                // Removable panels occupy the negative half on X-facing walls.
                exposedBrick(face, (length + 3) / 4, 1.22, 0.91, 374 + axis * 16 + side + w.index);
                for (const h of levels) {
                    face(0, h - 0.065, 0.08, length + 0.55, 0.145, 0.49, beam);
                    face(0, h + 0.075, 0.126, length + 0.54, 0.077, 0.32, coping);
                    face(0, h + 0.16, -0.218, length, 0.18, 0.06, beam);
                    for (const sign of [-1, 1]) {
                        const u = sign * length * 0.22,
                            open = length * 0.32;
                        face(u, h + 0.878, 0.12, open + 0.47, 0.125, 0.55, coping);
                        face(u, h + 2.53, 0.1, open + 0.32, 0.114, 0.4, beam);
                        for (const k of [-1, 1]) {
                            face(u + k * (open / 2 + 0.027), h + 1.69, 0, 0.086, 1.65, 0.495, beam);
                            const sw = Math.min(0.415, 0.053 * length);
                            const loc = u + k * (open / 2 + 0.056 + sw / 2);
                            face(loc, h + 1.713, 0.253, sw, 1.47, 0.112, shutters);
                            for (let n = 0; n < 6; n++)
                                face(loc, h + 1.1 + n * 0.24, 0.31, sw + 0.01, 0.065, 0.044, 0x293d3d);
                        }
                    }
                }
            }
        if (tower) {
            B(x - 1.94, top + 1.2, z - 1.94, 0.09, 2.45, 0.09, dark);
            B(x - 1.94, top + 2.45, z - 1.94, 0.29, 0.084, 0.29, dark);
            bulb(L(x - 1.94, top + 2.59, z - 1.94, 0.19, 0.215, 0.19, 0xffb755), [x - 1.94, top + 2.58, z - 1.94], lamps);
            B(x - 1.94, top + 2.72, z - 1.94, 0.26, 0.061, 0.26, dark);
        } else {
            roofAccess(s.roof, B, L);
            const c = s.chimney;
            chimneyMast(B, c, roof, s === w.structures[0]);
            B(c.x, roof + 0.65, c.z, c.w, 1.3, c.d, 0x945440);
            B(c.x, roof + 1.32, c.z, 0.98, 0.17, 0.82, dark);
            // Weathered roof panels, flashing and two recessed drains. The
            // entire walking surface stays level all the way to the ladder.
            const cols = Math.ceil(width / 1.85),
                rows = Math.ceil(depth / 2.5);
            const dw = width / cols,
                dd = depth / rows;
            const tile = snow ? 0xd9e1eb : sand && w.index !== 0 ? 0xc1976a : 0x727274;
            const wear = random(Math.round(9235 + x * 48 + z));
            for (let u = 0; u < cols; u++)
                for (let v = 0; v < rows; v++)
                    B(
                        x + (u + 0.5 - cols / 2) * dw,
                        roofFinish - 0.045,
                        z + (v + 0.5 - rows / 2) * dd,
                        dw - 0.018,
                        0.09,
                        dd - 0.018,
                        tile,
                        0.76 + wear() * 0.24,
                    );
            B(c.x, roof + 0.145, c.z, 1.14, 0.135, 1.03, dark);
            for (const k of [-1, 1]) {
                B(c.x + k * 0.21, roof + 1.51, c.z, 0.29, 0.26, 0.32, 0x855140);
                B(c.x + k * 0.21, roof + 1.65, c.z, 0.35, 0.08, 0.36, beam);
                B(c.x + k * 0.21, roof + 1.695, c.z, 0.23, 0.02, 0.23, 0x282222);
                const dx = x + k * s.roof.side * (width / 2 - 0.66),
                    dz = z - k * s.roof.end * (depth / 2 - 0.64);
                B(dx, roofFinish + 0.013, dz, 0.52, 0.028, 0.48, dark);
                for (let j = -2; j <= 2; j++) B(dx + j * 0.09, roofFinish + 0.037, dz, 0.036, 0.025, 0.42, 0x808689);
            }
        }
    }
    land.finish(scene, mat);
    lit.finish(scene, light, false);
    // Mutable street geometry must not leave a baked shadow after it breaks.
    land.frame = lit.frame = null;
    land.field = null;
    for (const hut of w.yards) yardView(hut, snow, land);
    for (const obj of w.street) if (obj.sections && !obj.wood) streetscape(obj, w.index, land, lit);
    land.finish(scene, mat);
    lit.finish(scene, light, false);
    const barriers = w.fragile.map((a) => {
        land.frame = w.frames[a.member];
        const intact = new T.Group(),
            rubble = new T.Group();
        scene.add(intact, rubble);
        if (a.decor?.model === 'snowman') {
            snowman(a, B, false);
            land.finish(intact, mat);
            snowman(a, B, true);
            land.finish(rubble, mat, false);
            return { intact, rubble, a };
        }
        // Both models share one cut log, but the rubble must never act
        // as a hidden anchor for the intact object's boards or straps.
        land.footing = a.kind === 'crate' ? a : null;
        if (a.kind === 'prop') streetscape(a.decor, w.index, land, lit);
        else if (a.kind === 'crate') {
            for (const sign of [-1, 1]) {
                const x = a.x + sign * 0.6;
                const wood = sign > 0 ? 0x97643e : 0x885631;
                const edge = [0, 0.16, 0.33, 0.51, 0.68, 0.92, 1.16, 1.4];
                for (let j = 1; j < edge.length; j++) {
                    const y = (edge[j] + edge[j - 1]) / 2;
                    // Splintered planks sit just beneath the break planes.
                    const split = j % 2 === 0 ? 0.062 : 0;
                    B(
                        x,
                        y - split / 2,
                        a.z,
                        1.174,
                        edge[j] - edge[j - 1] - split - 0.009,
                        1.508,
                        wood,
                        0.78 + (j % 4) * 0.098,
                    );
                    if (split) {
                        B(x, edge[j] - 0.061, a.z, 1.17, 0.02, 1.5, 0x321f18);
                        for (let k = -3; k <= 3; k++) {
                            const snag = Math.sin(k * 77 + j * 41 + x);
                            const h = 0.036 + snag * 0.014;
                            B(
                                x,
                                edge[j] - 0.052 + h / 2,
                                a.z + k * 0.215,
                                1.17,
                                h,
                                0.204,
                                0xad7442,
                                0.82 + snag * 0.21,
                            );
                            B(x + snag * 0.32, edge[j] - 0.052 + h, a.z + k * 0.215, 0.41, 0.003, 0.017, 0x6f3c24);
                        }
                    }
                    for (const k of [-1, 1]) {
                        B(x, edge[j] - 0.005, a.z + k * 0.736, 1.15, 0.01, 0.024, 0x392215);
                        B(
                            x + 0.16 * Math.sin(j * 41),
                            y + 0.024,
                            a.z + k * 0.756,
                            0.14 + (j % 4) * 0.085,
                            0.015,
                            0.006,
                            0x754427,
                        );
                    }
                }
                for (let k = -2; k <= 2; k++) B(x, 1.44, a.z + k * 0.306, 1.178, 0.08, 0.299, wood, 1 + k * 0.07);
                for (const k of [-1, 1]) {
                    B(x + k * 0.46, 0.75, a.z, 0.117, 1.5, 1.59, 0xbb8652);
                    B(x, 0.102, a.z + k * 0.771, 1.172, 0.15, 0.062, 0x61422a);
                    B(x + k * 0.375, 0.748, a.z, 0.037, 1.496, 1.562, 0x53504a);
                    for (const side of [-1, 1])
                        for (const y of [0.105, 0.65, 1.315])
                            B(x + side * 0.46, y, a.z + k * 0.799, 0.037, 0.041, 0.018, 0x524637);
                    for (const side of [-1, 1]) {
                        const u = x + side * 0.11;
                        B(u, 0.99, a.z + k * 0.756, 0.042, 0.201, 0.012, 0xe7d0a6);
                        for (let j = 0; j < 3; j++)
                            B(u, 1.037 + j * 0.031, a.z + k * 0.758, 0.153 - 0.052 * j, 0.032, 0.011, 0xd4be9a);
                    }
                }
            }
        } else {
            solid(a, 0x8c5141);
            const n = Math.ceil(a.d / 0.49);
            for (let j = 0; j < 10; j++)
                for (let k = 0; k < n; k++) {
                    const v = ((j % 2 ? 0.28 : 0.0) * a.d) / n;
                    B(
                        a.x,
                        0.131 + j * 0.263,
                        a.z0 + ((k + 0.5) * a.d) / n + v * 0.5,
                        a.w + 0.025,
                        0.239,
                        (a.d - 0.12) / n - v * 0.16,
                        0xb5684a,
                        0.76 + 0.45 * rand(),
                    );
                }
            for (const k of [-1, 1])
                for (let j = 0; j < 3; j++)
                    B(a.x + k * 0.232, 0.48 + j * 0.19, a.z + j * 0.12, 0.063, 0.17, 0.158, cream);
        }
        land.finish(intact, mat);
        land.footing = {};
        B(a.x, 0.014, a.z, a.w + 0.44, 0.03, a.d + 0.33, 0x443832);
        for (let i = 0; i < 32; i++) {
            const h = 0.035 + 0.17 * rand();
            B(
                a.x + (rand() - 0.5) * (a.w + 0.6),
                h / 2,
                a.z + (rand() - 0.5) * (a.d + 0.37),
                rand() * 0.32 + 0.06,
                h,
                rand() * 0.31 + 0.07,
                a.kind === 'panel' ? 0xaa614b : a.fuel ? 0x473b37 : 0x805136,
                0.6 + rand() * 0.58,
            );
        }
        if (a.kind === 'crate' || a.fuel) {
            for (let j = 0; j < 14; j++) {
                const x = a.x + Math.sin(j * 1.86) * a.w * 0.45;
                const z = a.z + Math.cos(j * 5.3) * a.d * 0.51;
                const h = 0.048 + (j % 4) * 0.043;
                const plank = 0.23 + (j % 6) * (a.fuel ? 0.035 : 0.117);
                B(
                    x,
                    h,
                    z,
                    j % 3 ? 0.113 : plank,
                    0.074,
                    j % 3 ? plank : 0.083,
                    a.fuel ? (j % 3 ? 0x483534 : 0x772d20) : j % 4 ? 0x39271f : 0x956039,
                );
                B(x, h + 0.04, z, 0.112, 0.018, 0.081, 0x231e1c);
            }
        }
        if (a.kind === 'panel') fracture(a, B);
        land.finish(rubble, mat, false);
        land.footing = null;
        return { intact, rubble, a };
    });
    const fx = effects(scene, w, !!field, history, noise);
    return (s, t, events, menu, reduced = false, camera) => {
        w.animateTrees?.(t, reduced);
        syncBreaks(w, menu ? [] : s.broken);
        for (const { intact, rubble, a } of barriers) {
            intact.visible = !a.gone;
            rubble.visible = a.gone && !w.frames[a.member]?.gone;
        }
        fx(s, t, events, menu, reduced, camera);
    };
}

function effects(scene, w, ultra, history, field) {
    const geometry = new T.BoxGeometry();
    function pool(limit, lit = false) {
        const mesh = new T.InstancedMesh(
            geometry,
            lit ? new T.MeshBasicMaterial() : new T.MeshLambertMaterial(),
            limit,
        );
        mesh.frustumCulled = false;
        mesh.count = 0;
        scene.add(mesh);
        return mesh;
    }
    const solid = pool(1200),
        lights = pool(1024, true),
        smoke = smokeScreens(scene, w.site, ultra, field),
        drift = windDrift(w, scene, field, ultra);
    const dummy = new T.Object3D(),
        color = new T.Color(),
        groups = [solid, lights];
    function voxel(group, x, y, z, w, h, d, c, rotation = 0) {
        if (group.count >= group.instanceMatrix.count) return;
        if (rotation === 0) dummy.matrix.makeScale(w, h, d).setPosition(x, y, z);
        else {
            dummy.position.set(x, y, z);
            dummy.scale.set(w, h, d);
            dummy.rotation.set(rotation, rotation * 2, rotation * 0.32);
            dummy.updateMatrix();
        }
        group.setMatrixAt(group.count, dummy.matrix);
        group.setColorAt(group.count++, color.set(c));
    }
    // Folded cloth keeps a readable silhouette from a high or side camera.
    // The local scan outline never gets a pole or team colours.
    function pennant(x, y, z, own, t, reduced) {
        const color = own ? 0x25d7ac : 0xfa4334;
        const phase = reduced ? 0 : t * 3.6 + x + z;
        voxel(solid, x, y + 0.34, z, 0.027, 0.79, 0.027, 0x383832);
        voxel(lights, x, y + 0.747, z, 0.036, 0.035, 0.036, 0xe2d6ae);
        for (let i = 0; i < 7; i++) {
            const ripple = 0.023 * Math.sin(phase - i * 0.89);
            const px = x - 0.032 - i * 0.048,
                py = y + 0.592 - 0.002 * i + ripple * 0.4,
                pz = z + 0.026 * i + ripple;
            const height = 0.209 - (own ? 0.013 : 0.006) * i;
            voxel(lights, px, py, pz, 0.049, height, 0.048, i === 1 ? 0xffefcf : color);
            voxel(solid, px, py - height * 0.5, pz, 0.05, 0.019, 0.049, own ? 0x205d54 : 0x85251c);
        }
    }
    const flight = projectileView(pool);
    const battle = aftermath(scene, w, pool, voxel, solid, lights, ultra, history, field);
    return (s, t, events, menu, reduced = false, camera) => {
        if (camera) drift(t, camera, reduced);
        for (const g of groups) g.count = 0;
        flight(s, t, events, menu, reduced);
        if (!menu) {
            if (s.placement) {
                const { x, y, z, ready } = s.placement;
                const ink = ready ? 0x66efbd : 0xff6146;
                for (let dx of [-1, 1])
                    for (let dz of [-1, 1]) {
                        voxel(lights, x + 0.21 * dx, y - 0.067, z + 0.154 * dz, 0.022, 0.021, 0.134, ink);
                        voxel(lights, x + 0.154 * dx, y - 0.067, z + 0.21 * dz, 0.134, 0.021, 0.022, ink);
                    }
            }
            for (const m of s.devices) {
                const { x, y, z } = m;
                const c = m.local ? 0xffce65 : m.team === s.team ? 0x71e0c2 : 0xff744e;
                if (m.kind === 'mine') {
                    if (!m.local) {
                        voxel(solid, x, y - 0.051, z, 0.38, 0.1, 0.38, 0x505038);
                        voxel(solid, x, y + 0.012, z, 0.28, 0.05, 0.28, 0x837754);
                    }
                    for (const k of [-1, 1]) {
                        voxel(lights, x + k * 0.193, y, z, 0.022, 0.03, 0.398, c);
                        voxel(lights, x, y, z + k * 0.193, 0.398, 0.03, 0.022, c);
                    }
                    if (!m.local) pennant(x + 0.14, y, z, m.team === s.team, t, reduced);
                } else if (m.kind === 'support') {
                    for (let i = 0; i < 7; i++)
                        voxel(lights, x + 0.2 * Math.sin(i + t * 2), y + i * 0.34, z, 0.15, 0.29, 0.15, 0xf38847);
                } else {
                    voxel(solid, x, y, z, 0.49, 0.21, 0.33, beam);
                    for (const k of [-1, 1]) voxel(solid, x + 0.15 * k, y, z, 0.045, 0.23, 0.36, dark);
                    voxel(lights, x, y + 0.129, z, 0.091, 0.042, 0.087, Math.sin(t * 12) > 0 ? c : 0xffbf57);
                }
            }
            // A depth-tested ground marker shares the worker's preview.
            if (s.arc) {
                const { x, y, z } = s.arc;
                for (let i = 0; i < 24; i++) {
                    const angle = (i * Math.PI) / 12;
                    const size = i % 6 === 0 ? 0.19 : 0.088;
                    voxel(
                        lights,
                        x + 0.82 * Math.cos(angle),
                        y + 0.025,
                        z + 0.82 * Math.sin(angle),
                        size,
                        0.049,
                        size,
                        0xffcb61,
                    );
                }
            }
            for (const m of s.shells) {
                if (m.kind === 'launcher') continue;
                const high = m.kind === 'mortar';
                voxel(lights, m.x, m.y, m.z, 0.175, 0.175, 0.175, high ? 0xffd69c : 0x87845f);
                if (high) voxel(solid, m.x, m.y + 0.04, m.z, 0.135, 0.274, 0.14, 0x535540, t * 6);
            }
        }
        smoke(menu ? [] : s.smoke, t, reduced);
        battle(s, t, events, menu, reduced);
        for (const g of groups) {
            g.instanceMatrix.needsUpdate = true;
            if (g.instanceColor) g.instanceColor.needsUpdate = true;
        }
    };
}

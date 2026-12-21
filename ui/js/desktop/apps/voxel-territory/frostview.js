import { bulb } from './lamp-damage.js';
import * as T from 'three';
import { track } from './convoy.js';
import { random, arena } from './maps.js';
import { bores, crosscut, east, west, vessels, treadHeight, saddle, rampart, gateX } from './frostpass.js';
import { roofAccess } from './landview.js';
import { streetscape } from './streetview.js';

const snow = 0xe9f3f6, ice = 0xa2becb, shale = 0x4a5562, basalt = 0x313d4b;
const steel = 0x40525c, dark = 0x202c35, red = 0xa83422, yellow = 0xeaa339, lamp = 0xffce73;
const both = [-1, 1];

function ridgeTrail(pass, B, L) {
    const rnd = random(8727);
    roofAccess(pass.lift, B, L);
    for (const b of pass.banks) {
        B(b.x, b.h / 2, b.z, b.w, b.h, b.d, shale, 0.74 + 0.33 * rnd());
        B(b.x, b.h - 0.11, b.z, b.w + 0.06, 0.25, b.d + 0.15, snow);
        for (let j = 0; j < 4; j++)
            B(b.x + rnd() * 1.5 - 0.75, b.h - 0.5 - rnd() * 1.7, b.z, 0.45 + rnd(),
                0.14 + rnd() * 0.19, b.d + rnd() * 0.2, j === 0 ? ice : basalt);
    }
    for (const [i, b] of pass.trail.entries()) {
        const base = b.x > east ? 0 : saddle.lip - 0.13;
        if (b.h > base + 0.13)
            B(b.x, (base + b.h - 0.13) / 2, b.z, b.w, b.h - 0.13 - base, b.d, shale, 0.8 + 0.3 * rnd());
        B(b.x, b.h - 0.065, b.z, b.w, 0.13, b.d, snow, 0.94 + rnd() * 0.07);
        const drift = 0.31 * Math.sin(i * 0.29);
        B(b.x, b.h + 0.003, b.z + drift, b.w, 0.01, 1.24 + rnd() * 0.28, 0xc1d2db, 0.96 + rnd() * 0.08);
        if (i > 3 && rnd() < 0.77) {
            const z = b.z + drift + (i % 2 ? 0.15 : -0.15);
            B(b.x + 0.04, b.h + 0.011, z, 0.17, 0.012, 0.12, ice);
            B(b.x - 0.12, b.h + 0.011, z, 0.085, 0.012, 0.1, ice);
        }
        // Survey poles alternate sides and remain readable against the snow.
        if (i % 9 === 4) {
            const z = b.z + (i % 2 ? 1 : -1) * 1.16;
            B(b.x, b.h + 0.57, z, 0.095, 1.16, 0.095, dark);
            for (let j = 0; j < 4; j++) B(b.x, b.h + 0.68 + j * 0.17, z, 0.103, 0.17, 0.103, j % 2 ? red : snow);
        }
    }
}

function wallWalk(pass, B) {
    const r = rampart;
    const deck = pass.balcony;
    B(deck.x, deck.y + deck.h / 2, deck.z, deck.w, deck.h, deck.d, steel);
    for (let i = 0; i < 11; i++) {
        const z = deck.z0 + (i + 0.5) * deck.d / 11;
        B(deck.x, r.height + 0.005, z, deck.w, 0.016, deck.d / 11 - 0.014, i % 2 ? 0x757c7a : 0x737875);
    }
    for (const z of [deck.z0 + 0.31, deck.z, deck.z1 - 0.31]) {
        B(deck.x, deck.y - 0.11, z, deck.w, 0.22, 0.18, dark);
        for (let i = 0; i < 9; i++)
            B(deck.x0 + 0.12 + i * 0.24, deck.y - 1.74 + i * 0.18, z, 0.28, 0.29, 0.15, steel);
    }
    for (const [i, b] of pass.stairs.entries()) {
        const platform = i === pass.stairs.length - 1;
        B(b.x, (b.h - 0.16) / 2, b.z, b.w, b.h - 0.16, b.d, 0x585f60, 0.92 + 0.04 * (i % 3));
        B(b.x, b.h - 0.08, b.z, b.w, 0.16, b.d, 0x999e9b);
        if (platform) {
            for (let z = r.z + 0.5; z + 0.5 <= r.end; z++)
                B(b.x, b.h + 0.005, z, b.w - 0.06, 0.016, 0.97, 0x777e7a, 0.96 + 0.04 * (Math.round(z) & 1));
            continue;
        }
        B(b.x1 - 0.035, b.h + 0.004, b.z, 0.07, 0.014, b.d, i % 4 === 3 ? yellow : ice);
        B(b.x, b.h + 0.016, b.z0 + 0.24, b.w, 0.04, 0.45, snow);
        B(b.x, b.h + 0.82, b.z1 - 0.08, b.w, 0.09, 0.09, steel);
        B(b.x1, b.h + 0.7, b.z1 - 0.08, 0.09, 0.27, 0.09, steel);
        if (i % 3 === 0) B(b.x, b.h + 0.41, b.z1 - 0.08, 0.09, 0.82, 0.09, dark);
    }
    for (const b of pass.rails) {
        const along = b.d > b.w, count = Math.ceil(Math.max(b.d, b.w) / 1.75);
        B(b.x, b.y + 0.26, b.z, b.w, 0.52, b.d, steel);
        B(b.x, b.y + 0.81, b.z, b.w, 0.08, b.d, dark);
        B(b.x, b.y + 0.867, b.z, b.w, 0.034, b.d, snow);
        for (let j = 0; j <= count; j++) {
            const u = j / count - 0.5;
            B(b.x + (along ? 0 : b.w * u), b.y + 0.42, b.z + (along ? b.d * u : 0), 0.13, 0.84, 0.13, steel);
        }
    }
}

// High alpine rock with wind-scoured faces and overhanging layers of snow.
// Keep the lower eight metres aligned with the two bored passages.
export function passScenery(w, B, L, lamps, rock) {
    const rnd = random(3207);
    for (const a of w.pass.stone) B(a.x, a.y + a.h / 2, a.z, a.w, a.h, a.d, basalt);
    for (let i = 0; i < 53; i++) {
        const z = i * 1.6 - 41.6;
        if (Math.abs(z - saddle.z) < saddle.half) continue;
        const top = 14 + Math.cos(z * 0.21) * 3.2 + 5.2 * Math.abs(Math.sin(z * 0.32)) + rnd() * 2.4;
        for (let layer = 0; layer < 9; layer++) {
            const h = (top - 8) / 9;
            const y = 8 + h * (layer + 0.5);
            const lean = Math.sin(i * 0.74) * layer * 0.19;
            const width = 21 - layer * 2 + rnd() * 1.6;
            rock(crosscut + lean, y, z, width, h + 0.06, 1.72, layer > 4 + rnd() * 3 ? snow : shale, 0.83 + rnd() * 0.35);
            rock(crosscut + lean, y + h / 2, z, width + 0.1, 0.24, 1.76, snow, 0.88 + rnd() * 0.14);
        }
        for (const side of both) {
            const x = side < 0 ? west : east;
            const opening = bores.find(b => Math.abs(z - b.z) < b.width / 2 + 1.5);
            if (opening) continue;
            for (let j = 0; j < 9; j++) {
                const d = 0.16 + rnd() * 0.46;
                rock(x, 0.45 + j * 0.89, z, d + 0.22, 0.94, 1.68, j > 6 ? ice : shale, 0.7 + rnd() * 0.57);
                if (rnd() < 0.64) rock(x, 0.83 + j * 0.89, z, d + 0.36, 0.12, 1.67, snow);
            }
            // Snow banks against the foot of the rock.
            for (let k = 0; k < 4; k++)
                rock(x, 0.13 + k * 0.26, z, (4 - k) * 0.46 + rnd() * 0.25, 0.28, 1.65, snow);
        }
    }
    ridgeTrail(w.pass, B, L);
    wallWalk(w.pass, B);
    for (const a of w.pass.crags) {
        B(a.x, a.h / 2 - 0.06, a.z, a.w, a.h - 0.12, a.d, shale, 0.76 + rnd() * 0.32);
        B(a.x, a.h - 0.17, a.z, a.w + 0.012, 0.1, a.d + 0.012, basalt);
        B(a.x, a.h - 0.06, a.z, a.w + 0.044, 0.12, a.d + 0.044, snow);
    }
    // Every lining section and lamp follows the same course as the road.
    const block = B, glow = L;
    for (const bore of bores) {
        const { z, width, height } = bore;
        const half = width / 2;
        const B = (x, y, ...rest) => block(x, y + treadHeight(x), ...rest);
        const L = (x, y, ...rest) => glow(x, y + treadHeight(x), ...rest);
        for (const side of both) {
            const x = side < 0 ? west : east;
            for (const s of both) {
                B(x, height / 2, z + s * (half + 0.57), 1.34, height, 1.16, 0x83898a);
                B(x, 0.61, z + s * (half + 0.57), 1.59, 1.22, 1.24, 0x565e61);
                for (let j = 0; j < 6; j++)
                    B(x + side * 0.69, 1.39 + j * 0.22, z + s * (half + 0.33), 0.13, 0.22, 0.45, j % 2 ? dark : yellow);
            }
            B(x, height + 0.7, z, 1.57, 1.4, width + 2.57, 0x808689);
            B(x, height + 1.5, z, 1.88, 0.29, width + 2.83, snow);
            B(x + side * 0.82, height + 0.75, z, 0.15, 0.86, 2.25, steel);
            for (const s of both) {
                B(x + side * 0.93, height + 0.75, z + s * 0.49, 0.09, 0.47, 0.36, dark);
                bulb(L(x + side * 1.01, height + 0.75, z + s * 0.49, 0.12, 0.26, 0.22, 0xff9928));
            }
            for (let j = 0; j < width * 3; j++) {
                const l = 0.08 + rnd() ** 3 * 0.54;
                B(x + side * 0.88, height + 1.38 - l / 2, z - half + j / 3, 0.095, l, 0.101, ice);
            }
        }
        for (let x = west + 0.5; x < east; x++) {
            for (const s of both) {
                const cut = Math.abs(x - crosscut) < 2 && (z === -4 ? s > 0 : s < 0);
                const wall = z + s * half;
                const band = (x - west - 0.5) % 4 === 0;
                for (let j = 0; j < 7; j++) {
                    if (cut && j * height / 7 < 3.2) continue;
                    B(x, (j + 0.5) * height / 7, wall, 0.989, height / 7 - 0.018, 0.072,
                        j === 1 ? 0x925c37 : j === 0 ? steel : 0x717875, 0.86 + rnd() * 0.22);
                }
                if (!cut && band) {
                    B(x, height / 2, wall, 0.38, height, 0.48, steel);
                    B(x, height - 0.31, wall - s * 0.26, 0.38, 0.62, 0.63, steel);
                    B(x, height - 0.1, z, 0.38, 0.2, width, dark);
                }
                B(x, height - 0.25, wall - s * 0.76, 1, 0.115, 0.14, 0x984e35);
                if (!cut) B(x, 0.1, wall - s * 0.16, 1, 0.2, 0.31, shale);
            }
            if ((x - west - 1.5) % 5 === 0) {
                B(x, height - 0.14, z, 0.59, 0.24, 1.32, dark);
                bulb(L(x, height - 0.305, z, 0.43, 0.13, 1.18, lamp), [x, treadHeight(x) + height - 0.65, z], lamps);
            }
        }
    }
    for (const z of [3, 9]) {
        bulb(L(crosscut, treadHeight(crosscut) + 3.04, z, 0.89, 0.18, 0.24, lamp), [crosscut, treadHeight(crosscut) + 2.8, z], lamps);
    }
    // Paired recessed tread marks and staggered lumps of compacted snow.
    for (const [,,,path] of w.site.route) {
        if (!path) continue;
        for (let i = 1; i < path.length; i++) {
            const [x, z] = path[i - 1], [u, v] = path[i];
            const len = Math.hypot(u - x, v - z);
            for (let d = 0; d < len; d += 0.28) {
                const px = x + d * (u - x) / len, pz = z + d * (v - z) / len;
                for (const sign of both) {
                    const a = px - sign * 1.12 * (v - z) / len, b = pz + sign * 1.12 * (u - x) / len;
                    const base = treadHeight(a);
                    B(a, base + 0.009, b, 0.4, 0.016, 0.61, 0x828684, 0.72 + rnd() * 0.39);
                    B(a, base + 0.022, b, 0.114, 0.015, 0.54, 0x535356, 0.9 + rnd() * 0.25);
                    if (rnd() < 0.45) B(a, base + 0.035, b + sign * 0.39, 0.28, 0.082, 0.15, snow);
                }
            }
        }
    }
    for (const a of w.pass.walls) {
        const along = a.x !== gateX && a.w > a.d, size = along ? a.w : a.d;
        const segment = (u, y, width, h, depth, c, tint = 1) =>
            B(a.x + (along ? u : 0), y, a.z + (along ? 0 : u), along ? width : depth, h, along ? depth : width, c, tint);
        const low = a.h < 6.6;
        const height = low ? 6.1 : 6.6;
        segment(0, height / 2, size, height, 1.58, 0x596369);
        const count = Math.ceil(size / 3.6), span = size / count;
        for (let i = 0; i < count; i++) {
            const pos = (i + 0.5) * span - size / 2;
            const course = low ? 1.22 : 1.28;
            for (let j = 0; j < 5; j++) segment(pos, (j + 0.5) * course, span - 0.025, course - 0.02, 1.61,
                j ? 0x8c9491 : 0x545e5d, 0.84 + rnd() * 0.16);
            if (low) continue;
            segment(pos, 3.2, 0.38, 6.4, 2.01, 0x667376);
            segment(pos, 7.12, 0.084, 1.19, 0.079, steel);
        }
        if (low) {
            segment(0, 6.18, size, 0.18, 1.64, steel);
            segment(0, 6.31, size, 0.08, 1.69, snow);
            continue;
        }
        segment(0, 6.52, size, 0.25, 1.98, steel);
        segment(0, 6.7, size, 0.15, 2.08, snow);
        // Keep the firing slit along the inner walk free of wire.
        if (along || a.x !== gateX || a.z > 0)
            for (const h of [6.97, 7.28, 7.58]) segment(0, h, size, 0.037, 0.039, dark);
    }
    const door = w.pass.door;
    const { x, z, d, h } = door;
    B(x, (h + 6.6) / 2, z, 1.6, 6.6 - h, d, 0x646e6e);
    B(x, h + 0.15, z, 1.92, 0.3, d + 0.48, steel);
    B(x, 6.52, z, 1.98, 0.25, d, steel);
    B(x, 6.7, z, 2.08, 0.15, d, snow);
    for (const side of both) {
        const rail = z + side * (d / 2 + 0.1);
        B(x, h / 2, rail, 1.82, h, 0.2, steel);
        B(x, h / 2, rail, 0.45, h, 0.29, dark);
        const face = x + side * 0.95;
        B(face, h + 0.41, z, 0.34, 0.26, 0.72, dark);
        B(face, h + 0.58, z, 0.55, 0.08, 0.94, snow);
        bulb(L(face + side * 0.18, h + 0.41, z, 0.09, 0.14, 0.54, lamp), [face + side * 0.5, h, z], lamps);
    }
    const [gx, gz] = w.site.gate;
    for (const s of both) {
        B(gx, 3.5, gz + s * 5.12, 2.45, 7, 1.24, 0x637277);
        B(gx, 7.09, gz + s * 5.12, 2.64, 0.18, 1.42, snow);
        B(gx - 1.33, 5.14, gz + s * 5.12, 0.39, 0.85, 0.76, dark);
        bulb(L(gx - 1.55, 5.16, gz + s * 5.12, 0.2, 0.49, 0.48, lamp), [gx - 1.97, 5, gz + s * 5.12], lamps);
    }
    B(gx, 6.93, gz, 2.24, 0.66, 10.1, steel);
    B(gx, 7.31, gz, 2.42, 0.16, 10, snow);
}

export function depotDoor(g) {
    for (const side of both) {
        g.box(0, 3.3, side * 2.25, 1.42, 6.6, 4.49, steel);
        for (let j = 0; j < 14; j++) {
            const z = side * (0.17 + j * 0.321);
            g.box(0, 3.3, z, 1.5, 6.33, 0.29, j % 2 ? 0x526266 : 0x47535a);
            g.box(0, 1.67, z, 1.61, 0.52, 0.323, j % 4 < 2 ? dark : yellow);
            for (const k of both) g.box(0, 3.62 + k * j * 0.144, z, 1.57, 0.36, 0.33, dark);
        }
        for (const y of [0.26, 2.07, 5.68, 6.36]) g.box(0, y, side * 2.25, 1.6, 0.22, 4.5, 0x293d44);
        g.box(0, 3.36, 0.11 * side, 1.65, 6.52, 0.21, dark);
        g.box(0, 3.45, 0.42 * side, 1.69, 1.15, 0.53, red);
    }
}

function storage(Batch, root, mat, light) {
    const group = new T.Group(), steelwork = new Batch(), glow = new Batch(), remains = new Batch();
    group.name = 'Frostpass reservoirs';
    root.add(group);
    const B = (...v) => steelwork.box(...v);
    for (const [i, [x, z]] of vessels.entries()) {
        // Horizontal courses are strips across the cylinder, including the
        // physical silhouette at each end. The rings sit proud of the shell.
        for (let j = -4; j <= 4; j++) {
            const width = Math.sqrt(1 - (j / 4.65) ** 2) * 5.2;
            const v = z + j * 0.565;
            B(x, 3.36, v, width, 6.66, 0.566, 0x555f60, 1 - j * 0.026);
            for (const y of [0.26, 1.72, 3.2, 4.67, 6.36])
                B(x, y, v, width + 0.14, 0.12, 0.588, y === 4.67 ? yellow : dark);
            B(x, 5.55, v, width + 0.024, 0.73, 0.578, red);
            B(x, 6.72, v, width + 0.08, 0.17, 0.599, snow);
            remains.box(x, 0.128, v, width, 0.24, 0.59, dark);
            for (const side of both) {
                const h = 0.17 + Math.abs(Math.sin(j * 7.12 + side * 0.85)) * 0.95;
                remains.box(x + side * width * 0.48, h / 2, v, 0.16, h, 0.54, basalt);
            }
        }
        // Tall painted tank numbers, inspection ladder and breather cap.
        const glyph = i ? [7, 1, 7, 4, 7] : [2, 6, 2, 2, 7];
        for (const [row, bits] of glyph.entries()) for (let col = 0; col < 3; col++)
            if (bits & (4 >> col)) B(x - 2.64, 4.24 - row * 0.164, z + (col - 1) * 0.155, 0.048, 0.168, 0.158, snow);
        for (const k of both) B(x + 2.68, 3.78, z + k * 0.4, 0.083, 7.56, 0.08, dark);
        for (let k = 0; k < 21; k++) B(x + 2.69, 0.24 + k * 0.32, z, 0.079, 0.058, 0.89, steel);
        B(x, 7.04, z, 0.76, 0.6, 0.76, steel);
        B(x, 7.42, z, 0.97, 0.15, 0.97, dark);
        glow.box(x, 7.57, z, 0.22, 0.19, 0.22, 0xff4430);
        B(x - 1.64, 7.23, z, 0.47, 1.35, 0.47, steel);
        B(x - 1.64, 7.98, z, 0.64, 0.22, 0.63, red);
    }
    const mid = (vessels[0][1] + vessels[1][1]) / 2;
    const pipe = vessels[0][0] - 1.64;
    B(pipe, 8.19, mid, 0.49, 0.49, 8.5, steel);
    B(pipe, 8.48, mid, 0.51, 0.092, 8.55, snow);
    for (let k = 0; k < 9; k++) B(pipe, 8.18, k, 0.61, 0.62, 0.109, dark);
    B(pipe, 4.1, mid, 0.32, 8.2, 0.32, red);
    for (let k = 0; k < 4; k++) B(pipe, 1 + k * 1.8, mid, 0.47, 0.12, 0.47, steel);
    for (let k = 0; k < 14; k++)
        B(pipe - 1.47, 0.047, mid + (k - 6.5) * 0.218, 2.55, 0.084, 0.105, dark);
    steelwork.finish(group, mat);
    glow.finish(group, light, false);
    remains.finish(root, mat);
    return group;
}

// A closed belt per side. Positive travel runs back along the ground and
// forward over the wheels. Both straights meet the end arcs tangentially.
function runningTracks(moving) {
    const { half, gauge } = track, radius = 0.435, arc = Math.PI * radius, straight = 2 * half;
    const loop = 2 * (straight + arc), count = 46;
    const links = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), count * 4);
    links.name = 'Track links';
    links.castShadow = links.receiveShadow = true;
    // The local bounds are identical throughout the cycle.
    links.boundingSphere = new T.Sphere(new T.Vector3(0, 0.53, 0), 3.2);
    const link = new T.Object3D();
    const pin = new T.Color(0x92938c);
    for (let i = 0; i < count * 2; i++) {
        links.setColorAt(2 * i, new T.Color(i % 2 ? 0x383c3b : 0x49504e));
        links.setColorAt(2 * i + 1, pin);
    }
    moving.add(links);
    let last, turn;
    return (vehicle, reduced) => {
        const distance = reduced ? 0 : vehicle.odometer ?? vehicle.travel ?? 0;
        const yaw = reduced ? 0 : vehicle.yaw || 0;
        if (last === distance && turn === yaw) return;
        last = distance;
        turn = yaw;
        let index = 0;
        for (const side of both) for (let i = 0; i < count; i++) {
            const s = (loop + i * loop / count + distance - side * yaw * gauge) % loop;
            const top = s >= straight + arc;
            const d = top ? s - straight - arc : s;
            const sign = top ? -1 : 1;
            const angle = Math.max(0, d - straight) / radius;
            const x = sign * (half - Math.min(straight, d) - Math.sin(angle) * radius);
            const y = 0.53 - sign * Math.cos(angle) * radius;
            link.rotation.z = -angle;
            link.position.set(x, y, side * gauge);
            link.scale.set(0.221, 0.152, track.width);
            link.updateMatrix();
            links.setMatrixAt(index++, link.matrix);
            link.position.z += side * 0.295;
            link.scale.set(0.112, 0.077, 0.048);
            link.updateMatrix();
            links.setMatrixAt(index++, link.matrix);
        }
        links.instanceMatrix.needsUpdate = true;
    };
}

function slidingDoor(root, Batch, mat, { x, z, w, h, d }) {
    const leaf = new T.Group(), panel = new Batch();
    leaf.position.set(x, 0, z);
    panel.box(0, h / 2, 0, w, h, d, 0x384843);
    for (let j = -5; j <= 5; j++) panel.box(0, h / 2, j * 0.202, w + 0.054, h - 0.06, 0.044, 0x506057);
    for (const y of [0.23, 1.33, h - 0.16]) {
        panel.box(0, y, 0, 0.36, 0.23, d, dark);
        for (const sign of both)
            for (const u of [0.48, 1.06]) panel.box(0, y, u * sign, 0.392, 0.063, 0.063, 0x818b80);
    }
    for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++)
        panel.box(0, 0.15 + j * 0.053, -1.11 + i * 0.4 + j * 0.05, 0.37, 0.053, 0.19, yellow);
    for (const s of both) {
        for (const y of [0.99, 1.17]) panel.box(s * 0.209, y, s * 0.69, 0.14, 0.066, 0.069, steel);
        panel.box(s * 0.276, 1.08, s * 0.69, 0.065, 0.24, 0.068, 0x978258);
    }
    panel.finish(leaf, mat);
    root.add(leaf);
    return leaf;
}

export function passMachinery(w, root, moving, Batch, mat, light) {
    const leaf = slidingDoor(root, Batch, mat, w.pass.door);
    const tanks = storage(Batch, root, mat, light);
    const machine = new Batch(), lampBatch = new Batch();
    streetscape({ x: 0, z: 0, turn: 0, sign: 1, model: 'tank', i: 1, moving: true }, w.index, machine, lampBatch);
    const lights = new T.Group(), treads = runningTracks(moving), shot = new T.Group();
    moving.name = 'Frostpass escort';
    moving.add(lights, shot);
    for (const side of both) {
        machine.box(-1.85, 1.06, side * 1.482, 0.94, 0.13, 0.054, 0xe7dca8);
        machine.box(-1.94, 1.06, side * 1.485, 0.18, 0.24, 0.062, red);
        machine.box(-2.51, 0.89, side * 0.67, 0.28, 0.2, 0.25, dark);
        lampBatch.box(-2.66, 0.885, side * 0.67, 0.08, 0.14, 0.16, 0xff3d0c);
    }
    machine.finish(moving, mat);
    lampBatch.finish(lights, light, false);
    const tracer = new Batch();
    tracer.box(0, 0, 0, 0.94, 0.162, 0.16, 0xffac2a);
    tracer.box(0.38, 0, 0, 0.31, 0.22, 0.22, 0xfff3cc);
    tracer.finish(shot, light, false);
    const flash = new T.PointLight(0xff9d27, 0, 12, 1.4);
    shot.add(flash);
    const exhaust = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial({
        color: 0x353c44, transparent: true, opacity: 0.32, depthWrite: false,
    }), 22);
    exhaust.frustumCulled = false;
    moving.add(exhaust);
    const temp = new T.Object3D();
    const fragments = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshLambertMaterial(), 81);
    const randomPiece = random(9716);
    const pieces = Array.from({ length: fragments.count }, (_, i) => {
        const row = Math.floor(i / 9), col = i % 9 - 4;
        fragments.setColorAt(i, new T.Color(row === 2 ? (col % 2 ? yellow : dark) : i % 3 ? steel : dark));
        const y = 0.46 + row * 0.69, vy = 0.4 + randomPiece() * 4.7;
        const impact = (vy + Math.sqrt(vy * vy + 32 * (y - 0.11))) / 16;
        return { y, vy, col, impact, vx: 1 + randomPiece() * 4.7,
            vz: (col < 0 ? -1 : 1) * (1.7 + randomPiece() * 2.4) };
    });
    fragments.frustumCulled = false;
    root.add(fragments);
    return (s, t, reduced) => {
        const o = s.objective;
        leaf.position.y = w.pass.door.y = s.shutter ?? 0;
        leaf.visible = leaf.position.y < w.pass.door.h;
        tanks.visible = !o.blown;
        for (const part of w.pass.tanks) part.gone = !!o.blown;
        const vehicle = o.parked || o;
        const age = t - vehicle.fired;
        fragments.visible = !!o.parked;
        if (fragments.visible) {
            const [gx, gz] = w.site.gate;
            for (const [i, p] of pieces.entries()) {
                const elapsed = reduced ? p.impact : Math.min(p.impact, Math.max(0, age - 0.24));
                const f = elapsed / p.impact;
                temp.position.set(gx + elapsed * p.vx, p.y + elapsed * (p.vy - 8 * elapsed),
                    gz + p.col + p.vz * elapsed);
                temp.rotation.set(Math.PI * 1.5 * f, f * i, Math.sin(Math.PI * f) * 2);
                temp.scale.set(0.19, 0.6 - 0.31 * f, 0.77 - 0.59 * f);
                temp.updateMatrix();
                fragments.setMatrixAt(i, temp.matrix);
            }
            fragments.instanceMatrix.needsUpdate = true;
        }
        lights.visible = !vehicle.broken;
        treads(vehicle, reduced);
        shot.visible = !reduced && age >= 0 && age < 0.24;
        if (shot.visible) {
            shot.position.set(3.21 + age * 12.6, 1.91, 0);
            flash.intensity = 27 + 118 * Math.exp(-age * 24);
        }
        exhaust.visible = !arena(s.mode) && (vehicle.broken || vehicle.moving);
        if (!exhaust.visible) return;
        const broken = vehicle.broken;
        for (let j = 0; j < exhaust.count; j++) {
            const f = (j / exhaust.count + (reduced ? 0 : t * (broken ? 0.46 : 0.87))) % 1;
            const size = (broken ? 0.84 : 0.27) * Math.sin(2.84 * f);
            temp.position.set((broken ? -1.65 : -2.72) - f * (broken ? 0.65 : 1.54),
                (broken ? 1.57 : 0.93) + f * (broken ? 3.1 : 0.83), Math.sin(j * 17.76) * f * 0.56 + 0.6);
            temp.scale.setScalar(size);
            temp.rotation.set(f, j, f * j);
            temp.updateMatrix();
            exhaust.setMatrixAt(j, temp.matrix);
        }
        exhaust.instanceMatrix.needsUpdate = true;
    };
}

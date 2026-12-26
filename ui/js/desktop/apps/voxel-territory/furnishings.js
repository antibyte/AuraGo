import { bulb } from './lamp-damage.js';
import { random } from './maps.js';
import { household, wallDetails, machine, cabinet, dispensary } from './interior.js';
import { civilian } from './civilian.js';

// All pieces use the same local axes as their solid volumes in rooms.js.
// Small details join the existing cuttable batches, without per-object meshes.
const brass = 0xd79c4f,
    metal = 0x3c3935,
    dark = 0x432a20,
    walnut = 0x805034,
    honey = 0xb77843,
    ivory = 0xffe6ae,
    paper = 0xede0ba;
const bindings = [0x964635, 0x4c705f, 0xb18648, 0x384554, 0xa57a58, 0x744147, 0xa19c65];
const fabrics = [0x476965, 0x99533c, 0x717343, 0x49667a, 0x994238, 0x387369];

function facing(item, floor, batch, mountHeight) {
    const { x, z, axis, face } = item;
    // One anchor inside the masonry for every part of a hanging fixture.
    // Nearby cabinets, trim and the dangling fabric cannot support the hooks.
    const mount = mountHeight === undefined ? undefined :
        [x - (axis ? face * 0.1 : 0), floor + mountHeight, z - (axis ? 0 : face * 0.1)];
    return (u, y, v, w, h, d, color, shade) =>
        batch(
            x + (axis ? v * face : u),
            floor + y,
            z + (axis ? u : v * face),
            axis ? d : w,
            h,
            axis ? w : d,
            color,
            shade,
            undefined,
            mount,
        );
}

function writingDesk(B, L, wood, cloth, job) {
    B(0, 0.745, 0, 1.68, 0.09, 0.74, wood);
    B(0, 0.612, 0.15, 0.85, 0.135, 0.29, walnut);
    B(0, 0.6, 0.31, 0.135, 0.031, 0.04, brass);
    for (const k of [-1, 1]) {
        const u = k * 0.608;
        B(u, 0.35, 0, 0.37, 0.7, 0.64, dark);
        for (let j = 0; j < 3; j++) {
            const y = 0.151 + j * 0.217;
            B(u, y, 0.321, 0.332, 0.19, 0.048, wood, 0.77 + 0.09 * j);
            B(u, y + 0.018, 0.354, 0.122, 0.034, 0.023, brass);
        }
    }
    // Blotter, loose letters, an ink bottle and a stepped green glass desk lamp.
    B(0, 0.798, 0.049, 0.83, 0.016, 0.47, 0x334940);
    if (job) machine(B, job === 1);
    else {
        for (let i = 0; i < 3; i++)
            B(0.137 - i * 0.1, 0.811 + i * 0.008, 0.085 - 0.036 * i, 0.281, 0.008, 0.346, i === 1 ? 0xbba47a : paper);
        for (let i = 0; i < 4; i++) B(-0.066, 0.832, -0.07 + 0.029 * i, 0.18 - (i % 3) * 0.02, 0.004, 0.009, 0x8c7661);
        B(-0.346, 0.854, -0.105, 0.091, 0.1, 0.088, 0x192d35);
        B(-0.346, 0.916, -0.105, 0.055, 0.025, 0.055, brass);
    }
    for (let k = 0; k < 3; k++) {
        B(0.55 + k * 0.025, 0.827 + k * 0.073, 0, 0.294, 0.071, 0.4, k === 1 ? cloth : dark);
        B(0.55 + k * 0.025, 0.827 + k * 0.073, 0.199, 0.264, 0.043, 0.015, paper);
    }
    B(-0.575, 0.815, -0.134, 0.24, 0.052, 0.167, brass);
    B(-0.575, 1.005, -0.134, 0.033, 0.36, 0.033, brass);
    B(-0.575, 1.178, -0.067, 0.047, 0.04, 0.147, brass);
    B(-0.575, 1.208, 0.037, 0.293, 0.058, 0.12, 0x46956b, 1.3);
    B(-0.575, 1.152, 0.037, 0.348, 0.078, 0.178, 0x286650, 1.4);
    bulb(L(-0.575, 1.105, 0.037, 0.318, 0.028, 0.145, 0xffd489));
}

function bookcase(B, wood, rnd) {
    B(0, 1.06, -0.17, 0.88, 2.12, 0.048, 0x39251d);
    for (const k of [-1, 1]) B(k * 0.409, 1.06, 0, 0.062, 2.12, 0.39, wood);
    for (let i = 0; i <= 5; i++) {
        const y = 0.047 + i * 0.408;
        B(0, y, 0, i === 5 ? 0.944 : 0.778, 0.061, 0.397, i === 5 ? honey : wood);
        if (i === 5) continue;
        let x = -0.364;
        const gap = rnd() * 0.14;
        for (let j = 0; j < 8; j++) {
            const h = 0.182 + rnd() * 0.151,
                w = 0.05 + rnd() * 0.069;
            if (j === 3) x += gap;
            if (x + w > 0.374) break;
            const v = rnd() * 0.067;
            B(x + w * 0.5, y + 0.031 + h * 0.5, v, w, h, 0.233, bindings[Math.floor(rnd() * bindings.length)]);
            if (j % 2 === 0) B(x + w * 0.5, y + h - 0.042, v + 0.118, w * 0.82, 0.034, 0.009, brass);
            x += w + 0.006;
        }
    }
}

function sideboard(B, L, wood) {
    B(0, 0.411, 0, 1.43, 0.788, 0.484, wood);
    const stand = B(0, 0.806, 0, 1.48, 0.068, 0.54, honey);
    for (const k of [-1, 1]) {
        B(0.343 * k, 0.421, 0.245, 0.657, 0.617, 0.036, dark);
        B(0.343 * k, 0.421, 0.264, 0.547, 0.51, 0.024, wood);
        B(0.083 * k, 0.486, 0.277, 0.055, 0.057, 0.05, brass);
    }
    // Valve radio, woven grille, tuning scale and a small potted plant.
    const body = B(-0.234, 1.026, -0.008, 0.678, 0.372, 0.273, 0x5c3122);
    const parts = [body, B(-0.234, 1.235, -0.008, 0.605, 0.048, 0.263, walnut),
        B(-0.234, 1.076, 0.137, 0.563, 0.216, 0.024, 0xcaa776)];
    for (let i = -3; i <= 3; i++) parts.push(B(-0.234 + i * 0.076, 1.076, 0.154, 0.028, 0.215, 0.02, walnut));
    const dial = L(-0.234, 0.914, 0.133, 0.275, 0.048, 0.014, 0xffbc53);
    parts.push(dial);
    for (const k of [-1, 1]) parts.push(B(-0.234 + k * 0.244, 0.914, 0.15, 0.058, 0.063, 0.051, metal));
    // Both batches share one world-space source, including the luminous dial.
    if (Array.isArray(body)) {
        const radio = { x: (body[0] + body[3]) / 2, y: (body[1] + body[4]) / 2,
            z: (body[2] + body[5]) / 2, key: body.slice(0, 6).join(',') };
        for (const part of parts) if (Array.isArray(part)) part.radio = radio;
        if (Array.isArray(dial)) dial.dial = true;
        stand.radio = radio;
        stand.radioStand = true;
    }
    B(0.46, 0.939, 0, 0.186, 0.202, 0.19, 0xac5d38);
    B(0.46, 1.04, 0, 0.231, 0.048, 0.229, 0xd68b55);
    for (let i = 0; i < 8; i++) {
        const h = 0.153 + (i % 3) * 0.064;
        B(
            0.46 + 0.134 * Math.sin(i * 2.4),
            1.057 + h / 2,
            0.108 * Math.cos(i * 2.4),
            0.093,
            h,
            0.107,
            i % 2 ? 0x627438 : 0x91a243,
        );
    }
}

function seating(B, kind, wood, cloth) {
    if (kind === 'chair') {
        for (const i of [-1, 1]) for (const k of [-1, 1]) B(0.19 * i, 0.21, k * 0.201, 0.066, 0.42, 0.065, wood);
        B(0, 0.45, 0, 0.46, 0.064, 0.48, wood);
        for (const k of [-1, 1]) B(k * 0.19, 0.691, 0.2, 0.055, 0.442, 0.061, wood);
        for (const y of [0.715, 0.852]) B(0, y, 0.204, 0.45, 0.105, 0.056, wood);
    } else if (kind === 'settee') {
        B(0, 0.192, 0, 1.94, 0.29, 0.77, cloth, 0.73);
        for (const k of [-1, 1]) {
            B(k * 0.88, 0.485, 0, 0.181, 0.346, 0.763, cloth);
            B(k * 0.88, 0.665, 0, 0.197, 0.033, 0.755, wood);
            B(k * 0.791, 0.083, 0.32, 0.113, 0.165, 0.112, dark);
        }
        for (let i = -1; i < 2; i++) {
            B(i * 0.526, 0.404, 0.092, 0.518, 0.135, 0.581, cloth, 1.16);
            B(i * 0.526, 0.594, -0.29, 0.519, 0.542, 0.197, cloth);
            for (const k of [-1, 1]) B(i * 0.526 + k * 0.123, 0.664, -0.19, 0.033, 0.034, 0.015, dark);
        }
        B(-0.57, 0.593, 0, 0.374, 0.245, 0.23, 0xdda749);
        B(0.57, 0.614, -0.031, 0.321, 0.286, 0.194, paper);
    } else if (kind === 'cot') {
        B(0, 0.32, 0, 2.08, 0.18, 0.94, wood);
        for (const k of [-1, 1]) {
            for (const j of [-1, 1]) B(k * 0.996, 0.322, j * 0.425, 0.092, 0.645, 0.09, wood);
            B(k * 1.001, 0.537, 0, 0.075, k < 0 ? 0.461 : 0.147, 0.86, wood);
        }
        B(0, 0.478, 0, 1.932, 0.161, 0.893, 0xddcba4);
        B(-0.715, 0.62, 0, 0.364, 0.14, 0.661, ivory);
        B(0.311, 0.575, 0, 1.272, 0.073, 0.904, cloth);
        B(0.311, 0.469, 0.461, 1.273, 0.253, 0.036, cloth);
        for (const u of [-0.183, -0.123, 0.816]) {
            B(u, 0.615, 0, 0.027, 0.01, 0.919, paper);
            B(u, 0.468, 0.482, 0.027, 0.252, 0.01, paper);
        }
    } else {
        B(0, 0.224, 0, 1.025, 0.448, 0.582, 0x705038);
        B(0, 0.504, 0, 1.04, 0.112, 0.6, wood);
        for (const k of [-1, 1]) {
            B(k * 0.326, 0.282, 0, 0.071, 0.564, 0.608, dark);
            B(k * 0.326, 0.404, 0.321, 0.083, 0.109, 0.036, brass);
        }
        B(0, 0.337, 0.3, 0.185, 0.043, 0.058, dark);
    }
}

function carpet(B, cloth) {
    B(0, 0.017, 1.032, 2.78, 0.026, 1.74, cloth, 0.72);
    for (const k of [-1, 1]) {
        B(0, 0.032, 1.032 + k * 0.754, 2.568, 0.007, 0.041, 0xd7ac69);
        B(1.26 * k, 0.032, 1.032, 0.043, 0.007, 1.49, 0xd7ac69);
        for (let j = -4; j <= 4; j++) {
            B(1.419 * k, 0.014, 1.032 + j * 0.18, 0.06, 0.011, 0.1, paper);
            B(0.261 * j, 0.032, 1.032 + k * 0.602, 0.113, 0.007, 0.092, 0xb47d4b);
        }
    }
    for (let j = -2; j <= 2; j++)
        for (let k = -1; k <= 1; k++)
            B(0.432 * j + k * 0.103, 0.032, 1.032, 0.105, 0.007, k ? 0.194 : 0.44, j % 2 ? dark : 0xd49d64);
}

export function furnishings(world, solid, lit, selectBlock) {
    for (const room of world.rooms) {
        const { y, seed, pieces, prints, block } = room;
        const base = world.homes.includes(block) ? y : 0.033;
        const detailed = !room.floor || room.floor === 2;
        selectBlock?.(block);
        const rnd = random(seed * 2147 + 441);
        const wood = [0x996038, 0x905837, 0x714734, 0xa9774c][seed % 4];
        const cloth = fabrics[(seed + Math.floor(seed / 5)) % fabrics.length];
        for (const piece of pieces) {
            const B = facing(piece, y, solid);
            if (piece === pieces[0]) carpet(facing(piece, base, solid), fabrics[(seed + 2) % fabrics.length]);
            if (piece.kind === 'desk') writingDesk(B, facing(piece, y, lit), wood, cloth, detailed ? 1 + (seed % 2) : 0);
            else if (piece.kind === 'sideboard' && detailed && seed % 3) dispensary(B, wood, seed);
            else if (piece.kind === 'shelves' && detailed && seed % 3 !== 2) cabinet(B, wood, seed);
            else if (piece.kind === 'sideboard') sideboard(B, facing(piece, y, lit), wood);
            else if (piece.kind === 'shelves') bookcase(B, wood, rnd);
            else seating(B, piece.kind, wood, cloth);
        }
        if (detailed) household(room, world, facing, solid, base);
        wallDetails(room, world, facing, solid);
        civilian(world.index, room, facing(pieces[0], base, solid));
        for (const print of prints) {
            if (!print.painting) continue;
            const B = facing(print, print.y, solid, 0);
            const { w, h } = print;
            B(0, 0, -0.037, w + 0.135, h + 0.135, 0.065, dark);
            for (const k of [-1, 1]) {
                B(0, k * (h / 2 + 0.021), 0.002, w + 0.084, 0.043, 0.041, brass);
                B(k * (w / 2 + 0.021), 0, 0.002, 0.043, h, 0.041, brass);
            }
        }
    }
}

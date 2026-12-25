import { wallMount } from './rooms.js';

// The same furniture volumes serve different households. Thin fittings and
// personal belongings inherit their room's collapse and surface cuts.
const oak = 0x925439, walnut = 0x50342b, brass = 0xc49953, ink = 0x292a30;
const ivory = 0xe7d6b1, cloth = [0x823c2b, 0x345753, 0x39435c, 0xad7e42, 0xa39a7f];
const glass = [0x35534a, 0x824930, 0x487876, 0xced1af];

export function machine(B, sewing) {
    B(0, 0.824, 0, 0.655, 0.061, 0.387, walnut);
    if (sewing) {
        B(-0.174, 0.862, 0.049, 0.278, 0.024, 0.39, cloth[0]);
        B(-0.174, 0.804, 0.308, 0.278, 0.026, 0.15, cloth[0]);
        B(-0.174, 0.69, 0.377, 0.278, 0.246, 0.023, cloth[0]);
        B(0.155, 0.964, -0.02, 0.109, 0.258, 0.144, ink);
        B(-0.037, 1.095, -0.02, 0.467, 0.102, 0.122, ink);
        B(-0.222, 1.017, -0.02, 0.103, 0.12, 0.137, ink);
        B(-0.222, 0.912, -0.02, 0.013, 0.092, 0.012, brass);
        B(0.259, 1.068, -0.02, 0.06, 0.243, 0.201, walnut);
        B(0.258, 1.062, -0.02, 0.065, 0.167, 0.216, brass);
        B(0.011, 1.099, 0.045, 0.222, 0.012, 0.014, brass);
        B(0.071, 1.19, -0.02, 0.064, 0.09, 0.058, ivory);
    } else {
        for (let j = 0; j < 3; j++) {
            const y = 0.874 + j * 0.039, z = 0.139 - j * 0.083;
            B(0, y, z, 0.536, 0.084, 0.091, ink);
            for (let k = -4; k <= 4; k++)
                B(k * 0.054 + (j % 2) * 0.027, y + 0.05, z, 0.037, 0.027, 0.041, ivory);
        }
        B(0, 1.026, -0.109, 0.58, 0.156, 0.132, ink);
        B(0, 1.174, -0.128, 0.325, 0.204, 0.014, ivory);
        for (let j = 0; j < 4; j++) B(-0.023, 1.221 - 0.028 * j, -0.119, j === 3 ? 0.116 : 0.222, 0.009, 0.007, walnut);
        for (const k of [-1, 1]) B(k * 0.318, 1.064, -0.109, 0.06, 0.082, 0.078, brass);
    }
}

export function cabinet(B, wood, seed) {
    B(0, 1.05, -0.024, 0.882, 2.096, 0.336, wood);
    B(0, 2.096, 0, 0.952, 0.064, 0.42, walnut);
    if (seed % 2) {
        // Linen press with recessed doors, brass knobs and folded blankets.
        for (const k of [-1, 1]) {
            B(k * 0.212, 1.072, 0.156, 0.401, 1.859, 0.052, walnut);
            for (const y of [0.631, 1.517]) B(k * 0.212, y, 0.187, 0.313, 0.805, 0.031, wood);
            B(k * 0.068, 1.038, 0.234, 0.041, 0.073, 0.049, brass);
        }
        for (let j = 0; j < 3; j++) {
            B(j * 0.03, 2.163 + j * 0.07, 0, 0.603, 0.07, 0.37, cloth[(j + seed) % 5]);
            B(-0.154 + 0.03 * j, 2.163 + j * 0.07, 0.189, 0.042, 0.07, 0.011, ivory);
        }
    } else {
        // A bank of labelled card files.
        for (let j = 0; j < 7; j++) for (const k of [-1, 1]) {
            const u = k * 0.211, y = 0.211 + j * 0.281;
            B(u, y, 0.155, 0.397, 0.261, 0.062, walnut);
            B(u, y + 0.043, 0.194, 0.17, 0.086, 0.027, brass);
            B(u, y + 0.043, 0.213, 0.137, 0.054, 0.02, ivory);
            B(u, y - 0.055, 0.211, 0.104, 0.031, 0.06, ink);
        }
    }
}

export function dispensary(B, wood, seed) {
    B(0, 0.4, 0, 1.437, 0.8, 0.51, wood);
    for (let j = -1; j <= 1; j++) {
        B(j * 0.45, 0.43, 0.263, 0.42, 0.62, 0.031, 0x496453);
        B(j * 0.45, 0.61, 0.292, 0.13, 0.04, 0.053, brass);
    }
    B(0, 0.808, 0, 1.483, 0.067, 0.557, 0xcbb88e);
    for (let i = 0; i < 6; i++) {
        const p = i * 0.14 - 0.606, h = 0.15 + ((seed + i * 5) % 4) * 0.045;
        B(p, 0.84 + h / 2, -0.08, 0.102, h, 0.11, glass[(i + seed) % 4]);
        B(p, 0.855 + h, -0.08, 0.058, 0.059, 0.059, walnut);
        B(p, 0.913, -0.021, 0.081, 0.058, 0.017, ivory);
    }
    B(0.41, 0.952, 0.006, 0.448, 0.228, 0.367, 0xe3dac4);
    B(0.41, 0.954, 0.194, 0.13, 0.044, 0.015, 0xa93926);
    B(0.41, 0.954, 0.195, 0.044, 0.13, 0.016, 0xa93926);
    for (let j = 0; j < 3; j++) B(-0.236 + j * 0.091, 0.885, 0.15, 0.08, 0.097, 0.19, ivory);
}

function clock(B) {
    B(0, 1.69, 0.08, 0.48, 1.36, 0.175, walnut);
    B(0, 1.42, 0.17, 0.368, 0.68, 0.036, 0x272326);
    B(0, 1.53, 0.197, 0.027, 0.53, 0.024, brass);
    B(0, 1.29, 0.212, 0.16, 0.143, 0.027, brass);
    for (const y of [1.029, 1.751, 2.349]) B(0, y, 0.087, 0.55, 0.058, 0.249, oak);
    B(0, 2.064, 0.18, 0.401, 0.431, 0.038, ivory);
    for (let i = 0; i < 12; i++) B(Math.cos(i * Math.PI / 6) * 0.156, 2.064 + Math.sin(i * Math.PI / 6) * 0.156,
        0.208, 0.023, 0.022, 0.019, walnut);
    B(0, 2.008, 0.21, 0.015, 0.116, 0.018, ink);
    B(-0.04, 2.064, 0.211, 0.105, 0.017, 0.02, ink);
}

function cloakroom(B, seed) {
    B(0, 1.938, 0.052, 1.12, 0.126, 0.105, walnut);
    B(0, 2.05, 0.122, 1.18, 0.072, 0.286, oak);
    for (let j = -2; j <= 2; j++) B(0.221 * j, 1.943, 0.14, 0.042, 0.042, 0.098, brass);
    for (const k of [-1, 1]) {
        const tint = cloth[(seed + k + 5) % 5];
        B(k * 0.223, 1.342, 0.106, 0.278, 1.054, 0.167, tint);
        B(k * 0.223, 1.824, 0.151, 0.132, 0.158, 0.095, tint);
        for (const side of [-1, 1]) B(k * 0.223 + side * 0.163, 1.481, 0.11, 0.084, 0.624, 0.143, tint, 0.85);
        for (let j = 0; j < 4; j++) B(k * 0.223, 1.64 - j * 0.137, 0.196, 0.026, 0.024, 0.018, brass);
    }
    B(-0.24, 2.105, 0.161, 0.39, 0.039, 0.315, walnut);
    B(-0.24, 2.187, 0.161, 0.26, 0.137, 0.224, 0x615049);
    B(-0.24, 2.148, 0.161, 0.269, 0.037, 0.233, ink);
}

function curtains(room, world, facing, solid) {
    const { axis, face, x, z } = room.pieces[0];
    const [cx, cz, w, d] = world.site.blocks[room.block];
    const inset = -face * ((axis ? w : d) / 2 - 0.22);
    // One dressed window close to the principal piece of furniture.
    let nearest, distance = Infinity;
    for (const pane of world.facadeGlass.values()) {
        if (pane.wall.block !== room.block || pane.normal !== -face || pane.axis !== (axis ? 0 : 2) ||
            pane.bounds[1] > 3) continue;
        const delta = Math.abs(pane.mid - (axis ? z : x));
        if (delta < distance) {
            nearest = pane;
            distance = delta;
        }
    }
    if (!nearest) return;
    const pos = { axis, face, x: axis ? cx + inset : nearest.mid, z: axis ? nearest.mid : cz + inset };
    const B = facing(pos, 0, solid, 2.71), tint = cloth[room.seed % cloth.length];
    B(0, 2.71, 0.065, 1.65, 0.042, 0.05, walnut);
    for (const side of [-1, 1]) {
        B(side * 0.814, 2.71, 0.065, 0.063, 0.073, 0.075, brass);
        for (let j = 0; j < 3; j++) {
            const u = side * (0.607 + j * 0.06), v = j === 1 ? 0.089 : 0.057;
            B(u, 1.874, v, 0.064, 1.664, 0.049, tint, j === 1 ? 1.15 : 0.86);
            B(u, 1.113, v + 0.027, 0.063, 0.031, 0.009, ivory);
        }
        B(side * 0.667, 1.607, 0.092, 0.185, 0.062, 0.052, brass);
    }
}

export function household(room, world, facing, solid, base) {
    const [x, z, w, d] = world.site.blocks[room.block];
    const { seed, pieces, floor } = room;
    // Leave the main cross aisle and window approaches open. Use the
    // returns on the two walls perpendicular to the main furniture.
    if (!floor) {
        if (world.facadeGlass && !world.homes.includes(room.block)) curtains(room, world, facing, solid);
        const axis = 1 - pieces[0].axis, span = (axis ? d : w) / 2;
        for (const face of [-1, 1]) {
            const off = -face * ((axis ? w : d) / 2 - 0.216);
            const aim = (seed % 2 ? 1 : -1) * Math.min(span - 1.08, 2.46);
            const [u, space] = wallMount(world, room.block, axis, face, aim, face > 0 ? 0.55 : 1.18);
            const pos = { axis, face, x: x + (axis ? off : u), z: z + (axis ? u : off) };
            if (space >= 1.18) cloakroom(facing(pos, base, solid, 1.938), seed);
            else if (space >= 0.55) clock(facing(pos, base, solid, 2.064));
            const B = facing(pos, base, solid);
            // Low wainscoting and narrow skirting boards.
            for (const side of [-1, 1]) {
                const mid = side * (span + 1.62) / 2 - u;
                B(mid, 0.085, 0.025, span - 1.62, 0.17, 0.041, walnut);
                B(mid, 0.679, 0.03, span - 1.62, 0.045, 0.038, oak);
            }
        }
    }
    // A leather travelling case with baggage label and a folded newspaper.
    const trunk = pieces.find(p => p.kind === 'trunk');
    if (trunk) {
        const B = facing(trunk, room.y, solid);
        B(-0.08, 0.692, 0.025, 0.686, 0.266, 0.422, 0x93492d);
        for (const k of [-1, 1]) {
            B(-0.08 + k * 0.229, 0.692, 0.025, 0.045, 0.275, 0.434, walnut);
            B(-0.08 + k * 0.229, 0.702, 0.247, 0.051, 0.047, 0.023, brass);
        }
        B(-0.08, 0.73, 0.262, 0.167, 0.029, 0.043, ink);
        B(0.057, 0.639, 0.239, 0.101, 0.071, 0.014, ivory);
        B(0.045, 0.835, 0.045, 0.344, 0.021, 0.258, ivory);
        for (let j = 0; j < 5; j++) B(0.045, 0.848, 0.128 - j * 0.037, 0.275, 0.005, j ? 0.009 : 0.024, walnut);
    }
}

// Shallow fittings stay on solid plaster. Local widths are scaled to the
// actual pier. Each assembly releases together when its wall pin is cut.
function routeBoard(B) {
    B(0, 1.794, 0.045, 1.3, 0.986, 0.09, walnut);
    B(0, 1.795, 0.095, 1.206, 0.882, 0.027, 0x3e5449);
    B(-0.141, 1.815, 0.117, 0.802, 0.677, 0.022, 0xd7c59b);
    // Stagger the blue river and the red route across the folded sheet.
    for (let i = 0; i < 7; i++) {
        B(-0.263 + Math.floor(i / 2) * 0.066, 1.534 + 0.094 * i, 0.133, 0.078, 0.112, 0.014, 0x689194);
        B(-0.462 + 0.105 * i, 1.708 + [0, 0, 1, 2, 2, 1, 1][i] * 0.073,
            0.147, 0.069, 0.045, 0.019, 0x9e3a23);
    }
    for (const k of [-1, 1]) {
        B(-0.142 + k * 0.349, 2.094, 0.142, 0.04, 0.043, 0.04, brass);
        B(0.421, 1.813 + k * 0.159, 0.126, 0.237, 0.255, 0.034, ivory);
        for (let i = 0; i < 3; i++)
            B(0.421, 1.859 + k * 0.159 - i * 0.044, 0.147, 0.162 - i * 0.019, 0.014, 0.012, ink);
    }
    B(0, 1.321, 0.094, 1.315, 0.063, 0.187, oak);
    B(0.262, 1.369, 0.134, 0.118, 0.03, 0.031, ivory);
}

function kitchenRack(B, seed) {
    B(0, 1.979, 0.105, 1.282, 0.073, 0.224, oak);
    B(0, 1.883, 0.042, 1.232, 0.176, 0.086, walnut);
    for (const k of [-1, 1]) B(k * 0.523, 1.859, 0.105, 0.061, 0.169, 0.157, walnut);
    for (let j = -2; j <= 2; j++) {
        const h = 0.146 + ((seed + j + 3) % 3) * 0.039;
        B(j * 0.218, 2.015 + h / 2, 0.109, 0.158, h, 0.151, glass[(j + seed + 2) % 4]);
        B(j * 0.218, 2.033 + h, 0.109, 0.167, 0.042, 0.16, brass);
        B(j * 0.218, 2.099, 0.189, 0.106, 0.061, 0.012, ivory);
    }
    for (const k of [-1, 0, 1]) {
        const x = k * 0.356, y = k === 0 ? 1.395 : 1.504;
        const tint = k === 0 ? ink : 0xb36537;
        B(x, 1.894, 0.112, 0.052, 0.054, 0.112, brass);
        B(x, (y + 1.9) / 2, 0.114, 0.053, 1.9 - y, 0.046, ink);
        B(x, y, 0.112, 0.291, 0.183, 0.113, tint);
        B(x, y, 0.112, 0.193, 0.286, 0.118, tint);
        B(x, y, 0.176, 0.179, 0.171, 0.019, tint, 1.3);
    }
}

function toolBoard(B) {
    B(0, 1.703, 0.043, 1.295, 0.898, 0.093, 0x59604d);
    for (const k of [-1, 1]) B(0, 1.703 + k * 0.439, 0.097, 1.318, 0.065, 0.101, walnut);
    for (let i = 0; i < 4; i++) {
        const x = -0.472 + i * 0.149;
        B(x, 1.723, 0.123, 0.048, 0.509 - i * 0.061, 0.072, 0xaca89a);
        for (const k of [-1, 1]) B(x + k * 0.046, 1.985 - i * 0.031, 0.124, 0.041, 0.106, 0.058, 0xaca89a);
    }
    B(0.195, 1.72, 0.126, 0.074, 0.661, 0.074, oak);
    B(0.175, 1.942, 0.132, 0.294, 0.116, 0.108, ink);
    B(0.477, 1.668, 0.143, 0.158, 0.477, 0.068, 0xb1b5b3);
    B(0.477, 1.955, 0.146, 0.187, 0.166, 0.091, 0x95402e);
    for (let i = 0; i < 6; i++) B(0.391, 1.486 + 0.068 * i, 0.145, 0.046, 0.034, 0.057, 0xd1c8b7);
}

export function wallDetails(room, world, facing, solid) {
    const { block, floor, seed, pieces, y } = room;
    const [x, z, w, d] = world.site.blocks[block];
    let axis = 0, u = 0, width;
    if (floor) {
        // The middle pier opposite the painting has no ladder or window.
        if (floor === 2) return;
        width = Math.min(1.34, w * 0.12 - 0.16);
    } else {
        if (world.homes.includes(block)) return;
        axis = 1 - pieces[0].axis;
        const span = (axis ? d : w) / 2;
        const aim = (seed % 2 ? -1 : 1) * Math.min(span - 1.08, 2.46);
        [u, width] = wallMount(world, block, axis, -1, aim, 1.34);
    }
    if (width < 0.84) return;
    const off = (axis ? w : d) / 2 - 0.216;
    const pos = { axis, face: -1, x: x + (axis ? off : u), z: z + (axis ? u : off) };
    const draw = world.index === 4 && !floor ? toolBoard : [routeBoard, kitchenRack, toolBoard][seed % 3];
    const emit = facing(pos, y, solid, draw === kitchenRack ? 1.883 : 1.786);
    const scale = width / 1.34;
    draw((dx, dy, dz, a, b, c, tint, shade) => emit(dx * scale, dy, dz, a * scale, b, c, tint, shade), seed);
}

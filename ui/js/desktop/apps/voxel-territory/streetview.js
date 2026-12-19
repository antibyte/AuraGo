import { bulb } from './lamp-damage.js';
// Parked props use the same local coordinates and quarter turns as streetPlan.
// Tag each assembly so a cut affects its own trim, wheels and lights together.
const rubber = 0x232827,
    shade = 0x342f28,
    black = 0x192022,
    chrome = 0x899490,
    ivory = 0xebe1bd,
    rust = 0x834430,
    glass = 0x25424b,
    iron = 0x475354,
    lamp = 0xffdb8b,
    wood = 0x835434,
    plank = 0xad7945;
const pair = [-1, 1];
export function streetscape(obj, site, land, lit) {
    const { x, z, turn, sign, model, i } = obj;
    const paint = [0x74714a, 0xb49665, 0x928456, 0x4a6556, 0x56605a, 0x91968f, 0x889a99][site];
    const trim = [0x494934, 0x776b4d, 0x6a5842, 0x334537, 0x393e3d, 0x526266, 0x354748][site];
    const snow = site === 5 || site === 6;
    function B(u, y, v, w, h, d, c, light = 1, glow = false) {
        const along = sign * u,
            across = sign * v;
        const box = (glow ? lit : land).box(
            x + (turn ? -across : along),
            y,
            z + (turn ? along : across),
            turn ? d : w,
            h,
            turn ? w : d,
            c,
            light,
            obj.owner,
        );
        if (glow) bulb(box);
    }
    function wheel(u, y, v, r, heavy = false) {
        const out = Math.sign(v);
        for (let j = -3; j <= 3; j++) {
            const l = r * Math.sqrt(1 - (j / 3.6) ** 2);
            B(u, y + j * r * 0.282, v, l * 2, r * 0.292, heavy ? 0.36 : 0.29, rubber, j % 2 ? 0.93 : 1.04);
        }
        const face = v + out * (heavy ? 0.191 : 0.152);
        B(u, y, face, r * 1.41, r * 0.95, 0.047, heavy ? trim : iron);
        B(u, y, face, r * 0.95, r * 1.4, 0.046, heavy ? trim : iron);
        B(u, y, face + out * 0.03, r * 0.61, r * 0.59, 0.06, heavy ? paint : chrome);
        B(u, y, face + out * 0.07, r * 0.27, r * 0.28, 0.033, trim);
        for (const a of pair)
            for (const b of pair) B(u + a * r * 0.33, y + b * r * 0.33, face + out * 0.04, 0.046, 0.046, 0.025, black);
    }
    function insignia(u, y, v) {
        const k = Math.sign(v);
        for (let j = 0; j < 4; j++)
            for (const a of pair)
                B(u + a * (j + 0.45) * 0.078, y + 0.113 - j * 0.074, v + k * 0.009, 0.086, 0.084, 0.028, ivory);
        B(u, y - 0.12, v + k * 0.012, 0.129, 0.065, 0.028, 0xce7d39);
    }
    if (model === 'tank') {
        B(-0.07, 0.695, 0, 4.87, 0.93, 2.08, trim);
        for (const k of pair) {
            const v = k * 1.114;
            B(0, 0.6, v, 4.94, 0.794, 0.29, black);
            for (let j = 0; j < 6; j++) wheel((j - 2.5) * 0.8, 0.526, v, 0.414, true);
            for (let j = 0; !obj.moving && j < 20; j++) {
                const u = (j - 9.5) * 0.246;
                B(u, 0.093, v, 0.218, 0.153, 0.553, 0x353837, j % 2 ? 0.84 : 1.08);
                B(u, 0.967, v, 0.22, 0.102, 0.592, iron);
                B(u, 0.098, v + k * 0.277, 0.114, 0.068, 0.035, 0x766858);
            }
            if (!obj.moving) for (const a of pair)
                for (let j = 0; j < 5; j++)
                    B(a * (2.397 + 0.061 * Math.min(j, 4 - j)), 0.205 + j * 0.167, v, 0.22, 0.152, 0.562, iron);
            B(0, 1.076, v, 5.26, 0.105, 0.686, paint);
            for (let j = 0; j < 8; j++) {
                const u = (j - 3.5) * 0.613;
                B(u, 1.032, k * 1.415, 0.592, 0.215, 0.084, j === 5 && i === 2 ? trim : paint, j % 2 ? 1.05 : 0.95);
                B(u + 0.22, 1.081, k * 1.462, 0.061, 0.063, 0.029, iron);
            }
            B(-1.88, 1.32, v, 0.89, 0.395, 0.47, trim);
            B(-1.88, 1.532, v, 0.94, 0.068, 0.51, paint);
            for (const a of pair) B(-1.88 + a * 0.29, 1.341, v, 0.062, 0.46, 0.535, 0x61513b);
            B(2.42, 1.236, k * 0.93, 0.2, 0.225, 0.264, iron);
            B(2.527, 1.254, k * 0.93, 0.033, 0.146, 0.155, lamp, 1, true);
        }
        B(-0.21, 1.246, 0, 4.67, 0.359, 2.24, paint);
        for (let j = 0; j < 5; j++)
            B(2.39 - j * 0.119, 1.156 + j * 0.085, 0, 0.39, 0.093, 1.84, paint, 0.86 + 0.044 * j);
        B(-0.29, 1.489, 0, 2.79, 0.154, 1.945, trim);
        for (let j = 0; j < 4; j++)
            B(
                -0.23 - j * 0.042,
                1.641 + j * 0.164,
                0,
                2.592 - j * 0.148,
                0.17,
                2.084 - j * 0.078,
                paint,
                j === 0 ? 0.81 : 1,
            );
        for (const k of pair) {
            insignia(-0.45, 1.856, k * 1.011);
            for (let j = 0; j < 4; j++) B(0.168 + j * 0.124, 1.89, k * 0.983, 0.08, 0.157, 0.075, trim);
            B(-1.65, 1.77, k * 0.67, 0.306, 0.25, 0.46, 0x796044);
        }
        B(-0.36, 2.273, 0, 1.959, 0.101, 1.864, snow ? ivory : paint);
        B(-0.77, 2.366, 0.245, 0.821, 0.114, 0.81, trim);
        B(-0.77, 2.433, 0.245, 0.751, 0.048, 0.73, paint);
        B(-0.67, 2.47, 0.245, 0.25, 0.065, 0.068, iron);
        B(0.279, 2.347, -0.369, 0.409, 0.15, 0.361, trim);
        B(0.49, 2.353, -0.369, 0.036, 0.091, 0.283, glass);
        B(0.913, 1.871, 0, 0.488, 0.558, 0.72, trim);
        B(2.02, 1.905, 0, 1.876, 0.226, 0.228, paint);
        B(2.952, 1.905, 0, 0.381, 0.302, 0.305, trim);
        B(3.149, 1.905, 0, 0.026, 0.188, 0.19, black);
        for (let j = 0; j < 6; j++) B(-2.328 + j * 0.117, 1.45, 0, 0.07, 0.07, 1.2, black);
        if (snow) for (const k of pair) B(0.18, 1.143, k * 1.281, 3.8, 0.055, 0.281, 0xe4e7e4);
        return;
    }
    if (model === 'car' || model === 'lorry') {
        const truck = model === 'lorry',
            scale = truck ? 1 : 0.72;
        const C = (u, y, v, w, h, d, ...args) =>
            B(u * scale, y * scale, v * scale, w * scale, h * scale, d * scale, ...args);
        const shell = truck ? paint : [0x657d84, 0x9e5142, 0x415863, 0x576b52][(i + site) % 4];
        C(-0.08, 0.687, 0, 5.318, 0.432, 1.944, rubber);
        C(0, 1.056, 0, 5.29, 0.429, 2.04, shell);
        for (const k of pair) {
            for (const u of truck ? [-2.04, -0.96, 1.85] : [-1.761, 1.78]) {
                wheel(u * scale, 0.52 * scale, k * (truck ? 1 : 0.77), 0.518 * scale);
                C(u, 1.132, k * 1.036, 1.318, 0.184, 0.422, shell);
                C(u, 1.219, k * 1.212, 1.265, 0.042, 0.093, trim);
            }
            C(0.145, 0.671, k * 1.101, 1.47, 0.107, 0.319, iron);
            C(2.59, 1.284, k * 0.768, 0.19, 0.319, 0.365, iron);
            C(2.699, 1.284, k * 0.768, 0.047, 0.232, 0.26, lamp, 1, true);
            C(-2.66, 0.934, k * 0.835, 0.058, 0.187, 0.245, 0xb43929);
        }
        C(2.058, 1.421, 0, 1.13, 0.418, 1.588, shell);
        C(2.62, 1.365, 0, 0.081, 0.66, 1.033, chrome);
        for (let j = -4; j <= 4; j++) C(2.684, 1.355, j * 0.104, 0.062, 0.566, 0.069, black);
        C(2.702, 0.731, 0, 0.203, 0.208, 2.332, iron);
        C(-2.658, 0.702, 0, 0.199, 0.208, 2.233, iron);
        C(2.816, 0.8, 0, 0.048, 0.154, 0.465, ivory);
        const cab = truck ? 0.952 : -0.068,
            len = truck ? 1.35 : 2.965;
        C(cab, 1.643, 0, len, 0.501, 2.087, shell);
        C(cab, 2.137, 0, len - 0.099, 0.673, 2.024, glass);
        for (const k of pair) {
            for (const a of [-1, 0, 1]) C(cab + a * (len / 2 - 0.044), 2.088, k * 1.006, 0.095, 0.743, 0.105, shell);
            C(cab, 1.968, k * 1.021, len - 0.18, 0.049, 0.043, 0x668792);
            C(cab - 0.25, 1.701, k * 1.054, 0.235, 0.047, 0.064, chrome);
            C(cab + len / 2, 1.924, k * 1.124, 0.059, 0.071, 0.292, iron);
            C(cab + len / 2, 2.027, k * 1.274, 0.085, 0.244, 0.079, chrome);
            if (truck) insignia(cab, 1.444, k * 1.066);
        }
        C(cab + len / 2, 2.119, 0, 0.106, 0.719, 0.067, shell);
        C(cab, 2.488, 0, len + 0.134, 0.14, 2.205, snow ? 0xe1e4dc : shell);
        C(cab, 2.592, 0, len - 0.071, 0.093, 1.913, snow ? 0xf5f2e9 : shell);
        if (truck) {
            for (let j = 0; j < 4; j++) C(-1.235, 1.229 + j * 0.182, 0, 2.87, 0.165, 2.314, wood, 1 - 0.08 * (j % 2));
            for (let j = 0; j < 4; j++)
                C(-1.22, 1.933 + j * 0.215, 0, 2.873, 0.23, 2.29 - 0.18 * Math.max(0, j - 1), 0x897a57);
            for (let j = 0; j < 4; j++) C(-2.475 + j * 0.822, 2.016, 0, 0.081, 1.516, 2.338, trim);
            C(-2.686, 2.128, 0, 0.066, 0.806, 1.565, shade);
            C(-2.71, 2.444, 0, 0.066, 0.173, 1.684, 0x9f936b);
        } else {
            C(-2.09, 1.354, 0, 1.08, 0.41, 2.08, shell);
            C(-2.578, 1.316, 0, 0.173, 0.59, 0.63, black);
        }
        return;
    }
    if (model === 'fuel') {
        const red = i % 2 ? 0xab3820 : 0x973021;
        // Stepped drum profile, rolled rims and a recessed lid.
        for (let j = -4; j <= 4; j++) {
            const width = [0.745, 0.724, 0.661, 0.538, 0.319][Math.abs(j)];
            B(0, 0.505, j * 0.082, width, 0.984, 0.082, red, 1 + j * 0.026);
            B(0, 0.996, j * 0.082, width, 0.012, 0.082, 0x622b21);
            for (const y of [0.038, 0.279, 0.744, 0.988])
                B(0, y, j * 0.085, width + 0.026, 0.044, 0.085, y < 0.07 || y > 0.9 ? shade : 0x632820);
        }
        B(0.152, 1.011, -0.116, 0.13, 0.026, 0.126, 0x34261e);
        B(0.152, 1.032, -0.116, 0.092, 0.019, 0.088, 0x948572);
        B(-0.177, 1.019, 0.096, 0.057, 0.037, 0.055, iron);
        for (const k of pair) {
            // Weathered cream bands and flame stencils on the four sides.
            for (const y of [0.189, 0.844]) {
                B(0, y, k * 0.354, 0.435, 0.058, 0.048, 0xe6bb83);
                B(k * 0.36, y, 0, 0.042, 0.058, 0.376, 0xe6bb83);
            }
            for (let j = -3; j <= 3; j++) {
                const width = 0.277 - 0.069 * Math.abs(j);
                B(0, 0.526 + j * 0.039, k * 0.373, width, 0.04, 0.018, 0xe9c27b);
                B(k * 0.378, 0.526 + j * 0.039, 0, 0.02, 0.04, width, 0xe9c27b);
            }
            for (let j = 0; j < 5; j++) {
                const width = [0.065, 0.117, 0.092, 0.048, 0.027][j];
                const shift = Math.sin(j * 2.98 + 0.6) * 0.016;
                B(shift, 0.464 + j * 0.033, k * 0.387, width, 0.034, 0.011, black);
                B(k * 0.392, 0.464 + j * 0.033, shift, 0.011, 0.034, width, black);
            }
            for (let j = 0; j < 5; j++) B(0.041 * j - 0.104, 0.8 - j * 0.144, k * 0.373, 0.046, 0.019, 0.013, rust);
        }
        return;
    }
    const market = model === 'stall';
    if (market) {
        const fabric = [0x944130, 0x436a76, 0xa3533c, 0x476253, 0x745a45, 0x615452, 0x793f30][site];
        B(0, 0.485, 0, 2.822, 0.933, 1.492, wood);
        for (let j = 0; j < 12; j++) B(-1.32 + j * 0.24, 0.531, 0, 0.224, 0.87, 1.525, plank, 1 - 0.08 * (j % 3));
        B(0, 0.99, 0, 3.051, 0.15, 1.711, plank);
        for (const k of pair) for (const l of pair) B(k * 1.398, 1.413, l * 0.738, 0.091, 2.825, 0.092, wood);
        for (let j = 0; j < 11; j++) {
            const c = j % 2 ? ivory : fabric;
            for (let k = -3; k <= 3; k++)
                B((j - 5) * 0.303, 2.921 - 0.101 * Math.abs(k), k * 0.322, 0.308, 0.112, 0.327, snow ? 0xe4e9e9 : c);
            for (const k of pair) B((j - 5) * 0.303, 2.447, k * 1.111, 0.303, 0.302, 0.084, c);
        }
    } else {
        B(0, 0.478, 0, 2.12, 0.154, 1.284, wood);
        for (const k of pair) {
            wheel(0, 0.404, k * 0.664, 0.397);
            for (let j = 0; j < 3; j++) B(0, 0.61 + j * 0.156, k * 0.61, 2.21, 0.119, 0.1, plank);
            B(k * 1.033, 0.783, 0, 0.126, 0.489, 1.315, wood);
            B(1.429, 0.543, k * 0.473, 0.931, 0.094, 0.1, wood);
        }
    }
    for (let i = -1; i <= 1; i++) {
        const u = (market ? 0.899 : 0.601) * i,
            y = market ? 1.13 : 0.84;
        B(u, y, 0, market ? 0.849 : 0.534, 0.229, 1.099, shade);
        for (const k of pair) B(u, y + 0.041, k * 0.539, market ? 0.843 : 0.55, 0.255, 0.063, plank);
        const c = [0xc34c2d, 0xc99035, 0x728a47][i + 1];
        for (let j = -1; j <= 1; j++)
            for (let r = -2; r <= 2; r++)
                B(
                    u + j * (market ? 0.222 : 0.154),
                    y + 0.149 + 0.038 * Math.cos(r * 13 + j * 3),
                    r * 0.194,
                    market ? 0.201 : 0.15,
                    0.163,
                    0.175,
                    c,
                    0.89 + 0.18 * Math.cos(j + r * 2),
                );
    }
}

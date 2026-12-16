// A few ground-floor tableaux, separate from the roster, uniforms, revive
// targets and audio. The adult figures are part of the room's removable batch.
const addresses = [[3, 8], [4, 9], [4, 7], [2, 6], [3, 6], [2, 7], [3, 7]];

export function civilian(index, room, B) {
    const pose = addresses[index].indexOf(room.block);
    if (room.floor || pose < 0) return;
    const flip = pose ? -1 : 1, offset = 1.35;
    const coat = [0x6d4835, 0x3f5159, 0x71404a, 0x64615c][(room.seed + pose) % 4];
    const hair = pose ? 0x534038 : 0x33231e;
    const trousers = pose ? 0x50403a : 0x394252;
    const skin = 0xb77b5c, shoes = 0x352a27;
    const box = (u, y, v, w, h, d, color, shade) =>
        B(flip * u, y + 0.035, offset + v, w, h, d, color, shade);
    // Head turned to the side, folded collar, open overcoat and shirt.
    box(-0.74, 0.113, 0, 0.227, 0.217, 0.202, skin);
    box(-0.789, 0.127, -0.035, 0.187, 0.228, 0.183, hair);
    box(-0.832, 0.126, 0.04, 0.065, 0.197, 0.137, hair);
    box(-0.741, 0.126, 0.111, 0.032, 0.032, 0.037, skin);
    box(-0.773, 0.167, 0.105, 0.014, 0.063, 0.013, hair);
    box(-0.74, 0.218, 0, 0.06, 0.034, 0.05, skin);
    box(-0.565, 0.106, 0.008, 0.17, 0.138, 0.132, 0xdbceb6);
    box(-0.23, 0.122, 0, 0.652, 0.248, 0.374, coat);
    box(0.083, 0.087, 0, 0.244, 0.17, 0.414, coat, 0.82);
    box(-0.406, 0.249, 0, 0.285, 0.022, 0.115, 0xcfb992);
    box(-0.46, 0.267, -0.025, 0.226, 0.027, 0.055, 0x572c26);
    for (let j = 0; j < 3; j++) box(-0.214 + j * 0.111, 0.251, 0.041, 0.026, 0.016, 0.026, shoes);

    // Voxel courses follow bent knees and elbows. One hand rests on the
    // chest in the second pose. The boots turn outward at different angles.
    function limb(from, to, radius, color) {
        const [u, y, v] = from, x = to[0] - u, h = to[1] - y, z = to[2] - v;
        const n = Math.ceil(Math.hypot(x, h, z) / 0.065);
        for (let j = 0; j < n; j++) {
            const t = (j + 0.5) / n;
            box(u + t * x, y + t * h, v + t * z, radius, radius, radius, color, 0.93 + 0.07 * t);
        }
    }
    for (const sign of [-1, 1]) {
        const bent = sign === flip;
        const knee = [0.453, bent ? 0.212 : 0.083, sign * (bent ? 0.24 : 0.103)];
        const foot = [bent ? 0.744 : 0.846, 0.083, sign * (bent ? 0.17 : 0.138)];
        limb([0.119, 0.095, sign * 0.095], knee, 0.157, trousers);
        limb(knee, foot, 0.134, trousers);
        box(foot[0], 0.084, foot[2], 0.173, 0.155, 0.139, shoes);
        box(foot[0] + 0.031, bent ? 0.133 : 0.077, foot[2] + sign * 0.075, 0.119, 0.146, 0.128, shoes);
        const elbow = [-0.208, 0.068, sign * 0.312];
        const hand = pose && sign > 0 ? [-0.294, 0.31, 0.094] :
            [bent ? -0.427 : 0.071, 0.062, sign * (bent ? 0.52 : 0.366)];
        limb([-0.465, 0.149, sign * 0.193], elbow, 0.127, coat);
        limb(elbow, hand, 0.108, coat);
        box(...hand, 0.121, 0.091, 0.095, skin);
    }
    // Dropped felt hat and a couple of undelivered letters.
    box(-1.04, 0.029, 0.308, 0.302, 0.042, 0.285, hair);
    box(-1.04, 0.104, 0.308, 0.201, 0.129, 0.192, hair);
    box(-1.04, 0.072, 0.308, 0.208, 0.042, 0.2, 0x232327);
    for (const k of [0, 1]) {
        box(0.16 + k * 0.104, 0.007 + k * 0.009, -0.49 - k * 0.071, 0.211, 0.01, 0.127, 0xe7d2ab);
        box(0.24 + k * 0.104, 0.013 + k * 0.009, -0.52 - k * 0.071, 0.036, 0.007, 0.041, 0x88442e);
    }
}

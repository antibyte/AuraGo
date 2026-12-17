// Cross-sections keep each snowball stepped on all three axes without
// thousands of individual cubes. The same prop owns its intact and broken art.
export function snowman(a, box, broken) {
    const B = (x, y, z, ...size) => box(a.x + x, y, a.z + z, ...size);
    const coal = 0x211c1a, wool = 0xa62228, gold = 0xffb636, frost = 0xe9f3fb, bark = 0x62412c;
    function ball(y, radius, shift, bottom) {
        const pitch = 0.075, n = Math.round(radius / pitch);
        for (let j = -n; j <= n; j++) for (let k = -n; k <= n; k++) {
            const span = (n + 0.3) ** 2 - j * j - k * k;
            const h = y + j * pitch;
            if (span < 0 || h < bottom) continue;
            const width = (2 * Math.floor(Math.sqrt(span)) + 1) * pitch;
            B(shift, h, k * pitch, width, pitch, pitch, frost, 0.94 + j * 0.019 + (j + k + 17) % 4 * 0.017);
        }
    }
    const hat = (x, y, z) => {
        B(x, y, z, 0.69, 0.07, 0.66, 0x252327);
        B(x, y + 0.17, z, 0.46, 0.28, 0.46, 0x2d303a);
        B(x, y + 0.092, z, 0.47, 0.08, 0.47, wool);
        B(x, y + 0.32, z, 0.485, 0.047, 0.49, frost);
    };
    if (broken) {
        ball(-0.15, 0.43, 0, 0);
        hat(0.52, 0.04, -0.39);
        B(-0.23, 0.06, -0.48, 0.29, 0.095, 0.09, 0xe76910);
        B(-0.52, 0.04, -0.1, 0.18, 0.073, 0.57, wool);
        for (let j = 0; j < 31; j++) {
            const radius = 0.37 + (j % 7) * 0.079, size = 0.07 + (j % 5) * 0.033;
            B(radius * Math.cos(2.4 * j), size * 0.46, radius * Math.sin(2.4 * j),
                size, size, size, j % 8 ? frost : coal);
        }
        return;
    }
    ball(0.38, 0.46, 0, 0);
    ball(1.02, 0.36, 0, 0);
    ball(1.55, 0.31, 0, 0);
    hat(0, 1.8, 0);
    for (const sign of [-1, 1]) {
        B(sign * 0.12, 1.61, -0.315, 0.074, 0.074, 0.082, coal);
        for (let i = 0; i < 6; i++)
            B(sign * (0.36 + i * 0.093), 1.03 + i * 0.057, 0, 0.113, 0.091, 0.067, bark);
        B(sign * 0.72, 1.36, 0, 0.058, 0.18, 0.061, bark);
    }
    for (let i = -2; i <= 2; i++) B(i * 0.069, 1.411 + i * i * 0.017, -0.294, 0.04, 0.044, 0.067, coal);
    for (let i = 0; i < 4; i++) {
        const size = 0.117 - i * 0.022;
        B(0, 1.529, -0.35 - i * 0.061, size, size, 0.071, 0xe9690b + i * 0x030600);
    }
    for (const [y, z] of [[1.12,-0.41],[0.92,-0.405],[0.65,-0.41],[0.41,-0.481]])
        B(0, y, z, 0.074, 0.073, 0.067, coal);
    B(0, 1.31, 0, 0.65, 0.145, 0.63, wool);
    B(0, 1.303, 0, 0.66, 0.029, 0.64, gold);
    B(0.21, 1.275, -0.342, 0.193, 0.158, 0.14, 0xbe2c26);
    for (let i = 0; i < 7; i++)
        B(0.21 + Math.floor(i / 3) * 0.036, 1.16 - i * 0.07, -0.366, 0.154, 0.07, 0.112, i % 4 === 1 ? gold : wool);
    for (let i = 0; i < 3; i++)
        B(0.22 + i * 0.06, 0.675, -0.37, 0.033, 0.073, 0.067, wool);
}

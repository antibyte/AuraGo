// Colour and illumination share the town's spatial batches. The boat sits
// beyond the quay. Keep all other ground-level work inside existing footprints.
const iron = 0x344040,
    oxide = 0x99432a,
    timber = 0x603e2b,
    ivory = 0xead6a7,
    brass = 0xcb934b;

function launch(box, lit, fires, z, pane) {
    const x = 2,
        navy = 0x215062,
        rope = 0xb89062;
    // Taper the bow and stern in narrow transverse frames.
    for (let i = -16; i <= 16; i++) {
        const d = 4.05 - Math.max(0, Math.abs(i) - 10) * (i < 0 ? 0.524 : 0.245);
        const a = x + i * 0.35;
        box(a, -0.42, z, 0.351, 0.61, d - 0.26, oxide);
        box(a, 0.25, z, 0.351, 0.79, d, navy, 0.88 + 0.04 * (i % 3));
        box(a, 0.648, z, 0.351, 0.115, d + 0.065, ivory);
        box(a, 0.74, z, 0.351, 0.12, d + 0.12, iron);
        box(a, 0.826, z, 0.351, 0.054, d - 0.19, timber);
    }
    for (const s of [-1, 1]) {
        for (let i = -3; i <= 3; i++) {
            const a = x + 1.12 * i;
            box(a, 1.22, z + s * 1.92, 0.057, 0.79, 0.06, iron);
            if (i % 2 !== 0) {
                box(a, 0.56, z + s * 2.15, 0.048, 0.88, 0.065, rope);
                for (let j = 0; j < 12; j++) {
                    const angle = (j * Math.PI) / 6;
                    box(
                        a + 0.335 * Math.sin(angle),
                        0.28 + 0.335 * Math.cos(angle),
                        z + s * 2.19,
                        0.196,
                        0.196,
                        0.19,
                        0x1d2123,
                    );
                }
            }
        }
        box(x, 1.6, z + s * 1.92, 6.8, 0.064, 0.071, ivory);
        box(x, 1.28, z + s * 1.92, 6.8, 0.044, 0.045, iron);
        box(x - 0.61, 2.13, z + s * 1.21, 0.86, 1.87, 0.11, navy);
        box(x - 0.84, 1.9, z + s * 1.31, 0.114, 0.114, 0.12, brass);
        for (let i = -1; i <= 1; i++)
            pane(x - 0.76 + i * 0.79, 2.53, z + s * 1.263, 0.631, 0.68, 0.039);
        for (let i = -1; i <= 1; i++) pane(x - 0.75 + s * 1.372, 2.55, z + i * 0.74, 0.051, 0.63, 0.574);
        lit(x - 1.89, 3.54, z + s * 1.24, 0.17, 0.22, 0.21, s < 0 ? 0x48cb9f : 0xf34827);
    }
    box(x - 0.75, 2.05, z, 2.7, 2.38, 2.42, ivory);
    box(x - 0.75, 1.2, z, 2.82, 0.66, 2.47, navy);
    box(x - 0.75, 3.27, z, 3.25, 0.214, 2.81, oxide);
    box(x - 0.75, 3.413, z, 3.11, 0.104, 2.72, ivory);
    box(x - 0.5, 4.67, z, 0.12, 2.72, 0.124, timber);
    for (const y of [5.06, 5.51]) box(x - 0.5, y, z, 0.097, 0.097, 7.15 - y, iron);
    lit(x - 0.5, 6.09, z, 0.184, 0.174, 0.181, 0xffd681);
    box(x + 1.73, 1.32, z, 1.93, 1.04, 2.2, iron);
    box(x + 1.68, 2.82, z, 1.03, 2.14, 1.03, oxide);
    box(x + 1.68, 3.48, z, 1.049, 0.32, 1.049, ivory);
    box(x + 1.68, 3.96, z, 1.147, 0.49, 1.147, iron);
    fires.push({ x: x + 1.68, y: 4.19, z, nx: 0, nz: 0, size: 0.55, steam: true });
    for (let i = 0; i < 5; i++) {
        const a = x + 3.46 + (i % 2) * 1.13,
            b = z + (i % 2) * 0.22 - 0.61 + (Math.floor(i / 2) % 2) * 1.25;
        const y = i === 4 ? 2.16 : 1.28;
        box(a, y, b, 1.035, 0.85, 1.04, i % 2 ? 0xa4764b : 0x835634);
        for (const s of [-1, 1]) box(a + s * 0.37, y, b, 0.091, 0.88, 1.082, iron);
    }
    for (const s of [-1, 1]) {
        box(x - 4.1, 1.12, z + s * 0.84, 0.276, 0.54, 0.27, iron);
        box(x - 4.1, 1.394, z + s * 0.84, 0.36, 0.112, 0.36, brass);
    }
}

function gallery(box, x, y, z, width, depth, rail = iron) {
    for (const s of [-1, 1]) {
        box(x, y, z + s * depth, width * 2 + 0.16, 0.167, 0.74, iron);
        box(x, y + 0.93, z + s * depth, width * 2 + 0.08, 0.087, 0.081, rail);
        const count = Math.ceil(width * 1.8);
        for (let i = 0; i <= count; i++)
            box(x - width + (i * 2 * width) / count, y + 0.53, z + s * depth, 0.072, 0.91, 0.072, rail);
        box(x + s * width, y, z, 0.62, 0.16, depth * 2, iron);
        box(x + s * width, y + 0.93, z, 0.084, 0.085, depth * 2, rail);
        box(x + s * width, y + 0.53, z, 0.072, 0.92, 0.07, rail);
    }
}

function millhouse(box, pane, x, z) {
    const slate = 0x505c5c;
    for (const s of [-1, 1]) {
        for (const k of [-1, 1]) {
            box(x + s * 2.438, 4, z + k * 2.434, 0.242, 8.05, 0.272, timber);
            for (const y of [2.26, 5.68]) {
                const a = x + s * 2.54,
                    b = z + k * 1.16;
                box(a, y, b, 0.178, 1.81, 1.41, timber);
                pane(a + s * 0.096, y, b, 0.047, 1.41, 1.08);
                box(a + s * 0.15, y, b, 0.082, 1.53, 0.1, timber);
                box(a + s * 0.15, y + 0.18, b, 0.082, 0.107, 1.14, timber);
                box(a + s * 0.08, y - 0.922, b, 0.36, 0.127, 1.66, slate);
            }
        }
        for (const y of [0.42, 3.945, 7.44]) box(x + s * 2.49, y, z, 0.29, 0.26, 5.25, y < 1 ? slate : timber);
        for (let j = 0; j < 6; j++) {
            box(x, 9.17 + j * 0.34, z + s * (2.68 - j * 0.43), 6.34, 0.138, 0.76, slate, 0.85 + (j % 3) * 0.06);
            for (const k of [-1, 1])
                box(x + k * 3, 8.91 + j * 0.34, z + s * (2.68 - j * 0.43), 0.27, 0.41, 0.569, timber);
        }
    }
    box(x, 11.01, z, 6.48, 0.16, 0.57, timber);
    box(x + 1.65, 10.51, z + 0.93, 0.69, 3.14, 0.91, oxide);
    box(x + 1.65, 12.12, z + 0.93, 0.87, 0.23, 1.05, slate);
    box(x, 3.4, z - 3.006, 0.77, 0.77, 1.92, iron);
    box(x, 3.4, z - 4.01, 0.41, 0.41, 0.19, brass);
}

export function landmarkDetail(w, box, lit, fires, pane = (...shape) => box(...shape, 0xfff1d8)) {
    const [x, z, type] = w.site.landmark;
    if (type === 'light') {
        launch(box, lit, fires, w.site.water + 6.6, pane);
        gallery(box, x, 19.26, z, 2.13, 2.13);
        for (const s of [-1, 1])
            for (const k of [-1, 1]) box(x + s * 1.35, 20.35, z + k * 1.35, 0.17, 2.24, 0.17, iron);
        box(x, 23.72, z, 0.108, 1.71, 0.108, iron);
        lit(x, 24.59, z, 0.179, 0.209, 0.179, 0xeb6140);
        for (let i = 0; i < 5; i++) {
            const l = 2.55 - i * 0.26;
            box(x - l, 2.63 + i * 3.23, z, 0.146, 1.04, 0.71, iron);
            pane(x - l - 0.085, 2.63 + i * 3.23, z, 0.11, 0.77, 0.44);
        }
    } else if (type === 'pump') {
        gallery(box, x, 14.01, z, 3.54, 3.54, oxide);
        for (const s of [-1, 1]) {
            box(x + s * 1.04, 17.33, z - 0.92, 0.28, 6.51, 0.28, iron);
            box(x + s * 2.88, 6.03, z - 1.6, 0.41, 5.51, 0.41, oxide);
            for (let j = 0; j < 4; j++) box(x + s * 2.88, 3.67 + j * 1.41, z - 1.6, 0.53, 0.17, 0.53, iron);
        }
        box(x, 20.28, z - 0.918, 2.63, 0.37, 0.45, iron);
        box(x, 19.51, z - 1.74, 0.61, 0.62, 2.21, iron);
        box(x, 19.96, z - 0.918, 0.31, 0.31, 0.31, iron);
        for (let i = -5; i <= 5; i++) box(x + i * 0.53, 12.37, z - 3.34, 0.33, 1.04, 0.18, 0x645548);
    } else if (type === 'dome') {
        gallery(box, x, 11.67, z, 3.87, 3.87, brass);
        for (const s of [-1, 1]) {
            box(x, 16.78, z + s, 1.63, 2.31, 0.41, iron);
            for (let i = -1; i <= 1; i++)
                for (const y of [5.41, 9.37]) {
                    box(x + s * 3.03, y, z + i * 1.86, 0.22, 2.19, 1.23, iron);
                    pane(x + s * 3.151, y, z + i * 1.86, 0.048, 1.83, 0.87);
                    box(x + s * 3.17, y, z + i * 1.86, 0.09, 0.16, 0.99, brass);
                }
        }
        box(x, 17.43, z, 0.91, 0.91, 2.71, brass);
    } else if (type === 'mill') {
        millhouse(box, pane, x, z);
        fires.push({ x: x + 1.65, y: 12.21, z: z + 0.93, nx: 0, nz: 0, size: 0.56, steam: true });
    } else if (type === 'forge') {
        for (const y of [8.44, 15.48]) {
            gallery(box, x, y, z, 3.51, 1.35, 0xd18d37);
            // Brackets through the brickwork carry the walkway.
            for (const k of [-1, 0, 1]) box(x + k * 2.3, y - 0.14, z, 0.22, 0.14, 3.3, iron);
        }
        for (const k of [-1, 0, 1]) {
            const a = x + k * 2.3;
            for (let j = 0; j < 7; j++) {
                const w = 2.01 - 0.132 * j;
                box(a, 8.74 + j * 2.01, z, w, 0.16, w, iron);
            }
            box(a, 22.07, z, 1.48, 0.29, 1.48, iron);
            lit(a, 22.32, z - 0.693, 0.24, 0.22, 0.21, 0xff3923);
        }
        for (const s of [-1, 1]) {
            box(x + s * 3.14, 6.56, z - 0.26, 0.43, 11.13, 0.45, oxide);
            for (let n = 0; n < 9; n++) box(x + s * 3.14, 1.27 + n * 1.31, z - 0.26, 0.51, 0.18, 0.561, iron);
            box(x + s * 2.784, 12.07, z - 0.26, 1.16, 0.494, 0.47, oxide);
        }
    } else if (type === 'cable') {
        box(x, 7.648, z, 6.43, 0.27, 6.42, timber);
        box(x, 7.83, z, 6.6, 0.14, 6.57, 0xe6eaf0);
        box(x, 16.28, z, 11.3, 0.28, 1.72, 0xe9edf2);
        for (const s of [-1, 1]) {
            box(x - 2.56, 4.52, z + s * 1.08, 0.24, 1.83, 1.16, timber);
            pane(x - 2.71, 4.52, z + s * 1.08, 0.09, 1.45, 0.892);
            box(x, 15.71, z + s * 1.6, 1.17, 0.27, 2.25, iron);
            for (let i = -1; i <= 1; i++) box(x + i * 0.43, 15.95, z + s * 2, 0.34, 0.47, 0.35, oxide);
        }
    }
}

export function telescope(device) {
    for (let i = 0; i < 5; i++) {
        const d = 1.85 - 0.15 * i;
        device.box(-4.16 + i * 1.52, 0, 0, 1.53, d, d, i % 2 ? 0x3e756e : 0x52847c);
        device.box(-4.87 + i * 1.52, 0, 0, 0.189, d + 0.14, d + 0.14, brass);
    }
    device.box(-5.12, 0, 0, 0.48, 2.21, 2.21, iron);
    device.box(-5.39, 0, 0, 0.12, 1.82, 1.82, brass);
    device.box(-5.48, 0, 0, 0.093, 1.45, 1.45, 0x193549);
    device.box(-5.54, 0.379, 0.36, 0.079, 0.26, 0.35, 0x7bc2c2);
    device.box(2.94, 0, 0, 0.71, 0.57, 0.57, iron);
    device.box(3.35, 0, 0, 0.24, 0.77, 0.77, brass);
}

export function blades(rotor) {
    rotor.box(0, 0, 0, 0.95, 0.95, 0.87, oxide);
    rotor.box(0, 0, -0.52, 0.41, 0.41, 0.23, brass);
    for (let i = 0; i < 14; i++) {
        const a = (i * Math.PI) / 7,
            c = Math.cos(a),
            s = Math.sin(a);
        for (let j = 0; j < 13; j++) {
            const r = 0.41 + j * 0.262,
                d = j < 6 ? 0.274 : 0.326 + (j - 6) * 0.059;
            rotor.box(c * r, s * r, -j * 0.009, d, d, 0.13, j < 6 ? iron : j >= 11 ? oxide : ivory);
        }
    }
}

import { random } from './maps.js';
export function canopy(w, B, select, selectBlock, section) {
    for (const _ of canopySteps(w, B, select, selectBlock, section)) { /* draw immediately */ }
}

export function* canopySteps(w, B, select, selectBlock, section) {
    const rng = random(w.index + 64021),
        dry = w.index < 3,
        winter = w.site.mood === 'snow';
    const iris = [0x30432c, 0x354b29, 0x49612f, 0x657934, 0x7d913c, 0x98a84c, 0xb6b95d];
    const bark = [0x463930, 0x523c28, 0x624936, 0x826149];
    const leaf = (light) =>
        winter && light > 0.68 ? 0xc1ced0 : iris[Math.floor(Math.min(6, Math.max(0, light * 6.9)))];
    function tuft(x, h, z, r, tone, dense) {
        B(x, h, z, r * 1.43, 0.799 * r, r * 1.36, leaf(tone * 0.55 + 0.08), 0.8);
        const step = 0.129;
        for (let i = 0; i < dense; i++) {
            const a = i * 2.3999,
                rad = r * (0.42 + rng() * 0.519),
                yy = (rng() - 0.48) * 1.01 * r;
            const xx = Math.sin(a) * rad,
                zz = Math.cos(a) * rad,
                s = step * (1 + Math.floor(rng() * 2.9));
            const bright = tone + (0.29 * yy) / r + (0.13 * xx) / r + rng() * 0.47 - 0.267;
            B(
                x + Math.round(xx / step) * step,
                h + Math.round(yy / step) * step,
                z + Math.round(zz / step) * step,
                s,
                s * 0.87,
                s * 0.95,
                leaf(bright),
                0.77 + 0.39 * rng(),
            );
        }
    }
    for (const [i, [x, z]] of w.site.trees.entries()) {
        yield;
        select?.(i);
        const height = w.trees?.[i]?.h ?? 4.55 + rng() * 1.7;
        for (let k = 0; k < 14; k++) {
            const r = 0.57 - k * 0.023;
            B(x, ((k + 0.5) * height) / 14, z, r, height / 13.7, r, bark[Math.floor(rng() * 4)]);
            for (let s = 0; s < 3; s++)
                B(
                    x + (Math.cos(s * 2.094 + k * 0.24) * r) / 2,
                    ((k + 0.52) * height) / 14,
                    z + (Math.sin(s * 2.094 + k * 0.24) * r) / 2,
                    0.081,
                    height / 14,
                    0.09,
                    bark[(s + k) % 4],
                );
        }
        section?.('ground');
        for (let i = 0; i < 10; i++) {
            const a = i * 2.3999;
            for (let k = 0; k < 4; k++)
                B(
                    x + Math.cos(a) * (0.34 + k * 0.11),
                    0.268 - 0.06 * k,
                    z + Math.sin(a) * (0.34 + k * 0.11),
                    0.23,
                    0.27 - k * 0.02,
                    0.24,
                    bark[i % 3],
                );
        }
        for (let i = 0; i < 118; i++) {
            const a = i * 2.39,
                r = 0.57 + rng() ** 2 * 2.84;
            const xx = x + Math.sin(a) * r,
                zz = z + Math.cos(a) * r;
            if (rng() < 0.72)
                B(xx, 0.026, zz, 0.049 + rng() * 0.142, 0.018, 0.068 + rng() * 0.058, leaf(0.14 + rng() * 0.7));
            else B(xx, 0.036, zz, 0.04 + rng() * 0.096, 0.039 + rng() * 0.044, 0.09, bark[i % 4]);
        }
        for (let i = 0; i < 37; i++) {
            const a = i * 2.39;
            const xx = x + Math.sin(a) * 1.17,
                zz = z + Math.cos(a) * 1.17;
            for (let j = 0; j < 4; j++) {
                const yy = rng() * 0.29 + 0.08,
                    sx = xx + rng() * 0.22,
                    sz = zz + rng() * 0.32;
                B(sx, yy * 0.5, sz, 0.037, yy, 0.041, leaf(0.36 + rng() * 0.47));
                if (j === 0 && !winter) B(sx, yy, sz, 0.057, 0.092, 0.068, i % 2 ? 0xf0cd67 : 0xfa9161);
            }
        }
        section?.('crown');
        if (w.pass) {
            // Stacked sprays bend down beneath their snow caps. The branch
            // boxes share the trunk transform when the tree comes down.
            const needles = [0x1d3436, 0x29413f, 0x36554c, 0x4b6252];
            for (let tier = 0; tier < 11; tier++) {
                const h = height * (0.38 + tier * 0.076);
                const span = (1 - tier / 12) * 1.98;
                for (let k = 0; k < 10; k++) {
                    const angle = k * 0.628 + tier * 2.4;
                    const length = span * (0.68 + rng() * 0.34);
                    for (let j = 0; j < 5; j++) {
                        const t = (j + 0.4) / 5;
                        const u = x + Math.cos(angle) * length * t, v = z + Math.sin(angle) * length * t;
                        const y = h - t * length * 0.32;
                        const size = 0.27 + length * (0.24 - t * 0.147);
                        B(u, y, v, size, 0.29, size, needles[(k + tier) % 4]);
                        if (j < 4 || rng() < 0.59)
                            B(u, y + 0.183, v, size + 0.022, 0.13, size + 0.022, 0xe9f3f6, 0.85 + rng() * 0.15);
                    }
                }
            }
            continue;
        }
        if (dry) {
            for (let i = 0; i < 22; i++) {
                const a = i * 2.3999,
                    dx = Math.sin(a),
                    dz = Math.cos(a),
                    r = 2.14 + rng() * 1.38;
                let y = height,
                    rise = (i % 3) * 0.51 + 0.61;
                for (let j = 0; j < 12; j++) {
                    const t = j / 11,
                        xx = x + dx * r * t,
                        zz = z + dz * r * t;
                    y = height + t * (1 - t) * rise * 3.35 - (i % 3 == 0 ? 1.49 : 0.65) * t;
                    B(xx, y, zz, 0.33, 0.13, 0.32, leaf(0.2 + 0.53 * (1 - t)));
                    if (j < 2) continue;
                    for (let s of [-1, 1]) {
                        const len = (0.09 + 0.49 * Math.sin(t * 2.87)) * (0.51 + rng() * 0.56);
                        B(
                            xx + dz * len * 0.44 * s + dx * 0.096,
                            y - 0.11,
                            zz - dx * len * 0.44 * s + dz * 0.096,
                            0.16 + Math.abs(dz) * len,
                            0.11,
                            0.16 + Math.abs(dx) * len,
                            leaf(0.25 + 0.47 * rng()),
                        );
                        if (j % 2 === 1)
                            B(
                                xx + dz * len * 0.8 * s + dx * 0.193,
                                y - 0.23,
                                zz - dx * len * 0.8 * s + dz * 0.193,
                                0.174,
                                0.21,
                                0.169,
                                leaf(0.12 + 0.46 * rng()),
                            );
                    }
                }
            }
            for (let j = 0; j < 15; j++)
                B(
                    x + 0.31 * Math.cos(j * 2.39),
                    height - 0.39 - rng() * 0.18,
                    z + 0.31 * Math.sin(j * 2.39),
                    0.16,
                    0.19,
                    0.15,
                    0x876038,
                );
        } else {
            for (let j = 0; j < 19; j++) {
                const a = j * 2.39,
                    r = (1 - j / 23) * 1.54;
                const h = height - 1.82 + j * 0.214;
                for (let n = 0; n < 5; n++)
                    B(
                        x + Math.cos(a) * r * n * 0.21,
                        h - 0.79 + n * 0.162,
                        z + Math.sin(a) * r * n * 0.21,
                        0.22,
                        0.24,
                        0.21,
                        bark[n % 3],
                    );
                tuft(x + Math.cos(a) * r, h, z + Math.sin(a) * r, 0.63 + r * 0.33, 0.235 + j * 0.022, 49);
            }
        }
        section?.('ground');
        for (let j = 0; j < 10; j++)
            tuft(
                x + Math.cos(j * 2.4) * 0.79,
                0.188 + rng() * 0.19,
                z + Math.sin(j * 2.4) * 0.82,
                0.38 + rng() * 0.24,
                0.34 + rng() * 0.29,
                17,
            );
    }
    if (selectBlock === false) return;
    for (const [i, [x, z, wid, dep, h]] of w.site.blocks.entries()) {
        selectBlock?.(i);
        for (let sign of [-1, 1]) {
            for (let face of [-1, 1]) {
                const u = x + sign * (wid * 0.5 + 0.35),
                    v = z + face * (dep * 0.5 - 0.86);
                if (rng() < 0.73) {
                    for (let n = 0; n < 8; n++) {
                        const d = v - n * face * 0.35;
                        if (Math.abs(d - z) < 1.9) break;
                        tuft(u, 0.161 + rng() * 0.19, d, 0.219 + 0.156 * rng(), 0.19 + 0.45 * rng(), 11);
                        if (!winter)
                            for (let k = 0; k < 3; k++) {
                                const yy = rng() * 0.245 + 0.29;
                                B(u + sign * 0.199, yy / 2, d + k * 0.07, 0.04, yy, 0.045, 0x51672a);
                                B(
                                    u + sign * 0.199,
                                    yy,
                                    d + k * 0.07,
                                    0.093,
                                    0.092,
                                    0.097,
                                    k === 1 ? 0xe2bb58 : 0xb9412b,
                                );
                            }
                    }
                }
                if (rng() < 0.42) {
                    const r = 1 + rng() * 0.53;
                    for (let j = 0; j < 28; j++) {
                        const dh = r * rng() * rng() * 1.55;
                        B(
                            u + sign * 0.04,
                            h - 0.19 - dh,
                            v + (rng() - 0.5) * Math.max(0.09, 0.89 - dh * 0.39),
                            0.19 + rng() * 0.116,
                            0.219,
                            0.172,
                            leaf(0.24 + rng() * 0.62),
                        );
                    }
                }
            }
        }
    }
}

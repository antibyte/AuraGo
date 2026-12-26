/* Runenpfad's two framing planes. The upper spans hang behind the actors.
   Floor silhouettes scroll faster than terrain and never cover a landing. */
(function (root) {
    'use strict';
    const F = root.RunenpfadPixelForms;
    const { ink, iron, leaves, brass, bark, amethyst, frost, sand, ivory, rose } = F;
    const TAU = Math.PI * 2;
    const LAMPS = [
        [0xff9730, 0xffdb65, 0xffffce], [0x6a65ff, 0x6deafd, 0xcaffff],
        [0xff4738, 0xffaf3d, 0xfffde3], [0x20bfee, 0x4cffe5, 0xe7fff9],
        [0xfd3513, 0xff9025, 0xffecab], [0xff8e75, 0xffd574, 0xffffde]
    ];

    function spray(p, x, y, length, dx, dy, mat, shade) {
        const { line, dot, rng } = p;
        const bend = rng(5);
        let lx = x, ly = y;
        for (let j = 1; j <= length; j++) {
            const u = j / length;
            const tx = x + j * dx, ty = y + j * dy - 4 * u * (1 - u) * bend;
            line(lx, ly, tx, ty, mat, 3, shade);
            if (j % 2) {
                for (const sign of [-1, 1]) {
                    const len = (1 - u) * (3 + rng(5)) + 1;
                    const a = tx + (dx * 0.63 - sign * dy) * len;
                    const b = ty + (dy * 0.63 + sign * dx) * len;
                    line(tx, ty, a, b, mat, 3.5, shade);
                    if (len > 2) line(tx + sign, ty, a - dx, b - dy, mat, 3, shade);
                    dot(a, b, mat, 3, shade + 1);
                }
            }
            lx = tx; ly = ty;
        }
    }

    function foliage(p, x, y, radius, mat, shade) {
        const { rng, oval, line } = p;
        oval(x, y, radius, Math.ceil(radius * 0.57), mat, 2, shade - 1);
        for (let i = 0; i < radius; i++) {
            const a = rng(360) * TAU / 360;
            const r = radius * (0.32 + rng(75) / 100);
            const px = x + Math.cos(a) * r;
            const py = y + Math.sin(a) * r * 0.63;
            const b = 3 + rng(5);
            oval(px, py, b + rng(5), b, mat, 3, shade);
            if (i % 4 !== 0) continue;
            // A common catchlight along the crown keeps each group legible in silhouette.
            oval(px + 1, py - b + 1, b, 3, mat, 5, shade + 1);
            line(px + 1, py - b - 1, px + b, py - b + 1, mat, 6, shade + 2);
        }
    }

    function bough(p, icy) {
        const { dot, rng, oval, line, lamp } = p;
        const wood = icy ? ink : bark;
        // A fork under compression. The small branches rise before the tips fall away.
        for (let x = 0; x < 198; x++) {
            const u = x / 198;
            const y = 73 - 63 * (1 - Math.cos(u * Math.PI)) / 2 + 3 * Math.sin(u * 9);
            const width = 2 + 23 * (1 - u) ** 2;
            for (let j = -Math.ceil(width); j <= width; j++) {
                const grain = Math.sin(j * 1.6 + Math.sin(u * 16));
                const z = 2 + 0.6 * Math.sqrt(Math.max(0, width * width - j * j));
                dot(x, y + j, wood, z + grain * 0.55, j > 0 ? -2 : -1);
            }
            if (x % 18 === 0) {
                line(x, y, x + 17, y - 25, wood, 4, -1);
                line(x + 16, y - 25, x + 38, y - 29, wood, 4, 0);
            }
        }
        if (icy) {
            for (let i = 0; i < 29; i++) {
                const x = rng(164), y = 41 + 32 * Math.cos(x * Math.PI / 198);
                p.shard(x, y, 1 + rng(4), 10 + rng(23), rng(4) - 1, frost, 3, -1);
                spray(p, x, y, 9 + rng(14), -0.8, 0.46, ink, -1);
                oval(x, y - 6, 9 + rng(9), 4 + rng(4), frost, 3, -1);
            }
        }
        for (let i = 0; i < 19; i++) {
            const x = rng(198);
            const y = rng(22) + 17 + 32 * Math.cos(x * Math.PI / 198);
            foliage(p, x, y, 9 + rng(15), icy ? ink : (i % 6 === 0 ? rose : leaves), -2);
            if (icy) oval(x, y - 7, 9 + rng(12), 6, frost, 3, -2);
        }
        for (let i = 0; i < 4; i++) {
            const x = rng(66);
            const y = 75 + rng(17) - Math.floor(x * 0.51);
            foliage(p, x, y, 7 + rng(9), icy ? ink : leaves, -2);
            if (icy) p.shard(x, y, 3, 10 + rng(17), -1, frost, 4, -1);
        }
        lamp(126, 80, 62, icy ? 0x37b9f1 : 0xd4671b);
    }

    // Paired leaves sit along a flexible stem. Each joint follows its parent
    // with a delay, the tip trailing about half a second behind the root.
    function ivy(g, cache, variant, wind, t) {
        const rng = F.random(2947 * variant + 71);
        const sprig = cache.get('ivy', 13, 11, 0, p => {
            for (const sign of [-1, 1]) {
                const y = sign < 0 ? 2 : 6;
                p.oval(6 + sign * 2, y + 1, 2, 2, leaves, 2, -1);
                p.line(6, y, 6 + sign * 5, y + 3, leaves, 4, -1);
                p.dot(6 + sign * 4, y + 2, leaves, 4);
            }
        });
        if (!sprig) return;
        g.fillStyle = '#0c2529';
        for (let i = 0; i < 12; i++) {
            const x = 7 + i * 14 + rng(11);
            const y = Math.round(41 + 32 * Math.cos(x * Math.PI / 198));
            const joints = 2 + rng(5);
            let px = x;
            for (let j = 0; j < joints; j++) {
                const gust = wind * 1.65 + 0.88 * Math.sin(t * TAU / 3 + x - j * 0.66);
                const d = Math.round((gust + (rng(3) - 1) * 0.8) * (j + 1) / joints);
                g.fillRect(px, y + j * 8, 1, 5);
                g.fillRect(px + Math.sign(d), y + j * 8 + 4, 1, 3);
                px += d;
                g.fillRect(px, y + j * 8 + 6, 1, 3);
                g.drawImage(sprig, px - 6, y + j * 8);
            }
        }
    }

    function vault(p, world) {
        const { line, box, dot, rng, lamp } = p;
        const mat = world === 2 ? sand : world === 4 ? iron : ivory;
        // Radial voussoirs, with joints converging at the arch centre.
        const radius = 158;
        for (let x = 0; x < 210; x++) {
            for (let y = 0; y < 130; y++) {
                const dx = 187 - x, dy = 167 - y;
                const d = Math.hypot(dx, dy) - radius;
                if (d < 0 || y > 115 - x * 0.62 - (Math.floor(x / 8) % 3) * 3) continue;
                const along = Math.atan2(dx, dy) * 186;
                const k = Math.floor(along / 21);
                const seam = along - k * 21;
                const ridge = d < 3 || (d > 8 && d < 11) || (d > 23 && d < 26);
                const z = ridge ? 6 : (seam < 1.5 ? 1 : 4);
                const band = d > 12 && d < 22 && Math.abs(seam - 10) + Math.abs(d - 17) < 5;
                dot(x, y, ridge || band ? brass : mat, z, d > 26 ? -2 : -1 - (k % 3 === 0 ? 1 : 0));
            }
        }
        if (world !== 4) {
            for (let i = 0; i < 15; i++) {
                const x = rng(79), y = 82 + rng(23) - x * 0.57;
                if (world === 2) {
                    box(x, y, 4 + rng(17), 3 + rng(6), mat, 3, -2);
                    line(x, y - 4, x + 3, y + 7, mat, 1, -2);
                } else {
                    foliage(p, x, y - 7, 8 + rng(9), i % 2 ? ivory : rose, -1);
                    for (let j = 0; j < 16 + rng(17); j++) {
                        if (rng(5)) box(x + rng(6), y + j, 1 + rng(4), 3, rose, 4, 0);
                    }
                }
            }
        }
        lamp(126, 80, 64, 0xff8b2a);
    }

    function ceiling(p, world) {
        if (world === 0 || world === 3) return bough(p, world === 3);
        if (world !== 1) return vault(p, world);
        const { rng, shard, lamp } = p;
        for (let i = 0; i < 52; i++) {
            const x = rng(205), len = 17 + rng(26) + Math.floor(72 * (1 - x / 205) ** 2);
            shard(x, 0, 4 + rng(14), len, rng(24) - 9, i % 5 === 0 ? frost : amethyst, 1, -1);
        }
        for (let x = 0; x < 194; x += 2 + rng(9)) {
            shard(x, -4, 8 + rng(14), Math.floor(13 + rng(16) + 49 * (1 - x / 195) ** 2), rng(28) - 3, ink, 3, -1);
        }
        lamp(126, 80, 87, 0x518fff);
    }

    // Alternate spans carry an open brass moon with an enamel drop.
    function charm(p, world) {
        const { dot, line, oval } = p;
        const metal = world === 3 ? frost : brass;
        for (let j = -10; j <= 10; j++) {
            for (let i = -10; i <= 10; i++) {
                const d = Math.hypot(i, j);
                const cut = Math.hypot(i + 4, j + 2);
                if (d > 10 || cut < 9) continue;
                const relief = Math.min(10 - d, cut - 9);
                dot(12 + i, 15 + j, metal, 3 + relief, relief > 1 ? 1 : 0);
            }
        }
        line(12, 0, 12, 6, metal, 4);
        line(11, 0, 11, 4, iron, 2);
        oval(12, 4, 2, 2, metal, 5);
        for (let i = -3; i <= 3; i++) {
            const span = 3 - Math.abs(i);
            line(10 - span, 15 + i, 10 + span, 15 + i, LAMPS[world][span > 1 ? 1 : 0]);
        }
        line(10, 14, 10, 16, LAMPS[world][2]);
        line(12, 24, 12, 28, metal, 4);
        oval(12, 29, 1, 2, LAMPS[world][0], 4);
    }

    function pendant(p, world) {
        const { dot, line, oval, box, shard, lamp } = p;
        const glass = LAMPS[world], metal = world === 3 ? frost : brass;
        if (world === 1 || world === 3) {
            shard(12, 9, 6, 20, -1, world === 1 ? amethyst : frost, 3);
            shard(12, 9, 3, 15, -1, glass[1], 4);
            line(11, 10, 11, 21, glass[2]);
        } else {
            oval(12, 17, 7, 10, iron, 2);
            for (let j = -8; j <= 8; j++) {
                const width = 6 - Math.floor(Math.abs(j) / 3);
                for (let i = -width; i <= width; i++) {
                    const d = Math.abs(i) + Math.abs(j) * 0.55;
                    dot(12 + i, 17 + j, glass[d < 3 ? 2 : d < 6 ? 1 : 0], 4);
                }
                if (Math.abs(j) < 6) {
                    dot(8, 17 + j, metal, 5);
                    dot(16, 17 + j, metal, 5);
                }
            }
            box(6, 24, 13, 2, metal, 5);
            box(9, 26, 7, 2, metal, 4);
            box(11, 28, 3, 3, metal, 3);
            dot(12, 31, glass[1]);
        }
        oval(12, 3, 3, 3, metal, 2);
        oval(12, 3, 1, 1, ink, 1);
        for (let j = 1; j < 6; j++) {
            box(12 - j * 2, j + 4, j * 4 + 1, 1, j === 5 ? metal : iron, 6 - j * 0.6);
            dot(12 - j, j + 4, metal, 5);
            dot(12 + j, j + 4, metal, 5);
        }
        lamp(12, 17, 13, world === 1 || world === 3 ? 0x224266 : 0x91370c);
    }

    function gear(p, r) {
        const { dot } = p;
        for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
            const d = Math.hypot(x, y), angle = Math.atan2(y, x);
            const spoke = Math.abs(Math.sin(angle * 4) * d) < 7;
            const tooth = Math.cos(angle * (r > 30 ? 24 : 16)) > 0;
            if (d > r - (tooth ? 0 : 5) || (d < r - 12 && !spoke && d > r * 0.29)) continue;
            const trim = Math.abs(d - r + 8) < 1.5 || Math.abs(d - 9) < 1.5;
            dot(x + r, y + r, trim ? brass : iron, trim ? 4 : 2, -1);
        }
    }

    // At the foot of the woodland cliff favour the ochre of roots and bracken.
    // Cool blue belongs to the open air visible through gaps in that level.
    const rootShade = [0x100b09, 0x170e0c, 0x251517, 0x301b19, 0x452a21, 0x643a28, 0x895432];
    const bracken = [0x120f08, 0x1b200e, 0x2e3113, 0x444a19, 0x60652b, 0x8c873a, 0xcfb254];
    function undergrowth(p, world) {
        const { w, h, dot, line, oval, rng, shard } = p;
        const mat = [bracken, amethyst, sand, frost, iron, ivory][world];
        const shadow = world === 0 ? rootShade : ink;
        for (let x = 0; x < w; x++) {
            const y = h - Math.round((0.3 + Math.sin(x * 0.045) * 0.07) * h * Math.sin(x * Math.PI / w));
            line(x, y, x, h, shadow, 2, -3);
        }
        for (let n = 0; n < 34; n++) {
            const x = rng(w);
            const len = Math.floor((5 + rng(40)) * Math.sin(Math.PI * x / w)) + 3;
            const y = h - rng(4);
            const tilt = x > w / 2 ? 1 : -1;
            if (world === 0 || world === 5 || world === 2) {
                if (world === 2) {
                    const d = rng(24) * tilt;
                    for (let j = 0; j < len; j++) {
                        const s = 1 - j / len;
                        line(x + d * s - 5 * s, y - j, x + d * s + 5 * s, y - j, mat, 2, -3);
                    }
                } else spray(p, x, y, len, (0.25 + rng(8) * 0.1) * tilt, -0.85, n % 3 ? shadow : mat, -3);
            } else if (world === 4) {
                const radius = 4 + rng(12);
                oval(x, y, radius + 1, len, iron, 2, -3);
                oval(x, y - len * 0.76, radius, 3, n % 3 ? iron : brass, 2, -3);
            } else {
                shard(x, y, Math.ceil(len / 5), -len, tilt * (3 + rng(9)), n % 3 ? ink : mat, 2, -3);
            }
        }
        if (world !== 0 && world !== 5) return;
        for (let n = 0; n < 8; n++) {
            const x = w / 2 - 36 + rng(72), y = h - 10 - rng(16);
            line(x, y, x - 4, h, mat, 2, -2);
            const petal = world === 0 ? 0xe2973f : 0xe7a6bb;
            oval(x, y, 2, 1, petal, 4);
            dot(x, y - 1, 0xffe6ab);
        }
    }

    // Pin each row of folded fabric to the arch. Reuse its resolved normals in the wind.
    function pennant(g, cache, x, y, n, t, world) {
        const len = 42 + (n % 4) * 7;
        const cloth = cache.get('silk' + len, 15, len, n, p => {
            for (let j = 0; j < len; j++) {
                const width = Math.min(7, len - j);
                for (let u = -width; u <= width; u++) {
                    const trim = j === 4 || j === len - 10 || Math.abs(u) === width ||
                        Math.abs(u) + Math.abs(j - len + 19) === 5;
                    const z = 4 + 1.5 * Math.sin(u * 0.67 + 0.04 * j);
                    p.dot(7 + u, j, trim ? brass : world === 2 ? rose : frost, z, trim ? 1 : -1);
                }
            }
        });
        if (!cloth) return;
        const pull = F.wind(n * 20, t);
        let edge = 0, prev = 0;
        for (let j = 1; j <= len; j++) {
            const v = j / len;
            const dx = Math.round(v * (pull * 6 + 4 * Math.sin(v * 5 + t * TAU / 3 + n)));
            if (dx === prev && j !== len) continue;
            g.drawImage(cloth, 0, edge, 15, j - edge, x - 7 + prev, y + edge, 15, j - edge);
            prev = dx;
            edge = j;
        }
    }

    function chain(g, x, y, length, dx) {
        for (let j = 0; j <= length; j += 3) {
            const a = x + Math.round(dx * j / length), b = y + j;
            g.fillStyle = '#171126';
            g.fillRect(a - 1, b, 3, 4);
            g.fillStyle = j % 2 ? '#9a6242' : '#dfa456';
            g.fillRect(a - (j % 2), b, 1, 3);
            g.fillRect(a, b + 3, 1, 1);
        }
    }

    function create(h) {
        const g = h.ctx;
        const cache = F.cache(g);
        const lamps = [];
        let last = -1;
        function canopy(world, variant, wind, t, rear, small) {
            const img = cache.get('vault' + variant, 222, 130, variant * 2947 + world, p => ceiling(p, world));
            if (!img) return;
            if (world === 4 && !rear) {
                for (const [radius, x, y, ratio] of [[43, 42, 48, 1], [29, 109, 38, -1.5]]) {
                    const wheel = cache.get('gear' + radius, radius * 2 + 1, radius * 2 + 1, 17, p => gear(p, radius));
                    if (!wheel) continue;
                    g.save();
                    g.translate(x, y);
                    g.rotate(Math.floor(t * 15) / 15 * ratio * TAU / 38);
                    g.drawImage(wheel, -radius, -radius);
                    g.restore();
                }
            }
            if (world === 0) ivy(g, cache, variant, wind, t);
            if (rear) {
                g.drawImage(img, 0, 0);
                return;
            }
            if (world === 2 || world === 5) {
                pennant(g, cache, 67, 32, variant, t, world);
                pennant(g, cache, 88, 21, variant + 1, t, world);
            }
            const x = (small ? 74 : 126) + (variant - 1) * 7;
            const y = (small ? 58 : 68) + (variant * 5) % 17;
            const dx = Math.round(wind * 5);
            chain(g, x, 0, y + 3, dx);
            g.drawImage(img, 0, 0);
            const fixture = cache.get(small ? 'charm' : 'pendant', 25, 34, 3, p => small ? charm(p, world) : pendant(p, world));
            if (!fixture) return;
            const a = (small ? 0.37 : 0.62) + Math.sin(variant + t * TAU / 3) * 0.09 + Math.cos(t * TAU) * 0.04;
            const rgb = LAMPS[world][0];
            const tone = 'rgba(' + (rgb >> 16) + ',' + ((rgb >> 8) & 255) + ',' + (rgb & 255) + ',1)';
            g.save();
            g.globalCompositeOperation = 'lighter';
            h.drawGlow(x + dx, y + 17, small ? 27 : 52, tone, a * 0.39);
            g.restore();
            g.drawImage(fixture, x + dx - 12, y);
            g.save();
            g.globalCompositeOperation = 'lighter';
            h.drawGlow(x + dx, y + 17, small ? 10 : 14, tone, a * 0.54);
            for (let j = 0; j < 5; j++) {
                const phase = t * TAU / 6 + j * 2.4;
                g.fillStyle = j % 2 ? tone : '#fffcc3';
                g.fillRect(x + Math.round(Math.cos(phase) * (12 + j * 4)), y + 13 + Math.round(Math.sin(phase * 2) * 19), 1, 2);
            }
            g.restore();
            return { x: x + dx, y: y + 17, color: '#' + rgb.toString(16).padStart(6, '0'), intensity: a };
        }

        function drawSky(sim, v, w, hgt) {
            const world = sim.stage.worldIndex;
            lamps.length = 0;
            if (world !== last) { last = world; cache.clear(); }
            const t = F.clock(sim, v);
            // On a portrait screen the HUD occupies the entire first row of the painting.
            // Let a single side of the arch hang just below that row, clear of the astrolabe.
            const portrait = hgt >= 580 && w < hgt * 0.8;
            const scale = Math.max(1, Math.round(Math.min(w / (portrait ? 195 : 378), hgt / 342)));
            const width = w / scale;
            const offset = (v.sx - sim.stage.tileSize) * v.zoom * 0.64 / scale;
            const period = Math.min(650, Math.max(465, width + 10));
            const anchor = portrait ? (hgt < 752 ? -110 : -87) : (width < 440 ? -62 : -5);
            const first = Math.floor((offset - anchor - 215) / period);
            g.save();
            g.imageSmoothingEnabled = false;
            g.scale(scale, scale);
            for (let i = first; i * period + anchor < offset + width + 222; i++) {
                const x = i * period + anchor;
                const flip = i % 2 !== 0;
                const base = x - offset;
                if (base + 222 < 0) continue;
                const variant = ((i + (sim.levelId || 0)) % 4 + 4) % 4;
                const dy = portrait ? Math.round(Math.max(184, hgt * 0.25) / scale) - 85 :
                    (i % 2 === 0 ? 0 : -20) - (variant % 2) * 4;
                g.save();
                g.translate(Math.round(base), dy);
                if (flip) g.scale(-1, 1);
                const wind = F.wind(x, t) * (flip ? -1 : 1);
                if (flip ? base < width : base > 0) {
                    g.save();
                    g.scale(-1, 1);
                    canopy(world, (variant + 2) % 4, -wind, t, true);
                    g.restore();
                }
                const lamp = canopy(world, variant, wind, t, false, flip);
                if (lamp) {
                    lamp.x = (Math.round(base) + (flip ? -lamp.x : lamp.x)) * scale;
                    lamp.y = (dy + lamp.y) * scale;
                    lamp.radius = 68 * scale;
                    lamps.push(lamp);
                }
                g.restore();
            }
            g.restore();
        }

        function drawFront(sim, v, w, hgt) {
            const stage = sim.stage;
            const floor = (stage.groundY - v.sy) * v.zoom;
            const scale = Math.max(1, Math.round(hgt / 350));
            const offset = (v.sx - stage.tileSize) * v.zoom * 1.21 / scale;
            // Keep the entire fringe in the rock face, even when the camera drops into a pit.
            const y = Math.max(Math.round(hgt / scale) - 51, Math.ceil((floor + 42 * v.zoom) / scale));
            if (y * scale >= hgt) return;
            g.save();
            g.imageSmoothingEnabled = false;
            g.scale(scale, scale);
            const period = 259;
            for (let i = Math.floor((offset - 140) / period); i * period - offset < w / scale + 132; i++) {
                const x = Math.round(i * period - offset);
                const k = (i + 12) % 4;
                const fg = cache.get('fringe' + k, 238, 56, k * 709 + 43, p => undergrowth(p, stage.worldIndex));
                if (!fg) continue;
                const top = y + (i % 2 !== 0 ? 15 : -3);
                if (stage.worldIndex === 0 || stage.worldIndex === 5) {
                    // The fronds move at their tips, while their roots stay planted.
                    const bend = Math.round(5 * F.wind(i * period, F.clock(sim, v)));
                    g.save();
                    g.translate(x - 104, top + fg.height);
                    g.transform(1, 0, -bend / fg.height, 1, 0, 0);
                    g.drawImage(fg, 0, -fg.height);
                    g.restore();
                } else g.drawImage(fg, x - 104, top);
            }
            g.restore();
        }
        function screenLights(lights) { lights.push(...lamps); }
        return { drawSky, drawFront, screenLights, dispose: cache.clear };
    }
    root.RunenpfadCanopy = { create };
})(typeof window !== 'undefined' ? window : globalThis);

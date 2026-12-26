/* Small, integer-grid reliefs for Runenpfad. A cell holds a material and height.
   Resolve normals, contact shade and lamp spill once, independent of the camera. */
(function (root) {
    'use strict';

    function random(seed) {
        let n = (seed ^ 0x9e3779b9) >>> 0;
        return function (limit) {
            n = (Math.imul(n, 1664525) + 1013904223) >>> 0;
            return Math.floor(n / 4294967296 * limit);
        };
    }

    // Seven steps from recess to glancing light. The body is in the middle.
    function ramp(s) { return s.split(' ').map(c => parseInt(c, 16)); }
    const brass = ramp('1c1323 452233 83422f ad6735 dc9646 ffce71 fff1ac');
    const iron = ramp('080d1a 101528 222039 37344b 525570 7989a4 a4bfc8');
    const bark = ramp('090e19 141423 241d2a 3a2932 5b3931 835738 a67845');
    const ink = ramp('050c18 081224 101a29 192339 23334b 374e67 507587');
    const leaves = ramp('04121f 071e2b 0b3135 105043 21705a 519155 96be66');
    const frost = ramp('10132e 19234c 253b70 32659a 5eabcc a3e5ee e9fffa');
    const amethyst = ramp('100e27 1b173d 2b2460 483284 704ab4 b677e7 f3c2ff');
    const rose = ramp('24102a 481b3c 732247 973149 c84c49 ed7b58 fcb470');
    const ivory = ramp('201833 392546 534764 74678b a592ab dbc7bd fff2d9');
    const sand = ramp('25112c 401a36 662939 914237 c3693e f19d53 ffda7d');

    function blank(ctx, w, h) {
        const c = ctx.canvas?.ownerDocument?.createElement('canvas');
        if (!c) return null;
        c.width = w;
        c.height = h;
        return c;
    }

    // Each call owns a fresh height field. Only its resolved colour canvas is cached.
    function relief(ctx, w, h, seed, paint) {
        const cv = blank(ctx, w, h);
        const g = cv?.getContext('2d');
        if (!g?.createImageData) return null;
        const rng = random(seed);
        const heights = new Float32Array(w * h);
        const materials = new Array(w * h);
        const offsets = new Int8Array(w * h);
        const lamps = [];

        function dot(x, y, mat, z = 2, step = 0) {
            x = Math.round(x);
            y = Math.round(y);
            if (x < 0 || y < 0 || x >= w || y >= h) return;
            const i = x + w * y;
            materials[i] = mat;
            heights[i] = z;
            offsets[i] = step;
        }

        function box(x, y, width, height, mat, z, step) {
            for (let j = 0; j < height; j++) {
                for (let i = 0; i < width; i++) dot(x + i, y + j, mat, z, step);
            }
        }

        function line(ax, ay, bx, by, mat, z, step) {
            const n = Math.ceil(Math.max(1, Math.abs(bx - ax), Math.abs(by - ay)));
            for (let i = 0; i <= n; i++) dot(ax + (bx - ax) * i / n, ay + (by - ay) * i / n, mat, z, step);
        }

        function oval(x, y, a, b, mat, z, step = 0) {
            for (let j = -b; j <= b; j++) {
                const span = Math.floor(a * Math.sqrt(1 - (j / b) ** 2));
                for (let i = -span; i <= span; i++) {
                    const d = 1 - (i / a) ** 2 - (j / b) ** 2;
                    dot(x + i, y + j, mat, z + Math.min(a, b) * 0.72 * Math.sqrt(Math.max(0, d)), step);
                }
            }
        }

        // Two faces meeting along an off-centre ridge, with a split termination.
        function shard(x, y, r, length, slant, mat, z, step = 0) {
            const n = Math.abs(length);
            const cut = Math.floor(n * 0.67);
            for (let j = 0; j <= n; j++) {
                const f = j / n;
                const span = Math.round(r * (j <= cut ? 1 - f * 0.26 : (1 - f) * 2.45));
                const spine = Math.floor(-span * 0.36);
                for (let i = -span; i <= span; i++) {
                    const dz = i < spine ? (i + span) * 1.4 : (span - i) * 0.64;
                    dot(x + i + slant * f, y + j * Math.sign(length), mat, z + dz, step + (j > cut ? 1 : 0));
                }
            }
        }

        function lamp(x, y, radius, colour) {
            lamps.push({ x, y, radius, colour });
        }
        paint({ dot, box, line, oval, shard, lamp, rng, w, h });
        const image = g.createImageData(w, h);
        const out = image.data;
        for (let i = 0; i < materials.length; i++) {
            const mat = materials[i];
            if (mat == null) continue;
            const x = i % w;
            const y = Math.floor(i / w);
            const z = heights[i];
            let colour = mat;
            if (typeof mat !== 'number') {
                const l = x ? heights[i - 1] : z;
                const r = x + 1 < w ? heights[i + 1] : z;
                const u = y ? heights[i - w] : z;
                const d = y + 1 < h ? heights[i + w] : z;
                // Warm key from the upper right, occlusion at a taller neighbour's foot.
                const nx = l - r, ny = u - d;
                const inv = 1 / Math.sqrt(3 + nx * nx + ny * ny);
                const contact = Math.min(1.6, Math.max(0, Math.max(l, u, r, d) - z - 1) * 0.5);
                let k = 2.55 + (1.45 * nx - 2.35 * ny + 1.05) * inv - contact + offsets[i];
                let rr = 0, gg = 0, bb = 0;
                for (const light of lamps) {
                    const dx = light.x - x, dy = light.y - y;
                    const dist = dx * dx + dy * dy;
                    if (dist >= light.radius ** 2) continue;
                    const diffuse = Math.max(0, (nx * dx + ny * dy + 8) * inv / Math.sqrt(16 + dist));
                    const a = (1 - dist / light.radius ** 2) ** 2 * (0.25 + 0.75 * diffuse);
                    k += 1.4 * a;
                    rr += (light.colour >> 16) * a;
                    gg += ((light.colour >> 8) & 255) * a;
                    bb += (light.colour & 255) * a;
                }
                colour = mat[Math.min(6, Math.max(0, Math.round(k)))];
                out[4 * i] = (colour >> 16) + rr;
                out[4 * i + 1] = ((colour >> 8) & 255) + gg;
                out[4 * i + 2] = (colour & 255) + bb;
            } else {
                out[4 * i] = colour >> 16;
                out[4 * i + 1] = (colour >> 8) & 255;
                out[4 * i + 2] = colour & 255;
            }
            out[4 * i + 3] = 255;
        }
        g.putImageData(image, 0, 0);
        return cv;
    }

    // The renderer owns the session. A change of biome drops every old relief.
    function cache(ctx) {
        const entries = new Map();
        function get(key, w, h, seed, paint) {
            if (!entries.has(key)) entries.set(key, relief(ctx, w, h, seed, paint));
            return entries.get(key);
        }
        function clear() {
            for (const cv of entries.values()) if (cv) { cv.width = 1; cv.height = 1; }
            entries.clear();
        }
        return { get, clear };
    }

    function wind(x, t) {
        return 0.75 * Math.sin(t * Math.PI / 3 - x * 0.013) + 0.25 * Math.sin(t * Math.PI - x * 0.021);
    }
    function clock(sim, view) {
        return view.reducedMotion ? 0 : Math.floor((sim.elapsed || 0) * 60) / 60;
    }

    root.RunenpfadPixelForms = {
        random, cache, wind, clock, brass, iron, bark, ink, leaves, frost, amethyst, rose, ivory, sand
    };
})(typeof window !== 'undefined' ? window : globalThis);

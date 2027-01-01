(function () {
    'use strict';

    // Collects every cut-out of a frame as quads (position, picture position, colour, kind and place inside the quad) in the
    // order in which they lie on the stage. Kinds are explained in paper-theatre-shaders.js. Positions are units of the plan.

    const FLOATS = 11, QUADS = 3600;
    const SHADOW_X = 5, SHADOW_Y = 8, SHADOW = .38;

    function create(atlas) {
        const data = new Float32Array(QUADS * 4 * FLOATS), [aw, ah] = atlas.size, sprites = atlas.sprites;
        let n = 0, ox = 0, oy = 0;
        const put = (x, y, u, v, r, g, b, a, kind, px, py) => {
            const i = n++ * FLOATS;
            data[i] = x + ox; data[i + 1] = y + oy; data[i + 2] = u; data[i + 3] = v; data[i + 4] = r; data[i + 5] = g; data[i + 6] = b; data[i + 7] = a; data[i + 8] = kind; data[i + 9] = px; data[i + 10] = py;
        };
        const room = () => n + 4 <= QUADS * 4;
        const NONE = {};

        // Axes of a placed picture: where its left upper corner lies and where its two edges lead.
        function frame(s, x, y, o) {
            const k = (o.scale === undefined ? 1 : o.scale) / s[6], w = s[2] * k * (o.sx === undefined ? 1 : o.sx) * (o.flip ? -1 : 1), h = s[3] * k * (o.sy === undefined ? 1 : o.sy), c = Math.cos(o.turn || 0), z = Math.sin(o.turn || 0);
            const lx = -s[4] * w, ly = -s[5] * h;
            return [x + lx * c - ly * z, y + lx * z + ly * c, w * c, w * z, -h * z, h * c];
        }
        function quad(f, u0, v0, u1, v1, r, g, b, a, kind) {
            if (!room()) return;
            put(f[0], f[1], u0, v0, r, g, b, a, kind, -1, -1); put(f[0] + f[2], f[1] + f[3], u1, v0, r, g, b, a, kind, 1, -1);
            put(f[0] + f[4], f[1] + f[5], u0, v1, r, g, b, a, kind, -1, 1); put(f[0] + f[2] + f[4], f[1] + f[3] + f[5], u1, v1, r, g, b, a, kind, 1, 1);
        }

        const api = {
            data, sprites,
            begin() { n = ox = oy = 0; },
            shift(x, y) { ox = x; oy = y; },                            // moves everything that follows: a figure on its way onto the stage
            quads: () => n / 4,
            size: name => [sprites[name][2] / sprites[name][6], sprites[name][3] / sprites[name][6]],
            // o: turn, scale, sx, sy, flip, alpha, tone (brightness), depth (distance of the shadow, 0 = none)
            sprite(name, x, y, o = NONE) {
                const s = sprites[name], alpha = o.alpha === undefined ? 1 : o.alpha, depth = o.depth === undefined ? 1 : o.depth, tone = o.tone === undefined ? 1 : o.tone;
                if (!s || alpha < .004) return;
                const f = frame(s, x, y, o), u0 = s[0] / aw, v0 = s[1] / ah, u1 = (s[0] + s[2]) / aw, v1 = (s[1] + s[3]) / ah;
                if (depth) { f[0] += SHADOW_X * depth; f[1] += SHADOW_Y * depth; quad(f, u0, v0, u1, v1, 0, 0, 0, SHADOW * alpha, 1); f[0] -= SHADOW_X * depth; f[1] -= SHADOW_Y * depth; }
                quad(f, u0, v0, u1, v1, tone, tone, tone, alpha, 0);
            },
            // The point of a placed picture that lies at the given part of its box.
            spot(name, x, y, o, fx, fy) { const f = frame(sprites[name], x, y, o || NONE); return [f[0] + f[2] * fx + f[4] * fy, f[1] + f[3] * fx + f[5] * fy]; },
            // Pupils and lids of a picture with blank eyes; `look` is the point of the stage it stares at.
            eyes(name, x, y, o, look, lid, iris) {
                const s = sprites[name], f = frame(s, x, y, o || NONE), alpha = o && o.alpha !== undefined ? o.alpha : 1;
                if (!s[7] || alpha < .5) return;
                const wide = Math.hypot(f[2], f[3]), tall = Math.hypot(f[4], f[5]);
                for (const [cx, cy, rx, ry] of s[7]) {
                    if (!room()) return;
                    const ex = f[0] + f[2] * cx + f[4] * cy, ey = f[1] + f[3] * cx + f[5] * cy, dx = look[0] - ex, dy = look[1] - ey, d = Math.hypot(dx, dy) || 1, squash = ry * tall / (rx * wide), far = Math.min(1, d / 170);
                    // Gaze in the axes of the picture, so that a turned or mirrored face looks at the right place.
                    const gx = (dx * f[2] + dy * f[3]) / wide / d * far * (1 - iris * .62), gy = (dx * f[4] + dy * f[5]) / tall / d * far * squash * .55;
                    const x0 = cx - rx, x1 = cx + rx, y0 = cy - ry, y1 = cy + ry;
                    for (const [px, py, qx, qy] of [[x0, y0, -1, -1], [x1, y0, 1, -1], [x0, y1, -1, 1], [x1, y1, 1, 1]])
                        put(f[0] + f[2] * px + f[4] * py, f[1] + f[3] * px + f[5] * py, (s[0] + s[2] * px) / aw, (s[1] + s[3] * py) / ah, gx, gy, lid || 0, iris, 2, qx, qy * squash);
                }
            },
            // A long picture bent along a path; path(0..1) gives the points from its left to its right end.
            limb(name, path, columns, o = NONE) {
                const s = sprites[name], k = (o.scale === undefined ? 1 : o.scale) / s[6], up = s[5] * s[3] * k, down = (1 - s[5]) * s[3] * k, tone = o.tone === undefined ? 1 : o.tone, side = o.flip ? -1 : 1, alpha = o.alpha === undefined ? 1 : o.alpha;
                const points = [];
                for (let i = 0; i <= columns; i++) points.push(path(i / columns));
                for (const pass of o.depth === 0 ? [0] : [1, 0]) {
                    const sx = pass ? SHADOW_X * (o.depth || 1) : 0, sy = pass ? SHADOW_Y * (o.depth || 1) : 0; let last = null;
                    for (let i = 0; i <= columns; i++) {
                        const a = points[Math.max(0, i - 1)], c = points[Math.min(columns, i + 1)], p = points[i], d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = -(c[1] - a[1]) / d * side, ny = (c[0] - a[0]) / d * side;
                        const now = [p[0] - nx * up + sx, p[1] - ny * up + sy, p[0] + nx * down + sx, p[1] + ny * down + sy, (s[0] + s[2] * i / columns) / aw];
                        if (last && room()) {
                            const v0 = s[1] / ah, v1 = (s[1] + s[3]) / ah, t = pass ? 0 : tone, q = pass ? SHADOW * alpha : alpha;
                            put(last[0], last[1], last[4], v0, t, t, t, q, pass, 0, 0); put(now[0], now[1], now[4], v0, t, t, t, q, pass, 0, 0); put(last[2], last[3], last[4], v1, t, t, t, q, pass, 0, 0); put(now[2], now[3], now[4], v1, t, t, t, q, pass, 0, 0);
                        }
                        last = now;
                    }
                }
            },
            rope(points, width, alpha = 1) {
                let last = null, run = 0;
                for (let i = 0; i < points.length; i++) {
                    const p = points[i], a = points[Math.max(0, i - 1)], c = points[Math.min(points.length - 1, i + 1)], d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = -(c[1] - a[1]) / d * width / 2, ny = (c[0] - a[0]) / d * width / 2;
                    if (i) run += Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]);
                    const now = [p[0] - nx, p[1] - ny, p[0] + nx, p[1] + ny, run];
                    if (last && room()) { put(last[0], last[1], 0, 0, 1, 1, 1, alpha, 4, -1, last[4]); put(now[0], now[1], 0, 0, 1, 1, 1, alpha, 4, -1, now[4]); put(last[2], last[3], 0, 0, 1, 1, 1, alpha, 4, 1, last[4]); put(now[2], now[3], 0, 0, 1, 1, 1, alpha, 4, 1, now[4]); }
                    last = now;
                }
            },
            disc(x, y, rx, ry, r, g, b, a) { if (room() && a > .004) { put(x - rx, y - ry, 0, 0, r, g, b, a, 3, -1, -1); put(x + rx, y - ry, 0, 0, r, g, b, a, 3, 1, -1); put(x - rx, y + ry, 0, 0, r, g, b, a, 3, -1, 1); put(x + rx, y + ry, 0, 0, r, g, b, a, 3, 1, 1); } },
            beam(x, y, top, bottom, height, alpha) { if (room() && alpha > .004) { put(x - top, y, 0, 0, 1, .88, .05, alpha, 5, -1, 0); put(x + top, y, 0, 0, 1, .88, .05, alpha, 5, 1, 0); put(x - bottom, y + height, 0, 0, 1, .88, .05, alpha, 5, -1, 1); put(x + bottom, y + height, 0, 0, 1, .88, .05, alpha, 5, 1, 1); } }
        };
        return api;
    }

    window.AuraPaperTheatreBrush = Object.freeze({ create, FLOATS, QUADS });
})();

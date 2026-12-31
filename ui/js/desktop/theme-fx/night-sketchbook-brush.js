(function () {
    'use strict';

    // Collects everything that moves in one vertex list (position, picture position, colour, kind) in the order in which it
    // lies on the sheet. Kinds are explained in night-sketchbook-shaders.js. All positions are units of the plan.

    const FLOATS = 9, MAX = 9000;
    const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));

    function create(atlas, tags) {
        const data = new Float32Array(MAX * FLOATS), [aw, ah] = atlas.size, D = atlas.density;
        let n = 0, plan = null, reveal = 1;
        const vertex = (x, y, u, v, r, g, b, a, kind) => { if (n < MAX) { data.set([x, y, u, v, r, g, b, a, kind], n * FLOATS); n++; } };
        const quad = (p, uv, c, a, kind) => { for (const i of [0, 1, 2, 2, 1, 3]) vertex(p[i][0], p[i][1], uv[i][0], uv[i][1], c[0], c[1], c[2], a, kind); };
        // Corners in the order left top, right top, left bottom, right bottom around a turned centre.
        const corners = (x, y, x0, y0, x1, y1, turn) => { const c = Math.cos(turn), s = Math.sin(turn); return [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(([px, py]) => [x + px * c - py * s, y + px * s + py * c]); };
        const UNIT = [[-1, -1], [1, -1], [-1, 1], [1, 1]], WHITE = [1, 1, 1];
        const area = ([x, y, w, h], tw, th) => [[x / tw, y / th], [(x + w) / tw, y / th], [x / tw, (y + h) / th], [(x + w) / tw, (y + h) / th]];

        const b = {
            data, born: 1,
            begin(nextPlan, nextReveal) { n = 0; plan = nextPlan; reveal = nextReveal; b.born = 1; },
            count: () => n,
            // Parts appear when the pencil of the opening passes them.
            birth(x, y, wait = 0) { b.born = reveal >= 1 ? 1 : clamp((reveal - plan.moment(x, y) - .03 - wait) / .07); },
            sprite(name, x, y, o = {}) {
                const s = atlas.sprites[name], alpha = (o.alpha === undefined ? 1 : o.alpha) * b.born;
                if (!s || alpha < .004) return;
                const pop = b.born < 1 ? .86 + .14 * b.born + Math.sin(b.born * Math.PI) * .05 : 1, k = (o.scale === undefined ? 1 : o.scale) * pop / D, kx = k * (o.sx === undefined ? 1 : o.sx) * (o.flip ? -1 : 1), ky = k * (o.sy === undefined ? 1 : o.sy);
                quad(corners(x, y, -s[4] * s[2] * kx, -s[5] * s[3] * ky, (1 - s[4]) * s[2] * kx, (1 - s[5]) * s[3] * ky, o.turn || 0), area(s, aw, ah), o.tint || WHITE, alpha, 0);
            },
            // A picture bent along its length: `at` moves a point of the picture (units around its anchor) to the sheet.
            mesh(name, at, k, columns) {
                const s = atlas.sprites[name], w = s[2] / D, h = s[3] / D, uv = area(s, aw, ah);
                if (b.born < .004) return;
                for (let i = 0; i < columns; i++) {
                    const f0 = i / columns, f1 = (i + 1) / columns, x0 = (f0 - s[4]) * w, x1 = (f1 - s[4]) * w, y0 = -s[5] * h, y1 = (1 - s[5]) * h, u = f => uv[0][0] + (uv[1][0] - uv[0][0]) * f;
                    quad([at(x0, y0), at(x1, y0), at(x0, y1), at(x1, y1)], [[u(f0), uv[0][1]], [u(f1), uv[0][1]], [u(f0), uv[2][1]], [u(f1), uv[2][1]]], WHITE, b.born, 0);
                }
            },
            moon(x, y, turn, phase) {                                   // the shader cuts the lit part out of two pictures
                const s = atlas.sprites.moon, uv = area(s, aw, ah), p = corners(x, y, -s[2] / D / 2, -s[3] / D / 2, s[2] / D / 2, s[3] / D / 2, turn);
                if (b.born < .004) return;
                for (const i of [0, 1, 2, 2, 1, 3]) vertex(p[i][0], p[i][1], uv[i][0], uv[i][1], UNIT[i][0], UNIT[i][1], phase, b.born, 7);
            },
            tag(name, x, y, height, alpha, turn) {
                const t = tags[name], w = height * t[2] / t[3] / 2;
                if (alpha * b.born > .01) quad(corners(x, y, -w, -height / 2, w, height / 2, turn || 0), area(t, tags.width, tags.height), WHITE, alpha * b.born, 1);
            },
            glow(x, y, r, colour, alpha) { if (alpha * b.born > .004) quad(corners(x, y, -r, -r, r, r, 0), UNIT, colour, alpha * b.born, 2); },
            glint(x, y, r, colour, alpha) { if (alpha > .01) quad(corners(x, y, -r, -r, r, r, 0), UNIT, colour, alpha, 3); },
            disc(x, y, rx, ry, colour, alpha) { if (alpha * b.born > .01) quad(corners(x, y, -rx, -ry, rx, ry, 0), UNIT, colour, clamp(alpha) * b.born, 8); },
            drop(x, y, r, colour, alpha) { b.disc(x, y, r, r * 1.25, colour, alpha); },
            stroke(x0, y0, x1, y1, width, colour, alpha) {
                if (alpha * b.born < .01) return;
                const half = Math.hypot(x1 - x0, y1 - y0) / 2 + width * .3;
                quad(corners((x0 + x1) / 2, (y0 + y1) / 2, -half, -width / 2, half, width / 2, Math.atan2(y1 - y0, x1 - x0)), UNIT, colour, clamp(alpha) * b.born, 4);
            },
            water(x, y, w, h, level, phase) { if (b.born > .01) quad(corners(x, y, -w / 2, -h / 2, w / 2, h / 2, 0), [[0, 0], [1, 0], [0, 1], [1, 1]], [level, phase % (TAU * 5), 0], b.born, 6); },
            rope(points, width, shift) {
                let run = shift, last = null;
                points.forEach((p, i) => {
                    const a = points[Math.max(0, i - 1)], c = points[Math.min(points.length - 1, i + 1)], d = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1, nx = -(c[1] - a[1]) / d * width / 2, ny = (c[0] - a[0]) / d * width / 2;
                    if (i) run += Math.hypot(p[0] - a[0], p[1] - a[1]);
                    const side = [[p[0] - nx, p[1] - ny], [p[0] + nx, p[1] + ny], run];
                    if (last) quad([last[0], last[1], side[0], side[1]], [[-1, last[2]], [1, last[2]], [-1, run], [1, run]], WHITE, b.born, 5);
                    last = side;
                });
            }
        };
        const TAU = Math.PI * 2;
        return b;
    }

    window.AuraNightSketchbookBrush = { create, FLOATS, MAX };
})();

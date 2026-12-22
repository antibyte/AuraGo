/* Aura Drift - the pickups of the 3D view: item boxes, surprise gifts, their burst and the boost pads.
 * The simulation (aura-drift-features.js) owns positions, radius and respawn; this module only draws them.
 *
 * Pure part (node tested): AD.pickupMath - box timing, camera fade, burst shards and the geometry builder.
 * Three part: AD.createPickups(T, parent, race, opts) -> { update(race, frame), setShadows(on), low, stats(), dispose() }.
 *
 * Draw calls: box core (inner glass wall, gold caps, question mark), box shell, box light (road pool and motes),
 * gifts, burst shards, pad frame, pad glass, pad spill. Low tier: one opaque box, gifts, shards, frame and glass.
 */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const TAU = Math.PI * 2;
    const clamp = (v, lo, hi) => v < lo ? lo : (v > hi ? hi : v);
    const smooth = (a, b, x) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

    const RESPAWN = 8;                      /* CRATE.respawn of aura-drift-features.js */
    const GROW = 0.5, BURST = 0.42, FADE_OUT = 0.25;
    const NEAR_GONE = 2.0, NEAR_SOLID = 3.4;

    /* ---- pure: timing and fades ---------------------------------------------------------- */
    const backOut = k => { const u = k - 1; return 1 + 2.7 * u * u * u + 1.7 * u * u; };
    /* Size and opacity of a pickup `since` seconds after it was last taken. */
    function boxState(since, reduced, out) {
        out = out || {};
        if (reduced) {
            out.scale = 1;
            out.alpha = since < FADE_OUT ? 1 - since / FADE_OUT : clamp((since - (RESPAWN - GROW)) / GROW, 0, 1);
            return out;
        }
        const k = clamp((since - (RESPAWN - GROW)) / GROW, 0, 1);
        out.scale = k <= 0 ? 0 : backOut(k);
        out.alpha = k <= 0 ? 0 : 1;
        return out;
    }
    /* Measured to the centre of the 2 m box: 1 from 3.4 m on, 0 inside 2 m - the camera never looks at the inside. */
    const nearFade = d => smooth(NEAR_GONE, NEAR_SOLID, d);

    /* Deterministic random table for the burst: no allocation and the same burst in every replay. */
    const SEEDS = (() => {
        const t = new Float32Array(1024);
        let s = 0x2545f491;
        for (let i = 0; i < t.length; i++) { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; t[i] = s / 4294967296; }
        return t;
    })();
    const SHARDS = 30;
    const FACES = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
    /* One piece of a burst `t` seconds after the pickup. out: x y z (offset from the box centre, carry not included),
       ax ay az angle (tumble), sx sy sz (size), kind (0 glass, 1 gold, 2 paper, 3 ribbon), face (0..5: a side of the gift
       wrapping that folds open, else -1). */
    function burstShard(id, k, t, gift, out) {
        const at = ((id * 37 + k * 11) % 128) * 8;
        const r0 = SEEDS[at], r1 = SEEDS[at + 1], r2 = SEEDS[at + 2], r3 = SEEDS[at + 3], r4 = SEEDS[at + 4], r5 = SEEDS[at + 5];
        const kind = gift ? (k < 16 ? 2 : k < 25 ? 3 : 1) : (k < 19 ? 0 : 1);
        const az = (k + r0 * 0.8) * 2.39996, up = 1 - 2 * ((k + r1) / SHARDS), flat = Math.sqrt(Math.max(0, 1 - up * up));
        const dx = Math.cos(az) * flat, dz = Math.sin(az) * flat;
        const speed = 3.5 + 5.5 * r2, drag = (1 - Math.exp(-3.2 * t)) / 3.2;
        out.x = dx * (0.75 + speed * drag);
        out.y = up * (0.75 + speed * drag) + (kind === 3 ? 4.5 : 3) * r3 * t - (kind >= 2 ? 6 : 11) * t * t;
        out.z = dz * (0.75 + speed * drag);
        const l = Math.hypot(r3 - 0.5, r4 - 0.5, r5 - 0.5) || 1;
        out.ax = (r3 - 0.5) / l; out.ay = (r4 - 0.5) / l; out.az = (r5 - 0.5) / l;
        out.angle = r0 * TAU + t * (8 + 14 * r1) * (r2 < 0.5 ? -1 : 1);
        const fade = 1 - smooth(0.55, 1, t / BURST);
        const size = (kind === 0 ? 0.42 + 0.4 * r4 : kind === 1 ? 0.22 + 0.22 * r4 : kind === 2 ? 0.3 + 0.3 * r4 : 0.26) * fade;
        out.sx = size * (kind === 3 ? 3.4 : 1); out.sy = size * (kind === 3 ? 0.55 : 1); out.sz = size;
        out.kind = kind;
        out.face = gift && k < 6 ? k : -1;
        if (out.face >= 0) {
            /* the six sides of the wrapping: they leave their place and fold open */
            const n = FACES[k], open = 1 - Math.exp(-7 * t), away = 0.8 + 2.4 * open;
            out.x = n[0] * away; out.y = n[1] * away + 1.6 * t - 7 * t * t; out.z = n[2] * away;
            out.ax = n[1] ? 1 : n[2]; out.ay = 0; out.az = n[1] ? 0 : -n[0];
            out.angle = open * (1.5 + r0 * 0.8);
            out.sx = out.sy = out.sz = 1.25 * (1 - smooth(0.55, 1, t / BURST));
        }
        return out;
    }

    /* ---- pure: geometry as plain triangle soup ------------------------------------------- */
    const soup = () => ({ pos: [], nor: [], kind: [], uv: [] });
    function vert(b, p, n, kind, uv) {
        b.pos.push(p[0], p[1], p[2]); b.nor.push(n[0], n[1], n[2]); b.kind.push(kind);
        b.uv.push(uv ? uv[0] : 0, uv ? uv[1] : 0);
    }
    function tri(b, p, n, kind, uv, i, j, k) {
        vert(b, p[i], n[i], kind, uv && uv[i]); vert(b, p[j], n[j], kind, uv && uv[j]); vert(b, p[k], n[k], kind, uv && uv[k]);
    }
    /* quad a-b-c-d counter clockwise seen from the outside */
    function quad(b, p, n, kind, uv) { tri(b, p, n, kind, uv, 0, 1, 2); tri(b, p, n, kind, uv, 0, 2, 3); }
    const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    const cross = (a, c) => [a[1] * c[2] - a[2] * c[1], a[2] * c[0] - a[0] * c[2], a[0] * c[1] - a[1] * c[0]];
    const sub = (a, c) => [a[0] - c[0], a[1] - c[1], a[2] - c[2]];
    const add = (a, c, k) => [a[0] + c[0] * k, a[1] + c[1] * k, a[2] + c[2] * k];

    function faceCoords(h, r, seg) {
        const out = [];
        for (let i = seg; i >= 0; i--) out.push(-(h - r + r * Math.tan(Math.PI / 4 * i / seg)));
        for (let i = 0; i <= seg; i++) out.push(h - r + r * Math.tan(Math.PI / 4 * i / seg));
        return out;
    }
    /* A box of half size h (a number, or [x, y, z]) with edge radius r. `inward` turns it inside out: the far wall of a
       glass box. */
    function roundedBox(b, h, r, seg, kind, inward) {
        const half = Array.isArray(h) ? h : [h, h, h], cs = half.map(x => faceCoords(x, r, seg)), inner = half.map(x => x - r);
        for (let a = 0; a < 3; a++) for (const s of [1, -1]) {
            const u = (a + 1) % 3, v = (a + 2) % 3;
            const at = (i, j) => {
                const p = [0, 0, 0]; p[a] = s * half[a]; p[u] = cs[u][i]; p[v] = cs[v][j];
                const q = p.map((x, k) => clamp(x, -inner[k], inner[k])), n = norm(sub(p, q));
                return { p: add(q, n, r), n: inward ? [-n[0], -n[1], -n[2]] : n, uv: [cs[u][i] / half[u] * 0.5 + 0.5, cs[v][j] / half[v] * 0.5 + 0.5] };
            };
            for (let i = 0; i + 1 < cs[u].length; i++) for (let j = 0; j + 1 < cs[v].length; j++) {
                const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
                if ((s < 0) !== !!inward) q.reverse();
                quad(b, q.map(x => x.p), q.map(x => x.n), kind, q.map(x => x.uv));
            }
        }
        return b;
    }

    /* A tube of radius r along points, with round ends. squash flattens it in z. */
    function tube(b, pts, r, sides, kind, inward, squash) {
        const rings = [], n = pts.length;
        const dirAt = i => norm(sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]));
        const ring = (c, d, radius, lift) => {
            const side = norm(cross([0, 0, 1], d)), up = norm(cross(d, side)), out = [];
            for (let k = 0; k <= sides; k++) {
                const a = TAU * k / sides, ca = Math.cos(a), sa = Math.sin(a);
                const nx = side[0] * ca + up[0] * sa, ny = side[1] * ca + up[1] * sa, nz = side[2] * ca + up[2] * sa;
                const along = Math.sin(lift), flat = Math.cos(lift);
                const normal = norm([nx * flat + d[0] * along, ny * flat + d[1] * along, nz * flat + d[2] * along]);
                out.push({ p: [c[0] + normal[0] * radius, c[1] + normal[1] * radius, c[2] + normal[2] * radius * (squash || 1)], n: inward ? [-normal[0], -normal[1], -normal[2]] : normal });
            }
            return out;
        };
        const caps = 3;
        for (let i = caps; i >= 1; i--) rings.push(ring(pts[0], dirAt(0), r, -Math.PI / 2 * i / caps));
        for (let i = 0; i < n; i++) rings.push(ring(pts[i], dirAt(i), r, 0));
        for (let i = 1; i <= caps; i++) rings.push(ring(pts[n - 1], dirAt(n - 1), r, Math.PI / 2 * i / caps));
        for (let i = 0; i + 1 < rings.length; i++) for (let k = 0; k < sides; k++) {
            const q = [rings[i][k], rings[i][k + 1], rings[i + 1][k + 1], rings[i + 1][k]];
            if (inward) q.reverse();
            quad(b, q.map(x => x.p), q.map(x => x.n), kind);
        }
        return b;
    }
    function ellipsoid(b, c, rx, ry, rz, kind, inward, segs) {
        const m = segs || 10, at = (i, j) => {
            const a = TAU * i / m, e = -Math.PI / 2 + Math.PI * j / (m >> 1);
            const d = [Math.cos(e) * Math.cos(a), Math.sin(e), -Math.cos(e) * Math.sin(a)];
            const n = norm([d[0] / rx, d[1] / ry, d[2] / rz]);
            return { p: [c[0] + d[0] * rx, c[1] + d[1] * ry, c[2] + d[2] * rz], n: inward ? [-n[0], -n[1], -n[2]] : n };
        };
        for (let i = 0; i < m; i++) for (let j = 0; j < (m >> 1); j++) {
            const q = [at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)];
            if (inward) q.reverse();
            quad(b, q.map(x => x.p), q.map(x => x.n), kind);
        }
        return b;
    }

    /* The question mark: a hook in the x-y plane, a short stem and a dot; about 1.2 high, centred. */
    function questionPath() {
        const pts = [], cy = 0.25, R = 0.27;
        for (let i = 0; i <= 14; i++) { const a = Math.PI * (1.03 - 1.31 * i / 14); pts.push([Math.cos(a) * R, cy + Math.sin(a) * R, 0]); }
        const p0 = pts[pts.length - 1], p1 = [p0[0] - 0.1, p0[1] - 0.085], p2 = [0, -0.085], p3 = [0, -0.19];
        for (let i = 1; i <= 8; i++) {
            const t = i / 8, u = 1 - t;
            pts.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
                u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1], 0]);
        }
        return pts;
    }
    const QDOT = -0.49;
    /* kind 2: the glowing mark; kind 3: its dark outline, an inside-out shell around it. */
    function questionMark(b) {
        const path = questionPath();
        tube(b, path, 0.108, 10, 2, false, 0.9);
        ellipsoid(b, [0, QDOT, 0], 0.13, 0.13, 0.12, 2, false, 14);
        tube(b, path, 0.17, 10, 3, true, 0.8);
        ellipsoid(b, [0, QDOT, 0], 0.192, 0.192, 0.155, 3, true, 14);
        return b;
    }

    /* Golden corner caps: on each of the three faces of a corner a rounded plate with a bevelled free edge. */
    function cornerCaps(b, h, r, reach) {
        const inner = h - r, M = 6;
        const onBox = (p, lift) => { const q = p.map(x => clamp(x, -inner, inner)), n = norm(sub(p, q)); return { p: add(q, n, r + lift), n: n }; };
        for (const sx of [1, -1]) for (const sy of [1, -1]) for (const sz of [1, -1]) {
            const sg = [sx, sy, sz];
            for (let a = 0; a < 3; a++) {
                const u = (a + 1) % 3, v = (a + 2) % 3;
                /* (i, j) in 0..1 from the corner inwards; the free boundary is a rounded square */
                const point = (i, j, lift) => {
                    const k = 0.42, x = i * Math.sqrt(1 - k * j * j / 2), y = j * Math.sqrt(1 - k * i * i / 2);
                    const p = [0, 0, 0]; p[a] = sg[a] * h; p[u] = sg[u] * (h - reach * x); p[v] = sg[v] * (h - reach * y);
                    return onBox(p, lift);
                };
                /* corner -> +u(inwards) -> +v(inwards): mirrored octants flip the winding */
                const flip = sx * sy * sz < 0;
                const put = list => { if (flip) list.reverse(); quad(b, list.map(x => x.p), list.map(x => x.n), 1); };
                for (let i = 0; i < M; i++) for (let j = 0; j < M; j++) {
                    put([point(i / M, j / M, 0.05), point((i + 1) / M, j / M, 0.05), point((i + 1) / M, (j + 1) / M, 0.05), point(i / M, (j + 1) / M, 0.05)]);
                }
                /* bevel: from the raised plate down to the glass along the two free edges */
                for (let e = 0; e < 2; e++) for (let i = 0; i < M; i++) {
                    const s0 = e ? 1 - i / M : i / M, s1 = e ? 1 - (i + 1) / M : (i + 1) / M;
                    const rim = (s, grow, lift) => e ? point(s * grow, grow, lift) : point(grow, s * grow, lift);
                    const q = [rim(s0, 1, 0.05), rim(s0, 1.13, 0.004), rim(s1, 1.13, 0.004), rim(s1, 1, 0.05)];
                    const dir = norm(sub(q[1].p, q[0].p));
                    q[1].n = q[2].n = norm(add(q[1].n, dir, 1.1));
                    put(q);
                }
                const rivet = point(0.42, 0.42, 0.055);
                ellipsoid(b, rivet.p, 0.052, 0.052, 0.052, 1, false, 8);
            }
        }
        return b;
    }
    /* A ribbon along frames: each frame { p, side, out, w }; the cross section has a centre crease and soft rolled edges. */
    const PROFILE = [[-0.5, 0], [-0.4, 0.034], [-0.12, 0.016], [0, 0.04], [0.12, 0.016], [0.4, 0.034], [0.5, 0]];
    function ribbon(b, frames, kind) {
        const rows = frames.map(f => PROFILE.map(c => ({ p: add(add(f.p, f.side, c[0] * f.w), f.out, c[1]), uv: [c[0] + 0.5, 0] })));
        const normals = rows.map((row, i) => row.map((q, k) => {
            const along = sub(rows[Math.min(rows.length - 1, i + 1)][k].p, rows[Math.max(0, i - 1)][k].p);
            const across = sub(row[Math.min(row.length - 1, k + 1)].p, row[Math.max(0, k - 1)].p);
            let n = norm(cross(across, along));
            if (n[0] * frames[i].out[0] + n[1] * frames[i].out[1] + n[2] * frames[i].out[2] < 0) n = [-n[0], -n[1], -n[2]];
            return n;
        }));
        for (let i = 0; i + 1 < rows.length; i++) for (let k = 0; k + 1 < PROFILE.length; k++) {
            const p = [rows[i][k].p, rows[i][k + 1].p, rows[i + 1][k + 1].p, rows[i + 1][k].p];
            const n = [normals[i][k], normals[i][k + 1], normals[i + 1][k + 1], normals[i + 1][k]];
            /* wound so that the front faces the outside of the ribbon */
            const face = cross(sub(p[1], p[0]), sub(p[3], p[0])), o = frames[i].out;
            if (face[0] * o[0] + face[1] * o[1] + face[2] * o[2] < 0) { p.reverse(); n.reverse(); }
            quad(b, p, n, kind, [rows[i][k].uv, rows[i][k + 1].uv, rows[i + 1][k + 1].uv, rows[i + 1][k].uv]);
        }
        return b;
    }

    /* kind 0 wrapping paper, 1 satin ribbon, 2 gold tag */
    function giftParts() {
        const b = soup(), h = 0.8, r = 0.13, lift = 0.012;
        roundedBox(b, h, r, 4, 0, false);
        /* two bands around the box: a rounded square path, one in x-y and one in z-y */
        for (const axis of [0, 2]) {
            const frames = [], inner = h - r, side = axis === 0 ? [0, 0, 1] : [1, 0, 0];
            const corners = [[inner, inner, 0], [-inner, inner, 1], [-inner, -inner, 2], [inner, -inner, 3]];
            for (const [cx, cy, q] of corners) for (let i = 0; i <= 5; i++) {
                const a = (q + i / 5) * Math.PI / 2, c = Math.cos(a), s = Math.sin(a);
                const out = axis === 0 ? [c, s, 0] : [0, s, c];
                const p = axis === 0 ? [cx + c * (r + lift + (axis ? 0 : 0.004)), cy + s * (r + lift + 0.004), 0] : [0, cy + s * (r + lift), cx + c * (r + lift)];
                frames.push({ p: p, side: side, out: out, w: 0.34 });
            }
            frames.push(frames[0]);
            ribbon(b, frames, 1);
        }
        const top = h + 0.03;
        /* the bow: four loops and two tails that lie over the lid */
        for (let k = 0; k < 4; k++) {
            const a = Math.PI / 4 + k * Math.PI / 2, dx = Math.cos(a), dz = Math.sin(a), side = [-dz, 0, dx], frames = [];
            const tall = k % 2 ? 0.44 : 0.52, far = k % 2 ? 0.6 : 0.68;
            const at = t => {
                const g = Math.PI * 2 * t, reach = far * (1 - Math.cos(g)) / 2, height = tall * (0.5 * Math.sin(g) + 0.55 * (1 - Math.cos(g)) / 2);
                return [dx * reach, top + 0.03 + Math.max(0, height), dz * reach];
            };
            for (let i = 0; i <= 18; i++) {
                const t = i / 18, along = norm(sub(at(Math.min(1, t + 0.02)), at(Math.max(0, t - 0.02))));
                let out = norm(cross(side, along));
                const fromCentre = sub(at(t), [dx * far * 0.5, top + tall * 0.34, dz * far * 0.5]);
                if (out[0] * fromCentre[0] + out[1] * fromCentre[1] + out[2] * fromCentre[2] < 0) out = [-out[0], -out[1], -out[2]];
                frames.push({ p: at(t), side: side, out: out, w: 0.18 + 0.24 * Math.sin(Math.PI * t) });
            }
            ribbon(b, frames, 1);
        }
        for (const [a, len] of [[0.12, 0.74], [Math.PI - 0.34, 0.66]]) {
            const dx = Math.cos(a), dz = Math.sin(a), side = [-dz, 0, dx], frames = [];
            for (let i = 0; i <= 8; i++) {
                const t = i / 8;
                frames.push({ p: [dx * len * t, top + 0.05 + 0.09 * Math.sin(Math.PI * t * 1.6) * (1 - t), dz * len * t], side: side, out: [0, 1, 0], w: 0.16 + 0.08 * t });
            }
            ribbon(b, frames, 1);
        }
        ellipsoid(b, [0, top + 0.09, 0], 0.17, 0.13, 0.17, 1, false, 12);
        /* gold tag on a short string at the front */
        const tag = soup();
        roundedBox(tag, 0.2, 0.06, 2, 2, false);
        const tc = Math.cos(-0.4), ts = Math.sin(-0.4);
        for (let i = 0; i < tag.pos.length; i += 3) {
            const x = tag.pos[i] * 1.15, y = tag.pos[i + 1] * 0.74, z = tag.pos[i + 2] * 0.14;
            const nx = tag.nor[i] / 1.25, ny = tag.nor[i + 1] / 0.85, nz = tag.nor[i + 2] / 0.14, n = norm([nx * tc - ny * ts, nx * ts + ny * tc, nz]);
            vert(b, [0.46 + x * tc - y * ts, 0.4 + x * ts + y * tc, h + 0.085 + z], n, 2, [x / 0.4 + 0.5, y / 0.3 + 0.5]);
        }
        tube(b, [[0.06, top + 0.08, 0.3], [0.14, top + 0.04, h - 0.02], [0.24, h - 0.12, h + 0.07], [0.3, 0.48, h + 0.09]], 0.018, 5, 2);
        return b;
    }

    function itemBoxParts(low) {
        const h = 0.92, r = 0.25;
        const core = soup(), shell = soup();
        if (low) roundedBox(core, h, r, 3, 4, false);
        else { roundedBox(core, h - 0.05, r - 0.03, 4, 0, true); questionMark(core); roundedBox(shell, h, r, 4, 0, false); }
        cornerCaps(core, h, r, low ? 0.38 : 0.4);
        return { core: core, shell: shell };
    }

    /* ---- pure: the pads. Vertices are relative to a corner (side = sign of x, z), so every pad size keeps its bevels. */
    const PAD_CORNER = 0.6;
    function padOutline(d, y, seg) {
        const out = [], r = PAD_CORNER + d;
        for (const [sx, sz, q] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= seg; i++) {
            const a = (q + i / seg) * Math.PI / 2;
            out.push({ p: [-sx * PAD_CORNER + Math.cos(a) * r, y, -sz * PAD_CORNER + Math.sin(a) * r], side: [sx, sz], dir: [Math.cos(a), Math.sin(a)] });
        }
        return out;
    }
    const padSoup = () => Object.assign(soup(), { side: [] });
    function padBand(b, d0, y0, d1, y1, kind) {
        const a = padOutline(d0, y0, 5), c = padOutline(d1, y1, 5), dd = d1 - d0, dy = y1 - y0, l = Math.hypot(dd, dy) || 1;
        /* the profile runs from outside to inside: its left normal looks up and out */
        let no = dy / l, ny = -dd / l;
        if (ny < 0 || (Math.abs(ny) < 1e-6 && no < 0)) { no = -no; ny = -ny; }
        for (let i = 0; i < a.length; i++) {
            const j = (i + 1) % a.length;
            const q = [a[i], c[i], c[j], a[j]].map((v, k) => ({ p: v.p, side: v.side, n: norm([v.dir[0] * no, ny, v.dir[1] * no]) }));
            for (const k of [0, 1, 2, 0, 2, 3]) { vert(b, q[k].p, q[k].n, kind); b.side.push(q[k].side[0], q[k].side[1]); }
        }
        return b;
    }
    function padFrameParts() {
        const b = padSoup();
        padBand(b, 0, -0.05, -0.04, 0.15, 0);
        padBand(b, -0.04, 0.15, -0.11, 0.2, 0);
        padBand(b, -0.11, 0.2, -0.19, 0.2, 0);
        padBand(b, -0.19, 0.2, -0.29, 0.2, 1);
        padBand(b, -0.29, 0.2, -0.36, 0.2, 0);
        padBand(b, -0.36, 0.2, -0.4, 0.15, 0);
        padBand(b, -0.4, 0.15, -0.47, 0.035, 2);
        return b;
    }
    /* the glass bed: a rounded sheet inside the frame */
    function padBedParts() {
        const b = padSoup(), ring = padOutline(-0.45, 0.05, 5), up = [0, 1, 0];
        const mid = [ring[0], ring[6], ring[12], ring[18]].map(v => ({ p: [-v.side[0] * PAD_CORNER, 0.05, -v.side[1] * PAD_CORNER], side: v.side }));
        const put = (a, c, d) => {
            const at = v => [v.p[0] + v.side[0] * 5, v.p[2] + v.side[1] * 3];
            const [p, q, r] = [at(a), at(c), at(d)];
            const list = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) < 0 ? [a, c, d] : [a, d, c];
            for (const v of list) { vert(b, v.p, up, 0); b.side.push(v.side[0], v.side[1]); }
        };
        for (let i = 0; i < ring.length; i++) put(mid[Math.floor(i / 6)], ring[i], ring[(i + 1) % ring.length]);
        for (let q = 0; q < 4; q++) put(mid[q], ring[q * 6 + 5], mid[(q + 1) % 4]), put(mid[(q + 1) % 4], ring[q * 6 + 5], ring[(q * 6 + 6) % 24]);
        put(mid[0], mid[1], mid[2]); put(mid[0], mid[2], mid[3]);
        return b;
    }

    AD.pickupMath = {
        RESPAWN, BURST, SHARDS, boxState, nearFade, burstShard, soup, roundedBox, tube, ellipsoid, questionPath,
        itemBoxParts, giftParts, padFrameParts, padBedParts
    };

    /* ---- three: shaders ------------------------------------------------------------------ */
    const DITHER = [
        'float agdB2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }',
        /* ordered 4x4 pattern: a regular screen-door instead of white noise */
        'float agdBayer(vec2 a) { return agdB2(0.5 * a) * 0.25 + agdB2(a); }'
    ].join('\n');

    /* Splices attribute driven looks into the standard material. */
    function patch(mat, key, uniforms, vHead, vNormal, vBody, fHead, fColor, fRough, fEmit, vProject) {
        mat.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, uniforms);
            shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\n' + vHead)
                .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + vNormal)
                .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + vBody)
                .replace('#include <project_vertex>', '#include <project_vertex>\n' + (vProject || ''));
            shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + DITHER + '\n' + fHead)
                .replace('#include <color_fragment>', '#include <color_fragment>\n' + fColor)
                .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n' + fRough)
                .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + fEmit);
        };
        mat.customProgramCacheKey = () => key;
        return mat;
    }

    /* The question mark turns to the camera while its box keeps spinning: it sways against the box and never shows an edge. */
    const BOX_V_HEAD = [
        'attribute float aKind; attribute vec4 aBox; uniform float uTime; uniform float uSway;',
        'varying float vKind; varying float vFade; varying vec3 vObj; varying vec3 vCentre; varying vec3 vWorld; varying vec3 vFaceN; varying vec3 vFaceP;',
        'float agdTurn() {',
        '  vec3 c = instanceMatrix[3].xyz;',
        '  return atan(cameraPosition.x - c.x, cameraPosition.z - c.z) - aBox.x + uSway * 0.42 * sin(uTime * 1.7 + aBox.y);',
        '}',
        'vec3 agdRotY(vec3 p, float a) { float c = cos(a), s = sin(a); return vec3(p.x * c + p.z * s, p.y, p.z * c - p.x * s); }'
    ].join('\n');
    const BOX_V_NORMAL = 'if (aKind > 1.5 && aKind < 3.5) objectNormal = agdRotY(objectNormal, agdTurn());';
    const BOX_V_BODY = [
        'vKind = aKind; vFade = aBox.z; vObj = position; vFaceN = normal;',
        'if (aKind > 1.5 && aKind < 3.5) { transformed = agdRotY(transformed * 1.06, agdTurn()); transformed.y += uSway * 0.05 * sin(uTime * 2.6 + aBox.y * 1.3); }',
        'vCentre = instanceMatrix[3].xyz; vWorld = (instanceMatrix * vec4(transformed, 1.0)).xyz;',
        'vFaceP = vWorld;'
    ].join('\n');
    /* The mark is drawn 1.7 m nearer in depth only (its place on screen stays): no corner cap of its own box covers it. */
    const BOX_V_PROJECT = 'if (aKind > 1.5 && aKind < 3.5) gl_Position = projectionMatrix * vec4(mvPosition.xyz * (1.0 - 1.7 / max(length(mvPosition.xyz), 3.4)), 1.0);';
    const BOX_F_HEAD = [
        'uniform float uTime; uniform float uDay;',
        'varying float vKind; varying float vFade; varying vec3 vObj; varying vec3 vCentre; varying vec3 vWorld; varying vec3 vFaceN; varying vec3 vFaceP;',
        /* a soft studio around the box: what the gold mirrors on top of the sky of the biome */
        'float agdStrips(vec3 r) { return smoothstep(0.55, 0.9, r.y) * 0.8 + smoothstep(0.86, 0.99, abs(sin(atan(r.z, r.x) * 2.0 + 0.6))) * smoothstep(-0.15, 0.25, r.y) * (1.0 - smoothstep(0.55, 0.8, r.y)); }',
        /* flat question mark for the low tier: hook, stem and dot in face coordinates */
        'float agdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }',
        'float agdMark(vec2 p) {',
        '  vec2 q = p - vec2(0.0, 0.22); float a = atan(q.y, q.x);',
        '  float d = (a > -0.75 || a < -3.05) ? abs(length(q) - 0.26) : min(length(q - vec2(-0.259, -0.024)), length(q - vec2(0.19, -0.177)));',
        '  d = min(d, agdSeg(p, vec2(0.19, 0.04), vec2(0.0, -0.08)));',
        '  d = min(d, agdSeg(p, vec2(0.0, -0.08), vec2(0.0, -0.18)));',
        '  return min(d - 0.1, length(p - vec2(0.0, -0.45)) - 0.12);',
        '}'
    ].join('\n');
    const BOX_F_COLOR = [
        'if (vFade < 0.999 && agdBayer(gl_FragCoord.xy) + 0.03 > vFade) discard;',
        'if (vKind > 0.5 && vKind < 1.5) diffuseColor.rgb = vec3(1.0, 0.66, 0.2);',
        'else diffuseColor.rgb = vec3(0.0);',
        'vec3 agdMarkCol = vec3(0.0);',
        'if (vKind > 3.5) {',
        /* low tier: opaque violet glass with the mark painted on every face */
        '  vec3 n = abs(vFaceN);',
        '  vec2 f = n.x > n.y && n.x > n.z ? vec2(-vObj.z * sign(vFaceN.x), vObj.y) : (n.z > n.y ? vec2(vObj.x * sign(vFaceN.z), vObj.y) : vec2(vObj.x, -vObj.z));',
        '  float d = max(n.x, max(n.y, n.z)) > 0.9 ? agdMark(f * 0.98) : 1.0;',
        /* from the surface, not from d: the branches above jump, and their derivative would draw slits */
        '  float aa = clamp(fwidth(vObj.x) + fwidth(vObj.y) + fwidth(vObj.z), 0.008, 0.035);',
        '  agdMarkCol = mix(vec3(0.16, 0.05, 0.42) * (0.75 + 0.35 * (vObj.y + 0.9)), vec3(0.025, 0.0, 0.07), 1.0 - smoothstep(0.075, 0.075 + aa, d));',
        '  agdMarkCol = mix(agdMarkCol, vec3(0.95, 0.66, 0.14), 1.0 - smoothstep(0.0, aa, d));',
        '}'
    ].join('\n');
    const BOX_F_ROUGH = [
        'if (vKind > 0.5 && vKind < 1.5) { metalnessFactor = 1.0; roughnessFactor = 0.2; }',
        'else { metalnessFactor = 0.0; roughnessFactor = 1.0; }'
    ].join('\n');
    const BOX_F_EMIT = [
        '{',
        'vec3 V = normalize(cameraPosition - vWorld);',
        'float nv = min(abs(dot(normal, normalize(vViewPosition))), 1.0);',
        'if (vKind < 0.5) {',
        /* the far wall of the glass cube, lit by the mark: a halo around the centre, deep towards the edges */
        '  vec3 oc = vCentre - cameraPosition; float along = dot(oc, -V); float miss = length(oc + V * along);',
        '  float halo = exp(-miss * miss * 2.6);',
        '  vec3 ob = abs(vObj); float big = max(ob.x, max(ob.y, ob.z)), small_ = min(ob.x, min(ob.y, ob.z)), mid = ob.x + ob.y + ob.z - big - small_;',
        '  float edge = smoothstep(0.55, 0.85, mid), lip = smoothstep(0.69, 0.75, mid) * (1.0 - smoothstep(0.77, 0.83, mid));',
        '  vec3 deep = mix(vec3(0.012, 0.002, 0.065), vec3(0.042, 0.01, 0.17), clamp(vObj.y * 0.7 + 0.5, 0.0, 1.0));',
        '  deep = mix(deep, vec3(0.02, 0.12, 0.3), 0.55 * smoothstep(0.0, -0.8, vObj.y) * (1.0 - halo));',
        '  totalEmissiveRadiance = deep * (1.0 + uDay * 0.9) + vec3(0.42, 0.08, 0.5) * halo * 0.6 + vec3(0.12, 0.2, 0.75) * edge * 0.3 + vec3(0.3, 0.62, 1.0) * lip * 0.4;',
        '} else if (vKind < 1.5) {',
        '  vec3 R = reflect(-V, inverseTransformDirection(normal, viewMatrix));',
        '  totalEmissiveRadiance = vec3(1.0, 0.62, 0.16) * (agdStrips(R) * 0.42 + 0.045 + uDay * 0.05);',
        '} else if (vKind < 2.5) {',
        /* rounded shading of its own, kept below the bloom threshold: the shape survives at night */
        '  vec3 wn = inverseTransformDirection(normal, viewMatrix);',
        '  float key = clamp(dot(wn, normalize(vec3(-0.35, 0.8, 0.45) + V)), 0.0, 1.0);',
        '  vec3 gold = mix(vec3(0.72, 0.23, 0.012), vec3(0.98, 0.62, 0.075), smoothstep(0.15, 0.8, nv));',
        '  totalEmissiveRadiance = gold * (0.88 + uDay * 0.12) + vec3(0.5, 0.42, 0.22) * pow(key, 14.0);',
        '} else if (vKind < 3.5) {',
        '  totalEmissiveRadiance = vec3(0.02, 0.0, 0.055);',
        '} else {',
        '  totalEmissiveRadiance = agdMarkCol * (0.9 + uDay * 0.1) + vec3(0.35, 0.3, 0.9) * pow(1.0 - nv, 2.5) * 0.7;',
        '}',
        '}'
    ].join('\n');

    const SHELL_VERT = [
        'attribute vec4 aBox; uniform float uTime;',
        'varying vec3 vN; varying vec3 vWorld; varying vec3 vObj; varying float vFade; varying float vPhase;',
        '#include <fog_pars_vertex>',
        'void main() {',
        '  vN = normalize(mat3(instanceMatrix) * normal); vObj = position; vFade = aBox.z; vPhase = aBox.y;',
        '  vec4 world = instanceMatrix * vec4(position, 1.0); vWorld = world.xyz;',
        '  vec4 mvPosition = viewMatrix * world; gl_Position = projectionMatrix * mvPosition;',
        '#include <fog_vertex>',
        '}'
    ].join('\n');
    /* Premultiplied: reflections add light, the tint covers a little of what is behind the glass. */
    const SHELL_FRAG = [
        'uniform float uTime; uniform float uDay;',
        'varying vec3 vN; varying vec3 vWorld; varying vec3 vObj; varying float vFade; varying float vPhase;',
        '#include <fog_pars_fragment>',
        'void main() {',
        '  vec3 N = normalize(vN), V = normalize(cameraPosition - vWorld), R = reflect(-V, N);',
        '  float nv = clamp(dot(N, V), 0.0, 1.0), fres = pow(1.0 - nv, 2.6);',
        /* iridescence: the colour wanders with view angle and time, a slow band sweeps over the faces */
        '  float phase = nv * 1.6 + (vObj.x + vObj.y * 1.4 + vObj.z) * 0.32 + uTime * 0.16 + vPhase * 0.3;',
        '  vec3 irid = 0.5 + 0.5 * cos(6.28318 * (phase + vec3(0.0, 0.33, 0.67)));',
        '  float sweep = pow(0.5 + 0.5 * sin((vObj.x + vObj.y + vObj.z) * 2.2 - uTime * 1.5 + vPhase), 6.0);',
        '  vec3 env = mix(vec3(0.12, 0.05, 0.22), vec3(0.5, 0.72, 1.0), smoothstep(-0.25, 0.8, R.y));',
        '  float lamp = smoothstep(0.9, 0.985, dot(R, normalize(vec3(0.35, 0.75, 0.45)))) + 0.55 * smoothstep(0.955, 0.995, dot(R, normalize(vec3(-0.7, 0.3, -0.35))));',
        '  float strip = smoothstep(0.93, 0.995, abs(sin(atan(R.z, R.x) * 1.5 + 0.4))) * smoothstep(-0.1, 0.2, R.y) * (1.0 - smoothstep(0.4, 0.65, R.y));',
        '  vec3 col = env * (0.025 + 0.6 * fres) + vec3(1.0, 0.96, 0.9) * (lamp * 0.5 + strip * 0.12)',
        '    + irid * (0.018 + 0.42 * fres + 0.1 * sweep) + vec3(0.4, 0.22, 1.0) * fres * 0.45;',
        '  float a = 0.07 + 0.4 * fres;',
        '  col += vec3(0.14, 0.03, 0.46) * a * (0.55 + uDay * 0.45);',
        '#ifdef USE_FOG',
        '  float fogK = smoothstep(fogNear, fogFar, vFogDepth);',
        '  col *= 1.0 - fogK; a *= 1.0 - fogK;',
        '#endif',
        '  gl_FragColor = vec4(col * vFade, a * vFade);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');

    /* Light of the boxes: a soft pool on the road below (kind 0) and faint motes inside the glass (kind 1). */
    const GLOW_VERT = [
        'attribute float aKind; attribute vec4 aSeed; attribute vec4 aBox; attribute vec2 aSlope; uniform float uTime; uniform float uDay;',
        'varying vec2 vP; varying float vK; varying float vA;',
        'void main() {',
        '  vec3 c = instanceMatrix[3].xyz; float s = length(instanceMatrix[0].xyz);',
        '  vP = position.xy; vK = aKind;',
        '  if (aKind < 0.5) {',
        '    vec2 off = position.xy * 2.5;',
        '    vec3 w = vec3(c.x + off.x, aBox.w + dot(aSlope, off) + 0.07, c.z + off.y);',
        '    vA = aBox.z * clamp(s, 0.0, 1.0) * mix(0.34, 0.16, uDay);',
        '    gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);',
        '  } else {',
        '    float t = uTime * (0.35 + aSeed.w * 0.4) + aSeed.x * 6.28;',
        '    float rise = fract(aSeed.y + uTime * (0.07 + 0.06 * aSeed.z));',
        '    vec3 w = c + vec3(cos(t + aSeed.z * 5.0) * (0.22 + 0.42 * aSeed.z), rise * 1.3 - 0.65, sin(t) * (0.22 + 0.42 * aSeed.x)) * s;',
        '    vec4 mv = viewMatrix * vec4(w, 1.0);',
        '    mv.xy += position.xy * (0.035 + 0.04 * aSeed.w) * s;',
        '    vA = aBox.z * sin(rise * 3.14159) * (0.55 + 0.45 * sin(uTime * 4.0 + aSeed.y * 30.0));',
        '    gl_Position = projectionMatrix * mv;',
        '  }',
        '}'
    ].join('\n');
    const GLOW_FRAG = [
        'varying vec2 vP; varying float vK; varying float vA;',
        'void main() {',
        '  float d = length(vP), a; vec3 col;',
        '  if (vK < 0.5) {',
        '    a = pow(clamp(1.0 - d, 0.0, 1.0), 1.8);',
        '    col = mix(vec3(0.42, 0.14, 0.95), vec3(1.0, 0.56, 0.12), smoothstep(0.55, 0.0, d));',
        '  } else {',
        '    a = smoothstep(1.0, 0.0, d); col = vec3(1.0, 0.82, 0.45);',
        '  }',
        '  gl_FragColor = vec4(col * a * vA, 1.0);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');

    const GIFT_V_HEAD = 'attribute float aKind; attribute vec4 aBox; varying float vKind; varying float vFade; varying float vVar; varying vec3 vObj; varying vec3 vFaceN; varying vec2 vRib;';
    const GIFT_V_BODY = 'vKind = aKind; vFade = aBox.z; vVar = aBox.w; vObj = position; vFaceN = normal; vRib = uv;';
    const GIFT_F_HEAD = [
        'varying float vKind; varying float vFade; varying float vVar; varying vec3 vObj; varying vec3 vFaceN; varying vec2 vRib;',
        'float agdFoil = 0.0;'
    ].join('\n');
    const GIFT_F_COLOR = [
        'if (vFade < 0.999 && agdBayer(gl_FragCoord.xy) + 0.03 > vFade) discard;',
        'bool red = vVar > 0.5;',
        'if (vKind < 0.5) {',
        /* wrapping paper: a lattice of small four point stars and fine diagonal pin stripes */
        '  vec3 n = abs(vFaceN);',
        '  vec2 f = n.x > n.y && n.x > n.z ? vObj.zy : (n.z > n.y ? vObj.xy : vObj.xz);',
        '  vec2 g = vec2(f.x + f.y, f.x - f.y) * 2.3;',
        '  vec2 cell = fract(g) - 0.5;',
        '  float star = sqrt(abs(cell.x)) + sqrt(abs(cell.y));',
        '  float aa = fwidth(g.x) + 0.001, fine = 1.0 - smoothstep(0.12, 0.45, aa);',
        '  agdFoil = (1.0 - smoothstep(0.66 - aa * 2.0, 0.66 + aa * 2.0, star)) * fine;',
        '  float line = (1.0 - smoothstep(0.018, 0.018 + aa, abs(abs(cell.x) - 0.5))) * fine;',
        '  vec3 base = red ? vec3(0.36, 0.008, 0.05) : vec3(0.95, 0.66, 0.24);',
        '  vec3 print = red ? vec3(1.0, 0.56, 0.16) : vec3(0.72, 0.08, 0.1);',
        '  diffuseColor.rgb = mix(mix(base, print, line * 0.55), red ? vec3(1.0, 0.66, 0.2) : vec3(1.0, 0.93, 0.72), agdFoil);',
        '} else if (vKind < 1.5) {',
        '  float hem = smoothstep(0.3, 0.34, abs(vRib.x - 0.5)) * (1.0 - smoothstep(0.4, 0.44, abs(vRib.x - 0.5)));',
        '  diffuseColor.rgb = red ? mix(vec3(0.93, 0.56, 0.08), vec3(1.0, 0.86, 0.45), hem) : mix(vec3(0.55, 0.012, 0.075), vec3(0.95, 0.42, 0.12), hem);',
        '} else {',
        '  vec2 t = vRib - 0.5;',
        '  float hole = 1.0 - smoothstep(0.045, 0.06, length(t - vec2(-0.33, 0.0)));',
        '  float rim = smoothstep(0.34, 0.38, max(abs(t.x) * 0.8, abs(t.y)));',
        '  diffuseColor.rgb = mix(mix(vec3(1.0, 0.72, 0.26), vec3(0.75, 0.45, 0.1), rim), vec3(0.08, 0.02, 0.02), hole);',
        '}'
    ].join('\n');
    const GIFT_F_ROUGH = [
        'if (vKind < 0.5) { metalnessFactor = mix(0.08, 0.85, agdFoil); roughnessFactor = mix(0.24, 0.16, agdFoil); }',
        'else if (vKind < 1.5) { metalnessFactor = 0.42; roughnessFactor = 0.3; }',
        'else { metalnessFactor = 0.9; roughnessFactor = 0.24; }'
    ].join('\n');
    const GIFT_F_EMIT = [
        '{',
        'float nv = min(abs(dot(normal, normalize(vViewPosition))), 1.0);',
        /* a little own light so the present reads at night, a satin sheen and a gloss rim */
        'totalEmissiveRadiance = diffuseColor.rgb * (0.11 + 0.1 * clamp(vObj.y, 0.0, 1.0)) + vec3(1.0, 0.85, 0.7) * pow(1.0 - nv, 3.0) * 0.16;',
        'if (vKind > 0.5 && vKind < 1.5) totalEmissiveRadiance += diffuseColor.rgb * pow(0.5 + 0.5 * sin((vObj.x + vObj.y * 1.7 + vObj.z) * 7.0), 4.0) * 0.22;',
        '}'
    ].join('\n');

    const SHARD_V_HEAD = 'attribute vec3 aBit; attribute vec3 aSheet; varying vec3 vBit; varying vec2 vSheet;';
    /* the inside of the wrapping paper is plain and pale */
    const SHARD_F_COLOR = [
        'if (vBit.z > 0.5) {',
        '  float pin = step(0.62, fract((vSheet.x + vSheet.y) * 4.0));',
        '  if (gl_FrontFacing) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0, 0.72, 0.24), pin * 0.75);',
        '  else diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.9, 0.78, 0.55), 0.3 + 0.12 * pin);',
        '}'
    ].join('\n');
    const SHARD_F_ROUGH = 'if (vBit.z > 0.5) { metalnessFactor = 0.15; roughnessFactor = 0.4; }';
    const SHARD_F_EMIT = [
        '{',
        'float nv = min(abs(dot(normal, normalize(vViewPosition))), 1.0);',
        'totalEmissiveRadiance = diffuseColor.rgb * (vBit.x + pow(1.0 - nv, 2.0) * 0.8 * vBit.y);',
        '}'
    ].join('\n');

    const PAD_V_HEAD = 'attribute vec2 aSide; attribute float aKind; attribute vec3 aPad; uniform float uTime; varying float vKind; varying float vType; varying vec2 vM; varying vec2 vHalf;';
    const PAD_V_BODY = [
        'transformed.x += aSide.x * aPad.x; transformed.z += aSide.y * aPad.y;',
        'vKind = aKind; vType = aPad.z; vM = transformed.xz; vHalf = aPad.xy;'
    ].join('\n');
    const PAD_F_HEAD = 'uniform float uTime; uniform float uDay; varying float vKind; varying float vType; varying vec2 vM; varying vec2 vHalf;';
    const PAD_F_COLOR = 'diffuseColor.rgb = vKind < 0.5 ? mix(vec3(0.55, 0.62, 0.74), vec3(0.7, 0.55, 0.42), vType) : vec3(0.02, 0.025, 0.035);';
    const PAD_F_ROUGH = 'if (vKind < 0.5) { metalnessFactor = 0.92; roughnessFactor = 0.3; } else { metalnessFactor = 0.0; roughnessFactor = 0.7; }';
    const PAD_F_EMIT = [
        '{',
        'vec3 tint = mix(vec3(0.05, 0.75, 1.0), vec3(1.0, 0.36, 0.015), vType);',
        'float run = pow(0.5 + 0.5 * sin((vM.x - abs(vM.y) * 0.3) * 1.5 - uTime * 11.0), 3.0);',
        'if (vKind > 0.5 && vKind < 1.5) totalEmissiveRadiance = tint * (0.45 + 0.6 * run);',
        /* the inner wall catches the light of the strips */
        'else if (vKind > 1.5) totalEmissiveRadiance = tint * (0.16 + 0.14 * run);',
        'else totalEmissiveRadiance = tint * 0.035;',
        '}'
    ].join('\n');

    const BED_VERT = [
        'attribute vec2 aSide; attribute vec3 aPad;',
        'varying vec2 vM; varying vec2 vHalf; varying float vType; varying vec3 vWorld; varying vec3 vAx; varying vec3 vAz; varying vec3 vUp;',
        '#include <fog_pars_vertex>',
        'void main() {',
        '  vec3 p = position; p.x += aSide.x * aPad.x; p.z += aSide.y * aPad.y;',
        '  vM = p.xz; vHalf = aPad.xy; vType = aPad.z;',
        '  vAx = normalize(instanceMatrix[0].xyz); vUp = normalize(instanceMatrix[1].xyz); vAz = normalize(instanceMatrix[2].xyz);',
        '  vec4 world = instanceMatrix * vec4(p, 1.0); vWorld = world.xyz;',
        '  vec4 mvPosition = viewMatrix * world; gl_Position = projectionMatrix * mvPosition;',
        '#include <fog_vertex>',
        '}'
    ].join('\n');
    const BED_FRAG = [
        'uniform float uTime; uniform float uDay;',
        'varying vec2 vM; varying vec2 vHalf; varying float vType; varying vec3 vWorld; varying vec3 vAx; varying vec3 vAz; varying vec3 vUp;',
        '#include <fog_pars_fragment>',
        'float agdSegD(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; return length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }',
        /* the lightning plate of the super pad, the polygon of AD.paintSuperPad, pointing along the pad */
        'float agdBolt(vec2 p) {',
        '  vec2 v[6]; v[0] = vec2(-0.38, 0.07); v[1] = vec2(0.04, -0.30); v[2] = vec2(-0.01, -0.08); v[3] = vec2(0.39, -0.13); v[4] = vec2(-0.09, 0.33); v[5] = vec2(-0.03, 0.07);',
        '  float d = dot(p - v[0], p - v[0]), s = 1.0;',
        '  for (int i = 0, j = 5; i < 6; j = i, i++) {',
        '    vec2 e = v[j] - v[i], w = p - v[i];',
        '    vec2 b = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);',
        '    d = min(d, dot(b, b));',
        '    bvec3 c = bvec3(p.y >= v[i].y, p.y < v[j].y, e.x * w.y > e.y * w.x);',
        '    if (all(c) || all(not(c))) s = -s;',
        '  }',
        '  return s * sqrt(d);',
        '}',
        'void main() {',
        '  vec3 V = normalize(cameraPosition - vWorld);',
        /* the strips lie below the glass: they shift against it with the view */
        '  vec2 shift = vec2(dot(V, vAx), dot(V, vAz)) / max(0.25, dot(V, vUp)) * 0.11;',
        '  vec2 m = vM - shift;',
        '  float sup = step(0.5, vType);',
        '  vec3 main = mix(vec3(0.22, 0.95, 0.03), vec3(1.0, 0.52, 0.01), sup);',
        '  vec3 rim = mix(vec3(0.02, 0.8, 1.0), vec3(1.0, 0.82, 0.2), sup);',
        '  float inW = vHalf.y - 0.46, inL = vHalf.x - 0.46;',
        '  float az = abs(m.y) / max(1.0, inW);',
        /* chevrons point ahead and run ahead */
        '  float period = mix(2.5, 2.1, sup);',
        '  float q = (m.x + abs(m.y) * 0.8) / period - uTime * mix(2.1, 2.9, sup);',
        '  float f = fract(q), aa = fwidth(q) * 0.9 + 0.001;',
        '  float body = smoothstep(0.0, aa, f) * (1.0 - smoothstep(0.34, 0.34 + aa, f));',
        '  if (sup > 0.5) body = max(body * (1.0 - smoothstep(0.17, 0.17 + aa, f)), smoothstep(0.24, 0.24 + aa, f) * (1.0 - smoothstep(0.4, 0.4 + aa, f)));',
        '  float core = smoothstep(0.02, 0.15, f) * (1.0 - smoothstep(0.19, 0.32, f));',
        '  float mask = (1.0 - smoothstep(inW - 0.42, inW - 0.34, abs(m.y))) * (1.0 - smoothstep(inL - 0.3, inL - 0.22, abs(m.x)));',
        '  float wave = 0.62 + 0.38 * pow(0.5 + 0.5 * sin(m.x * 0.9 - uTime * 10.0), 2.0);',
        /* small gaps make light diodes of the strips */
        '  float cells = abs(fract(m.y * 3.2) - 0.5);',
        '  float led = 1.0 - 0.4 * smoothstep(0.38, 0.46, cells) * (1.0 - smoothstep(0.05, 0.25, fwidth(m.y * 3.2)));',
        '  vec3 bed = mix(mix(vec3(0.004, 0.028, 0.04), vec3(0.06, 0.012, 0.045), sup), main * 0.16, 0.35 * (1.0 - az));',
        '  bed *= 1.0 + uDay * 1.2;',
        '  vec3 strip = mix(rim, main, 1.0 - smoothstep(0.45, 0.85, az)) * (0.55 + 0.42 * core) * wave * led;',
        /* glow of the strips inside the glass */
        '  float haloD = (f - 0.17) * 5.0, halo = exp(-haloD * haloD);',
        '  vec3 col = bed + main * halo * 0.13 * mask;',
        '  col = mix(col, strip * (1.05 + uDay * 0.1), body * mask);',
        /* side rails of small lamps running ahead */
        '  float side = 1.0 - smoothstep(0.035, 0.05, abs(abs(m.y) - (inW - 0.17)));',
        '  float dash = step(0.45, fract(m.x * 1.4 - uTime * 4.0)) * (1.0 - smoothstep(inL - 0.3, inL - 0.2, abs(m.x)));',
        '  col = mix(col, rim * 0.85, side * dash);',
        '  if (sup > 0.5) {',
        '    float k = min(inW * 1.75, 3.6);',
        '    vec2 p = vec2(-m.x, m.y) / k;',
        '    p = vec2(-p.x, p.y);',
        '    float d = agdBolt(p) * k, da = fwidth(d) + 0.002;',
        '    col = mix(col, vec3(0.055, 0.006, 0.025), 1.0 - smoothstep(0.16, 0.16 + da, d));',
        '    col = mix(col, vec3(1.0, 0.82, 0.12) * (0.88 + 0.16 * sin(uTime * 9.0)), 1.0 - smoothstep(0.0, da, d));',
        '  }',
        /* the glass on top: sky in it at a flat angle, one soft gloss stripe */
        '  float fres = pow(1.0 - clamp(dot(V, vUp), 0.0, 1.0), 4.0);',
        '  col += mix(vec3(0.2, 0.14, 0.4), vec3(0.5, 0.68, 0.95), uDay) * fres * 0.34;',
        '  float gloss = smoothstep(0.35, 0.0, abs(vM.y * 0.9 + vM.x * 0.35 - vHalf.y * 0.45));',
        '  col += vec3(0.5, 0.65, 0.8) * gloss * 0.045;',
        '  gl_FragColor = vec4(col, 1.0);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '#include <fog_fragment>',
        '}'
    ].join('\n');

    const SPILL_VERT = [
        'attribute vec2 aSide; attribute vec3 aPad;',
        'varying vec2 vM; varying vec2 vHalf; varying float vType;',
        'void main() {',
        '  vec3 p = position; p.x += aSide.x * aPad.x; p.z += aSide.y * aPad.y; p.y = 0.035;',
        '  vM = p.xz; vHalf = aPad.xy; vType = aPad.z;',
        '  gl_Position = projectionMatrix * viewMatrix * instanceMatrix * vec4(p, 1.0);',
        '}'
    ].join('\n');
    const SPILL_FRAG = [
        'uniform float uTime; uniform float uDay;',
        'varying vec2 vM; varying vec2 vHalf; varying float vType;',
        'void main() {',
        '  vec2 d = abs(vM) - vHalf + 0.6;',
        '  float out_ = length(max(d, 0.0)) - 0.6;',
        '  float a = out_ < 0.0 ? 0.0 : exp(-out_ * 1.9) * (1.0 - smoothstep(1.2, 1.6, out_));',
        '  vec3 col = mix(mix(vec3(0.05, 0.55, 0.9), vec3(0.3, 0.95, 0.1), 1.0 - smoothstep(0.3, 1.0, abs(vM.y) / vHalf.y)), vec3(1.0, 0.4, 0.03), step(0.5, vType));',
        '  float run = 0.75 + 0.25 * sin(vM.x * 1.5 - uTime * 11.0);',
        '  gl_FragColor = vec4(col * a * run * mix(0.5, 0.16, uDay), 1.0);',
        '#include <tonemapping_fragment>',
        '#include <colorspace_fragment>',
        '}'
    ].join('\n');

    /* ---- three: the drawables of one race ------------------------------------------------ */
    AD.createPickups = function (T, parent, race, opts) {
        const o = opts || {}, gl = o.gl || {};
        const low = !gl.post;
        const track = race.track, fs = race.features;
        const night = !!(track && track.biome && track.biome.night);
        const uniforms = { uTime: { value: 0 }, uSway: { value: 1 }, uDay: { value: night ? 0 : 1 } };
        const owned = [], meshes = [], group = new T.Group();
        group.name = 'pickups';
        parent.add(group);
        const own = x => { owned.push(x); return x; };

        function geometry(b, extra) {
            const g = own(new T.BufferGeometry());
            g.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3));
            g.setAttribute('normal', new T.Float32BufferAttribute(b.nor, 3));
            g.setAttribute('aKind', new T.Float32BufferAttribute(b.kind, 1));
            if (b.side) g.setAttribute('aSide', new T.Float32BufferAttribute(b.side, 2));
            else g.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2));
            if (extra) for (const k of Object.keys(extra)) g.setAttribute(k, extra[k]);
            return g;
        }
        const perInstance = (count, size) => {
            const a = new T.InstancedBufferAttribute(new Float32Array(count * size), size);
            a.setUsage(T.DynamicDrawUsage);
            return a;
        };
        function instanced(name, geo, mat, count, order) {
            const m = new T.InstancedMesh(geo, mat, Math.max(1, count));
            m.name = name; m.frustumCulled = false; m.count = 0;
            m.instanceMatrix.setUsage(T.DynamicDrawUsage);
            if (order) m.renderOrder = order;
            group.add(m); meshes.push(m);
            return m;
        }
        /* Blends that leave the alpha of the target alone: the wet road mirror lives there. */
        const additive = { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneFactor, blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneFactor };
        const standard = o2 => own(new T.MeshStandardMaterial(o2));
        const shaderMat = (vs, fs2, extra, fog) => own(new T.ShaderMaterial(Object.assign({
            uniforms: fog ? Object.assign(T.UniformsUtils.clone(T.UniformsLib.fog), uniforms) : uniforms,
            vertexShader: vs, fragmentShader: fs2, fog: !!fog
        }, extra || {})));

        const boxes = fs.crates.filter(c => !c.gift), gifts = fs.crates.filter(c => c.gift);
        const crates = boxes.concat(gifts);
        const roadAt = c => {
            const p = AD.pointAt(track, c.s), z = track.maxZ && AD.roadHeight ? AD.roadHeight(track, c.x, c.y) : (p.z || 0);
            const tx = p.tx === undefined ? 1 : p.tx, ty = p.ty === undefined ? 0 : p.ty, sl = p.slope || 0;
            return { z: z, gx: sl * tx, gz: sl * ty };
        };
        const ground = crates.map(roadAt);

        /* item boxes */
        let core = null, shell = null, glow = null, aBox = null, aSlope = null;
        if (boxes.length) {
            const parts = itemBoxParts(low);
            aBox = perInstance(boxes.length, 4); aSlope = perInstance(boxes.length, 2);
            const coreMat = patch(standard({ color: 0xffffff, roughness: 0.5, metalness: 0.5, envMapIntensity: 1.6 }), 'agdrift-pickup-box', uniforms,
                BOX_V_HEAD, BOX_V_NORMAL, BOX_V_BODY, BOX_F_HEAD, BOX_F_COLOR, BOX_F_ROUGH, BOX_F_EMIT, BOX_V_PROJECT);
            core = instanced('crate', geometry(parts.core, { aBox: aBox }), coreMat, boxes.length);
            if (!low) {
                shell = instanced('crate-glass', geometry(parts.shell, { aBox: aBox }),
                    shaderMat(SHELL_VERT, SHELL_FRAG, { transparent: true, depthWrite: false, blending: T.CustomBlending, blendSrc: T.OneFactor, blendDst: T.OneMinusSrcAlphaFactor }, true), boxes.length, 2);
                const g = { pos: [], nor: [], kind: [], uv: [] }, seed = [];
                const corners = [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]];
                for (let i = 0; i < 11; i++) for (const c of corners) {
                    vert(g, [c[0], c[1], 0], [0, 0, 1], i ? 1 : 0);
                    seed.push(SEEDS[i * 4], SEEDS[i * 4 + 1], SEEDS[i * 4 + 2], SEEDS[i * 4 + 3]);
                }
                glow = instanced('crate-light', geometry(g, { aBox: aBox, aSlope: aSlope, aSeed: new T.Float32BufferAttribute(seed, 4) }),
                    shaderMat(GLOW_VERT, GLOW_FRAG, Object.assign({ side: T.DoubleSide }, additive)), boxes.length, 1);
            }
        }

        /* gifts */
        let present = null, aGift = null;
        if (gifts.length) {
            aGift = perInstance(gifts.length, 4);
            const mat = patch(standard({ color: 0xffffff, roughness: 0.3, metalness: 0.3, envMapIntensity: 1.25 }), 'agdrift-pickup-gift', uniforms,
                GIFT_V_HEAD, '', GIFT_V_BODY, GIFT_F_HEAD, GIFT_F_COLOR, GIFT_F_ROUGH, GIFT_F_EMIT);
            present = instanced('gift', geometry(giftParts(), { aBox: aGift }), mat, gifts.length);
        }

        /* burst shards: a bent triangle, double sided; colour and glow per instance */
        const MAXB = 6;
        let shards = null, aBit = null;
        if (crates.length) {
            /* one buffer, two shapes: a bent splinter (position) and a curled sheet of paper (aSheet) */
            const b = soup(), sheet = [];
            const splinter = [[-0.56, -0.2, 0], [0.62, -0.3, 0.02], [0.12, 0.1, 0], [-0.3, 0.42, 0], [0.04, -0.02, 0.1]];
            const paper = [[-0.5, -0.5, 0.14], [0.5, -0.5, -0.02], [0.5, 0.5, 0.16], [-0.5, 0.5, -0.02], [0, 0, 0]];
            for (let i = 0; i < 4; i++) for (const k of [i, (i + 1) % 4, 4]) {
                vert(b, splinter[k], [0, 0, 1], 0);
                sheet.push(paper[k][0], paper[k][1], paper[k][2]);
            }
            aBit = perInstance(MAXB * SHARDS, 3);
            const mat = patch(standard({ color: 0xffffff, roughness: 0.2, metalness: 0.55, envMapIntensity: 1.5, side: T.DoubleSide, flatShading: true }), 'agdrift-pickup-shard', {},
                SHARD_V_HEAD, '', 'vBit = aBit; vSheet = aSheet.xy; transformed = mix(position, aSheet, aBit.z);', 'varying vec3 vBit; varying vec2 vSheet;', SHARD_F_COLOR, SHARD_F_ROUGH, SHARD_F_EMIT);
            shards = instanced('pickup-shards', geometry(b, { aBit: aBit, aSheet: new T.Float32BufferAttribute(sheet, 3) }), mat, MAXB * SHARDS);
            shards.instanceColor = new T.InstancedBufferAttribute(new Float32Array(MAXB * SHARDS * 3).fill(1), 3);
            shards.instanceColor.setUsage(T.DynamicDrawUsage);
        }

        /* pads: placed once */
        const pads = fs.pads || [];
        if (pads.length) {
            const aPad = new T.InstancedBufferAttribute(new Float32Array(pads.length * 3), 3);
            const frameMat = patch(standard({ color: 0xffffff, roughness: 0.3, metalness: 0.9, envMapIntensity: 1.3 }), 'agdrift-pickup-pad', uniforms,
                PAD_V_HEAD, '', PAD_V_BODY, PAD_F_HEAD, PAD_F_COLOR, PAD_F_ROUGH, PAD_F_EMIT);
            const frame = instanced('boost_pad', geometry(padFrameParts(), { aPad: aPad }), frameMat, pads.length);
            frame.receiveShadow = !!gl.shadows;
            const bed = instanced('boost_pad-glass', geometry(padBedParts(), { aPad: aPad }), shaderMat(BED_VERT, BED_FRAG, null, true), pads.length);
            let spill = null;
            if (!low) {
                const b = padSoup(), c = [[-1, -1], [-1, 1], [1, 1], [-1, -1], [1, 1], [1, -1]];
                for (const s of c) { vert(b, [s[0] * 1.6, 0, s[1] * 1.6], [0, 1, 0], 0); b.side.push(s[0], s[1]); }
                spill = instanced('boost_pad-light', geometry(b, { aPad: aPad }),
                    shaderMat(SPILL_VERT, SPILL_FRAG, Object.assign({ polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }, additive)), pads.length, 1);
            }
            const m = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(), v = new T.Vector3(), one = new T.Vector3(1, 1, 1);
            pads.forEach((p, i) => {
                const pt = AD.pointAt(track, p.s);
                e.set(0, -p.psi, Math.atan(pt.slope || 0), 'YZX'); q.setFromEuler(e);
                m.compose(v.set(p.x, (pt.z || 0) + 0.06, p.y), q, one);
                for (const mesh of [frame, bed, spill]) if (mesh) mesh.setMatrixAt(i, m);
                aPad.setXYZ(i, p.length / 2, p.width / 2, p.superTurbo ? 1 : 0);
            });
            for (const mesh of [frame, bed, spill]) if (mesh) mesh.count = pads.length;
        }

        /* ---- per frame: nothing below allocates ---- */
        const m4 = new T.Matrix4(), quat = new T.Quaternion(), pos = new T.Vector3(), scl = new T.Vector3(), axis = new T.Vector3(), up = new T.Vector3(0, 1, 0);
        const lie = new T.Quaternion(), ahead = new T.Vector3(0, 0, 1), normal = new T.Vector3();
        const state = { scale: 1, alpha: 1 }, piece = {};
        const taken = new Float64Array(crates.length).fill(-99), carry = new Float32Array(crates.length * 2);
        const COL = {
            glass: [[0.24, 0.07, 1.0], [0.03, 0.52, 1.0], [0.72, 0.1, 0.85], [0.42, 0.66, 1.0]],
            gold: [1.0, 0.62, 0.12],
            paper: [[1.0, 0.7, 0.28], [0.55, 0.012, 0.07]],
            ribbon: [[0.65, 0.015, 0.09], [1.0, 0.62, 0.1]]
        };
        let bursts = 0;

        /* The car that took the box gives the shards its direction. */
        function momentum(r, c, i) {
            let best = 144, vx = 0, vz = 0;
            const cars = r.cars;
            for (let k = 0; k < cars.length; k++) {
                const v = cars[k].v, dx = v.x - c.x, dz = v.y - c.y, d = dx * dx + dz * dz;
                if (d >= best) continue;
                best = d;
                const cs = Math.cos(v.psi), sn = Math.sin(v.psi), fwd = v.vx || 0, lat = v.vy || 0;
                vx = cs * fwd - sn * lat; vz = sn * fwd + cs * lat;
            }
            carry[i * 2] = vx * 0.72; carry[i * 2 + 1] = vz * 0.72;
        }

        function burst(r, c, i, since, gift, cy, eye) {
            if (bursts >= MAXB) return;
            if (taken[i] !== c.taken) { taken[i] = c.taken; momentum(r, c, i); }
            const variant = c.id % 2, base = bursts * SHARDS, colors = shards.instanceColor.array, bit = aBit.array;
            for (let k = 0; k < SHARDS; k++) {
                const s = burstShard(c.id, k, since, gift, piece), n = base + k;
                pos.set(c.x + s.x + carry[i * 2] * since, cy + s.y, c.y + s.z + carry[i * 2 + 1] * since);
                axis.set(s.ax, s.ay, s.az);
                quat.setFromAxisAngle(axis, s.angle);
                if (s.face >= 0) quat.multiply(lie.setFromUnitVectors(ahead, normal.set(FACES[s.face][0], FACES[s.face][1], FACES[s.face][2])));
                /* a piece right in front of the lens stays small */
                const near = eye ? clamp((Math.hypot(pos.x - eye[0], pos.y - eye[1], pos.z - eye[2]) - 0.8) / 2.4, 0, 1) : 1;
                scl.set(s.sx * near, s.sy * near, s.sz * near);
                shards.setMatrixAt(n, m4.compose(pos, quat, scl));
                const rgb = s.kind === 0 ? COL.glass[k % 4] : s.kind === 1 ? COL.gold : s.kind === 2 ? COL.paper[k % 5 ? variant : 1 - variant] : COL.ribbon[variant];
                colors[n * 3] = rgb[0]; colors[n * 3 + 1] = rgb[1]; colors[n * 3 + 2] = rgb[2];
                bit[n * 3] = s.kind === 0 ? 0.42 : s.kind === 1 ? 0.35 : 0.14;
                bit[n * 3 + 1] = s.kind === 0 ? 1 : 0.3;
                bit[n * 3 + 2] = s.kind >= 2 ? 1 : 0;
            }
            bursts++;
        }

        function flush(mesh, count) {
            if (!mesh) return;
            mesh.count = count;
            mesh.instanceMatrix.needsUpdate = true;
        }

        const api = {
            low: low,
            group: group,
            /* frame: { eye, time, reduced, viewer, radius } */
            update(r, frame) {
                const time = frame.reduced ? 0 : frame.time, eye = frame.eye, radius = frame.radius, viewer = frame.viewer;
                /* lamps and chevrons keep running under reduced motion, only slowly */
                uniforms.uTime.value = frame.reduced ? frame.time * 0.25 : frame.time;
                uniforms.uSway.value = frame.reduced ? 0 : 1;
                const list = r.features.crates;
                let nBox = 0, nGift = 0, seenBox = 0, seenGift = 0;
                bursts = 0;
                for (let i = 0; i < list.length; i++) {
                    const c = list[i], gift = !!c.gift, slot = gift ? boxes.length + seenGift++ : seenBox++;
                    const g = ground[slot];
                    if (!g || Math.abs(c.x - viewer.x) > radius || Math.abs(c.y - viewer.y) > radius) continue;
                    const since = r.time - c.taken;
                    const bob = frame.reduced ? 0 : Math.sin(time * 2.2 + slot * 1.7) * 0.16;
                    const cy = g.z + (gift ? 1.8 : 1.95) + bob;
                    if (!frame.reduced && since >= 0 && since < BURST && c.taken > -50 && shards) burst(r, c, slot, since, gift, cy, eye);
                    boxState(since, frame.reduced, state);
                    let alpha = state.alpha;
                    if (eye) alpha *= nearFade(Math.hypot(c.x - eye[0], cy - eye[1], c.y - eye[2]));
                    if (alpha <= 0.001 || state.scale <= 0.001) continue;
                    const yaw = (frame.reduced ? 0 : time * (gift ? 1.1 : 0.95)) + c.id * 1.3;
                    quat.setFromAxisAngle(up, yaw);
                    pos.set(c.x, cy, c.y);
                    scl.setScalar(state.scale * (gift ? 1.05 : 1.06));
                    m4.compose(pos, quat, scl);
                    if (gift) {
                        present.setMatrixAt(nGift, m4);
                        aGift.setXYZW(nGift, yaw, c.id * 0.7, alpha, c.id % 2);
                        nGift++;
                    } else {
                        core.setMatrixAt(nBox, m4);
                        if (shell) shell.setMatrixAt(nBox, m4);
                        if (glow) glow.setMatrixAt(nBox, m4);
                        aBox.setXYZW(nBox, yaw, c.id * 0.9, alpha, g.z);
                        aSlope.setXY(nBox, g.gx, g.gz);
                        nBox++;
                    }
                }
                flush(core, nBox); flush(shell, nBox); flush(glow, nBox); flush(present, nGift);
                if (aBox) { aBox.needsUpdate = true; aSlope.needsUpdate = true; }
                if (aGift) aGift.needsUpdate = true;
                if (shards) {
                    flush(shards, bursts * SHARDS);
                    if (bursts) { shards.instanceColor.needsUpdate = true; aBit.needsUpdate = true; }
                }
            },
            setShadows(on) {
                for (const m of meshes) if (m.name === 'crate' || m.name === 'gift') m.castShadow = !!on;
            },
            stats() { return { draws: meshes.filter(m => m.count > 0).length, boxes: boxes.length, gifts: gifts.length, pads: pads.length, bursts: bursts, low: low }; },
            dispose() {
                group.removeFromParent();
                for (const m of meshes) m.dispose();
                for (const x of owned) x.dispose();
                owned.length = 0; meshes.length = 0;
            }
        };
        api.setShadows(gl.casters === 2);
        return api;
    };
})();

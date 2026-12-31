// Small modelling kit for models.mjs: solids with chamfers, turned parts, tubes, trusses, baked ambient occlusion and a
// packed vertex format. Everything is deterministic; units are free (the station uses "ring radius = 1").
//
// Packed vertex, 16 bytes, little endian:  int16 x,y,z (position / scale * 32767) | uint16 occlusion (0..65535)
//                                          int8 nx,ny,nz | uint8 material | int16 u,v (surface coordinates * 512)

export function mulberry(a) { return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

const IDENTITY = [[1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]];     // three column vectors and an origin

export class Mesh {
    constructor() { this.p = []; this.n = []; this.uv = []; this.m = []; this.idx = []; this.stack = [IDENTITY]; this.mat = 0; }
    get frame() { return this.stack[this.stack.length - 1]; }
    point(v) { const f = this.frame; return add(add(add(mul(f[0], v[0]), mul(f[1], v[1])), mul(f[2], v[2])), f[3]); }
    dir(v) { const f = this.frame; return add(add(mul(f[0], v[0]), mul(f[1], v[1])), mul(f[2], v[2])); }
    // Draw inside a local frame: origin, then the directions of local x and y.
    at(origin, x, y, draw) { const z = norm(cross(x, y)); this.stack.push([this.dir(x), this.dir(y), this.dir(z), this.point(origin)]); draw(); this.stack.pop(); return this; }
    turnY(angle, draw) { const c = Math.cos(angle), s = Math.sin(angle); return this.at([0, 0, 0], [c, 0, -s], [0, 1, 0], draw); }
    vertex(pos, normal, u, v, mat = this.mat) { this.p.push(this.point(pos)); this.n.push(this.dir(normal)); this.uv.push([u, v]); this.m.push(mat); return this.p.length - 1; }
    tri(a, b, c) { this.idx.push(a, b, c); }
    quad(a, b, c, d, uv, mat) {                                     // counter-clockwise from outside
        const n = norm(cross(sub(b, a), sub(d, a))), t = uv || [[0, 0], [Math.hypot(...sub(b, a)), 0], [Math.hypot(...sub(b, a)), Math.hypot(...sub(d, a))], [0, Math.hypot(...sub(d, a))]];
        const i = [a, b, c, d].map((q, k) => this.vertex(q, n, t[k][0], t[k][1], mat));
        this.tri(i[0], i[1], i[2]); this.tri(i[0], i[2], i[3]);
    }
    face(a, b, c, mat) { const n = norm(cross(sub(b, a), sub(c, a))), i = [a, b, c].map(q => this.vertex(q, n, q[0], q[1], mat)); this.tri(i[0], i[1], i[2]); }

    // Box around the origin with chamfered edges.
    box(w, h, d, { bevel = 0, mat = this.mat, at = [0, 0, 0] } = {}) {
        const s = [w / 2, h / 2, d / 2], b = Math.min(bevel, w * .45, h * .45, d * .45), O = at;
        const corner = (sx, sy, sz, axis) => { const i = [s[0] - b, s[1] - b, s[2] - b]; i[axis] = s[axis]; return add(O, [sx * i[0], sy * i[1], sz * i[2]]); };
        for (let axis = 0; axis < 3; axis++) for (const side of [-1, 1]) {
            const u = (axis + 1) % 3, v = (axis + 2) % 3, make = (su, sv) => { const q = [0, 0, 0]; q[axis] = side; q[u] = su; q[v] = sv; return corner(q[0], q[1], q[2], axis); };
            const q = side > 0 ? [make(-1, -1), make(1, -1), make(1, 1), make(-1, 1)] : [make(-1, -1), make(-1, 1), make(1, 1), make(1, -1)];
            this.quad(q[0], q[1], q[2], q[3], q.map(c => [c[u], c[v]]), mat);
        }
        if (b <= 0) return this;
        for (let axis = 0; axis < 3; axis++) for (const su of [-1, 1]) for (const sv of [-1, 1]) {      // edges along `axis`
            const u = (axis + 1) % 3, v = (axis + 2) % 3, make = (end, face) => { const q = [0, 0, 0]; q[axis] = end; q[u] = su; q[v] = sv; return corner(q[0], q[1], q[2], face); };
            const q = [make(-1, u), make(1, u), make(1, v), make(-1, v)];
            if (su * sv < 0) q.reverse();
            const n = cross(sub(q[1], q[0]), sub(q[3], q[0])), out = [0, 0, 0]; out[u] = su; out[v] = sv;
            if (dot(n, out) < 0) q.reverse();
            this.quad(q[0], q[1], q[2], q[3], null, mat);
        }
        for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) { const q = [corner(sx, sy, sz, 0), corner(sx, sy, sz, 1), corner(sx, sy, sz, 2)]; if (sx * sy * sz < 0) q.reverse(); this.face(q[0], q[1], q[2], mat); }
        return this;
    }

    // Turned part about local Y. profile: [[radius, y, material?], ...] bottom to top; every profile step is its own smooth band.
    lathe(profile, segments, { caps = true, mat = this.mat, inside = false } = {}) {
        const ref = Math.max(...profile.map(q => q[0]));
        for (let k = 0; k < profile.length - 1; k++) {
            const [r0, y0] = profile[k], [r1, y1] = profile[k + 1], material = profile[k][2] ?? mat, len = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / len, ny = -(r1 - r0) / len, sgn = inside ? -1 : 1;
            const rows = [];
            for (const [r, y] of [[r0, y0], [r1, y1]]) { const row = []; for (let i = 0; i <= segments; i++) { const a = i / segments * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); row.push(this.vertex([r * c, y, -r * s], [nr * c * sgn, ny * sgn, -nr * s * sgn], a * ref, y0 === y1 ? r : y, material)); } rows.push(row); }
            for (let i = 0; i < segments; i++) { const [a, b, c, d] = [rows[0][i], rows[0][i + 1], rows[1][i + 1], rows[1][i]]; if (inside) { this.tri(a, c, b); this.tri(a, d, c); } else { this.tri(a, b, c); this.tri(a, c, d); } }
        }
        if (caps) for (const [end, side] of [[profile[0], -1], [profile[profile.length - 1], 1]]) {
            if (end[0] < 1e-5) continue;
            const material = end[2] ?? mat, centre = this.vertex([0, end[1], 0], [0, side, 0], 0, 0, material), rim = [];
            for (let i = 0; i <= segments; i++) { const a = i / segments * Math.PI * 2; rim.push(this.vertex([end[0] * Math.cos(a), end[1], -end[0] * Math.sin(a)], [0, side, 0], end[0] * Math.cos(a), end[0] * Math.sin(a), material)); }
            for (let i = 0; i < segments; i++) side > 0 ? this.tri(centre, rim[i], rim[i + 1]) : this.tri(centre, rim[i + 1], rim[i]);
        }
        return this;
    }

    // Frame with local Y from a to b; draw(length) works along +Y.
    along(a, b, draw) {
        const y = norm(sub(b, a)), helper = Math.abs(y[1]) > .92 ? [1, 0, 0] : [0, 1, 0], x = norm(cross(y, helper));
        return this.at(a, x, y, () => draw(Math.hypot(...sub(b, a))));
    }
    tube(a, b, r, segments = 8, mat = this.mat, caps = true) { return this.along(a, b, len => this.lathe([[r, 0], [r, len]], segments, { mat, caps })); }
    bar(a, b, w, d = w, mat = this.mat) { return this.along(a, b, len => this.box(w, len, d, { mat, at: [0, len / 2, 0] })); }

    // Lattice girder with four chords.
    truss(a, b, width, bays, thick, mat = this.mat) {
        return this.along(a, b, len => {
            const h = width / 2, corners = [[-h, -h], [h, -h], [h, h], [-h, h]], step = len / bays;
            for (const [x, z] of corners) this.bar([x, 0, z], [x, len, z], thick, thick, mat);
            for (let k = 0; k <= bays; k++) for (let i = 0; i < 4; i++) {
                const p = corners[i], q = corners[(i + 1) % 4], y = Math.min(len - thick / 2, Math.max(thick / 2, k * step));
                this.bar([p[0], y, p[1]], [q[0], y, q[1]], thick * .8, thick * .8, mat);
                if (k < bays) { const flip = (k + i) % 2; this.bar([flip ? p[0] : q[0], y, flip ? p[1] : q[1]], [flip ? q[0] : p[0], (k + 1) * step, flip ? q[1] : p[1]], thick * .6, thick * .6, mat); }
            }
        });
    }
}

// ---- Baked ambient occlusion ---------------------------------------------------------------------------
class Tree {                                                         // bounding volume tree over the triangles of several meshes
    constructor(tris) {
        this.t = tris; const count = tris.length / 9; this.order = Uint32Array.from({ length: count }, (_, i) => i);
        this.c = new Float32Array(count * 3); for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) this.c[i * 3 + k] = (tris[i * 9 + k] + tris[i * 9 + 3 + k] + tris[i * 9 + 6 + k]) / 3;
        this.nodes = []; this.build(0, count);
    }
    build(from, to) {
        const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9], id = this.nodes.length;
        for (let i = from; i < to; i++) { const t = this.order[i] * 9; for (let v = 0; v < 9; v += 3) for (let k = 0; k < 3; k++) { const q = this.t[t + v + k]; if (q < lo[k]) lo[k] = q; if (q > hi[k]) hi[k] = q; } }
        const node = { lo, hi, from, to, left: 0, right: 0 }; this.nodes.push(node);
        if (to - from > 6) {
            const size = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]], axis = size[0] > size[1] ? (size[0] > size[2] ? 0 : 2) : (size[1] > size[2] ? 1 : 2);
            this.order.subarray(from, to).sort((a, b) => this.c[a * 3 + axis] - this.c[b * 3 + axis]);
            const mid = (from + to) >> 1; node.left = this.build(from, mid); node.right = this.build(mid, to);
        }
        return id;
    }
    hit(o, d, max) {                                                 // distance to the first triangle or max
        const stack = [0], inv = [1 / d[0], 1 / d[1], 1 / d[2]], T = this.t; let best = max;
        while (stack.length) {
            const n = this.nodes[stack.pop()]; let t0 = 0, t1 = best;
            for (let k = 0; k < 3; k++) { let a = (n.lo[k] - o[k]) * inv[k], b = (n.hi[k] - o[k]) * inv[k]; if (a > b) { const s = a; a = b; b = s; } if (a > t0) t0 = a; if (b < t1) t1 = b; }
            if (t0 > t1) continue;
            if (n.left) { stack.push(n.left, n.right); continue; }
            for (let i = n.from; i < n.to; i++) {
                const t = this.order[i] * 9, ax = T[t], ay = T[t + 1], az = T[t + 2], e1x = T[t + 3] - ax, e1y = T[t + 4] - ay, e1z = T[t + 5] - az, e2x = T[t + 6] - ax, e2y = T[t + 7] - ay, e2z = T[t + 8] - az;
                const px = d[1] * e2z - d[2] * e2y, py = d[2] * e2x - d[0] * e2z, pz = d[0] * e2y - d[1] * e2x, det = e1x * px + e1y * py + e1z * pz;
                if (Math.abs(det) < 1e-12) continue;
                const f = 1 / det, sx = o[0] - ax, sy = o[1] - ay, sz = o[2] - az, u = (sx * px + sy * py + sz * pz) * f; if (u < 0 || u > 1) continue;
                const qx = sy * e1z - sz * e1y, qy = sz * e1x - sx * e1z, qz = sx * e1y - sy * e1x, v = (d[0] * qx + d[1] * qy + d[2] * qz) * f; if (v < 0 || u + v > 1) continue;
                const w = (e2x * qx + e2y * qy + e2z * qz) * f; if (w > 1e-5 && w < best) best = w;
            }
        }
        return best;
    }
}

// Occlusion of every vertex of `mesh` against the triangles of `blockers`; reach is the distance that still darkens.
export function occlusion(mesh, blockers, reach, rays = 40) {
    let count = 0; for (const b of blockers) count += b.idx.length;
    const tris = new Float32Array(count * 3); let w = 0;
    for (const b of blockers) for (const i of b.idx) { tris[w++] = b.p[i][0]; tris[w++] = b.p[i][1]; tris[w++] = b.p[i][2]; }
    const tree = new Tree(tris), out = new Float32Array(mesh.p.length), cache = new Map(), golden = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < mesh.p.length; i++) {
        const p = mesh.p[i], n = norm(mesh.n[i]), key = p.map(v => Math.round(v * 4096)).join() + n.map(v => Math.round(v * 16)).join();
        let value = cache.get(key);
        if (value === undefined) {
            const x = norm(cross(n, Math.abs(n[1]) > .9 ? [1, 0, 0] : [0, 1, 0])), y = cross(n, x), o = add(p, mul(n, reach * .004)); let open = 0;
            for (let r = 0; r < rays; r++) { const u = (r + .5) / rays, s = Math.sqrt(u), a = r * golden, d = add(add(mul(x, s * Math.cos(a)), mul(y, s * Math.sin(a))), mul(n, Math.sqrt(1 - u))); open += Math.min(1, tree.hit(o, d, reach) / reach) ** .7; }
            value = open / rays; cache.set(key, value);
        }
        out[i] = value;
    }
    return out;
}

// ---- Packing -------------------------------------------------------------------------------------------
export function pack(parts) {                                        // [{name, mesh, ao}] -> {header, body}
    const header = {}, chunks = []; let offset = 0;
    for (const { name, mesh, ao } of parts) {
        const scale = Math.max(...mesh.p.map(p => Math.max(Math.abs(p[0]), Math.abs(p[1]), Math.abs(p[2])))), seen = new Map(), order = [], index = [];
        mesh.idx.forEach(i => {                                      // identical vertices are stored once
            const p = mesh.p[i].map(v => Math.round(v / scale * 32767)), n = norm(mesh.n[i]).map(v => Math.round(v * 127)), uv = mesh.uv[i].map(v => Math.max(-32767, Math.min(32767, Math.round(v * 512)))), o = Math.round(ao[i] * 255), key = [p, n, uv, o, mesh.m[i]].join();
            let k = seen.get(key); if (k === undefined) { k = order.length; seen.set(key, k); order.push([p, n, uv, o * 257, mesh.m[i]]); } index.push(k);
        });
        const wide = order.length > 65535, vb = Buffer.alloc(order.length * 16), ib = Buffer.alloc(index.length * (wide ? 4 : 2) + 3 & ~3);
        order.forEach(([p, n, uv, o, m], k) => { const at = k * 16; p.forEach((v, j) => vb.writeInt16LE(v, at + j * 2)); vb.writeUInt16LE(o, at + 6); n.forEach((v, j) => vb.writeInt8(v, at + 8 + j)); vb.writeUInt8(m, at + 11); uv.forEach((v, j) => vb.writeInt16LE(v, at + 12 + j * 2)); });
        index.forEach((v, k) => wide ? ib.writeUInt32LE(v, k * 4) : ib.writeUInt16LE(v, k * 2));
        header[name] = { scale: Number(scale.toFixed(5)), vertices: order.length, indices: index.length, wide, vertexOffset: offset, indexOffset: offset + vb.length };
        chunks.push(vb, ib); offset += vb.length + ib.length;
    }
    return { header, body: Buffer.concat(chunks) };
}

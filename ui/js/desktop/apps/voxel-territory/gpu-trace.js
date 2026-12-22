// Ray traversal of the box scene, hit shading and the radiance cache for the
// ray-traced Ultra level. ray-scene.js owns the data behind group(2).
import { rayScene } from './ray-scene.js';

// Shared with ray-scene.js. The grid is in half-metre cells.
export const layout = {
    origin: [-64, -6, -43], cell: 0.5, size: [256, 72, 172],
    movers: 4096,
    // The last of them are kept for what the player holds, in a tree of its own.
    hands: 256,
    lights: 128, noise: 64,
    // Everything that reaches outside the grid, mountains included, is also in
    // a box tree of its own.
    far: 4096,
    // Which lights can reach a place: a bit mask per square of 'span' metres,
    // across the near grid, in layers cut at the heights 'layers'.
    tiles: { span: 4, across: [32, 22], layers: [0, 4, 10] },
};
const { origin, size, movers: MOVING, lights: LIGHTS } = layout;
const nearCells = size[0] * size[1] * size[2];

// 64 x 64 tiling blue noise, one byte per texel, made by void-and-cluster.
export const blueNoise =
    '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';

// Primary traversal. Needs nothing but the four geometry buffers.
const traversal = /* wgsl */ `
const NONE = 0xffffffffu;
const MOVER = 0x80000000u;
const RAY_ORIGIN = vec3f(${origin.join(', ')});
const RAY_SIZE = vec3i(${size.join(', ')});
const RAY_HANDS = ${8 + MOVING * 16}u;
const RAY_STATIC = ${MOVING * 4}u;
// Behind the near cells: the tree of the far boxes, its node count first.
const RAY_FAR = ${nearCells}u;
// Behind that tree: four words of light bits per tile.
const RAY_LAMPS = ${nearCells + 8 + layout.far * 16}u;

struct Hit { t: f32, id: u32, n: vec3f, slot: u32 }

@group(2) @binding(0) var<storage, read> rayCells: array<u32>;
@group(2) @binding(1) var<storage, read> rayRefs: array<u32>;
@group(2) @binding(2) var<storage, read> rayBoxes: array<vec4f>;
@group(2) @binding(3) var<storage, read> rayMovers: array<u32>;

// A zero component would make the slab tests produce NaN on a face.
fn rayGuard(d: vec3f) -> vec3f { return select(d, vec3f(1e-9), abs(d) < vec3f(1e-9)); }

// The near grid. Returns the distance and box of the nearest hit before
// reach, or with 'first' the first one found. A box around the origin is ignored.
struct RayBest { t: f32, id: u32 }
fn rayNear(o: vec3f, dir: vec3f, reach: f32, first: bool) -> RayBest {
    var best = RayBest(reach, NONE);
    let d = rayGuard(dir);
    let inv = 1. / d;
    let a = (RAY_ORIGIN - o) * inv;
    let b = (RAY_ORIGIN + vec3f(RAY_SIZE) * 0.5 - o) * inv;
    let entry = min(a, b);
    let leave = max(a, b);
    var t = max(max(entry.x, entry.y), max(entry.z, 0.));
    let far = min(min(leave.x, leave.y), min(leave.z, reach));
    if (!(t < far)) { return best; }
    let forward = d > vec3f(0);
    var cell = clamp(vec3i(floor((o + d * t - RAY_ORIGIN) * 2.)), vec3i(0), RAY_SIZE - 1);
    for (var i = 0; i < 320; i++) {
        let word = rayCells[u32(cell.x + 256 * (cell.z + 172 * cell.y))];
        var low = cell;
        var span = 1;
        if (word < 0x1000000u) {
            span = 1 << word;
            low = cell & vec3i(-span);
        } else {
            var at = (word & 0xffffffu) + 1u;
            let end = at + (word >> 24u);
            for (; at < end; at++) {
                let id = rayRefs[at];
                let base = RAY_STATIC + 2u * id;
                let u = (rayBoxes[base].xyz - o) * inv;
                let v = (rayBoxes[base + 1u].xyz - o) * inv;
                let near = min(u, v);
                let tail = max(u, v);
                let tn = max(near.x, max(near.y, near.z));
                if (tn >= 0. && tn < best.t && tn <= min(tail.x, min(tail.y, tail.z))) {
                    best = RayBest(tn, id);
                    if (first) { return best; }
                }
            }
        }
        let edge = low + select(vec3i(0), vec3i(span), forward);
        let tb = (RAY_ORIGIN + vec3f(edge) * 0.5 - o) * inv;
        let exit = min(tb.x, min(tb.y, tb.z));
        if (best.t <= exit || exit >= far) { break; }
        // Leave through one face only, so that no corner neighbour is skipped.
        // The other two coordinates stay inside the block that was left.
        let within = clamp(vec3i(floor((o + d * exit - RAY_ORIGIN) * 2.)), low, low + (span - 1));
        let beyond = select(low - 1, low + span, forward);
        let x = tb.x <= exit;
        let y = !x && tb.y <= exit;
        cell = select(within, beyond, vec3<bool>(x, y, !x && !y));
        if (any(vec3<u32>(cell) >= vec3<u32>(RAY_SIZE))) { break; }
    }
    return best;
}

fn rayFarVec(at: u32) -> vec3f {
    return vec3f(bitcast<f32>(rayCells[at]), bitcast<f32>(rayCells[at + 1u]), bitcast<f32>(rayCells[at + 2u]));
}
// What lies outside the near grid, from distance 'start' on: a threaded box
// tree. A node that is missed links to the node behind its subtree.
fn rayFar(o: vec3f, d: vec3f, start: f32, held: RayBest, first: bool) -> RayBest {
    var best = held;
    let inv = 1. / d;
    let end = rayCells[RAY_FAR];
    var i = 0u;
    while (i < end) {
        let at = RAY_FAR + 8u + 8u * i;
        let u = (rayFarVec(at) - o) * inv;
        let v = (rayFarVec(at + 4u) - o) * inv;
        let front = min(u, v);
        let tail = max(u, v);
        let tn = max(front.x, max(front.y, front.z));
        let tf = min(tail.x, min(tail.y, tail.z));
        let link = rayCells[at + 3u];
        let leaf = link >= 0x80000000u;
        if (tn <= tf && tf >= start && tn < best.t) {
            if (leaf && tn >= 0.) {
                best = RayBest(tn, rayCells[at + 7u]);
                if (first) { return best; }
            }
            i++;
        } else {
            i = select(link, i + 1u, leaf);
        }
    }
    return best;
}

// All static boxes: the near grid, then whatever lies beyond its edge.
fn rayStatic(o: vec3f, dir: vec3f, reach: f32, first: bool) -> RayBest {
    let best = rayNear(o, dir, reach, first);
    if (first && best.id != NONE) { return best; }
    let d = rayGuard(dir);
    let low = RAY_ORIGIN;
    let high = RAY_ORIGIN + vec3f(RAY_SIZE) * 0.5;
    var start = 0.;
    if (all(o > low) && all(o < high)) {
        // Nothing outside can be met before the ray leaves the near grid.
        let leave = (select(low, high, d > vec3f(0)) - o) / d;
        start = min(leave.x, min(leave.y, leave.z));
        if (best.t <= start) { return best; }
    }
    return rayFar(o, d, start, best, first);
}

fn rayMoverVec(at: u32) -> vec3f {
    return vec3f(bitcast<f32>(rayMovers[at]), bitcast<f32>(rayMovers[at + 1u]), bitcast<f32>(rayMovers[at + 2u]));
}

// A moving part: the ray in its own space against its box tree, or against the
// unit cube. Only hits between near and best count.
struct RayPart { t: f32, node: u32, axis: u32 }
fn rayPart(id: u32, o: vec3f, d: vec3f, near: f32, reach: f32, first: bool, skip: u32) -> RayPart {
    let r0 = rayBoxes[4u * id];
    let r1 = rayBoxes[4u * id + 1u];
    let r2 = rayBoxes[4u * id + 2u];
    let info = bitcast<vec4u>(rayBoxes[4u * id + 3u]);
    if ((info.y & skip) != 0u) { return RayPart(reach, NONE, 0u); }
    let lo = vec3f(dot(r0.xyz, o) + r0.w, dot(r1.xyz, o) + r1.w, dot(r2.xyz, o) + r2.w);
    let ld = rayGuard(vec3f(dot(r0.xyz, d), dot(r1.xyz, d), dot(r2.xyz, d)));
    let inv = 1. / ld;
    // Overlapping bounding boxes of inexact parts must not shade each other.
    let start = select(near, max(near, 0.35), (info.y & 0x80000000u) != 0u && near > 0.);
    var best = RayPart(reach, NONE, 0u);
    var at = info.x;
    let end = info.x + (info.y & 0x3fffffffu);
    while (at < end) {
        let base = RAY_STATIC + 2u * at;
        let v0 = rayBoxes[base];
        let v1 = rayBoxes[base + 1u];
        let u = (v0.xyz - lo) * inv;
        let v = (v1.xyz - lo) * inv;
        let front = min(u, v);
        let tail = max(u, v);
        let tn = max(front.x, max(front.y, front.z));
        let tf = min(tail.x, min(tail.y, tail.z));
        let link = bitcast<u32>(v1.w);
        let leaf = (link & 0x80000000u) != 0u;
        if (tn <= tf && tf >= start && tn < best.t) {
            if (leaf && tn >= start) {
                let axis = select(select(2u, 1u, front.y >= front.z), 0u, front.x >= front.y && front.x >= front.z);
                best = RayPart(tn, at - info.x, axis);
                if (first) { return best; }
            }
            at++;
        } else {
            at = select(info.x + link, at + 1u, leaf);
        }
    }
    return best;
}

// Moving parts: a tree over groups of neighbouring ones, built anew each
// frame, at word 'tree' of rayMovers. Parts with a bit of 'skip' in their flags
// do not count. Only hits between near and reach count. The hit id is the part in the
// upper and the node of its tree in the lower half.
fn rayMoving(o: vec3f, dir: vec3f, near: f32, reach: f32, first: bool, tree: u32, skip: u32) -> RayBest {
    var best = RayBest(reach, NONE);
    let d = rayGuard(dir);
    let inv = 1. / d;
    let end = rayMovers[tree];
    var i = 0u;
    while (i < end) {
        let at = tree + 8u + 8u * i;
        let u = (rayMoverVec(at) - o) * inv;
        let v = (rayMoverVec(at + 4u) - o) * inv;
        let front = min(u, v);
        let tail = max(u, v);
        let tn = max(front.x, max(front.y, front.z));
        let tf = min(tail.x, min(tail.y, tail.z));
        let link = rayMovers[at + 3u];
        let leaf = link >= 0x80000000u;
        if (tn <= tf && tf >= near && tn < best.t) {
            if (leaf) {
                var id = rayMovers[at + 7u];
                let last = id + (link & 0x7fffffffu);
                for (; id < last; id++) {
                    let part = rayPart(id, o, d, near, best.t, first, skip);
                    if (part.node != NONE) {
                        best = RayBest(part.t, (id << 16u) | (part.node & 0xffffu));
                        if (first) { return best; }
                    }
                }
            }
            i++;
        } else {
            i = select(link, i + 1u, leaf);
        }
    }
    return best;
}

fn rayCell(p: vec3f) -> u32 {
    let c = vec3i(floor((p - RAY_ORIGIN) * 2.));
    if (any(vec3<u32>(c) >= vec3<u32>(RAY_SIZE))) { return 0u; }
    return rayCells[u32(c.x + 256 * (c.z + 172 * c.y))];
}

// Normal, and for a static box the radiance cache slot of the face hit.
fn rayFinish(o: vec3f, dir: vec3f, best: RayBest) -> Hit {
    let d = rayGuard(dir);
    if ((best.id & MOVER) != 0u) {
        let id = (best.id & ~MOVER) >> 16u;
        let r0 = rayBoxes[4u * id];
        let r1 = rayBoxes[4u * id + 1u];
        let r2 = rayBoxes[4u * id + 2u];
        let node = RAY_STATIC + 2u * (bitcast<u32>(rayBoxes[4u * id + 3u].x) + (best.id & 0xffffu));
        let lo = vec3f(dot(r0.xyz, o) + r0.w, dot(r1.xyz, o) + r1.w, dot(r2.xyz, o) + r2.w);
        let ld = rayGuard(vec3f(dot(r0.xyz, d), dot(r1.xyz, d), dot(r2.xyz, d)));
        let front = min((rayBoxes[node].xyz - lo) / ld, (rayBoxes[node + 1u].xyz - lo) / ld);
        var row = r2.xyz;
        var way = ld.z;
        if (front.x >= front.y && front.x >= front.z) { row = r0.xyz; way = ld.x; }
        else if (front.y >= front.z) { row = r1.xyz; way = ld.y; }
        return Hit(best.t, best.id, normalize(row) * -sign(way), NONE);
    }
    let base = RAY_STATIC + 2u * best.id;
    let inv = 1. / d;
    let front = min((rayBoxes[base].xyz - o) * inv, (rayBoxes[base + 1u].xyz - o) * inv);
    let x = front.x >= front.y && front.x >= front.z;
    let y = !x && front.y >= front.z;
    let n = select(vec3f(0), -sign(d), vec3<bool>(x, y, !x && !y));
    // Just inside the face: the cell there lists this box.
    let word = rayCell(o + dir * best.t - n * 0.002);
    var slot = NONE;
    if (word >= 0x1000000u) {
        let face = select(select(4u, 2u, y), 0u, x) + u32(dot(n, vec3f(1)) > 0.);
        slot = rayRefs[word & 0xffffffu] * 6u + face;
    }
    return Hit(best.t, best.id, n, slot);
}

fn rayNearestStatic(o: vec3f, d: vec3f, reach: f32) -> Hit {
    let best = rayStatic(o, d, reach, false);
    if (best.id == NONE) { return Hit(reach, NONE, vec3f(0), NONE); }
    return rayFinish(o, d, best);
}

fn nearest(o: vec3f, d: vec3f, reach: f32) -> Hit {
    var best = rayStatic(o, d, reach, false);
    let other = rayMoving(o, d, 0., best.t, false, 0u, 0u);
    if (other.id != NONE) { best = RayBest(other.t, other.id | MOVER); }
    if (best.id == NONE) { return Hit(reach, NONE, vec3f(0), NONE); }
    return rayFinish(o, d, best);
}

fn blocked(o: vec3f, d: vec3f, reach: f32) -> bool {
    return rayStatic(o, d, reach, true).id != NONE;
}

// Moving parts count from 2 cm on, so that a soldier shades himself.
fn blockedAll(o: vec3f, d: vec3f, reach: f32) -> bool {
    if (rayStatic(o, d, reach, true).id != NONE) { return true; }
    return rayMoving(o, d, 0.02, reach, true, 0u, 0u).id != NONE;
}


fn rayUnpack(word: u32) -> vec3f {
    let c = unpack4x8unorm(word).rgb;
    return 2. * c * c;
}

// rgb albedo (or emission colour), a = emission scale (0 = lit surface).
fn hitColour(h: Hit, p: vec3f) -> vec4f {
    if (h.id == NONE) { return vec4f(0); }
    if ((h.id & MOVER) != 0u) {
        let part = bitcast<vec4u>(rayBoxes[4u * ((h.id & ~MOVER) >> 16u) + 3u]);
        let node = rayBoxes[RAY_STATIC + 2u * (part.x + (h.id & 0xffffu))];
        return vec4f(rayUnpack(bitcast<u32>(node.w)) * rayUnpack(part.z), bitcast<f32>(part.w));
    }
    let base = RAY_STATIC + 2u * h.id;
    return vec4f(rayUnpack(bitcast<u32>(rayBoxes[base].w)), rayBoxes[base + 1u].w);
}
`;

// Lamps, noise, sky and the cached light at a hit.
const shading = access => /* wgsl */ `
@group(2) @binding(4) var<storage, read> rayLights: array<vec4f>;
@group(2) @binding(5) var<storage, ${access}> rayCache: array<vec2u>;
@group(2) @binding(6) var raySky: texture_2d<f32>;
@group(2) @binding(7) var raySampler: sampler;

struct Lamp { dir: vec3f, dist: f32, light: vec3f }

// The ray lights that can reach p, one bit each. A light left out is out of
// range there, so a loop over these bits sees what a loop over all would.
fn rayLampMask(p: vec3f) -> vec4u {
    let q = vec2i(floor((p.xz - RAY_ORIGIN.xz) / ${layout.tiles.span}.));
    if (any(q < vec2i(0)) || any(q >= vec2i(${layout.tiles.across.join(', ')}))) { return vec4u(0xffffffffu); }
    let layer = ${layout.tiles.layers.map(y => `i32(p.y >= ${y}.)`).join(' + ')};
    let at = RAY_LAMPS + 4u * u32(q.x + ${layout.tiles.across[0]} * (q.y + ${layout.tiles.across[1]} * layer));
    return vec4u(rayCells[at], rayCells[at + 1u], rayCells[at + 2u], rayCells[at + 3u]);
}

fn next(seed: ptr<function, u32>) -> f32 {
    let old = *seed;
    *seed = old * 747796405u + 2891336453u;
    let word = ((old >> ((old >> 28u) + 4u)) ^ old) * 277803737u;
    return f32(((word >> 22u) ^ word) >> 8u) * (1. / 16777216.);
}

fn rayMask(at: vec2u) -> f32 {
    let i = (at.x & 63u) + 64u * (at.y & 63u);
    return rayLights[${LIGHTS * 2}u + (i >> 2u)][i & 3u];
}
// Two blue-noise values per pixel and dimension, rotated by the R2 sequence.
fn blue(pixel: vec2u, dimension: u32) -> vec2f {
    let shift = vec2u(dimension * 17u + 5u * (dimension >> 2u), dimension * 41u);
    let frame = f32(u32(f.ray.x) & 1023u);
    let value = vec2f(rayMask(pixel + shift), rayMask(pixel + shift + vec2u(23u, 47u)));
    return fract(value + frame * vec2f(0.75487767, 0.56984029));
}

fn rayOct(d: vec3f) -> vec2f {
    let n = d / max(abs(d.x) + abs(d.y) + abs(d.z), 0.0001);
    var p = n.xz;
    if (n.y < 0.) { p = (1. - abs(n.zx)) * select(vec2f(-1), vec2f(1), p >= vec2f(0)); }
    return p * 0.5 + 0.5;
}
fn skyLight(d: vec3f, lod: f32) -> vec3f {
    return textureSampleLevel(raySky, raySampler, rayOct(d), lod).rgb;
}

fn rayTangent(n: vec3f) -> mat3x3f {
    let a = select(vec3f(1, 0, 0), vec3f(0, 1, 0), abs(n.x) > 0.7);
    let u = normalize(cross(a, n));
    return mat3x3f(u, cross(n, u), n);
}
fn rayCosine(n: vec3f, seed: ptr<function, u32>) -> vec3f {
    let r = sqrt(next(seed));
    let a = 6.2831853 * next(seed);
    return rayTangent(n) * vec3f(r * cos(a), r * sin(a), sqrt(max(0., 1. - r * r)));
}
// A direction on the sun's disc.
fn raySun(seed: ptr<function, u32>) -> vec3f {
    let r = sqrt(next(seed)) * f.glow.w;
    let a = 6.2831853 * next(seed);
    return normalize(rayTangent(f.sun.xyz) * vec3f(r * cos(a), r * sin(a), 1.));
}

// Resampled importance sampling over all ray lights. 'light' is irradiance / pi
// from the chosen lamp divided by its pick probability; the caller applies the
// cosine and visibility. 'dist' already stops short of the lamp housing.
fn sampleLamp(p: vec3f, n: vec3f, seed: ptr<function, u32>) -> Lamp {
    var mask = rayLampMask(p);
    var sum = 0.;
    var chosen = NONE;
    var weight = 0.;
    var colour = vec3f(0);
    var r = next(seed);
    let count = u32(f.ray.y);
    var word = 0u;
    var bits = mask.x;
    loop {
        while (bits == 0u && word < 3u) {
            word++;
            bits = mask[word];
        }
        if (bits == 0u) { break; }
        let i = 32u * word + countTrailingZeros(bits);
        bits &= bits - 1u;
        // The bits come in order, so the first one past the list ends it.
        if (i >= count) { break; }
        let a = rayLights[2u * i];
        let delta = a.xyz - p;
        let r2 = dot(delta, delta);
        if (r2 >= a.w * a.w) { continue; }
        let b = rayLights[2u * i + 1u];
        let facing = dot(delta, n) * inverseSqrt(max(r2, 0.0001));
        if (facing < -0.25) { continue; }
        let arriving = b.rgb * attenuation(delta, a.w);
        let w = dot(arriving, vec3f(0.3, 0.55, 0.15)) * max(facing, 0.05);
        if (w <= 0.) { continue; }
        sum += w;
        let share = w / sum;
        // One random number serves the whole reservoir.
        if (r < share) {
            chosen = i;
            weight = w;
            colour = arriving;
            r = r / share;
        } else {
            r = (r - share) / (1. - share);
        }
    }
    if (chosen == NONE) { return Lamp(vec3f(0, 1, 0), 0., vec3f(0)); }
    let a = rayLights[2u * chosen];
    let z = next(seed) * 2. - 1.;
    let turn = 6.2831853 * next(seed);
    let ball = vec3f(sqrt(max(0., 1. - z * z)) * vec2f(cos(turn), sin(turn)), z);
    let delta = a.xyz + ball * rayLights[2u * chosen + 1u].w - p;
    let length2 = max(length(delta), 0.0001);
    return Lamp(delta / length2, max(0., length2 - 0.4), colour * (sum / weight));
}

struct RayCached { light: vec3f, sun: f32, count: u32 }
fn rayLoad(slot: u32) -> RayCached {
    let v = rayCache[slot];
    return RayCached(vec3f(unpack2x16float(v.x), unpack2x16float(v.y).x),
        f32((v.y >> 16u) & 255u) / 255., v.y >> 24u);
}
// The cache cell of a hit, moved by up to 0.25 m in the face plane when the
// neighbour has the same face in use, so that the cell pattern dissolves.
fn rayLookup(h: Hit, p: vec3f, seed: ptr<function, u32>) -> RayCached {
    let t = rayTangent(h.n);
    let q = p - h.n * 0.002 + (t[0] * (next(seed) - 0.5) + t[1] * (next(seed) - 0.5)) * 0.5;
    let word = rayCell(q);
    if (word >= 0x1000000u) {
        let near = rayLoad(rayRefs[word & 0xffffffu] * 6u + h.slot % 6u);
        if (near.count > 0u) { return near; }
    }
    return rayLoad(h.slot);
}

fn rayEmission(c: vec4f, detail: bool) -> vec3f {
    let e = c.rgb * c.a;
    // In mirrors lamp glass is as bright as the eye sees it, see gbufferEntry.
    if (detail) { return e * select(1., 2.7, c.a >= 1. && max(c.r, max(c.g, c.b)) > 1.5); }
    return min(e, vec3f(6));
}

// The light that leaves a surface reached by the bounce ray of a cache update.
fn rayBounce(o: vec3f, d: vec3f, seed: ptr<function, u32>) -> vec3f {
    let h = rayNearestStatic(o, d, 1000.);
    if (h.id == NONE) { return skyLight(d, 2.); }
    let p = o + d * h.t;
    let c = hitColour(h, p);
    if (c.a > 0.) { return rayEmission(c, false); }
    // Far boxes keep no cache: sun and sky without a shadow ray.
    if (h.slot == NONE) {
        return c.rgb * (f.glow.rgb * max(0., dot(h.n, f.sun.xyz)) + skyLight(h.n, 4.) * 0.55);
    }
    let held = rayLookup(h, p, seed);
    return c.rgb * (held.light + f.glow.rgb * max(0., dot(h.n, f.sun.xyz)) * held.sun);
}
`;

// One new sample for a cache entry: sun, one lamp and one bounce. Static
// geometry only, so that passing soldiers leave no stains.
const update = /* wgsl */ `
fn rayUpdate(h: Hit, p: vec3f, seed: ptr<function, u32>) {
    let start = p + h.n * 0.002;
    let held = rayLoad(h.slot);
    var sun = 0.;
    let towards = raySun(seed);
    if (dot(h.n, towards) > 0. && !blocked(start, towards, 1000.)) { sun = 1.; }
    var light = vec3f(0);
    let lamp = sampleLamp(start, h.n, seed);
    let facing = dot(h.n, lamp.dir);
    if (facing > 0. && lamp.dist > 0. && !blocked(start, lamp.dir, lamp.dist)) { light = lamp.light * facing; }
    light += rayBounce(start, rayCosine(h.n, seed), seed);
    // A rare bright path must not leave a lasting speckle.
    light *= min(1., 12. / max(max(light.x, max(light.y, light.z)), 0.0001));
    let cap = select(48u, 6u, f.ray.z > 0.);
    let count = min(held.count + 1u, cap);
    let weight = 1. / f32(count);
    let mean = mix(held.light, light, weight);
    // The visibility has eight bits: round at random, so that small steps survive.
    let lit = clamp(mix(held.sun, sun, weight) + (next(seed) - 0.5) / 255., 0., 1.);
    rayCache[h.slot] = vec2u(pack2x16float(mean.xy),
        (pack2x16float(vec2f(mean.z, 0.)) & 0xffffu) | (u32(round(lit * 255.)) << 16u) | (count << 24u));
}
`;

const radiance = writes => /* wgsl */ `
// Radiance leaving the hit towards the ray's origin, without the sun disc.
fn hitRadiance(h: Hit, o: vec3f, d: vec3f, seed: ptr<function, u32>, detail: bool) -> vec3f {
    if (h.id == NONE) { return skyLight(d, select(2., 0., detail)); }
    let p = o + d * h.t;
    let c = hitColour(h, p);
    if (c.a > 0.) { return rayEmission(c, detail); }
    var albedo = c.rgb;
    if (detail) { albedo *= 0.8 + 0.4 * hash(floor((p - h.n * 0.01) * 12.5)); }
    let start = p + h.n * 0.002;
    let ndl = max(0., dot(h.n, f.sun.xyz));
    if (h.slot == NONE) {
        // Moving and far boxes keep no cache.
        var sun = 0.;
        if (ndl > 0. && !blockedAll(start, f.sun.xyz, 1000.)) { sun = ndl; }
        let open = select(1., 0.35, blocked(start, vec3f(0, 1, 0), 8.));
        var light = f.glow.rgb * sun + skyLight(h.n, 4.) * (0.55 * open);
        if (detail) {
            let lamp = sampleLamp(start, h.n, seed);
            let facing = dot(h.n, lamp.dir);
            if (facing > 0. && lamp.dist > 0. && !blocked(start, lamp.dir, lamp.dist)) { light += lamp.light * facing; }
        }
        return albedo * light;
    }
${writes ? `    // Young entries always update, settled ones ever more rarely, down to
    // every sixteenth visit: the full-resolution diffuse ray visits each far
    // more often than a cache needs. After a blast or with fires (f.ray.z,
    // where counts are capped low) every fourth visit updates.
    let age = f32(rayLoad(h.slot).count);
    let chance = select(max(3. / age, 0.0625), select(0.25, 1., age < 4.), f.ray.z > 0.);
    if (next(seed) < chance) { rayUpdate(h, p, seed); }
` : ''}    var held = rayLookup(h, p, seed);
    var sun = held.sun;
    if (detail) {
        sun = 0.;
        if (ndl > 0. && !blockedAll(start, raySun(seed), 1000.)) { sun = 1.; }
        // The cache already holds the lamps. Where it is still empty, sample one.
        if (held.count == 0u) {
            let lamp = sampleLamp(start, h.n, seed);
            let facing = dot(h.n, lamp.dir);
            if (facing > 0. && lamp.dist > 0. && !blocked(start, lamp.dir, lamp.dist)) { held.light = lamp.light * facing; }
        }
    }
    return albedo * (held.light + f.glow.rgb * ndl * sun);
}
`;

// WGSL for group(2). 'common' from gpu-common.js must come before it.
export const tracing = traversal + shading('read_write') + update + radiance(true);
export const tracingView = traversal + shading('read') + radiance(false);
// The traversal alone, for tools that only cast rays.
export const tracingCore = traversal;

// Rays of hand pixels and of the eye. Append to one of the sets above.
export const handTracing = /* wgsl */ `
// For pixels on what the player holds, and for rays from the eye: the world
// without the player's own body (flag bit 30), plus the hands and the weapon
// from a millimetre on.
const RAY_VIEWER = 0x40000000u;
fn nearestHand(o: vec3f, d: vec3f, reach: f32) -> Hit {
    var best = rayStatic(o, d, reach, false);
    var other = rayMoving(o, d, 0.001, best.t, false, 0u, RAY_VIEWER);
    if (other.id != NONE) { best = RayBest(other.t, other.id | MOVER); }
    other = rayMoving(o, d, 0.001, best.t, false, RAY_HANDS, 0u);
    if (other.id != NONE) { best = RayBest(other.t, other.id | MOVER); }
    if (best.id == NONE) { return Hit(reach, NONE, vec3f(0), NONE); }
    return rayFinish(o, d, best);
}
fn blockedHand(o: vec3f, d: vec3f, reach: f32) -> bool {
    if (rayMoving(o, d, 0.001, reach, true, RAY_HANDS, 0u).id != NONE) { return true; }
    if (rayStatic(o, d, reach, true).id != NONE) { return true; }
    return rayMoving(o, d, 0.001, reach, true, 0u, RAY_VIEWER).id != NONE;
}
`;

export function traceLayouts(device) {
    function make(label, visibility, cache) {
        const buffer = (binding, type = 'read-only-storage') => ({ binding, visibility, buffer: { type } });
        return device.createBindGroupLayout({ label, entries: [
            buffer(0), buffer(1), buffer(2), buffer(3), buffer(4), buffer(5, cache),
            { binding: 6, visibility, texture: {} },
            { binding: 7, visibility, sampler: {} },
        ] });
    }
    return {
        compute: make('Ray scene', GPUShaderStage.COMPUTE, 'storage'),
        view: make('Ray scene view', GPUShaderStage.FRAGMENT, 'read-only-storage'),
    };
}

export function createRayScene(device) {
    return rayScene(device, traceLayouts(device), layout, blueNoise);
}

/* Aura Drift - ground cover: grass tufts, reeds and weeds as instanced blades beside the road.
 *
 * Pure part (node tested): AD.FLORA, AD.FLORA_KINDS, AD.floraGround, AD.floraGrid, AD.floraCell, AD.floraCells, AD.floraCount.
 * Three part: AD.createFlora(T, scene, track, biomeId, q, t, occupied) -> { update(pose, race), rebuild(occupied), setQuality(q), setReduced(on), stats(), dispose() }.
 *
 * The cover is a layer of its own, not part of the prop scatter: the prop cap (300 to 2200 instances) is far
 * too small for a meadow. Cells of 16 m are filled deterministically from their coordinates, cached and
 * streamed around the camera. Every tuft stands on the surface the player sees (the rendered terrain
 * triangle, or the road shoulder where that lies above the verge) and shrinks away towards the tier
 * radius, so nothing pops in. A tuft record is seven floats: x, y, h, yaw, scale, tint, kind.
 * Sim (x, y) maps to three [x, h, y]. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;
    const lerp = (a, b, t) => a + (b - a) * t;
    const CELL = 16, STRIDE = 7, FADE = 16, EMPTY = new Float32Array(0);
    const WATER_Y = typeof AD.HARBOUR_WATER_Y === 'number' ? AD.HARBOUR_WATER_Y : -2.2;
    const KINDS = ['grass', 'tall', 'flower', 'dry', 'reed', 'weed'];
    AD.FLORA_KINDS = KINDS;

    /* from/to: metres beyond the road edge. near/far: tufts per square metre beside the road and at `to`.
       patch: share of the ground that stays bare (clearings). mix: kind -> share. tint: [root, tip] blade
       colours, bloom: flower and ear colours. Salt and glacier stay sparse: their identity is bare ground. */
    AD.FLORA = {
        alpine: { from: 2.6, to: 46, near: 1.5, far: 0.3, patch: 0.3, mix: { grass: 0.5, tall: 0.2, flower: 0.3 }, tint: ['#3d6b32', '#86b84e'], bloom: ['#fff6d4', '#ffd84a', '#5f8fe8'] },
        forest: { from: 2.6, to: 52, near: 1.6, far: 0.35, patch: 0.34, mix: { grass: 0.45, tall: 0.2, flower: 0.2, weed: 0.15 }, tint: ['#285230', '#6f9f4a'], bloom: ['#b98be0', '#e6c6f2', '#ffd84a'] },
        desert: { from: 2.8, to: 40, near: 0.42, far: 0.07, patch: 0.55, mix: { dry: 0.65, tall: 0.35 }, tint: ['#8a7a3c', '#d9c47e'], bloom: ['#e8d49a'] },
        harbour: { from: 2.6, to: 34, near: 0.7, far: 0.12, patch: 0.5, mix: { reed: 0.6, grass: 0.4 }, tint: ['#3f5a44', '#7f9a62'], bloom: ['#c59d71'] },
        salt: { from: 2.8, to: 24, near: 0.16, far: 0.03, patch: 0.6, mix: { dry: 0.6, weed: 0.4 }, tint: ['#8f8a62', '#d8cba0'], bloom: ['#c8504a'] },
        industry: { from: 2.6, to: 38, near: 0.7, far: 0.14, patch: 0.5, mix: { weed: 0.55, dry: 0.45 }, tint: ['#4c5c3c', '#8a9a58'], bloom: ['#b06fc0'] },
        glacier: { from: 2.8, to: 26, near: 0.22, far: 0.04, patch: 0.6, mix: { dry: 0.7, weed: 0.3 }, tint: ['#8f8a62', '#d6c898'], bloom: ['#f0e6d0'] },
        metro: { from: 2.6, to: 30, near: 0.8, far: 0.15, patch: 0.45, mix: { grass: 0.5, weed: 0.35, flower: 0.15 }, tint: ['#2f5a3c', '#6f9a5c'], bloom: ['#ff7ab8', '#fff0f6'] }
    };

    /* ---- deterministic helpers ------------------------------------------------------------------ */
    function ihash(a, b) {
        let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35);
        h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
        return (h >>> 0) / 4294967296;
    }
    function vnoise(x, y, seed) {
        const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
        const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), sx = xi + seed * 7919;
        return lerp(lerp(ihash(sx, yi), ihash(sx + 1, yi), u), lerp(ihash(sx, yi + 1), ihash(sx + 1, yi + 1), u), v);
    }

    /* ---- circles the cover keeps clear ----------------------------------------------------------- */
    let gridSeq = 0;
    AD.floraGrid = function (circles) {
        const map = new Map();
        for (const c of circles) {
            const r = Math.max(0, c.r || 0);
            if (!isFinite(c.x) || !isFinite(c.y)) continue;
            for (let gx = Math.floor((c.x - r) / CELL); gx <= Math.floor((c.x + r) / CELL); gx++) {
                for (let gy = Math.floor((c.y - r) / CELL); gy <= Math.floor((c.y + r) / CELL); gy++) {
                    const key = gx + ',' + gy;
                    (map.get(key) || map.set(key, []).get(key)).push(c);
                }
            }
        }
        return {
            id: ++gridSeq,
            hit(x, y) {
                const list = map.get(Math.floor(x / CELL) + ',' + Math.floor(y / CELL));
                if (!list) return false;
                for (const c of list) { const dx = x - c.x, dy = y - c.y, r = c.r || 0; if (dx * dx + dy * dy < r * r) return true; }
                return false;
            }
        };
    };
    /* Spectator stages, trackside furniture, pet decor and landmarks: bare ground by contract. Bridges and
       the start gantry span the road, so the cover grows under them. */
    const baseGrids = new WeakMap();
    function baseGrid(track) {
        let g = baseGrids.get(track);
        if (g) return g;
        const list = [];
        const add = (items, pad) => {
            if (!items) return;
            for (const o of items) if (o && isFinite(o.x) && isFinite(o.y) && !o.bridge && o.name !== 'gantry') list.push({ x: o.x, y: o.y, r: Math.max(0, o.r || 0) + pad });
        };
        add(typeof AD.roadsideSites === 'function' ? AD.roadsideSites(track) : null, 2);
        add(typeof AD.furnitureProps === 'function' ? AD.furnitureProps(track) : null, 1);
        add(typeof AD.petDecorPlacements === 'function' ? AD.petDecorPlacements(track) : null, 1.5);
        add(typeof AD.landmarkPlacements === 'function' ? AD.landmarkPlacements(track) : null, 1.5);
        g = AD.floraGrid(list);
        g.list = list;
        baseGrids.set(track, g);
        return g;
    }

    /* ---- root height -------------------------------------------------------------------------------- */
    /* The rendered terrain triangle, or the road shoulder where that lies above the flat verge: the road
       module draws the shoulder from the road edge out to 10 m (less on the inside of tight turns), 0.04 to
       0.38 m above the verge (aura-drift-road.js, createRoad, the "shoulders" block). */
    AD.floraGround = function (track, biomeId, x, y, cell) {
        const h = AD.terrainMeshHeight(track, biomeId, x, y, cell || 8);
        const smp = AD.sampleTrack(track, x, y);
        const e = Math.abs(smp.offset) - smp.halfWidth;
        if (e <= 0) return h;
        const S = track.samples, N = S.length, k = smp.index;
        const a = S[(k - 3 + N) % N], b = S[(k + 3) % N];
        const cur = Math.max(1e-4, S[k].curvature !== undefined ? S[k].curvature : track.curvature[k]);
        const ext = (a.tx * b.ty - a.ty * b.tx) * (smp.offset >= 0 ? 1 : -1) > 0 ? clamp(0.8 / cur - smp.halfWidth, 1.5, 10) : 10;
        if (e >= ext) return h;
        const mid = Math.min(2.4, ext * 0.3);
        const lift = e <= mid ? lerp(-0.02, -0.12, e / mid) : lerp(-0.12, -0.36, (e - mid) / (ext - mid));
        return Math.max(h, (S[k].z || 0) + lift);
    };

    /* ---- cells ---------------------------------------------------------------------------------------- */
    const caches = new WeakMap();
    function cacheFor(track) { let c = caches.get(track); if (!c) caches.set(track, c = new Map()); return c; }
    AD.floraForget = function (track) { const c = caches.get(track); if (c) c.clear(); };

    /* opts: { cell: terrain cell size of the rendered mesh, density: multiplier, occupied: AD.floraGrid result }.
       Returns a Float32Array of tuft records, seven floats each. */
    AD.floraCell = function (track, biomeId, cx, cy, opts) {
        const spec = AD.FLORA[biomeId];
        if (!spec) return EMPTY;
        const o = opts || {}, cell = o.cell || 8, density = o.density === undefined ? 1 : o.density;
        const grid = o.occupied || baseGrid(track), cache = cacheFor(track);
        const key = biomeId + '/' + cx + '/' + cy + '/' + cell + '/' + density + '/' + grid.id;
        const hit = cache.get(key);
        if (hit) return hit;
        /* A cell far from the road holds nothing: skip the whole candidate loop. */
        const mid = AD.sampleTrack(track, (cx + 0.5) * CELL, (cy + 0.5) * CELL), reach = CELL * 0.71;
        const centre = Math.hypot((cx + 0.5) * CELL - mid.x, (cy + 0.5) * CELL - mid.y) - mid.halfWidth;
        if (centre - reach > spec.to || centre + reach < spec.from) { cache.set(key, EMPTY); return EMPTY; }
        const rng = AD.rng(AD.hashString(track.id + '/flora/' + track.seed + '/' + cx + '/' + cy));
        const patchSeed = AD.hashString(track.id + '/flora-patch/' + biomeId) & 0xffff;
        const names = Object.keys(spec.mix), shares = names.map(n => spec.mix[n]), index = names.map(n => KINDS.indexOf(n));
        const out = [], count = Math.max(1, Math.round(spec.near * density * CELL * CELL));
        for (let i = 0; i < count; i++) {
            const x = (cx + rng()) * CELL, y = (cy + rng()) * CELL;
            const r1 = rng(), r2 = rng(), r3 = rng(), r4 = rng(), r5 = rng();
            const smp = AD.sampleTrack(track, x, y);
            const e = Math.hypot(x - smp.x, y - smp.y) - smp.halfWidth;
            if (e < spec.from || e > spec.to) continue;
            const t = (e - spec.from) / (spec.to - spec.from), patch = vnoise(x / 30, y / 30, patchSeed);
            const keep = lerp(1, spec.far / spec.near, t) * clamp((patch - spec.patch) / (1 - spec.patch) * 1.7, 0, 1);
            if (r1 >= keep || grid.hit(x, y)) continue;
            if (biomeId === 'harbour' && typeof AD.propSide === 'function' && AD.propSide(track, biomeId, x, y) !== 'quay') continue;
            if (typeof AD.terrainSlopeAt === 'function' && AD.terrainSlopeAt(track, biomeId, x, y, 1.5).slope > 0.8) continue;
            const h = AD.floraGround(track, biomeId, x, y, cell);
            if (biomeId === 'harbour' && h < WATER_Y + 0.8) continue;
            let kind = 0;
            for (let j = 0, acc = 0; j < shares.length; j++) { acc += shares[j]; kind = j; if (r5 < acc) break; }
            if (index[kind] < 0) continue;
            out.push(x, y, h, r2 * Math.PI * 2, 0.75 + r3 * 0.6, clamp(patch + (r4 - 0.5) * 0.25, 0, 1), index[kind]);
        }
        const data = new Float32Array(out);
        if (cache.size > 1600) cache.clear();
        cache.set(key, data);
        return data;
    };

    /* Cells whose centre lies within `radius` of the view, nearest first. */
    AD.floraCells = function (view, radius) {
        const reach = radius + CELL * 0.71, list = [];
        for (let cx = Math.floor((view.x - reach) / CELL); cx <= Math.floor((view.x + reach) / CELL); cx++) {
            for (let cy = Math.floor((view.y - reach) / CELL); cy <= Math.floor((view.y + reach) / CELL); cy++) {
                const d = Math.hypot((cx + 0.5) * CELL - view.x, (cy + 0.5) * CELL - view.y);
                if (d <= reach) list.push({ cx: cx, cy: cy, d: d });
            }
        }
        list.sort((a, b) => a.d - b.d || a.cx - b.cx || a.cy - b.cy);
        return list;
    };

    AD.floraCount = function (track, biomeId, view, radius, opts) {
        let n = 0;
        for (const c of AD.floraCells(view, radius)) n += AD.floraCell(track, biomeId, c.cx, c.cy, opts).length;
        return n / STRIDE;
    };

    /* ---- the three.js part ------------------------------------------------------------------------------ */
    AD.createFlora = function (T, scene, track, biomeId, q, t, occupied) {
        const spec = AD.FLORA[biomeId] || null;
        const group = new T.Group();
        group.name = 'flora';
        scene.add(group);
        const wind = { value: 0 }, windAmp = { value: 1 };
        const srgbLin = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
        const hexLin = hex => { const n = parseInt(String(hex).replace('#', ''), 16) || 0; return [srgbLin((n >> 16 & 255) / 255), srgbLin((n >> 8 & 255) / 255), srgbLin((n & 255) / 255)]; };
        const SWAY = { grass: 0.3, tall: 0.1, flower: 0.26, dry: 0.22, reed: 0.07, weed: 0.16 };
        const SHADE = { grass: [1, 1, 1], tall: [0.95, 1, 0.9], flower: [1, 1, 1], dry: [1.08, 1, 0.82], reed: [0.9, 1, 0.95], weed: [0.85, 0.98, 0.9] };
        let reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        let glq = q || {}, kinds = [], byIndex = [], grid = null, cellOpts = null, cap = 0, radius = 0;
        let lastView = null, lastTime = -1, clock = 0, prevNow = 0, tufts = 0, triangles = 0, cellsUsed = 0;

        /* A tuft is a rosette of single triangles (bent blades and ears use a few more): cheap, texture-free
           and double sided. The normals lean up, so the cover is lit like the ground under it. */
        function tuftGeometry(kind) {
            const rng = AD.rng(AD.hashString('flora-geometry/' + kind));
            const pos = [], col = [], nrm = [], shade = SHADE[kind] || SHADE.grass;
            const root = hexLin(spec.tint[0]).map((v, i) => v * shade[i]), tip = hexLin(spec.tint[1]).map((v, i) => v * shade[i]);
            const bloom = (spec.bloom || ['#ffffff']).map(hexLin);
            const put = (x, y, z, c, k) => {
                pos.push(x, y, z); col.push(c[0] * k, c[1] * k, c[2] * k);
                const l = Math.hypot(x * 0.35, 1, z * 0.35);
                nrm.push(x * 0.35 / l, 1 / l, z * 0.35 / l);
            };
            /* One blade: `segs` 1 = a spike, 3 = bent outwards. `c0`/`c1` are the root and tip colours. */
            const blade = (a, foot, h, lean, w, segs, c0, c1, y0) => {
                const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx, bx = dx * foot, bz = dz * foot;
                const p0 = [bx - px * w * 0.5, y0, bz - pz * w * 0.5], p1 = [bx + px * w * 0.5, y0, bz + pz * w * 0.5];
                if (segs === 1) { put(...p0, c0, 0.55); put(...p1, c0, 0.55); put(bx + dx * lean, y0 + h, bz + dz * lean, c1, 1); return; }
                const m0 = [bx + dx * lean * 0.35 - px * w * 0.34, y0 + h * 0.55, bz + dz * lean * 0.35 - pz * w * 0.34];
                const m1 = [bx + dx * lean * 0.35 + px * w * 0.34, y0 + h * 0.55, bz + dz * lean * 0.35 + pz * w * 0.34];
                const top = [bx + dx * lean, y0 + h, bz + dz * lean];
                put(...p0, c0, 0.55); put(...p1, c0, 0.55); put(...m1, c1, 0.8);
                put(...p0, c0, 0.55); put(...m1, c1, 0.8); put(...m0, c1, 0.8);
                put(...m0, c1, 0.8); put(...m1, c1, 0.8); put(...top, c1, 1.05);
            };
            /* A flat diamond on a thin stem: flower heads and seed ears. */
            const head = (a, foot, h, size, c, y0) => {
                const dx = Math.cos(a), dz = Math.sin(a), bx = dx * foot, bz = dz * foot, top = [bx + dx * 0.08, y0 + h, bz + dz * 0.08];
                blade(a, foot, h, 0.08, 0.03, 1, root, tip, y0);
                const sx = -dz * size, sz = dx * size, ux = dx * size * 0.8, uz = dz * size * 0.8;
                put(top[0] - sx, top[1], top[2] - sz, c, 0.9); put(top[0] + ux, top[1] + size * 0.9, top[2] + uz, c, 1.1); put(top[0] + sx, top[1], top[2] + sz, c, 0.9);
                put(top[0] - sx, top[1], top[2] - sz, c, 0.9); put(top[0] + sx, top[1], top[2] + sz, c, 0.9); put(top[0] - ux, top[1] - size * 0.9, top[2] - uz, c, 0.75);
            };
            const n = (count, fn) => { for (let i = 0; i < count; i++) fn((i + rng() * 0.6) / count * Math.PI * 2, rng(), rng(), rng()); };
            if (kind === 'grass') n(9, (a, r1, r2, r3) => blade(a, 0.04 + r1 * 0.09, 0.28 + r2 * 0.24, 0.1 + r3 * 0.2, 0.075, 1, root, tip, 0));
            else if (kind === 'tall') { n(5, (a, r1, r2, r3) => blade(a, 0.03 + r1 * 0.07, 0.7 + r2 * 0.4, 0.12 + r3 * 0.25, 0.07, 3, root, tip, 0)); n(2, (a, r1, r2) => head(a + 1, 0.06 + r1 * 0.05, 0.9 + r2 * 0.3, 0.05, bloom[0], 0)); }
            else if (kind === 'flower') { n(6, (a, r1, r2, r3) => blade(a, 0.04 + r1 * 0.08, 0.26 + r2 * 0.2, 0.1 + r3 * 0.18, 0.07, 1, root, tip, 0)); n(3, (a, r1, r2, r3) => head(a + 0.7, 0.08 + r1 * 0.08, 0.4 + r2 * 0.2, 0.07, bloom[Math.floor(r3 * bloom.length) % bloom.length], 0)); }
            else if (kind === 'dry') n(8, (a, r1, r2, r3) => blade(a, 0.03 + r1 * 0.07, 0.34 + r2 * 0.36, 0.18 + r3 * 0.32, 0.05, 1, root, tip, 0));
            else if (kind === 'reed') { n(6, (a, r1, r2, r3) => blade(a, 0.04 + r1 * 0.08, 0.85 + r2 * 0.6, 0.08 + r3 * 0.2, 0.055, 1, root, tip, 0)); n(2, (a, r1, r2) => head(a + 0.5, 0.06 + r1 * 0.05, 1.15 + r2 * 0.35, 0.045, bloom[0], 0)); }
            else n(5, (a, r1, r2, r3) => {
                /* broad leaf: a low rhombus */
                const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx, w = 0.09 + r1 * 0.05, len = 0.26 + r2 * 0.2, lift = 0.12 + r3 * 0.14;
                const mid = [dx * len * 0.5, lift, dz * len * 0.5];
                put(0, 0.02, 0, root, 0.55); put(mid[0] + px * w, mid[1], mid[2] + pz * w, tip, 0.85); put(dx * len, lift * 0.8, dz * len, tip, 1);
                put(0, 0.02, 0, root, 0.55); put(dx * len, lift * 0.8, dz * len, tip, 1); put(mid[0] - px * w, mid[1], mid[2] - pz * w, tip, 0.85);
            });
            const geo = new T.BufferGeometry();
            geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
            geo.setAttribute('color', new T.Float32BufferAttribute(col, 3));
            geo.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3));
            geo.computeBoundingSphere();
            return geo;
        }

        function build() {
            dispose(false);
            if (!spec) return;
            const rule = (AD.TERRAIN && AD.TERRAIN[biomeId]) || {};
            const nearCell = (glq.terrainCell || 8) * (rule.kind === 'flat' && !rule.water ? 2 : 1);
            cap = Math.floor((glq.triangles || 500000) * 0.15 / 12);
            radius = Math.max(60, (glq.propRadius || 320) * 0.25);
            const base = baseGrid(track);
            grid = AD.floraGrid(base.list.concat((occupied || []).filter(p => p && p.kind === 'scatter' && isFinite(p.x) && isFinite(p.y)).map(p => ({ x: p.x, y: p.y, r: Math.max(0, p.r || 0) * 0.6 }))));
            cellOpts = { cell: nearCell, density: (glq.props || 700) < 500 ? 0.8 : 1, occupied: grid };
            for (const name of Object.keys(spec.mix)) {
                const share = spec.mix[name] / Object.keys(spec.mix).reduce((s, k) => s + spec.mix[k], 0);
                const k = { name: name, index: KINDS.indexOf(name), cap: Math.min(cap, Math.ceil(cap * share * 1.3) + 48), count: 0, tris: 0, mesh: null, geo: null, mat: null };
                if (k.index < 0) continue;
                const strength = SWAY[name] || 0.2;
                k.geo = tuftGeometry(name);
                k.tris = k.geo.getAttribute('position').count / 3;
                k.mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide });
                k.mat.onBeforeCompile = shader => {
                    shader.uniforms.uWind = wind; shader.uniforms.uWindAmp = windAmp;
                    shader.vertexShader = 'uniform float uWind, uWindAmp;\n' + shader.vertexShader.replace('#include <begin_vertex>',
                        '#include <begin_vertex>\n#ifdef USE_INSTANCING\n float ph = instanceMatrix[3].x * 0.21 + instanceMatrix[3].z * 0.17;\n#else\n float ph = 0.0;\n#endif\n' +
                        ' float sw = transformed.y * transformed.y * ' + strength.toFixed(5) + ' * uWindAmp;\n transformed.x += sin(uWind * 1.9 + ph) * sw; transformed.z += cos(uWind * 1.4 + ph * 1.3) * sw * 0.7;');
                };
                k.mat.customProgramCacheKey = () => 'agdrift-flora-' + strength;
                k.mesh = new T.InstancedMesh(k.geo, k.mat, k.cap);
                k.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
                k.mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(k.cap * 3), 3);
                k.mesh.instanceColor.setUsage(T.DynamicDrawUsage);
                k.mesh.count = 0; k.mesh.visible = false;
                k.mesh.frustumCulled = false; k.mesh.castShadow = false; k.mesh.receiveShadow = true;
                k.mesh.matrixAutoUpdate = false;
                group.add(k.mesh);
                kinds.push(k);
                /* Tuft records carry the index into FLORA_KINDS, so the lookup has to be by that index. */
                byIndex[k.index] = k;
            }
            lastView = null;
        }

        function refill(view) {
            const fills = AD.floraCells(view, radius).map(c => AD.floraCell(track, biomeId, c.cx, c.cy, cellOpts));
            /* Over the cap every cell keeps the same share of its tufts. They are stored in random order, so a
               prefix thins evenly: the cover still reaches the full radius and fades at the rim instead of
               ending in a hard edge wherever a nearest-first fill happens to run out. */
            let total = 0;
            for (const d of fills) total += d.length;
            const keep = total > cap * STRIDE ? cap * STRIDE / total : 1;
            for (const k of kinds) k.count = 0;
            let n = 0, debt = 0;
            for (const data of fills) {
                let take = data.length;
                if (keep < 1) { debt += data.length * keep; take = Math.floor(debt / STRIDE) * STRIDE; debt -= take; }
                for (let i = 0; i < take && n < cap; i += STRIDE) {
                    const x = data[i], y = data[i + 1], fade = (radius - Math.hypot(x - view.x, y - view.y)) / FADE;
                    if (fade <= 0) continue;
                    const k = byIndex[data[i + 6]];
                    if (!k || k.count >= k.cap) continue;
                    const s = data[i + 4] * (fade < 1 ? fade : 1), yaw = data[i + 3], cs = Math.cos(yaw) * s, sn = Math.sin(yaw) * s;
                    const m = k.mesh.instanceMatrix.array, o = k.count * 16;
                    m[o] = cs; m[o + 1] = 0; m[o + 2] = -sn; m[o + 3] = 0;
                    m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0;
                    m[o + 8] = sn; m[o + 9] = 0; m[o + 10] = cs; m[o + 11] = 0;
                    m[o + 12] = x; m[o + 13] = data[i + 2]; m[o + 14] = y; m[o + 15] = 1;
                    const tint = data[i + 5], v = 0.78 + 0.34 * tint, w = tint - 0.5, cl = k.mesh.instanceColor.array, co = k.count * 3;
                    cl[co] = v * (1 + 0.1 * w); cl[co + 1] = v; cl[co + 2] = v * (1 - 0.14 * w);
                    k.count++; n++;
                }
            }
            let tris = 0;
            for (const k of kinds) {
                k.mesh.count = k.count; k.mesh.visible = k.count > 0;
                k.mesh.instanceMatrix.needsUpdate = true; k.mesh.instanceColor.needsUpdate = true;
                tris += k.count * k.tris;
            }
            tufts = n; triangles = tris; cellsUsed = fills.length;
        }

        function dispose(final) {
            for (const k of kinds) { if (k.mesh) k.mesh.dispose(); if (k.geo) k.geo.dispose(); if (k.mat) k.mat.dispose(); }
            for (const c of group.children.slice()) group.remove(c);
            kinds = []; byIndex = [];
            AD.floraForget(track);
            if (final) group.removeFromParent();
        }

        build();
        return {
            update(pose, race) {
                const now = typeof performance !== 'undefined' ? performance.now() : 0;
                const dt = prevNow ? clamp((now - prevNow) / 1000, 0, 0.1) : 0;
                prevNow = now;
                const gust = race && race.conditions && race.conditions.state ? race.conditions.state.gust : 0.35;
                if (!reduced) { clock += dt; wind.value = clock; windAmp.value = 0.8 + gust * 1.4; } else windAmp.value = 0;
                if (!kinds.length) return;
                const e = pose.eye, tg = pose.target || e;
                let fx = tg[0] - e[0], fy = tg[2] - e[2];
                const fl = Math.hypot(fx, fy) || 1;
                fx /= fl; fy /= fl;
                const moved = lastView ? Math.hypot(e[0] - lastView.x, e[2] - lastView.y) : 1e9;
                const turned = lastView ? fx * lastView.fx + fy * lastView.fy : -1;
                if (!lastView || moved > 6 || turned < 0.9 || now - lastTime > 400) {
                    lastView = { x: e[0], y: e[2], fx: fx, fy: fy };
                    lastTime = now;
                    refill(lastView);
                }
            },
            rebuild(next) { occupied = next || occupied; build(); },
            setQuality(next) {
                if (!next) return;
                const changed = next.props !== glq.props || next.propRadius !== glq.propRadius || next.terrainCell !== glq.terrainCell || next.triangles !== glq.triangles;
                glq = next;
                if (changed) build();
            },
            setReduced(on) { reduced = !!on; },
            stats() { return { tufts: tufts, triangles: triangles, cells: cellsUsed, kinds: kinds.length, radius: radius, cap: cap }; },
            dispose() { dispose(true); }
        };
    };
})();

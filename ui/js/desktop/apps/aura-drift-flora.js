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
    /* The kinds are the cells of the plants atlas (ui/3d/aura-drift/surfaces-v1/plants.webp): crossed photo cards. */
    const KINDS = ['meadow', 'seedheads', 'daisies', 'gentian', 'fern', 'blueberry', 'golden', 'shrub'];
    AD.FLORA_KINDS = KINDS;
    /* Tells AD.vergePlants (scenery) that the cards replace its flat triangles in the terrain. */
    AD.vergeCards = true;

    /* from/to: metres beyond the road edge. near/far: clumps per square metre beside the road and at `to`.
       patch: share of the ground that stays bare (clearings). mix: kind -> share. tint: [root, tip] reference
       colours of the biome (root = the ground the cards merge into). grade: colour multiplier on the photo
       (dull, dark or frosted per biome). Salt and glacier stay sparse: their identity is bare ground. */
    AD.FLORA = {
        alpine: { from: 2.6, to: 46, near: 1.3, far: 0.28, patch: 0.28, mix: { meadow: 0.42, seedheads: 0.2, daisies: 0.2, gentian: 0.18 }, tint: ['#3d6b32', '#86b84e'], bloom: ['#fff6d4'], grade: [1, 1, 1] },
        forest: { from: 2.6, to: 52, near: 1.4, far: 0.32, patch: 0.42, scale: 12, mix: { meadow: 0.5, seedheads: 0.1, fern: 0.2, blueberry: 0.12, gentian: 0.08 }, tint: ['#2d4a2c', '#6c8a48'], bloom: ['#b98be0'], grade: [0.84, 0.9, 0.78] },
        desert: { from: 2.8, to: 40, near: 0.55, far: 0.06, patch: 0.62, scale: 9, mix: { golden: 0.72, shrub: 0.28 }, tint: ['#7a6c48', '#b8a678'], bloom: ['#e8d49a'], grade: [0.74, 0.7, 0.62] },
        harbour: { from: 2.6, to: 34, near: 0.55, far: 0.1, patch: 0.5, mix: { golden: 0.4, meadow: 0.6 }, tint: ['#3f5a44', '#7f9a62'], bloom: ['#c59d71'], grade: [0.7, 0.78, 0.8] },
        salt: { from: 2.8, to: 24, near: 0.17, far: 0.03, patch: 0.6, mix: { shrub: 0.8, golden: 0.2 }, tint: ['#8f8a62', '#d8cba0'], bloom: ['#c8504a'], grade: [1.05, 1.02, 0.96] },
        industry: { from: 2.6, to: 38, near: 0.6, far: 0.12, patch: 0.5, mix: { golden: 0.36, shrub: 0.24, meadow: 0.4 }, tint: ['#4c5c3c', '#8a9a58'], bloom: ['#b06fc0'], grade: [0.8, 0.8, 0.76] },
        glacier: { from: 2.8, to: 26, near: 0.1, far: 0.02, patch: 0.7, scale: 9, mix: { golden: 0.6, meadow: 0.4 }, tint: ['#9aa6ac', '#e4eef2'], bloom: ['#f0f4f8'], grade: [0.8, 0.9, 1.05], frost: 0.85 },
        metro: { from: 17.5, to: 60, near: 0.45, far: 0.09, patch: 0.45, mix: { meadow: 0.7, daisies: 0.3 }, tint: ['#2f5a3c', '#6f9a5c'], bloom: ['#ff7ab8'], grade: [0.55, 0.62, 0.72] }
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
            const t = (e - spec.from) / (spec.to - spec.from), patch = vnoise(x / (spec.scale || 30), y / (spec.scale || 30), patchSeed);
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
    /* Pixel boxes of the plants atlas (surfaces-v1/manifest.json, atlases.plants), roots at the bottom edge,
       and the height in metres of a scale 1 clump. Kept here so the geometry exists before the manifest arrives. */
    const ATLAS_W = 2048, ATLAS_H = 1024;
    const CARDS = {
        meadow: { x: 10, y: 145, w: 492, h: 367, hm: 0.62, sway: 0.3 },
        seedheads: { x: 522, y: 36, w: 492, h: 476, hm: 0.95, sway: 0.24 },
        daisies: { x: 1034, y: 83, w: 492, h: 429, hm: 0.58, sway: 0.28 },
        gentian: { x: 1546, y: 65, w: 492, h: 447, hm: 0.52, sway: 0.26 },
        fern: { x: 10, y: 645, w: 492, h: 379, hm: 0.72, sway: 0.1 },
        blueberry: { x: 522, y: 592, w: 492, h: 432, hm: 0.6, sway: 0.1 },
        golden: { x: 1034, y: 558, w: 492, h: 466, hm: 0.8, sway: 0.2 },
        shrub: { x: 1546, y: 634, w: 492, h: 390, hm: 0.95, sway: 0.05 }
    };
    AD.FLORA_CARDS = CARDS;
    const srgbLin = v => v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
    const hexLin = hex => { const n = parseInt(String(hex).replace('#', ''), 16) || 0; return [srgbLin((n >> 16 & 255) / 255), srgbLin((n >> 8 & 255) / 255), srgbLin((n & 255) / 255)]; };
    AD.hexLinear = hexLin;

    /* One shared lookup for the three modules that use the surface atlases (flora, foliage, city): the surface
       loader when it exists, a plain texture loader otherwise, or nothing (the cards then show their tint only). */
    AD.surfaceTex = function (T, file, opts) {
        const o = opts || {};
        if (AD.surfaces && typeof AD.surfaces.get === 'function') return { tex: AD.surfaces.get(T, file, o), release(t) { if (AD.surfaces.release) AD.surfaces.release(t); } };
        if (typeof T.TextureLoader === 'function') {
            const tex = new T.TextureLoader().load('/3d/aura-drift/surfaces-v1/' + file);
            tex.colorSpace = o.srgb === false ? T.NoColorSpace : T.SRGBColorSpace;
            tex.anisotropy = o.aniso || 4;
            if (o.repeat) tex.wrapS = tex.wrapT = T.RepeatWrapping;
            return { tex: tex, release(t) { t.dispose(); } };
        }
        return { tex: null, release() {} };
    };

    /* A clump: three photo cards crossed at 60 degrees, each bent (3 rows, 4 triangles). UVs address the atlas
       directly, so one material and one texture serve every kind. Position keeps the card geometry in metres;
       the shader reads position.xz as the outward direction for the soft normals. */
    function clumpGeometry(T, kind, seed) {
        const c = CARDS[kind], H = c.hm, W = H * (c.w / c.h);
        const u0 = (c.x + 2) / ATLAS_W, u1 = (c.x + c.w - 2) / ATLAS_W, v0 = 1 - (c.y + c.h - 2) / ATLAS_H, v1 = 1 - (c.y + 2) / ATLAS_H;
        const rng = AD.rng(AD.hashString('flora-card/' + kind + '/' + seed));
        const pos = [], uv = [], idx = [], nrm = [], base = rng() * Math.PI;
        const rows = [[0, 0], [0.5, 0.04], [1, 0.12]];
        for (let q = 0; q < 3; q++) {
            const a = base + q * Math.PI / 3, ax = Math.cos(a), az = Math.sin(a), nx = -az, nz = ax, sgn = q % 2 ? -1 : 1, flip = q === 1;
            const b = q * 6;
            for (let r = 0; r < 3; r++) {
                const y = rows[r][0] * H, bend = rows[r][1] * H * sgn, w = W * 0.5 * (r === 0 ? 0.94 : 1);
                for (let s = 0; s < 2; s++) {
                    const side = s ? 1 : -1;
                    pos.push(ax * w * side + nx * bend, y, az * w * side + nz * bend);
                    uv.push(flip ? (s ? u0 : u1) : (s ? u1 : u0), v0 + (v1 - v0) * rows[r][0]);
                    nrm.push(0, 1, 0);
                }
            }
            idx.push(b, b + 1, b + 3, b, b + 3, b + 2, b + 2, b + 3, b + 5, b + 2, b + 5, b + 4);
        }
        const geo = new T.BufferGeometry();
        geo.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new T.Float32BufferAttribute(nrm, 3));
        geo.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx);
        geo.computeBoundingSphere();
        return geo;
    }

    const VERT_PARS = 'uniform float uWind, uWindAmp, uSway, uH;\nuniform vec4 uCar[3];\nvarying float vH;\nvarying vec3 vWP;\nvarying float vGw;\n';
    const VERT_NORMAL = 'float hh = clamp(position.y / uH, 0.0, 1.0);\n' +
        'vec3 objectNormal = normalize(vec3(position.x, 0.0, position.z) * (0.9 * hh / uH) + vec3(0.0, 1.0, 0.0));\n';
    const VERT_MOVE = '#include <begin_vertex>\nvH = hh;\n' +
        '#ifdef USE_INSTANCING\n vec3 rootW = instanceMatrix[3].xyz; float ph = rootW.x * 0.21 + rootW.z * 0.17; mat3 imx = mat3(instanceMatrix); float s2 = max(dot(imx[0], imx[0]), 1e-5);\n' +
        '#else\n vec3 rootW = vec3(0.0); float ph = 0.0; mat3 imx = mat3(1.0); float s2 = 1.0;\n#endif\n' +
        ' float kb = hh * hh;\n' +
        ' transformed.x += sin(uWind * 1.9 + ph) * uSway * uWindAmp * uH * kb * 0.5;\n transformed.z += cos(uWind * 1.4 + ph * 1.3) * uSway * uWindAmp * uH * kb * 0.35;\n' +
        /* the shared gust front (AD.atmos) lays the meadow over as it runs through; none without wind (reduced motion) */
        '#ifdef AD_GUST\n float gw = adGust(rootW.xz, uAtT) * min(uWindAmp, 1.0);\n#else\n float gw = 0.0;\n#endif\n vGw = gw * hh;\n' +
        ' vec3 push = vec3(0.83, -0.3, 0.56) * gw * kb * uH * sqrt(s2) * (0.2 + uSway * 2.0);\n' +
        ' for (int i = 0; i < 3; i++) {\n  vec2 dd = rootW.xz - uCar[i].xz; float f = 1.0 - smoothstep(0.0, max(uCar[i].w, 0.01), length(dd)); f *= f * step(0.01, uCar[i].w);\n' +
        '  push += vec3(normalize(dd + vec2(1e-4)).x, -0.3, normalize(dd + vec2(1e-4)).y) * f * kb * uH * 0.8;\n }\n' +
        ' transformed += (push * imx) / s2;\n';
    const VERT_WORLD = '#include <project_vertex>\n{ vec4 wp4 = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n wp4 = instanceMatrix * wp4;\n#endif\n vWP = (modelMatrix * wp4).xyz; }\n';
    const FRAG_PARS = 'uniform vec3 uGround, uGrade, uSunDir, uSunCol;\nuniform float uTrans, uFrost;\nvarying float vH;\nvarying vec3 vWP;\nvarying float vGw;\n';
    const FRAG_MAP = '#ifdef USE_MAP\n vec4 sdc = texture2D(map, vMapUv);\n vec2 tdx = dFdx(vMapUv * vec2(2048.0, 1024.0)), tdy = dFdy(vMapUv * vec2(2048.0, 1024.0));\n' +
        ' float mip = 0.5 * log2(max(max(dot(tdx, tdx), dot(tdy, tdy)), 1.0));\n sdc.a = min(1.0, sdc.a * (1.0 + mip * 0.32));\n diffuseColor *= sdc;\n#endif\n' +
        ' float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));\n float rt = smoothstep(0.0, 0.5, vH);\n' +
        ' diffuseColor.rgb = mix(uGround * (0.4 + lum * 1.6), diffuseColor.rgb, 0.3 + 0.7 * rt);\n' +
        ' diffuseColor.rgb *= mix(0.4, 1.0, smoothstep(0.0, 0.5, vH)) * uGrade;\n' +
        ' diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.82, 0.92, 1.0) * (lum * 0.8 + 0.42), uFrost * smoothstep(0.0, 0.55, vH));\n' +
        /* bent blades show their pale side: the gust is visible from far away */
        ' diffuseColor.rgb *= 1.0 + vGw * 0.34;\n';
    const FRAG_NORMAL = 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;\n';
    const FRAG_OPAQUE = '{ vec3 V = normalize(cameraPosition - vWP); float tr = pow(clamp(dot(-V, uSunDir), 0.0, 1.0), 3.0);\n' +
        ' outgoingLight += diffuseColor.rgb * uSunCol * tr * vH * vH * uTrans; }\n#include <opaque_fragment>\n';

    AD.createFlora = function (T, scene, track, biomeId, q, t, occupied) {
        const spec = AD.FLORA[biomeId] || null;
        const group = new T.Group();
        group.name = 'flora';
        scene.add(group);
        const look = (AD.LOOK && AD.LOOK[biomeId]) || {};
        const night = !!look.night;
        const U = {
            uWind: { value: 0 }, uWindAmp: { value: 1 }, uCar: { value: new Float32Array(12) },
            uGround: { value: hexLin((look.terrain && look.terrain.mid) || (spec && spec.tint[0]) || '#4a6a3a') },
            uGrade: { value: spec ? spec.grade.slice() : [1, 1, 1] },
            uSunDir: { value: AD.sunDirection ? AD.sunDirection(look, 2) : [0.5, 0.6, 0.6] },
            uSunCol: { value: hexLin(look.sun || '#ffffff').map(v => v * (night ? 0.25 : 0.9)) },
            uTrans: { value: night ? 0.2 : 0.9 }, uFrost: { value: spec && spec.frost || 0 }
        };
        let reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
        let glq = q || {}, kinds = [], byIndex = [], grid = null, cellOpts = null, cap = 0, radius = 0, atlas = null;
        let lastView = null, lastTime = -1, clock = 0, prevNow = 0, tufts = 0, triangles = 0, cellsUsed = 0;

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
            atlas = AD.surfaceTex(T, 'plants.webp', { srgb: true, repeat: false, aniso: 4 });
            const total = Object.keys(spec.mix).reduce((s, k) => s + spec.mix[k], 0);
            for (const name of Object.keys(spec.mix)) {
                const share = spec.mix[name] / total, card = CARDS[name];
                const k = { name: name, index: KINDS.indexOf(name), cap: Math.min(cap, Math.ceil(cap * share * 1.3) + 48), count: 0, tris: 0, mesh: null, geo: null, mat: null };
                if (k.index < 0 || !card) continue;
                k.geo = clumpGeometry(T, name, track.seed);
                k.tris = k.geo.index.count / 3;
                k.mat = new T.MeshLambertMaterial({ map: atlas.tex, side: T.DoubleSide, alphaTest: 0.5, alphaToCoverage: (glq.msaa || 0) > 0 });
                const own = { uSway: { value: card.sway }, uH: { value: card.hm } };
                k.mat.onBeforeCompile = shader => {
                    Object.assign(shader.uniforms, U, own);
                    const atmos = AD.atmos;
                    if (atmos) shader.uniforms.uAtT = atmos.uniforms.uAtT;
                    shader.vertexShader = (atmos ? '#define AD_GUST\nuniform float uAtT;\n' + atmos.gustGlsl + '\n' : '') + VERT_PARS + shader.vertexShader
                        .replace('#include <beginnormal_vertex>', VERT_NORMAL)
                        .replace('#include <begin_vertex>', VERT_MOVE)
                        .replace('#include <project_vertex>', VERT_WORLD);
                    shader.fragmentShader = FRAG_PARS + shader.fragmentShader
                        .replace('#include <map_fragment>', FRAG_MAP)
                        .replace('#include <normal_fragment_begin>', FRAG_NORMAL)
                        .replace('#include <opaque_fragment>', FRAG_OPAQUE);
                };
                k.mat.customProgramCacheKey = () => 'agdrift-flora-card';
                k.mesh = new T.InstancedMesh(k.geo, k.mat, k.cap);
                k.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
                k.mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(k.cap * 3), 3);
                k.mesh.instanceColor.setUsage(T.DynamicDrawUsage);
                k.mesh.count = 0; k.mesh.visible = false;
                k.mesh.frustumCulled = false; k.mesh.castShadow = false; k.mesh.receiveShadow = true;
                k.mesh.matrixAutoUpdate = false;
                group.add(k.mesh);
                kinds.push(k);
                /* Clump records carry the index into FLORA_KINDS, so the lookup has to be by that index. */
                byIndex[k.index] = k;
            }
            lastView = null;
        }

        function refill(view) {
            const fills = AD.floraCells(view, radius).map(c => AD.floraCell(track, biomeId, c.cx, c.cy, cellOpts));
            /* Over the cap every cell keeps the same share of its clumps. They are stored in random order, so a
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
                    const tint = data[i + 5], v = 0.72 + 0.4 * tint, w = tint - 0.5, cl = k.mesh.instanceColor.array, co = k.count * 3;
                    cl[co] = v * (1 + 0.16 * w); cl[co + 1] = v; cl[co + 2] = v * (1 - 0.2 * w);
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
            if (atlas && atlas.tex) atlas.release(atlas.tex);
            atlas = null; kinds = []; byIndex = [];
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
                if (!reduced) { clock += dt; U.uWind.value = clock; U.uWindAmp.value = 0.8 + gust * 1.4; } else U.uWindAmp.value = 0;
                const car = U.uCar.value;
                car.fill(0);
                if (!reduced && race && race.cars) for (let i = 0; i < 3 && i < race.cars.length; i++) { const v = race.cars[i] && race.cars[i].v; if (v) { car[i * 4] = v.x; car[i * 4 + 2] = v.y; car[i * 4 + 3] = 3.2; } }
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

/* Aura Drift - Metropolis: real towers and the street level.
 *
 * Pure part (node tested): AD.city.NAMES, AD.city.towerSpec(name, variant) (massing, triangles), AD.city.streetPlan(track).
 * Three part: AD.city.template(T, name, ctx) -> Group of variant meshes for the prop streamer (props.js);
 *             AD.city.createStreet(T, scene, track, biomeId, q) -> { update(pose), setQuality(q), setReduced(on), stats(), dispose() }.
 *
 * A tower is a stack of prisms (tiers) on a shop podium. Every wall carries its real size in metres (aFac: u along
 * the wall, v up) and the shader multiplies it by the instance scale, so a bay is always 3.5 m and a floor 3.4 m, whatever
 * the placement scales the building to. The photographic facades (surfaces-v1/facade-*.webp) tile in both directions; the
 * emissive twins hold the lit windows and the neon. Each instance shifts the tile by whole bays and floors, so no two towers
 * show the same windows. Modes: 0 facade, 1 flat lit colour (roof gear), 2 neon (palette of the biome), 3 shop strip, 4 red
 * aviation light (blinks). */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;
    const BAY = 3.5, FLOOR = 3.4, BASE = 9;
    const FACADES = { office: { bays: 8, floors: 7 }, deco: { bays: 6, floors: 6 } };
    const NAMES = {
        skyscraper_a: { variants: [{ shape: 'stepped', facade: 'deco' }, { shape: 'slab', facade: 'office' }], h: 61.25 },
        skyscraper_b: { variants: [{ shape: 'twin', facade: 'office' }, { shape: 'corner', facade: 'deco' }], h: 57.2 },
        skyscraper_c: { variants: [{ shape: 'needle', facade: 'office' }, { shape: 'crown', facade: 'deco' }], h: 58.54 }
    };
    const CITY = { NAMES: NAMES, BAY: BAY, FLOOR: FLOOR, BASE: BASE, FACADES: FACADES };
    AD.city = CITY;
    CITY.has = name => !!NAMES[name];
    CITY.variantOf = function (name, p) {
        const x = Math.round(p.x * 5) | 0, y = Math.round(p.y * 5) | 0;
        let h = Math.imul(x ^ 0x7f4a7c15, 0x85ebca6b) ^ Math.imul(y + 0x9e3779b9, 0xc2b2ae35);
        h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
        return ((h >>> 0) / 4294967296) < 0.5 ? 0 : 1;
    };
    CITY.tint = (p, v, colour) => colour.setScalar(0.92 + p.tint * 0.2);

    function srgbLin(v) { return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    function hexLin(hex) { const n = parseInt(String(hex).replace('#', ''), 16) || 0; return [srgbLin((n >> 16 & 255) / 255), srgbLin((n >> 8 & 255) / 255), srgbLin((n & 255) / 255)]; }

    /* ---- massing ----------------------------------------------------------------------------------- */
    function builder() {
        const b = { pos: [], nrm: [], uv: [], col: [], fac: [], mode: [], idx: [] };
        b.vert = (p, n, c, f, m) => { b.pos.push(p[0], p[1], p[2]); b.nrm.push(n[0], n[1], n[2]); b.uv.push(0, 0); b.col.push(c[0], c[1], c[2]); b.fac.push(f[0], f[1], f[2], f[3]); b.mode.push(m); return b.pos.length / 3 - 1; };
        return b;
    }
    const WHITE = [1, 1, 1];
    /* Wall between two footprint points: u runs to the right as seen from outside. `vOrigin` is the height the
       facade tile starts at (the top of the podium), so floors line up. */
    function wall(b, p0, p1, y0, y1, centre, mode, vOrigin, colour) {
        let dx = p1[0] - p0[0], dz = p1[1] - p0[1];
        const len = Math.hypot(dx, dz);
        if (len < 0.05 || y1 - y0 < 0.05) return;
        dx /= len; dz /= len;
        let nx = dz, nz = -dx;
        const mx = (p0[0] + p1[0]) / 2 - centre[0], mz = (p0[1] + p1[1]) / 2 - centre[1];
        if (nx * mx + nz * mz < 0) { nx = -nx; nz = -nz; }
        const rx = nz, rz = -nx;
        let a = p0, c = p1;
        if (dx * rx + dz * rz < 0) { a = p1; c = p0; dx = -dx; dz = -dz; }
        const n = [nx, 0, nz], ax = dx, az = dz, col = colour || WHITE;
        const v0 = mode === 3 ? y0 : y0 - vOrigin, v1 = mode === 3 ? y1 : y1 - vOrigin;
        const i0 = b.vert([a[0], y0, a[1]], n, col, [0, v0, ax, az], mode), i1 = b.vert([c[0], y0, c[1]], n, col, [len, v0, ax, az], mode);
        const i2 = b.vert([c[0], y1, c[1]], n, col, [len, v1, ax, az], mode), i3 = b.vert([a[0], y1, a[1]], n, col, [0, v1, ax, az], mode);
        /* wind the triangles so that the front faces outward */
        const e1 = [c[0] - a[0], 0, c[1] - a[1]], e2 = [0, y1 - y0, 0], cr = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
        if (cr[0] * nx + cr[2] * nz >= 0) b.idx.push(i0, i1, i2, i0, i2, i3); else b.idx.push(i0, i2, i1, i0, i3, i2);
    }
    function roof(b, poly, y, colour, mode) {
        const n = [0, 1, 0], ids = poly.map(p => b.vert([p[0], y, p[1]], n, colour, [p[0], p[1], 1, 0], mode || 1));
        for (let i = 1; i < poly.length - 1; i++) {
            const a = poly[0], p = poly[i], q = poly[i + 1], cr = (p[0] - a[0]) * (q[1] - a[1]) - (p[1] - a[1]) * (q[0] - a[0]);
            if (cr < 0) b.idx.push(ids[0], ids[i], ids[i + 1]); else b.idx.push(ids[0], ids[i + 1], ids[i]);
        }
    }
    function rect(cx, cz, w, d) { return [[cx - w / 2, cz - d / 2], [cx + w / 2, cz - d / 2], [cx + w / 2, cz + d / 2], [cx - w / 2, cz + d / 2]]; }
    function centreOf(poly) { let x = 0, z = 0; for (const p of poly) { x += p[0]; z += p[1]; } return [x / poly.length, z / poly.length]; }
    /* A prism with facade walls and a roof; returns nothing. */
    function prism(b, poly, y0, y1, mode, vOrigin, roofCol) {
        const c = centreOf(poly);
        for (let i = 0; i < poly.length; i++) wall(b, poly[i], poly[(i + 1) % poly.length], y0, y1, c, mode, vOrigin);
        if (roofCol) roof(b, poly, y1, roofCol);
    }
    /* A flat box in one colour (roof gear) or neon (mode 2). */
    function slab(b, cx, cz, w, d, y0, h, colour, mode) {
        const poly = rect(cx, cz, w, d), c = [cx, cz];
        for (let i = 0; i < 4; i++) wall(b, poly[i], poly[(i + 1) % 4], y0, y0 + h, c, mode || 1, 0, colour);
        roof(b, poly, y0 + h, colour, mode || 1);
    }
    function cylinder(b, cx, cz, r, y0, h, colour, sides) {
        const poly = [];
        for (let i = 0; i < sides; i++) { const a = i / sides * Math.PI * 2; poly.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]); }
        const c = [cx, cz];
        for (let i = 0; i < sides; i++) wall(b, poly[i], poly[(i + 1) % sides], y0, y0 + h, c, 1, 0, colour);
        roof(b, poly, y0 + h, colour, 1);
    }
    const GREY = [[0.16, 0.17, 0.2], [0.2, 0.21, 0.24], [0.12, 0.13, 0.15]], ROOF = [0.1, 0.1, 0.13];
    function roofGear(b, rng, poly, y, count) {
        const c = centreOf(poly);
        let minx = 1e9, maxx = -1e9, minz = 1e9, maxz = -1e9;
        for (const p of poly) { minx = Math.min(minx, p[0]); maxx = Math.max(maxx, p[0]); minz = Math.min(minz, p[1]); maxz = Math.max(maxz, p[1]); }
        const w = maxx - minx, d = maxz - minz;
        slab(b, c[0], c[1], w - 0.8, d - 0.8, y, 0.5, ROOF, 1);
        for (let i = 0; i < count; i++) {
            const ox = (rng() - 0.5) * (w - 3.2), oz = (rng() - 0.5) * (d - 3.2), k = rng();
            if (k < 0.55) slab(b, c[0] + ox, c[1] + oz, 1.6 + rng() * 1.4, 1.2 + rng() * 1.2, y + 0.5, 1 + rng() * 1.2, GREY[i % 3], 1);
            else if (k < 0.8) { cylinder(b, c[0] + ox, c[1] + oz, 1.1, y + 0.5 + 1.2, 2.2, [0.2, 0.15, 0.12], 7); slab(b, c[0] + ox, c[1] + oz, 0.2, 0.2, y + 0.5, 1.2, GREY[2], 1); }
            else slab(b, c[0] + ox, c[1] + oz, 0.22, 0.22, y + 0.5, 3 + rng() * 5, GREY[1], 1);
        }
    }
    /* Neon rim around a tier top and aviation lights on its corners. */
    function crownLights(b, poly, y, lights) {
        const c = centreOf(poly), pad = 0.25;
        for (let i = 0; i < poly.length; i++) {
            const p0 = poly[i], p1 = poly[(i + 1) % poly.length], dx = p1[0] - p0[0], dz = p1[1] - p0[1], l = Math.hypot(dx, dz) || 1;
            const nx = dz / l, nz = -dx / l, s = ((p0[0] + p1[0]) / 2 - c[0]) * nx + ((p0[1] + p1[1]) / 2 - c[1]) * nz < 0 ? -1 : 1;
            const q0 = [p0[0] + nx * s * pad, p0[1] + nz * s * pad], q1 = [p1[0] + nx * s * pad, p1[1] + nz * s * pad];
            wall(b, q0, q1, y - 0.55, y + 0.25, c, 2, 0, WHITE);
        }
        if (lights) for (const p of poly) slab(b, p[0] * 0.92 + c[0] * 0.08, p[1] * 0.92 + c[1] * 0.08, 0.55, 0.55, y + 0.25, 0.6, [1, 0.12, 0.1], 4);
    }

    /* A belt around a footprint: outer face, a top strip and an underside strip, flat dark. */
    function ledge(b, poly, y) {
        const c = centreOf(poly), pad = 0.35, dark = [0.05, 0.05, 0.07];
        for (let i = 0; i < poly.length; i++) {
            const p0 = poly[i], p1 = poly[(i + 1) % poly.length], dx = p1[0] - p0[0], dz = p1[1] - p0[1], l = Math.hypot(dx, dz) || 1;
            let nx = dz / l, nz = -dx / l;
            if (((p0[0] + p1[0]) / 2 - c[0]) * nx + ((p0[1] + p1[1]) / 2 - c[1]) * nz < 0) { nx = -nx; nz = -nz; }
            const q0 = [p0[0] + nx * pad, p0[1] + nz * pad], q1 = [p1[0] + nx * pad, p1[1] + nz * pad];
            wall(b, q0, q1, y, y + 0.45, c, 1, 0, dark);
            const n = [0, 1, 0], v = [p0, p1, q1, q0].map(p => b.vert([p[0], y + 0.45, p[1]], n, dark, [0, 0, 1, 0], 1));
            const cr = (p1[0] - p0[0]) * (q1[1] - p0[1]) - (p1[1] - p0[1]) * (q1[0] - p0[0]);
            if (cr < 0) b.idx.push(v[0], v[1], v[2], v[0], v[2], v[3]); else b.idx.push(v[0], v[2], v[1], v[0], v[3], v[2]);
        }
    }

    /* The seven shapes. Dimensions are multiples of the bay (3.5 m) and the floor (3.4 m). */
    function layout(shape, spec, variant) {
        const rng = AD.rng(AD.hashString('city/' + shape + '/' + variant)), b = builder();
        const top = BASE + Math.round((spec.h - BASE) / FLOOR - 1) * FLOOR;
        /* podium: shop strip, a little wider than the tier above, with a lit roof edge */
        const podium = (w, d) => {
            const poly = rect(0, 0, w + 0.8, d + 0.8);
            prism(b, poly, 0, BASE, 3, 0, [0.07, 0.07, 0.09]);
            ledge(b, poly, 5.6);
            crownLights(b, poly, BASE, false);
            return poly;
        };
        /* a tier is a prism with a ledge every four floors: a dark belt that throws a shadow line across the photo */
        const tier = (poly, y0, y1) => {
            prism(b, poly, y0, y1, 0, BASE, ROOF);
            for (let y = y0 + 4 * FLOOR; y < y1 - FLOOR; y += 4 * FLOOR) ledge(b, poly, y);
        };
        if (shape === 'stepped') {
            podium(10.5, 10.5);
            const t1 = BASE + 9 * FLOOR, t2 = t1 + 4 * FLOOR, t3 = top;
            tier(rect(0, 0, 10.5, 10.5), BASE, t1); tier(rect(0, 0, 7, 7), t1, t2); tier(rect(0, 0, 3.5, 3.5), t2, t3);
            crownLights(b, rect(0, 0, 10.5, 10.5), t1, false); crownLights(b, rect(0, 0, 7, 7), t2, false);
            crownLights(b, rect(0, 0, 3.5, 3.5), t3, true);
            slab(b, 0, 0, 0.6, 0.6, t3 + 0.25, 8, GREY[1], 1); slab(b, 0, 0, 0.5, 0.5, t3 + 8.2, 0.6, [1, 0.12, 0.1], 4);
        } else if (shape === 'slab') {
            podium(10.5, 7);
            tier(rect(0, 0, 10.5, 7), BASE, top);
            crownLights(b, rect(0, 0, 10.5, 7), top, true);
            roofGear(b, rng, rect(0, 0, 10.5, 7), top, 5);
            /* a lit vertical fin on the narrow side */
            wall(b, [5.45, -1], [5.45, 1], BASE, top, [0, 0], 2, 0, WHITE);
        } else if (shape === 'twin') {
            podium(14, 10.5);
            const pod = BASE + 4 * FLOOR;
            tier(rect(0, 0, 14, 10.5), BASE, pod);
            roof(b, rect(0, 0, 14, 10.5), pod, ROOF);
            const tA = top, tB = top - 3 * FLOOR;
            tier(rect(-3.5, 0, 7, 7), pod, tA); tier(rect(3.5, 0, 7, 7), pod, tB);
            crownLights(b, rect(0, 0, 14, 10.5), pod, false);
            crownLights(b, rect(-3.5, 0, 7, 7), tA, true); crownLights(b, rect(3.5, 0, 7, 7), tB, true);
            roofGear(b, rng, rect(3.5, 0, 7, 7), tB, 3);
            slab(b, -3.5, 0, 0.4, 0.4, tA + 0.25, 6, GREY[1], 1);
            /* a sky bridge between the two shafts */
            slab(b, 0, 0, 1.6, 5.2, pod + 6 * FLOOR, 2.6, [0.1, 0.12, 0.2], 1);
        } else if (shape === 'corner') {
            podium(14, 14);
            const cut = [[-7, -7], [7, -7], [7, 3.5], [3.5, 7], [-7, 7]];
            const t1 = BASE + 10 * FLOOR;
            tier(cut, BASE, t1);
            const upper = [[-5.25, -5.25], [5.25, -5.25], [5.25, 1.75], [1.75, 5.25], [-5.25, 5.25]];
            tier(upper, t1, top);
            crownLights(b, cut, t1, false); crownLights(b, upper, top, true);
            roofGear(b, rng, rect(-1, -1, 7, 7), top, 4);
        } else if (shape === 'needle') {
            podium(7, 7);
            const t1 = BASE + 9 * FLOOR;
            tier(rect(0, 0, 7, 7), BASE, t1); tier(rect(0, 0, 5.25, 5.25), t1, top);
            crownLights(b, rect(0, 0, 7, 7), t1, false);
            /* crown: a glowing lantern and a spire */
            slab(b, 0, 0, 3.8, 3.8, top, 2.2, [0.12, 0.12, 0.16], 1);
            wall(b, [-1.9, -1.9], [1.9, -1.9], top + 0.4, top + 1.9, [0, 0], 2, 0, WHITE); wall(b, [1.9, -1.9], [1.9, 1.9], top + 0.4, top + 1.9, [0, 0], 2, 0, WHITE);
            wall(b, [1.9, 1.9], [-1.9, 1.9], top + 0.4, top + 1.9, [0, 0], 2, 0, WHITE); wall(b, [-1.9, 1.9], [-1.9, -1.9], top + 0.4, top + 1.9, [0, 0], 2, 0, WHITE);
            slab(b, 0, 0, 0.5, 0.5, top + 2.2, 11, GREY[1], 1); slab(b, 0, 0, 0.55, 0.55, top + 13.2, 0.6, [1, 0.12, 0.1], 4);
        } else {
            /* crown: tiers that narrow into a lit lantern */
            podium(10.5, 10.5);
            const t1 = BASE + 8 * FLOOR, t2 = t1 + 4 * FLOOR;
            tier(rect(0, 0, 10.5, 10.5), BASE, t1); tier(rect(0, 0, 7, 7), t1, t2); tier(rect(0, 0, 7, 7), t2, top - FLOOR);
            crownLights(b, rect(0, 0, 10.5, 10.5), t1, false);
            prism(b, rect(0, 0, 5, 5), top - FLOOR, top + 3.2, 2, 0, [0.08, 0.08, 0.1]);
            crownLights(b, rect(0, 0, 5, 5), top + 3.2, true);
            slab(b, 0, 0, 0.5, 0.5, top + 3.45, 9, GREY[1], 1);
        }
        return b;
    }
    CITY.towerSpec = function (name, variant) {
        const spec = NAMES[name], v = spec && spec.variants[variant % spec.variants.length];
        if (!v) return null;
        const b = layout(v.shape, spec, variant);
        let top = 0, r = 0;
        for (let i = 0; i < b.pos.length; i += 3) { top = Math.max(top, b.pos[i + 1]); r = Math.max(r, Math.hypot(b.pos[i], b.pos[i + 2])); }
        return { shape: v.shape, facade: v.facade, triangles: b.idx.length / 3, height: top, radius: r, builder: b };
    };
    function geometryOf(T, b) {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3));
        g.setAttribute('normal', new T.Float32BufferAttribute(b.nrm, 3));
        g.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2));
        g.setAttribute('color', new T.Float32BufferAttribute(b.col, 3));
        g.setAttribute('aFac', new T.Float32BufferAttribute(b.fac, 4));
        g.setAttribute('aMode', new T.Float32BufferAttribute(b.mode, 1));
        g.setIndex(b.idx);
        g.computeBoundingSphere();
        return g;
    }
    /* Splits the towers into two geometries by mode: the podium (mode 3) and the rest, so each mesh needs one texture. */
    function split(b) {
        const base = builder(), upper = builder();
        const idx = b.idx;
        for (let t = 0; t < idx.length; t += 3) {
            const m = b.mode[idx[t]], out = m === 3 ? base : upper, map = new Map();
            for (let k = 0; k < 3; k++) {
                const i = idx[t + k];
                if (!map.has(i)) map.set(i, out.vert([b.pos[i * 3], b.pos[i * 3 + 1], b.pos[i * 3 + 2]], [b.nrm[i * 3], b.nrm[i * 3 + 1], b.nrm[i * 3 + 2]], [b.col[i * 3], b.col[i * 3 + 1], b.col[i * 3 + 2]], [b.fac[i * 4], b.fac[i * 4 + 1], b.fac[i * 4 + 2], b.fac[i * 4 + 3]], m));
                out.idx.push(map.get(i));
            }
        }
        return { base: base, upper: upper };
    }

    /* ---- the facade material ----------------------------------------------------------------------------- */
    const VP = 'attribute vec4 aFac;\nattribute float aMode;\nuniform vec2 uTile;\nuniform vec4 uBays;\nuniform float uTime;\nvarying vec2 vFacUv;\nvarying float vMode;\nvarying float vYm;\nvarying float vH3;\nvarying float vBlink;\n';
    const VM = '#include <begin_vertex>\nvMode = aMode;\n' +
        '#ifdef USE_INSTANCING\n mat3 m3 = mat3(instanceMatrix); vec3 ip = instanceMatrix[3].xyz; float sv = length(m3[1]); float sh = length(m3 * vec3(aFac.z, 0.0, aFac.w));\n' +
        '#else\n vec3 ip = vec3(0.0); float sv = 1.0; float sh = 1.0;\n#endif\n' +
        ' float h1 = fract(sin(dot(ip.xz, vec2(12.9898, 78.233))) * 43758.5453); float h2 = fract(sin(dot(ip.zx, vec2(39.346, 11.135))) * 24634.6345);\n' +
        ' vH3 = fract(h1 * 7.31 + h2 * 3.7); vBlink = 0.55 + 0.45 * sin(uTime * 2.2 + h1 * 40.0); vYm = position.y * sv;\n' +
        ' if (aMode > 2.5 && aMode < 3.5) vFacUv = vec2(aFac.x * sh / (18.0 * sv) + floor(h1 * 6.0) / 6.0, aFac.y / 9.0);\n' +
        ' else vFacUv = vec2(aFac.x * sh / uTile.x + floor(h1 * uBays.x) * uBays.z / uTile.x, aFac.y * sv / uTile.y + floor(h2 * uBays.y) * uBays.w / uTile.y);\n';
    const FP = 'uniform sampler2D uEmit;\nuniform float uEmitK, uNeonK, uGroundK;\nuniform vec3 uNeon[3];\nuniform vec3 uGlow;\nvarying vec2 vFacUv;\nvarying float vMode;\nvarying float vYm;\nvarying float vH3;\nvarying float vBlink;\n';
    const FM = 'float isTex = (vMode < 0.5 || (vMode > 2.5 && vMode < 3.5)) ? 1.0 : 0.0;\n' +
        'vec4 facS = texture2D(map, vFacUv);\ndiffuseColor.rgb *= mix(vec3(1.0), facS.rgb, isTex);\n';
    const FR = 'float roughnessFactor = mix(0.82, (vMode > 2.5 && vMode < 3.5) ? 0.55 : 0.26, isTex);\n';
    const FMT = 'float metalnessFactor = mix(0.0, (vMode > 2.5 && vMode < 3.5) ? 0.0 : 0.3, isTex);\n';
    const FE = 'vec3 emTex = texture2D(uEmit, vFacUv).rgb;\n' +
        'if (isTex > 0.5) totalEmissiveRadiance += emTex * uEmitK * (0.55 + 0.9 * vH3) + uGlow * uGroundK * (1.0 - smoothstep(0.0, 26.0, vYm));\n' +
        'else if (vMode > 1.5 && vMode < 2.5) totalEmissiveRadiance += uNeon[int(floor(vH3 * 2.999))] * uNeonK;\n' +
        'else if (vMode > 3.5) totalEmissiveRadiance += vec3(1.0, 0.1, 0.06) * uNeonK * 1.6 * vBlink;\n';

    function facadeMaterial(T, o) {
        const mat = new T.MeshStandardMaterial({ map: o.map, vertexColors: true, roughness: 0.4, metalness: 0.1, envMapIntensity: o.envK });
        const uni = {
            uTile: { value: o.tile }, uBays: { value: o.bays }, uTime: o.time || { value: 0 }, uEmit: { value: o.emit },
            uEmitK: { value: 0 }, uNeonK: { value: o.neonK }, uGroundK: { value: o.groundK }, uNeon: { value: o.neon }, uGlow: { value: o.glow }
        };
        mat.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, uni);
            shader.vertexShader = VP + shader.vertexShader.replace('#include <begin_vertex>', VM);
            shader.fragmentShader = FP + shader.fragmentShader.replace('#include <map_fragment>', FM).replace('#include <roughnessmap_fragment>', FR)
                .replace('#include <metalnessmap_fragment>', FMT).replace('#include <emissivemap_fragment>', FE);
        };
        mat.customProgramCacheKey = () => 'agdrift-city-facade';
        mat.userData.uni = uni;
        return mat;
    }

    /* ---- the template ----------------------------------------------------------------------------------- */
    CITY.template = function (T, name, ctx) {
        const spec = NAMES[name];
        if (!spec) return null;
        const c = ctx || {}, look = c.look || {}, night = !!look.night;
        const glow = look.glow || (night ? 1.5 : 1.1);
        const handles = [], owned = [], group = new T.Group(), mats = {};
        group.name = 'tower-' + name;
        const tex = (file, srgb) => { const h = AD.surfaceTex(T, file, { srgb: srgb, repeat: true, aniso: 8 }); handles.push(h); return h.tex; };
        const neonRaw = ['#44f2ff', '#ff3cc8', '#ffb23c'];
        const neon = [].concat(...neonRaw.map(hexLin));
        const accent = hexLin((c.accent) || '#ff3cc8');
        function matFor(kind) {
            if (mats[kind]) return mats[kind];
            const f = FACADES[kind] || FACADES.office, isShop = kind === 'shops';
            const m = facadeMaterial(T, {
                map: tex('facade-' + kind + '.webp', true), emit: tex('facade-' + kind + '-e.webp', true),
                tile: isShop ? [18, 9] : [f.bays * BAY, f.floors * FLOOR], bays: isShop ? [1, 1, 1, 1] : [f.bays, f.floors, BAY, FLOOR],
                time: c.wind, envK: isShop ? 0.4 : 1.0, neonK: 1.9 * glow, groundK: 0.0, neon: neon, glow: accent
            });
            m.userData.emitK = (isShop ? 1.3 : 1.15) * glow;
            m.userData.groundK = isShop ? 0 : 0.11 * glow;
            /* The emissive twin arrives after the albedo; until it has, the stand-in grey must not glow. */
            m.onBeforeRender = () => {
                const u = m.userData.uni, img = u.uEmit.value && u.uEmit.value.image;
                const ready = !!img && (img.width > 4 || img.naturalWidth > 4);
                u.uEmitK.value = ready ? m.userData.emitK : 0;
                u.uGroundK.value = ready ? m.userData.groundK : 0;
            };
            mats[kind] = m; owned.push(m);
            return m;
        }
        const nv = spec.variants.length;
        for (let v = 0; v < nv; v++) {
            const ts = CITY.towerSpec(name, v), parts = split(ts.builder);
            for (const [key, b, kind] of [['base', parts.base, 'shops'], ['upper', parts.upper, ts.facade]]) {
                if (!b.idx.length) continue;
                const geo = geometryOf(T, b), mat = matFor(kind), mesh = new T.Mesh(geo, mat);
                mesh.name = 'variant' + v + key;
                mesh.userData.ownMaterial = true; mesh.userData.variant = v;
                owned.push(geo); group.add(mesh);
            }
        }
        group.userData.variants = nv;
        group.userData.dispose = () => { for (const o of owned) o.dispose(); for (const h of handles) if (h.tex) h.release(h.tex); };
        return group;
    };

    /* ---- street level ------------------------------------------------------------------------------------- */
    /* Plan (pure): where the paving, the light strings and the holograms go. All distances are sim metres along the track. */
    const APRON = { from: 2.8, to: 16.5, lift: 0.3 };
    CITY.APRON = APRON;
    CITY.streetPlan = function (track, placements) {
        const L = track.length, busy = [];
        for (const p of placements || []) if (p && isFinite(p.x) && /^(skyscraper|billboard|ferris|metro_entrance)/.test(p.name || '')) busy.push({ x: p.x, y: p.y, r: (p.r || 3) });
        const free = (x, y, pad) => busy.every(o => Math.hypot(o.x - x, o.y - y) > o.r * 0.7 + pad);
        const gantry = (typeof AD.furnitureProps === 'function' ? AD.furnitureProps(track) : []).filter(o => o.name === 'gantry' || o.name === 'grandstand' || o.bridge);
        const clear = s => gantry.every(o => { const d = Math.abs(((o.s - s) % L + L * 1.5) % L - L / 2); return Math.abs(L / 2 - d) > 46; });
        const strings = [], holos = [];
        const rng = AD.rng(AD.hashString(track.id + '/city-street/' + track.seed));
        for (let s = 150; s < L - 100; s += 205 + rng() * 60) if (clear(s)) strings.push({ s: s, banner: strings.length % 2 === 0, hue: strings.length % 3 });
        let side = 1;
        for (let s = 260; s < L - 90; s += 150 + rng() * 70) {
            for (let tries = 0; tries < 5; tries++) {
                const ss = s + tries * 14 * (tries % 2 ? -1 : 1), p = AD.pointAt(track, ss), off = side * (p.halfWidth + 11 + rng() * 3);
                const x = p.x + p.nx * off, y = p.y + p.ny * off;
                if (!clear(ss) || !free(x, y, 6)) continue;
                holos.push({ s: ss, side: side, x: x, y: y, glyph: holos.length % 4, h: 9.5 + rng() * 2.5, w: 8 + rng() * 2 });
                break;
            }
            side = -side;
        }
        return { strings: strings, holos: holos };
    };

    /* The wet paving carries the street's light: long neon reflections towards the eye and soft patches
       of window light. Emission only, so it costs no light source. */
    function wetPaving(mat) {
        mat.onBeforeCompile = shader => {
            shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vPvW;')
                .replace('#include <project_vertex>', '#include <project_vertex>\nvPvW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
            shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vPvW;')
                .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + [
                    '{ vec2 dir = normalize(vPvW.xz - cameraPosition.xz + 1e-4);',
                    '  float far = 1.0 - smoothstep(90.0, 260.0, length(vViewPosition));',
                    '  float wet = 0.35 + 0.9 * smoothstep(0.35, 0.75, dot(diffuseColor.rgb, vec3(3.0)) + 0.25 * sin(vPvW.x * 0.9) * sin(vPvW.z * 1.3));',
                    '  for (int k = 0; k < 2; k++) {',
                    '    float size = k == 0 ? 7.0 : 11.0;',
                    '    vec2 c = vPvW.xz / size + float(k) * 0.47, id = floor(c);',
                    '    float h = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5453);',
                    '    vec2 f = c - id, d = (f - 0.35 - 0.3 * vec2(fract(h * 57.31), fract(h * 13.7))) * size;',
                    '    vec2 rim = smoothstep(vec2(0.0), vec2(0.16), f) * smoothstep(vec2(0.0), vec2(0.16), 1.0 - f);',
                    '    float al = dot(d, dir), pe = dot(d, vec2(-dir.y, dir.x));',
                    '    vec3 neon = h < 0.36 ? vec3(1.0, 0.14, 0.6) : (h < 0.68 ? vec3(0.08, 0.7, 1.0) : vec3(1.0, 0.58, 0.22));',
                    '    float light = k == 0 ? exp(-pe * pe * 1.1 - al * al * 0.1) * 0.42 : exp(-dot(d, d) * 0.11) * 0.13;',
                    '    totalEmissiveRadiance += neon * light * rim.x * rim.y * wet * far;',
                    '  } }'
                ].join('\n'))
                /* the low moon must not burn the flat paving out */
                .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular = 0.32 * (1.0 - exp(-reflectedLight.directSpecular * 1.6));');
        };
        mat.customProgramCacheKey = () => 'agdrift-wet-paving';
        return mat;
    }

    function neonCanvas(w, h, draw) {
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        draw(c.getContext('2d'), w, h);
        return c;
    }
    function glowStroke(g, colour, width, fn) {
        g.save(); g.lineCap = 'round'; g.lineJoin = 'round';
        for (const [blur, wd, a] of [[28, width * 2.4, 0.5], [12, width * 1.4, 0.8], [0, width, 1]]) { g.shadowColor = colour; g.shadowBlur = blur; g.strokeStyle = colour; g.globalAlpha = a; g.lineWidth = wd; g.beginPath(); fn(); g.stroke(); }
        g.restore();
    }
    /* The lettering of the neon signs: the display face, never wider than `room`. */
    function signFont(g, text, px, room) {
        const face = v => { g.font = '600 ' + v + 'px "AD Display", "Arial Narrow", "Roboto Condensed", sans-serif'; };
        face(px);
        const w = g.measureText(text).width;
        if (w > room) face(Math.floor(px * room / w));
    }
    function holoAtlas() {
        return neonCanvas(1024, 576, (g, w, h) => {
            g.clearRect(0, 0, w, h);
            const cw = w / 2, ch = h / 2;
            const cell = (i, fn) => { g.save(); g.translate((i % 2) * cw, Math.floor(i / 2) * ch); g.beginPath(); g.rect(0, 0, cw, ch); g.clip(); fn(); g.restore(); };
            cell(0, () => {
                signFont(g, 'AURA DRIFT', 124, cw - 84); g.textAlign = 'center'; g.textBaseline = 'middle';
                for (const [blur, a] of [[30, 0.6], [12, 0.9], [0, 1]]) { g.shadowColor = '#ff3cc8'; g.shadowBlur = blur; g.globalAlpha = a; g.fillStyle = '#ffd0f4'; g.fillText('AURA DRIFT', cw / 2, ch * 0.42); }
                glowStroke(g, '#44f2ff', 5, () => { g.moveTo(60, ch * 0.7); g.lineTo(cw - 60, ch * 0.7); g.moveTo(110, ch * 0.8); g.lineTo(cw - 110, ch * 0.8); });
            });
            cell(1, () => {
                glowStroke(g, '#44f2ff', 5, () => { g.moveTo(70, 170); g.lineTo(120, 120); g.lineTo(260, 110); g.lineTo(330, 80); g.lineTo(430, 120); g.lineTo(450, 170); g.lineTo(70, 170); g.moveTo(140, 170); g.arc(140, 180, 28, 0, 7); g.moveTo(400, 170); g.arc(400, 180, 28, 0, 7); });
                glowStroke(g, '#ffb23c', 4, () => { g.moveTo(40, 90); g.lineTo(90, 90); g.moveTo(20, 120); g.lineTo(80, 120); });
            });
            cell(2, () => {
                glowStroke(g, '#ffb23c', 9, () => { for (let k = 0; k < 3; k++) { g.moveTo(90 + k * 70, 70); g.lineTo(150 + k * 70, 144); g.lineTo(90 + k * 70, 218); } });
                signFont(g, 'EXIT 7', 104, cw - 340); g.textAlign = 'left'; g.fillStyle = '#fff2c8'; g.shadowColor = '#ffb23c'; g.shadowBlur = 18; g.fillText('EXIT 7', 300, 150);
            });
            cell(3, () => {
                glowStroke(g, '#ff3cc8', 7, () => { g.arc(cw / 2, ch / 2, 90, 0, 7); });
                glowStroke(g, '#44f2ff', 4, () => { g.moveTo(cw / 2 + 62, ch / 2); g.arc(cw / 2, ch / 2, 62, 0, 7); });
                signFont(g, '24/7', 76, 96); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#e8fbff'; g.shadowColor = '#44f2ff'; g.shadowBlur = 16; g.fillText('24/7', cw / 2, ch / 2 + 4);
            });
        });
    }
    function bannerCanvas() {
        return neonCanvas(1440, 288, (g, w, h) => {
            const bg = g.createLinearGradient(0, 0, 0, h); bg.addColorStop(0, '#171040'); bg.addColorStop(1, '#070418');
            g.fillStyle = bg; g.fillRect(0, 0, w, h);
            const gr = g.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#16c4e8'); gr.addColorStop(0.5, '#ff3cc8'); gr.addColorStop(1, '#ffb23c');
            g.strokeStyle = gr; g.lineWidth = 8; g.strokeRect(12, 12, w - 24, h - 24);
            g.globalAlpha = 0.45; g.lineWidth = 3; g.strokeRect(26, 26, w - 52, h - 52); g.globalAlpha = 1;
            g.textAlign = 'center'; g.textBaseline = 'middle';
            signFont(g, 'METROPOLIS RING', 168, w - 190);
            for (const blur of [34, 14, 0]) { g.shadowColor = '#ff3cc8'; g.shadowBlur = blur; g.fillStyle = gr; g.fillText('METROPOLIS RING', w / 2, h * 0.42); }
            g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 2; g.strokeText('METROPOLIS RING', w / 2, h * 0.42);
            signFont(g, 'NIGHT RACE', 56, 420); g.fillStyle = '#c9f4ff'; g.fillText('NIGHT RACE', w / 2, h * 0.79);
            for (const side of [-1, 1]) for (let k = 0; k < 5; k++) {
                g.globalAlpha = 1 - k * 0.17; g.fillStyle = k % 2 ? '#ff3cc8' : '#44f2ff';
                const x = w / 2 + side * (210 + k * 62), y = h * 0.79;
                g.beginPath(); g.moveTo(x, y - 17); g.lineTo(x + side * 24, y - 17); g.lineTo(x + side * 42, y); g.lineTo(x + side * 24, y + 17); g.lineTo(x, y + 17); g.lineTo(x + side * 18, y); g.fill();
            }
            g.globalAlpha = 1;
        });
    }
    function glowCanvas() {
        return neonCanvas(64, 64, (g, w, h) => {
            const r = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
            r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,255,255,0.55)'); r.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = r; g.fillRect(0, 0, w, h);
        });
    }
    function quadTo(b, a, bq, c, d, uv, col) {
        const base = b.pos.length / 3;
        for (const [p, t] of [[a, [uv[0], uv[1]]], [bq, [uv[2], uv[1]]], [c, [uv[2], uv[3]]], [d, [uv[0], uv[3]]]]) { b.pos.push(p[0], p[1], p[2]); b.uv.push(t[0], t[1]); b.col.push(col[0], col[1], col[2]); }
        b.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
    const ihash2 = (a, b) => { let h = Math.imul(Math.floor(a * 16) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(Math.floor(b * 16) + 0x7f4a7c15, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; };
    const plain = () => ({ pos: [], uv: [], col: [], idx: [] });
    function plainGeo(T, b) {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3));
        g.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2));
        g.setAttribute('color', new T.Float32BufferAttribute(b.col, 3));
        g.setIndex(b.idx);
        g.computeVertexNormals();
        g.computeBoundingSphere();
        return g;
    }

    /* A box in a street frame: (x, z) is the centre of its foot, t the direction along the road, size = [along, up, across],
       y0 its lowest height. Four sides and a top, flat colour (the top slightly lighter). */
    function boxAt(b, x, y0, z, t, size, col) {
        const nx = -t[1], nz = t[0], hx = size[0] / 2, hz = size[2] / 2, y1 = y0 + size[1];
        const P = (u, w, y) => [x + t[0] * u + nx * w, y, z + t[1] * u + nz * w];
        const c = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]], top = col.map(v => Math.min(1, v * 1.25 + 0.03));
        for (let k = 0; k < 4; k++) {
            const a = c[k], d = c[(k + 1) % 4];
            quadTo(b, P(a[0], a[1], y0), P(d[0], d[1], y0), P(d[0], d[1], y1), P(a[0], a[1], y1), [0, 0, 1, 1], col);
        }
        quadTo(b, P(c[0][0], c[0][1], y1), P(c[1][0], c[1][1], y1), P(c[2][0], c[2][1], y1), P(c[3][0], c[3][1], y1), [0, 0, 1, 1], top);
    }
    /* Street furniture on the apron: bollards, benches, bins and parked scooters. */
    function furnitureAt(fur, glowLine, p, side, e, kind, k) {
        const t = [p.tx, p.ty], x = p.x + p.nx * side * (p.halfWidth + e), z = p.y + p.ny * side * (p.halfWidth + e), g = p.g;
        if (kind === 0) {
            for (let i = -2; i <= 2; i++) {
                const bx = x + t[0] * i * 1.7, bz = z + t[1] * i * 1.7;
                boxAt(fur, bx, g, bz, t, [0.2, 0.9, 0.2], [0.1, 0.11, 0.14]);
                boxAt(glowLine, bx, g + 0.9, bz, t, [0.21, 0.04, 0.21], k.map(v => v * 1.4));
            }
        } else if (kind === 1) {
            const wood = [0.34, 0.2, 0.1], iron = [0.06, 0.06, 0.08];
            boxAt(fur, x, g + 0.42, z, t, [1.7, 0.07, 0.5], wood);
            boxAt(fur, x - p.nx * side * 0.22, g + 0.62, z - p.ny * side * 0.22, t, [1.7, 0.4, 0.06], wood);
            for (const u of [-0.7, 0.7]) boxAt(fur, x + t[0] * u, g, z + t[1] * u, t, [0.08, 0.42, 0.44], iron);
        } else if (kind === 2) {
            boxAt(fur, x, g, z, t, [0.5, 0.95, 0.5], [0.12, 0.2, 0.17]);
            boxAt(fur, x, g + 0.95, z, t, [0.56, 0.08, 0.56], [0.05, 0.06, 0.07]);
            boxAt(glowLine, x, g + 0.55, z, t, [0.52, 0.05, 0.52], k.map(v => v * 0.9));
        } else {
            const col = [[0.9, 0.2, 0.3], [0.15, 0.7, 0.9], [0.95, 0.75, 0.1]][Math.abs(Math.floor(x * 3)) % 3];
            boxAt(fur, x, g + 0.16, z, t, [1.1, 0.1, 0.2], col);
            boxAt(fur, x + t[0] * 0.5, g + 0.26, z + t[1] * 0.5, t, [0.05, 0.85, 0.05], [0.08, 0.08, 0.1]);
            boxAt(fur, x + t[0] * 0.5, g + 1.08, z + t[1] * 0.5, [-t[1], t[0]], [0.05, 0.05, 0.5], [0.08, 0.08, 0.1]);
            for (const u of [-0.48, 0.5]) boxAt(fur, x + t[0] * u, g, z + t[1] * u, t, [0.3, 0.3, 0.06], [0.04, 0.04, 0.05]);
        }
    }

    CITY.createStreet = function (T, scene, track, biomeId, q, placements) {
        const group = new T.Group();
        group.name = 'street';
        scene.add(group);
        let glq = q || {}, owned = [], handles = [], reduced = false, clock = 0, prevNow = 0, tris = 0, plan = { strings: [], holos: [] }, apronTris = 0;
        const time = { value: 0 };
        const stub = { update() {}, setQuality() {}, setReduced() {}, stats() { return { triangles: 0, strings: 0, holos: 0, apron: 0 }; }, dispose() { group.removeFromParent(); } };
        if (biomeId !== 'metro') return stub;
        const look = (AD.LOOK && AD.LOOK[biomeId]) || {};
        const glow = look.glow || 1.5;
        const NEON = [[0.27, 0.95, 1], [1, 0.24, 0.78], [1, 0.7, 0.24]];
        const norm2 = (x, y) => { const l = Math.hypot(x, y) || 1; return [x / l, y / l]; };

        function addMesh(geo, mat, order) {
            const mesh = new T.Mesh(geo, mat);
            mesh.frustumCulled = false;
            if (order) mesh.renderOrder = order;
            group.add(mesh); owned.push(geo, mat); tris += geo.index.count / 3;
            return mesh;
        }
        /* The low tier keeps the paving and the poles but skips the glow cards: bulbs, banners and holograms. */
        const lite = () => (glq.props || 700) < 500;
        function build() {
            dispose(false);
            plan = CITY.streetPlan(track, placements);
            if (lite()) plan = { strings: plan.strings.map(s => Object.assign({}, s, { banner: false })), holos: [] };
            const cell = (glq.terrainCell || 8) * 2, ground = (x, y) => AD.floraGround(track, biomeId, x, y, cell);
            tris = 0;

            /* paving: kerb face, paving top and a neon kerb line along the whole loop, both sides */
            const apron = plain(), line = plain();
            for (const side of [-1, 1]) {
                let prev = null;
                for (let s = 0; s <= track.length + 0.1; s += 6) {
                    const p = AD.pointAt(track, s), ex = e => [p.x + p.nx * side * (p.halfWidth + e), p.y + p.ny * side * (p.halfWidth + e)];
                    const a = ex(APRON.from), c = ex(APRON.to), ga = ground(a[0], a[1]), gc = ground(c[0], c[1]);
                    const ya = Math.max(ga, p.z || 0) + APRON.lift, yc = gc + APRON.lift * 0.5;
                    const cur = { a: [a[0], ya, a[1]], c: [c[0], yc, c[1]], lo: [a[0], ya - APRON.lift - 0.1, a[1]], s: s };
                    if (prev) {
                        quadTo(apron, prev.a, cur.a, cur.c, prev.c, [prev.s / 2.2, 0, cur.s / 2.2, (APRON.to - APRON.from) / 2.2], [1, 1, 1]);
                        quadTo(apron, prev.lo, cur.lo, cur.a, prev.a, [prev.s / 4, 0, cur.s / 4, 0.08], [1, 1, 1]);
                        const k = NEON[Math.floor(cur.s / 42) % 3], l = 0.03, f = 0.014;
                        quadTo(line, [prev.a[0], prev.a[1] + l, prev.a[2]], [cur.a[0], cur.a[1] + l, cur.a[2]],
                            [cur.a[0] + (cur.c[0] - cur.a[0]) * f, cur.a[1] + l, cur.a[2] + (cur.c[2] - cur.a[2]) * f],
                            [prev.a[0] + (prev.c[0] - prev.a[0]) * f, prev.a[1] + l, prev.a[2] + (prev.c[2] - prev.a[2]) * f], [0, 0, 1, 1], k.map(v => v * 1.5));
                    }
                    prev = cur;
                }
            }
            /* furniture along the kerb every 14 to 30 m, clear of every prop */
            const fur = plain(), fline = plain(), taken = (placements || []).filter(o => o && isFinite(o.x) && (o.r || 0) > 0.4);
            for (const side of [-1, 1]) {
                for (let s = 9 + (side > 0 ? 7 : 0), n = 0; s < track.length - 9; n++) {
                    const p = AD.pointAt(track, s), kind = ihash2(s * 0.37, side * 11), e = 4.2 + ihash2(s, 5) * 2.4;
                    const ax = p.x + p.nx * side * (p.halfWidth + e), ay = p.y + p.ny * side * (p.halfWidth + e);
                    s += 8 + ihash2(s * 1.3, 9) * 11;
                    if (taken.some(o => Math.hypot(o.x - ax, o.y - ay) < o.r + 2.4)) continue;
                    const q = { x: p.x, y: p.y, nx: p.nx, ny: p.ny, tx: p.tx, ty: p.ty, halfWidth: p.halfWidth, g: ground(ax, ay) + APRON.lift * 0.5 + 0.02 };
                    furnitureAt(fur, fline, q, side, e, Math.floor(kind * 4) % 4, NEON[n % 3]);
                }
            }
            const paving = AD.surfaceTex(T, 'paving.webp', { srgb: true, repeat: true, aniso: 8 }); handles.push(paving);
            const pavingN = AD.surfaceTex(T, 'paving-n.webp', { srgb: false, repeat: true, aniso: 8 }); handles.push(pavingN);
            const aprGeo = plainGeo(T, apron);
            addMesh(aprGeo, wetPaving(new T.MeshStandardMaterial({ map: paving.tex, normalMap: pavingN.tex, normalScale: new T.Vector2(2.6, 2.6), vertexColors: true, roughness: 0.4, metalness: 0.1, envMapIntensity: 0.9, side: T.DoubleSide })), 0);
            if (fur.idx.length) addMesh(plainGeo(T, fur), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.25, envMapIntensity: 0.7, side: T.DoubleSide }), 0);
            if (fline.idx.length) addMesh(plainGeo(T, fline), new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }), 0);
            addMesh(plainGeo(T, line), new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }), 0);
            apronTris = tris;

            /* light strings across the road with a banner here and there */
            const poles = plain(), cables = plain(), bulbs = plain(), banners = plain();
            for (const st of plan.strings) {
                const p = AD.pointAt(track, st.s), hw = p.halfWidth + 3.6;
                const A = [p.x - p.nx * hw, p.y - p.ny * hw], B = [p.x + p.nx * hw, p.y + p.ny * hw];
                const gA = ground(A[0], A[1]), gB = ground(B[0], B[1]), top = 11.2, sag = 1.7;
                for (const [P, g] of [[A, gA], [B, gB]]) {
                    const r0 = 0.24, r1 = 0.13, y0 = g - 0.3, y1 = g + top + 0.5, col = [0.07, 0.08, 0.11];
                    const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
                    for (let k = 0; k < 4; k++) {
                        const c0 = corners[k], c1 = corners[(k + 1) % 4];
                        quadTo(poles, [P[0] + c0[0] * r0, y0, P[1] + c0[1] * r0], [P[0] + c1[0] * r0, y0, P[1] + c1[1] * r0], [P[0] + c1[0] * r1, y1, P[1] + c1[1] * r1], [P[0] + c0[0] * r1, y1, P[1] + c0[1] * r1], [0, 0, 1, 1], col);
                    }
                }
                const N = 24, pts = [];
                for (let i = 0; i <= N; i++) { const t = i / N; pts.push([A[0] + (B[0] - A[0]) * t, gA + top + (gB - gA) * t - sag * 4 * t * (1 - t), A[1] + (B[1] - A[1]) * t]); }
                const tg = [p.tx, p.ty], dark = [0.03, 0.03, 0.04];
                for (let i = 0; i < N; i++) {
                    const a = pts[i], b = pts[i + 1], w = 0.055;
                    quadTo(cables, [a[0], a[1] + w, a[2]], [b[0], b[1] + w, b[2]], [b[0], b[1] - w, b[2]], [a[0], a[1] - w, a[2]], [0, 0, 1, 1], dark);
                    quadTo(cables, [a[0] - tg[0] * w, a[1], a[2] - tg[1] * w], [b[0] - tg[0] * w, b[1], b[2] - tg[1] * w], [b[0] + tg[0] * w, b[1], b[2] + tg[1] * w], [a[0] + tg[0] * w, a[1], a[2] + tg[1] * w], [0, 0, 1, 1], dark);
                }
                for (let i = 0; i < (lite() ? 0 : 22); i++) {
                    const t = (i + 0.5) / 22, k = Math.min(N - 1, Math.floor(t * N)), f = t * N - k, a = pts[k], b = pts[k + 1];
                    const c = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f - 0.22, a[2] + (b[2] - a[2]) * f], col = NEON[(i + st.hue) % 3].map(v => v * 2.4), sz = 0.5;
                    const d = norm2(B[0] - A[0], B[1] - A[1]);
                    quadTo(bulbs, [c[0] - d[0] * sz, c[1] - sz, c[2] - d[1] * sz], [c[0] + d[0] * sz, c[1] - sz, c[2] + d[1] * sz], [c[0] + d[0] * sz, c[1] + sz, c[2] + d[1] * sz], [c[0] - d[0] * sz, c[1] + sz, c[2] - d[1] * sz], [0, 0, 1, 1], col);
                    quadTo(bulbs, [c[0] - tg[0] * sz, c[1] - sz, c[2] - tg[1] * sz], [c[0] + tg[0] * sz, c[1] - sz, c[2] + tg[1] * sz], [c[0] + tg[0] * sz, c[1] + sz, c[2] + tg[1] * sz], [c[0] - tg[0] * sz, c[1] + sz, c[2] - tg[1] * sz], [0, 0, 1, 1], col);
                }
                if (st.banner) {
                    const i0 = Math.floor(N * 0.3), i1 = Math.ceil(N * 0.7), a = pts[i0], b = pts[i1], bh = 2.1, drop = 1.15;   /* hangs clear of the bulbs */
                    for (const e of [a, b]) quadTo(cables, [e[0] - p.nx * 0.05, e[1] - drop, e[2] - p.ny * 0.05], [e[0] + p.nx * 0.05, e[1] - drop, e[2] + p.ny * 0.05], [e[0] + p.nx * 0.05, e[1], e[2] + p.ny * 0.05], [e[0] - p.nx * 0.05, e[1], e[2] - p.ny * 0.05], [0, 0, 1, 1], dark);
                    quadTo(banners, [a[0], a[1] - drop - bh, a[2]], [b[0], b[1] - drop - bh, b[2]], [b[0], b[1] - drop, b[2]], [a[0], a[1] - drop, a[2]], [0, 0, 1, 1], [1.5, 1.5, 1.5]);
                }
            }
            const glowTex = new T.CanvasTexture(glowCanvas()); glowTex.colorSpace = T.SRGBColorSpace; handles.push({ tex: glowTex, release(t) { t.dispose(); } });
            if (poles.idx.length) addMesh(plainGeo(T, poles), new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.6, envMapIntensity: 0.8 }), 0);
            if (cables.idx.length) addMesh(plainGeo(T, cables), new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }), 0);
            if (bulbs.idx.length) addMesh(plainGeo(T, bulbs), new T.MeshBasicMaterial({ map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }), 12);
            if (banners.idx.length) {
                const bt = new T.CanvasTexture(bannerCanvas()); bt.colorSpace = T.SRGBColorSpace; bt.anisotropy = 4; handles.push({ tex: bt, release(t) { t.dispose(); } });
                addMesh(plainGeo(T, banners), new T.MeshBasicMaterial({ map: bt, vertexColors: true, side: T.DoubleSide, toneMapped: false }), 0);
            }

            /* holograms: a flat neon projection above a dark pad, tilted towards the oncoming driver */
            const panels = plain(), pads = plain(), beams = plain();
            for (const hl of plan.holos) {
                const p = AD.pointAt(track, hl.s), g = ground(hl.x, hl.y), toRoad = norm2(-hl.side * p.nx, -hl.side * p.ny);
                const n = norm2(toRoad[0] * 0.75 - p.tx * 0.7, toRoad[1] * 0.75 - p.ty * 0.7), r = [n[1], -n[0]];
                const w = hl.w, h = w * 9 / 16, cy = g + hl.h, c = [hl.x, cy, hl.y];
                const gx = (hl.glyph % 2) * 0.5, gy = 0.5 - Math.floor(hl.glyph / 2) * 0.5;
                quadTo(panels, [c[0] - r[0] * w / 2, cy - h / 2, c[2] - r[1] * w / 2], [c[0] + r[0] * w / 2, cy - h / 2, c[2] + r[1] * w / 2], [c[0] + r[0] * w / 2, cy + h / 2, c[2] + r[1] * w / 2], [c[0] - r[0] * w / 2, cy + h / 2, c[2] - r[1] * w / 2], [gx, gy, gx + 0.5, gy + 0.5], [1, 1, 1]);
                const col = NEON[hl.glyph % 3].map(v => v * 0.9), s2 = 0.9;
                quadTo(pads, [hl.x - s2, g + 0.5, hl.y - s2], [hl.x + s2, g + 0.5, hl.y - s2], [hl.x + s2, g + 0.5, hl.y + s2], [hl.x - s2, g + 0.5, hl.y + s2], [0, 0, 1, 1], col.map(v => v * 1.6));
                const bw = 1.2, by0 = g + 0.5, by1 = cy - h / 2;
                quadTo(beams, [hl.x - bw, by0, hl.y], [hl.x + bw, by0, hl.y], [hl.x + bw, by1, hl.y], [hl.x - bw, by1, hl.y], [0, 0, 1, 1], col.map(v => v * 0.45));
                quadTo(beams, [hl.x, by0, hl.y - bw], [hl.x, by0, hl.y + bw], [hl.x, by1, hl.y + bw], [hl.x, by1, hl.y - bw], [0, 0, 1, 1], col.map(v => v * 0.45));
            }
            if (panels.idx.length) {
                const at = new T.CanvasTexture(holoAtlas()); at.colorSpace = T.SRGBColorSpace; at.anisotropy = 4; handles.push({ tex: at, release(t) { t.dispose(); } });
                const mat = new T.MeshBasicMaterial({ map: at, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide, toneMapped: false });
                mat.onBeforeCompile = shader => {
                    shader.uniforms.uTime = time;
                    shader.fragmentShader = 'uniform float uTime;\n' + shader.fragmentShader.replace('#include <map_fragment>',
                        '#include <map_fragment>\n float scan = 0.8 + 0.2 * sin(gl_FragCoord.y * 1.7 + uTime * 5.0);\n float flick = 0.9 + 0.1 * sin(uTime * 9.0 + gl_FragCoord.x * 0.004);\n diffuseColor.rgb *= scan * flick * ' + (1.3 * glow).toFixed(2) + ';\n');
                };
                mat.customProgramCacheKey = () => 'agdrift-holo';
                addMesh(plainGeo(T, panels), mat, 13);
                addMesh(plainGeo(T, beams), new T.MeshBasicMaterial({ map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }), 12);
                addMesh(plainGeo(T, pads), new T.MeshBasicMaterial({ map: glowTex, vertexColors: true, transparent: true, depthWrite: false, blending: T.AdditiveBlending, side: T.DoubleSide }), 12);
            }
        }
        function dispose(final) {
            for (const o of owned) o.dispose();
            for (const h of handles) if (h.tex) h.release(h.tex);
            for (const c of group.children.slice()) group.remove(c);
            owned = []; handles = [];
            if (final) group.removeFromParent();
        }
        build();
        return {
            update() {
                const now = typeof performance !== 'undefined' ? performance.now() : 0;
                const dt = prevNow ? clamp((now - prevNow) / 1000, 0, 0.1) : 0;
                prevNow = now;
                if (!reduced) { clock += dt; time.value = clock; }
            },
            setQuality(next) { if (!next) return; const was = lite(); glq = next; if (was !== lite()) build(); },
            setReduced(on) { reduced = !!on; },
            stats() { return { triangles: tris, strings: plan.strings.length, holos: plan.holos.length, apron: apronTris }; },
            dispose() { dispose(true); }
        };
    };
})();

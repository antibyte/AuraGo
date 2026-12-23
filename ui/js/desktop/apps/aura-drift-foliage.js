/* Aura Drift - photographic card trees and the far treeline.
 *
 * Pure part (node tested): AD.foliage.NAMES, AD.foliage.treelineCell, AD.foliage.treeSpec.
 * Three part: AD.foliage.template(T, name, ctx) -> Group of variant meshes for the prop streamer (props.js),
 *             AD.foliage.createTreeline(T, scene, track, biomeId, q) -> { update(pose), setQuality(q), setReduced(on), stats(), dispose() }.
 *
 * A tree is a tapered bark trunk plus 40 to 90 branch cards cut from ui/3d/aura-drift/surfaces-v1/branches.webp:
 * a spruce carries drooping whorls on a narrow crown, a broadleaf tree ellipsoid clusters. One material and one
 * draw call per variant: bark vertices carry aBark = 1 and use their vertex colour instead of the atlas. Normals
 * point away from the crown centre, so the crown is lit like a soft volume. The treeline is the same trees seen from
 * far away: three crossed billboards painted at start-up from the very branch cards, standing on the terrain. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;
    const lerp = (a, b, t) => a + (b - a) * t;
    const ATLAS = 1024;
    /* Pixel boxes of branches.webp (surfaces-v1/manifest.json, atlases.branches). */
    const CELLS = {
        spruce: { x: 12, y: 10, w: 488, h: 492 }, spruce_snow: { x: 529, y: 10, w: 477, h: 492 },
        broadleaf: { x: 10, y: 523, w: 492, h: 490 }, autumn: { x: 522, y: 527, w: 492, h: 482 }
    };
    /* The prop names the card trees stand in for, with the height and crown radius of the kit model they replace. */
    const SPECIES = {
        spruce: { cell: 'spruce', conifer: true, bark: '#4a3426', tint: [0.9, 0.98, 0.9] },
        spruce_snow: { cell: 'spruce_snow', conifer: true, bark: '#4a3b30', tint: [1, 1, 1] },
        broadleaf: { cell: 'broadleaf', conifer: false, bark: '#41332a', tint: [0.88, 0.97, 0.78] },
        birch: { cell: 'broadleaf', conifer: false, bark: '#d6d0c2', tint: [1, 1.04, 0.82] },
        autumn: { cell: 'autumn', conifer: false, bark: '#41332a', tint: [1, 1, 1] }
    };
    const NAMES = {
        pine_a: { species: ['spruce', 'spruce', 'spruce'], h: 9.7, r: 2.9 },
        pine_b: { species: ['spruce', 'spruce', 'spruce'], h: 9.5, r: 2.2 },
        snow_pine: { species: ['spruce_snow', 'spruce_snow', 'spruce_snow'], h: 8.5, r: 2.4 },
        oak: { species: ['broadleaf', 'broadleaf', 'autumn'], h: 9.7, r: 4.2 },
        birch: { species: ['birch', 'birch', 'autumn'], h: 10.4, r: 2.4 }
    };
    const FOLIAGE = { NAMES: NAMES, SPECIES: SPECIES, CELLS: CELLS };
    AD.foliage = FOLIAGE;
    FOLIAGE.has = name => !!NAMES[name];
    /* Which variant a placement gets: autumn crowns follow the tint the streamer already rolled for the forest. */
    FOLIAGE.variantOf = function (name, p, biomeId) {
        const spec = NAMES[name];
        if (!spec) return 0;
        const x = Math.round(p.x * 7) | 0, y = Math.round(p.y * 7) | 0;
        let h = Math.imul(x ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y + 0x7f4a7c15, 0xc2b2ae35);
        h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12;
        const r = (h >>> 0) / 4294967296;
        if (biomeId === 'forest' && (name === 'oak' || name === 'birch') && p.tint > 0.62) return 2;
        return Math.min(1, Math.floor(r * 2));
    };

    FOLIAGE.tint = (p, v, colour) => v === 2 ? colour.setRGB(1, 1, 1) : colour.setScalar(0.82 + p.tint * 0.3);

    function srgbLin(v) { return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
    function hexLin(hex) { const n = parseInt(String(hex).replace('#', ''), 16) || 0; return [srgbLin((n >> 16 & 255) / 255), srgbLin((n >> 8 & 255) / 255), srgbLin((n & 255) / 255)]; }

    /* ---- geometry ---------------------------------------------------------------------------------- */
    function cellUV(name) {
        const c = CELLS[name], i = 3;
        return { u0: (c.x + i) / ATLAS, u1: (c.x + c.w - i) / ATLAS, v0: 1 - (c.y + c.h - i) / ATLAS, v1: 1 - (c.y + i) / ATLAS };
    }
    function builder() {
        const b = { pos: [], nrm: [], uv: [], col: [], bark: [], idx: [] };
        b.vert = (p, n, uv, c, bark) => { b.pos.push(p[0], p[1], p[2]); b.nrm.push(n[0], n[1], n[2]); b.uv.push(uv[0], uv[1]); b.col.push(c[0], c[1], c[2]); b.bark.push(bark); return b.pos.length / 3 - 1; };
        return b;
    }
    const norm = v => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
    /* A card: centre c, unit axes u (across) and w (towards the branch tip), half sizes, optionally cupped. `nrmAt` returns the
       lighting normal of a vertex, `shade` its occlusion (1 outside, darker inside the crown). */
    function addCard(b, c, u, w, hu, hw, uv, flip, cup, nrmAt, shade) {
        const n = norm([u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]);
        const rows = cup ? 3 : 2, ids = [];
        for (let r = 0; r < rows; r++) {
            const t = r / (rows - 1), wv = (t * 2 - 1) * hw, bend = cup ? (1 - Math.abs(t * 2 - 1)) * cup * hw : 0;
            for (let s = 0; s < 2; s++) {
                const uu = (s ? 1 : -1) * hu * (cup && r === 0 ? 0.55 : 1);
                const p = [c[0] + u[0] * uu + w[0] * wv + n[0] * bend, c[1] + u[1] * uu + w[1] * wv + n[1] * bend, c[2] + u[2] * uu + w[2] * wv + n[2] * bend];
                const uc = (s ? 1 : 0) ^ (flip ? 1 : 0);
                const sh = shade(p);
                ids.push(b.vert(p, nrmAt(p, n), [uc ? uv.u1 : uv.u0, lerp(uv.v0, uv.v1, t)], [sh, sh, sh], 0));
            }
        }
        for (let r = 0; r < rows - 1; r++) { const a = ids[r * 2], d = ids[r * 2 + 2]; b.idx.push(a, a + 1, d + 1, a, d + 1, d); }
    }
    function addTrunk(b, uvc, colour, h, r0, r1, flare, sides) {
        const rings = [[0, r0 * (1 + flare)], [h * 0.06, r0], [h * 0.55, lerp(r0, r1, 0.62)], [h, r1]];
        const ids = [];
        for (const [y, r] of rings) for (let i = 0; i <= sides; i++) {
            const a = i / sides * Math.PI * 2, nx = Math.cos(a), nz = Math.sin(a);
            const dark = 0.7 + 0.3 * (i % 2) * 0.5 + 0.15 * (y / h);
            ids.push(b.vert([nx * r, y, nz * r], norm([nx, 0.15, nz]), uvc, colour.map(v => v * dark), 1));
        }
        for (let k = 0; k < rings.length - 1; k++) for (let i = 0; i < sides; i++) {
            const a = k * (sides + 1) + i, d = a + sides + 1;
            b.idx.push(a, d, d + 1, a, d + 1, a + 1);
        }
    }

    /* Layout of one tree: returns the builder arrays. variant 0..2 differ in seed, proportions and card count. */
    function layoutTree(speciesName, dims, variant) {
        const sp = SPECIES[speciesName], uv = cellUV(sp.cell), rng = AD.rng(AD.hashString('foliage/' + speciesName + '/' + dims.h + '/' + dims.r + '/' + variant));
        const b = builder(), H = dims.h * (0.94 + variant * 0.06), R = dims.r * (0.92 + rng() * 0.16);
        const bark = hexLin(sp.bark), mid = [(uv.u0 + uv.u1) / 2, (uv.v0 + uv.v1) / 2];
        if (sp.conifer) {
            addTrunk(b, mid, bark, H * 0.97, H * 0.032, H * 0.006, 0.5, 6);
            const whorls = 13 + variant, y0 = H * 0.22;
            for (let k = 0; k < whorls; k++) {
                const t = k / (whorls - 1), y = lerp(y0, H * 0.985, t), r = Math.max(0.3, R * Math.pow(1 - t, 0.82) * (0.78 + 0.28 * Math.sin(k * 2.1 + variant)));
                const per = t > 0.85 ? 3 : 4, droop = lerp(0.62, 0.16, t) + (rng() - 0.5) * 0.12, base = rng() * 6.28;
                for (let j = 0; j < per; j++) {
                    const th = base + (j + (rng() - 0.5) * 0.3) / per * Math.PI * 2 + k * 0.7, rd = [Math.cos(th), 0, Math.sin(th)], tg = [-rd[2], 0, rd[0]];
                    const w = [rd[0] * Math.cos(droop), -Math.sin(droop), rd[2] * Math.cos(droop)], hw = r * 0.62 + 0.18, hu = hw * 0.95;
                    const c = [rd[0] * hw * Math.cos(droop) * 0.92, y - hw * Math.sin(droop) * 0.92, rd[2] * hw * Math.cos(droop) * 0.92];
                    const crown = [0, y - r * 0.15, 0];
                    addCard(b, c, tg, w, hu, hw, uv, (j + k) % 2 === 1, 0.1, (p) => {
                        const d = norm([p[0] - crown[0], 0, p[2] - crown[2]]);
                        return norm([d[0] * 0.55, 0.85, d[2] * 0.55]);
                    }, (p) => 0.58 + 0.42 * clamp(Math.hypot(p[0], p[2]) / (r * 1.0 + 0.3), 0, 1));
                }
            }
            /* The leader: two small crossed cards pointing up. */
            for (let j = 0; j < 2; j++) {
                const th = j * Math.PI / 2 + variant, tg = [Math.cos(th), 0, Math.sin(th)];
                addCard(b, [0, H * 0.93, 0], tg, [0, 1, 0], 0.34, 0.62, uv, j === 1, 0, () => [0, 1, 0], () => 1);
            }
        } else {
            const birch = speciesName === 'birch', trunkH = H * (birch ? 0.55 : 0.34), cy = trunkH + (H - trunkH) * 0.46;
            const rx = R * (birch ? 0.85 : 1), ry = (H - trunkH) * 0.52, rz = rx * (0.9 + rng() * 0.2);
            addTrunk(b, mid, bark, trunkH + ry * 0.6, H * 0.03, H * 0.012, 0.55, 6);
            const n = (birch ? 92 : 112) + variant * 6, golden = Math.PI * (3 - Math.sqrt(5));
            for (let i = 0; i < n; i++) {
                const yy = 1 - (i + 0.5) / n * 2, rr = Math.sqrt(Math.max(0, 1 - yy * yy)), th = i * golden + variant;
                const shell = i < n * 0.7 ? 1 : 0.55 + rng() * 0.2;
                let d = [Math.cos(th) * rr, yy, Math.sin(th) * rr];
                if (d[1] < -0.55) d = [d[0], -0.55 + (d[1] + 0.55) * 0.3, d[2]];
                const pc = [d[0] * rx * shell, cy + d[1] * ry * shell, d[2] * rz * shell];
                const nrm = norm([d[0] / rx, d[1] / ry, d[2] / rz]), up = Math.abs(nrm[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
                let u = norm([up[1] * nrm[2] - up[2] * nrm[1], up[2] * nrm[0] - up[0] * nrm[2], up[0] * nrm[1] - up[1] * nrm[0]]);
                let w = norm([nrm[1] * u[2] - nrm[2] * u[1], nrm[2] * u[0] - nrm[0] * u[2], nrm[0] * u[1] - nrm[1] * u[0]]);
                const roll = rng() * 6.28, cs = Math.cos(roll), sn = Math.sin(roll);
                const u2 = [u[0] * cs + w[0] * sn, u[1] * cs + w[1] * sn, u[2] * cs + w[2] * sn], w2 = [w[0] * cs - u[0] * sn, w[1] * cs - u[1] * sn, w[2] * cs - u[2] * sn];
                const hs = (birch ? 0.62 : 0.84) * (0.8 + rng() * 0.45) * (R / dims.r);
                const centre = [0, cy, 0];
                addCard(b, pc, u2, w2, hs, hs, uv, i % 2 === 0, 0, (p) => {
                    const o = norm([(p[0] - centre[0]) / rx, (p[1] - centre[1]) / ry, (p[2] - centre[2]) / rz]);
                    return norm([o[0], o[1] * 0.9 + 0.25, o[2]]);
                }, (p) => {
                    const o = Math.hypot((p[0] - centre[0]) / rx, (p[1] - centre[1]) / ry, (p[2] - centre[2]) / rz);
                    return 0.5 + 0.5 * clamp(o, 0, 1) * (0.75 + 0.25 * clamp((p[1] - centre[1]) / ry + 0.8, 0, 1.4));
                });
            }
        }
        return b;
    }
    FOLIAGE.treeSpec = function (name, variant) {
        const n = NAMES[name];
        if (!n) return null;
        const b = layoutTree(n.species[variant % n.species.length], n, variant);
        return { species: n.species[variant % n.species.length], vertices: b.pos.length / 3, triangles: b.idx.length / 3, builder: b };
    };
    function geometryOf(T, b) {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.Float32BufferAttribute(b.pos, 3));
        g.setAttribute('normal', new T.Float32BufferAttribute(b.nrm, 3));
        g.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2));
        g.setAttribute('color', new T.Float32BufferAttribute(b.col, 3));
        g.setAttribute('aBark', new T.Float32BufferAttribute(b.bark, 1));
        g.setIndex(b.idx);
        g.computeBoundingBox();
        g.computeBoundingSphere();
        return g;
    }

    /* ---- material ---------------------------------------------------------------------------------- */
    const VP = 'attribute float aBark;\nuniform float uWind, uWindAmp, uH;\nvarying float vBark;\nvarying float vHt;\nvarying vec3 vWP;\nvarying vec2 vTone;\n';
    const VM = '#include <begin_vertex>\nvBark = aBark; vHt = clamp(position.y / uH, 0.0, 1.0);\n' +
        '#ifdef USE_INSTANCING\n float ph = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;\n#else\n float ph = 0.0;\n#endif\n' +
        ' float bend = vHt * vHt * uWindAmp * 0.1 * uH * 0.1;\n transformed.x += sin(uWind * 1.1 + ph) * bend + sin(uWind * 2.3 + position.x * 3.0 + position.y * 2.0) * (1.0 - aBark) * uWindAmp * 0.012;\n' +
        ' transformed.z += cos(uWind * 0.9 + ph * 1.3) * bend * 0.7;\n' +
        '#ifdef USE_INSTANCING\n vec2 gp = instanceMatrix[3].xz;\n#else\n vec2 gp = vec2(0.0);\n#endif\n' +
        /* vTone: x = the own colour of this plant, y = the gust that is passing through it */
        ' vTone = vec2(fract(gp.x * 0.0731 + gp.y * 0.1173), 0.0);\n' +
        '#ifdef AD_GUST\n float gw = adGust(gp + transformed.xz, uAtT) * min(uWindAmp, 1.0);\n vTone.y = gw * (1.0 - aBark);\n' +
        ' float gk = gw * vHt * vHt * uH * 0.035;\n transformed.x += gk * 0.83 + sin(uWind * 6.0 + position.x * 4.0 + position.z * 3.0) * gw * (1.0 - aBark) * uH * 0.004;\n' +
        ' transformed.z += gk * 0.56;\n#endif\n';
    const VW = '#include <project_vertex>\n{ vec4 wp4 = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n wp4 = instanceMatrix * wp4;\n#endif\n vWP = (modelMatrix * wp4).xyz; }\n';
    const FP = 'uniform vec3 uTint, uSunDir, uSunCol;\nuniform vec2 uTexSize;\nuniform float uTrans;\nvarying float vBark;\nvarying float vHt;\nvarying vec3 vWP;\nvarying vec2 vTone;\n';
    const FM = '#ifdef USE_MAP\n vec4 sdc = texture2D(map, vMapUv);\n vec2 tdx = dFdx(vMapUv * uTexSize), tdy = dFdy(vMapUv * uTexSize);\n' +
        ' float mip = 0.5 * log2(max(max(dot(tdx, tdx), dot(tdy, tdy)), 1.0));\n sdc.a = min(1.0, sdc.a * (1.0 + mip * 0.3));\n' +
        ' sdc = mix(sdc * vec4(uTint, 1.0), vec4(1.0), vBark);\n diffuseColor *= sdc;\n#endif\n' +
        /* every plant its own shade; a gust turns up the paler side of the leaves */
        'diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.84, 0.95, 0.94), vec3(1.18, 1.05, 0.8), vTone.x) * (1.0 + 0.22 * vTone.y), 1.0 - vBark);\n';
    const FN = 'float faceDirection = 1.0;\nvec3 normal = normalize(vNormal);\nvec3 nonPerturbedNormal = normal;\n';
    const FO = '{ vec3 V = normalize(cameraPosition - vWP); float back = clamp(dot(-V, uSunDir), 0.0, 1.0);\n' +
        /* light through the leaves: a warm glow against the sun, strongest in the thin outer and upper crown */
        ' float tr = pow(back, 3.0) * 1.25 + back * back * 0.3 * smoothstep(0.35, 1.0, vHt);\n' +
        ' outgoingLight += diffuseColor.rgb * uSunCol * vec3(1.15, 1.12, 0.6) * tr * (1.0 - vBark) * uTrans; }\n#include <opaque_fragment>\n';

    function leafMaterial(T, o) {
        const mat = new T.MeshLambertMaterial({ map: o.tex, vertexColors: true, side: T.DoubleSide, alphaTest: 0.5, alphaToCoverage: !!o.msaa });
        const uni = {
            uTint: { value: o.tint }, uTexSize: { value: o.size }, uH: { value: o.height }, uWind: o.wind || { value: 0 }, uWindAmp: o.windAmp || { value: 0 },
            uSunDir: { value: o.sunDir }, uSunCol: { value: o.sunCol }, uTrans: { value: o.trans }
        };
        const rows = o.rows || 0, atmos = o.rich ? AD.atmos : null;
        if (rows) { uni.uAirCol = { value: o.airCol }; }
        mat.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, uni);
            let vs = VP + shader.vertexShader.replace('#include <begin_vertex>', VM).replace('#include <project_vertex>', VW);
            if (rows) vs = 'attribute float aVar;\n' + vs.replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv.y = (vMapUv.y + aVar) / ' + rows.toFixed(1) + ';\n#endif');
            shader.vertexShader = vs;
            let fo = FO;
            if (rows) fo = '{ float dd = length(cameraPosition - vWP); float lm = dot(outgoingLight, vec3(0.3, 0.59, 0.11)); outgoingLight = mix(outgoingLight, uAirCol * (0.35 + lm * 0.9), smoothstep(70.0, 340.0, dd) * 0.5); }\n' + FO;
            shader.fragmentShader = (rows ? 'uniform vec3 uAirCol;\n' : '') + FP + shader.fragmentShader.replace('#include <map_fragment>', FM).replace('#include <normal_fragment_begin>', FN).replace('#include <opaque_fragment>', fo);
            if (atmos) {
                atmos.shadow(T, shader, 'vWP');
                shader.vertexShader = '#define AD_GUST\nuniform float uAtT;\n' + atmos.gustGlsl + '\n' + shader.vertexShader;
            }
        };
        mat.customProgramCacheKey = () => 'agdrift-tree-card' + rows + (atmos ? 'w' : '');
        return mat;
    }
    function lightOf(look) {
        const night = !!(look && look.night);
        return {
            sunDir: AD.sunDirection && look ? AD.sunDirection(look, 2) : [0.5, 0.6, 0.6],
            sunCol: hexLin((look && look.sun) || '#ffffff').map(v => v * (night ? 0.25 : 0.9)), trans: night ? 0.25 : 0.8
        };
    }

    /* ---- the template the prop streamer instances ------------------------------------------------------- */
    /* ctx: { look, glq, wind, windAmp }. The group holds one mesh per variant, userData.variants = count; the
       streamer picks the variant per placement with FOLIAGE.variantOf. */
    FOLIAGE.template = function (T, name, ctx) {
        const spec = NAMES[name];
        if (!spec) return null;
        const c = ctx || {}, light = lightOf(c.look);
        const handle = AD.surfaceTex(T, 'branches.webp', { srgb: true, repeat: false, aniso: 4 });
        const group = new T.Group(), owned = [];
        group.name = 'tree-' + name;
        const nv = new Set(spec.species).size > 1 ? 3 : 2;
        for (let v = 0; v < nv; v++) {
            const sp = SPECIES[spec.species[v]];
            const geo = geometryOf(T, layoutTree(spec.species[v], spec, v));
            const mat = leafMaterial(T, { tex: handle.tex, size: [ATLAS, ATLAS], tint: sp.tint.slice(), height: spec.h, wind: c.wind, windAmp: c.windAmp, sunDir: light.sunDir, sunCol: light.sunCol, trans: light.trans * (sp.conifer ? 0.3 : 1), msaa: (c.glq && c.glq.msaa) > 0, rich: !!(c.glq && c.glq.casters >= 2) });
            const mesh = new T.Mesh(geo, mat);
            mesh.name = 'variant' + v;
            const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, map: handle.tex, alphaTest: 0.5, side: T.DoubleSide });
            mesh.customDepthMaterial = depth;
            mesh.userData.foliage = true; mesh.userData.variant = v; mesh.userData.ownMaterial = true;
            owned.push(mat, depth, geo);
            group.add(mesh);
        }
        group.userData.variants = nv;
        group.userData.dispose = () => { for (const o of owned) o.dispose(); if (handle.tex) handle.release(handle.tex); };
        return group;
    };

    /* ---- treeline: pure part ------------------------------------------------------------------------------ */
    const CELL = 32, STRIDE = 7;
    const TREELINE = {
        alpine: { from: 78, to: 360, density: 0.014, patch: 0.5, mix: { spruce: 1 }, size: [11, 22] },
        glacier: { from: 78, to: 330, density: 0.009, patch: 0.68, mix: { spruce_snow: 1 }, size: [10, 20] },
        forest: { from: 70, to: 360, density: 0.02, patch: 0.4, mix: { broadleaf: 0.5, spruce: 0.3, autumn: 0.2 }, size: [11, 21] }
    };
    FOLIAGE.TREELINE = TREELINE;
    const BB_SPECIES = ['spruce', 'spruce_snow', 'broadleaf', 'autumn'];
    const ihash = (a, b) => { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x7f4a7c15, 0xc2b2ae35); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; return (h >>> 0) / 4294967296; };
    function vnoise(x, y, seed) {
        const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy), sx = xi + seed * 7919;
        return lerp(lerp(ihash(sx, yi), ihash(sx + 1, yi), u), lerp(ihash(sx, yi + 1), ihash(sx + 1, yi + 1), u), v);
    }
    const caches = new WeakMap();
    /* Records of seven floats: x, y, ground height, yaw, scale (tree height in metres), tint, species index. */
    FOLIAGE.treelineCell = function (track, biomeId, cx, cy, opts) {
        const spec = TREELINE[biomeId];
        if (!spec) return new Float32Array(0);
        const o = opts || {}, density = o.density === undefined ? 1 : o.density, cellSize = o.cell || 16;
        let cache = caches.get(track);
        if (!cache) caches.set(track, cache = new Map());
        const key = biomeId + '/' + cx + '/' + cy + '/' + density;
        const hit = cache.get(key);
        if (hit) return hit;
        const rng = AD.rng(AD.hashString(track.id + '/treeline/' + track.seed + '/' + cx + '/' + cy));
        const names = Object.keys(spec.mix), seed = AD.hashString(track.id + '/treeline-patch/' + biomeId) & 0xffff, out = [];
        const count = Math.round(spec.density * density * CELL * CELL);
        const mid = AD.sampleTrack(track, (cx + 0.5) * CELL, (cy + 0.5) * CELL);
        const centre = Math.hypot((cx + 0.5) * CELL - mid.x, (cy + 0.5) * CELL - mid.y) - mid.halfWidth, reach = CELL * 0.71;
        if (centre + reach >= spec.from && centre - reach <= spec.to + 80) {
            for (let i = 0; i < count; i++) {
                const x = (cx + rng()) * CELL, y = (cy + rng()) * CELL, r1 = rng(), r2 = rng(), r3 = rng(), r4 = rng();
                const smp = AD.sampleTrack(track, x, y), e = Math.hypot(x - smp.x, y - smp.y) - smp.halfWidth;
                if (e < spec.from || e > spec.to) continue;
                const patch = vnoise(x / 90, y / 90, seed) * 0.75 + vnoise(x / 23, y / 23, seed + 5) * 0.25;
                if (patch < spec.patch || r1 > clamp((patch - spec.patch) * 5, 0.15, 1)) continue;
                if (AD.roadClearance(track, x, y, spec.from - 6) < spec.from - 6) continue;
                const h = AD.terrainMeshHeight(track, biomeId, x, y, cellSize);
                const sl = AD.terrainSlopeAt(track, biomeId, x, y, 3);
                if (sl.slope > 0.85) continue;
                if (biomeId === 'alpine' && h > 80) continue;
                let kind = 0, acc = 0;
                for (let j = 0; j < names.length; j++) { acc += spec.mix[names[j]]; kind = j; if (r4 < acc) break; }
                out.push(x, y, h - 0.35, r2 * Math.PI * 2, lerp(spec.size[0], spec.size[1], r3), clamp(patch + (r1 - 0.5) * 0.2, 0, 1), BB_SPECIES.indexOf(names[kind]));
            }
        }
        const data = new Float32Array(out);
        if (cache.size > 2400) cache.clear();
        cache.set(key, data);
        return data;
    };
    FOLIAGE.treelineCells = function (view, radius) {
        const reach = radius + CELL * 0.71, list = [];
        for (let cx = Math.floor((view.x - reach) / CELL); cx <= Math.floor((view.x + reach) / CELL); cx++) {
            for (let cy = Math.floor((view.y - reach) / CELL); cy <= Math.floor((view.y + reach) / CELL); cy++) {
                const d = Math.hypot((cx + 0.5) * CELL - view.x, (cy + 0.5) * CELL - view.y);
                if (d <= reach) list.push({ cx: cx, cy: cy, d: d });
            }
        }
        return list.sort((a, b) => a.d - b.d || a.cx - b.cx || a.cy - b.cy);
    };

    /* ---- treeline: billboards painted from the branch cards ---------------------------------------------- */
    const BB_W = 192, BB_H = 384, BB_VARS = 4;
    /* One crown cell: round, irregular outline built from many overlapping leaf clusters, each darker below and
       lighter above, a visible trunk with a fork underneath. Four variants per species differ in shape, lean and size. */
    function paintBroadleaf(g, img, c, rng, variant, autumn) {
        const wide = 0.8 + rng() * 0.35, tall = 0.85 + rng() * 0.3, cx = BB_W / 2 + (rng() - 0.5) * 14, cy = BB_H * (0.37 + rng() * 0.05);
        g.fillStyle = autumn ? '#4a3626' : '#3a2d24';
        const lean = (rng() - 0.5) * 12;
        g.beginPath(); g.moveTo(BB_W / 2 - 6, BB_H); g.lineTo(BB_W / 2 - 3 + lean * 0.3, BB_H * 0.62); g.lineTo(BB_W / 2 + 3 + lean * 0.3, BB_H * 0.62); g.lineTo(BB_W / 2 + 6, BB_H); g.fill();
        for (let k = 0; k < 3; k++) {
            const a = (k - 1) * 0.55 + (rng() - 0.5) * 0.2;
            g.strokeStyle = '#33271f'; g.lineWidth = 4 - k * 0.6; g.beginPath(); g.moveTo(BB_W / 2 + lean * 0.3, BB_H * 0.64);
            g.lineTo(BB_W / 2 + lean * 0.3 + Math.sin(a) * 40, BB_H * 0.64 - Math.cos(a) * 62); g.stroke();
        }
        const blobs = [], n = 11 + (variant % 3) * 2;
        for (let i = 0; i < n; i++) {
            const a = rng() * 6.283, rr = Math.pow(rng(), 0.7);
            const x = cx + Math.cos(a) * rr * 74 * wide, y = cy + Math.sin(a) * rr * 118 * tall - (rr > 0.5 ? 0 : 6);
            blobs.push({ x: x, y: y, r: 26 + rng() * 22 + (1 - rr) * 10, top: 0 });
        }
        blobs.sort((p, q) => p.y - q.y);
        blobs.reverse();
        const tile = document.createElement('canvas'), tg = tile.getContext('2d');
        for (const bl of blobs) {
            const size = Math.ceil(bl.r * 2 + 6);
            tile.width = size; tile.height = size;
            tg.clearRect(0, 0, size, size);
            const leaves = 26 + Math.floor(rng() * 10);
            for (let i = 0; i < leaves; i++) {
                const a = rng() * 6.283, rr = Math.sqrt(rng()) * bl.r * 0.82, s = 15 + rng() * 17, sw = c.w * (0.28 + rng() * 0.25), sh = c.h * (0.28 + rng() * 0.25);
                tg.save(); tg.translate(size / 2 + Math.cos(a) * rr, size / 2 + Math.sin(a) * rr); tg.rotate(rng() * 6.283);
                tg.drawImage(img, c.x + rng() * (c.w - sw), c.y + rng() * (c.h - sh), sw, sh, -s / 2, -s / 2, s, s * (sh / sw)); tg.restore();
            }
            tg.globalCompositeOperation = 'source-atop';
            const gr = tg.createLinearGradient(0, 0, 0, size);
            gr.addColorStop(0, 'rgba(255,250,200,0.10)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.10)'); gr.addColorStop(1, 'rgba(8,10,4,0.55)');
            tg.fillStyle = gr; tg.fillRect(0, 0, size, size);
            tg.globalCompositeOperation = 'source-over';
            g.drawImage(tile, bl.x - size / 2, bl.y - size / 2);
        }
    }
    function paintConifer(g, img, c, rng, variant) {
        const tiers = 22 + variant * 2, wid = 0.8 + rng() * 0.4, lean = (rng() - 0.5) * 8, top = 16 + rng() * 14;
        g.fillStyle = '#3a2a20'; g.fillRect(BB_W / 2 - 3, BB_H * 0.86, 6, BB_H * 0.14);
        for (let k = tiers - 1; k >= 0; k--) {
            const t = k / (tiers - 1), y = top + t * BB_H * 0.76, r = (7 + Math.pow(t, 0.85) * 84) * wid * (0.92 + rng() * 0.16);
            for (let j = 0; j < 2; j++) {
                const jr = r * (j ? 0.78 : 1), dx = (rng() - 0.5) * r * 0.18 + lean * (1 - t) * 0.5;
                g.drawImage(img, c.x, c.y, c.w, c.h, BB_W / 2 - jr + dx, y - jr * 0.16 + j * jr * 0.1, jr * 2, jr * 0.62);
            }
        }
        g.globalCompositeOperation = 'source-atop';
        const grad = g.createLinearGradient(0, 0, 0, BB_H);
        grad.addColorStop(0, 'rgba(255,255,230,0.08)'); grad.addColorStop(1, 'rgba(8,12,6,0.5)');
        g.fillStyle = grad; g.fillRect(0, 0, BB_W, BB_H);
        g.globalCompositeOperation = 'source-over';
    }
    function paintBillboards(img) {
        const cv = document.createElement('canvas');
        cv.width = BB_W * 4; cv.height = BB_H * BB_VARS;
        const g = cv.getContext('2d');
        const rng = AD.rng(AD.hashString('foliage/billboards'));
        BB_SPECIES.forEach((name, slot) => {
            const sp = SPECIES[name], c = CELLS[sp.cell];
            for (let v = 0; v < BB_VARS; v++) {
                g.save();
                g.beginPath(); g.rect(slot * BB_W, v * BB_H, BB_W, BB_H); g.clip();
                g.translate(slot * BB_W, v * BB_H);
                if (sp.conifer) paintConifer(g, img, c, rng, v); else paintBroadleaf(g, img, c, rng, v, name === 'autumn');
                g.restore();
            }
        });
        return cv;
    }
    function billboardGeometry(T, slot, aspect) {
        const b = builder(), u0 = slot / 4 + 0.004, u1 = (slot + 1) / 4 - 0.004, hw = aspect * 0.5;
        const rows = [[0, 0.7], [0.5, 1], [1, 0.9]];
        for (let q = 0; q < 3; q++) {
            const a = q * Math.PI / 3 + 0.3, ax = Math.cos(a), az = Math.sin(a), base = b.pos.length / 3;
            for (const [t, wscale] of rows) for (let s = 0; s < 2; s++) {
                const side = s ? 1 : -1, p = [ax * hw * side, t, az * hw * side], n = norm([p[0] * 1.4, 0.7 + t * 0.3, p[2] * 1.4]);
                const shade = 0.8 + 0.2 * t;
                b.vert(p, n, [lerp(u0, u1, s), lerp(0.01, 0.99, t)], [shade, shade, shade], 0);
            }
            b.idx.push(base, base + 1, base + 3, base, base + 3, base + 2, base + 2, base + 3, base + 5, base + 2, base + 5, base + 4);
        }
        return geometryOf(T, b);
    }

    FOLIAGE.createTreeline = function (T, scene, track, biomeId, q) {
        const spec = TREELINE[biomeId];
        const group = new T.Group();
        group.name = 'treeline';
        scene.add(group);
        let glq = q || {}, kinds = [], radius = 0, cap = 0, reduced = false, lastView = null, lastTime = -1, count = 0, atlas = null, tex = null, painted = false, handle = null;
        const look = (AD.LOOK && AD.LOOK[biomeId]) || {}, light = lightOf(look);
        const wind = { value: 0 }, windAmp = { value: 0 };
        let clock = 0, prevNow = 0;

        function build() {
            dispose(false);
            if (!spec) return;
            const scale = clamp((glq.propRadius || 320) / 480, 0.4, 1.3);
            radius = Math.min(spec.to, 150 + 210 * scale);
            cap = Math.floor(clamp((glq.triangles || 500000) / 900000, 0.2, 1.6) * 3600);
            handle = AD.surfaceTex(T, 'branches.webp', { srgb: true, repeat: false, aniso: 4 });
            atlas = handle.tex;
            tex = new T.CanvasTexture(document.createElement('canvas'));
            tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4;
            const names = Object.keys(spec.mix);
            for (const name of names) {
                const slot = BB_SPECIES.indexOf(name), sp = SPECIES[name];
                const geo = billboardGeometry(T, slot, sp.conifer ? 0.5 : 0.95);
                const mat = leafMaterial(T, { tex: tex, size: [BB_W * 4, BB_H * BB_VARS], tint: sp.tint.slice(), height: 1, wind: wind, windAmp: windAmp, sunDir: light.sunDir, sunCol: light.sunCol, trans: light.trans * (sp.conifer ? 0.14 : 0.45), rich: glq.casters >= 2, rows: BB_VARS, airCol: hexLin(look.fog || '#aac6dc'), msaa: (glq.msaa || 0) > 0 });
                const k = { slot: slot, name: name, cap: Math.min(cap, Math.ceil(cap * spec.mix[name] * 1.3) + 32), count: 0, geo: geo, mat: mat, mesh: null };
                k.mesh = new T.InstancedMesh(geo, mat, k.cap);
                k.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
                k.mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(k.cap * 3), 3);
                k.mesh.instanceColor.setUsage(T.DynamicDrawUsage);
                k.var = new T.InstancedBufferAttribute(new Float32Array(k.cap), 1);
                k.var.setUsage(T.DynamicDrawUsage);
                geo.setAttribute('aVar', k.var);
                k.mesh.count = 0; k.mesh.visible = false; k.mesh.frustumCulled = false; k.mesh.castShadow = false; k.mesh.receiveShadow = false;
                k.mesh.matrixAutoUpdate = false;
                group.add(k.mesh);
                kinds.push(k);
            }
            painted = false; lastView = null;
        }
        function bake() {
            const img = atlas && atlas.image;
            if (painted || !img || !(img.width > 8) || typeof img.getContext === 'function') return;
            if (img.complete === false) return;
            tex.dispose();
            tex.image = paintBillboards(img);
            tex.needsUpdate = true;
            painted = true; lastView = null;
        }
        function refill(view) {
            const fills = FOLIAGE.treelineCells(view, radius).map(c => FOLIAGE.treelineCell(track, biomeId, c.cx, c.cy, { cell: glq.terrainCell || 8, density: (glq.props || 700) < 500 ? 0.7 : 1 }));
            let total = 0;
            for (const d of fills) total += d.length;
            const keep = total > cap * STRIDE ? cap * STRIDE / total : 1;
            for (const k of kinds) k.count = 0;
            let n = 0, debt = 0;
            for (const data of fills) {
                let take = data.length;
                if (keep < 1) { debt += data.length * keep; take = Math.floor(debt / STRIDE) * STRIDE; debt -= take; }
                for (let i = 0; i < take; i += STRIDE) {
                    const x = data[i], y = data[i + 1], fade = (radius - Math.hypot(x - view.x, y - view.y)) / 40;
                    if (fade <= 0) continue;
                    const k = kinds.find(kk => kk.slot === data[i + 6]);
                    if (!k || k.count >= k.cap) continue;
                    const s = data[i + 4] * (fade < 1 ? fade : 1), yaw = data[i + 3], cs = Math.cos(yaw) * s, sn = Math.sin(yaw) * s;
                    const m = k.mesh.instanceMatrix.array, o = k.count * 16;
                    m[o] = cs; m[o + 1] = 0; m[o + 2] = -sn; m[o + 3] = 0;
                    m[o + 4] = 0; m[o + 5] = s; m[o + 6] = 0; m[o + 7] = 0;
                    m[o + 8] = sn; m[o + 9] = 0; m[o + 10] = cs; m[o + 11] = 0;
                    m[o + 12] = x; m[o + 13] = data[i + 2]; m[o + 14] = y; m[o + 15] = 1;
                    const tint = data[i + 5], v = 0.8 + 0.3 * tint, cl = k.mesh.instanceColor.array, co = k.count * 3;
                    const hj = ihash(Math.floor(x * 3), Math.floor(y * 3));
                    cl[co] = v * (0.9 + hj * 0.2); cl[co + 1] = v * (0.96 + (1 - hj) * 0.08); cl[co + 2] = v * (0.88 + hj * 0.12);
                    k.var.array[k.count] = Math.floor(ihash(Math.floor(x * 1.7), Math.floor(y * 1.7) + 91) * BB_VARS) % BB_VARS;
                    k.count++; n++;
                }
            }
            for (const k of kinds) { k.mesh.count = k.count; k.mesh.visible = k.count > 0 && painted; k.mesh.instanceMatrix.needsUpdate = true; k.mesh.instanceColor.needsUpdate = true; k.var.needsUpdate = true; }
            count = n;
        }
        function dispose(final) {
            for (const k of kinds) { k.mesh.dispose(); k.geo.dispose(); k.mat.dispose(); }
            for (const c of group.children.slice()) group.remove(c);
            if (tex) tex.dispose();
            if (handle && handle.tex) handle.release(handle.tex);
            kinds = []; tex = null; atlas = null; handle = null;
            if (final) group.removeFromParent();
        }
        build();
        return {
            update(pose) {
                if (!kinds.length) return;
                const now = typeof performance !== 'undefined' ? performance.now() : 0;
                const dt = prevNow ? clamp((now - prevNow) / 1000, 0, 0.1) : 0;
                prevNow = now;
                if (!reduced) { clock += dt; wind.value = clock; windAmp.value = 1; } else windAmp.value = 0;
                if (!painted) bake();
                const e = pose.eye, tg = pose.target || e;
                let fx = tg[0] - e[0], fy = tg[2] - e[2];
                const fl = Math.hypot(fx, fy) || 1;
                fx /= fl; fy /= fl;
                const moved = lastView ? Math.hypot(e[0] - lastView.x, e[2] - lastView.y) : 1e9;
                const turned = lastView ? fx * lastView.fx + fy * lastView.fy : -1;
                if (!lastView || moved > 14 || turned < 0.9 || now - lastTime > 700) {
                    lastView = { x: e[0], y: e[2], fx: fx, fy: fy };
                    lastTime = now;
                    refill(lastView);
                }
            },
            setQuality(next) {
                if (!next) return;
                const changed = next.propRadius !== glq.propRadius || next.triangles !== glq.triangles || next.props !== glq.props || (next.casters >= 2) !== (glq.casters >= 2);
                glq = next;
                if (changed) build();
            },
            setReduced(on) { reduced = !!on; },
            stats() { return { trees: count, triangles: count * 12, radius: radius, kinds: kinds.length, painted: painted }; },
            dispose() { dispose(true); }
        };
    };

    /* ---- triplanar rock and sandstone for the kit materials ------------------------------------------------ */
    /* AD.triplanar(T, material, { surface, metres, mean, mode, normal, k }, handles): world space texture projection with a
       normal map, on top of the kit's vertex colours (they keep their bands and tint). mode 'replace' swaps the flat colour for
       the photographic surface (the texture divided by its mean, times the vertex colour); 'detail' only adds its grain.
       handles receives { dispose } objects that release the textures. */
    const TP_MEANS = { sandstone: [0.4372, 0.1758, 0.1016], cliff: [0.2274, 0.2224, 0.2102], cinder: [0.1186, 0.0967, 0.0802], gravel: [0.364, 0.2923, 0.2377], sand: [0.5772, 0.3266, 0.1234] };
    const TP_VP = 'varying vec3 vTpW;\nvarying vec3 vTpN;\n';
    const TP_VN = '#include <beginnormal_vertex>\n{ vec3 tn = objectNormal;\n#ifdef USE_INSTANCING\n tn = mat3(instanceMatrix) * tn;\n#endif\n vTpN = normalize(mat3(modelMatrix) * tn); }\n';
    const TP_VW = '#include <project_vertex>\n{ vec4 twp = vec4(transformed, 1.0);\n#ifdef USE_INSTANCING\n twp = instanceMatrix * twp;\n#endif\n vTpW = (modelMatrix * twp).xyz; }\n';
    const TP_FP = 'uniform sampler2D uTpMap, uTpNrm;\nuniform vec3 uTpMean;\nuniform float uTpS, uTpK, uTpDetail, uTpSat;\nvarying vec3 vTpW;\nvarying vec3 vTpN;\n' +
        'vec3 tpWeights(vec3 n) { vec3 b = pow(abs(n), vec3(4.0)); return b / (b.x + b.y + b.z + 1e-4); }\n';
    const TP_FM = '#include <map_fragment>\n{ vec3 tpb = tpWeights(normalize(vTpN));\n vec3 tpA = texture2D(uTpMap, vTpW.zy * uTpS).rgb * tpb.x + texture2D(uTpMap, vTpW.xz * uTpS).rgb * tpb.y + texture2D(uTpMap, vTpW.xy * uTpS).rgb * tpb.z;\n' +
        ' vec3 ratio = clamp(tpA / uTpMean, vec3(0.2), vec3(3.0));\n diffuseColor.rgb *= mix(ratio, pow(ratio, vec3(0.6)), uTpDetail); }\n';
    const TP_FN = '#include <normal_fragment_maps>\n{ vec3 wn = normalize(vTpN), tpb = tpWeights(wn);\n' +
        ' vec4 sx = texture2D(uTpNrm, vTpW.zy * uTpS), sy = texture2D(uTpNrm, vTpW.xz * uTpS), sz = texture2D(uTpNrm, vTpW.xy * uTpS);\n' +
        ' vec3 tx = vec3((sx.xy * 2.0 - 1.0) * uTpK, 1.0), ty = vec3((sy.xy * 2.0 - 1.0) * uTpK, 1.0), tz = vec3((sz.xy * 2.0 - 1.0) * uTpK, 1.0);\n' +
        ' tx = vec3(tx.xy + wn.zy, abs(tx.z) * wn.x); ty = vec3(ty.xy + wn.xz, abs(ty.z) * wn.y); tz = vec3(tz.xy + wn.xy, abs(tz.z) * wn.z);\n' +
        ' vec3 wnn = normalize(tx.zyx * tpb.x + ty.xzy * tpb.y + tz.xyz * tpb.z);\n normal = normalize((viewMatrix * vec4(wnn, 0.0)).xyz);\n' +
        ' roughnessFactor = clamp(mix(roughnessFactor, sx.b * tpb.x + sy.b * tpb.y + sz.b * tpb.z, 0.7), 0.05, 1.0); }\n';
    const TP_FC = '#ifdef USE_COLOR\n diffuseColor.rgb *= mix(vec3(dot(vColor.rgb, vec3(0.3, 0.59, 0.11))), vColor.rgb, uTpSat);\n#endif\n';
    AD.triplanar = function (T, mat, spec, handles) {
        const mean = spec.mean || TP_MEANS[spec.surface] || [0.4, 0.4, 0.4];
        const alb = AD.surfaceTex(T, spec.surface + '.webp', { srgb: true, repeat: true, aniso: 8 });
        const nrm = AD.surfaceTex(T, spec.surface + '-n.webp', { srgb: false, repeat: true, aniso: 8 });
        for (const h of [alb, nrm]) if (handles) handles.push({ dispose() { if (h.tex) h.release(h.tex); } });
        if (!alb.tex || !nrm.tex) return mat;
        const uni = { uTpMap: { value: alb.tex }, uTpNrm: { value: nrm.tex }, uTpMean: { value: mean }, uTpS: { value: 1 / (spec.metres || 8) }, uTpK: { value: spec.k === undefined ? 0.9 : spec.k }, uTpDetail: { value: spec.mode === 'detail' ? 1 : 0 }, uTpSat: { value: spec.sat === undefined ? 1 : spec.sat } };
        mat.onBeforeCompile = shader => {
            Object.assign(shader.uniforms, uni);
            shader.vertexShader = TP_VP + shader.vertexShader.replace('#include <beginnormal_vertex>', TP_VN).replace('#include <project_vertex>', TP_VW);
            shader.fragmentShader = TP_FP + shader.fragmentShader.replace('#include <map_fragment>', TP_FM).replace('#include <color_fragment>', TP_FC).replace('#include <normal_fragment_maps>', TP_FN);
        };
        mat.customProgramCacheKey = () => 'agdrift-triplanar';
        return mat;
    };

    /* Wind sway and crowd hop for the kit materials (used by the prop streamer). */
    function swayed(wind, windAmp, mat, strength) {
        const atmos = AD.atmos;
        mat.onBeforeCompile = shader => {
            shader.uniforms.uWind = wind; shader.uniforms.uWindAmp = windAmp;
            if (atmos) shader.uniforms.uAtT = atmos.uniforms.uAtT;
            shader.vertexShader = 'uniform float uWind, uWindAmp;\n' + (atmos ? 'uniform float uAtT;\n' + atmos.gustGlsl + '\n' : '') + shader.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\n#ifdef USE_INSTANCING\n float ph = instanceMatrix[3].x * 0.13 + instanceMatrix[3].z * 0.17;\n vec2 gp = instanceMatrix[3].xz;\n#else\n float ph = 0.0;\n vec2 gp = vec2(0.0);\n#endif\n' +
                ' float sw = transformed.y * transformed.y * ' + strength.toFixed(5) + ' * uWindAmp;\n transformed.x += sin(uWind * 1.7 + ph) * sw; transformed.z += cos(uWind * 1.3 + ph * 1.3) * sw * 0.7;' +
                (atmos ? '\n float gw = adGust(gp, uAtT) * sw * 2.2; transformed.x += gw * 0.83; transformed.z += gw * 0.56;' : ''));
        };
        mat.customProgramCacheKey = () => 'agdrift-sway-' + strength;
    }

    function cheered(wind, mat, isArms) {
        mat.onBeforeCompile = shader => {
            shader.uniforms.uWind = wind;
            shader.vertexShader = 'uniform float uWind;\n' + shader.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\n#ifdef USE_INSTANCING\n float iph = instanceMatrix[3].x * 0.19 + instanceMatrix[3].z * 0.23;\n#else\n float iph = 0.0;\n#endif\n' +
                ' float cph = sin(transformed.z * 1.45) * 2.1 + cos(transformed.x * 1.6) * 1.8 + iph;\n' +
                ' float ola = max(0.0, sin(uWind * 4.2 - transformed.z * 0.35 + iph));\n' +
                ' float hop = abs(sin(uWind * 5.8 + cph)) * 0.14 + ola * 0.25;\n' +
                ' transformed.y += hop;\n' +
                ' transformed.z += sin(uWind * 5.1 + cph * 1.3) * (0.08 + ola * 0.07);\n' +
                ' transformed.x += cos(uWind * 4.5 + cph) * 0.05;\n' +
                (isArms ? ' transformed.y += sin(uWind * 10.6 + cph * 2.1) * 0.11;\n transformed.z += cos(uWind * 9.8 + cph * 1.7) * 0.14;\n transformed.x += sin(uWind * 8.6 + cph * 1.4) * 0.08;\n' : ''));
        };
        mat.customProgramCacheKey = () => 'agdrift-cheer-' + (isArms ? 'a' : 'b');
    }
    FOLIAGE.shaders = { swayed: swayed, cheered: cheered };
})();

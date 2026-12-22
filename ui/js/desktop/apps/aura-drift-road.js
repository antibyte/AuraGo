/* Aura Drift - 3D road: ribbon, surface zones, tile textures, kerbs, shoulders, barriers, start line.
 *
 * Pure part (node): AD.roadRibbon. The rest needs THREE. Photographic detail layers: aura-drift-ground.js. The surface under each half of every segment
 * comes from AD.surfaceAt(track, s, +-1), so what you see is what the physics uses. The barrier sits on
 * the corridor edge (hw+0.05) where resolveWall stops the car (decision D8). Sim metres map to
 * three x,z with y up; the road lies at y=0. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const W = AD.world;
    const clamp = AD.clamp;
    const lerp = (a, b, t) => a + (b - a) * t;
    const sstep = W.sstep;
    const TILE_V = 18;

    /* ---- ribbon (pure) --------------------------------------------------------------------------- */
    /* Two columns (left/right edge at halfWidth+grow), one ring per sample plus a closing ring that
       coincides with ring 0; v runs 0..V where V is an integer so a texture seam closes. */
    AD.roadRibbon = function (track, grow, vPeriod) {
        const S = track.samples, N = S.length, V = Math.max(1, Math.round(track.length / (vPeriod || TILE_V)));
        const positions = new Float32Array((N + 1) * 2 * 3), uvs = new Float32Array((N + 1) * 2 * 2);
        const indices = new Uint32Array(N * 6);
        for (let k = 0; k <= N; k++) {
            const s = S[k % N], v = k === N ? V : s.s / track.length * V, y = s.z || 0;
            for (let c = 0; c < 2; c++) {
                const side = c === 0 ? -1 : 1, off = side * (s.halfWidth + (grow || 0)), o = k * 2 + c;
                positions[o * 3] = s.x + s.nx * off; positions[o * 3 + 1] = y; positions[o * 3 + 2] = s.y + s.ny * off;
                uvs[o * 2] = c; uvs[o * 2 + 1] = v;
            }
            if (k < N) {
                const a = k * 2, b = a + 1, c2 = a + 2, d = a + 3, i = k * 6;
                indices[i] = a; indices[i + 1] = c2; indices[i + 2] = b; indices[i + 3] = b; indices[i + 4] = c2; indices[i + 5] = d;
            }
        }
        return { positions: positions, uvs: uvs, indices: indices, vTotal: V };
    };

    function ringTable(track) {
        const S = track.samples, N = S.length, R = { N: N, L: track.length, x: [], y: [], slope: [], z: [], nx: [], nz: [], tx: [], tz: [], hw: [], s: [] };
        for (let k = 0; k <= N; k++) {
            const s = S[k % N];
            R.x.push(s.x); R.y.push(s.z || 0); R.slope.push(s.slope || 0); R.z.push(s.y);
            R.nx.push(s.nx); R.nz.push(s.ny); R.tx.push(s.tx); R.tz.push(s.ty);
            R.hw.push(s.halfWidth); R.s.push(k === N ? track.length : s.s);
        }
        return R;
    }
    function ringAt(R, sv) {
        let lo = 0, hi = R.N;
        while (lo < hi - 1) { const m = (lo + hi) >> 1; if (R.s[m] <= sv) lo = m; else hi = m; }
        const t = clamp((sv - R.s[lo]) / ((R.s[lo + 1] - R.s[lo]) || 1), 0, 1), k = lo;
        return {
            k: k, x: lerp(R.x[k], R.x[k + 1], t), y: lerp(R.y[k], R.y[k + 1], t), slope: lerp(R.slope[k], R.slope[k + 1], t),
            z: lerp(R.z[k], R.z[k + 1], t), nx: lerp(R.nx[k], R.nx[k + 1], t), nz: lerp(R.nz[k], R.nz[k + 1], t),
            tx: lerp(R.tx[k], R.tx[k + 1], t), tz: lerp(R.tz[k], R.tz[k + 1], t), hw: lerp(R.hw[k], R.hw[k + 1], t)
        };
    }

    /* ---- geometry helpers ------------------------------------------------------------------------ */
    function makeGeo(T, o) {
        const g = new T.BufferGeometry();
        g.setAttribute('position', new T.BufferAttribute(new Float32Array(o.pos), 3));
        if (o.col) g.setAttribute('color', new T.BufferAttribute(new Float32Array(o.col), 3));
        if (o.uv) g.setAttribute('uv', new T.BufferAttribute(new Float32Array(o.uv), 2));
        const big = o.pos.length / 3 > 65535;
        g.setIndex(new T.BufferAttribute(big ? new Uint32Array(o.idx) : new Uint16Array(o.idx), 1));
        if (o.normals) g.computeVertexNormals();
        g.computeBoundingSphere();
        return g;
    }
    function bag() { return { pos: [], col: [], uv: [], idx: [], n: 0 }; }
    function vert(b, x, y, z, c, u, v) {
        b.pos.push(x, y, z); b.col.push(c[0], c[1], c[2]); b.uv.push(u, v);
        return b.n++;
    }
    function quad(b, a, bb, c, d) { b.idx.push(a, bb, c, a, c, d); }

    /* ---- textures ---------------------------------------------------------------------------------- */
    const NB = 512; /* design size of the macro canvas; the canvas itself is 1024 on high */
    let N = NB;
    function canvas(n, h) { const c = document.createElement('canvas'); c.width = n; c.height = h || n; return c; }
    function texFrom(T, c, srgb, repeatU) {
        const t = new T.CanvasTexture(c);
        if (srgb) t.colorSpace = T.SRGBColorSpace;
        t.wrapS = repeatU ? T.RepeatWrapping : T.ClampToEdgeWrapping;
        t.wrapT = T.RepeatWrapping;
        t.anisotropy = 8;
        return t;
    }
    const cov = (d, half, px) => clamp((half - d) * px + 0.5, 0, 1);

    /* One factory per surface. A pixel function gets u (across 0..1), v (along 0..1 tile), the tile
       noise and writes o.r/g/b (0..255) and o.k (roughness 0..1). */
    function surfaceFactory(kind, p) {
        const base = p.base;
        const lanes = (u, a, b, w) => Math.max(Math.exp(-Math.pow((u - a) / w, 2)), Math.exp(-Math.pow((u - b) / w, 2)));
        const paintLines = (o, u, v, lo) => {
            if (!p.lines) return;
            const wear = .36 + .64 * sstep(.26, .48, lo);
            const edge = Math.min(u, 1 - u), side = cov(Math.abs(edge - .084), .006, N);
            let c = side;
            if (edge < .104) {
                const shade = .66 + .34 * sstep(.069, .103, edge);
                o.r *= shade; o.g *= shade; o.b *= shade;
                const tic = (v * 8 + .5) % 1;
                if (tic < .24) c = Math.max(c, cov(Math.abs(edge - .103), .0045, N) * .83);
            }
            const fv = (v * p.dashes) % 1, inDash = Math.min(fv, 0.34 - fv);
            c = Math.max(c, cov(Math.abs(u - 0.5), 0.0055, N) * clamp(inDash * N / p.dashes + 0.5, 0, 1));
            c *= wear * p.lineStrength;
            if (c <= 0) return;
            o.r = lerp(o.r, p.line[0], c); o.g = lerp(o.g, p.line[1], c); o.b = lerp(o.b, p.line[2], c);
            o.k = lerp(o.k, 0.52, c);
        };
        switch (kind) {
            case 'wet': return (u, v, lo, hi, o) => {
                const wheel = lanes(u, 0.27, 0.73, 0.07);
                const m = 0.86 + 0.24 * (lo - 0.5) + 0.3 * (hi - 0.5) - 0.1 * wheel;
                o.r = base[0] * m; o.g = base[1] * m; o.b = base[2] * m;
                o.k = 0.82 + 0.2 * (hi - 0.5) - 0.2 * wheel;
                paintLines(o, u, v, lo);
            };
            case 'gravel': return (u, v, lo, hi, o) => {
                const rut = lanes(u, 0.3, 0.7, 0.05), pebble = 0.6 + 0.8 * hi;
                const m = pebble * (0.9 + 0.3 * (lo - 0.5)) * (1 - 0.18 * rut);
                const warm = 0.9 + 0.2 * lo;
                o.r = base[0] * m * warm; o.g = base[1] * m; o.b = base[2] * m * (2 - warm);
                o.k = 0.95 - 0.1 * (hi > 0.8 ? 1 : 0);
            };
            case 'sand': return (u, v, lo, hi, o) => {
                const rip = 0.06 * Math.sin((v * 26 + lo * 3.2) * 6.283), rut = lanes(u, 0.3, 0.7, 0.05);
                const m = 0.95 + rip + 0.1 * (hi - 0.5) + 0.12 * (lo - 0.5) - 0.12 * rut;
                o.r = base[0] * m; o.g = base[1] * m; o.b = base[2] * m * (1 - 0.06 * rut);
                o.k = 0.97 - 0.2 * rut;
            };
            case 'mud': return (u, v, lo, hi, o) => {
                const rut = lanes(u, 0.3, 0.7, 0.055), pud = sstep(0.56, 0.66, lo) * 0.8 + rut * 0.6;
                const m = (0.92 + 0.4 * (lo - 0.5) + 0.26 * (hi - 0.5)) * (1 - 0.28 * clamp(pud, 0, 1));
                o.r = base[0] * m; o.g = base[1] * m; o.b = base[2] * m * (1 + 0.2 * clamp(pud, 0, 1));
                o.k = lerp(0.78, 0.07, clamp(pud, 0, 1));
            };
            case 'snow': return (u, v, lo, hi, o) => {
                const track = lanes(u, 0.3, 0.7, 0.05), shade = sstep(0.34, 0.5, lo);
                let m = 0.97 + 0.05 * (hi - 0.5) - 0.11 * track;
                const blue = (1 - shade) * 0.1;
                if (hi > 0.93) m += 0.1;
                o.r = base[0] * m * (1 - blue * 1.2); o.g = base[1] * m * (1 - blue * 0.5); o.b = Math.min(255, base[2] * m);
                o.k = hi > 0.93 ? 0.3 : 0.62 - 0.12 * track;
            };
            case 'ice': return (u, v, lo, hi, o) => {
                const crack = p.crack ? p.crack[(Math.floor(v * N) % N) * N + Math.floor(u * N)] : 0;
                const m = 0.88 + 0.5 * (lo - 0.5) + 0.12 * (hi - 0.5) + (crack < -0.2 ? 0.45 : 0);
                o.r = base[0] * m * 0.92; o.g = base[1] * m; o.b = Math.min(255, base[2] * m * 1.04);
                o.k = 0.1 + 0.16 * hi + (crack < -0.2 ? 0.35 : 0);
            };
            case 'salt': return (u, v, lo, hi, o) => {
                const crack = p.crack ? p.crack[(Math.floor(v * N) % N) * N + Math.floor(u * N)] : 0;
                const wheel = lanes(u, 0.27, 0.73, 0.07);
                const m = 0.95 + 0.12 * (lo - 0.5) + 0.1 * (hi - 0.5) + crack * 0.6 - 0.06 * wheel;
                o.r = base[0] * m; o.g = base[1] * m * 0.99; o.b = base[2] * m * (0.97 + 0.03 * lo);
                o.k = 0.62 + 0.2 * (hi - 0.5) + (crack < -0.2 ? 0.25 : 0) - 0.15 * wheel;
                paintLines(o, u, v, lo);
            };
            default: return (u, v, lo, hi, o) => { /* asphalt */
                const wheel = lanes(u, 0.27, 0.73, 0.075);
                let m = 0.94 + 0.34 * (lo - 0.5) + 0.42 * (hi - 0.5) - 0.2 * wheel + 0.05 * Math.exp(-Math.pow((u - 0.5) / 0.09, 2));
                if (hi > 0.82) m += 0.12 + 0.5 * (hi - 0.82);
                else if (hi < 0.14) m -= 0.1;
                o.r = base[0] * m; o.g = base[1] * m; o.b = base[2] * m * (1 + 0.03 * (lo - 0.5));
                o.k = 0.9 + 0.16 * (hi - 0.5) - 0.22 * wheel;
                paintLines(o, u, v, lo);
            };
        }
    }

    /* Cracks, patches and tar seams drawn over the pixel pass; the same shapes go on albedo, rough and bump canvases. */
    function overlay(g, mode, seed, p) {
        const r = AD.rng(seed), rd = a => Math.floor(r() * a);
        const a = mode === 'a', b = mode === 'b';
        g.save(); g.scale(N / NB, N / NB);
        /* Rubbed rubber: two broken wheel tracks on each side. All three maps use the same
           seed and strokes, so a polished patch has the right response in wet weather. */
        if (p.lines) {
            g.lineCap = 'round';
            for (const centre of [.29, .71]) for (const side of [-1, 1]) {
                for (let k = 0; k < 32; k++) {
                    const x = NB * (centre + side * .058) + (r() - .5) * 18;
                    const y = 3 + rd(NB - 90), end = Math.min(NB - 2, y + 22 + rd(260));
                    const weight = .04 + .075 * r();
                    g.globalAlpha = weight;
                    g.strokeStyle = a ? '#080b11' : b ? '#686868' : '#373737';
                    g.lineWidth = .55 + 1.7 * r();
                    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + 4, (y + end) / 2, x - 1, end); g.stroke();
                }
            }
            g.globalAlpha = 1;
        }
        for (let i = 0; i < p.patches; i++) {
            const x = 20 + rd(NB - 100), y = 20 + rd(NB - 60), w = 22 + rd(56), h = 12 + rd(30);
            const dark = r() < 0.6;
            g.fillStyle = a ? (dark ? 'rgba(0,0,0,0.055)' : 'rgba(255,255,255,0.03)') : b ? 'rgba(155,155,155,0.22)' : 'rgba(215,215,215,0.9)';
            g.fillRect(x, y, w, h);
            g.strokeStyle = a ? 'rgba(0,0,0,0.1)' : b ? 'rgb(40,40,40)' : 'rgb(255,255,255)';
            g.lineWidth = 0.7;
            g.strokeRect(x + 0.5, y + 0.5, w, h);
        }
        g.lineCap = 'round';
        for (let i = 0; i < p.seams; i++) {
            const y = 30 + rd(NB - 60);
            g.strokeStyle = a ? 'rgba(8,8,10,0.3)' : b ? 'rgb(25,25,25)' : 'rgb(255,255,255)';
            g.lineWidth = 1;
            g.beginPath(); g.moveTo(0, y);
            for (let x = 0; x <= NB; x += 32) g.lineTo(x, y + (r() - 0.5) * 3);
            g.stroke();
        }
        for (let i = 0; i < p.cracks; i++) {
            let x = 30 + rd(NB - 60), y = 30 + rd(NB - 60), ang = r() * 6.283;
            const len = 3 + rd(7);
            g.strokeStyle = a ? 'rgba(6,6,8,0.34)' : b ? 'rgb(18,18,18)' : 'rgb(255,255,255)';
            g.lineWidth = 0.4 + r() * 0.45;
            g.beginPath(); g.moveTo(x, y);
            for (let s = 0; s < len; s++) {
                ang += (r() - 0.5) * 1.1;
                x += Math.cos(ang) * 3.5; y += Math.sin(ang) * 3.5;
                g.lineTo(x, y);
                if (r() < 0.12) { g.moveTo(x, y); const bx = x + Math.cos(ang + 1) * 8, by = y + Math.sin(ang + 1) * 8; g.lineTo(bx, by); g.moveTo(x, y); }
            }
            g.stroke();
        }
        g.restore();
    }

    function makeSurfaceTexture(T, kind, biome, look, lines, dashes, size) {
        N = size || NB;
        const tn = W.tileNoise(), tq = (i, j) => ((j * NB / N) | 0) * NB + ((i * NB / N) | 0);
        const roadRgb = W.hexRgb(biome.road), lineRgb = W.hexRgb(biome.line);
        const tint = (c, k) => c.map(v => clamp(v * k, 0, 255));
        const p = { dashes: dashes, lines: lines, line: lineRgb, lineStrength: 1, patches: 0, seams: 0, cracks: 0 };
        const nk = (look.night ? 1.25 : 1) * (look.roadLift || 1);
        /* By day the road is a neutral mid grey like real asphalt, whatever tint the biome colour has; at night the biome colour stays. */
        const dayGrey = c => { if (look.night) return c; const g = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) * 1.55; return c.map((v, i) => clamp(v * 0.3 + (g * [1.02, 1, 0.97][i]) * 0.7, 0, 255)); };
        if (kind === 'asphalt') { p.base = dayGrey(tint(roadRgb, 2.1 * nk)); p.patches = 6; p.seams = 2; p.cracks = 44; }
        else if (kind === 'wet') { p.base = tint(roadRgb, 1.35 * nk); p.patches = 4; p.seams = 2; p.cracks = 24; }
        else if (kind === 'gravel') p.base = [150, 141, 128];
        else if (kind === 'sand') p.base = [226, 190, 128];
        else if (kind === 'mud') p.base = [92, 70, 50];
        else if (kind === 'snow') p.base = [242, 247, 253];
        else if (kind === 'ice') { p.base = [158, 208, 238]; p.crack = W.voronoi(N, 9, 31); }
        else if (kind === 'salt') { p.base = tint(roadRgb, 1.1); p.crack = W.voronoi(N, 46, 5); p.patches = 2; p.cracks = 6; }
        else p.base = tint(roadRgb, 1.4);
        const fn = surfaceFactory(kind, p);
        const ca = canvas(N), cr = canvas(N), cb = canvas(N), ga = ca.getContext('2d'), gr = cr.getContext('2d'), gb = cb.getContext('2d');
        const ia = ga.createImageData(N, N), ir = gr.createImageData(N, N), ib = gb.createImageData(N, N), da = ia.data, dr = ir.data, db = ib.data, o = { r: 0, g: 0, b: 0, k: 0 };
        /* Macro layer only: lines, wheel tracks, patches, seams. The aggregate comes from the photographic
           detail layer in world space, so the high frequency noise stays soft here. */
        for (let j = 0; j < N; j++) {
            for (let i = 0; i < N; i++) {
                const q = j * N + i, tk = tq(i, j);
                fn(i / N, j / N, tn.lo[tk], 0.5 + (tn.hi[tk] - 0.5) * 0.35, o);
                da[q * 4] = o.r; da[q * 4 + 1] = o.g; da[q * 4 + 2] = o.b; da[q * 4 + 3] = 255;
                const k = clamp(o.k, 0, 1) * 255;
                dr[q * 4] = dr[q * 4 + 1] = dr[q * 4 + 2] = k; dr[q * 4 + 3] = 255;
                const bh = clamp(0.45 + (tn.hi[tk] - 0.5) * 0.3 + (o.k - 0.5) * 0.3, 0, 1) * 255;
                db[q * 4] = db[q * 4 + 1] = db[q * 4 + 2] = bh; db[q * 4 + 3] = 255;
            }
        }
        ga.putImageData(ia, 0, 0); gr.putImageData(ir, 0, 0); gb.putImageData(ib, 0, 0);
        if (p.patches || p.cracks) {
            const seed = AD.hashString(biome.road + kind);
            overlay(ga, 'a', seed, p);
            overlay(gr, 'r', seed, p);
            overlay(gb, 'b', seed, p);
        }
        const out = { map: texFrom(T, ca, true, false), rough: texFrom(T, cr, false, false), bump: texFrom(T, cb, false, false) };
        N = NB;
        return out;
    }

    /* Small wall textures: concrete panels with a paint band, a tyre stack. */
    function concreteTexture(T, base, band) {
        const c = canvas(1024), g = c.getContext('2d'), r = AD.rng(77);
        g.scale(4, 4);
        g.fillStyle = base; g.fillRect(0, 0, 256, 256);
        /* the grain and the pores come from the photographic layer; stains and joints stay painted */
        for (let i = 0; i < 9; i++) { g.fillStyle = 'rgba(30,24,16,0.10)'; g.fillRect(r() * 256, 0, 2 + r() * 8, 256 * r()); }
        g.fillStyle = band; g.fillRect(0, 100, 256, 34);
        g.fillStyle = 'rgba(255,255,255,0.85)'; g.fillRect(0, 98, 256, 3); g.fillRect(0, 133, 256, 3);
        g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(0, 0, 3, 256); g.fillRect(253, 0, 3, 256);
        return texFrom(T, c, true, true);
    }
    function tyreTexture(T) {
        const c = canvas(256), g = c.getContext('2d'), r = AD.rng(91);
        g.fillStyle = '#151619'; g.fillRect(0, 0, 256, 256);
        /* Three stacked tyre courses with moulded tread ribs and alternating rally paint blocks. */
        const rows = 3, rh = 256 / rows;
        for (let row = 0; row < rows; row++) {
            const y0 = row * rh;
            for (let col = 0; col < 4; col++) {
                const x0 = col * 64, painted = ((col + row) & 1) === 0 && r() < 0.72;
                const red = (Math.floor((col + row) / 2) & 1) === 0;
                const gr = g.createLinearGradient(0, y0, 0, y0 + rh);
                if (painted) {
                    const c1 = red ? '#cf3428' : '#ecebe4', c2 = red ? '#93211a' : '#b7b5ad';
                    gr.addColorStop(0, c2); gr.addColorStop(0.45, c1); gr.addColorStop(1, c2);
                } else {
                    gr.addColorStop(0, '#0f1013'); gr.addColorStop(0.5, '#2b2d33'); gr.addColorStop(1, '#0c0d10');
                }
                g.fillStyle = gr; g.fillRect(x0 + 2, y0 + 4, 60, rh - 8);
                g.fillStyle = 'rgba(0,0,0,0.42)';
                for (let tx = x0 + 8; tx < x0 + 58; tx += 10) g.fillRect(tx, y0 + 10, 4, rh - 20);
                g.fillStyle = 'rgba(255,255,255,0.08)';
                g.fillRect(x0 + 3, y0 + 6, 58, 4);
            }
            g.fillStyle = '#070709'; g.fillRect(0, y0, 256, 4);
        }
        return texFrom(T, c, true, true);
    }
    function checkerTexture(T, cols) {
        const c = canvas(cols * 8, 16), g = c.getContext('2d');
        for (let j = 0; j < 2; j++) for (let i = 0; i < cols; i++) {
            g.fillStyle = (i + j) & 1 ? '#f7f5ee' : '#16161a';
            g.fillRect(i * 8, j * 8, 8, 8);
        }
        const t = new T.CanvasTexture(c);
        t.colorSpace = T.SRGBColorSpace; t.magFilter = T.NearestFilter; t.anisotropy = 8;
        return t;
    }

    /* ---- barrier styles --------------------------------------------------------------------------- */
    const STYLE = { alpine: 'armco', industry: 'hazard', forest: 'tyres', metro: 'concrete', harbour: 'concrete', glacier: 'snow', salt: 'rope', desert: 'rock' };
    const P = (l, y, u) => ({ l: l, y: y, u: u || 0 });
    const PROFILES = {
        armco: [P(0, 0.30), P(-0.09, 0.38), P(0, 0.46), P(-0.09, 0.55), P(0, 0.64), P(-0.09, 0.73), P(0, 0.82), P(-0.04, 0.92)],
        concrete: [P(-0.38, 0, 0), P(-0.31, 0.1, 0.09), P(-0.17, 0.42, 0.38), P(-0.12, 0.88, 0.8), P(-0.12, 1.1, 1), P(0.12, 1.1, 1), P(0.12, 0, 0)],
        tyres: [P(-0.34, 0, 0), P(-0.42, 0.32, 0.3), P(-0.36, 0.62, 0.62), P(-0.40, 0.92, 0.9), P(-0.22, 1.12, 1), P(0.14, 1.12, 1), P(0.32, 0.82, 0.72), P(0.32, 0, 0)],
        snow: [P(-0.95, 0), P(-0.62, 0.38), P(-0.3, 0.68), P(0.1, 0.82), P(0.55, 0.62), P(1.1, 0)],
        rock: [P(0.26, 0, 0), P(0.16, 0.24, 0.25), P(0.28, 0.74, 0.72), P(0.5, 0.98, 0.96), P(0.92, 0.98, 1), P(1.2, 0.64, 0.65), P(1.4, 0, 0)]
    };
    PROFILES.hazard = PROFILES.armco;

    function buildWalls(T, R, biomeId, biome, look, own, q) {
        const style = STYLE[biomeId] || 'armco', prof = PROFILES[style] || PROFILES.armco;
        const b = bag(), Nn = R.N, tint = W.hexLin;
        const accent = W.hexLin(biome.accent), rr = AD.rng(AD.hashString(biomeId + '/wall'));
        const jag = new Float32Array(Nn + 1), hv = new Float32Array(Nn + 1);
        for (let k = 0; k <= Nn; k++) {
            const kk = k % Nn;
            jag[k] = rr(); hv[k] = style === 'snow' ? 0.84 + 0.48 * W.noise2(kk / 9, 3.3) : (style === 'rock' ? 0.88 + 0.24 * W.noise2(kk / 7, 1.9) : 1);
        }
        hv[Nn] = hv[0]; jag[Nn] = jag[0];
        const lin = { silver: tint('#b4c0ce'), silver2: tint('#8d99a8'), yellow: tint('#f2b51a'), black: tint('#1c1c1e'), white: tint('#f4f4f6'), red: tint('#e0392e') };
        const rock = [tint('#d49056'), tint('#bc7642'), tint('#dfb078'), tint('#a46238')];
        const tiles = Math.max(1, Math.round(R.L / 4));
        const col = [1, 1, 1];
        function colour(k, pi, y) {
            const kk = k % Nn;
            switch (style) {
                case 'armco': { const c = (Math.floor(k / 2) & 1) ? lin.silver : lin.silver2; return c; }
                case 'hazard': return (Math.floor(k / 1) % 2) ? lin.yellow : lin.black;
                case 'snow': { const t = clamp(y / 0.8, 0, 1); col[0] = lerp(0.58, 0.93, t); col[1] = lerp(0.68, 0.97, t); col[2] = lerp(0.85, 1, t); return col; }
                case 'rock': { const c = rock[(Math.floor(kk / 4) + pi) % 4], t = 0.72 + 0.28 * clamp(y / 1.0, 0, 1); col[0] = c[0] * t; col[1] = c[1] * t; col[2] = c[2] * t; return col; }
                default: return [1, 1, 1];
            }
        }
        for (let side = -1; side <= 1; side += 2) {
            const base = b.n;
            for (let k = 0; k <= Nn; k++) {
                const kk = k % Nn, edge = R.hw[k] + 0.05, ry = R.y[k];
                for (let pi = 0; pi < prof.length; pi++) {
                    const pt = prof[pi];
                    let lat = edge + pt.l, y = pt.y * hv[k];
                    if (style === 'rock' && pi > 0 && pi < prof.length - 1) {
                        lat += (W.noise2(kk / 5, pi * 2.1) - 0.5) * 0.28;
                        y *= 0.92 + 0.16 * W.noise2(kk / 4 + 9, pi * 1.3);
                    }
                    if (style === 'snow') lat += (W.noise2(kk / 6, pi * 1.7) - 0.5) * 0.42 * (pi > 0 && pi < prof.length - 1 ? 1 : 0);
                    const c = colour(k, pi, y);
                    vert(b, R.x[k] + R.nx[k] * side * lat, ry + y, R.z[k] + R.nz[k] * side * lat, c, R.s[k] / R.L * tiles, pt.u);
                }
            }
            const P2 = prof.length;
            for (let k = 0; k < Nn; k++) for (let pi = 0; pi < P2 - 1; pi++) {
                const a = base + k * P2 + pi, a2 = base + (k + 1) * P2 + pi;
                quad(b, a, a2, a2 + 1, a + 1);
            }
        }
        const geo = own(makeGeo(T, { pos: b.pos, col: b.col, uv: b.uv, idx: b.idx, normals: true }));
        let mat, tex = null;
        const details = [], rich = !!(q && q.casters >= 2);
        if (style === 'concrete') {
            tex = own(concreteTexture(T, biomeId === 'harbour' ? '#7d8794' : '#8e8d93', '#' + new T.Color().setRGB(accent[0], accent[1], accent[2]).getHexString()));
            mat = new T.MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0, side: T.DoubleSide });
            details.push(AD.groundDetail(T, mat, { name: 'cliff', bi: true, metres: 2.2, normals: rich, chroma: 0.25, normal: 0.8, fade: [22, 80] }));
        } else if (style === 'tyres') {
            tex = own(tyreTexture(T));
            mat = new T.MeshStandardMaterial({ map: tex, roughness: 0.9, metalness: 0, side: T.DoubleSide });
        } else if (style === 'armco' || style === 'hazard') {
            /* galvanised steel: mostly metal, a little brushed, lit by the scene environment */
            mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.85, envMapIntensity: 1.2, side: T.DoubleSide });
        } else if (style === 'rock') {
            mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: T.DoubleSide });
            details.push(AD.groundDetail(T, mat, { name: 'sandstone', bi: true, metres: 3.2, normals: rich, chroma: 0.6, normal: 1, fade: [26, 100] }));
        } else if (style === 'snow') {
            mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: T.DoubleSide });
        } else mat = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: T.DoubleSide });
        own(mat);
        for (const d of details) own(d);
        const mesh = new T.Mesh(geo, mat);
        mesh.castShadow = true; mesh.receiveShadow = true; mesh.name = 'barrier-' + style;
        const out = [mesh];
        const dummy = new T.Object3D();
        function posts(step, geoP, matP, h, color) {
            const per = Math.ceil(Nn / step), im = new T.InstancedMesh(geoP, matP, per * 2);
            let n = 0;
            for (let side = -1; side <= 1; side += 2) for (let k = 0; k < Nn; k += step) {
                const lat = R.hw[k] + 0.08;
                dummy.position.set(R.x[k] + R.nx[k] * side * lat, R.y[k] + h / 2, R.z[k] + R.nz[k] * side * lat);
                dummy.rotation.set(0, Math.atan2(-R.tz[k], R.tx[k]), 0);
                dummy.updateMatrix();
                im.setMatrixAt(n, dummy.matrix);
                if (color) im.setColorAt(n, color(n, k));
                n++;
            }
            im.count = n; im.instanceMatrix.needsUpdate = true;
            if (im.instanceColor) im.instanceColor.needsUpdate = true;
            im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false;
            return im;
        }
        if (style === 'armco' || style === 'hazard') {
            const g = own(new T.BoxGeometry(0.12, 1.0, 0.12)), m = own(new T.MeshStandardMaterial({ color: style === 'hazard' ? 0x2a2a2d : 0x8d949c, roughness: 0.5, metalness: 0.6 }));
            out.push(posts(1, g, m, 1.0));
            const rg = own(new T.BoxGeometry(0.14, 0.12, 0.14)), rm = own(new T.MeshStandardMaterial({ color: 0xffa82a, emissive: 0xff7a12, emissiveIntensity: style === 'hazard' ? 1.4 : 0.7, roughness: 0.3 }));
            out.push(posts(3, rg, rm, 1.95));
        }
        if (style === 'tyres') {
            const g = own(new T.CylinderGeometry(0.08, 0.09, 1.25, 6)), m = own(new T.MeshStandardMaterial({ color: 0x3b2c1e, roughness: 0.88 }));
            out.push(posts(3, g, m, 1.25));
        }
        if (style === 'snow') {
            const g = own(new T.CylinderGeometry(0.04, 0.04, 1.45, 6)), m = own(new T.MeshStandardMaterial({ color: 0x45d6ff, emissive: 0x2ec4ff, emissiveIntensity: 1.1, roughness: 0.3 }));
            out.push(posts(3, g, m, 1.45));
        }
        if (style === 'rope') {
            const g = own(new T.CylinderGeometry(0.06, 0.08, 1.05, 8)), m = own(new T.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 }));
            const cc = new T.Color();
            out.push(posts(2, g, m, 1.05, (n, k) => cc.setRGB(...((Math.floor(k / 2) & 1) ? lin.white : lin.red))));
            const tg = own(new T.CylinderGeometry(0.07, 0.07, 0.12, 8)), tm = own(new T.MeshStandardMaterial({ color: 0xffcf7a, emissive: 0xff9a3a, emissiveIntensity: 0.9 }));
            out.push(posts(2, tg, tm, 2.08));
            /* dual cables: upper safety wire + lower guide wire */
            const rb = bag(), seg = 6, rad = 0.036;
            for (const baseH of [0.88, 0.48]) for (let side = -1; side <= 1; side += 2) {
                const base = rb.n;
                for (let k = 0; k <= Nn; k++) {
                    const sag = (k & 1) ? baseH - 0.16 : baseH, c = (Math.floor(k / 2) & 1) ? lin.red : lin.white;
                    const lat = R.hw[k] + 0.08;
                    for (let a = 0; a < seg; a++) {
                        const an = a / seg * 6.283, dl = Math.cos(an) * rad, dy = Math.sin(an) * rad;
                        vert(rb, R.x[k] + R.nx[k] * side * (lat + dl), R.y[k] + sag + dy, R.z[k] + R.nz[k] * side * (lat + dl), c, 0, 0);
                    }
                }
                for (let k = 0; k < Nn; k++) for (let a = 0; a < seg; a++) {
                    const a0 = base + k * seg + a, a1 = base + k * seg + (a + 1) % seg;
                    quad(rb, a0, a1, a1 + seg, a0 + seg);
                }
            }
            const rg = own(makeGeo(T, { pos: rb.pos, col: rb.col, uv: rb.uv, idx: rb.idx, normals: true }));
            const rm = own(new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: T.DoubleSide }));
            const rmesh = new T.Mesh(rg, rm);
            rmesh.castShadow = true;
            out.push(rmesh);
        }
        if (style === 'concrete') {
            /* neon cap line along the top of the wall in the biome accent colour */
            const nb = bag();
            for (let side = -1; side <= 1; side += 2) {
                const base = nb.n;
                for (let k = 0; k <= Nn; k++) {
                    const lat = R.hw[k] - 0.1;
                    for (let r = 0; r < 2; r++) {
                        const y = R.y[k] + 1.02 + r * 0.07;
                        vert(nb, R.x[k] + R.nx[k] * side * lat, y, R.z[k] + R.nz[k] * side * lat, accent, 0, 0);
                    }
                }
                for (let k = 0; k < Nn; k++) quad(nb, base + k * 2, base + k * 2 + 1, base + k * 2 + 3, base + k * 2 + 2);
            }
            const glowK = biomeId === 'harbour' ? 1.45 : 1.9;
            const ng = own(makeGeo(T, { pos: nb.pos, col: nb.col, idx: nb.idx }));
            const nm = own(new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(glowK, glowK, glowK), toneMapped: false, side: T.DoubleSide }));
            out.push(new T.Mesh(ng, nm));
        }
        return { meshes: out, style: style, triangles: geo.index.count / 3, ready: details.map(d => d.ready()) };
    }

    /* ---- the road object ------------------------------------------------------------------------------ */
    const RUNOFF = { gravel: '#7d766a', sand: '#cdb07a', wet: '#1c2430', salt: '#e9e5da', snow: '#e6edf6', mud: '#4a3a2c', ice: '#a8cfe6', asphalt: '#33363c' };
    const LINED = { asphalt: true, wet: true, salt: true };
    /* The photographic layer under the painted macro layer, per surface kind (names of surfaces-v1). */
    const DETAIL = {
        asphalt: { name: 'asphalt', chroma: 0.35, normal: 1 }, wet: { name: 'asphalt', chroma: 0.3, normal: 0.9 },
        gravel: { name: 'gravel', metres: 2.5, chroma: 0.5, normal: 1.1 }, sand: { name: 'sand', chroma: 0.4, normal: 0.8 },
        mud: { name: 'forest', metres: 3, chroma: 0.4, normal: 0.9 }, snow: { name: 'snow', chroma: 0.3, normal: 0.6 },
        ice: { name: 'snow', metres: 6, chroma: 0.2, normal: 0.35 }, salt: { name: 'salt', chroma: 0.35, normal: 0.9 }
    };
    const WET_MAT = {
        asphalt: { a: 1, b: 0.24, coat: 0.7, dark: 0.82 }, wet: { a: 0.8, b: 0.2, coat: 0.5, dark: 0.92 }, mud: { a: 1, b: 0.5, coat: 0, dark: 0.82 },
        gravel: { a: 1, b: 0.8, coat: 0, dark: 0.8 }, sand: { a: 1, b: 0.85, coat: 0, dark: 0.82 }, snow: { a: 1, b: 0.9, coat: 0, dark: 0.97 },
        ice: { a: 1, b: 0.75, coat: 0, dark: 1 }, salt: { a: 1, b: 0.45, coat: 0.4, dark: 0.88 }
    };

    /* A single texture lookup on glossy roads. Use the same cylindrical projection as the
       sky ring, with a roughness-dependent mip level to keep its windows stable in motion. */
    function reflectHorizon(mat, horizon, wetness, reflections) {
        mat.onBeforeCompile = shader => {
            if (!reflections.enabled) return;
            Object.assign(shader.uniforms, horizon, { uRoadWet: wetness });
            shader.fragmentShader = 'uniform sampler2D uShore; uniform vec2 uRing; uniform float uShoreOpacity, uRoadWet;\n' +
                shader.fragmentShader.replace('#include <opaque_fragment>', `
                    vec3 roadV = normalize(vViewPosition);
                    vec3 roadR = inverseTransformDirection(reflect(-roadV,normal),viewMatrix);
                    vec2 shoreUv = vec2(atan(roadR.x,roadR.z) / 3.14159265,
                        (abs(roadR.y) / max(length(roadR.xz),.001) + uRing.x) * uRing.y);
                    vec4 shore = textureLod(uShore,shoreUv,1.6 + roughnessFactor * 5.);
                    float glaze = 1. - clamp(dot(roadV,normal),0.,1.);
                    outgoingLight += shore.rgb * (shore.a * uShoreOpacity * uRoadWet * glaze * glaze * glaze * .3);
                    #include <opaque_fragment>`);
        };
        mat.customProgramCacheKey = () => reflections.enabled ? 'agdrift-horizon' : 'agdrift-matte';
    }

    /* Thins out the fringe quads of a surface by world space noise so a surface change has a ragged border. */
    function fringePatch(mat) {
        mat.onBeforeCompile = shader => {
            shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFr; varying float vFr;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFr = aFr;');
            /* broad tongues, ripples and single grains: the change reads as drifted sand, gravel or snow. A
               negative aFr takes the complementary noise, so the two fringes of a border fit like puzzle pieces. */
            shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFr;')
                .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\n  {\n' +
                    '  float frN = agN(vAgW.xz * .55 + 9.) * .42 + agN(vAgW.xz * 2.1) * .36 + agN(vAgW.xz * 6.3 + 4.) * .22;\n' +
                    '  frN = clamp((frN - .5) * 1.9 + .5, .02, .98);\n  if (abs(vFr) < (vFr < 0. ? 1. - frN : frN)) discard;\n  }');
        };
    }

    AD.createRoad = function (T, track, look, q, horizon) {
        const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
        const biomeId = track.biomeId, biome = track.biome, R = ringTable(track), Nn = R.N, L = R.L, S = track.samples;
        const group = new T.Group();
        group.name = 'road';
        const owned = [];
        const own = o => { owned.push(o); return o; };
        const stats = { triangles: 0, meshes: 0, ms: 0, kerbs: 0, barrier: '' };
        /* square texels: the tile is as long as the road is wide; ~9 m dash period, dashes per tile is an integer */
        let wsum = 0;
        for (let k = 0; k < Nn; k++) wsum += R.hw[k] * 2;
        const tileLen = wsum / Nn, V = Math.max(1, Math.round(L / tileLen)), dashes = Math.max(2, Math.round(L / V / 9));
        const ringV = k => (k === Nn ? V : R.s[k] / L * V);

        /* racing line darkening and edge dirt as vertex colours on five columns */
        const COLS = [-1, -0.5, 0, 0.5, 1];
        const turn = new Float32Array(Nn);
        for (let k = 0; k < Nn; k++) { const a = S[(k - 3 + Nn) % Nn], b = S[(k + 3) % Nn]; turn[k] = a.tx * b.ty - a.ty * b.tx; }
        /* The racing line: signed curvature smoothed over ~22 m and read 6 samples ahead gives the side of the
           next corner's inside, so the rubber follows outside - apex - outside. Before tight corners the
           braking zone is darkened with skid streaks. */
        const ds = L / Nn, win = Math.max(2, Math.round(22 / ds)), look6 = 6;
        const ts = new Float32Array(Nn), ideal = new Float32Array(Nn), brake = new Float32Array(Nn);
        for (let k = 0; k < Nn; k++) { let a = 0; for (let j = -win; j <= win; j++) a += turn[(k + j + Nn * 4) % Nn]; ts[k] = a / (2 * win + 1); }
        const braking = Math.max(3, Math.round(24 / ds));
        for (let k = 0; k < Nn; k++) {
            ideal[k] = 0.62 * clamp(ts[(k + look6) % Nn] / 0.045, -1, 1);
            let ahead = 0;
            for (let j = 2; j <= braking; j += 2) ahead = Math.max(ahead, Math.abs(ts[(k + j) % Nn]));
            brake[k] = sstep(0.03, 0.07, ahead) * (1 - sstep(0.025, 0.05, Math.abs(ts[k])));
        }
        function wear(k, f) {
            const kk = k % Nn, mag = sstep(0.008, 0.05, Math.abs(ts[(kk + look6) % Nn])), fi = ideal[kk];
            const line = Math.exp(-Math.pow((f - fi) / 0.3, 2)) * (0.07 + 0.19 * mag);
            const skid = brake[kk] * Math.exp(-Math.pow((f - fi * 0.6) / 0.62, 2)) * 0.15 * (0.55 + 0.9 * W.noise2(R.s[kk] / 3, f * 5 + 2));
            const edge = 0.08 * sstep(0.7, 1, Math.abs(f));
            const n = 0.045 * (W.noise2(R.s[k] / 8, f * 2.6 + 4) - 0.5) * 2;
            return clamp(1 - line - skid - edge + n, 0.5, 1.08);
        }

        /* surface meshes grouped by what AD.surfaceAt says for each half of each segment */
        const groups = {};
        const g = type => groups[type] || (groups[type] = bag());
        const roadCoords = (b, i, k, f) => {
            const kk = k % Nn;
            (b.rd || (b.rd = []))[i] = [f * R.hw[k], R.s[k], R.hw[k]];
            (b.rn || (b.rn = []))[i] = [R.nx[kk], R.nz[kk]];
        };
        const colV = [];
        for (let k = 0; k <= Nn; k++) { const row = []; for (const f of COLS) row.push(wear(k, f)); colV.push(row); }
        /* Surface changes (a snow half beside an asphalt half, gravel after asphalt) must not end on a ruler:
           each neighbouring surface also gets a fringe of the quads next to the border whose fragments are
           thinned out by world space noise (attribute aFr = 1 at the border, 0 at the far edge). */
        const fringes = {};
        const fb = type => fringes[type] || (fringes[type] = bag());
        const typeAt = (k, h) => AD.surfaceAt(track, (R.s[(k + Nn) % Nn] + R.s[(k + Nn) % Nn + 1]) / 2, h).type;
        const emit = (b, k, ci) => {
            const f = COLS[ci], w = colV[k][ci], hw = R.hw[k];
            const i = vert(b, R.x[k] + R.nx[k] * f * hw, R.y[k], R.z[k] + R.nz[k] * f * hw, [w, w, w], (f + 1) / 2, ringV(k));
            roadCoords(b, i, k, f);
            return i;
        };
        /* `right` mirrors the winding like the base quads, so both halves face up */
        const emitFringe = (b, k, cs, wRing, wCol, right, flip) => {
            b.fr = b.fr || [];
            for (let c = 0; c < 2; c++) {
                const ids = [[k, cs[c], wRing[0] * wCol[c]], [k + 1, cs[c], wRing[1] * wCol[c]], [k + 1, cs[c + 1], wRing[1] * wCol[c + 1]], [k, cs[c + 1], wRing[0] * wCol[c + 1]]].map(v => {
                    const i = emit(b, v[0], v[1]); b.fr[i] = flip ? -v[2] : v[2]; return i;
                });
                if (right) quad(b, ids[0], ids[3], ids[2], ids[1]); else quad(b, ids[0], ids[1], ids[2], ids[3]);
            }
        };
        const FRINGE_SEGS = 3;
        for (let k = 0; k < Nn; k++) {
            const mid = (R.s[k] + R.s[k + 1]) / 2;
            for (let h = -1; h <= 1; h += 2) {
                const type = AD.surfaceAt(track, mid, h).type, b = g(type);
                const cs = h > 0 ? [2, 3, 4] : [2, 1, 0];
                const across = AD.surfaceAt(track, mid, -h).type, prevT = typeAt(k - 1, h), nextT = typeAt(k + 1, h);
                /* across the road: fades in over its first and out over its last segment */
                if (across !== type) {
                    const opens = k > 0 && prevT === type && typeAt(k - 1, -h) === type;
                    const closes = k < Nn - 1 && nextT === type && typeAt(k + 1, -h) === type;
                    emitFringe(fb(across), k, cs, [opens ? 0 : 0.5, closes ? 0 : 0.5], [1, 0.3, 0], h > 0, across > type);
                }
                /* along the road: the neighbouring surface trails a few segments into this one */
                for (const dir of [-1, 1]) for (let d = 0; d < FRINGE_SEGS; d++) {
                    const at = k + dir * (d + 1);
                    if (at < 0 || at >= Nn) break;
                    const other = typeAt(at, h);
                    if (other === type) continue;
                    /* both sides of a border meet at one half */
                    const near = 0.5 * (1 - d / FRINGE_SEGS), far = 0.5 * (1 - (d + 1) / FRINGE_SEGS);
                    emitFringe(fb(other), k, cs, dir < 0 ? [near, far] : [far, near], [1, 1, 1], h > 0, other > type);
                    break;
                }
                for (let c = 0; c < 2; c++) {
                    const a = emit(b, k, cs[c]), bb = emit(b, k + 1, cs[c]), cc = emit(b, k + 1, cs[c + 1]), d = emit(b, k, cs[c + 1]);
                    if (h > 0) quad(b, a, d, cc, bb); else quad(b, a, bb, cc, d);
                }
            }
        }
        const wetMats = [];
        const wetRoad = own(AD.createWetRoad(T, track, look, q));
        let shoulderMat = null;
        const roadWet = { value: 0 };
        const reflections = { enabled: !!q?.clearcoat };
        const rich = !!(q && q.casters >= 2), ready = [];
        const texByKind = {};
        /* Drifting cloud shadows do not stop at the road edge (high and ultra, day skies only). */
        const clouded = (mat, worldVar, declare) => {
            if (!rich || look.night || !AD.atmos) return;
            const own = Object.prototype.hasOwnProperty.call(mat, 'customProgramCacheKey');
            const prev = mat.onBeforeCompile, prevKey = own ? mat.customProgramCacheKey : null;
            const prevText = own ? '' : String(prev);
            mat.onBeforeCompile = (shader, renderer) => {
                if (prev) prev.call(mat, shader, renderer);
                if (declare) {
                    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 ' + worldVar + ';')
                        .replace('#include <project_vertex>', '#include <project_vertex>\n' + worldVar + ' = (modelMatrix * vec4(transformed, 1.0)).xyz;');
                    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 ' + worldVar + ';');
                }
                AD.atmos.shadow(T, shader, worldVar);
            };
            mat.customProgramCacheKey = () => (prevKey ? prevKey.call(mat) : prevText) + '|cloud';
        };
        const surfaceMesh = (type, fringe, bg) => {
            const kind = WET_MAT[type] ? type : 'asphalt';
            if (!texByKind[kind]) {
                const t = texByKind[kind] = makeSurfaceTexture(T, kind, biome, look, !!LINED[kind], dashes, rich ? 1024 : 512);
                own(t.map); own(t.rough); own(t.bump);
            }
            const tex = texByKind[kind];
            const phys = WET_MAT[kind].coat > 0;
            const bScale = kind === 'ice' ? 0.04 : (kind === 'asphalt' || kind === 'wet' ? 0.065 : 0.11);
            const opts = { map: tex.map, roughnessMap: tex.rough, bumpMap: tex.bump, bumpScale: bScale * 0.7, vertexColors: true, roughness: 1, metalness: 0 };
            if (fringe) Object.assign(opts, { polygonOffset: true, polygonOffsetFactor: -1 - Object.keys(WET_MAT).indexOf(kind) * 0.25, polygonOffsetUnits: -1 });
            const mat = own(phys ? new T.MeshPhysicalMaterial(Object.assign(opts, { clearcoat: 0.001, clearcoatRoughness: 0.08 })) : new T.MeshStandardMaterial(opts));
            /* the sky light of a night road: without this the whole asphalt glows in the colour of the horizon */
            if (look.night) mat.envMapIntensity = 0.4;
            if (phys && horizon) reflectHorizon(mat, horizon, roadWet, reflections);
            if (fringe) fringePatch(mat);
            const dt = DETAIL[kind];
            const det = own(AD.groundDetail(T, mat, { name: dt.name, metres: dt.metres, normals: rich, chroma: dt.chroma, normal: dt.normal, lineWear: LINED[kind] ? 1 : 0, fade: [26, 110] }));
            ready.push(det.ready());
            wetRoad.patch(mat, kind);
            if (fringe) { const k0 = mat.customProgramCacheKey; mat.customProgramCacheKey = () => k0.call(mat) + '|fringe'; }
            clouded(mat, 'vAgW');
            const geo = makeGeo(T, { pos: bg.pos, col: bg.col, uv: bg.uv, idx: bg.idx, normals: true });
            geo.setAttribute('aRd', new T.BufferAttribute(Float32Array.from(bg.rd.flat()), 3));
            geo.setAttribute('aRn', new T.BufferAttribute(Float32Array.from(bg.rn.flat()), 2));
            if (fringe) geo.setAttribute('aFr', new T.BufferAttribute(Float32Array.from({ length: bg.n }, (_, n) => bg.fr[n] || 0), 1));
            own(geo);
            const mesh = new T.Mesh(geo, mat);
            mesh.receiveShadow = true; mesh.name = 'road-' + type + (fringe ? '-fringe' : '');
            group.add(mesh);
            wetMats.push({ mat: mat, kind: kind });
            stats.triangles += geo.index.count / 3; stats.meshes++;
        };
        for (const type of Object.keys(groups)) surfaceMesh(type, false, groups[type]);
        for (const type of Object.keys(fringes)) surfaceMesh(type, true, fringes[type]);

        /* Contrasting bevels with a different enamel pair for each racing venue. */
        {
            const pairs = Math.max(2, Math.round(L / 11)), half = L / pairs / 2, kb = bag();
            const enamel = {
                harbour: ['#087e9d', '#fbf7da'], industry: ['#252032', '#ffb52e'], metro: ['#ee338f', '#72faff'],
                desert: ['#212a3c', '#ffc839'], glacier: ['#1962bd', '#e5faff'], salt: ['#533c8b', '#fdfaf2'],
                forest: ['#eb5627', '#ffebbd'], alpine: ['#e83629', '#f8f6e8']
            };
            const stripe = (enamel[biomeId] || enamel.alpine).map(W.hexLin);
            const KPROF = [[1.30, 0.012, 0.85], [1.05, 0.075, 1.06], [0.35, 0.072, 0.96], [0.15, 0.018, 0.78]];
            for (let side = -1; side <= 1; side += 2) {
                for (let n = 0; n < pairs * 2; n++) {
                    const s0 = n * half, s1 = (n + 1) * half, c = stripe[(n + (side > 0 ? 0 : 1)) & 1];
                    const pts = [ringAt(R, s0)];
                    for (let k = ringAt(R, s0).k + 1; k < Nn && R.s[k] < s1 - 1e-4; k++) pts.push(ringAt(R, R.s[k]));
                    pts.push(ringAt(R, Math.min(s1, L - 1e-4)));
                    let prev = -1;
                    for (const pt of pts) {
                        const row = kb.n;
                        for (const kp of KPROF) {
                            const lat = side * (pt.hw - kp[0]);
                            vert(kb, pt.x + pt.nx * lat, pt.y + kp[1], pt.z + pt.nz * lat, [c[0] * kp[2], c[1] * kp[2], c[2] * kp[2]], 0, 0);
                        }
                        if (prev >= 0) for (let j = 0; j < 3; j++) quad(kb, prev + j, row + j, row + j + 1, prev + j + 1);
                        prev = row;
                    }
                }
            }
            // Six painted starting boxes, including empty slots in time trials. Sample each end
            // of each stroke on the ribbon so the markings sit flush on graded start straights.
            const chalk = W.hexLin('#fcf4dd'), tab = W.hexLin('#ffad29');
            function gridStroke(s, lateral, length, width, colour) {
                const first = kb.n;
                for (const sign of [-1, 1]) {
                    const p = ringAt(R, s + sign * length * .5);
                    for (const edge of [-1, 1]) {
                        const off = lateral + edge * width * .5;
                        vert(kb, p.x + p.nx * off, p.y + .016, p.z + p.nz * off, colour, 0, 0);
                    }
                }
                quad(kb, first, first + 1, first + 3, first + 2);
            }
            for (let row = 0; row < 3; row++) for (const side of [-1, 1]) {
                const s = L - 14 - 9 * row, lane = side * track.width * .19;
                const span = Math.min(1.86, track.width * .143);
                gridStroke(s + 2.98, lane, .16, span * 2 + .12, chalk);
                for (const edge of [-1, 1]) {
                    gridStroke(s + 2.08, lane + edge * span, 1.64, .12, chalk);
                    gridStroke(s - 2.34, lane + edge * span, .96, .12, chalk);
                    gridStroke(s - 2.88, lane + edge * (span - .28), .12, .68, tab);
                }
            }
            AD.driftZonePaint?.(track, (colour, points) => {
                const base = kb.n, rgb = W.hexLin(colour);
                for (const [x, z] of points) {
                    const rz = AD.roadHeight ? AD.roadHeight(track, x, z) : 0;
                    vert(kb, x, rz + .023, z, rgb, 0, 0);
                }
                quad(kb, base, base + 1, base + 2, base + 3);
            });
            const kg = own(makeGeo(T, { pos: kb.pos, col: kb.col, idx: kb.idx, normals: true }));
            const km = own(new T.MeshStandardMaterial({ vertexColors: true, roughness: look.wet ? 0.3 : 0.55, side: T.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
            if (look.night) {
                /* retroreflective enamel and starting boxes: a little own light in their own colour */
                km.onBeforeCompile = shader => {
                    shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * .14;');
                };
                km.customProgramCacheKey = () => 'agdrift-kerb-night';
            }
            clouded(km, 'vKbW', true);
            const kmesh = new T.Mesh(kg, km);
            kmesh.receiveShadow = true; kmesh.name = 'kerbs';
            group.add(kmesh);
            stats.triangles += kg.index.count / 3; stats.meshes++; stats.kerbs = pairs * 4;
        }

        /* shoulders: runoff colour at the barrier fading into the terrain colour, sloping down to -0.36 */
        {
            const pal = typeof AD.terrainPalette === 'function' ? AD.terrainPalette(biomeId, look) : null;
            const sb = bag(), inner = W.hexLin(RUNOFF[biome.runoff] || RUNOFF.gravel), tc = [0, 0, 0], sedge = [];
            for (let side = -1; side <= 1; side += 2) {
                const base = sb.n;
                for (let k = 0; k <= Nn; k++) {
                    const kk = k % Nn, hw = R.hw[k], ry = R.y[k], cur = Math.max(1e-4, S[kk].curvature !== undefined ? S[kk].curvature : track.curvature[kk]);
                    const insideTurn = turn[kk] * side > 0;
                    const ext = insideTurn ? clamp(0.8 / cur - hw, 1.5, 10) : 10;
                    const cols = [[0, -0.02], [Math.min(2.4, ext * 0.3), -0.12], [ext, -0.36]];
                    for (let ci = 0; ci < 3; ci++) {
                        const lat = hw + cols[ci][0], x = R.x[k] + R.nx[k] * side * lat, z = R.z[k] + R.nz[k] * side * lat;
                        let c = inner;
                        if (pal) {
                            AD.terrainColor(pal, ry - 0.4, 0.02, x, z, 10, tc);
                            const t = ci / 2, nj = 0.92 + 0.16 * W.noise2(x / 5, z / 5);
                            c = [lerp(inner[0], tc[0], t) * nj, lerp(inner[1], tc[1], t) * nj, lerp(inner[2], tc[2], t) * nj];
                        }
                        vert(sb, x, ry + cols[ci][1], z, c, x / 32, z / 32);
                        sedge.push(cols[ci][0], 1);
                    }
                }
                for (let k = 0; k < Nn; k++) for (let ci = 0; ci < 2; ci++) quad(sb, base + k * 3 + ci, base + (k + 1) * 3 + ci, base + (k + 1) * 3 + ci + 1, base + k * 3 + ci + 1);
            }
            const sg = own(makeGeo(T, { pos: sb.pos, col: sb.col, uv: sb.uv, idx: sb.idx, normals: true }));
            sg.setAttribute('aGround', new T.BufferAttribute(new Float32Array(sedge), 2));
            shoulderMat = own(AD.groundMaterial(T, biomeId, look, q));
            const sm = shoulderMat.mat;
            sm.polygonOffset = false; /* the strip lies above the terrain; the same material means no seam */
            clouded(sm, 'vAgW');
            ready.push(shoulderMat.ready());
            const smesh = new T.Mesh(sg, sm);
            smesh.receiveShadow = true; smesh.name = 'shoulder';
            group.add(smesh);
            stats.triangles += sg.index.count / 3; stats.meshes++;
        }

        /* barriers on the corridor edge */
        const walls = buildWalls(T, R, biomeId, biome, look, own, q);
        ready.push(...walls.ready);
        for (const m of walls.meshes) group.add(m);
        stats.triangles += walls.triangles; stats.meshes += walls.meshes.length; stats.barrier = walls.style;

        /* reflective outer-corner apex chevrons */
        {
            const picks = [];
            let lastS = -999;
            for (let k = 2; k < Nn - 2 && picks.length < 96; k++) {
                const startGap = Math.min(R.s[k], L - R.s[k]);
                const curv = S[k].curvature !== undefined ? S[k].curvature : (track.curvature[k] || 0);
                if (startGap > 50 && curv > 0.0115 && Math.abs(turn[k]) > 0.008 && R.s[k] - lastS >= 14) {
                    lastS = R.s[k];
                    picks.push({ k: k, side: turn[k] > 0 ? -1 : 1 });
                }
            }
            if (picks.length) {
                const cv = canvas(128, 64), cg = cv.getContext('2d');
                cg.fillStyle = look.night ? '#121826' : '#18181c'; cg.fillRect(0, 0, 128, 64);
                cg.fillStyle = look.night ? biome.accent : '#ffd12a';
                for (let x = -16; x < 128; x += 48) {
                    cg.beginPath(); cg.moveTo(x, 8); cg.lineTo(x + 24, 8); cg.lineTo(x + 42, 32); cg.lineTo(x + 24, 56); cg.lineTo(x, 56); cg.lineTo(x + 18, 32); cg.closePath(); cg.fill();
                }
                const ctex = own(new T.CanvasTexture(cv));
                ctex.colorSpace = T.SRGBColorSpace; ctex.anisotropy = 4;
                const cgeo = own(new T.BoxGeometry(0.14, 0.95, 1.9));
                const cmat = own(new T.MeshStandardMaterial({ map: ctex, emissiveMap: ctex, emissive: new T.Color(0xffffff), emissiveIntensity: look.night ? 0.95 : 0.16, roughness: 0.35, metalness: 0.25 }));
                const cim = new T.InstancedMesh(cgeo, cmat, picks.length);
                const dummy = new T.Object3D();
                picks.forEach((pk, idx) => {
                    const k = pk.k, lat = R.hw[k] + 1.05;
                    dummy.position.set(R.x[k] + R.nx[k] * pk.side * lat, R.y[k] + 0.95, R.z[k] + R.nz[k] * pk.side * lat);
                    dummy.rotation.set(0, Math.atan2(-R.tz[k], R.tx[k]) - pk.side * 0.28, 0);
                    dummy.updateMatrix(); cim.setMatrixAt(idx, dummy.matrix);
                });
                cim.instanceMatrix.needsUpdate = true; cim.frustumCulled = false;
                cim.receiveShadow = true; cim.name = 'apex-chevrons';
                group.add(cim); stats.meshes++; stats.triangles += picks.length * 12;
            }
        }

        /* start line (checkered) and the two sector lines */
        {
            const cols = Math.max(12, Math.round(R.hw[0] * 2)), ct = own(checkerTexture(T, cols));
            const strip = (sv, len, tex, color) => {
                const p = ringAt(R, sv), b = bag(), hw = p.hw - 1.3;
                const pts = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
                const ids = pts.map(c => vert(b, p.x + p.nx * c[0] * hw + p.tx * c[1] * len / 2, p.y + (p.slope || 0) * (c[1] * len / 2) + 0.018, p.z + p.nz * c[0] * hw + p.tz * c[1] * len / 2, [1, 1, 1], (c[0] + 1) / 2, (c[1] + 1) / 2));
                quad(b, ids[0], ids[1], ids[2], ids[3]);
                const geo = own(makeGeo(T, { pos: b.pos, col: b.col, uv: b.uv, idx: b.idx }));
                const mat = own(new T.MeshStandardMaterial({ map: tex || null, color: color || 0xffffff, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, side: T.DoubleSide }));
                const mesh = new T.Mesh(geo, mat);
                mesh.receiveShadow = true;
                group.add(mesh);
                stats.triangles += 2; stats.meshes++;
            };
            strip(L - 0.9, 1.8, ct);
            for (const sv of track.sectors || []) strip(sv, 0.5, null, new T.Color(W.hexLin(biome.line)[0], W.hexLin(biome.line)[1], W.hexLin(biome.line)[2]));
        }

        let rainPools = null, rainPocket = null;
        if (track.puddles?.length) {
            const map = own(new T.CanvasTexture(wetRoad.puddleCanvas()));
            map.colorSpace = T.SRGBColorSpace;
            const geometry = own(new T.PlaneGeometry(2, 2).rotateX(-Math.PI / 2));
            /* the pool darkens the road and raises its mirror strength (destination alpha falls towards 0) */
            const pools = own(new T.MeshPhysicalMaterial({ map, transparent: true, opacity: 0.72, depthWrite: false,
                roughness: 0.04, metalness: 0, clearcoat: 0.6, clearcoatRoughness: 0.03, envMapIntensity: look.night ? 0.5 : 1.1,
                blending: T.CustomBlending, blendSrc: T.SrcAlphaFactor, blendDst: T.OneMinusSrcAlphaFactor,
                blendSrcAlpha: T.ZeroFactor, blendDstAlpha: T.OneMinusSrcAlphaFactor,
                polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
            rainPools = own(pools.clone());
            for (const p of track.puddles) {
                const rp = AD.roadProfileAt ? AD.roadProfileAt(track, p.s) : { z: 0, slope: 0 };
                const mesh = new T.Mesh(geometry, p.permanent ? pools : rainPools);
                mesh.name = 'standing-water';
                mesh.position.set(p.x, rp.z + 0.033, p.y);
                mesh.rotation.order = 'YZX';
                mesh.rotation.set(0, -Math.atan2(p.ty, p.tx), Math.atan(rp.slope || 0));
                mesh.scale.set(p.length, 1, p.width);
                group.add(mesh);
                if (!p.permanent) rainPocket = p;
                stats.triangles += 2; stats.meshes++;
            }
        }
        const nightBase = look.night ? (look.wet ? look.wet * 0.75 : 0.22) : 0;
        const surfacePrints = AD.createSurfacePrints?.(), printMeshes = [], printMaps = new Map();
        if (surfacePrints) {
            const plane = own(new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2));
            for (const kind of ['wake', 'cyan', 'amber']) {
                const map = own(new T.CanvasTexture(AD.surfacePrintCanvas(kind)));
                map.colorSpace = T.SRGBColorSpace; printMaps.set(kind, map);
            }
            for (const mark of surfacePrints.marks) {
                const mat = own(new T.MeshBasicMaterial({ map: printMaps.get(mark.kind), transparent: true, depthWrite: false }));
                const mesh = new T.Mesh(plane, mat);
                mesh.name = mark.kind === 'wake' ? 'tyre-wake' : 'boost-reflection';
                mesh.visible = false; mesh.renderOrder = 2; group.add(mesh); printMeshes.push(mesh);
                stats.triangles += 2; stats.meshes++;
            }
        }
        stats.ms = typeof performance !== 'undefined' ? performance.now() - t0 : 0;
        let applied = -1;
        const api = {
            group: group,
            /* resolves when the photographic layers have arrived (never rejects) */
            ready: Promise.all(ready),
            updateSurfacePrints(race, reduced) {
                wetRoad.update(race, reduced);
                if (!surfacePrints) return;
                surfacePrints.update(race, reduced);
                surfacePrints.marks.forEach((m, i) => {
                    const mesh = printMeshes[i]; mesh.visible = m.alpha > 0;
                    if (!mesh.visible) return;
                    const sm = track.maxZ ? AD.sampleTrack(track, m.x, m.y) : null;
                    const rz = sm ? (sm.z || 0) : 0;
                    const slope = sm ? (sm.slope || 0) * (Math.cos(m.angle) * sm.tx + Math.sin(m.angle) * sm.ty) : 0;
                    mesh.position.set(m.x, rz + .075, m.y);
                    mesh.rotation.order = 'YZX';
                    mesh.rotation.set(0, -m.angle, Math.atan(slope));
                    mesh.scale.set(m.length, 1, m.width);
                    mesh.material.map = printMaps.get(m.kind); mesh.material.opacity = m.alpha;
                });
            },
            setQuality(next) {
                wetRoad.setQuality(next);
                if (!horizon || reflections.enabled === !!next.clearcoat) return;
                reflections.enabled = !!next.clearcoat;
                for (const { mat } of wetMats) if (mat.isMeshPhysicalMaterial) mat.needsUpdate = true;
            },
            setWetness(w, surfaceWetness = 0) {
                if (rainPocket) {
                    rainPools.opacity = 0.72 * AD.puddleLevel(rainPocket, surfaceWetness);
                    rainPools.visible = rainPools.opacity > 0;
                }
                const wet = clamp(Math.max(w, nightBase), 0, 1);
                if (Math.abs(wet - applied) < 0.001) return;
                applied = wet;
                if (shoulderMat) shoulderMat.setWetness(wet);
                roadWet.value = wet;
                wetRoad.setWetness(wet);
                for (const e of wetMats) {
                    const spec = WET_MAT[e.kind];
                    /* glossy kinds get wet pixel by pixel in aura-drift-wet.js; loose ground as a whole */
                    e.mat.roughness = spec.coat > 0 || e.kind === 'ice' ? spec.a : lerp(spec.a, spec.b, wet);
                    e.mat.color.setScalar(spec.coat > 0 || e.kind === 'ice' ? 1 : lerp(1, spec.dark, wet));
                    if (spec.coat > 0 && e.mat.clearcoat !== undefined) e.mat.clearcoat = 0.001 + spec.coat * wet * (look.roadCoat === undefined ? 1 : look.roadCoat);
                }
            },
            stats() { return stats; },
            dispose() {
                for (const o of owned) if (o && typeof o.dispose === 'function') o.dispose();
                owned.length = 0;
                group.removeFromParent();
            }
        };
        api.setWetness(0);
        wetRoad.setWetness(nightBase);
        return api;
    };
})();

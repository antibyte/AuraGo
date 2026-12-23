/* StarTrader planet pixels: deterministic equirectangular planet maps, emissive and cloud layers. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const KINDS = ['terran', 'ocean', 'desert', 'jungle', 'ice', 'tundra', 'lava', 'barren', 'toxic', 'gasgiant',
        'city', 'asteroid', 'station'];
    const SIZES = [256, 512, 1024];
    const ATMO = {
        terran: '#7fb4ff', ocean: '#6fb0ff', desert: '#ffc48a', jungle: '#9fe0a0', ice: '#cfe8ff', tundra: '#b8cce0',
        lava: '#ff7a3a', barren: null, toxic: '#b7c765', gasgiant: null, city: '#c0a8ff', asteroid: null, station: null
    };
    const STAR_COLORS = {
        o: '#9bb0ff', b: '#aabfff', a: '#cad7ff', f: '#f8f7ff', g: '#fff4ea', k: '#ffd2a1', m: '#ffad51',
        wd: '#e8f0ff', white_dwarf: '#e8f0ff', ns: '#b8e6ff', neutron: '#b8e6ff'
    };
    const PALETTES = [
        ['#c99a5b', '#e8d3a8', '#9a5a32', '#f2e6c8', '#7a4a2a'],
        ['#3f8a96', '#a8dce0', '#22585f', '#d8f0f0', '#5aa8b0'],
        ['#6a4a8a', '#c8a0c8', '#3e2a5a', '#e8c8d8', '#8a6aa8'],
        ['#c87a2a', '#f0c070', '#7a4220', '#f8e0a0', '#a85a28'],
        ['#4a9a7a', '#b8e8c8', '#2a6a5a', '#e0f8e8', '#7ac8a0'],
        ['#8a8478', '#d8c890', '#5a554c', '#f0e8c8', '#a89a70']
    ];
    const CAP_COLOR = '#eef3f8';
    const TWO_PI = Math.PI * 2;
    // Rule 4 normalises elevation to the full [0, 1] range: raw fbm clusters around 0.5, so it is stretched.
    const ELEV_GAIN = 1.9;

    // kind -> recipe (rule 5). land/water: colour stops; snow/rock: [colour, elevation threshold].
    const RECIPES = {
        terran: { f0: 1.6, oct: 6, sea: 0.52, water: ['#0d2a5c', '#1f5fa8'],
            land: ['#c9b77d', '#4f7f3a', '#6b6a3a', '#8b7d6b'], snow: ['#f2f4f8', 0.86], cap: 64, clouds: 0.45,
            lights: 5, craters: 0 },
        ocean: { f0: 1.3, oct: 5, sea: 0.70, water: ['#082247', '#1b6bb0'], land: ['#c8b98a', '#3f7a4a', '#5f7f50'],
            cap: 68, clouds: 0.55, lights: 5, craters: 0 },
        desert: { f0: 1.8, oct: 6, land: ['#a4632e', '#c98a4b', '#e3b47a', '#f0d29a'], rock: ['#8a5a3a', 0.8], cap: 80,
            clouds: 0.08, lights: 6, craters: 20 },
        jungle: { f0: 2.2, oct: 6, sea: 0.42, water: ['#0f3d4a', '#1d6f6a'],
            land: ['#1e5a2a', '#2f7a33', '#4c8f3a', '#5d6b3a'], cap: 76, clouds: 0.62, lights: 6, craters: 0 },
        ice: { f0: 2.0, oct: 6, land: ['#9fc0d8', '#c4d8e8', '#dfe9f2'], crevasse: '#6f93b0', clouds: 0.22, craters: 24 },
        tundra: { f0: 1.9, oct: 6, sea: 0.38, water: ['#1a3550', '#2c5878'],
            land: ['#6d6a58', '#8a8670', '#a7a48c'], snow: ['#e8eef2', 0.72], cap: 50, clouds: 0.35, lights: 6,
            craters: 10 },
        lava: { f0: 2.4, oct: 6, land: ['#1c1412', '#2b1d18', '#3d2a22'], clouds: 0.18, cloudTint: '#3a3330',
            craters: 0 },
        barren: { f0: 2.6, oct: 5, land: ['#5a5550', '#77716a', '#96908a', '#b5afa6'], clouds: 0, craters: 140 },
        toxic: { f0: 1.7, oct: 6, sea: 0.50, water: ['#1f4018', '#527c2a'],
            land: ['#4b382c', '#735536', '#9a7c48', '#b59a5e'], clouds: 0.60, cloudTint: '#beac7c', craters: 0 },
        gasgiant: { f0: 1.0, oct: 4, clouds: 0, craters: 0 },
        city: { f0: 2.8, oct: 5, sea: 0.40, water: ['#10223a', '#1c3a5a'], land: ['#4a4658', '#5d5870', '#77708a'],
            cap: 64, clouds: 0.30, cloudTint: '#9a8f86', craters: 0 },
        asteroid: { f0: 3.2, oct: 5, land: ['#3d3a36', '#57524c', '#7a756e'], clouds: 0, craters: 200 }
    };

    // First land stop per kind (rule 8 of the planet art: the mean of the fallback disc); '#777777' where a kind has none.
    const LAND0 = {};
    Object.keys(RECIPES).forEach(function (k) {
        LAND0[k] = RECIPES[k].land ? RECIPES[k].land[0] : '#777777';
    });

    // ---- colour helpers (local, no load-time dependency) ---------------------------------------------------
    const colorCache = {};

    function rgbOf(hex) {
        let c = colorCache[hex];
        if (!c) {
            const n = Number.parseInt(String(hex).slice(1), 16) || 0;
            c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
            colorCache[hex] = c;
        }
        return c;
    }

    function hexOf(r, g, b) {
        const p = function (v) {
            const s = (v < 0 ? 0 : v > 255 ? 255 : Math.round(v)).toString(16);
            return s.length < 2 ? '0' + s : s;
        };
        return '#' + p(r) + p(g) + p(b);
    }

    function stops(list) {
        return list.map(rgbOf);
    }

    function ramp(st, t, out) {
        const n = st.length - 1;
        const x = (t < 0 ? 0 : t > 1 ? 1 : t) * n;
        let i = Math.floor(x);
        if (i >= n) i = n - 1;
        const f = x - i;
        const a = st[i];
        const b = st[i + 1] || a;
        out[0] = a[0] + (b[0] - a[0]) * f;
        out[1] = a[1] + (b[1] - a[1]) * f;
        out[2] = a[2] + (b[2] - a[2]) * f;
    }

    function smoothstep(a, b, x) {
        const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
        return t * t * (3 - 2 * t);
    }

    function clamp8(v) {
        return v < 0 ? 0 : v > 255 ? 255 : (v + 0.5) | 0;
    }

    // ---- simplex noise -------------------------------------------------------------------------------------
    const G3 = 1 / 6;
    const F3 = 1 / 3;
    const GRAD = new Int16Array([1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0, 1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1,
        0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1]);

    function makeNoise(order) {
        const perm = new Uint8Array(512);
        const pm = new Uint8Array(512);
        for (let i = 0; i < 512; i++) {
            perm[i] = order[i & 255];
            pm[i] = (perm[i] % 12) * 3;
        }
        function simplex(xin, yin, zin) {
            const s = (xin + yin + zin) * F3;
            const i = Math.floor(xin + s);
            const j = Math.floor(yin + s);
            const k = Math.floor(zin + s);
            const t = (i + j + k) * G3;
            const x0 = xin - (i - t);
            const y0 = yin - (j - t);
            const z0 = zin - (k - t);
            let i1, j1, k1, i2, j2, k2;
            if (x0 >= y0) {
                if (y0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
                else if (x0 >= z0) { i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1; }
                else { i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1; }
            } else if (y0 < z0) { i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1; }
            else if (x0 < z0) { i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1; }
            else { i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0; }
            const x1 = x0 - i1 + G3;
            const y1 = y0 - j1 + G3;
            const z1 = z0 - k1 + G3;
            const x2 = x0 - i2 + 2 * G3;
            const y2 = y0 - j2 + 2 * G3;
            const z2 = z0 - k2 + 2 * G3;
            const x3 = x0 - 1 + 3 * G3;
            const y3 = y0 - 1 + 3 * G3;
            const z3 = z0 - 1 + 3 * G3;
            const ii = i & 255;
            const jj = j & 255;
            const kk = k & 255;
            let n = 0;
            let tt = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
            if (tt > 0) {
                const g = pm[ii + perm[jj + perm[kk]]];
                tt *= tt;
                n += tt * tt * (GRAD[g] * x0 + GRAD[g + 1] * y0 + GRAD[g + 2] * z0);
            }
            tt = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
            if (tt > 0) {
                const g = pm[ii + i1 + perm[jj + j1 + perm[kk + k1]]];
                tt *= tt;
                n += tt * tt * (GRAD[g] * x1 + GRAD[g + 1] * y1 + GRAD[g + 2] * z1);
            }
            tt = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
            if (tt > 0) {
                const g = pm[ii + i2 + perm[jj + j2 + perm[kk + k2]]];
                tt *= tt;
                n += tt * tt * (GRAD[g] * x2 + GRAD[g + 1] * y2 + GRAD[g + 2] * z2);
            }
            tt = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
            if (tt > 0) {
                const g = pm[ii + 1 + perm[jj + 1 + perm[kk + 1]]];
                tt *= tt;
                n += tt * tt * (GRAD[g] * x3 + GRAD[g + 1] * y3 + GRAD[g + 2] * z3);
            }
            return 32 * n;
        }
        function fbm(x, y, z, oct) {
            let sum = 0;
            let amp = 1;
            let f = 1;
            let norm = 0;
            for (let o = 0; o < oct; o++) {
                sum += amp * simplex(x * f, y * f, z * f);
                norm += amp;
                amp *= 0.5;
                f *= 2;
            }
            const v = sum / norm * 0.5 + 0.5;
            return v < 0 ? 0 : v > 1 ? 1 : v;
        }
        return { simplex: simplex, fbm: fbm };
    }

    // ---- public helpers ------------------------------------------------------------------------------------
    function snap(size) {
        if (typeof size !== 'number' || !Number.isFinite(size)) return 512;
        let best = SIZES[0];
        for (let i = 1; i < SIZES.length; i++) {
            if (Math.abs(SIZES[i] - size) < Math.abs(best - size)) best = SIZES[i];
        }
        return best;
    }

    function key(body, size) {
        const b = body || {};
        return b.id + '|' + b.kind + '|' + b.seed + '|' + snap(size);
    }

    function starColor(cls) {
        const c = String(cls === undefined || cls === null ? '' : cls).trim().toLowerCase();
        return Object.prototype.hasOwnProperty.call(STAR_COLORS, c) ? STAR_COLORS[c] : '#fff4ea';
    }

    function validBody(body) {
        return !!body && typeof body === 'object' && RECIPES[body.kind] !== undefined && typeof body.seed === 'number'
            && Number.isFinite(body.seed);
    }

    // A repeatable random number in [0, 1) for a texel.
    function hash01(a, b, seed) {
        let h = Math.imul(a + 374761393, 668265263) ^ Math.imul(b + 1274126177, 2246822519) ^ Math.imul(seed + 3266489917, 374761393);
        h = Math.imul(h ^ (h >>> 15), 2246822519);
        h = Math.imul(h ^ (h >>> 13), 3266489917);
        h ^= h >>> 16;
        return (h >>> 0) / 4294967296;
    }

    // Spreads every lit texel over its neighbours with a small Gaussian (radius 1 texel up to 512, 2 above, so a light keeps
    // the same size on the globe at every texture size): each light becomes a soft point, never a hard square.
    // Returns a stepper: each call softens one row (the work is cut into rows so the caller can slice it by the clock) and
    // answers true when the last row is done.
    function softenLights(em, w, h) {
        const src = new Uint8Array(em);
        let j = 0;
        const rad = w >= 1024 ? 2 : 1;
        const sig = rad === 2 ? 1.15 : 0.8;
        const k = [];
        let gain = 0;
        for (let dj = -rad; dj <= rad; dj++) {
            for (let di = -rad; di <= rad; di++) {
                const wt = Math.exp(-(di * di + dj * dj) / (2 * sig * sig));
                k.push([di, dj, wt]);
            }
        }
        gain = rad === 2 ? 1.9 : 1.0;
        return function () {
            if (j >= h) return true;
            for (let i = 0; i < w; i++) {
                const o = (j * w + i) * 4;
                for (let c = 0; c < 3; c++) {
                    let sum = 0;
                    for (let n = 0; n < k.length; n++) {
                        const jj = j + k[n][1];
                        if (jj < 0 || jj >= h) continue;
                        const v = src[(jj * w + ((i + k[n][0] + w) % w)) * 4 + c];
                        if (v) sum += v * k[n][2];
                    }
                    sum *= gain;
                    em[o + c] = sum > 255 ? 255 : sum;
                }
            }
            j++;
            return j >= h;
        };
    }

    function lightsThreshold(body, rec) {
        if (body.kind === 'city') return 0;
        const pop = body.dock && typeof body.dock.pop === 'number' ? body.dock.pop : -1;
        return rec.lights !== undefined && pop >= rec.lights ? pop : -1;
    }

    // ---- the job -------------------------------------------------------------------------------------------
    function makeJob(body, size) {
        const kind = body.kind;
        const rec = RECIPES[kind];
        const w = snap(size);
        const h = w / 2;
        const rng = ST.rng.stream(body.seed, 'planet', kind);
        const noise = makeNoise(rng.shuffle(Array.from({ length: 256 }, function (_, i) { return i; })));
        const fbm = noise.fbm;
        const simplex = noise.simplex;
        const ox = rng.range(-60, 60);
        const oy = rng.range(-60, 60);
        const oz = rng.range(-60, 60);
        const craters = [];
        for (let i = 0; i < rec.craters; i++) {
            const cy = rng.next() * 2 - 1;
            const phi = rng.next() * TWO_PI;
            const u = rng.next();
            const s = Math.sqrt(1 - cy * cy);
            const r = 0.012 + 0.09 * u * u * u;
            craters.push({ x: s * Math.cos(phi), y: cy, z: s * Math.sin(phi), r: r, cut: Math.cos(r * 1.1), lat: Math.asin(cy) });
        }
        const gas = kind === 'gasgiant';
        let bands = 0;
        let amp = 0;
        let palette = PALETTES[0];
        const storms = [];
        if (gas) {
            bands = rng.irange(6, 14);
            amp = rng.range(0.08, 0.22) * 10;
            palette = PALETTES[rng.int(6)];
            const n = rng.irange(0, 2);
            for (let i = 0; i < n; i++) {
                storms.push({ cx: rng.range(0, w), cy: h * rng.range(0.3, 0.7), r: rng.range(0.04, 0.09) * w });
            }
        }
        const atmo = gas ? palette[1] : ATMO[kind];
        const ringOuter = rng.range(1.9, 2.5);
        const tilt = rng.range(-0.35, 0.35);
        const ring = body.rings ? {
            inner: 1.35, outer: ringOuter,
            color: atmo ? (ST.util && ST.util.shadeHex ? ST.util.shadeHex(atmo, -0.2) : atmo) : '#cbbf9f'
        } : null;

        const waterSt = rec.water ? stops(rec.water) : null;
        const landSt = rec.land ? stops(rec.land) : null;
        const palSt = stops(palette);
        const snowRgb = rec.snow ? rgbOf(rec.snow[0]) : null;
        const rockRgb = rec.rock ? rgbOf(rec.rock[0]) : null;
        const capRgb = rgbOf(CAP_COLOR);
        const crevRgb = rec.crevasse ? rgbOf(rec.crevasse) : null;
        const capRad = (rec.cap || 0) * Math.PI / 180;
        const cloudCov = rec.clouds || 0;
        const cloudRgb = rgbOf(rec.cloudTint || '#ffffff');
        const lava = kind === 'lava';
        const cityKind = kind === 'city';
        const popGate = lightsThreshold(body, rec);
        const density = cityKind ? 0.7 : Math.min(1, Math.max(0, popGate / 9));
        const hasLights = cityKind || popGate >= 0;
        const hasEmissive = lava || hasLights;
        // texels differ in size with the map: fewer per texel on a bigger map (and more of the smaller ones), so a planet keeps about the same look
        const lightK = Math.pow(512 / w, w > 512 ? 1.6 : 1.1);
        const seedInt = Math.floor(body.seed) | 0;
        const lavaLo = rgbOf('#ff5a14');
        const lavaHi = rgbOf('#ffd27a');
        const reliefGain = rec.craters > 0 ? 5 : 2.5;
        const reliefMax = rec.craters > 0 ? 0.18 : 0.1;

        const map = new Uint8Array(w * h * 4);
        const emissive = hasEmissive ? new Uint8Array(w * h * 4) : null;
        const clouds = cloudCov > 0 ? new Uint8Array(w * h * 4) : null;
        const cosLon = new Float64Array(w);
        const sinLon = new Float64Array(w);
        for (let i = 0; i < w; i++) {
            const lon = (i + 0.5) / w * TWO_PI - Math.PI;
            cosLon[i] = Math.cos(lon);
            sinLon[i] = Math.sin(lon);
        }
        let prev = new Float32Array(w);
        let cur = new Float32Array(w);
        const col = [0, 0, 0];
        const wv = [0, 0, 0];
        const wxs = new Float32Array(w * 3);
        let row = 0;
        let sumR = 0;
        let sumG = 0;
        let sumB = 0;
        let sumN = 0;
        let finished = null;

        function elevation(px, py, pz) {
            const wx = 0.25 * fbm(px * 1.7 + 11 + ox, py * 1.7 + 11 + oy, pz * 1.7 + 11 + oz, 2);
            const wy = 0.25 * fbm(px * 1.7 + 23 + ox, py * 1.7 + 23 + oy, pz * 1.7 + 23 + oz, 2);
            const wz = 0.25 * fbm(px * 1.7 + 37 + ox, py * 1.7 + 37 + oy, pz * 1.7 + 37 + oz, 2);
            const e = fbm((px + wx) * rec.f0 + ox, (py + wy) * rec.f0 + oy, (pz + wz) * rec.f0 + oz, rec.oct);
            const s = 0.5 + (e - 0.5) * ELEV_GAIN;
            wv[0] = wx;
            wv[1] = wy;
            wv[2] = wz;
            return s < 0 ? 0 : s > 1 ? 1 : s;
        }

        function doRow(j) {
            const lat = Math.PI / 2 - (j + 0.5) / h * Math.PI;
            const cl = Math.cos(lat);
            const sl = Math.sin(lat);
            const near = [];
            for (let c = 0; c < craters.length; c++) {
                if (Math.abs(craters[c].lat - lat) <= craters[c].r * 1.15 + 0.02) near.push(craters[c]);
            }
            // pass 1: elevation of the whole row (the shading needs the west neighbour across the seam)
            for (let i = 0; i < w; i++) {
                const px = cl * cosLon[i];
                const pz = cl * sinLon[i];
                if (gas) {
                    cur[i] = 0;
                    continue;
                }
                let e = elevation(px, sl, pz);
                for (let c = 0; c < near.length; c++) {
                    const cr = near[c];
                    const dot = px * cr.x + sl * cr.y + pz * cr.z;
                    if (dot < cr.cut) continue;
                    const d = Math.acos(dot > 1 ? 1 : dot) / cr.r;
                    if (d < 1) e += -0.12 * (1 - d * d);
                    if (d >= 0.9 && d <= 1.1) e += 0.05;
                }
                cur[i] = e;
                wxs[i * 3] = wv[0];
                wxs[i * 3 + 1] = wv[1];
                wxs[i * 3 + 2] = wv[2];
            }
            // pass 2: colour, clouds and emissive
            for (let i = 0; i < w; i++) {
                const px = cl * cosLon[i];
                const pz = cl * sinLon[i];
                const o4 = (j * w + i) * 4;
                let lit = 1;
                let land = true;
                if (gas) {
                    const turb = fbm(px * 3 + ox, sl * 3 + oy, pz * 3 + oz, 3);
                    const warpB = 0.35 * turb * amp;
                    let v = Math.sin(lat * bands + warpB);
                    let bright = 0.92 + 0.16 * fbm(px * 5 + oy, sl * 14 + oz, pz * 5 + ox, 3);
                    for (let s = 0; s < storms.length; s++) {
                        const st = storms[s];
                        let dx = Math.abs(i + 0.5 - st.cx);
                        if (dx > w / 2) dx = w - dx;
                        const dy = j + 0.5 - st.cy;
                        const d = Math.sqrt(dx * dx + dy * dy) / st.r;
                        if (d < 1) {
                            const ang = Math.atan2(dy, dx) + (1 - d) * 3;
                            v += 0.8 * Math.sin(ang * 2 + d * 6) * (1 - d);
                            bright += 0.25 * (1 - d * d);
                        }
                    }
                    ramp(palSt, (Math.max(-1, Math.min(1, v)) + 1) / 2, col);
                    const pole = 1 - 0.25 * Math.abs(lat) / (Math.PI / 2);
                    lit = bright * pole;
                } else {
                    const e = cur[i];
                    if (rec.sea !== undefined && e <= rec.sea) {
                        land = false;
                        ramp(waterSt, e / rec.sea, col);
                    } else if (rec.sea !== undefined) {
                        ramp(landSt, (e - rec.sea) / (1 - rec.sea), col);
                    } else {
                        ramp(landSt, e, col);
                    }
                    if (land && rec.snow && e > rec.snow[1]) {
                        const m = smoothstep(rec.snow[1], rec.snow[1] + 0.05, e);
                        col[0] += (snowRgb[0] - col[0]) * m;
                        col[1] += (snowRgb[1] - col[1]) * m;
                        col[2] += (snowRgb[2] - col[2]) * m;
                    }
                    if (land && rec.rock && e > rec.rock[1]) {
                        const m = smoothstep(rec.rock[1], rec.rock[1] + 0.05, e);
                        col[0] += (rockRgb[0] - col[0]) * m;
                        col[1] += (rockRgb[1] - col[1]) * m;
                        col[2] += (rockRgb[2] - col[2]) * m;
                    }
                    if (crevRgb && 1 - Math.abs(simplex(px * 3.3 + oy, sl * 3.3 + oz, pz * 3.3 + ox)) > 0.93) {
                        col[0] = crevRgb[0];
                        col[1] = crevRgb[1];
                        col[2] = crevRgb[2];
                    }
                    if (lava && e < 0.3) {
                        col[0] *= 0.6;
                        col[1] *= 0.6;
                        col[2] *= 0.6;
                    }
                    if (capRad > 0) {
                        const edge = capRad - 0.08 * fbm(px * 4 + ox, sl * 4 + oy, pz * 4 + oz, 3);
                        const m = smoothstep(-0.02, 0.02, Math.abs(lat) - edge);
                        if (m > 0) {
                            col[0] += (capRgb[0] - col[0]) * m;
                            col[1] += (capRgb[1] - col[1]) * m;
                            col[2] += (capRgb[2] - col[2]) * m;
                        }
                    }
                    // relief shading toward the upper left (north-west neighbour)
                    if (land || rec.sea === undefined) {
                        const left = cur[i === 0 ? w - 1 : i - 1];
                        const up = j === 0 ? cur[i] : prev[i === 0 ? w - 1 : i - 1];
                        const d = e - (left + up) * 0.5;
                        const sh = d * reliefGain;
                        lit = 1 + (sh < -reliefMax ? -reliefMax : sh > reliefMax ? reliefMax : sh);
                    }
                    // emissive layer
                    if (hasEmissive) {
                        let er = 0;
                        let eg = 0;
                        let eb = 0;
                        if (lava) {
                            const rg = 1 - Math.abs(simplex(px * 3.1 + ox, sl * 3.1 + oy, pz * 3.1 + oz));
                            let t = -1;
                            if (rg > 0.945) t = (rg - 0.945) / 0.055;
                            else if (e < 0.3) t = 0;
                            if (t >= 0) {
                                t = t > 1 ? 1 : t;
                                er = lavaLo[0] + (lavaHi[0] - lavaLo[0]) * t;
                                eg = lavaLo[1] + (lavaHi[1] - lavaLo[1]) * t;
                                eb = lavaLo[2] + (lavaHi[2] - lavaLo[2]) * t;
                                const a = 0.5 + 0.5 * t;
                                er *= a;
                                eg *= a;
                                eb *= a;
                            }
                        } else if (land) {
                            // settlements: single texels, dense along coasts and on plains, sparse on high ground and in the
                            // regions the settlement field leaves out (a soft 3 x 3 spread is applied once the map is done)
                            const cluster = simplex(px * 5 + oz, sl * 5 + ox, pz * 5 + oy) * 0.5 + 0.5;
                            const town = simplex(px * 17 + ox, sl * 17 + oy, pz * 17 + oz) * 0.5 + 0.5;
                            const reach = density * 0.8;
                            const region = 1 - smoothstep(reach - 0.14, reach + 0.08, cluster);
                            const eN = rec.sea !== undefined ? (e - rec.sea) / (1 - rec.sea) : e;
                            const coast = rec.sea !== undefined ? 1 - smoothstep(0, 0.16, eN) : 0.4;
                            const low = 1 - smoothstep(0.12, 0.6, eN);
                            const habit = Math.max(coast, 0.7 * low);
                            const base = cityKind ? 0.03 + 0.06 * habit : 0.006 + 0.03 * habit;
                            const p = (0.05 * base + region * base * 1.15) * (0.5 + 0.9 * town) * cl * lightK;
                            const rnd = hash01(i, j, seedInt);
                            if (rnd < p) {
                                const hub = rnd < p * 0.1;
                                const b = hub ? 1 : (w >= 1024 ? 0.72 : 0.5) + 0.4 * hash01(i + 7919, j + 104729, seedInt);
                                const blue = cityKind && simplex(px * 37 + oy, sl * 37 + oz, pz * 37 + ox) > 0.2;
                                er = (blue ? 159 : 255) * b;
                                eg = (blue ? 216 : 207) * b;
                                eb = (blue ? 255 : 122) * b;
                            }
                        }
                        emissive[o4] = clamp8(er);
                        emissive[o4 + 1] = clamp8(eg);
                        emissive[o4 + 2] = clamp8(eb);
                        emissive[o4 + 3] = 255;
                    }
                    // clouds
                    if (clouds) {
                        const cwx = wxs[i * 3];
                        const cwy = wxs[i * 3 + 1];
                        const cwz = wxs[i * 3 + 2];
                        const f = fbm(px * 2.4 + cwx * 2 + oy, sl * 1.6 * 2.4 + cwy * 2 + oz, pz * 2.4 + cwz * 2 + ox, 5);
                        const a = smoothstep(1 - cloudCov - 0.1, 1 - cloudCov + 0.15, f);
                        const br = 0.88 + 0.12 * f;
                        clouds[o4] = clamp8(cloudRgb[0] * br);
                        clouds[o4 + 1] = clamp8(cloudRgb[1] * br);
                        clouds[o4 + 2] = clamp8(cloudRgb[2] * br);
                        clouds[o4 + 3] = clamp8(a * 235);
                    }
                }
                const r = col[0] * lit;
                const g = col[1] * lit;
                const b = col[2] * lit;
                map[o4] = clamp8(r);
                map[o4 + 1] = clamp8(g);
                map[o4 + 2] = clamp8(b);
                map[o4 + 3] = 255;
                if ((i & 7) === 0 && (j & 7) === 0) {
                    sumR += r;
                    sumG += g;
                    sumB += b;
                    sumN++;
                }
            }
            const swap = prev;
            prev = cur;
            cur = swap;
        }

        let soften = null;
        const job = {
            key: key(body, size), w: w, h: h, done: 0,
            step: function (maxRows) {
                const n = Math.max(1, Math.floor(maxRows) || 1);
                let k = 0;
                for (; k < n && row < h; k++) {
                    doRow(row);
                    row++;
                }
                job.done = row;
                if (row >= h && !finished) {
                    // the soft spread of the lights is one more row-sized unit per call, like the rows of the map
                    if (emissive && hasLights && !lava) {
                        if (!soften) soften = softenLights(emissive, w, h);
                        let sd = false;
                        do sd = soften(); while (!sd && ++k < n);
                        if (!sd) return false;
                    }
                    finished = {
                        w: w, h: h, map: map, emissive: emissive, clouds: clouds, ring: ring, tilt: tilt, atmo: atmo || null,
                        mean: sumN ? hexOf(sumR / sumN, sumG / sumN, sumB / sumN) : '#777777'
                    };
                }
                return row >= h;
            },
            result: function () {
                return finished;
            }
        };
        return job;
    }

    function job(body, size) {
        if (!validBody(body)) return null;
        try {
            return makeJob(body, size);
        } catch (e) {
            return null;
        }
    }

    function pixels(body, size) {
        const j = job(body, size);
        if (!j) return null;
        let guard = 0;
        while (!j.step(j.h) && guard++ < j.h + 2);
        return j.result();
    }

    ST.planetPixels = {
        KINDS: KINDS, SIZES: SIZES, ATMO: ATMO, LAND0: LAND0, snap: snap, key: key, pixels: pixels, job: job, starColor: starColor
    };
})(typeof window !== 'undefined' ? window : globalThis);

/* StarTrader view2d-sky: the pre-rendered sky of the tactical view (nebula picture, band of the galaxy, parallax star layers). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    function mod(v, m) {
        return ((v % m) + m) % m;
    }

    function mkCanvas(w, h) {
        const c = root.document.createElement('canvas');
        c.width = w;
        c.height = h;
        return c;
    }

    // The painted clouds of a galaxy, the same ones for both views: four different pictures, one per quarter of the sky, with
    // their place, turn, mirror and share of warm light. Angles in radians; the flight camera looks a little down, so do they.
    const RAD = Math.PI / 180;
    function paint(seed, g) {
        const rng = ST.rng.stream(seed, 'sky-paint', g);
        const pool = [1, 2, 3, 4, 5, 6];
        const sizes = rng.next() < 0.5 ? [92, 78, 66, 58] : [84, 88, 60, 70];
        const az0 = rng.range(0, 360);
        const spots = [0, 180, 90, 270].map((q, i) => {
            const pic = 'sky-nebula-' + pool.splice(rng.int(pool.length), 1)[0];
            return {
                pic, az: (az0 + q + rng.range(-17, 17)) * RAD, el: rng.range(-27, -5) * RAD, width: (sizes[i] + rng.range(-5, 5)) * RAD,
                roll: rng.range(-24, 24) * RAD, flip: rng.next() < 0.5, warm: rng.range(0.15, 0.95), gain: rng.range(0.8, 1)
            };
        });
        return { spots, band: { pic: 'sky-band', az: rng.range(0, 360) * RAD, gain: rng.range(0.7, 1) } };
    }

    // env = { ctx, cam, R }: cam carries x, y, zoom, W, H, dpr, quality and reduced for the current frame, R the clock.
    function create(env) {
        const ctx = env.ctx;
        const cam = env.cam;
        const R = env.R;
        let cur = null;
        let W = 1;
        let H = 1;
        let camX = 0;
        let camY = 0;

        // ---- the sky ---------------------------------------------------------------------------------------------
        // Pre-rendered once per system: one seamless nebula picture (the sky palette's cool colour as the body, dark lanes, warm
        // accents, a faint band of the galaxy). The stars are lists of unit positions drawn every frame as batched rects and
        // glow sprites that wrap around the window, so they stay crisp at any device pixel ratio and never show a seam.

        // Value noise that repeats after `period` cells: lattice values from a shuffled table.
        function makeNoise(rng) {
            const tab = new Float32Array(256);
            const perm = new Uint8Array(256);
            for (let i = 0; i < 256; i++) {
                tab[i] = rng.next();
                perm[i] = i;
            }
            for (let i = 255; i > 0; i--) {
                const j = rng.int(i + 1);
                const t = perm[i];
                perm[i] = perm[j];
                perm[j] = t;
            }
            function cell(ix, iy) {
                return tab[perm[(perm[ix & 255] + iy) & 255]];
            }
            function noise(x, y, period) {
                const xi = Math.floor(x);
                const yi = Math.floor(y);
                const fx = x - xi;
                const fy = y - yi;
                const x0 = mod(xi, period);
                const y0 = mod(yi, period);
                const x1 = (x0 + 1) % period;
                const y1 = (y0 + 1) % period;
                const sx = fx * fx * (3 - 2 * fx);
                const sy = fy * fy * (3 - 2 * fy);
                const a = cell(x0, y0);
                const b = cell(x1, y0);
                const c = cell(x0, y1);
                const d = cell(x1, y1);
                return a + (b - a) * sx + (c - a + (a - b - c + d) * sx) * sy;
            }
            // fractal sum of `oct` octaves, seamless over the unit square (base frequency `p` cells); 0..1
            function fbm(u, v, p, oct, ox, oy) {
                let sum = 0;
                let amp = 0.5;
                let norm = 0;
                let per = p;
                for (let o = 0; o < oct; o++) {
                    sum += amp * noise(u * per + ox + o * 17.3, v * per + oy + o * 31.7, per);
                    norm += amp;
                    amp *= 0.5;
                    per *= 2;
                }
                return sum / norm;
            }
            return { fbm };
        }

        function smooth(a, b, x) {
            const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
            return t * t * (3 - 2 * t);
        }

        function bandAt(u, v, phase) {
            let s = (u - v + phase) % 1;
            if (s < 0) s += 1;
            const d = Math.min(s, 1 - s) / 0.07;
            return Math.exp(-d * d);
        }

        // (a generator: it yields now and then, like the nebula's own loops)
        // Where the picture shows a window-sized stretch of cloud: the screen centre at the star starts there, so a system never
        // opens on an empty patch. Cell means of the cloud strength over a window-sized block, picked at the 80th percentile.
        function* focusOf(field, res, lo, hi) {
            const G = 32;
            const cell = new Float32Array(G * G);
            const n = res / G;
            for (let y = 0; y < res; y++) {
                if ((y & 31) === 0) yield;
                for (let x = 0; x < res; x++) {
                    const dn = (field[y * res + x] - lo) / (hi - lo);
                    cell[Math.floor(y / n) * G + Math.floor(x / n)] += smooth(0, 1, dn) / (n * n);
                }
            }
            const wc = 18;
            const hc = 11;
            const cand = [];
            for (let cy = 0; cy < G; cy++) {
                for (let cx = 0; cx < G; cx++) {
                    let sum = 0;
                    for (let j = 0; j < hc; j++) for (let i = 0; i < wc; i++) sum += cell[((cy + j) % G) * G + ((cx + i) % G)];
                    cand.push({ m: sum / (wc * hc), u: (cx + wc / 2) / G, v: (cy + hc / 2) / G });
                }
            }
            cand.sort((a, b) => a.m - b.m);
            const pick = cand[Math.floor(cand.length * 0.8)];
            return { u: pick.u, v: pick.v };
        }

        // A generator: it yields every few rows, so a caller may spread the work over many frames (buildSliced) or run it to the
        // end in one go (buildGround). Its result is the generator's return value.
        function* nebulaSteps(rng, pal, res) {
            // every colour comes from the shared sky palette; this picture only scales their brightness
            const col = ST.skyPalette ? ST.skyPalette.of(pal) : { base: [8, 10, 22], cool: [58, 95, 255], warm: [255, 150, 60], third: [110, 70, 255] };
            const body = col.cool;
            const body2 = col.third;
            const warm = col.warm;
            const base = col.base;
            const nz = makeNoise(rng);
            const offs = [rng.range(0, 40), rng.range(0, 40), rng.range(0, 40), rng.range(0, 40), rng.range(0, 40), rng.range(0, 40)];
            const phase = rng.next();
            const c = mkCanvas(res, res);
            const g = c.getContext('2d');
            const img = g.createImageData(res, res);
            const px = img.data;
            const octs = res >= 700 ? 7 : res >= 448 ? 6 : 5;
            const bandMap = new Float32Array(res * res);
            // pass 1: the warped density field and its histogram, so every galaxy gets the same share of dark sky
            const field = new Float32Array(res * res);
            const wu = new Float32Array(res * res);
            const wv = new Float32Array(res * res);
            const hist = new Uint32Array(256);
            for (let y = 0; y < res; y++) {
                if ((y & 1) === 0) yield;
                const v = y / res;
                for (let x = 0; x < res; x++) {
                    const u = x / res;
                    const qx = nz.fbm(u, v, 3, 3, offs[0], offs[1]);
                    const qy = nz.fbm(u, v, 3, 3, offs[2], offs[3]);
                    const i = y * res + x;
                    wu[i] = u + 0.14 * (qx - 0.5);
                    wv[i] = v + 0.14 * (qy - 0.5);
                    const d = nz.fbm(wu[i], wv[i], 2, octs, offs[4], offs[5]);
                    field[i] = d;
                    hist[Math.max(0, Math.min(255, Math.floor(d * 256)))]++;
                }
            }
            const pct = (share) => {
                let acc = 0;
                for (let b = 0; b < 256; b++) {
                    acc += hist[b];
                    if (acc >= share * res * res) return (b + 1) / 256;
                }
                return 1;
            };
            const lo = pct(0.5);
            const hi = Math.max(lo + 0.05, pct(0.97));
            for (let y = 0; y < res; y++) {
                if ((y & 1) === 0) yield;
                const v = y / res;
                for (let x = 0; x < res; x++) {
                    const u = x / res;
                    const i0 = y * res + x;
                    const uu = wu[i0];
                    const vv = wv[i0];
                    const dens = field[i0];
                    const dn = (dens - lo) / (hi - lo);
                    const band = bandAt(u, v, phase);
                    const bnz = band > 0.01 ? nz.fbm(uu, vv, 6, 3, offs[1], offs[4]) : 0.5;
                    // clouds only where the field is dense: half of the sky stays dark
                    let cloud = smooth(0, 1, dn);
                    cloud = cloud * cloud * (3 - 2 * cloud) * 0.85 + 0.15 * smooth(-0.4, 0.5, dn);
                    const ridge = nz.fbm(uu, vv, 4, 4, offs[3], offs[0]);
                    const lane = 1 - smooth(0, 0.075, Math.abs(ridge - 0.5));
                    const lane2 = 1 - smooth(0, 0.11, Math.abs(nz.fbm(uu, vv, 7, 3, offs[2], offs[5]) - 0.5));
                    cloud *= 1 - Math.min(0.92, 0.85 * lane + 0.4 * lane2);
                    // bright filaments along the ridges of a finer field: the cloud gets threads and a hard-edged grain
                    const fil = 1 - Math.abs(2 * nz.fbm(uu, vv, 10, 4, offs[4], offs[1]) - 1);
                    cloud *= Math.min(1.15, 0.62 + 0.75 * fil * fil * fil);
                    const tone = nz.fbm(u, v, 2, 3, offs[5], offs[2]);
                    const mixB = smooth(0.45, 0.75, tone) * 0.55;
                    const hot = smooth(1.06, 1.26, dn) * smooth(0.62, 0.8, nz.fbm(u, v, 9, 3, offs[0], offs[3]));
                    const bandGlow = band * (0.35 + 0.65 * smooth(0.25, 0.75, bnz)) * (1 - 0.7 * lane);
                    bandMap[y * res + x] = band * (0.3 + 0.7 * smooth(0.3, 0.8, bnz)) * (1 - 0.6 * lane);
                    const k = cloud * 0.24;
                    const wk = hot * hot * cloud * 0.5;
                    const i = (y * res + x) * 4;
                    let r = base[0] + (body[0] * (1 - mixB) + body2[0] * mixB) * k + warm[0] * wk + body[0] * bandGlow * 0.13;
                    let gg = base[1] + (body[1] * (1 - mixB) + body2[1] * mixB) * k + warm[1] * wk + body[1] * bandGlow * 0.13;
                    let b = base[2] + (body[2] * (1 - mixB) + body2[2] * mixB) * k + warm[2] * wk + body[2] * bandGlow * 0.13;
                    // soft shoulder so the brightest cloud cores never clip
                    r = Math.min(255, r * (1 - r / 900));
                    gg = Math.min(255, gg * (1 - gg / 900));
                    b = Math.min(255, b * (1 - b / 900));
                    px[i] = r;
                    px[i + 1] = gg;
                    px[i + 2] = b;
                    px[i + 3] = 255;
                }
            }
            yield;
            g.putImageData(img, 0, 0);
            yield;
            return { canvas: c, band: bandMap, phase, res, colours: col, focus: yield* focusOf(field, res, lo, hi) };
        }

        // Unit-square positions with a size class, a colour and a brightness; sorted by bucket on build.
        const STAR_COLOURS = [
            [255, 246, 234], [214, 226, 255], [255, 226, 180], [255, 198, 160], [186, 206, 255]
        ];
        const STAR_WEIGHTS = [0.34, 0.26, 0.2, 0.08, 0.12];
        const ALPHAS = [0.3, 0.5, 0.75, 1];

        function pickColour(rng) {
            let t = rng.next();
            for (let i = 0; i < STAR_WEIGHTS.length; i++) {
                t -= STAR_WEIGHTS[i];
                if (t <= 0) return i;
            }
            return 0;
        }

        // A layer: `max` stars, each a bucket of (colour, alpha class, size class).
        function buildStars(rng, max, sizes, alphaLo, alphaHi, accept) {
            const list = [];
            let guard = 0;
            while (list.length < max && guard < max * 30) {
                guard++;
                const u = rng.next();
                const v = rng.next();
                if (accept && rng.next() > accept(u, v)) continue;
                const a = rng.range(alphaLo, alphaHi);
                let ai = 0;
                while (ai < ALPHAS.length - 1 && ALPHAS[ai] < a) ai++;
                list.push({ u, v, ci: pickColour(rng), ai, si: rng.int(sizes.length) });
            }
            return { list, sizes };
        }

        function resOf(quality) {
            return quality === 'low' ? 320 : quality === 'medium' ? 512 : 768;
        }

        // The stars of a finished nebula picture (they take the picture's band as their acceptance map).
        function groundOf(rng, neb, res) {
            const band = neb.band;
            const bandAccept = (u, v) => 0.04 + 0.96 * band[Math.min(res - 1, Math.floor(v * res)) * res + Math.min(res - 1, Math.floor(u * res))];
            const layers = {
                band: buildStars(rng, 2600, [1], 0.2, 0.55, bandAccept),
                far: buildStars(rng, 1400, [1], 0.22, 0.7, null),
                mid: buildStars(rng, 420, [1, 1.4], 0.45, 0.95, null),
                near: buildStars(rng, 90, [1.6, 2.2], 0.6, 1, null)
            };
            const bright = [];
            for (let i = 0; i < 26; i++) {
                bright.push({ u: rng.next(), v: rng.next(), ci: pickColour(rng), size: rng.range(18, 54), spike: i < 5, ph: rng.range(0, 6.28) });
            }
            return { neb: neb.canvas, nebRes: res, layers, bright, focus: neb.focus, phase: neb.phase, clouds: null, bandPic: null };
        }

        function runAll(it) {
            let r = it.next();
            while (!r.done) r = it.next();
            return r.value;
        }

        function buildGround(rng, pal, quality) {
            const res = resOf(quality);
            return groundOf(rng, runAll(nebulaSteps(rng, pal, res)), res);
        }

        // ---- the painted clouds ----------------------------------------------------------------------------------
        // The galaxy's four painted clouds and its band, tinted once into canvases of their own and added over the nebula. The
        // pictures give the form only: a blurred copy of their alpha melts the outline, a slow noise lets parts of a cloud fade,
        // light above the local mean becomes the glowing rims; the colours are the ones of the sky palette.
        const CLOUD_W = { low: 480, medium: 720, high: 960, ultra: 1152 };
        const CLOUD_AT = [[0.10, -0.04], [0.60, 0.02], [0.04, 0.50], [0.56, 0.54]];
        const PIC_WAIT_MS = 1200;

        function planOf(where, quality) {
            if (!where || !ST.art || typeof ST.art.image !== 'function') return null;
            const all = paint(where.seed, where.g);
            const low = quality === 'low';
            return { spots: all.spots.slice(0, low ? 2 : 4), band: low ? null : all.band, where };
        }
        // The pictures of a plan: an array, null while they are still loading, false when one of them will not come.
        function picturesOf(plan) {
            if (typeof ST.art.ready === 'function' && !ST.art.ready()) return false;
            const ids = plan.spots.map((p) => p.pic).concat(plan.band ? [plan.band.pic] : []);
            const list = ids.map((id) => ST.art.image(id));
            if (list.every(Boolean)) return list;
            const lost = ids.some((id) => {
                const sh = ST.art.sheet(id);
                return !sh || sh.state === 'error';
            });
            return lost ? false : null;
        }

        function* tintSteps(img, nz, col, warmShare, gain, quality, isBand) {
            const w = CLOUD_W[quality] || 720;
            const h = Math.round(w / 1.5);
            const mk = (cw, ch) => {
                const c = mkCanvas(cw, ch);
                const x = c.getContext('2d', { willReadFrequently: true });
                x.imageSmoothingQuality = 'high';
                return { c, x };
            };
            const small = mk(48, 32);
            small.x.drawImage(img, 0, 0, 48, 32);
            const sm = small.x.getImageData(0, 0, 48, 32);
            const ox = nz.shift[0];
            const oy = nz.shift[1];
            nz.shift[0] += 7.7;
            for (let y = 0; y < 32; y++) {
                for (let x = 0; x < 48; x++) {
                    const i = (y * 48 + x) * 4;
                    const soft = sm.data[i + 3];
                    sm.data[i] = soft;
                    sm.data[i + 1] = 255 * (0.3 + 0.7 * smooth(0.36, 0.58, nz.fbm(x / 48, y / 48, 3, 3, ox, oy)));
                    sm.data[i + 2] = 255 * smooth(0.36, 0.64, nz.fbm(x / 48, y / 48, 2, 3, oy, ox));
                    sm.data[i + 3] = 255;
                }
            }
            small.x.putImageData(sm, 0, 0);
            const mask = mk(w, h);
            mask.x.drawImage(small.c, 0, 0, w, h);
            yield;
            const mid = mk(Math.round(w / 8), Math.round(h / 8));
            mid.x.drawImage(img, 0, 0, mid.c.width, mid.c.height);
            const blur = mk(w, h);
            blur.x.drawImage(mid.c, 0, 0, w, h);
            yield;
            const out = mk(w, h);
            out.x.drawImage(img, 0, 0, w, h);
            const od = out.x.getImageData(0, 0, w, h);
            yield;
            const md = mask.x.getImageData(0, 0, w, h).data;
            const bd = blur.x.getImageData(0, 0, w, h).data;
            yield;
            const px = od.data;
            const lum = (d, i) => (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
            for (let y = 0; y < h; y++) {
                if ((y & 15) === 0) yield;
                for (let x = 0; x < w; x++) {
                    const i = (y * w + x) * 4;
                    const a = px[i + 3] / 255;
                    if (a < 0.004) {
                        px[i] = 0;
                        px[i + 1] = 0;
                        px[i + 2] = 0;
                        px[i + 3] = 255;
                        continue;
                    }
                    const l = lum(px, i);
                    const form = Math.max(0, Math.min(1, (l - 0.5) / 0.48));
                    const cover = isBand ? a * gain : a * smooth(0.12, 0.92, md[i] / 255) * (md[i + 1] / 255) * gain;
                    const f2 = form * form;
                    const rim = smooth(0.02, 0.2, l - lum(bd, i)) * 0.6 + f2 * f2 * 0.8;
                    const wm = Math.min(1, isBand ? 0.35 + 0.4 * f2 : warmShare * (0.3 + 1.1 * md[i + 2] / 255));
                    const kb = cover * (0.2 + 0.8 * f2) * (isBand ? 0.20 : 0.24);
                    const kr = cover * rim * (isBand ? 0.24 : 0.34);
                    for (let c = 0; c < 3; c++) {
                        const v = (col.cool[c] + (col.warm[c] - col.cool[c]) * 0.3 * wm) * kb + (col.cool[c] + (col.warm[c] - col.cool[c]) * wm) * kr;
                        px[i + c] = Math.min(150, v);
                    }
                    px[i + 3] = 255;
                }
            }
            out.x.putImageData(od, 0, 0);
            yield;
            return out.c;
        }

        // Finishes a ground with its painted clouds (a generator like the nebula's).
        function* paintSteps(ground, plan, imgs, col, quality) {
            const rng = ST.rng.stream(plan.where.seed, 'sky-paint-2d', plan.where.g);
            const nz = makeNoise(rng);
            nz.shift = [rng.range(0, 30), rng.range(0, 30)];
            const list = [];
            for (let i = 0; i < plan.spots.length; i++) {
                const p = plan.spots[i];
                const canvas = yield* tintSteps(imgs[i], nz, col, p.warm, p.gain, quality, false);
                const at = CLOUD_AT[i];
                list.push({
                    canvas, u: ground.focus.u + at[0] + rng.range(-0.06, 0.06), v: ground.focus.v + at[1] + rng.range(-0.05, 0.05),
                    w: 0.54 * p.width / (92 * RAD), roll: p.roll, flip: p.flip
                });
            }
            ground.clouds = list;
            if (plan.band) ground.bandPic = yield* tintSteps(imgs[imgs.length - 1], nz, col, 0.5, plan.band.gain, quality, true);
        }

        // One tinted picture centred at (u, v) of the repeating sky picture of size S.
        function drawPiece(piece, u, v, w, roll, flip, par, S) {
            const org = nebulaOrigin(par, S);
            const half = w * 0.62;
            for (let x = org[0] + mod(u, 1) * S - S; x < W + half; x += S) {
                if (x < -half) continue;
                for (let y = org[1] + mod(v, 1) * S - S; y < H + half; y += S) {
                    if (y < -half) continue;
                    ctx.save();
                    ctx.translate(x, y);
                    ctx.rotate(roll);
                    if (flip) ctx.scale(-1, 1);
                    ctx.drawImage(piece, -w / 2, -w / 3, w, w / 1.5);
                    ctx.restore();
                }
            }
        }

        function drawPainted(S) {
            if (!cur.clouds) return;
            ctx.globalCompositeOperation = 'lighter';
            ctx.globalAlpha = 0.9;
            // the band crosses a tile from its upper left to its lower right corner (bandAt)
            if (cur.bandPic) drawPiece(cur.bandPic, cur.focus.u, cur.focus.u + cur.phase, S * 1.25, Math.PI / 4, false, 0.01, S);
            cur.clouds.forEach((c) => drawPiece(c.canvas, c.u, c.v, c.w * S, c.roll, c.flip, 0.014, S));
            ctx.globalAlpha = 1;
            ctx.globalCompositeOperation = 'source-over';
        }

        // The same picture in slices: unless wantPreview is false, a coarse preview at once (about a tenth of the work, the same seed and so the same clouds),
        // the full picture over the next frames, each slice at most SLICE_MS long. done(ground) is called when it is ready.
        const SLICE_MS = 5;
        const PREVIEW_RES = 112;

        function clock() {
            return root.performance && typeof root.performance.now === 'function' ? root.performance.now() : Date.now();
        }

        // where: { seed, g } of the galaxy, for its painted clouds; when their pictures do not arrive in time the sky does without them.
        function buildSliced(rng, pal, quality, done, wantPreview, where) {
            const res = resOf(quality);
            let preview = null;
            if (wantPreview !== false && res > PREVIEW_RES && ST.rng && typeof ST.rng.fromState === 'function' && typeof rng.state === 'function') {
                const lo = ST.rng.fromState(rng.state());
                preview = groundOf(lo, runAll(nebulaSteps(lo, pal, PREVIEW_RES)), PREVIEW_RES);
            }
            const plan = planOf(where, quality);
            if (plan) picturesOf(plan);          // ask early: they load while the nebula is computed
            let it = nebulaSteps(rng, pal, res);
            let ground = null;
            let until = 0;
            let timer = null;
            let dead = false;
            const job = {
                preview,
                get pending() {
                    return !dead && timer !== null;
                },
                cancel() {
                    dead = true;
                    if (timer !== null) root.clearTimeout(timer);
                    timer = null;
                }
            };
            function tick() {
                timer = null;
                if (dead) return;
                const t0 = clock();
                try {
                    if (it) {
                        let r = it.next();
                        while (!r.done && clock() - t0 < SLICE_MS) r = it.next();
                        if (!r.done) {
                            timer = root.setTimeout(tick, 0);
                            return;
                        }
                        if (!ground) {
                            ground = groundOf(rng, r.value, res);
                            ground.colours = r.value.colours;
                            until = plan ? t0 + PIC_WAIT_MS : 0;
                        } else until = 0;
                        it = null;
                    }
                    if (until) {
                        const imgs = picturesOf(plan);
                        if (imgs) it = paintSteps(ground, plan, imgs, ground.colours, quality);
                        if (imgs || (imgs === null && t0 < until)) {
                            timer = root.setTimeout(tick, imgs ? 0 : 40);
                            return;
                        }
                    }
                    dead = true;
                    done(ground);
                } catch (e) {
                    dead = true;
                    if (root.console && root.console.warn) root.console.warn('StarTrader view2d: sky failed', e);
                    if (ground) done(ground);          // the clouds failed, the sky itself is there
                }
            }
            timer = root.setTimeout(tick, 0);
            return job;
        }

        const starGlowCache = new Map();

        // A soft glow for a bright star, with fine tapering spikes on the brightest few.
        function starGlow(ci, spike) {
            const key = ci + (spike ? 's' : 'g');
            let c = starGlowCache.get(key);
            if (c) return c;
            const S = 128;
            c = mkCanvas(S, S);
            const g = c.getContext('2d');
            const col = STAR_COLOURS[ci];
            const rgb = col[0] + ',' + col[1] + ',' + col[2];
            const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
            gr.addColorStop(0, 'rgba(255,255,255,1)');
            gr.addColorStop(0.05, 'rgba(255,255,255,0.95)');
            gr.addColorStop(0.1, 'rgba(' + rgb + ',0.6)');
            gr.addColorStop(0.28, 'rgba(' + rgb + ',0.16)');
            gr.addColorStop(0.6, 'rgba(' + rgb + ',0.04)');
            gr.addColorStop(1, 'rgba(' + rgb + ',0)');
            g.fillStyle = gr;
            g.fillRect(0, 0, S, S);
            if (spike) {
                const h = g.createLinearGradient(0, 0, S, 0);
                h.addColorStop(0, 'rgba(' + rgb + ',0)');
                h.addColorStop(0.5, 'rgba(255,255,255,0.8)');
                h.addColorStop(1, 'rgba(' + rgb + ',0)');
                g.fillStyle = h;
                g.fillRect(0, S / 2 - 0.7, S, 1.4);
                const v = g.createLinearGradient(0, 0, 0, S);
                v.addColorStop(0, 'rgba(' + rgb + ',0)');
                v.addColorStop(0.5, 'rgba(255,255,255,0.8)');
                v.addColorStop(1, 'rgba(' + rgb + ',0)');
                g.fillStyle = v;
                g.fillRect(S / 2 - 0.7, 0, 1.4, S);
            }
            starGlowCache.set(key, c);
            return c;
        }

        // One star layer as rects grouped by colour: wrapped over the window plus a margin, snapped to device pixels.
        function drawStarLayer(layer, par, density, dprNow) {
            const pad = 8;
            const Pw = W + 2 * pad;
            const Ph = H + 2 * pad;
            const n = Math.min(layer.list.length, Math.round(density * Pw * Ph / 1e6));
            if (n <= 0) return;
            const offX = camX * cam.zoom * par;
            const offY = camY * cam.zoom * par;
            const buckets = new Map();
            for (let i = 0; i < n; i++) {
                const s = layer.list[i];
                let x = ((s.u * Pw - offX) % Pw + Pw) % Pw - pad;
                let y = ((s.v * Ph + offY) % Ph + Ph) % Ph - pad;
                x = Math.round(x * dprNow) / dprNow;
                y = Math.round(y * dprNow) / dprNow;
                const key = (s.ci * 4 + s.ai) * 4 + s.si;
                let b = buckets.get(key);
                if (!b) {
                    b = [];
                    buckets.set(key, b);
                }
                b.push(x, y, layer.sizes[s.si]);
            }
            buckets.forEach((b, key) => {
                const ai = Math.floor(key / 4) % 4;
                const ci = Math.floor(key / 16);
                const col = STAR_COLOURS[ci];
                ctx.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + ALPHAS[ai] + ')';
                for (let i = 0; i < b.length; i += 3) ctx.fillRect(b[i], b[i + 1], b[i + 2], b[i + 2]);
            });
        }

        // The nebula picture and the band's stars share one slow parallax; the picture is drawn at a fixed large size, so its
        // structure stays big and soft and its seams (it repeats) lie far apart.
        // Screen position of the picture's top left copy, in (-S, 0]: the focus of the picture sits at the screen centre while
        // the camera is at the star, and the picture drifts against the camera by `par`.
        function nebulaOrigin(par, S) {
            const f = cur.focus;
            return [-mod(f.u * S - W / 2 + camX * cam.zoom * par, S), -mod(f.v * S - H / 2 - camY * cam.zoom * par, S)];
        }

        function drawNebula(par) {
            const gd = cur;
            const S = Math.max(1800, Math.ceil(Math.max(W, H) * 1.6));
            const org = nebulaOrigin(par, S);
            const ox = org[0];
            const oy = org[1];
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            // each copy overlaps its neighbours by two pixels: no hairline where the picture repeats
            for (let x = ox; x < W; x += S) for (let y = oy; y < H; y += S) ctx.drawImage(gd.neb, x - 1, y - 1, S + 2, S + 2);
            return S;
        }

        // Stars of the galaxy's band: the same wrap as the picture, so they stay glued to it.
        function drawBandStars(par, S, dprNow) {
            const layer = cur.layers.band;
            const org = nebulaOrigin(par, S);
            const ox = org[0];
            const oy = org[1];
            const buckets = new Map();
            for (let t = 0; t < layer.list.length; t++) {
                const s = layer.list[t];
                for (let bx = ox; bx < W; bx += S) {
                    const x = Math.round((bx + s.u * S) * dprNow) / dprNow;
                    if (x < -2 || x > W) continue;
                    for (let by = oy; by < H; by += S) {
                        const y = Math.round((by + s.v * S) * dprNow) / dprNow;
                        if (y < -2 || y > H) continue;
                        const key = s.ci * 4 + s.ai;
                        let b = buckets.get(key);
                        if (!b) {
                            b = [];
                            buckets.set(key, b);
                        }
                        b.push(x, y);
                    }
                }
            }
            buckets.forEach((b, key) => {
                const col = STAR_COLOURS[Math.floor(key / 4)];
                ctx.fillStyle = 'rgba(' + col[0] + ',' + col[1] + ',' + col[2] + ',' + ALPHAS[key % 4] + ')';
                for (let i = 0; i < b.length; i += 2) ctx.fillRect(b[i], b[i + 1], 1, 1);
            });
        }

        function drawBrightStars(par) {
            const gd = cur;
            const pad = 60;
            const Pw = W + 2 * pad;
            const Ph = H + 2 * pad;
            const n = Math.min(gd.bright.length, Math.max(4, Math.round(12 * Pw * Ph / 1e6)));
            const offX = camX * cam.zoom * par;
            const offY = camY * cam.zoom * par;
            ctx.globalCompositeOperation = 'lighter';
            for (let i = 0; i < n; i++) {
                const s = gd.bright[i];
                const x = ((s.u * Pw - offX) % Pw + Pw) % Pw - pad;
                const y = ((s.v * Ph + offY) % Ph + Ph) % Ph - pad;
                const tw = cam.reduced ? 1 : 0.88 + 0.12 * Math.sin(R.now / 1300 + s.ph);
                const size = s.size * (s.spike ? 1.5 : 1);
                ctx.globalAlpha = (s.spike ? 0.9 : 0.75) * tw;
                ctx.drawImage(starGlow(s.ci, s.spike), x - size / 2, y - size / 2, size, size);
            }
            ctx.globalAlpha = 1;
            ctx.globalCompositeOperation = 'source-over';
        }

        // Draws the whole sky of a built ground (null: the bare sky colour) for the camera of this frame.
        function draw(ground, skyColour) {
            W = cam.W;
            H = cam.H;
            camX = cam.x;
            camY = cam.y;
            cur = ground;
            ctx.globalAlpha = 1;
            ctx.fillStyle = skyColour || '#02030a';
            ctx.fillRect(0, 0, W, H);
            if (!cur) return;
            const low = cam.quality === 'low';
            const dprNow = Math.max(1, cam.dpr || 1);
            const S = drawNebula(0.01);
            drawPainted(S);
            drawBandStars(0.01, S, dprNow);
            drawStarLayer(cur.layers.far, 0.02, 900, dprNow);
            if (!low) drawStarLayer(cur.layers.mid, 0.045, 260, dprNow);
            drawStarLayer(cur.layers.near, 0.1, low ? 30 : 55, dprNow);
            if (!low) drawBrightStars(0.03);
        }

        return {
            build: buildGround,
            buildSliced,
            draw,
            reset() {
                starGlowCache.clear();
            }
        };
    }

    ST.view2dSky = { create, paint };
})(typeof window !== 'undefined' ? window : globalThis);

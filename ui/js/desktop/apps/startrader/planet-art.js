/* StarTrader planet art: cached planet textures, time-sliced generation, lit 2D spheres, rings, atmosphere and thumbs. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const PIXEL_CAP = 32 * 1024 * 1024;
    const SPHERE_MAX = 32;
    const SPHERE_BYTES = 40 * 1024 * 1024;
    const DIAMS = [32, 48, 64, 96, 128, 192, 256, 384, 512, 768, 1024];
    const SURFACE = 512;            // the surface every sphere is painted from
    const FINE = 1024;              // the surface of a planet that fills the picture, from FINE_FROM pixels on, once somebody asked for it
    const FINE_FROM = 440;
    const SLICE_MS = 4;
    const MARGIN = 0.06;
    const TWO_PI = Math.PI * 2;
    const THUMB_MAX = 64;
    const STAND_IN = 128;
    const AMBIENT = 0.15;           // the night side keeps this share of the surface colour (starlight and glow of the sky)

    const pixelCache = new Map();       // key -> { pix, tex, bytes, bodyId }
    let pixelBytes = 0;
    const sphereCache = new Map();      // key -> { canvas, D, bytes }
    let sphereBytes = 0;
    const thumbs = new Map();           // id|px -> canvas
    const queue = [];                   // request items, FIFO
    const byKey = new Map();            // key -> request item
    let running = null;
    let timer = 0;
    const renderQueue = [];             // sliced sphere renders
    const renderKeys = new Set();
    let renderTimer = 0;
    const listeners = new Set();
    const ringCache = new Map();
    const keyMemo = new Map();          // body id -> Map(numeric key -> { key, base, tail })
    let epoch = 0;

    function now() {
        return root.performance && typeof root.performance.now === 'function' ? root.performance.now() : Date.now();
    }

    function PP() {
        return ST.planetPixels;
    }

    function validBody(body) {
        return !!body && typeof body === 'object' && PP() && PP().KINDS.indexOf(body.kind) >= 0 && body.kind !== 'station';
    }

    // A canvas ELEMENT whenever a document exists (callers may put results into the page); OffscreenCanvas is the
    // working surface only where there is no document.
    function newCanvas(w, h) {
        if (root.document && typeof root.document.createElement === 'function') {
            const c = root.document.createElement('canvas');
            c.width = w;
            c.height = h;
            return c;
        }
        if (typeof root.OffscreenCanvas === 'function') return new root.OffscreenCanvas(w, h);
        return null;
    }

    function toCanvas(buf, w, h) {
        const c = newCanvas(w, h);
        const g = c.getContext('2d');
        let img;
        if (typeof root.ImageData === 'function') img = new root.ImageData(new Uint8ClampedArray(buf.buffer, buf.byteOffset, buf.length), w, h);
        else {
            img = g.createImageData(w, h);
            img.data.set(buf);
        }
        g.putImageData(img, 0, 0);
        return c;
    }

    function onChange(fn) {
        if (typeof fn !== 'function') return function () {};
        listeners.add(fn);
        return function () {
            listeners.delete(fn);
        };
    }

    function notify(id) {
        Array.from(listeners).forEach(function (fn) {
            try {
                fn(id);
            } catch (e) {
                console.error('startrader planet art: listener failed', e);
            }
        });
    }

    // ---- pixel cache ---------------------------------------------------------------------------------------
    function bytesOf(p) {
        return p.map.length + (p.emissive ? p.emissive.length : 0) + (p.clouds ? p.clouds.length : 0);
    }

    function storePixels(key, pix, bodyId) {
        const old = pixelCache.get(key);
        if (old) {
            pixelBytes -= old.bytes;
            pixelCache.delete(key);
        }
        const ent = { pix: pix, tex: null, bytes: bytesOf(pix), bodyId: bodyId };
        pixelCache.set(key, ent);
        pixelBytes += ent.bytes;
        while (pixelBytes > PIXEL_CAP && pixelCache.size > 1) {
            const first = pixelCache.keys().next().value;
            if (first === key) break;
            pixelBytes -= pixelCache.get(first).bytes;
            pixelCache.delete(first);
        }
        return ent;
    }

    function cached(body, size) {
        if (!validBody(body)) return null;
        const key = PP().key(body, size);
        const ent = pixelCache.get(key);
        if (ent) {
            pixelCache.delete(key);
            pixelCache.set(key, ent);
        }
        return ent || null;
    }

    function pixels(body, size) {
        if (!validBody(body)) return null;
        const hit = cached(body, size);
        if (hit) return hit.pix;
        const pix = PP().pixels(body, size);
        if (!pix) return null;
        storePixels(PP().key(body, size), pix, body.id);
        return pix;
    }

    function textureOf(ent) {
        if (!ent.tex) {
            const p = ent.pix;
            ent.tex = {
                map: toCanvas(p.map, p.w, p.h),
                emissive: p.emissive ? toCanvas(p.emissive, p.w, p.h) : null,
                clouds: p.clouds ? toCanvas(p.clouds, p.w, p.h) : null,
                ring: p.ring, tilt: p.tilt, atmo: p.atmo, mean: p.mean
            };
        }
        return ent.tex;
    }

    function texture(body, size) {
        try {
            if (!validBody(body)) return null;
            if (!pixels(body, size)) return null;
            return textureOf(cached(body, size));
        } catch (e) {
            return null;
        }
    }

    // ---- time-sliced generation ----------------------------------------------------------------------------
    function finishItem(item, tex) {
        byKey.delete(item.key);
        const at = queue.indexOf(item);
        if (at >= 0) queue.splice(at, 1);
        if (running === item) running = null;
        item.resolve(tex);
    }

    // The finished pixels become canvases in bands of rows, a few milliseconds per turn, so that no single task
    // holds the page for a whole texture (putImageData of a large map in one call is the long task).
    const BAND_ROWS = 48;

    function bandJob(buf, w, h) {
        const c = newCanvas(w, h);
        const g = c ? c.getContext('2d') : null;
        return { c: c, g: g, buf: buf, w: w, h: h, row: 0 };
    }

    function bandStep(b) {
        const n = Math.min(BAND_ROWS, b.h - b.row);
        const sub = new Uint8ClampedArray(b.buf.buffer, b.buf.byteOffset + b.row * b.w * 4, n * b.w * 4);
        let img;
        if (typeof root.ImageData === 'function') img = new root.ImageData(sub, b.w, n);
        else {
            img = b.g.createImageData(b.w, n);
            img.data.set(sub);
        }
        b.g.putImageData(img, 0, b.row);
        b.row += n;
        return b.row >= b.h;
    }

    // One turn of the finishing phase: returns true when the texture is complete and stored.
    function finishSlice(item, t0) {
        const fin = item.fin;
        const p = fin.pix;
        while (fin.at < fin.layers.length) {
            const L = fin.layers[fin.at];
            if (!L.job) {
                if (!L.buf) {
                    fin.at++;
                    continue;
                }
                L.job = bandJob(L.buf, p.w, p.h);
                if (!L.job.g) {
                    fin.at++;
                    continue;
                }
            }
            if (bandStep(L.job)) fin.at++;
            if (now() - t0 >= SLICE_MS) return false;
        }
        const ent = storePixels(item.key, p, item.body.id);
        ent.tex = {
            map: fin.layers[0].job ? fin.layers[0].job.c : null,
            emissive: fin.layers[1].job ? fin.layers[1].job.c : null,
            clouds: fin.layers[2].job ? fin.layers[2].job.c : null,
            ring: p.ring, tilt: p.tilt, atmo: p.atmo, mean: p.mean
        };
        notify(item.body.id);
        finishItem(item, ent.tex);
        return true;
    }

    // The fine surfaces take seconds: they wait while anything else is asked for.
    function nextItem() {
        if (running && !running.fine) return running;
        return queue.find(function (it) { return !it.fine; }) || running || queue[0];
    }

    function runSlice() {
        timer = 0;
        const item = nextItem();
        if (!item) return;
        running = item;
        if (item.cancelled) {
            finishItem(item, null);
        } else {
            const hit = pixelCache.get(item.key);
            if (hit) {
                finishItem(item, textureOf(hit));
            } else {
                const t0 = now();
                let done = false;
                try {
                    if (!item.fin) {
                        // one row per clock check: a row of a large map costs a few milliseconds
                        while (!done && now() - t0 < SLICE_MS) done = item.job.step(1);
                        if (done) {
                            const pix = item.job.result();
                            if (pix) item.fin = { pix: pix, at: 0, layers: [{ buf: pix.map }, { buf: pix.emissive }, { buf: pix.clouds }] };
                            else finishItem(item, null);
                        }
                    } else finishSlice(item, t0);
                } catch (e) {
                    finishItem(item, null);
                }
            }
        }
        if (queue.length || running) timer = setTimeout(runSlice, 0);
    }

    function request(body, size, signal) {
        if (!validBody(body)) return Promise.resolve(null);
        const key = PP().key(body, size);
        const hit = pixelCache.get(key);
        if (hit) return Promise.resolve(textureOf(hit));
        const dup = byKey.get(key);
        if (dup) {
            attachSignal(dup, signal);
            return dup.promise;
        }
        const job = PP().job(body, size);
        if (!job) return Promise.resolve(null);
        const item = { key: key, body: body, job: job, fine: PP().snap(size) > SURFACE, cancelled: false, live: 0, promise: null, resolve: null };
        item.promise = new Promise(function (resolve) {
            item.resolve = resolve;
        });
        byKey.set(key, item);
        queue.push(item);
        attachSignal(item, signal);
        if (!timer) timer = setTimeout(runSlice, 0);
        return item.promise;
    }

    function attachSignal(item, signal) {
        item.live++;
        if (!signal) return;
        const abort = function () {
            item.live--;
            if (item.live > 0) return;
            item.cancelled = true;
            if (running !== item) finishItem(item, null);
        };
        if (signal.aborted) abort();
        else if (typeof signal.addEventListener === 'function') signal.addEventListener('abort', abort, { once: true });
    }

    // ---- sphere rendering ----------------------------------------------------------------------------------
    function rgb(hex) {
        return ST.util.rgb(hex);
    }

    function smoothstep(a, b, x) {
        const t = x <= a ? 0 : x >= b ? 1 : (x - a) / (b - a);
        return t * t * (3 - 2 * t);
    }

    function startRender(pix, d, light, rot, night, atmoOn, lava) {
        const margin = Math.max(1, Math.ceil(d * MARGIN));
        const D = d + 2 * margin;
        const L = [Math.cos(light), Math.sin(light), 0.35];
        const ln = Math.sqrt(L[0] * L[0] + L[1] * L[1] + L[2] * L[2]);
        return {
            pix: pix, d: d, D: D, R: d / 2, c: D / 2, row: 0, data: new Uint8ClampedArray(D * D * 4),
            Lx: L[0] / ln, Ly: L[1] / ln, Lz: L[2] / ln, rot: rot, night: night, lava: lava,
            atmo: atmoOn && pix.atmo ? rgb(pix.atmo) : null, ct: Math.cos(pix.tilt), st: Math.sin(pix.tilt),
            bilinear: d > pix.w / 4
        };
    }

    function sampleInto(arr, w, h, u, v, bilinear, out) {
        const fx = u * w;
        const fy = v * h;
        if (!bilinear) {
            let i = Math.floor(fx) % w;
            if (i < 0) i += w;
            let j = Math.floor(fy);
            j = j < 0 ? 0 : j >= h ? h - 1 : j;
            const o = (j * w + i) * 4;
            out[0] = arr[o];
            out[1] = arr[o + 1];
            out[2] = arr[o + 2];
            out[3] = arr[o + 3];
            return;
        }
        const gx = fx - 0.5;
        const gy = fy - 0.5;
        let i0 = Math.floor(gx);
        let j0 = Math.floor(gy);
        const ax = gx - i0;
        const ay = gy - j0;
        i0 = ((i0 % w) + w) % w;
        const i1 = (i0 + 1) % w;
        const j1 = j0 + 1 > h - 1 ? h - 1 : j0 + 1;
        j0 = j0 < 0 ? 0 : j0 > h - 1 ? h - 1 : j0;
        const a = (j0 * w + i0) * 4;
        const b = (j0 * w + i1) * 4;
        const c = (j1 * w + i0) * 4;
        const e = (j1 * w + i1) * 4;
        for (let k = 0; k < 4; k++) {
            const top = arr[a + k] + (arr[b + k] - arr[a + k]) * ax;
            const bot = arr[c + k] + (arr[e + k] - arr[c + k]) * ax;
            out[k] = top + (bot - top) * ay;
        }
    }

    function renderRows(rd, maxMs) {
        const t0 = now();
        const p = rd.pix;
        const sa = [0, 0, 0, 0];
        const sc = [0, 0, 0, 0];
        const se = [0, 0, 0, 0];
        const R = rd.R;
        const D = rd.D;
        while (rd.row < D) {
            const y = rd.row++;
            for (let x = 0; x < D; x++) {
                const dx = x + 0.5 - rd.c;
                const dy = y + 0.5 - rd.c;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const o = (y * D + x) * 4;
                const rr = dist / R;
                if (rr > 1.0 + MARGIN + 0.01) continue;
                let nx = dx / R;
                let ny = dy / R;
                if (rr > 1) {
                    nx /= rr;
                    ny /= rr;
                }
                const nz = rr >= 1 ? 0 : Math.sqrt(1 - rr * rr);
                const ndl = nx * rd.Lx + ny * rd.Ly + nz * rd.Lz;
                const lit = smoothstep(-0.05, 0.12, ndl);
                if (rr > 1) {
                    // atmosphere rim outside the disc
                    if (rd.atmo && rr <= 1 + MARGIN) {
                        const t = (rr - 1) / MARGIN;
                        const litRim = smoothstep(-0.05, 0.12, nx * rd.Lx + ny * rd.Ly);
                        const a = (1 - t) * (1 - t) * (0.12 + 0.43 * litRim);
                        const edge = Math.min(1, Math.max(0, (R * (1 + MARGIN) - dist) + 0.5));
                        rd.data[o] = rd.atmo[0];
                        rd.data[o + 1] = rd.atmo[1];
                        rd.data[o + 2] = rd.atmo[2];
                        rd.data[o + 3] = a * edge * 255;
                    }
                    continue;
                }
                const diffuse = AMBIENT + (1 - AMBIENT) * Math.max(0, ndl);
                const limb = 0.55 + 0.45 * Math.sqrt(nz);
                const tx = nx * rd.ct - ny * rd.st;
                const ty = nx * rd.st + ny * rd.ct;
                const lon = Math.atan2(tx, nz) + rd.rot;
                const lat = Math.asin(Math.max(-1, Math.min(1, -ty)));
                let u = (lon + Math.PI) / TWO_PI;
                u -= Math.floor(u);
                const v = (Math.PI / 2 - lat) / Math.PI;
                sampleInto(p.map, p.w, p.h, u, v, rd.bilinear, sa);
                const k = diffuse * limb;
                let r = sa[0] * k;
                let g = sa[1] * k;
                let b = sa[2] * k;
                if (p.clouds) {
                    sampleInto(p.clouds, p.w, p.h, u, v, rd.bilinear, sc);
                    const ca = sc[3] / 255;
                    r += (sc[0] * k - r) * ca;
                    g += (sc[1] * k - g) * ca;
                    b += (sc[2] * k - b) * ca;
                }
                if (rd.night && p.emissive) {
                    sampleInto(p.emissive, p.w, p.h, u, v, rd.bilinear, se);
                    const f = (1 - lit) + (rd.lava ? 0.6 * lit : 0);
                    r += se[0] * f;
                    g += se[1] * f;
                    b += se[2] * f;
                }
                if (rd.atmo) {
                    const glow = Math.pow(1 - nz, 3) * 0.45 * (0.25 + 0.75 * lit);
                    r += (rd.atmo[0] - r) * glow;
                    g += (rd.atmo[1] - g) * glow;
                    b += (rd.atmo[2] - b) * glow;
                }
                rd.data[o] = r;
                rd.data[o + 1] = g;
                rd.data[o + 2] = b;
                rd.data[o + 3] = Math.min(1, Math.max(0, R - dist + 0.5)) * 255;
            }
            if (maxMs && (y & 3) === 3 && now() - t0 >= maxMs) break;
        }
        return rd.row >= D;
    }

    function finishRender(key, rd) {
        const c = newCanvas(rd.D, rd.D);
        const g = c.getContext('2d');
        let img;
        if (typeof root.ImageData === 'function') img = new root.ImageData(rd.data, rd.D, rd.D);
        else {
            img = g.createImageData(rd.D, rd.D);
            img.data.set(rd.data);
        }
        g.putImageData(img, 0, 0);
        const ent = { canvas: c, D: rd.D, sphereD: rd.d, bytes: rd.D * rd.D * 4 };
        const old = sphereCache.get(key);
        if (old) {
            sphereBytes -= old.bytes;
            sphereCache.delete(key);
        }
        sphereCache.set(key, ent);
        sphereBytes += ent.bytes;
        while ((sphereCache.size > SPHERE_MAX || sphereBytes > SPHERE_BYTES) && sphereCache.size > 1) {
            const first = sphereCache.keys().next().value;
            sphereBytes -= sphereCache.get(first).bytes;
            sphereCache.delete(first);
        }
        return ent;
    }

    function renderSlice() {
        renderTimer = 0;
        const job = renderQueue[0];
        if (!job) return;
        let done = false;
        try {
            done = renderRows(job.rd, SLICE_MS);
        } catch (e) {
            done = true;
            job.failed = true;
        }
        if (done) {
            renderQueue.shift();
            renderKeys.delete(job.key);
            if (!job.failed) {
                finishRender(job.key, job.rd);
                notify(job.bodyId);
            }
        }
        if (renderQueue.length) renderTimer = setTimeout(renderSlice, 0);
    }

    function pickDiameter(r) {
        const want = 2 * r;
        for (let i = 0; i < DIAMS.length; i++) {
            if (DIAMS[i] >= want) return DIAMS[i];
        }
        return DIAMS[DIAMS.length - 1];
    }

    // The plain sphere that stands in while a planet's surface is being made: the kind's own colour, lit from the star's
    // side with a soft terminator and a dim night side, so it never shows as a black disc.
    function drawFallback(ctx, body, x, y, r, light, mean) {
        const kind = body && body.kind;
        const base = mean || (PP() && PP().LAND0 && PP().LAND0[kind]) || '#777777';
        const lx = Math.cos(light);
        const ly = Math.sin(light);
        const g = ctx.createRadialGradient(x + lx * r * 0.5, y + ly * r * 0.5, r * 0.08, x + lx * r * 0.15, y + ly * r * 0.15, r * 1.25);
        g.addColorStop(0, ST.util.mixHex(base, '#ffffff', 0.2));
        g.addColorStop(0.45, base);
        g.addColorStop(0.8, ST.util.shadeHex(base, -0.62));
        g.addColorStop(1, ST.util.shadeHex(base, -0.8));
        ctx.beginPath();
        ctx.arc(x, y, r, 0, TWO_PI);
        ctx.fillStyle = g;
        ctx.fill();
        const atmo = PP() && PP().ATMO[kind];
        if (atmo) {
            ctx.beginPath();
            ctx.arc(x, y, r * 1.015, 0, TWO_PI);
            ctx.strokeStyle = atmo;
            ctx.globalAlpha = 0.3;
            ctx.lineWidth = Math.max(1, r * 0.04);
            ctx.stroke();
            ctx.globalAlpha = 1;
        }
    }

    function ringBands(body) {
        const key = body.id + '|' + body.seed;
        let bands = ringCache.get(key);
        if (!bands) {
            const rng = ST.rng.stream(body.seed, 'ring');
            bands = [];
            for (let i = 0; i < 48; i++) bands.push({ t: (i + rng.next() * 0.8) / 48, a: 0.25 + rng.next() * 0.45 });
            if (ringCache.size > 64) ringCache.clear();
            ringCache.set(key, bands);
        }
        return bands;
    }

    function drawRing(ctx, body, x, y, r, ring, tilt, front) {
        const bands = ringBands(body);
        const q = 0.32 + 0.2 * Math.abs(tilt);
        if (bands.colorKey !== ring.color) {
            const rgbc = rgb(ring.color);
            for (let i = 0; i < bands.length; i++) {
                bands[i].s = 'rgba(' + rgbc[0] + ',' + rgbc[1] + ',' + rgbc[2] + ',' + bands[i].a.toFixed(2) + ')';
            }
            bands.colorKey = ring.color;
        }
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(tilt);
        const step = (ring.outer - ring.inner) / 48;
        for (let i = 0; i < bands.length; i++) {
            const rad = (ring.inner + (ring.outer - ring.inner) * bands[i].t) * r;
            ctx.beginPath();
            ctx.ellipse(0, 0, rad, rad * q, 0, front ? 0 : Math.PI, front ? Math.PI : TWO_PI);
            ctx.strokeStyle = bands[i].s;
            ctx.lineWidth = Math.max(1, step * r * 1.15);
            ctx.stroke();
        }
        ctx.restore();
    }

    // Cache keys are built once per (body, diameter, light, rotation, flags); the render loop only does a numeric lookup.
    function keyOf(id, d, lightQ, rotQ, night, atmoOn, fine) {
        let per = keyMemo.get(id);
        if (!per) {
            if (keyMemo.size > 128) keyMemo.clear();
            per = new Map();
            keyMemo.set(id, per);
        }
        const num = (((((d * 64 + lightQ) * 128 + rotQ) * 2 + (night ? 1 : 0)) * 2) + (atmoOn ? 1 : 0)) * 2 + (fine ? 1 : 0);
        let mk = per.get(num);
        if (!mk) {
            const base = id + '|';
            const tail = '|' + lightQ + '|' + rotQ + '|' + (night ? 1 : 0) + '|' + (atmoOn ? 1 : 0) + (fine ? '|f' : '');
            mk = { base: base, tail: tail, key: base + d + tail };
            if (per.size > 256) per.clear();
            per.set(num, mk);
        }
        return mk;
    }

    function sphere(ctx, body, x, y, r, opts) {
        const o = opts || {};
        try {
            if (!PP() || !body || typeof body !== 'object' || PP().KINDS.indexOf(body.kind) < 0 || body.kind === 'station') return false;
            if (!(r > 0)) return false;
            const light = typeof o.light === 'number' ? o.light : -3 * Math.PI / 4;
            const rot = typeof o.rot === 'number' ? o.rot : 0;
            const night = o.night !== false;
            const atmoOn = o.atmosphere !== false;
            const ent = cached(body, SURFACE);
            const wantRing = o.ring !== false && !!body.rings;
            const ringP = ent && ent.pix.ring ? ent.pix.ring : { inner: 1.35, outer: 2.0, color: '#cbbf9f' };
            const tilt = ent ? ent.pix.tilt : 0;
            if (wantRing) drawRing(ctx, body, x, y, r, ringP, tilt, false);
            let real = false;
            if (!ent) {
                request(body, SURFACE);
                drawFallback(ctx, body, x, y, r, light, null);
            } else {
                // o.px: how many pixels of the canvas one unit of r covers
                const d = pickDiameter(r * (o.px > 0 ? o.px : 1));
                const fine = d >= FINE_FROM ? cached(body, FINE) : null;
                const pix = fine ? fine.pix : ent.pix;
                const lightQ = (((Math.round(light / TWO_PI * 64) % 64) + 64) % 64);
                const rotQ = (((Math.round(rot / TWO_PI * 128) % 128) + 128) % 128);
                const key = keyOf(body.id, d, lightQ, rotQ, night, atmoOn, !!fine).key;
                let hit = sphereCache.get(key);
                if (!hit && (d <= 256 || o.sync)) {
                    hit = finishRender(key, (function () {
                        const rd = startRender(pix, d, lightQ / 64 * TWO_PI, rotQ / 128 * TWO_PI, night, atmoOn, body.kind === 'lava');
                        renderRows(rd, 0);
                        return rd;
                    })());
                } else if (!hit && !renderKeys.has(key)) {
                    renderKeys.add(key);
                    renderQueue.push({
                        key: key, bodyId: body.id,
                        rd: startRender(pix, d, lightQ / 64 * TWO_PI, rotQ / 128 * TWO_PI, night, atmoOn, body.kind === 'lava')
                    });
                    if (!renderTimer) renderTimer = setTimeout(renderSlice, 0);
                }
                if (!hit) {
                    const plain = keyOf(body.id, d, lightQ, rotQ, night, atmoOn, false);
                    for (let i = DIAMS.indexOf(d); i >= 0 && !hit; i--) hit = sphereCache.get(plain.base + DIAMS[i] + plain.tail);
                }
                if (!hit && d > STAND_IN) {
                    // a large sphere is still being painted: a small one, painted at once, stands in so the planet never flashes plain
                    hit = finishRender(keyOf(body.id, STAND_IN, lightQ, rotQ, night, atmoOn, false).key, (function () {
                        const rd = startRender(ent.pix, STAND_IN, lightQ / 64 * TWO_PI, rotQ / 128 * TWO_PI, night, atmoOn, body.kind === 'lava');
                        renderRows(rd, 0);
                        return rd;
                    })());
                }
                if (hit) {
                    drawCached(ctx, hit, x, y, r);
                    real = true;
                    const own = sphereCache.get(key);
                    if (own) {
                        sphereCache.delete(key);
                        sphereCache.set(key, own);
                    }
                } else {
                    drawFallback(ctx, body, x, y, r, light, ent.pix.mean);
                }
            }
            if (wantRing) drawRing(ctx, body, x, y, r, ringP, tilt, true);
            return real;
        } catch (e) {
            return false;
        }
    }

    function drawCached(ctx, hit, x, y, r) {
        // the canvas holds the sphere plus a margin on every side; the sphere itself spans hit.d pixels
        const span = hit.D * (2 * r) / hit.sphereD;
        ctx.drawImage(hit.canvas, x - span / 2, y - span / 2, span, span);
    }

    function thumb(body, px) {
        const size = Math.max(8, Math.round(px || 64));
        const key = (body && body.id) + '|' + size;
        let c = thumbs.get(key);
        if (c) {
            thumbs.delete(key);
            thumbs.set(key, c);
            return c;
        }
        c = newCanvas(size, size);
        thumbs.set(key, c);
        while (thumbs.size > THUMB_MAX) thumbs.delete(thumbs.keys().next().value);
        const paint = function () {
            const g = c.getContext('2d');
            if (!g) return false;
            g.clearRect(0, 0, size, size);
            return sphere(g, body, size / 2, size / 2, size / 2 / (1 + MARGIN), { light: -3 * Math.PI / 4, rot: 0, ring: false, sync: true });
        };
        if (!paint() && validBody(body)) {
            const my = epoch;
            request(body, SURFACE).then(function (tex) {
                if (tex && my === epoch && thumbs.get(key) === c) {
                    paint();
                    notify(body.id);
                }
            });
        }
        return c;
    }

    function clear() {
        epoch++;
        if (timer) clearTimeout(timer);
        if (renderTimer) clearTimeout(renderTimer);
        timer = 0;
        renderTimer = 0;
        const items = queue.slice();
        if (running && items.indexOf(running) < 0) items.push(running);
        queue.length = 0;
        byKey.clear();
        running = null;
        items.forEach(function (it) {
            it.resolve(null);
        });
        renderQueue.length = 0;
        renderKeys.clear();
        pixelCache.clear();
        pixelBytes = 0;
        sphereCache.clear();
        sphereBytes = 0;
        thumbs.clear();
        ringCache.clear();
        keyMemo.clear();
    }

    ST.planetArt = {
        texture: texture, sphere: sphere, thumb: thumb, starColor: function (cls) {
            return PP().starColor(cls);
        }, pixels: pixels, request: request, onChange: onChange, clear: clear
    };
})(typeof window !== 'undefined' ? window : globalThis);

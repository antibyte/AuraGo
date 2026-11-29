/* StarTrader ship art: ship sprites from the model renders with the livery hue shift, generated silhouettes as fallback. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const VIEWS = { top: true, side: true, hero: true };
    const FILE_RE = /^[a-z0-9-]+\.webp$/;
    const HEX_RE = /^#[0-9a-fA-F]{6}$/;
    const MAX_LOADS = 4;
    const RETRY_MS = 15000;
    const TINT_MAX = 48;
    const TINT_BYTES = 64 * 1024 * 1024;
    const BASE_MAX = 28;
    const FRAME_JOBS = 4;
    const FRAME_MS = 6;
    const SIL = { top: [128, 128, 112], side: [160, 64, 144], hero: [128, 128, 112] };
    const CARGO = { mule: 1, packhorse: 1, leviathan: 1, argosy: 1 };
    const LONG = { caravel: 1, warden: 1, marauder: 1, bastion: 1 };

    let lastManifest = null;
    const listeners = new Set();
    const images = new Map();        // url -> { state, img, errorAt, retried }
    const loadQ = [];
    let loading = 0;
    const bases = new Map();         // hull|view -> { canvas, w, h, mask, maskState, bytes }
    const tinted = new Map();        // hull|view|a|b -> { canvas, bytes }
    let tintBytes = 0;
    const silhouettes = new Map();   // key -> canvas
    const whites = new WeakMap();    // canvas -> white silhouette canvas
    const jobQ = [];                 // deferred recolour jobs
    const jobKeys = new Set();
    let frameJobs = 0;
    let frameMs = 0;
    let frameArmed = false;
    let epoch = 0;
    const infos = new Map();         // hull|view -> the finished info record (dropped whenever anything changes)

    function ver() {
        return encodeURIComponent(root.BUILD_VERSION || root.AURAGO_BUILD_VERSION || 'dev');
    }

    function now() {
        return root.performance && typeof root.performance.now === 'function' ? root.performance.now() : Date.now();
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

    function onChange(fn) {
        if (typeof fn !== 'function') return function () {};
        listeners.add(fn);
        return function () {
            listeners.delete(fn);
        };
    }

    function notify(id) {
        infos.clear();
        Array.from(listeners).forEach(function (fn) {
            try {
                fn(id);
            } catch (e) {
                console.error('startrader ship art: listener failed', e);
            }
        });
    }

    function raf(fn) {
        if (typeof root.requestAnimationFrame === 'function') root.requestAnimationFrame(fn);
        else setTimeout(fn, 16);
    }

    // ---- the livery rule (Part 0.9) -----------------------------------------------------------------------
    function rgb2hsv(r, g, b) {
        r /= 255;
        g /= 255;
        b /= 255;
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        const d = max - min;
        let h = 0;
        if (d > 0) {
            if (max === r) h = ((g - b) / d) % 6;
            else if (max === g) h = (b - r) / d + 2;
            else h = (r - g) / d + 4;
            h /= 6;
            if (h < 0) h += 1;
        }
        return [h, max > 0 ? d / max : 0, max];
    }

    function hsv2rgb(h, s, v) {
        const i = Math.floor(h * 6);
        const f = h * 6 - i;
        const p = v * (1 - s);
        const q = v * (1 - f * s);
        const t = v * (1 - (1 - f) * s);
        switch (((i % 6) + 6) % 6) {
            case 0: return [v, t, p];
            case 1: return [q, v, p];
            case 2: return [p, v, t];
            case 3: return [p, q, v];
            case 4: return [t, p, v];
            default: return [v, p, q];
        }
    }

    function clamp(v, lo, hi) {
        return v < lo ? lo : v > hi ? hi : v;
    }

    function paintHsv(p) {
        if (!p) return null;
        if (Array.isArray(p.hsv) && p.hsv.length >= 3) return [Number(p.hsv[0]), Number(p.hsv[1]), Number(p.hsv[2])];
        if (typeof p.rgb === 'string' && HEX_RE.test(p.rgb)) {
            const c = ST.util.rgb(p.rgb);
            return rgb2hsv(c[0], c[1], c[2]);
        }
        return null;
    }

    // The repaint rule (decision K1). A zone has one livery colour T and one or more reference colours (paint.hsv, and
    // paint.alts for further marking colours of the same zone, for example the red and the blue stripes of one design).
    // A zone pixel is repainted by the reference that is nearest in hue to the PIXEL: its hue lands on the livery hue
    // plus a quarter of its own distance from the reference hue (HUE_KEEP), its saturation is the livery's saturation
    // times its own relative saturation (at most SAT_MAX), its value scales by the livery's value ratio. A pixel of the
    // reference colour lands on the livery colour, worn paint stays worn, shading and weathering stay visible without
    // turning one body into patches. The same rule runs in ship_pack.py (livery_rule) and in the coordinator's sheet tool.
    const HUE_KEEP = 0.25;
    const SAT_MAX = 1.25;

    function zoneOf(paint, colour, channel) {
        const P = paintHsv(paint);
        if (!P || typeof colour !== 'string' || !HEX_RE.test(colour)) return null;
        const c = ST.util.rgb(colour);
        const T = rgb2hsv(c[0], c[1], c[2]);
        const refs = [P];
        if (Array.isArray(paint.alts)) {
            for (let i = 0; i < paint.alts.length; i++) {
                const q = paint.alts[i];
                if (Array.isArray(q) && q.length >= 3) refs.push([Number(q[0]), Number(q[1]), Number(q[2])]);
            }
        }
        return {
            ch: channel,
            refs: refs.map(function (R) {
                return {
                    h: R[0], s: Math.max(R[1], 0.05), th: T[0], ts: T[1],
                    kv: clamp(T[2] / Math.max(R[2], 0.05), 0.35, 1.8)
                };
            })
        };
    }

    function nearestRef(refs, h) {
        let best = refs[0];
        if (refs.length > 1) {
            let gap = 9;
            for (let i = 0; i < refs.length; i++) {
                let d = Math.abs(h - refs[i].h);
                if (d > 0.5) d = 1 - d;
                if (d < gap) {
                    gap = d;
                    best = refs[i];
                }
            }
        }
        return best;
    }

    function recolour(pixels, mask, paints, livery) {
        const n = pixels ? pixels.length : 0;
        const out = new pixels.constructor(n);
        for (let i = 0; i < n; i++) out[i] = pixels[i];
        if (!livery || !mask || mask.length !== n) return out;
        const zones = [];
        const za = zoneOf(paints && paints[0], livery.a, 0);
        const zb = zoneOf(paints && paints[1], livery.b, 1);
        if (za) zones.push(za);
        if (zb) zones.push(zb);
        if (!zones.length) return out;
        for (let i = 0; i + 3 < n; i += 4) {
            let r = out[i];
            let g = out[i + 1];
            let b = out[i + 2];
            let touched = false;
            for (let z = 0; z < zones.length; z++) {
                const zn = zones[z];
                const w = mask[i + zn.ch] / 255;
                if (!(w > 0)) continue;
                const hsv = rgb2hsv(r, g, b);
                const ref = nearestRef(zn.refs, hsv[0]);
                let dh = hsv[0] - ref.h;
                dh -= Math.round(dh);
                let h = ref.th + dh * HUE_KEEP;
                h -= Math.floor(h);
                const c = hsv2rgb(h, Math.min(1, ref.ts * Math.min(SAT_MAX, hsv[1] / ref.s)), clamp(hsv[2] * ref.kv, 0, 1));
                r = r + (c[0] * 255 - r) * w;
                g = g + (c[1] * 255 - g) * w;
                b = b + (c[2] * 255 - b) * w;
                touched = true;
            }
            if (touched) {
                out[i] = clamp(Math.round(r), 0, 255);
                out[i + 1] = clamp(Math.round(g), 0, 255);
                out[i + 2] = clamp(Math.round(b), 0, 255);
            }
        }
        return out;
    }

    // ---- manifest and hulls ---------------------------------------------------------------------------------
    function manifest() {
        let m = null;
        try {
            m = ST.models && typeof ST.models.manifest === 'function' ? ST.models.manifest() : null;
        } catch (e) {
            m = null;
        }
        m = m && typeof m === 'object' ? m : null;
        if (m !== lastManifest) {
            const wasNull = lastManifest === null;
            lastManifest = m;
            if (wasNull && m) {
                silhouettes.clear();
                Promise.resolve().then(function () {
                    notify('*manifest');
                });
            }
        }
        return m;
    }

    function hullOf(hullId) {
        let h = null;
        try {
            h = ST.hulls && ST.hulls.get ? ST.hulls.get(hullId) : null;
        } catch (e) {
            h = null;
        }
        if (!h && ST.hulls && ST.hulls.get) h = ST.hulls.get('sparrow');
        return h || { id: 'sparrow', radius: 12, size: 1 };
    }

    function viewOf(view) {
        return VIEWS[view] ? view : 'top';
    }

    function shipEntry(hullId, view) {
        const m = manifest();
        const s = m && m.ships && m.ships[hullId];
        const spr = s && s.sprites && s.sprites[view];
        if (!spr || typeof spr.file !== 'string' || !FILE_RE.test(spr.file)) return null;
        return { ship: s, spr: spr, hasMask: typeof spr.mask === 'string' && FILE_RE.test(spr.mask) };
    }

    function liveryOf(hullId, livery) {
        return livery && typeof livery === 'object' ? livery : null;
    }

    function colourKey(c) {
        return typeof c === 'string' && HEX_RE.test(c) ? c.toLowerCase() : '-';
    }

    // ---- image loading --------------------------------------------------------------------------------------
    function pumpLoads() {
        while (loading < MAX_LOADS && loadQ.length) {
            const job = loadQ.shift();
            const rec = job.rec;
            if (rec.state !== 'queued' || job.epoch !== epoch) continue;
            rec.state = 'loading';
            loading++;
            const img = new root.Image();
            rec.img = img;
            img.onload = function () {
                if (job.epoch !== epoch) return;
                loading = Math.max(0, loading - 1);
                rec.state = 'ready';
                job.done(true);
                pumpLoads();
            };
            img.onerror = function () {
                if (job.epoch !== epoch) return;
                loading = Math.max(0, loading - 1);
                rec.state = 'error';
                rec.errorAt = now();
                rec.img = null;
                console.warn('startrader ship art: image failed: ' + rec.url);
                job.done(false);
                pumpLoads();
            };
            img.src = rec.url;
        }
    }

    // A request counts only for a plain "name.webp" file name (the manifest is data from disk, not trusted code).
    const REFUSED = { url: '', state: 'error', img: null, errorAt: 0, retried: true };

    function requestImage(file, done) {
        if (typeof file !== 'string' || !FILE_RE.test(file)) return REFUSED;
        const url = '/img/startrader/ships/' + file + '?v=' + ver();
        let rec = images.get(url);
        if (!rec) {
            rec = { url: url, state: 'idle', img: null, errorAt: 0, retried: false };
            images.set(url, rec);
        }
        if (rec.state === 'ready') return rec;
        if (rec.state === 'error') {
            if (rec.retried || now() - rec.errorAt < RETRY_MS) return rec;
            rec.retried = true;
            rec.state = 'idle';
        }
        if (rec.state === 'idle' && typeof root.Image === 'function') {
            rec.state = 'queued';
            loadQ.push({ rec: rec, epoch: epoch, done: done });
            pumpLoads();
        }
        return rec;
    }

    // The decoded bitmap is copied into a canvas; drop the source so only the capped caches hold pixels.
    function releaseImage(rec) {
        if (rec.img) {
            rec.img.onload = null;
            rec.img.onerror = null;
        }
        rec.img = null;
        rec.state = 'idle';
    }

    function buildBase(hullId, view, entry, img) {
        const w = img.naturalWidth || img.width || entry.spr.w;
        const h = img.naturalHeight || img.height || entry.spr.h;
        const c = newCanvas(w, h);
        // every livery change reads these pixels back again: a canvas that is read often belongs in the CPU
        c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0);
        const base = { canvas: c, w: w, h: h, mask: null, maskState: 'idle', bytes: w * h * 4 };
        bases.set(hullId + '|' + view, base);
        while (bases.size > BASE_MAX) bases.delete(bases.keys().next().value);
        return base;
    }

    function getBase(hullId, view, entry) {
        const key = hullId + '|' + view;
        const have = bases.get(key);
        if (have) {
            bases.delete(key);
            bases.set(key, have);
            return have;
        }
        const rec = requestImage(entry.spr.file, function (ok) {
            const cur = images.get('/img/startrader/ships/' + entry.spr.file + '?v=' + ver());
            if (!ok || !cur || !cur.img) return;
            buildBase(hullId, view, entry, cur.img);
            releaseImage(cur);
            notify(hullId);
        });
        if (rec.state === 'ready' && rec.img) {
            const made = buildBase(hullId, view, entry, rec.img);
            releaseImage(rec);
            return made;
        }
        return null;
    }

    function buildMask(base, img) {
        const c = newCanvas(base.w, base.h);
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0, base.w, base.h);
        base.mask = g.getImageData(0, 0, base.w, base.h).data;
        base.maskState = 'ready';
    }

    function ensureMask(hullId, view, entry, base) {
        if (base.mask || !entry.hasMask) return;
        // a failed mask is asked for again after RETRY_MS (requestImage allows one more try per picture)
        if (base.maskState === 'error' && now() - (base.maskErrAt || 0) >= RETRY_MS) base.maskState = 'idle';
        if (base.maskState !== 'idle') return;
        base.maskState = 'loading';
        const rec = requestImage(entry.spr.mask, function (ok) {
            const cur = images.get('/img/startrader/ships/' + entry.spr.mask + '?v=' + ver());
            if (!ok || !cur || !cur.img) {
                base.maskState = 'error';
                base.maskErrAt = now();
                return;
            }
            buildMask(base, cur.img);
            releaseImage(cur);
            notify(hullId);
        });
        if (rec.state === 'ready' && rec.img) {
            buildMask(base, rec.img);
            releaseImage(rec);
        }
        else if (rec.state === 'error' && (rec.retried || now() - rec.errorAt < RETRY_MS)) {
            base.maskState = 'error';
            base.maskErrAt = now();
        }
    }

    // ---- recolour scheduling ------------------------------------------------------------------------------
    function armFrame() {
        if (frameArmed) return;
        frameArmed = true;
        const my = epoch;
        raf(function () {
            frameArmed = false;
            if (my !== epoch) return;
            frameJobs = 0;
            frameMs = 0;
            while (jobQ.length && frameJobs < FRAME_JOBS && frameMs < FRAME_MS) {
                const job = jobQ.shift();
                jobKeys.delete(job.key);
                if (runJob(job)) notify(job.hullId);
            }
            if (jobQ.length) armFrame();
        });
    }

    function runJob(job) {
        const t0 = now();
        frameJobs++;
        let ok = false;
        try {
            const base = bases.get(job.hullId + '|' + job.view);
            if (base && base.mask) {
                const g = base.canvas.getContext('2d', { willReadFrequently: true });
                const src = g.getImageData(0, 0, base.w, base.h);
                const data = recolour(src.data, base.mask, job.paints, job.livery);
                const c = newCanvas(base.w, base.h);
                const cg = c.getContext('2d');
                const img = typeof root.ImageData === 'function' ? new root.ImageData(data, base.w, base.h) : cg.createImageData(base.w, base.h);
                if (typeof root.ImageData !== 'function') img.data.set(data);
                cg.putImageData(img, 0, 0);
                storeTinted(job.key, c, base.w * base.h * 4);
                ok = true;
            }
        } catch (e) {
            console.warn('startrader ship art: recolour failed', e);
        }
        frameMs += now() - t0;
        return ok;
    }

    function storeTinted(key, canvas, bytes) {
        const old = tinted.get(key);
        if (old) {
            tintBytes -= old.bytes;
            tinted.delete(key);
        }
        tinted.set(key, { canvas: canvas, bytes: bytes });
        tintBytes += bytes;
        while ((tinted.size > TINT_MAX || tintBytes > TINT_BYTES) && tinted.size > 1) {
            const first = tinted.keys().next().value;
            tintBytes -= tinted.get(first).bytes;
            tinted.delete(first);
        }
    }

    // ---- silhouettes ---------------------------------------------------------------------------------------
    function poly(g, pts) {
        g.beginPath();
        for (let i = 0; i < pts.length; i++) {
            if (i === 0) g.moveTo(pts[i][0], pts[i][1]);
            else g.lineTo(pts[i][0], pts[i][1]);
        }
        g.closePath();
    }

    function shapeOf(hullId) {
        return CARGO[hullId] ? 'cargo' : LONG[hullId] ? 'long' : 'delta';
    }

    function silSource(lv, hull) {
        return lv || (hull && hull.livery && typeof hull.livery === 'object' ? hull.livery : null);
    }

    function drawTop(g, hullId, hull, lv) {
        const shape = shapeOf(hullId);
        const src = silSource(lv, hull);
        const ca = src && HEX_RE.test(src.a || '') ? src.a : '#e0752d';
        const cb = src && HEX_RE.test(src.b || '') ? src.b : '#3a6fb0';
        const glow = src && HEX_RE.test(src.glow || '') ? src.glow : '#ffb060';
        let pts;
        let engines;
        if (shape === 'delta') {
            pts = [[64, 8], [72, 40], [97, 104], [80, 98], [64, 112], [48, 98], [31, 104], [56, 40]];
            engines = [[56, 108], [72, 108]];
        } else if (shape === 'long') {
            pts = [[64, 8], [76, 26], [80, 70], [96, 92], [96, 106], [80, 104], [76, 118], [52, 118], [48, 104], [32, 106],
                [32, 92], [48, 70], [52, 26]];
            engines = [[56, 114], [72, 114]];
        } else {
            pts = [[52, 8], [76, 8], [78, 24], [90, 24], [90, 120], [38, 120], [38, 24], [50, 24]];
            engines = [[48, 116], [64, 116], [80, 116]];
        }
        g.save();
        poly(g, pts);
        g.fillStyle = '#b9b2a3';
        g.fill();
        g.clip();
        if (shape === 'cargo') {
            const segs = Math.max(2, Math.min(5, (hull.size || 1) + 1));
            const top = 30;
            const span = (118 - top) / segs;
            for (let i = 0; i < segs; i++) {
                g.fillStyle = i % 2 ? cb : ca;
                g.fillRect(38, top + i * span + 2, 52, span - 4);
            }
        } else {
            g.fillStyle = ca;
            g.fillRect(20, 52, 90, 12);
            g.fillStyle = cb;
            g.fillRect(20, 68, 90, 4);
        }
        const shade = g.createLinearGradient(30, 0, 98, 0);
        shade.addColorStop(0, 'rgba(255,255,255,0.18)');
        shade.addColorStop(1, 'rgba(0,0,0,0.22)');
        g.fillStyle = shade;
        g.fillRect(0, 0, 128, 128);
        g.restore();
        poly(g, pts);
        g.strokeStyle = 'rgba(30,24,20,0.8)';
        g.lineWidth = 1.5;
        g.stroke();
        g.fillStyle = glow;
        for (let i = 0; i < engines.length; i++) {
            g.beginPath();
            g.arc(engines[i][0], engines[i][1], 4, 0, Math.PI * 2);
            g.fill();
        }
    }

    function drawSide(g, hullId, hull, lv) {
        const shape = shapeOf(hullId);
        const src = silSource(lv, hull);
        const ca = src && HEX_RE.test(src.a || '') ? src.a : '#e0752d';
        const cb = src && HEX_RE.test(src.b || '') ? src.b : '#3a6fb0';
        const glow = src && HEX_RE.test(src.glow || '') ? src.glow : '#ffb060';
        let pts;
        let extra;
        if (shape === 'delta') {
            pts = [[8, 34], [44, 26], [100, 24], [152, 28], [152, 44], [100, 44], [44, 42]];
            extra = [[120, 28], [140, 8], [150, 28]];
        } else if (shape === 'long') {
            pts = [[8, 36], [30, 24], [60, 20], [100, 18], [150, 24], [152, 42], [100, 46], [40, 46]];
            extra = [[100, 18], [104, 6], [126, 6], [128, 18]];
        } else {
            pts = [[8, 26], [30, 22], [30, 18], [152, 18], [152, 48], [30, 48], [30, 42], [8, 38]];
            extra = null;
        }
        g.save();
        if (extra) {
            poly(g, extra);
            g.fillStyle = '#a39c8d';
            g.fill();
        }
        poly(g, pts);
        g.fillStyle = '#b9b2a3';
        g.fill();
        g.clip();
        g.fillStyle = ca;
        g.fillRect(50, 0, 26, 64);
        g.fillStyle = cb;
        g.fillRect(80, 0, 6, 64);
        const shade = g.createLinearGradient(0, 14, 0, 50);
        shade.addColorStop(0, 'rgba(255,255,255,0.2)');
        shade.addColorStop(1, 'rgba(0,0,0,0.25)');
        g.fillStyle = shade;
        g.fillRect(0, 0, 160, 64);
        g.restore();
        poly(g, pts);
        g.strokeStyle = 'rgba(30,24,20,0.8)';
        g.lineWidth = 1.5;
        g.stroke();
        g.fillStyle = glow;
        g.beginPath();
        g.arc(153, 36, 4, 0, Math.PI * 2);
        g.fill();
    }

    function silhouette(hullId, view, lv) {
        const hull = hullOf(hullId);
        const sv = silSource(lv, hull);
        const key = hullId + '|' + view + '|' + colourKey(sv && sv.a) + '|' + colourKey(sv && sv.b) + '|' + colourKey(sv && sv.glow);
        const have = silhouettes.get(key);
        if (have) return have;
        const dim = SIL[view];
        const c = newCanvas(dim[0], dim[1]);
        const g = c.getContext('2d');
        if (view === 'side') drawSide(g, hullId, hull, lv);
        else if (view === 'top') drawTop(g, hullId, hull, lv);
        else {
            g.save();
            g.translate(64, 64);
            g.rotate(Math.PI / 6);
            g.translate(-64, -64);
            drawTop(g, hullId, hull, lv);
            g.restore();
            g.globalCompositeOperation = 'source-atop';
            g.fillStyle = 'rgba(0,0,0,0.35)';
            g.fillRect(0, 64, 128, 64);
            g.globalCompositeOperation = 'source-over';
        }
        silhouettes.set(key, c);
        while (silhouettes.size > 64) silhouettes.delete(silhouettes.keys().next().value);
        return c;
    }

    // ---- public API ---------------------------------------------------------------------------------------
    function normalise(hullId, view) {
        const v = viewOf(view);
        let id = typeof hullId === 'string' ? hullId : 'sparrow';
        const m = manifest();
        if (!(m && m.ships && m.ships[id])) {
            let known = false;
            try {
                known = !!(ST.hulls && ST.hulls.get && ST.hulls.get(id));
            } catch (e) {
                known = false;
            }
            if (!known) id = 'sparrow';
        }
        return { id: id, view: v };
    }

    function resolve(hullId, view, livery) {
        const n = normalise(hullId, view);
        const lv = liveryOf(n.id, livery);
        const entry = shipEntry(n.id, n.view);
        const out = { id: n.id, view: n.view, lv: lv, entry: entry, canvas: null, real: false, pending: false };
        if (entry) {
            const base = getBase(n.id, n.view, entry);
            if (!base) {
                out.pending = true;
            } else if (!lv) {
                out.canvas = base.canvas;
                out.real = true;
            } else {
                const key = n.id + '|' + n.view + '|' + colourKey(lv.a) + '|' + colourKey(lv.b);
                const hit = tinted.get(key);
                if (hit) {
                    tinted.delete(key);
                    tinted.set(key, hit);
                    out.canvas = hit.canvas;
                } else {
                    ensureMask(n.id, n.view, entry, base);
                    out.canvas = base.canvas;
                    if (base.mask) {
                        const job = { key: key, hullId: n.id, view: n.view, livery: { a: lv.a, b: lv.b }, paints: entry.ship.paints || [] };
                        if (frameJobs < FRAME_JOBS && frameMs < FRAME_MS && !jobQ.length) {
                            runJob(job);
                            armFrame();
                            const done = tinted.get(key);
                            if (done) out.canvas = done.canvas;
                        } else {
                            if (!jobKeys.has(key)) {
                                jobKeys.add(key);
                                jobQ.push(job);
                            }
                            armFrame();
                            out.pending = true;
                        }
                    } else if (entry.hasMask && base.maskState !== 'error') {
                        out.pending = true;
                    }
                }
                out.real = true;
            }
        }
        if (!out.canvas) out.canvas = silhouette(n.id, n.view, lv);
        return out;
    }

    function sprite(hullId, view, livery) {
        try {
            return resolve(hullId, view, livery).canvas;
        } catch (e) {
            return newCanvas(8, 8);
        }
    }

    // Cheap geometry of a resolved sprite (no arrays); used by draw() on the render path.
    function geometry(r) {
        const w = r.canvas.width;
        const h = r.canvas.height;
        if (!(r.real && r.entry)) {
            const radius = hullOf(r.id).radius || 12;
            return {
                w: w, h: h, mpp: r.view === 'hero' ? null : (2 * radius) / SIL[r.view][2], length: 2 * radius,
                width: 1.2 * radius, fallback: true
            };
        }
        const ship = r.entry.ship;
        return {
            w: w, h: h, mpp: r.view !== 'hero' ? r.entry.spr.mpp : null, length: ship.length, width: ship.width, fallback: false
        };
    }

    // The record of a finished picture is built once and shared (callers must not change it); it is dropped when a picture,
    // a mask or the manifest changes. A record that is still pending or a silhouette is made anew every time.
    function info(hullId, view) {
        const ck = (typeof hullId === 'string' ? hullId : 'sparrow') + '|' + viewOf(view);
        const hit = infos.get(ck);
        if (hit && manifest() === hit.m) return hit.rec;
        const rec = buildInfo(hullId, view);
        if (!rec.pending && !rec.fallback) infos.set(ck, { m: lastManifest, rec: rec });
        return rec;
    }

    function buildInfo(hullId, view) {
        const r = resolve(hullId, view, null);
        r.pending = r.pending || jobQ.some(function (j) {
            return j.hullId === r.id && j.view === r.view;
        });
        const geo = geometry(r);
        const w = geo.w;
        const h = geo.h;
        if (geo.fallback) {
            return {
                w: w, h: h, mpp: geo.mpp, cx: w / 2, cy: h / 2, length: geo.length,
                width: geo.width, fallback: true, pending: r.pending || !!r.entry, hardpoints: null, engines: null
            };
        }
        const ship = r.entry.ship;
        const hasGeo = r.view !== 'hero';
        const conv = function (p) {
            return r.view === 'top' ? [-p[0], p[2]] : [-p[2], p[1]];
        };
        let hp = null;
        let eng = null;
        if (hasGeo) {
            hp = { primary: [], secondary: [], turret: [] };
            const src = ship.hardpoints || {};
            Object.keys(hp).forEach(function (slot) {
                hp[slot] = (src[slot] || []).map(conv);
            });
            eng = (ship.engines || []).map(function (e) {
                const uv = conv(e);
                return [uv[0], uv[1], e[3]];
            });
        }
        return {
            w: w, h: h, mpp: hasGeo ? r.entry.spr.mpp : null, cx: w / 2, cy: h / 2, length: ship.length, width: ship.width,
            fallback: false, pending: r.pending, hardpoints: hp, engines: eng
        };
    }

    // A sprite far larger than its drawn size is shown through a chain of half-size copies: the copy that is at most twice the
    // drawn size is scaled the last step, which keeps edges and panel lines crisp instead of shimmering or going soft.
    const mips = new WeakMap();      // canvas -> [half, quarter, ...]

    function mipFor(canvas, needW) {
        if (!(needW > 0) || canvas.width < needW * 2 || canvas.width < 64) return canvas;
        let chain = mips.get(canvas);
        if (!chain) {
            chain = [];
            mips.set(canvas, chain);
        }
        let src = canvas;
        let level = 0;
        while (src.width >= needW * 2 && src.width >= 64) {
            let nxt = chain[level];
            if (!nxt) {
                nxt = newCanvas(Math.max(1, Math.round(src.width / 2)), Math.max(1, Math.round(src.height / 2)));
                const g = nxt && nxt.getContext ? nxt.getContext('2d') : null;
                if (!g) return src;
                g.imageSmoothingQuality = 'high';
                g.drawImage(src, 0, 0, nxt.width, nxt.height);
                chain[level] = nxt;
            }
            src = nxt;
            level++;
        }
        return src;
    }

    function scaleOf(ctx) {
        try {
            const m = ctx.getTransform();
            return Math.hypot(m.a, m.b) || 1;
        } catch (e) {
            return 1;
        }
    }

    // Where a ship carries its navigation lights, read once from the picture itself: the outermost opaque points of the rear
    // part to port and to starboard, and the tail. Normalised to the sprite (u across, v along from the nose, 0..1); null while
    // the picture is not there (a silhouette gets no lights).
    const lightSpots = new Map();

    function lights(hullId) {
        const id = typeof hullId === 'string' ? hullId : 'sparrow';
        if (lightSpots.has(id)) return lightSpots.get(id);
        const base = bases.get(id + '|top');
        if (!base || !base.canvas) return null;
        let spots = null;
        try {
            const N = 96;
            const c = newCanvas(N, N);
            const g = c.getContext('2d');
            g.drawImage(base.canvas, 0, 0, N, N);
            const px = g.getImageData(0, 0, N, N).data;
            let lx = N;
            let ly = 0;
            let rx = -1;
            let ry = 0;
            let ty = -1;
            let tx = 0;
            for (let y = Math.floor(N * 0.3); y < N; y++) {
                for (let x = 0; x < N; x++) {
                    if (px[(y * N + x) * 4 + 3] < 140) continue;
                    if (x < lx) {
                        lx = x;
                        ly = y;
                    }
                    if (x > rx) {
                        rx = x;
                        ry = y;
                    }
                    if (y > ty) {
                        ty = y;
                        tx = x;
                    }
                }
            }
            if (rx >= 0 && rx - lx > 3) {
                spots = {
                    port: [(lx + 1.5) / N, ly / N], star: [(rx - 0.5) / N, ry / N], tail: [(tx + 0.5) / N, (ty - 0.5) / N]
                };
            }
        } catch (e) {
            spots = null;
        }
        lightSpots.set(id, spots);
        return spots;
    }

    function whiteOf(canvas) {
        let wc = whites.get(canvas);
        if (!wc) {
            wc = newCanvas(canvas.width, canvas.height);
            const g = wc.getContext('2d');
            g.drawImage(canvas, 0, 0);
            g.globalCompositeOperation = 'source-in';
            g.fillStyle = '#ffffff';
            g.fillRect(0, 0, canvas.width, canvas.height);
            whites.set(canvas, wc);
        }
        return wc;
    }

    // opts.fit is { w, h } (or [w, h]): the largest size that fits inside it.
    function fitOf(f) {
        if (Array.isArray(f)) return f[0] > 0 && f[1] > 0 ? [f[0], f[1]] : null;
        return f && f.w > 0 && f.h > 0 ? [f.w, f.h] : null;
    }

    function draw(ctx, hullId, view, livery, x, y, opts) {
        try {
            const o = opts || {};
            const r = resolve(hullId, view, livery);
            const inf = geometry(r);
            const w = inf.w;
            const h = inf.h;
            const L = inf.length;
            const fit = fitOf(o.fit);
            // Precedence: scale, then length, then fit, then 1 / mpp (hero: natural pixels).
            let dw;
            let dh;
            if (typeof o.scale === 'number') {
                const k = inf.mpp ? inf.mpp * o.scale : o.scale;
                dw = w * k;
                dh = h * k;
            } else if (typeof o.length === 'number' && (inf.mpp ? L > 0 : w > 0)) {
                const k = inf.mpp ? (o.length / L) * inf.mpp : o.length / w;
                dw = w * k;
                dh = h * k;
            } else if (fit) {
                const k = Math.min(fit[0] / w, fit[1] / h);
                dw = w * k;
                dh = h * k;
            } else {
                dw = w;
                dh = h;
            }
            ctx.save();
            ctx.translate(x, y);
            if (o.rot) ctx.rotate(o.rot);
            if (o.smoothing === false) ctx.imageSmoothingEnabled = false;
            else ctx.imageSmoothingQuality = 'high';
            ctx.globalAlpha = o.alpha === undefined ? 1 : o.alpha;
            const src = r.real ? mipFor(r.canvas, dw * scaleOf(ctx)) : r.canvas;
            ctx.drawImage(src, -dw / 2, -dh / 2, dw, dh);
            if (o.flash > 0) {
                ctx.globalCompositeOperation = 'lighter';
                ctx.globalAlpha = 0.7 * Math.min(1, o.flash) * (o.alpha === undefined ? 1 : o.alpha);
                ctx.drawImage(whiteOf(src), -dw / 2, -dh / 2, dw, dh);
            }
            ctx.restore();
            return !!r.real;
        } catch (e) {
            return false;
        }
    }

    function clear() {
        epoch++;
        images.forEach(function (rec) {
            if (rec.img) {
                rec.img.onload = null;
                rec.img.onerror = null;
            }
        });
        images.clear();
        loadQ.length = 0;
        loading = 0;
        bases.clear();
        tinted.clear();
        tintBytes = 0;
        infos.clear();
        silhouettes.clear();
        lightSpots.clear();
        jobQ.length = 0;
        jobKeys.clear();
        frameJobs = 0;
        frameMs = 0;
        frameArmed = false;
        lastManifest = null;
    }

    // ---- what both views draw the same way (decision G7) ---------------------------------------------------
    // Smoke below half hull, heavy smoke and sparks below a quarter.
    const DAMAGE = { smoke: 0.5, heavy: 0.25 };
    const STANCE_COLOUR = { hostile: '#ff5b45', neutral: '#ffcf6e', friendly: '#64e0a0' };

    // The extra turn (radians) of a derelict around its drawn heading at simulation time t (seconds).
    function wreckSpin(ent, t) {
        return t * 0.12 + (((ent && Number(ent.id) || 0) * 2.399963) % 6.283185);
    }

    // The explosion picture and its size as a multiple of the hull radius.
    function blastOf(hullRadius) {
        const big = hullRadius >= 20;
        return { big: big, scale: big ? 4.5 : 3.5 };
    }

    // The colour of a ship's marker (and of the dot of a ship too far away for a model) by its stance to the player.
    function stanceColor(stance) {
        return Object.prototype.hasOwnProperty.call(STANCE_COLOUR, stance) ? STANCE_COLOUR[stance] : STANCE_COLOUR.neutral;
    }

    ST.shipArt = {
        DAMAGE: DAMAGE, wreckSpin: wreckSpin, blastOf: blastOf, stanceColor: stanceColor, sprite: sprite, draw: draw, info: info, lights: lights, onChange: onChange, recolour: recolour, HUE_KEEP: HUE_KEEP, SAT_MAX: SAT_MAX, clear: clear,
        manifest: manifest
    };
})(typeof window !== 'undefined' ? window : globalThis);

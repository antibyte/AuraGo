/* StarTrader art: generated-image atlas, lazy sheet loading with an LRU, trimmed-frame drawing with fallbacks. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const MAX_ATLAS_CHARS = 524288;
    const MAX_DECODED = 134217728;
    const MAX_ACTIVE = 4;
    const KEEP_MS = 1500;
    const RETRY_MS = 10000;
    const MAX_ATTEMPTS = 3;
    const TINT_CACHE_MAX = 64;
    const OPAQUE = { port: true, room: true, event: true, key: true };
    const FX = Object.freeze({
        particles: 'fx-particles', debris: 'fx-debris', small: 'fx-explosion-a', large: 'fx-explosion-b',
        spark: 0, streak: 1, glow: 2, shieldArc: 3, impact: 4, smokeA: 5, smokeB: 6, warp: 7, flare: 8,
        explosionFrames: 16, debrisFrames: 9
    });

    let sheets = null;            // id -> SheetInfo
    let loadPromise = null;
    let loadCtl = null;
    let sessions = 0;
    let atlasReady = false;
    const recs = new Map();       // id -> { state, img, cost, lastUse, attempts, errorAt, queue }
    const demandQ = [];
    const prefetchQ = [];
    const wantedEarly = new Set();
    const listeners = new Set();
    const pendingNotify = new Set();
    let notifyScheduled = false;
    let active = 0;
    let decodedBytes = 0;
    let evictions = 0;
    let tintCache = new Map();
    let epoch = 0;

    function ver() {
        return encodeURIComponent(root.BUILD_VERSION || root.AURAGO_BUILD_VERSION || 'dev');
    }

    function now() {
        return root.performance && typeof root.performance.now === 'function' ? root.performance.now() : Date.now();
    }

    function isInt(v) {
        return typeof v === 'number' && Number.isInteger(v);
    }

    function validSheet(id, s) {
        if (!s || typeof id !== 'string' || !/^[a-z0-9-]+$/.test(id)) return false;
        if (typeof s.file !== 'string' || !/^[a-z0-9-]+\.webp$/.test(s.file)) return false;
        const keys = ['w', 'h', 'cols', 'rows', 'cw', 'ch'];
        for (let i = 0; i < keys.length; i++) {
            if (!isInt(s[keys[i]]) || s[keys[i]] <= 0) return false;
        }
        if (s.cols * s.cw !== s.w || s.rows * s.ch !== s.h) return false;
        if (!Array.isArray(s.frames) || s.frames.length !== s.cols * s.rows) return false;
        for (let i = 0; i < s.frames.length; i++) {
            const f = s.frames[i];
            if (!Array.isArray(f) || f.length !== 6) return false;
            for (let j = 0; j < 6; j++) {
                if (!isInt(f[j])) return false;
            }
            const col = i % s.cols;
            const row = Math.floor(i / s.cols);
            if (f[4] < 0 || f[4] + f[2] > s.cw || f[5] < 0 || f[5] + f[3] > s.ch) return false;
            if (f[0] !== col * s.cw + f[4] || f[1] !== row * s.ch + f[5]) return false;
        }
        return true;
    }

    function parseAtlas(text) {
        if (typeof text !== 'string' || text.length > MAX_ATLAS_CHARS) return null;
        let json;
        try {
            json = JSON.parse(text);
        } catch (e) {
            return null;
        }
        if (!json || json.version !== 1 || !json.sheets || typeof json.sheets !== 'object') return null;
        const out = {};
        Object.keys(json.sheets).forEach(function (id) {
            const s = json.sheets[id];
            if (!validSheet(id, s)) {
                console.warn('startrader art: invalid atlas sheet dropped: ' + id);
                return;
            }
            out[id] = {
                id: id, file: s.file, w: s.w, h: s.h, cols: s.cols, rows: s.rows, cw: s.cw, ch: s.ch,
                kind: typeof s.kind === 'string' ? s.kind : '', frames: s.frames, state: 'idle'
            };
        });
        return out;
    }

    function schedule(fn) {
        if (typeof root.requestAnimationFrame === 'function') root.requestAnimationFrame(fn);
        else setTimeout(fn, 16);
    }

    function notify(id) {
        pendingNotify.add(id);
        if (notifyScheduled) return;
        notifyScheduled = true;
        schedule(flushNotify);
    }

    function flushNotify() {
        notifyScheduled = false;
        const ids = Array.from(pendingNotify);
        pendingNotify.clear();
        ids.forEach(function (id) {
            Array.from(listeners).forEach(function (fn) {
                try {
                    fn(id);
                } catch (e) {
                    console.error('startrader art: listener failed', e);
                }
            });
        });
    }

    function onChange(fn) {
        if (typeof fn !== 'function') return function () {};
        listeners.add(fn);
        return function () {
            listeners.delete(fn);
        };
    }

    // ---- atlas ---------------------------------------------------------------------------------------------
    function load(signal) {
        sessions++;
        if (loadPromise) return loadPromise;
        const my = epoch;
        const p = doLoad(signal, my).then(function (ok) {
            if (!ok && loadPromise === p) loadPromise = null;
            return ok;
        });
        loadPromise = p;
        return p;
    }

    function doLoad(signal, my) {
        return new Promise(function (resolve) {
            try {
                const ctl = typeof AbortController === 'function' ? new AbortController() : null;
                loadCtl = ctl;
                if (signal && ctl) {
                    if (signal.aborted) ctl.abort();
                    else if (typeof signal.addEventListener === 'function') {
                        signal.addEventListener('abort', function () {
                            ctl.abort();
                        }, { once: true });
                    }
                }
                const opts = { credentials: 'same-origin' };
                if (ctl) opts.signal = ctl.signal;
                else if (signal) opts.signal = signal;
                Promise.resolve(root.fetch('/img/startrader/atlas.json?v=' + ver(), opts)).then(function (res) {
                    if (!res || !res.ok) return false;
                    return res.text().then(function (text) {
                        if (my !== epoch) return false;
                        const parsed = parseAtlas(text);
                        if (!parsed) return false;
                        sheets = parsed;
                        atlasReady = true;
                        notify('*atlas');
                        wantedEarly.forEach(function (id) {
                            enqueue(id, 'prefetch');
                        });
                        wantedEarly.clear();
                        return true;
                    });
                }).then(resolve, function () {
                    resolve(false);
                });
            } catch (e) {
                resolve(false);
            }
        });
    }

    // The first use of one icon or emblem sheet queues its sister sheets in the background (the 13 goods and equipment sheets,
    // the 4 emblems: about 1.5 MB decoded each), so a hub tab never meets a first load of the next icon it shows. Nothing is
    // fetched before a first use, and a sheet that is ready is drawn in the same frame by every later request.
    const warmed = new Set();

    function warmSisters(id) {
        const s = sheets && sheets[id];
        if (!s || (s.kind !== 'icon' && s.kind !== 'emblem') || warmed.has(s.kind)) return;
        warmed.add(s.kind);
        Object.keys(sheets).forEach(function (other) {
            if (other !== id && sheets[other].kind === s.kind) enqueue(other, 'prefetch');
        });
    }

    function ready() {
        return atlasReady;
    }

    function sheet(id) {
        const s = sheets && sheets[id];
        if (!s) return null;
        const r = recs.get(id);
        s.state = r ? r.state : 'idle';
        return s;
    }

    function frame(sheetId, index) {
        const s = sheets && sheets[sheetId];
        if (!s || !isInt(index) || index < 0 || index >= s.frames.length) return null;
        return s.frames[index];
    }

    // ---- lazy loading and LRU ------------------------------------------------------------------------------
    function enqueue(id, queue) {
        const s = sheets && sheets[id];
        if (!s) return;
        let r = recs.get(id);
        if (!r) {
            r = { state: 'idle', img: null, cost: s.w * s.h * 4, lastUse: now(), attempts: 0, errorAt: 0, queue: '' };
            recs.set(id, r);
        }
        if (r.state === 'queued') {
            if (queue === 'demand' && r.queue === 'prefetch') {
                const at = prefetchQ.indexOf(id);
                if (at >= 0) prefetchQ.splice(at, 1);
                demandQ.push(id);
                r.queue = 'demand';
            }
            return;
        }
        if (r.state !== 'idle' && r.state !== 'error') return;
        if (r.state === 'error') {
            if (r.attempts >= MAX_ATTEMPTS || now() - r.errorAt < RETRY_MS) return;
        }
        r.state = 'queued';
        r.queue = queue;
        (queue === 'demand' ? demandQ : prefetchQ).push(id);
        pump();
    }

    function pump() {
        while (active < MAX_ACTIVE && (demandQ.length || prefetchQ.length)) {
            const id = demandQ.length ? demandQ.shift() : prefetchQ.shift();
            const r = recs.get(id);
            if (r && r.state === 'queued') start(id, r);
        }
    }

    function start(id, r) {
        const s = sheets && sheets[id];
        if (!s || typeof root.Image !== 'function') {
            r.state = 'error';
            r.errorAt = now();
            r.attempts = MAX_ATTEMPTS;
            return;
        }
        r.state = 'loading';
        r.queue = '';
        r.attempts++;
        active++;
        const my = epoch;
        const img = new root.Image();
        r.img = img;
        let settled = false;
        const finish = function (ok) {
            if (settled) return;
            settled = true;
            if (my !== epoch || recs.get(id) !== r || r.img !== img) return;
            active = Math.max(0, active - 1);
            if (ok) {
                r.state = 'ready';
                r.lastUse = now();
                decodedBytes += r.cost;
                evict(id);
                notify(id);
            } else {
                r.state = 'error';
                r.errorAt = now();
                r.img = null;
                console.warn('startrader art: sheet failed to load: ' + id);
            }
            pump();
        };
        img.onerror = function () {
            finish(false);
        };
        if (typeof img.decode === 'function') {
            img.src = '/img/startrader/' + s.file + '?v=' + ver();
            img.decode().then(function () {
                finish(true);
            }, function () {
                finish(false);
            });
        } else {
            img.onload = function () {
                finish(true);
            };
            img.src = '/img/startrader/' + s.file + '?v=' + ver();
        }
    }

    function dropRec(id, r) {
        if (r.img) {
            r.img.onload = null;
            r.img.onerror = null;
        }
        if (r.state === 'ready') decodedBytes -= r.cost;
        r.img = null;
        r.state = 'idle';
        r.queue = '';
        const prefix = id + '|';
        Array.from(tintCache.keys()).forEach(function (k) {
            if (k.indexOf(prefix) === 0) tintCache.delete(k);
        });
    }

    function evict(keepId) {
        if (decodedBytes <= MAX_DECODED) return;
        const t = now();
        const cands = [];
        recs.forEach(function (r, id) {
            if (r.state === 'ready' && id !== keepId && t - r.lastUse >= KEEP_MS) cands.push([id, r]);
        });
        // the small icon, emblem and effect sheets go last: every hub tab uses them, and a re-load shows grey stand-ins
        const small = function (id) {
            const k = sheets && sheets[id] ? sheets[id].kind : '';
            return k === 'icon' || k === 'emblem' || k === 'fx' ? 1 : 0;
        };
        cands.sort(function (a, b) {
            return small(a[0]) - small(b[0]) || a[1].lastUse - b[1].lastUse;
        });
        for (let i = 0; i < cands.length && decodedBytes > MAX_DECODED; i++) {
            dropRec(cands[i][0], cands[i][1]);
            evictions++;
        }
    }

    function image(id) {
        if (!sheets || !sheets[id]) return null;
        let r = recs.get(id);
        if (!r) {
            enqueue(id, 'demand');
            r = recs.get(id);
            warmSisters(id);
        }
        if (!r) return null;
        r.lastUse = now();
        if (r.state === 'ready') return r.img;
        if (r.state === 'idle' || r.state === 'error' || r.state === 'queued') enqueue(id, 'demand');
        return null;
    }

    function url(id) {
        const s = sheets && sheets[id];
        return atlasReady && s ? '/img/startrader/' + s.file + '?v=' + ver() : null;
    }

    function prefetch(ids) {
        if (!Array.isArray(ids)) return;
        ids.forEach(function (id) {
            if (typeof id !== 'string') return;
            if (!sheets) wantedEarly.add(id);
            else enqueue(id, 'prefetch');
        });
    }

    function stats() {
        let readyN = 0;
        let loading = 0;
        let errors = 0;
        recs.forEach(function (r) {
            if (r.state === 'ready') readyN++;
            else if (r.state === 'loading' || r.state === 'queued') loading++;
            else if (r.state === 'error') errors++;
        });
        return {
            sheets: sheets ? Object.keys(sheets).length : 0, ready: readyN, loading: loading, errors: errors,
            decodedBytes: decodedBytes, evictions: evictions
        };
    }

    // ---- drawing -------------------------------------------------------------------------------------------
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

    function drawFallback(ctx, kind, x, y, w, h, alpha) {
        if (kind === 'icon' || kind === 'emblem' || kind === 'goods' || kind === 'equip') {
            const m = Math.min(w, h);
            const ix = x + w * 0.08;
            const iy = y + h * 0.08;
            const iw = w * 0.84;
            const ih = h * 0.84;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.beginPath();
            const rad = m * 0.12;
            if (typeof ctx.roundRect === 'function') ctx.roundRect(ix, iy, iw, ih, rad);
            else {
                ctx.moveTo(ix + rad, iy);
                ctx.arcTo(ix + iw, iy, ix + iw, iy + ih, rad);
                ctx.arcTo(ix + iw, iy + ih, ix, iy + ih, rad);
                ctx.arcTo(ix, iy + ih, ix, iy, rad);
                ctx.arcTo(ix, iy, ix + iw, iy, rad);
                ctx.closePath();
            }
            ctx.fillStyle = 'rgba(255,255,255,0.05)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.22)';
            ctx.lineWidth = 1;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(x + w / 2, y + h / 2, m * 0.06, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255,255,255,0.22)';
            ctx.fill();
            ctx.restore();
        } else if (OPAQUE[kind]) {
            ctx.save();
            ctx.globalAlpha = alpha;
            const g = ctx.createLinearGradient(0, y, 0, y + h);
            g.addColorStop(0, '#1a1430');
            g.addColorStop(0.5, '#3a2448');
            g.addColorStop(1, '#6a3a3a');
            ctx.fillStyle = g;
            ctx.fillRect(x, y, w, h);
            ctx.restore();
        }
    }

    // The tinted copy has the frame's own pixel size and is drawn scaled, so its cache key does not depend on the size on
    // screen (a picture that eases through a zoom would otherwise make a new copy every frame).
    function tinted(id, index, img, f, tint) {
        const w = Math.max(1, Math.min(1024, Math.round(f[2])));
        const h = Math.max(1, Math.min(1024, Math.round(f[3])));
        const key = id + '|' + index + '|' + tint + '|' + w + '|' + h;
        const hit = tintCache.get(key);
        if (hit) return hit;
        const c = newCanvas(w, h);
        const c2 = c && c.getContext && c.getContext('2d');
        if (!c2) return null;
        c2.drawImage(img, f[0], f[1], f[2], f[3], 0, 0, w, h);
        c2.globalCompositeOperation = 'multiply';
        c2.fillStyle = tint;
        c2.fillRect(0, 0, w, h);
        c2.globalCompositeOperation = 'destination-in';
        c2.drawImage(img, f[0], f[1], f[2], f[3], 0, 0, w, h);
        c2.globalCompositeOperation = 'source-over';
        tintCache.set(key, c);
        if (tintCache.size > TINT_CACHE_MAX) tintCache.delete(tintCache.keys().next().value);
        return c;
    }

    function draw(ctx, sheetId, index, x, y, w, h, opts) {
        try {
            const o = opts || {};
            const alpha = o.alpha === undefined ? 1 : o.alpha;
            const s = sheets && sheets[sheetId];
            if (!s) return false;
            const f = frame(sheetId, index);
            const img = image(sheetId);
            if (!img || !f) {
                // icons and emblems show nothing while their sheet is on its way (callers with a stand-in of their own would
                // otherwise show two); only a sheet that failed to load gets the stand-in
                const rec = recs.get(sheetId);
                const waiting = !rec || rec.state === 'idle' || rec.state === 'queued' || rec.state === 'loading';
                if (o.fallback !== 'none' && !((s.kind === 'icon' || s.kind === 'emblem') && waiting && o.fallback !== 'always')) {
                    drawFallback(ctx, s.kind, x, y, w, h, alpha);
                }
                return false;
            }
            const fit = o.fit || 'cell';
            let kx = w / s.cw;
            let ky = h / s.ch;
            let ax = x;
            let ay = y;
            if (fit === 'contain' || fit === 'cover') {
                const k = fit === 'contain' ? Math.min(kx, ky) : Math.max(kx, ky);
                kx = k;
                ky = k;
                ax = x + (w - s.cw * k) / 2;
                ay = y + (h - s.ch * k) / 2;
            }
            const dx = ax + f[4] * kx;
            const dy = ay + f[5] * ky;
            const dw = f[2] * kx;
            const dh = f[3] * ky;
            let src = img;
            let sx = f[0];
            let sy = f[1];
            let sw = f[2];
            let sh = f[3];
            if (o.tint && o.tint !== '#ffffff') {
                const t = tinted(sheetId, index, img, f, o.tint);
                if (t) {
                    src = t;
                    sx = 0;
                    sy = 0;
                    sw = t.width;
                    sh = t.height;
                }
            }
            const rot = o.rot || 0;
            const needState = alpha !== 1 || rot !== 0 || o.flipX || fit === 'cover' || o.smoothing === false;
            if (!needState) {
                ctx.drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh);
                return true;
            }
            ctx.save();
            if (fit === 'cover') {
                ctx.beginPath();
                ctx.rect(x, y, w, h);
                ctx.clip();
            }
            ctx.globalAlpha = alpha;
            if (o.smoothing === false) ctx.imageSmoothingEnabled = false;
            const cx = ax + (s.cw * kx) / 2;
            const cy = ay + (s.ch * ky) / 2;
            if (rot !== 0 || o.flipX) {
                ctx.translate(cx, cy);
                if (rot !== 0) ctx.rotate(rot);
                if (o.flipX) ctx.scale(-1, 1);
                ctx.drawImage(src, sx, sy, sw, sh, dx - cx, dy - cy, dw, dh);
            } else {
                ctx.drawImage(src, sx, sy, sw, sh, dx, dy, dw, dh);
            }
            ctx.restore();
            return true;
        } catch (e) {
            return false;
        }
    }

    // ---- lifecycle -----------------------------------------------------------------------------------------
    function dispose() {
        sessions = Math.max(0, sessions - 1);
        if (sessions > 0) return;
        epoch++;
        if (loadCtl) {
            try {
                loadCtl.abort();
            } catch (e) { /* already aborted */ }
        }
        loadCtl = null;
        loadPromise = null;
        listeners.clear();
        pendingNotify.clear();
        recs.forEach(function (r) {
            if (r.img) {
                r.img.onload = null;
                r.img.onerror = null;
            }
        });
        recs.clear();
        demandQ.length = 0;
        prefetchQ.length = 0;
        wantedEarly.clear();
        tintCache = new Map();
        warmed.clear();
        active = 0;
        decodedBytes = 0;
        sheets = null;
        atlasReady = false;
        if (ST.shipArt && typeof ST.shipArt.clear === 'function') ST.shipArt.clear();
        if (ST.planetArt && typeof ST.planetArt.clear === 'function') ST.planetArt.clear();
        if (ST.propArt && typeof ST.propArt.clear === 'function') ST.propArt.clear();
    }

    ST.art = {
        load: load, ready: ready, sheet: sheet, frame: frame, draw: draw, image: image, url: url,
        onChange: onChange, dispose: dispose, prefetch: prefetch, stats: stats, FX: FX
    };
})(typeof window !== 'undefined' ? window : globalThis);

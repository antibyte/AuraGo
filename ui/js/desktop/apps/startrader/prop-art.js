/* StarTrader prop-art: top pictures of stations, gates, rocks and small props, the station model rule and the gate buoy places. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const FILE_RE = /^[a-z0-9-]+\.webp$/;
    const HEX_RE = /^#[0-9a-fA-F]{6}$/;
    const MAX_LOADS = 3;
    const RETRY_MS = 15000;
    const BASE_MAX = 32;
    const TINT_MAX = 24;
    const BUOY_SPAN = 1.6;
    const GATE_RADIUS = 160;
    const LAST_RESORT = 'station-ring';
    // Built-in copy of manifest.stations (Part X4 item 5); the loaded manifest replaces it.
    const BUILTIN_RULE = {
        clan: 'station-haven',
        economy: {
            military: 'station-military', research: 'station-research', hightech: 'station-research', mining: 'station-mining',
            refinery: 'station-mining', agri: 'station-agri'
        },
        asteroid: 'station-dock',
        default: 'station-ring'
    };
    const BUILTIN_ROCKS = ['rock_0', 'rock_1', 'rock_2'];

    const listeners = new Set();
    const images = new Map();       // file -> { state, img, errorAt, retried }
    const loadQ = [];
    const bases = new Map();        // file -> canvas
    const masks = new Map();        // file -> pixel data at the size of its base picture
    const tinted = new Map();       // file|a|b -> canvas
    const infoCache = new Map();    // prop id -> info record, valid for one manifest object
    let infoCacheFor = null;
    let rockList = null;            // rock node names of the cached manifest
    const infos = new WeakMap();    // manifest definition -> info record
    const jobs = [];
    const jobKeys = new Set();
    let loading = 0;
    let armed = false;
    let epoch = 0;

    function now() {
        return root.performance && typeof root.performance.now === 'function' ? root.performance.now() : Date.now();
    }

    function ver() {
        return encodeURIComponent(root.BUILD_VERSION || root.AURAGO_BUILD_VERSION || 'dev');
    }

    function hasOwn(o, k) {
        return !!o && Object.prototype.hasOwnProperty.call(o, k);
    }

    function newCanvas(w, h) {
        if (typeof root.OffscreenCanvas === 'function') return new root.OffscreenCanvas(w, h);
        if (root.document && typeof root.document.createElement === 'function') {
            const c = root.document.createElement('canvas');
            c.width = w;
            c.height = h;
            return c;
        }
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
        Array.from(listeners).forEach(function (fn) {
            try {
                fn(id);
            } catch (e) {
                if (root.console && root.console.error) root.console.error('startrader prop art: listener failed', e);
            }
        });
    }

    // ---- manifest -----------------------------------------------------------------------------------------------
    function manifest() {
        try {
            const m = ST.shipArt && typeof ST.shipArt.manifest === 'function' ? ST.shipArt.manifest() : null;
            return m && typeof m === 'object' ? m : null;
        } catch (e) {
            return null;
        }
    }

    function finite(v) {
        return typeof v === 'number' && Number.isFinite(v);
    }

    function validTop(t) {
        return !!t && typeof t.file === 'string' && FILE_RE.test(t.file) && finite(t.w) && t.w > 0 && finite(t.h) && t.h > 0 &&
            finite(t.mpp) && t.mpp > 0;
    }

    // The manifest definition of a prop id, or of a rock node name (for example 'rock_1').
    function defOf(propId) {
        const m = manifest();
        const props = m && m.props;
        if (!props || typeof propId !== 'string') return null;
        if (propId !== 'asteroids' && hasOwn(props, propId)) return props[propId];
        const a = props.asteroids;
        if (a && a.rocks && hasOwn(a.rocks, propId)) return a.rocks[propId];
        return null;
    }

    function infoOf(def) {
        if (!def || !finite(def.length) || !(def.length > 0)) return null;
        let rec = infos.get(def);
        if (rec) return rec;
        const top = def.sprites && def.sprites.top ? def.sprites.top : def.top;
        const maskFile = top && typeof top.mask === 'string' && FILE_RE.test(top.mask) ? top.mask : null;
        rec = {
            length: def.length, width: finite(def.width) ? def.width : def.length, height: finite(def.height) ? def.height : 0,
            radius: finite(def.radius) && def.radius > 0 ? def.radius : def.length / 2,
            top: validTop(top) ? { file: top.file, w: top.w, h: top.h, mpp: top.mpp } : null,
            mask: maskFile, paints: Array.isArray(def.paints) ? def.paints : []
        };
        infos.set(def, rec);
        return rec;
    }

    // info(propId) -> { length, width, height, radius, top: { file, w, h, mpp } | null } in metres, or null when unknown.
    // The returned record is shared; callers must not change it.
    function info(propId) {
        const m = manifest();
        if (m !== infoCacheFor) {
            infoCacheFor = m;
            infoCache.clear();
            rockList = null;
        }
        if (typeof propId !== 'string') return null;
        if (infoCache.has(propId)) return infoCache.get(propId);
        const rec = infoOf(defOf(propId));
        // A prop that is missing now may appear later (manifest loads): only cache found records.
        if (rec) infoCache.set(propId, rec);
        return rec;
    }

    function rockNode(i) {
        const m = manifest();
        if (m !== infoCacheFor) {
            infoCacheFor = m;
            infoCache.clear();
            rockList = null;
        }
        if (!rockList) {
            const a = m && m.props && m.props.asteroids;
            let list = a && Array.isArray(a.nodes) ? a.nodes.filter(function (n) {
                return typeof n === 'string';
            }) : [];
            if (!list.length) list = BUILTIN_ROCKS;
            rockList = list;
        }
        const list = rockList;
        const n = Math.floor(Number(i)) || 0;
        return list[((n % list.length) + list.length) % list.length];
    }

    // ---- the station model rule ----------------------------------------------------------------------------------
    function has(id) {
        if (typeof id !== 'string' || !id) return false;
        const m = manifest();
        if (!m || !m.props || typeof m.props !== 'object') return true;
        return hasOwn(m.props, id);
    }

    // clan dock -> rule.clan; rule.economy[dock.economy]; a body of kind 'asteroid' -> rule.asteroid; else rule.default.
    function stationProp(body) {
        const m = manifest();
        const r = m && m.stations && typeof m.stations === 'object' ? m.stations : BUILTIN_RULE;
        const b = body && typeof body === 'object' ? body : null;
        const dock = b && b.dock && typeof b.dock === 'object' ? b.dock : null;
        let pick;
        if (dock && dock.clan !== null && dock.clan !== undefined && dock.clan !== '' && dock.clan !== false) pick = r.clan;
        else if (dock && typeof dock.economy === 'string' && hasOwn(r.economy, dock.economy)) pick = r.economy[dock.economy];
        else if (b && b.kind === 'asteroid') pick = r.asteroid;
        else pick = r.default;
        const chain = [pick, r.clan, r.asteroid, r.default];
        for (let i = 0; i < chain.length; i++) if (has(chain[i])) return chain[i];
        return LAST_RESORT;
    }

    // ---- buoys ------------------------------------------------------------------------------------------------------
    // Two buoys per gate on the line through the gate perpendicular to the star -> gate direction (the star is the
    // origin), 1.6 gate radii to either side. Pure and deterministic: the 2D and the 3D view show them in the same places.
    function buoys(sim) {
        const out = [];
        const list = sim && Array.isArray(sim.bodies) ? sim.bodies : [];
        for (let i = 0; i < list.length; i++) {
            const b = list[i];
            if (!b || b.kind !== 'gate' || !finite(b.x) || !finite(b.y)) continue;
            const r = finite(b.r) && b.r > 0 ? b.r : GATE_RADIUS;
            const d = Math.hypot(b.x, b.y);
            const ux = d > 1e-9 ? b.x / d : 1;
            const uy = d > 1e-9 ? b.y / d : 0;
            const off = BUOY_SPAN * r;
            out.push({ x: b.x - uy * off, y: b.y + ux * off }, { x: b.x + uy * off, y: b.y - ux * off });
        }
        return out;
    }

    // ---- picture loading ----------------------------------------------------------------------------------------------
    function pump() {
        while (loading < MAX_LOADS && loadQ.length) {
            const job = loadQ.shift();
            const rec = job.rec;
            if (job.epoch !== epoch || rec.state !== 'queued') continue;
            rec.state = 'loading';
            loading++;
            const img = new root.Image();
            rec.img = img;
            img.onload = function () {
                if (job.epoch !== epoch) return;
                loading = Math.max(0, loading - 1);
                images.delete(job.file);
                rec.img = null;
                try {
                    job.done(img);
                } catch (e) {
                    if (root.console && root.console.warn) root.console.warn('startrader prop art: picture failed', e);
                }
                img.onload = null;
                img.onerror = null;
                pump();
            };
            img.onerror = function () {
                if (job.epoch !== epoch) return;
                loading = Math.max(0, loading - 1);
                rec.state = 'error';
                rec.errorAt = now();
                rec.img = null;
                img.onload = null;
                img.onerror = null;
                if (root.console && root.console.warn) root.console.warn('startrader prop art: picture failed: ' + job.file);
                pump();
            };
            img.src = '/img/startrader/ships/' + job.file + '?v=' + ver();
        }
    }

    function request(file, done) {
        let rec = images.get(file);
        if (!rec) {
            rec = { state: 'idle', img: null, errorAt: 0, retried: false };
            images.set(file, rec);
        }
        if (rec.state === 'error') {
            if (rec.retried || now() - rec.errorAt < RETRY_MS) return;
            rec.retried = true;
            rec.state = 'idle';
        }
        if (rec.state === 'idle' && typeof root.Image === 'function') {
            rec.state = 'queued';
            loadQ.push({ file: file, rec: rec, epoch: epoch, done: done });
            pump();
        }
    }

    function baseOf(file) {
        const have = bases.get(file);
        if (have) return have;
        request(file, function (img) {
            const w = img.naturalWidth || img.width;
            const h = img.naturalHeight || img.height;
            const c = w > 0 && h > 0 ? newCanvas(w, h) : null;
            const g = c && c.getContext ? c.getContext('2d') : null;
            if (!g) return;
            g.drawImage(img, 0, 0);
            // LRU order is kept by insertion; a hit does not reorder (per-frame cost), eviction drops the oldest.
            bases.set(file, c);
            while (bases.size > BASE_MAX) bases.delete(bases.keys().next().value);
            notify(file);
        });
        return null;
    }

    function maskOf(file, base) {
        const have = masks.get(file);
        if (have && have.length === base.width * base.height * 4) return have;
        request(file, function (img) {
            const c = newCanvas(base.width, base.height);
            const g = c && c.getContext ? c.getContext('2d') : null;
            if (!g) return;
            g.drawImage(img, 0, 0, base.width, base.height);
            masks.set(file, g.getImageData(0, 0, base.width, base.height).data);
            while (masks.size > BASE_MAX) masks.delete(masks.keys().next().value);
            notify(file);
        });
        return null;
    }

    // ---- recolour (one picture per frame) -----------------------------------------------------------------------
    function arm() {
        if (armed) return;
        armed = true;
        const my = epoch;
        const step = function () {
            armed = false;
            if (my !== epoch) return;
            const job = jobs.shift();
            if (job) {
                jobKeys.delete(job.key);
                runJob(job);
            }
            if (jobs.length) arm();
        };
        if (typeof root.requestAnimationFrame === 'function') root.requestAnimationFrame(step);
        else root.setTimeout(step, 16);
    }

    function runJob(job) {
        try {
            const recolour = ST.shipArt && typeof ST.shipArt.recolour === 'function' ? ST.shipArt.recolour : null;
            const w = job.base.width;
            const h = job.base.height;
            const c = recolour ? newCanvas(w, h) : null;
            const cg = c && c.getContext ? c.getContext('2d') : null;
            if (!cg) return;
            const src = job.base.getContext('2d').getImageData(0, 0, w, h);
            const data = recolour(src.data, job.mask, job.paints, job.livery);
            const img = typeof root.ImageData === 'function' ? new root.ImageData(data, w, h) : cg.createImageData(w, h);
            if (typeof root.ImageData !== 'function') img.data.set(data);
            cg.putImageData(img, 0, 0);
            tinted.set(job.key, c);
            while (tinted.size > TINT_MAX) tinted.delete(tinted.keys().next().value);
            notify(job.key);
        } catch (e) {
            if (root.console && root.console.warn) root.console.warn('startrader prop art: recolour failed', e);
        }
    }

    function liveryOf(lv) {
        if (!lv || typeof lv !== 'object') return null;
        const a = typeof lv.a === 'string' && HEX_RE.test(lv.a) ? lv.a.toLowerCase() : null;
        const b = typeof lv.b === 'string' && HEX_RE.test(lv.b) ? lv.b.toLowerCase() : null;
        return a || b ? { a: a, b: b, key: (a || '-') + '|' + (b || '-') } : null;
    }

    // sprite(propId, livery?) -> canvas | null. A prop whose top picture has a mask is recoloured with the entry's paints
    // (cached per id and livery, one picture per frame; the plain picture shows meanwhile); other props ignore the livery.
    function sprite(propId, livery) {
        try {
            const inf = info(propId);
            if (!inf || !inf.top) return null;
            const base = baseOf(inf.top.file);
            if (!base) return null;
            const lv = liveryOf(livery);
            if (!lv || !inf.mask || !inf.paints.length) return base;
            const key = inf.top.file + '|' + lv.key;
            const hit = tinted.get(key);
            if (hit) return hit;
            const mask = maskOf(inf.mask, base);
            if (mask && !jobKeys.has(key)) {
                jobKeys.add(key);
                jobs.push({ key: key, base: base, mask: mask, paints: inf.paints, livery: { a: lv.a, b: lv.b } });
                arm();
            }
            return base;
        } catch (e) {
            return null;
        }
    }

    // draw(ctx, propId, x, y, opts) with opts { length, angle, alpha, livery }: the picture is centred on (x, y); `length` is
    // the size in pixels of the prop's length (metres in the manifest, the picture's long axis); `angle` turns it clockwise on
    // screen (0 = the picture's own up). Without `length` the picture keeps its natural pixel size. Returns whether it was drawn.
    function draw(ctx, propId, x, y, opts) {
        try {
            const o = opts || {};
            const inf = info(propId);
            if (!inf || !inf.top) return false;
            const cv = sprite(propId, o.livery);
            if (!cv) return false;
            const k = finite(o.length) && o.length > 0 ? (o.length * inf.top.mpp) / inf.length : 1;
            const dw = inf.top.w * k;
            const dh = inf.top.h * k;
            ctx.save();
            ctx.translate(x, y);
            if (o.angle) ctx.rotate(o.angle);
            ctx.globalAlpha = o.alpha === undefined ? 1 : o.alpha;
            ctx.drawImage(cv, -dw / 2, -dh / 2, dw, dh);
            ctx.restore();
            return true;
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
        masks.clear();
        tinted.clear();
        jobs.length = 0;
        jobKeys.clear();
        armed = false;
        infoCache.clear();
        infoCacheFor = null;
        rockList = null;
    }

    ST.propArt = {
        stationProp: stationProp, info: info, sprite: sprite, draw: draw, buoys: buoys, rockNode: rockNode, onChange: onChange,
        clear: clear
    };
})(typeof window !== 'undefined' ? window : globalThis);

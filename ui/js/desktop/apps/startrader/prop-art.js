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
            // every livery change reads these pixels back again: a canvas that is read often belongs in the CPU
            const g = c && c.getContext ? c.getContext('2d', { willReadFrequently: true }) : null;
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
            const src = job.base.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h);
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
            ctx.imageSmoothingQuality = 'high';
            ctx.globalAlpha = o.alpha === undefined ? 1 : o.alpha;
            ctx.drawImage(cv, -dw / 2, -dh / 2, dw, dh);
            ctx.restore();
            return true;
        } catch (e) {
            return false;
        }
    }

    // ---- the asteroid belt: one generator for the 3D and the 2D view ---------------------------------------------------
    // Belt rocks are set dressing (the simulation only knows the belt's two radii). The belt is cut into square cells of
    // BELT_CELL units; every cell draws its rocks from the stream (seed, 'belt-rocks', galaxy, system, cx, cy), so any view
    // that asks for the cells near its camera gets the same rocks. Rock radius is in simulation units (the rock models have
    // unit radius), x/y are system coordinates (the star sits at 0, 0), z is a height below the flight plane.
    const BELT_CELL = 600;
    const BELT_CACHE = 4096;
    const BELT_MAX_CELLS = 1600;
    const BELT_KINDS = 3;
    const BELT_SHARE = { low: 0.5, medium: 1, high: 1, ultra: 1 };
    const TAU = Math.PI * 2;
    let beltMemo = null;

    // The part of every cell's rocks a quality tier shows: rocks[].keep < beltShare(tier), the largest rock of a cell first.
    function beltShare(tier) {
        return hasOwn(BELT_SHARE, tier) ? BELT_SHARE[tier] : 1;
    }

    // Rocks per frame of a quality tier: one table for the 3D and the 2D view. Rocks are chosen by keep rank, then by
    // distance to the camera, so both views drop the same rocks when the budget binds.
    const BELT_BUDGET = { low: 150, medium: 400, high: 800, ultra: 1200 };
    function beltBudget(tier) {
        return hasOwn(BELT_BUDGET, tier) ? BELT_BUDGET[tier] : BELT_BUDGET.ultra;
    }

    // Rotation about the vertical axis of the 3D view -> angle of the same rock's top picture on the 2D canvas.
    function topAngle(yaw) {
        return Math.PI - yaw;
    }

    function beltCellRocks(cfg, cx, cy) {
        const rng = ST.rng.stream(cfg.seed, 'belt-rocks', cfg.g, cfg.s, cx, cy);
        const n = rng.irange(0, 4);
        const out = [];
        for (let i = 0; i < n; i++) {
            const x = (cx + rng.next()) * BELT_CELL;
            const y = (cy + rng.next()) * BELT_CELL;
            const r = rng.next() < 0.01 ? rng.range(60, 90) : rng.range(4, 40);
            const z = rng.range(-400, -30);
            const kind = rng.int(BELT_KINDS);
            const rot = rng.range(0, TAU);
            const spin = rng.range(0.05, 0.4);
            const d = Math.hypot(x, y);
            if (d >= cfg.r0 && d <= cfg.r1) out.push({ x: x, y: y, z: z, r: r, node: rockNode(kind), rot: rot, spin: spin, keep: 0 });
        }
        out.sort(function (a, b) {
            return b.r - a.r;
        });
        for (let i = 0; i < out.length; i++) out[i].keep = i / out.length;
        return out;
    }

    // belt(system, seedInfo) with seedInfo { seed, g, s } -> null (no belt) or
    // { inner, outer, cell, cellsNear(x, y, radius, maxCells?) -> [cellKey], rocks(cellKey) -> [{ x, y, z, r, node, rot, spin, keep }] }.
    // rot is the yaw (about the vertical axis) in the 3D view, spin its rate in rad/s; use topAngle(rot) for the 2D picture.
    // The rock lists are shared and cached (bounded, replaced when another system is asked for): callers must not change them.
    function belt(system, seedInfo) {
        const b = system && typeof system === 'object' ? system.belt : null;
        const si = seedInfo && typeof seedInfo === 'object' ? seedInfo : null;
        if (!b || !si || !finite(b.r0) || !finite(b.r1) || !(b.r1 > b.r0) || !ST.rng || typeof ST.rng.stream !== 'function') return null;
        const cfg = { seed: String(si.seed), g: finite(si.g) ? si.g : 0, s: finite(si.s) ? si.s : 0, r0: b.r0, r1: b.r1 };
        const key = [cfg.seed, cfg.g, cfg.s, cfg.r0, cfg.r1].join('|');
        if (beltMemo && beltMemo.key === key) return beltMemo.api;
        const cache = new Map();

        function rocks(cellKey) {
            const p = String(cellKey).split(',');
            const cx = Math.floor(Number(p[0]));
            const cy = Math.floor(Number(p[1]));
            if (!Number.isFinite(cx) || !Number.isFinite(cy)) return [];
            const norm = cx + ',' + cy;
            const hit = cache.get(norm);
            if (hit) return hit;
            const list = beltCellRocks(cfg, cx, cy);
            if (cache.size >= BELT_CACHE) cache.delete(cache.keys().next().value);
            cache.set(norm, list);
            return list;
        }

        // The cells of the belt within `radius` of (x, y). More than maxCells cells are thinned out on a fixed grid (every
        // k-th cell in both directions, the same cells every time), so a far zoomed-out view stays cheap.
        function cellsNear(x, y, radius, maxCells) {
            const out = [];
            if (!finite(x) || !finite(y) || !finite(radius) || radius < 0) return out;
            const cap = finite(maxCells) && maxCells > 0 ? maxCells : BELT_MAX_CELLS;
            const c0x = Math.floor((x - radius) / BELT_CELL);
            const c1x = Math.floor((x + radius) / BELT_CELL);
            const c0y = Math.floor((y - radius) / BELT_CELL);
            const c1y = Math.floor((y + radius) / BELT_CELL);
            const total = (c1x - c0x + 1) * (c1y - c0y + 1);
            const step = total > cap ? Math.ceil(Math.sqrt(total / cap)) : 1;
            for (let cx = Math.ceil(c0x / step) * step; cx <= c1x; cx += step) {
                const x0 = cx * BELT_CELL;
                const x1 = x0 + BELT_CELL;
                for (let cy = Math.ceil(c0y / step) * step; cy <= c1y; cy += step) {
                    const y0 = cy * BELT_CELL;
                    const y1 = y0 + BELT_CELL;
                    const nearO = Math.hypot(Math.max(x0, -x1, 0), Math.max(y0, -y1, 0));
                    const farO = Math.hypot(Math.max(Math.abs(x0), Math.abs(x1)), Math.max(Math.abs(y0), Math.abs(y1)));
                    if (nearO > cfg.r1 || farO < cfg.r0) continue;
                    if (Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(y0 - y, y - y1, 0)) > radius) continue;
                    out.push(cx + ',' + cy);
                }
            }
            return out;
        }

        const api = { inner: cfg.r0, outer: cfg.r1, cell: BELT_CELL, cellsNear: cellsNear, rocks: rocks };
        beltMemo = { key: key, api: api };
        return api;
    }

    // ---- the escape capsule ------------------------------------------------------------------------------------------
    // The capsule leaves the wreck along the ship's last velocity turned 40 degrees to the left (counter-clockwise in
    // simulation coordinates), nose first, at 60 units per second, for as long as the death sequence lasts. One pure rule
    // for the 2D and the 3D view; angle is a simulation heading (radians, counter-clockwise from +x; the picture's own up
    // sits at angle = PI / 2 - heading on the 2D canvas, as for ships).
    const CAPSULE_TURN = 40 * Math.PI / 180;
    const CAPSULE_SPEED = 60;
    const CAPSULE_SECONDS = 1.5;

    // capsule(ev, t) with the death event ev { pod, x, y, vx?, vy?, heading? } and t seconds since it -> { x, y, angle } or
    // null (no capsule was fitted, the event is malformed or the sequence is over). A death event without velocity falls back
    // to its heading, then to +x.
    function capsule(ev, t) {
        if (!ev || typeof ev !== 'object' || !ev.pod || !finite(ev.x) || !finite(ev.y)) return null;
        if (!finite(t) || t < 0 || t > CAPSULE_SECONDS) return null;
        const vx = finite(ev.vx) ? ev.vx : 0;
        const vy = finite(ev.vy) ? ev.vy : 0;
        const base = Math.hypot(vx, vy) > 1e-6 ? Math.atan2(vy, vx) : (finite(ev.heading) ? ev.heading : 0);
        const a = base + CAPSULE_TURN;
        return { x: ev.x + Math.cos(a) * CAPSULE_SPEED * t, y: ev.y + Math.sin(a) * CAPSULE_SPEED * t, angle: a };
    }

    // ---- wonders: what both views share about mining rocks, the space whale and the lairs ------------------------------
    // The model of a rock, the colour of what glows in it and a lighter one for marks on top of that. A volatile rock wears its lava crust whatever it holds.
    const ROCK_LOOK = Object.freeze({
        ore: Object.freeze({ prop: 'vein-ore', glow: '#ffab3d', mark: '#ffdca6' }), crystal: Object.freeze({ prop: 'vein-crystal', glow: '#4fe3e6', mark: '#c4fbfc' }),
        gem: Object.freeze({ prop: 'vein-gems', glow: '#ff6fc4', mark: '#ffd0ec' }), ice: Object.freeze({ prop: 'vein-ice', glow: '#8fd4ff', mark: '#e2f5ff' }),
        volatile: Object.freeze({ prop: 'volatile', glow: '#ff5a26', mark: '#ffc7b0' })
    });
    function rockLook(rock) {
        return ROCK_LOOK[rock && rock.volatile ? 'volatile' : rock && rock.kind] || ROCK_LOOK.ore;
    }

    // The whale is 360 units long and swims below the flight plane: it never covers a ship from above, and nothing can hit it.
    const WHALE = Object.freeze({ LENGTH: 360, SPEED: 24, DEPTH: 100, CHANCE: 0.07, WAY: 400, ROOM: 300 });
    const whales = new WeakMap();   // sim -> the whale that lives there or null

    function clearWay(sim, w) {
        const ux = Math.cos(w.heading);
        const uy = Math.sin(w.heading);
        const far = WHALE.SPEED * WHALE.WAY;
        return sim.bodies.concat(sim.field || [], sim.lair || []).every(function (b) {
            const along = Math.max(0, Math.min(far, (b.x - w.x) * ux + (b.y - w.y) * uy));
            return Math.hypot(b.x - w.x - ux * along, b.y - w.y - uy * along) > (b.r || 0) + WHALE.ROOM;
        });
    }

    // On about one day in fourteen a whale passes one of the ports of a system, always the same one on the same day.
    function wildWhale(sim, world) {
        const r = ST.rng.stream(sim.info.seed, 'whale', sim.info.systemId, Math.floor(Number(world.day) || 0));
        const ports = sim.bodies.filter(function (b) { return b.dock; });
        if (!r.chance(WHALE.CHANCE) || !ports.length) return null;
        for (let n = 0; n < 10; n++) {
            const b = r.pick(ports);
            const a = r.range(0, TAU);
            const q = b.r + r.range(750, 1250);
            const h = a + (r.chance(0.5) ? 0.5 : -0.5) * Math.PI;
            const back = WHALE.SPEED * r.range(20, 110);
            const w = { x: b.x + Math.cos(a) * q - Math.cos(h) * back, y: b.y + Math.sin(a) * q - Math.sin(h) * back, heading: h, t: 0 };
            if (clearWay(sim, w)) return w;
        }
        return null;
    }

    // whale(sim, world) -> null or { x, y, heading, t } with t = seconds since it appeared: the same place in both views at the same
    // simulation time. The whale of a signal (sim.flags.whale) wins over the wild one.
    function whale(sim, world) {
        if (!sim || !sim.info || !Array.isArray(sim.bodies)) return null;
        let w = sim.flags && sim.flags.whale;
        if (!w || typeof w !== 'object') {
            if (!whales.has(sim)) {
                if (!world) return null;
                whales.set(sim, wildWhale(sim, world));
            }
            w = whales.get(sim);
        }
        if (!w || !finite(w.x) || !finite(w.y) || !finite(w.heading)) return null;
        const t = (Number(sim.t) || 0) - (Number(w.t) || 0);
        return { x: w.x + Math.cos(w.heading) * WHALE.SPEED * t, y: w.y + Math.sin(w.heading) * WHALE.SPEED * t, heading: w.heading, t: t };
    }

    // The nest of every legend: how many pieces of what lie around, and how many lamps burn. All of it lies below the flight plane.
    const NEST = Object.freeze({
        kettle: { rock: 3, derelict: 1, pod: 9, lamps: 11 }, rustjaw: { rock: 2, derelict: 5, pod: 3, lamps: 6 }, sszil: { rock: 6, mine: 9, lamps: 14 },
        iikra: { 'vein-ice': 7, rock: 1, lamps: 6 }, vesper: { derelict: 2, rock: 1, buoy: 6, lamps: 12 }, abbot: { derelict: 6, rock: 1, lamps: 7 }
    });
    const NEST_SIZE = Object.freeze({ rock: [34, 70], derelict: [30, 52], pod: [5, 9], mine: [8, 13], buoy: [9, 13], 'vein-ice': [22, 62] });
    let nestMemo = null;

    // lairNest(sim) -> null or { key, glow, pieces: [{ prop, node, x, y, h, r, rot, spin, tilt }], lamps: [{ x, y, h, size, phase }] }.
    function lairNest(sim) {
        const L = sim && sim.lair;
        if (!L || !ST.rng || !NEST[L.legend]) return null;
        const key = [sim.info.seed, sim.info.systemId, L.legend, L.x, L.y].join('|');
        if (nestMemo && nestMemo.key === key) return nestMemo;
        const r = ST.rng.stream(sim.info.seed, 'lair-nest', L.legend, sim.info.systemId);
        const x = ST.legends && ST.legends.LIST ? ST.legends.LIST.find(function (q) { return q.id === L.legend; }) : null;
        const plan = NEST[L.legend];
        const out = { key: key, glow: (x && x.livery.glow) || '#ffb050', pieces: [], lamps: [] };
        Object.keys(NEST_SIZE).forEach(function (id) {
            for (let i = 0; i < (plan[id] || 0); i++) {
                const size = r.range(NEST_SIZE[id][0], NEST_SIZE[id][1]);
                let p = null;
                for (let n = 0; n < 20 && !p; n++) {
                    const a = r.range(0, TAU);
                    const d = L.r * r.range(0.16, 0.92);
                    const q = { x: L.x + Math.cos(a) * d, y: L.y + Math.sin(a) * d };
                    if (n === 19 || out.pieces.every(function (o) { return Math.hypot(o.x - q.x, o.y - q.y) > o.r + size + 14; })) p = q;
                }
                const wreck = id === 'derelict';
                out.pieces.push({
                    prop: id === 'rock' ? 'asteroids' : id, node: id === 'rock' ? rockNode(i) : null, x: p.x, y: p.y, h: -(size + r.range(34, 90)), r: size,
                    rot: r.range(0, TAU), spin: r.range(0.01, 0.05) * (r.chance(0.5) ? 1 : -1), tilt: wreck ? r.range(-0.25, 0.25) : 0
                });
            }
        });
        for (let i = 0; i < plan.lamps; i++) {
            const o = out.pieces[i % out.pieces.length];
            const a = r.range(0, TAU);
            out.lamps.push({ x: o.x + Math.cos(a) * o.r * 0.7, y: o.y + Math.sin(a) * o.r * 0.7, h: o.h + o.r * 0.5, size: r.range(9, 18), phase: i / plan.lamps });
        }
        nestMemo = out;
        return out;
    }

    // ---- what both cameras keep in the picture ----------------------------------------------------------------------------
    // FAR: how far outside its radius a port counts as soon as it is the course (PAD: without a course); HOLD: seconds it stays after that.
    const SEEN = Object.freeze({ FAR: 1600, PAD: 500, GATE: 800, FIELD: 900, LAIR: 1300, FIGHT: 1600, HOLD: 1.5, EVERY: 0.2, AWAY: 45 });

    function bodyById(sim, id) {
        for (let i = 0; i < sim.bodies.length; i++) if (sim.bodies[i].id === id) return sim.bodies[i];
        return null;
    }

    function inFight(sim) {
        const M = ST.viewMarks;
        return !!M && typeof M.engaged === 'function' && M.engaged(sim, SEEN.FIGHT).length > 0;
    }

    function wantedOf(sim, world, p) {
        const nav = sim.nav || {};
        const gap = function (o) { return Math.hypot(o.x - p.x, o.y - p.y) - (o.r || 0); };
        const spot = function (kind, o, r) { return { kind: kind, id: o.id || kind, x: o.x, y: o.y, r: r || o.r || 0, port: false }; };
        const dk = p.flags && p.flags.docking ? bodyById(sim, p.flags.docking.dockId) : null;
        if (dk) return spot('dock', dk);
        const info = ST.sim && typeof ST.sim.landInfo === 'function' ? ST.sim.landInfo(sim, world) : null;
        const port = info ? bodyById(sim, info.bodyId) : null;
        let f = null;
        if (inFight(sim)) f = null;
        else if (port && gap(port) <= (nav.kind === 'body' && nav.id === port.id ? SEEN.FAR : SEEN.PAD)) f = spot('port', port);
        else if (nav.kind === 'body' && bodyById(sim, nav.id) && gap(bodyById(sim, nav.id)) <= SEEN.FAR) f = spot('port', bodyById(sim, nav.id));
        else {
            const gate = sim.bodies.find(function (b) { return b.kind === 'gate'; });
            if (gate && gap(gate) <= (nav.kind === 'gate' ? SEEN.FAR : SEEN.GATE)) f = spot('gate', gate);
            else if (sim.field && nav.kind === 'field' && nav.id !== 'lair' && gap(sim.field) <= SEEN.FIELD && gap(sim.field) > -0.35 * sim.field.r) f = spot('field', sim.field);
            else if (sim.lair && sim.lair.state === 'hidden' && gap(sim.lair) <= SEEN.LAIR) f = spot('lair', sim.lair);
        }
        if (port) return Object.assign(f || spot('none', port), { port: true, px: port.x, py: port.y, pr: port.r, pid: port.id, pkind: port.kind });
        return f;
    }

    // follower() -> look(sim, world, now in seconds) -> null or { kind, id, x, y, r, quiet, port }: the port, gate, field or lair the captain is
    // flying to. A fight or flying away lets go of it, everything else keeps it for HOLD seconds. quiet: the port the ship has just left, as long as nobody
    // asks for it. look.port is the port the landing prompt speaks of, for the marker at the edge. Every view keeps a follower of its own.
    function follower() {
        let of = null;
        let at = -1e9;
        let held = null;
        let until = 0;
        let home = '';
        let away = false;
        const look = function (sim, world, now) {
            const p = sim && Array.isArray(sim.ents) ? sim.ents[0] : null;
            if (of !== sim) { of = sim; at = -1e9; held = null; home = null; away = false; look.port = null; }
            if (!p || !world || sim.end || sim.travel || sim.cruise || !(p.hp > 0) || (sim.janus && sim.janus.active)) { look.port = null; held = null; return null; }
            if (now - at < SEEN.EVERY && now >= at) return held;
            at = now;
            const w = wantedOf(sim, world, p);
            look.port = w && w.port ? { id: w.pid, kind: w.pkind, x: w.px, y: w.py, r: w.pr } : null;
            if (home === null) home = look.port ? look.port.id : '';
            else if (home && (!look.port || look.port.id !== home)) home = '';
            const f = w && w.kind !== 'none' ? w : null;
            if (f) {
                const d = Math.hypot(p.x - f.x, p.y - f.y) || 1;
                const out = ((p.x - f.x) * (p.vx || 0) + (p.y - f.y) * (p.vy || 0)) / d;
                const course = f.kind === 'dock' || (sim.autopilot && sim.nav && (sim.nav.id === f.id || sim.nav.kind === f.kind));
                if (course || out < 8) away = false;
                else if (out > SEEN.AWAY) away = true;
                if (home === f.id && (course || out < -20)) home = '';
                if (!away) {
                    held = { kind: f.kind, id: f.id, x: f.x, y: f.y, r: f.r, quiet: home === f.id };
                    until = now + SEEN.HOLD;
                }
            }
            if (held && (now > until || inFight(sim))) held = null;
            return held;
        };
        look.port = null;
        return look;
    }

    // The projected bearing is shared by the tactical view and the perspective overlay.
    // Keep an off-screen objective visible even if the player turned past the wheel.
    function bearing(ctx, sim, w, h, x, y, behind) {
        const lane = sim.janus;
        if (!lane || !lane.active) return;
        const dx = x - w / 2, dy = y - h / 2;
        const scale = Math.min(1, (w * .5 - 45) / Math.max(1, Math.abs(dx)), (h * .5 - 78) / Math.max(1, Math.abs(dy)));
        const edge = behind || scale < 1;
        const cx = w / 2 + dx * scale, cy = h / 2 + dy * scale;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.strokeStyle = '#091524';
        ctx.fillStyle = '#71f9ff';
        ctx.lineWidth = 3;
        ctx.beginPath();
        if (edge) {
            ctx.rotate(Math.atan2(dy, dx));
            ctx.moveTo(12, 0); ctx.lineTo(-8, -9); ctx.lineTo(-3, 0); ctx.lineTo(-8, 9);
        } else {
            ctx.moveTo(0, -8); ctx.lineTo(7, 0); ctx.lineTo(0, 8); ctx.lineTo(-7, 0);
        }
        ctx.closePath();
        ctx.stroke(); ctx.fill();
        ctx.restore();
    }

    let wheelImage = null;
    function wheelURL() {
        const path = '/3d/startrader/v1/relay.webp';
        return (root.AuraLazyAssets && root.AuraLazyAssets.versionedURL && root.AuraLazyAssets.versionedURL(path)) || path + '?v=' + ver();
    }

    function guidance(ctx, cam, sim) {
        const lane = sim.janus;
        if (!lane) return;
        const z = cam.zoom, p = sim.ents[0];
        const from = cam.toScreen(lane.x, lane.y);
        const t = cam.reduced ? 0 : sim.t;
        if (!wheelImage && typeof root.Image === 'function') {
            wheelImage = new root.Image();
            wheelImage.src = wheelURL();
        }
        ctx.save();
        try {
            ctx.strokeStyle = '#81e9ff';
            ctx.lineWidth = 1.4;
            if (lane.active) {
                ctx.globalAlpha = .48;
                ctx.setLineDash([6, 9]);
                ctx.lineDashOffset = -t * 18;
                ctx.beginPath();
                ctx.moveTo(...cam.toScreen(p.x, p.y));
                for (let i = lane.next; i < lane.gates.length; i++) ctx.lineTo(...cam.toScreen(lane.gates[i].x, lane.gates[i].y));
                ctx.stroke();
                ctx.setLineDash([]);
                ctx.globalAlpha = 1;
                // The bright spine is the actual swept contact plane.
                ctx.save();
                ctx.translate(...cam.toScreen(lane.x + lane.front * lane.ux, lane.y + lane.front * lane.uy));
                ctx.rotate(Math.PI / 2 - Math.atan2(lane.uy, lane.ux));
                const band = ctx.createLinearGradient(0, -46 * z, 0, 46 * z);
                band.addColorStop(0, '#ff446600'); band.addColorStop(.44, '#fd50445e');
                band.addColorStop(.5, '#fff3bb'); band.addColorStop(.56, '#fd63386b'); band.addColorStop(1, '#ff446600');
                ctx.fillStyle = band;
                ctx.fillRect(-500 * z, -46 * z, 1000 * z, 92 * z);
                ctx.strokeStyle = '#ffbd84';
                ctx.beginPath();
                for (let i = -50; i <= 50; i++) ctx.lineTo(10 * i * z, Math.sin(i * 5 + t * 9) * (4 + 3 * Math.cos(i + t)) * z);
                ctx.stroke();
                ctx.restore();
            } else if (lane.gates.length === 1 && Math.hypot(p.x - lane.x, p.y - lane.y) < 510) {
                // Departure strobes give scale and depth even at the close tactical zoom.
                ctx.save();
                ctx.translate(from[0], from[1]);
                ctx.rotate(-Math.atan2(lane.uy, lane.ux));
                for (let j = 0; j < 18; j++) {
                    ctx.globalAlpha = .26 + .56 * Math.pow(.5 + .5 * Math.cos(t * 3 - j * .6), 4);
                    ctx.strokeStyle = j % 4 === 0 ? '#ffb361' : '#81e9ff';
                    ctx.beginPath();
                    for (const sign of [-1, 1]) {
                        ctx.moveTo((j * 18 - 24) * z, 44 * sign * z);
                        ctx.lineTo((j * 18 - 18) * z, 44 * sign * z);
                    }
                    ctx.stroke();
                }
                ctx.restore();
            }
            lane.gates.forEach((g, i) => {
                const xy = cam.toScreen(g.x, g.y), size = Math.max(26, 300 * z);
                if (xy[0] < -size || xy[1] < -size || xy[0] > cam.W + size || xy[1] > cam.H + size) return;
                ctx.save();
                ctx.translate(xy[0], xy[1]);
                ctx.rotate(Math.PI / 2 - g.heading);
                ctx.globalAlpha = i < lane.next ? .43 : 1;
                if (wheelImage && wheelImage.complete && wheelImage.naturalWidth) ctx.drawImage(wheelImage, -size / 2, -size / 2, size, size);
                ctx.scale(1, .6);
                const r = .268 * size;
                const ink = i < lane.next ? '#63ffae' : '#49edff';
                ctx.strokeStyle = ink;
                ctx.lineWidth = Math.max(2, size * .009);
                ctx.beginPath(); ctx.arc(0, 0, r, 0, 2 * Math.PI); ctx.stroke();
                const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.3 * r);
                halo.addColorStop(0, ink + '00'); halo.addColorStop(.76, ink + '58'); halo.addColorStop(1, ink + '00');
                ctx.fillStyle = halo;
                ctx.fillRect(-2 * r, -2 * r, 4 * r, 4 * r);
                if (lane.active && i === lane.next) {
                    ctx.setLineDash([r * .26, r * .1327]);
                    ctx.lineDashOffset = -t * r * .45;
                    ctx.beginPath(); ctx.arc(0, 0, r * 1.43, 0, 2 * Math.PI); ctx.stroke();
                }
                ctx.restore();
            });
            // A half-second of inertial travel. The course dashes above point to
            // the gate, this vector points where the loaded hull will drift.
            if (lane.active && Math.hypot(p.vx, p.vy) > 5) {
                ctx.translate(...cam.toScreen(p.x, p.y));
                ctx.rotate(-Math.atan2(p.vy, p.vx));
                const r = Math.max(16, 1.4 * p.stats.radius * z);
                const reach = Math.min(165, Math.max(r + 16, Math.hypot(p.vx, p.vy) * z * .5));
                ctx.lineWidth = 1.6;
                ctx.strokeStyle = '#ffe4a5';
                ctx.beginPath();
                ctx.arc(0, 0, r, -.65, .65);
                ctx.moveTo(r, 0); ctx.lineTo(reach, 0);
                ctx.moveTo(reach - 7, -4); ctx.lineTo(reach, 0); ctx.lineTo(reach - 7, 4);
                ctx.stroke();
            }
        } finally { ctx.restore(); }
    }

    function clear() {
        wheelImage = null;
        epoch++;
        beltMemo = null;
        nestMemo = null;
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
        belt: belt, beltShare: beltShare, beltBudget: beltBudget, topAngle: topAngle, capsule: capsule, CAPSULE_SECONDS: CAPSULE_SECONDS,
        guidance, wheelURL, bearing, rockLook: rockLook, whale: whale, WHALE: WHALE, lairNest: lairNest, follower: follower, clear: clear
    };
})(typeof window !== 'undefined' ? window : globalThis);

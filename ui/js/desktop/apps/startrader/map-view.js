/* StarTrader map-view: canvas renderer, camera and input of the star map; the modes live in map-view-galaxy.js and map-view-system.js. Presentation module. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const INK = '#e8e2d0';
    const DIM = '#9a9686';
    const ACCENT = '#f2a93b';
    const TWEEN_MS = 320;
    const DASH_MS = 50;
    const HOLD_DELAY_MS = 180;
    const PAN_STEP = 48;
    const PAN_SPEED = 600;
    const PARK_MS = 400;
    const OVERLAYS = ['none', 'political', 'economy', 'security', 'price'];
    const MODES = ['galaxy', 'system', 'universe'];

    function clamp(v, lo, hi) {
        return v < lo ? lo : (v > hi ? hi : v);
    }

    function safe(fn, fallback) {
        try {
            return fn();
        } catch (e) {
            return fallback;
        }
    }

    function noopView() {
        const view = {
            setMode: function () {}, setOverlay: function () {}, setRoute: function () {}, focus: function () {},
            render: function () {}, resize: function () {}, dispose: function () {}, key: function () { return false; },
            setActive: function () {}, setSim: function () {}, select: function () {}, invalidate: function () {},
            redraw: function () {}, setLabels: function () {},
            state: function () { return { mode: 'galaxy', g: 0, s: 0, overlay: 'none', commodity: null, side: 'buy', cam: { cx: 0, cy: 0, zoom: 1, z0: 1 } }; }
        };
        return view;
    }

    function modeOf(name) {
        return ST.mapViewModes && ST.mapViewModes[name] ? ST.mapViewModes[name] : null;
    }

    function samePick(a, b) {
        if (!a || !b) return a === b;
        return a.kind === b.kind && a.g === b.g && a.s === b.s && a.bodyId === b.bodyId && a.entId === b.entId;
    }

    function create(opts) {
        const canvas = opts && opts.canvas;
        const c2d = canvas && canvas.getContext ? canvas.getContext('2d') : null;
        if (!c2d) return noopView();
        const own = new AbortController();
        const listen = { signal: own.signal };
        const now = function () { return typeof performance !== 'undefined' ? performance.now() : 0; };
        const reduced = function () { return !!(opts.reducedMotion && opts.reducedMotion()); };
        const worldOf = function () { return opts.world(); };

        let disposed = false;
        let active = true;
        let mode = 'galaxy';
        let g = 0;
        let s = 0;
        let overlay = 'none';
        let commodity = null;
        let side = 'buy';
        let route = null;
        let sim = opts.sim || null;
        let labels = opts.labels || {};
        let cam = null;
        let data = null;
        let dataKey = '';
        let dataDirty = true;
        let selected = null;
        let hover = null;
        let w = 0;
        let h = 0;
        let dpr = 1;
        let raf = 0;
        let parkTimer = 0;
        let noteWarp = false;
        let dirty = true;
        let tween = null;
        let lastTs = 0;
        let lastDash = 0;
        let hoverEv = null;
        let lastTap = null;
        let gesture = null;
        let pinch = null;
        const cams = new Map();
        const held = new Map();
        const pointers = new Map();

        const start = worldOf();
        if (start) {
            g = start.loc.g;
            s = start.loc.s;
        }

        function makeCanvas(cw, ch) {
            const doc = canvas.ownerDocument || (typeof document !== 'undefined' ? document : null);
            if (!doc) return null;
            const c = doc.createElement('canvas');
            c.width = cw;
            c.height = ch;
            return c;
        }

        function currentKey() {
            if (mode === 'universe') return 'universe';
            return mode === 'galaxy' ? 'galaxy:' + g : 'system:' + g + ':' + s;
        }

        function ensureData() {
            const world = worldOf();
            const m = modeOf(mode);
            if (!world || !m) return false;
            const key = currentKey();
            if (dataDirty || !data || key !== dataKey) {
                if (cam && dataKey) cams.set(dataKey, cam);
                data = m.data(world, { g: g, s: s }, sim);
                dataKey = key;
                dataDirty = false;
                if (!data) return false;
                const fresh = w > 0 && h > 0 ? ST.mapMath.fit(mode, w, h, m.bounds(data, w, h)) : { cx: 0, cy: 0, zoom: 1, z0: 1 };
                const old = cams.get(key);
                cam = old ? { cx: old.cx, cy: old.cy, zoom: old.zoom / old.z0 * fresh.z0, z0: fresh.z0 } : fresh;
                if (!old) cams.set(key, cam);
            }
            return !!data;
        }

        function bounds() {
            const m = modeOf(mode);
            return m && data ? m.bounds(data, w, h) : { x0: 0, y0: 0, x1: 1, y1: 1 };
        }

        function mark() {
            dirty = true;
            schedule();
        }

        // Whether the game's window is on show (the screen context's isActive); true when the host does not tell.
        function visible() {
            if (typeof opts.isActive !== 'function') return true;
            return safe(opts.isActive, true) !== false;
        }

        function schedule() {
            if (raf || parkTimer || disposed || !active || typeof requestAnimationFrame !== 'function') return;
            if (!visible()) {
                park();
                return;
            }
            raf = requestAnimationFrame(frame);
        }

        // A hidden window draws nothing and runs no frame loop; a slow check brings the chart back when the window returns.
        function park() {
            if (parkTimer || disposed || typeof setTimeout !== 'function') return;
            parkTimer = setTimeout(function () {
                parkTimer = 0;
                if (disposed || !active) return;
                if (visible()) {
                    lastTs = 0;
                    dirty = true;
                    schedule();
                } else {
                    park();
                }
            }, PARK_MS);
        }

        function cancel() {
            if (raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(raf);
            raf = 0;
            if (parkTimer && typeof clearTimeout === 'function') clearTimeout(parkTimer);
            parkTimer = 0;
            lastTs = 0;
        }

        function animating() {
            const world = worldOf();
            if (!world || reduced()) return false;
            if (route) return true;
            return mode === 'galaxy' && g === world.loc.g;
        }

        function panPx(dx, dy) {
            if (!cam) return;
            cam.cx += dx / cam.zoom;
            cam.cy += (mode === 'system' ? -dy : dy) / cam.zoom;
            cam = ST.mapMath.clampCenter(cam, bounds());
            cams.set(dataKey, cam);
            mark();
        }

        function setCam(next) {
            cam = ST.mapMath.clampCenter(next, bounds());
            cams.set(dataKey, cam);
            mark();
        }

        function frame(ts) {
            raf = 0;
            if (disposed || !active) return;
            if (!visible()) {
                park();
                return;
            }
            const dt =lastTs ? Math.min(0.1, (ts - lastTs) / 1000) : 0.016;
            lastTs = ts;
            let again = false;
            if (tween) {
                const t = clamp((ts - tween.t0) / TWEEN_MS, 0, 1);
                const e = ST.util.smooth(t);
                cam = {
                    cx: tween.from.cx + (tween.to.cx - tween.from.cx) * e, cy: tween.from.cy + (tween.to.cy - tween.from.cy) * e,
                    zoom: tween.from.zoom + (tween.to.zoom - tween.from.zoom) * e, z0: cam.z0
                };
                cams.set(dataKey, cam);
                dirty = true;
                if (t >= 1) tween = null;
                else again = true;
            }
            if (held.size) {
                const t = now();
                let mx = 0;
                let my = 0;
                held.forEach(function (v) {
                    if (t - v.t0 >= HOLD_DELAY_MS) {
                        mx += v.dx;
                        my += v.dy;
                    }
                });
                if (mx || my) {
                    cam.cx += mx * PAN_SPEED * dt / cam.zoom;
                    cam.cy += (mode === 'system' ? -my : my) * PAN_SPEED * dt / cam.zoom;
                    cam = ST.mapMath.clampCenter(cam, bounds());
                    cams.set(dataKey, cam);
                    dirty = true;
                }
                again = true;
            }
            if (hoverEv) {
                const ev = hoverEv;
                hoverEv = null;
                updateHover(ev.x, ev.y, ev.touch);
            }
            if (animating()) {
                if (ts - lastDash >= DASH_MS) {
                    lastDash = ts;
                    dirty = true;
                }
                again = true;
            }
            if (dirty) paint(ts);
            if (again) schedule();
        }

        function lookNow(ts, world) {
            const stats = safe(function () { return ST.ships.stats(world.player.ship); }, null);
            return {
                world: world, labels: labels, accent: opts.accent || ACCENT, ink: opts.ink || INK, dim: opts.dim || DIM,
                overlay: overlay, commodity: commodity, side: side, hover: hover, sel: selected, planned: route,
                course: ST.course ? ST.course.get(world) : null, motion: !reduced(), time: ts / 1000,
                reach: stats ? ST.mapMath.reach(stats, world.player.ship.fuel) : null, art: opts.art || ST.art,
                planetArt: opts.planetArt || ST.planetArt, propArt: opts.propArt || ST.propArt, shipArt: opts.shipArt || ST.shipArt, makeCanvas: makeCanvas, sim: sim
            };
        }

        function paint(ts) {
            dirty = false;
            if (!w || !h) return;
            const world = worldOf();
            if (!world || !ensureData()) return;
            c2d.setTransform(dpr, 0, 0, dpr, 0, 0);
            c2d.clearRect(0, 0, w, h);
            const m = modeOf(mode);
            safe(function () {
                m.draw(c2d, cam, w, h, data, lookNow(ts === undefined ? now() : ts, world));
            }, null);
            if (mode !== 'system') edgeFade();
            // a system chart drawn apart near the star says so in the screen's legend
            const warped = mode === 'system' && !!(data && data.lay && data.lay.warped);
            if (warped !== noteWarp) {
                noteWarp = warped;
                if (typeof opts.onWarp === 'function') safe(function () { opts.onWarp(warped); }, null);
            }
        }

        // Stars and lines that run out of the frame fade into the dark of the chart over its last 22 px: nothing looks cut in half.
        function edgeFade() {
            const fw = Math.min(22, w / 4, h / 4);
            if (!(fw > 4)) return;
            const edge = 'rgba(4, 6, 14, 0.92)';
            const none = 'rgba(4, 6, 14, 0)';
            const strips = [[0, 0, fw, h, 0, 0, fw, 0], [w - fw, 0, fw, h, w, 0, w - fw, 0], [0, 0, w, fw, 0, 0, 0, fw], [0, h - fw, w, fw, 0, h, 0, h - fw]];
            c2d.save();
            strips.forEach(function (st) {
                const gr = c2d.createLinearGradient(st[4], st[5], st[6], st[7]);
                gr.addColorStop(0, edge);
                gr.addColorStop(1, none);
                c2d.fillStyle = gr;
                c2d.fillRect(st[0], st[1], st[2], st[3]);
            });
            c2d.restore();
        }

        function updateHover(x, y, touch) {
            const p = pickAt(x, y, touch);
            if (!samePick(p, hover)) {
                hover = p;
                canvas.style.cursor = p ? 'pointer' : 'grab';
                dirty = true;
                schedule();
            }
            if (opts.onHover) opts.onHover(p, x, y);
        }

        function pickAt(x, y, touch) {
            if (!ensureData() || !cam) return null;
            const m = modeOf(mode);
            const pts = m.points(data, cam, w, h);
            const r = touch ? 16 : 12;
            const idx = ST.mapMath.pick(pts.map(function (p) { return [p.sx, p.sy]; }), x, y, r);
            let found = idx >= 0 ? pts[idx] : null;
            if (!found) {
                let bestD = Infinity;
                for (let i = 0; i < pts.length; i++) {
                    const p = pts[i];
                    if (!(p.hitR > r)) continue;
                    const d = Math.hypot(p.sx - x, p.sy - y);
                    if (d <= p.hitR && d < bestD) {
                        bestD = d;
                        found = p;
                    }
                }
            }
            if (!found) return null;
            const out = { kind: found.kind, g: found.g };
            if (found.s !== undefined) out.s = found.s;
            if (found.bodyId !== undefined) out.bodyId = found.bodyId;
            if (found.entId !== undefined) out.entId = found.entId;
            return out;
        }

        // ---- input ------------------------------------------------------------------------------------

        function local(ev) {
            const rect = canvas.getBoundingClientRect();
            const k = rect.width > 0 && canvas.clientWidth > 0 ? canvas.clientWidth / rect.width : 1; // text size zoom: visual px -> layout px
            return [(ev.clientX - rect.left) * k, (ev.clientY - rect.top) * k];
        }

        function onDown(ev) {
            if (ev.pointerType === 'mouse' && ev.button !== 0) return;
            const p = local(ev);
            pointers.set(ev.pointerId, { x: p[0], y: p[1], touch: ev.pointerType !== 'mouse' });
            safe(function () { canvas.setPointerCapture(ev.pointerId); }, null);
            tween = null;
            if (pointers.size === 1) {
                gesture = { x0: p[0], y0: p[1], lx: p[0], ly: p[1], t0: ev.timeStamp, moved: false, touch: ev.pointerType !== 'mouse' };
                canvas.style.cursor = 'grabbing';
            } else if (pointers.size === 2) {
                const a = Array.from(pointers.values());
                pinch = { d: Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1, mx: (a[0].x + a[1].x) / 2, my: (a[0].y + a[1].y) / 2 };
                if (gesture) gesture.moved = true;
            }
        }

        function onMove(ev) {
            const p = local(ev);
            const rec = pointers.get(ev.pointerId);
            if (!rec) {
                hoverEv = { x: p[0], y: p[1], touch: ev.pointerType !== 'mouse' };
                schedule();
                return;
            }
            rec.x = p[0];
            rec.y = p[1];
            if (!cam) return;
            if (pointers.size >= 2 && pinch) {
                const a = Array.from(pointers.values());
                const d = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1;
                const mx = (a[0].x + a[1].x) / 2;
                const my = (a[0].y + a[1].y) / 2;
                let next = ST.mapMath.zoomAt(cam, mode, w, h, mx, my, d / pinch.d);
                next.cx -= (mx - pinch.mx) / next.zoom;
                next.cy += (mode === 'system' ? (my - pinch.my) : -(my - pinch.my)) / next.zoom;
                pinch = { d: d, mx: mx, my: my };
                setCam(next);
                return;
            }
            if (gesture) {
                if (!gesture.moved && Math.hypot(p[0] - gesture.x0, p[1] - gesture.y0) > 6) gesture.moved = true;
                if (gesture.moved) {
                    const dx = p[0] - gesture.lx;
                    const dy = p[1] - gesture.ly;
                    gesture.lx = p[0];
                    gesture.ly = p[1];
                    panPx(-dx, -dy);
                }
            }
        }

        function onUp(ev) {
            const rec = pointers.get(ev.pointerId);
            pointers.delete(ev.pointerId);
            safe(function () { canvas.releasePointerCapture(ev.pointerId); }, null);
            if (pointers.size < 2) pinch = null;
            if (!rec || !gesture) return;
            if (pointers.size > 0) return;
            const g0 = gesture;
            gesture = null;
            canvas.style.cursor = hover ? 'pointer' : 'grab';
            if (ev.type === 'pointercancel' || g0.moved) return;
            if (g0.touch && ev.timeStamp - g0.t0 >= 400) return;
            const pick = pickAt(rec.x, rec.y, g0.touch);
            const double = !!(lastTap && ev.timeStamp - lastTap.t < 350 && samePick(lastTap.pick, pick));
            lastTap = double ? null : { t: ev.timeStamp, pick: pick };
            selected = pick;
            mark();
            if (opts.onSelect) opts.onSelect(pick, double);
        }

        function onLeave(ev) {
            if (pointers.has(ev.pointerId)) return;
            hoverEv = null;
            if (hover) {
                hover = null;
                mark();
            }
            if (opts.onHover) opts.onHover(null, 0, 0);
        }

        function onWheel(ev) {
            ev.preventDefault();
            if (!cam) return;
            const lines = ev.deltaMode === 1 ? 33 : 1;
            const factor = clamp(Math.pow(1.15, -(ev.deltaY * lines) / 100), 0.5, 2);
            const p = local(ev);
            tween = null;
            setCam(ST.mapMath.zoomAt(cam, mode, w, h, p[0], p[1], factor));
        }

        const PAN_KEYS = {
            ArrowLeft: [-1, 0], a: [-1, 0], A: [-1, 0], ArrowRight: [1, 0], d: [1, 0], D: [1, 0],
            ArrowUp: [0, -1], w: [0, -1], W: [0, -1], ArrowDown: [0, 1], s: [0, 1], S: [0, 1]
        };

        function key(ev) {
            if (disposed || !cam || ev.ctrlKey || ev.metaKey || ev.altKey) return false;
            const k = ev.key;
            if (Object.prototype.hasOwnProperty.call(PAN_KEYS, k)) {
                const v = PAN_KEYS[k];
                const hk = heldKey(k);
                if (!ev.repeat && !held.has(hk)) {
                    tween = null;
                    panPx(v[0] * PAN_STEP, v[1] * PAN_STEP);
                    held.set(hk, { dx: v[0], dy: v[1], t0: now() });
                    schedule();
                }
                return true;
            }
            if (k === '+' || k === '=' || k === 'Add') {
                setCam(ST.mapMath.zoomAt(cam, mode, w, h, w / 2, h / 2, 1.25));
                return true;
            }
            if (k === '-' || k === '_' || k === 'Subtract') {
                setCam(ST.mapMath.zoomAt(cam, mode, w, h, w / 2, h / 2, 0.8));
                return true;
            }
            if (k === 'Home' || k === 'c' || k === 'C') {
                const world = worldOf();
                if (world) focus(mode === 'universe' ? { g: world.loc.g } : { g: world.loc.g, s: world.loc.s, home: true }, true);
                return true;
            }
            if (k === '0') {
                focus({ x: (bounds().x0 + bounds().x1) / 2, y: (bounds().y0 + bounds().y1) / 2, zoom: 1 }, true);
                return true;
            }
            return false;
        }

        // Shift turns "d" into "D" between the press and the release: a letter is held under one name either way.
        function heldKey(k) {
            return typeof k === 'string' && k.length === 1 ? k.toLowerCase() : k;
        }

        function onKeyUp(ev) {
            if (held.delete(heldKey(ev.key)) && !held.size) lastTs = 0;
        }

        // ---- public ----------------------------------------------------------------------------------

        function resize() {
            if (disposed) return;
            const cw = canvas.clientWidth || canvas.width || 0;
            const ch = canvas.clientHeight || canvas.height || 0;
            const ratio = Math.min(2, (root.devicePixelRatio || 1));
            const nw = Math.max(1, Math.round(cw));
            const nh = Math.max(1, Math.round(ch));
            const bw = Math.round(nw * ratio);
            const bh = Math.round(nh * ratio);
            if (canvas.width !== bw) canvas.width = bw;
            if (canvas.height !== bh) canvas.height = bh;
            dpr = bw / nw;
            const changed = nw !== w || nh !== h;
            w = nw;
            h = nh;
            if (changed && data && cam && !dataDirty) {
                const m = modeOf(mode);
                const fresh = ST.mapMath.fit(mode, w, h, m.bounds(data, w, h));
                cam = { cx: cam.cx, cy: cam.cy, zoom: cam.zoom / cam.z0 * fresh.z0, z0: fresh.z0 };
                cams.set(dataKey, cam);
            }
            mark();
        }

        function setMode(next, target) {
            if (MODES.indexOf(next) < 0) return;
            const world = worldOf();
            const t = target || {};
            tween = null;
            if (next === 'galaxy') {
                if (typeof t.g === 'number') g = t.g;
                else if (mode === 'universe' && world) g = world.loc.g;
            } else if (next === 'system') {
                if (typeof t.g === 'number' || typeof t.s === 'number') {
                    if (typeof t.g === 'number') g = t.g;
                    if (typeof t.s === 'number') s = t.s;
                    else s = world && g === world.loc.g ? world.loc.s : 0;
                } else if (mode !== 'system' && world) {
                    g = world.loc.g;
                    s = world.loc.s;
                }
            } else if (typeof t.g === 'number') {
                g = t.g;
            }
            mode = next;
            selected = null;
            hover = null;
            dataDirty = true;
            mark();
        }

        function focus(t, animate) {
            const target = t || {};
            const world = worldOf();
            if (!world) return;
            let rebuilt = false;
            if (mode !== 'universe' && typeof target.g === 'number' && target.g !== g) {
                g = target.g;
                if (mode === 'system') s = typeof target.s === 'number' ? target.s : 0;
                rebuilt = true;
            }
            if (mode === 'system' && typeof target.s === 'number' && target.s !== s) {
                s = target.s;
                rebuilt = true;
            }
            if (rebuilt) dataDirty = true;
            if (!ensureData()) return;
            const m = modeOf(mode);
            let pos = null;
            if (m.locate) pos = m.locate(data, target);
            const next = { cx: cam.cx, cy: cam.cy, zoom: cam.zoom, z0: cam.z0 };
            if (pos) {
                next.cx = pos[0];
                next.cy = pos[1];
            }
            if (typeof target.x === 'number') next.cx = target.x;
            if (typeof target.y === 'number') next.cy = target.y;
            if (typeof target.zoom === 'number') {
                const lim = ST.mapMath.ZOOM[mode];
                next.zoom = clamp(target.zoom * cam.z0, lim[0] * cam.z0, lim[1] * cam.z0);
            }
            const to = ST.mapMath.clampCenter(next, bounds());
            if (animate && !reduced() && active && typeof requestAnimationFrame === 'function') {
                tween = { from: { cx: cam.cx, cy: cam.cy, zoom: cam.zoom }, to: to, t0: now() };
                schedule();
            } else {
                tween = null;
                cam = to;
                cams.set(dataKey, cam);
                mark();
            }
        }

        function setOverlay(name, o) {
            if (OVERLAYS.indexOf(name) < 0) return;
            overlay = name;
            if (o && typeof o === 'object') {
                if (typeof o.commodity === 'string') commodity = o.commodity;
                side = o.side === 'sell' ? 'sell' : 'buy';
            }
            if (name === 'price' && !commodity && ST.goods && ST.goods.LIST.length) commodity = ST.goods.LIST[0].id;
            mark();
        }

        function setRoute(r) {
            route = r && Array.isArray(r.path) && r.path.length > 1 ? { g: r.g, path: r.path.slice() } : null;
            mark();
        }

        function setActive(on) {
            active = !!on;
            if (!active) {
                cancel();
                held.clear();
                tween = null;
            } else {
                dirty = true;
                schedule();
            }
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            cancel();
            own.abort();
            if (observer) observer.disconnect();
            pointers.clear();
            held.clear();
        }

        canvas.style.touchAction = 'none';
        canvas.style.cursor = 'grab';
        canvas.addEventListener('pointerdown', onDown, listen);
        canvas.addEventListener('pointermove', onMove, listen);
        canvas.addEventListener('pointerup', onUp, listen);
        canvas.addEventListener('pointercancel', onUp, listen);
        canvas.addEventListener('pointerleave', onLeave, listen);
        canvas.addEventListener('wheel', onWheel, { signal: own.signal, passive: false });
        const doc = canvas.ownerDocument;
        if (doc) doc.addEventListener('keyup', onKeyUp, listen);
        if (doc && doc.defaultView) doc.defaultView.addEventListener('blur', function () { held.clear(); }, listen);
        let observer = null;
        if (typeof ResizeObserver === 'function') {
            observer = new ResizeObserver(function () { resize(); });
            observer.observe(canvas);
        }
        if (opts.signal) {
            if (opts.signal.aborted) dispose();
            else opts.signal.addEventListener('abort', dispose, { once: true });
        }
        resize();

        const api = {
            setMode: setMode,
            setOverlay: setOverlay,
            setRoute: setRoute,
            focus: focus,
            render: function () {
                if (disposed) return;
                if (!w || !h) resize();
                paint(now());
            },
            resize: resize,
            dispose: dispose,
            key: key,
            setActive: setActive,
            setSim: function (v) {
                sim = v || null;
                if (mode === 'system') dataDirty = true;
                mark();
            },
            select: function (pick) {
                selected = pick || null;
                mark();
            },
            invalidate: function () {
                dataDirty = true;
                mark();
            },
            redraw: mark,
            setLabels: function (v) {
                labels = v || {};
                mark();
            },
            state: function () {
                ensureData();
                return {
                    mode: mode, g: g, s: s, overlay: overlay, commodity: commodity, side: side,
                    cam: cam ? { cx: cam.cx, cy: cam.cy, zoom: cam.zoom, z0: cam.z0 } : { cx: 0, cy: 0, zoom: 1, z0: 1 }
                };
            }
        };
        ST.mapView.last = api; // the newest view, for the development tools
        return api;
    }

    ST.mapView = { create: create, last: null };
})(typeof window !== 'undefined' ? window : globalThis);

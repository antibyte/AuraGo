/* radar-scope.js - HiDPI Canvas2D radar scope: cached static layer, phosphor sweep, contacts, labels, navigation */
(function () {
    'use strict';

    const D = window.RadarScopeDraw;
    const TAU = Math.PI * 2;
    const RING_MS = [1, 5, 25, 100];

    // ---- pointer navigation shared by both canvases ---------------------------------------------------------------

    // cb: {onHover(x, y), onLeave(), onClick(x, y), onPan(dx, dy), onZoomAt(factor, x, y), onReset(),
    //      onDragStart(x, y) -> bool (claims a node drag), onDragMove(x, y), onDragEnd()}
    function bindNavigation(canvas, cb) {
        const pointers = new Map();
        let dragging = false;
        let moved = false;
        let claimed = false;
        let startX = 0;
        let startY = 0;
        let lastX = 0;
        let lastY = 0;
        let pinchDist = 0;

        function local(ev) {
            const rect = canvas.getBoundingClientRect();
            return { x: ev.clientX - rect.left, y: ev.clientY - rect.top };
        }
        function onDown(ev) {
            if (ev.button !== undefined && ev.button > 0) return;
            const p = local(ev);
            pointers.set(ev.pointerId, p);
            try { canvas.setPointerCapture(ev.pointerId); } catch (_) {}
            if (pointers.size === 2) {
                const pts = Array.from(pointers.values());
                pinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
                moved = true;
                if (claimed && cb.onDragEnd) cb.onDragEnd();
                claimed = false;
                return;
            }
            dragging = true;
            moved = false;
            startX = lastX = p.x;
            startY = lastY = p.y;
            claimed = !!(cb.onDragStart && cb.onDragStart(p.x, p.y));
        }
        function onMove(ev) {
            const p = local(ev);
            if (pointers.has(ev.pointerId)) pointers.set(ev.pointerId, p);
            if (pointers.size >= 2) {
                const pts = Array.from(pointers.values());
                const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
                if (pinchDist > 0 && d > 0) cb.onZoomAt(d / pinchDist, (pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2);
                pinchDist = d;
                return;
            }
            if (dragging) {
                if (!moved && Math.hypot(p.x - startX, p.y - startY) > 4) moved = true;
                if (moved) {
                    if (claimed) cb.onDragMove(p.x, p.y);
                    else cb.onPan(p.x - lastX, p.y - lastY);
                }
                lastX = p.x;
                lastY = p.y;
                return;
            }
            cb.onHover(p.x, p.y);
        }
        function onUp(ev) {
            const p = local(ev);
            const wasPinch = pointers.size >= 2;
            pointers.delete(ev.pointerId);
            try { canvas.releasePointerCapture(ev.pointerId); } catch (_) {}
            if (wasPinch) {
                if (pointers.size < 2) pinchDist = 0;
                if (!pointers.size) dragging = false;
                return;
            }
            if (!dragging) return;
            dragging = false;
            if (claimed && cb.onDragEnd) cb.onDragEnd();
            claimed = false;
            if (!moved) cb.onClick(p.x, p.y);
        }
        function onCancel(ev) {
            pointers.delete(ev.pointerId);
            if (!pointers.size) {
                dragging = false;
                if (claimed && cb.onDragEnd) cb.onDragEnd();
                claimed = false;
            }
        }
        function onLeave() { if (!dragging) cb.onLeave(); }
        function onWheel(ev) {
            ev.preventDefault();
            const p = local(ev);
            cb.onZoomAt(ev.deltaY < 0 ? 1.12 : 1 / 1.12, p.x, p.y);
        }
        function onDbl() { cb.onReset(); }

        canvas.addEventListener('pointerdown', onDown);
        canvas.addEventListener('pointermove', onMove);
        canvas.addEventListener('pointerup', onUp);
        canvas.addEventListener('pointercancel', onCancel);
        canvas.addEventListener('pointerleave', onLeave);
        canvas.addEventListener('wheel', onWheel, { passive: false });
        canvas.addEventListener('dblclick', onDbl);
        return function dispose() {
            canvas.removeEventListener('pointerdown', onDown);
            canvas.removeEventListener('pointermove', onMove);
            canvas.removeEventListener('pointerup', onUp);
            canvas.removeEventListener('pointercancel', onCancel);
            canvas.removeEventListener('pointerleave', onLeave);
            canvas.removeEventListener('wheel', onWheel);
            canvas.removeEventListener('dblclick', onDbl);
        };
    }

    function createScope(canvas, _tooltipEl, opts) {
        const ctx = canvas.getContext('2d');
        const tr = opts.tr;
        const onSelect = opts.onSelect || (() => {});
        const onHover = opts.onHover || (() => {});
        const onZoomChange = opts.onZoomChange || (() => {});
        const onCursor = opts.onCursor || (() => {});
        const getInsets = opts.getInsets || (() => null);
        const Core = window.RadarCore;
        const palette = D.createPalette(canvas);
        const layer = document.createElement('canvas');
        const lctx = layer.getContext('2d');

        let hosts = [];
        let hostSig = '';
        let positions = new Map();
        let posSig = '';
        let nodes = [];
        let nodeMap = new Map();
        let labelMap = new Map();
        let sectorCounts = {};
        let mode = 'latency';
        let scanning = false;
        let activeHostIp = '';
        let activeProbeLabel = '';
        let selectedKey = '';
        let hoveredKey = '';
        let hoveredHost = null;
        let lastPointer = null;
        let cursorKey = '';
        let focused = false;
        let zoom = 1;
        let panX = 0;
        let panY = 0;
        let sweepAngle = -Math.PI / 2;
        let rafId = 0;
        let lastTick = 0;
        let lastDraw = 0;
        let frameDirty = true;
        let disposed = false;
        let width = 0;
        let height = 0;
        let dpr = 1;
        let ripples = [];
        let flares = new Map();
        let selAnim = null;
        let reduced = D.reducedMotion();
        let geomDirty = true;
        let labelsDirty = true;
        let layerKey = '';
        // Pan/zoom gestures translate the cached label layout; labels are re-placed once the gesture has been quiet for 120 ms.
        let gestureUntil = 0;
        let settleTimer = 0;
        let layoutAt = 0;
        let layoutTimer = 0;
        let baseCx = 0;
        let baseCy = 0;
        let baseR = 100;
        let cx = 0;
        let cy = 0;
        let R = 100;
        const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

        function sectorLabel(id) {
            switch (id) {
                case 'infra': return tr('sector_infra');
                case 'compute': return tr('sector_compute');
                case 'mobile': return tr('sector_mobile');
                case 'media': return tr('sector_media');
                case 'iot': return tr('sector_iot');
                default: return tr('sector_other');
            }
        }

        const keyOf = Core.hostKey;
        const nodeDisplayName = Core.hostName;

        function noteGesture() {
            gestureUntil = performance.now() + 120;
        }

        // ---- layout -----------------------------------------------------------------------------------------------

        function computeGeometry() {
            const ins = getInsets() || {};
            const l = ins.left || 0;
            baseCx = l + (width - l) / 2;
            baseCy = height / 2;
            baseR = Math.max(44, D.fitRadius(baseCx, baseCy, width, height, ins.rects, Math.min(width, height) >= 300 ? 24 : 8));
            cx = Math.round(baseCx + panX);
            cy = Math.round(baseCy + panY);
            R = baseR * zoom;
        }

        function buildNodes() {
            nodes = [];
            nodeMap = new Map();
            sectorCounts = {};
            const zs = Math.max(0.9, Math.min(1.3, 0.9 + (zoom - 1) * 0.2));
            hosts.forEach(h => {
                const key = keyOf(h);
                const pos = positions.get(key);
                if (!pos) return; // not laid out yet (re-layout is throttled while a scan streams hosts in)
                const x = cx + pos.x * R;
                const y = cy + pos.y * R;
                const hex = Core.catColor(h.category);
                const base = h.is_self ? 6 : h.is_gateway ? 8 : 5.8;
                const r = base * zs;
                const n = {
                    key, host: h, x, y, r, hex, rgb: D.hexRgb(hex),
                    angle: Math.atan2(y - cy, x - cx), dist: Math.hypot(x - cx, y - cy),
                    hit: r + (coarse ? 12 : 7)
                };
                nodes.push(n);
                nodeMap.set(key, n);
                if (!h.is_self) {
                    const sec = Core.sectorForCategory(h.category || 'unknown').id;
                    sectorCounts[sec] = (sectorCounts[sec] || 0) + 1;
                }
            });
        }

        function buildLabels(pal) {
            const font = '500 11px ' + pal.ui;
            const items = [];
            const obstacles = [{ key: '__self', x: cx, y: cy, r: 12 }];
            D.scopeCaptions(ctx, { cx, cy, R, pal, mode, ringLabels: R >= 120, rings: ringSpecs(), sectors: sectorSpecs() }).forEach(c => obstacles.push(c));
            // Big networks: only the contacts that matter get a label until the view is zoomed in; off-screen contacts get none.
            const sparse = nodes.length > 120 && zoom < 1.8;
            nodes.forEach(n => {
                if (n.x < -30 || n.y < -30 || n.x > width + 30 || n.y > height + 30) return;
                obstacles.push({ key: n.key, x: n.x, y: n.y, r: n.r + (n.host.is_gateway ? 8 : 5) });
                if (n.host.is_self) return;
                const sel = n.key === selectedKey;
                const hov = n.key === hoveredKey;
                const cur = focused && n.key === cursorKey;
                const sev = Core.highestSeverity(n.host);
                if (sparse && !(sel || hov || cur || n.host.is_gateway || n.host.diff_status === 'new' || sev === 'critical' || sev === 'warning')) return;
                items.push({
                    key: n.key, text: nodeDisplayName(n.host), x: n.x, y: n.y, r: n.r + (n.host.is_gateway ? 6 : 2),
                    selected: sel, force: sel || hov || cur, outward: n.angle,
                    priority: (sel ? 1000 : 0) + (hov ? 900 : 0) + (cur ? 850 : 0) + (n.host.is_gateway ? 500 : 0)
                        + (sev === 'critical' || sev === 'warning' ? 300 : 0) + (n.host.diff_status === 'new' ? 250 : 0)
                        + Math.min(10, (n.host.ports || []).length) - (n.host.diff_status === 'offline' ? 60 : 0)
                });
            });
            items.push({ key: '__self', text: tr('stage_this_host'), x: cx, y: cy, r: 12, priority: 2000, force: true, maxW: 100 });
            labelMap = D.placeLabels(ctx, font, items, { l: 4, t: 4, r: width - 4, b: height - 4 }, obstacles);
        }

        function ensureGeometry(pal) {
            if (geomDirty) {
                computeGeometry();
                buildNodes();
                geomDirty = false;
                labelsDirty = true;
            }
            if (labelsDirty) {
                if (labelMap.size && performance.now() < gestureUntil) {
                    if (!settleTimer) settleTimer = setTimeout(() => { settleTimer = 0; if (!disposed) requestFrame(); }, 130);
                } else {
                    buildLabels(pal);
                    labelsDirty = false;
                }
            }
        }

        function ringSpecs() { return RING_MS.map(ms => ({ f: Core.latencyToNormRadius(ms), label: ms + ' ms' })); }

        function sectorSpecs() {
            return Core.SECTOR_GROUPS.map(s => ({
                startDeg: s.startDeg, endDeg: s.endDeg, label: sectorLabel(s.id), count: sectorCounts[s.id] || 0
            }));
        }

        function ensureLayer(pal) {
            const rings = ringSpecs();
            const sectors = sectorSpecs();
            const key = [width, height, dpr, Math.round(cx * 4), Math.round(cy * 4), Math.round(R * 4), mode, pal.version,
                mode === 'sectors' ? sectors.map(s => s.label + s.count).join(',') : ''].join('|');
            if (key === layerKey) return;
            layerKey = key;
            D.sizeCanvas(layer, width, height, dpr);
            lctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            D.drawScopeLayer(lctx, {
                w: width, h: height, cx, cy, R, dpr, pal, mode, rings, sectors,
                deg: R >= 110 && Math.min(cx, width - cx, cy, height - cy) > R + 22,
                ringLabels: R >= 120
            });
        }

        // ---- frame ------------------------------------------------------------------------------------------------

        function draw(now) {
            if (!ctx || width <= 0 || height <= 0) return;
            const pal = palette.get();
            ensureGeometry(pal);
            ensureLayer(pal);
            const animated = !reduced;

            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(layer, 0, 0);
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

            if (animated) {
                D.drawSweep(ctx, cx, cy, R, sweepAngle, scanning ? 1.5 : 1.05, pal, scanning ? 1 : 0.62);
            }

            // ripples
            const alive = [];
            ripples.forEach(rp => {
                const t = (now - rp.start) / rp.duration;
                if (t >= 1) return;
                alive.push(rp);
                const n = nodeMap.get(rp.key);
                if (n) D.drawPulseRing(ctx, n.x, n.y, 8, 38, t, rp.isNew ? D.OK : pal.accent2, 1.6);
            });
            ripples = alive;

            // tethers
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 5]);
            nodes.forEach(n => {
                const isSel = n.key === selectedKey;
                const isHov = n.key === hoveredKey;
                if (n.host.is_self || !(n.host.is_gateway || isSel || isHov)) return;
                ctx.strokeStyle = isSel ? D.rgba(pal.accent2, 0.6) : isHov ? D.rgba(pal.accent2, 0.35) : D.rgba(n.rgb, 0.22);
                ctx.beginPath();
                ctx.moveTo(cx, cy);
                ctx.lineTo(n.x, n.y);
                ctx.stroke();
            });
            ctx.setLineDash([]);

            // contacts: ordinary first, highlighted last
            let target = null;
            const special = [];
            nodes.forEach(n => {
                const h = n.host;
                if (h.is_self) return;
                if (scanning && activeHostIp && h.ip === activeHostIp) target = n;
                if (n.key === selectedKey || n.key === hoveredKey || (focused && n.key === cursorKey)) { special.push(n); return; }
                paintContact(n, now, animated, false, false);
            });
            special.forEach(n => {
                if (n.key === selectedKey) D.drawGlow(ctx, pal.accent2, n.x, n.y, 40, 0.5, dpr);
                paintContact(n, now, animated, n.key === selectedKey, n.key === hoveredKey);
            });
            special.forEach(n => {
                if (n.key !== selectedKey && !(focused && n.key === cursorKey)) return;
                const sel = n.key === selectedKey;
                D.drawBrackets(ctx, n.x, n.y, n.r + 10, 4.5, sel ? 'rgba(255,255,255,0.95)' : D.rgba(pal.accent2, 0.95), 0);
                if (sel) {
                    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
                    ctx.lineWidth = 1.25;
                    ctx.beginPath();
                    ctx.arc(n.x, n.y, n.r + 5, 0, TAU);
                    ctx.stroke();
                }
            });
            if (selAnim) {
                const t = (now - selAnim.start) / 700;
                const n = nodeMap.get(selAnim.key);
                if (t >= 1 || !n) selAnim = null;
                else D.drawPulseRing(ctx, n.x, n.y, n.r + 6, n.r + 30, t, [255, 255, 255], 1.6);
            }

            D.drawCentreMarker(ctx, cx, cy, pal, now, animated, dpr);

            if (target) drawTargetLock(target, pal, now, animated);

            // labels
            const font = '500 11px ' + pal.ui;
            labelMap.forEach((lab, key) => {
                if (key === '__self') {
                    const ox = cx - lab.ax;
                    const oy = cy - lab.ay;
                    if (ox || oy) { ctx.save(); ctx.translate(ox, oy); }
                    D.drawLabel(ctx, lab, { font, accent: null, sel: false, hov: true });
                    if (ox || oy) ctx.restore();
                    return;
                }
                const n = nodeMap.get(key);
                if (!n) return;
                // a cached layout follows its contact while a gesture is running
                const sx = n.x - lab.ax;
                const sy = n.y - lab.ay;
                if (sx || sy) { ctx.save(); ctx.translate(sx, sy); }
                D.drawLabel(ctx, lab, {
                    font, accent: pal.accent2, sel: key === selectedKey, hov: key === hoveredKey || (focused && key === cursorKey),
                    offline: n.host.diff_status === 'offline' || !n.host.reachable
                });
                if (sx || sy) ctx.restore();
            });
        }

        function paintContact(n, now, animated, isSel, isHov) {
            const h = n.host;
            const last = flares.get(n.key);
            let flare = 0;
            if (last !== undefined) {
                const t = (now - last) / 1100;
                if (t < 1) flare = (1 - t) * (1 - t);
            }
            D.drawContact(ctx, n, {
                offline: h.diff_status === 'offline' || !h.reachable,
                gateway: !!h.is_gateway,
                isNew: h.diff_status === 'new',
                sev: Core.highestSeverity(h),
                ports: (h.ports || []).length,
                flare, selected: isSel, hover: isHov
            }, now, animated, dpr);
        }

        function drawTargetLock(t, pal, now, animated) {
            ctx.save();
            ctx.strokeStyle = D.rgba(pal.accent2, 0.7);
            ctx.lineWidth = 1.2;
            ctx.setLineDash([5, 4]);
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(t.x, t.y);
            ctx.stroke();
            ctx.setLineDash([]);
            D.drawBrackets(ctx, t.x, t.y, 17, 5, D.rgba(pal.accent2, 0.95), animated ? now * 0.0022 : 0);
            ctx.restore();
            if (activeProbeLabel) {
                const font = '600 10px ' + pal.mono;
                const text = D.fitText(ctx, font, activeProbeLabel, 150);
                const w = Math.ceil(D.textWidth(ctx, font, text)) + 12;
                const x = Math.max(4, Math.min(width - w - 4, t.x - w / 2));
                const y = Math.max(4, t.y - 38);
                D.roundRectPath(ctx, x, y, w, 16, 8);
                ctx.fillStyle = 'rgba(6,11,20,0.92)';
                ctx.fill();
                ctx.strokeStyle = D.rgba(pal.accent, 0.8);
                ctx.lineWidth = 1;
                ctx.stroke();
                ctx.font = font;
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillStyle = D.rgba(pal.accent2, 1);
                ctx.fillText(text, x + w / 2, y + 8.5);
            }
        }

        // ---- loop -------------------------------------------------------------------------------------------------

        function isVisible() {
            return !disposed && !document.hidden && canvas.isConnected && canvas.offsetParent !== null;
        }

        function tick(now) {
            rafId = 0;
            if (disposed || !isVisible()) return;
            const animated = !reduced;
            const busy = scanning || ripples.length > 0 || !!selAnim;
            if (animated && !frameDirty && !busy && now - lastDraw < 28) {
                rafId = requestAnimationFrame(tick);
                return;
            }
            if (animated) {
                const dt = lastTick ? Math.min(0.1, (now - lastTick) / 1000) : 0.016;
                const delta = dt * (scanning ? 2.4 : 0.5);
                const prev = sweepAngle;
                sweepAngle = (prev + delta) % TAU;
                if (nodes.length) {
                    for (let i = 0; i < nodes.length; i++) {
                        const n = nodes[i];
                        if (n.dist > 2 && D.angDiff(n.angle, prev) <= delta) flares.set(n.key, now);
                    }
                }
            }
            lastTick = now;
            lastDraw = now;
            frameDirty = false;
            draw(now);
            if (animated) rafId = requestAnimationFrame(tick);
        }

        function requestFrame() {
            frameDirty = true;
            if (rafId || disposed) return;
            rafId = requestAnimationFrame(tick);
        }

        function resume() {
            lastTick = 0;
            requestFrame();
        }

        function resize() {
            const rect = canvas.getBoundingClientRect();
            if (rect.width < 2 || rect.height < 2) return;
            width = Math.max(10, Math.round(rect.width));
            height = Math.max(10, Math.round(rect.height));
            dpr = Math.min(2, window.devicePixelRatio || 1);
            D.sizeCanvas(canvas, width, height, dpr);
            labelsDirty = true;
            geomDirty = true;
            layerKey = '';
            draw(performance.now());
            resume();
        }

        // ---- state setters ----------------------------------------------------------------------------------------

        function posSignature(list, m) {
            let s = m;
            for (let i = 0; i < list.length; i++) {
                const h = list[i];
                // latency is quantised to 2 % of the radius: smaller changes cannot move a contact visibly
                s += '|' + keyOf(h) + ':' + (h.category || '') + ':' + Math.round(Core.latencyToNormRadius(h.rtt_avg_ms) * 50) + ':' + (h.is_gateway ? 1 : 0) + (h.is_self ? 1 : 0) + (h.diff_status === 'offline' ? 1 : 0);
            }
            return s;
        }

        // While a scan streams hosts in, the relaxation runs at most every 500 ms (new contacts appear with the next layout).
        function refreshPositions(force) {
            const sig = posSignature(hosts, mode);
            if (sig === posSig) return;
            const now = performance.now();
            if (!force && scanning && positions.size && now - layoutAt < 500) {
                if (!layoutTimer) {
                    layoutTimer = setTimeout(() => {
                        layoutTimer = 0;
                        if (disposed) return;
                        refreshPositions(true);
                        geomDirty = true;
                        requestFrame();
                    }, 500 - (now - layoutAt));
                }
                return;
            }
            layoutAt = now;
            posSig = sig;
            positions = Core.computeScopePositions(hosts, mode);
        }

        function setData(nextHosts, nextSelected) {
            hosts = Array.isArray(nextHosts) ? nextHosts : [];
            if (nextSelected !== undefined) {
                const k = nextSelected || '';
                if (k !== selectedKey && k) selAnim = { key: k, start: performance.now() };
                selectedKey = k;
            }
            if (hoveredKey) {
                const hh = hosts.find(h => keyOf(h) === hoveredKey);
                if (!hh) {
                    // the hovered device is gone: drop the hover and hide its tooltip
                    hoveredKey = '';
                    hoveredHost = null;
                    canvas.classList.remove('is-hovering');
                    onHover(null);
                } else if (hh !== hoveredHost && lastPointer) {
                    // its data changed: let the tooltip refresh its content
                    hoveredHost = hh;
                    onHover(hh, lastPointer.x, lastPointer.y, 12, Core.catColor(hh.category));
                }
            }
            refreshPositions();
            geomDirty = true;
            requestFrame();
        }

        function triggerRipple(hostKey, isNew) {
            if (reduced) return;
            ripples.push({ key: hostKey, start: performance.now(), duration: isNew ? 1600 : 1000, isNew: !!isNew });
            if (ripples.length > 24) ripples.shift();
            requestFrame();
        }

        function setMode(nextMode) {
            mode = nextMode === 'sectors' ? 'sectors' : 'latency';
            refreshPositions();
            geomDirty = true;
            requestFrame();
        }

        function setPalette() {
            palette.invalidate();
            labelsDirty = true;
            requestFrame();
        }

        function markThemeDirty() {
            reduced = D.reducedMotion();
            palette.invalidate();
            labelsDirty = true;
            requestFrame();
        }

        function setScanState(isScanning, hostIp, probeLabel) {
            scanning = !!isScanning;
            activeHostIp = hostIp || '';
            activeProbeLabel = probeLabel || '';
            requestFrame();
        }

        function clampZoom(z) { return Math.max(0.6, Math.min(3.5, z)); }

        function zoomAt(next, px, py) {
            const z0 = zoom;
            const z1 = clampZoom(next);
            if (z1 === z0) return;
            if (px !== undefined) {
                panX = (px - baseCx) - (px - baseCx - panX) * (z1 / z0);
                panY = (py - baseCy) - (py - baseCy - panY) * (z1 / z0);
            } else {
                panX *= z1 / z0;
                panY *= z1 / z0;
            }
            zoom = z1;
            if (Math.abs(zoom - 1) < 0.015) { zoom = 1; }
            onZoomChange(zoom);
            noteGesture();
            geomDirty = true;
            requestFrame();
        }

        function setZoom(z) { zoomAt(z); }

        function resetView() {
            zoom = 1;
            panX = 0;
            panY = 0;
            onZoomChange(zoom);
            geomDirty = true;
            requestFrame();
        }

        function fit() {
            let maxR = 0;
            positions.forEach(p => { maxR = Math.max(maxR, Math.hypot(p.x, p.y)); });
            panX = 0;
            panY = 0;
            zoom = clampZoom(maxR > 0 ? Math.min(2.4, 0.94 / Math.max(0.35, maxR)) : 1);
            onZoomChange(zoom);
            geomDirty = true;
            requestFrame();
        }

        // ---- pointer ----------------------------------------------------------------------------------------------

        function hitTest(x, y) {
            let best = null;
            let bestD = Infinity;
            for (let i = 0; i < nodes.length; i++) {
                const n = nodes[i];
                const d = Math.hypot(x - n.x, y - n.y);
                if (d <= n.hit && d < bestD) { best = n; bestD = d; }
            }
            return best;
        }

        const disposeNav = bindNavigation(canvas, {
            onHover(x, y) {
                const n = hitTest(x, y);
                const k = n ? n.key : '';
                lastPointer = { x, y };
                if (k !== hoveredKey) {
                    hoveredKey = k;
                    canvas.classList.toggle('is-hovering', !!k);
                    labelsDirty = true;
                    requestFrame();
                }
                hoveredHost = n ? n.host : null;
                if (n) onHover(n.host, x, y, n.r + 6, n.hex);
                else onHover(null);
            },
            onLeave() {
                lastPointer = null;
                hoveredHost = null;
                if (hoveredKey) { hoveredKey = ''; labelsDirty = true; requestFrame(); }
                canvas.classList.remove('is-hovering');
                onHover(null);
            },
            onClick(x, y) {
                const n = hitTest(x, y);
                if (!n) return;
                cursorKey = n.key;
                selectedKey = n.key;
                selAnim = { key: n.key, start: performance.now() };
                labelsDirty = true;
                requestFrame();
                onSelect(n.host);
            },
            onPan(dx, dy) {
                const lim = Math.max(width, height) * 1.4;
                panX = Math.max(-lim, Math.min(lim, panX + dx));
                panY = Math.max(-lim, Math.min(lim, panY + dy));
                onHover(null);
                noteGesture();
                geomDirty = true;
                requestFrame();
            },
            onZoomAt: (f, x, y) => zoomAt(zoom * f, x, y),
            onReset: resetView
        });

        // ---- keyboard cursor --------------------------------------------------------------------------------------

        function ordered() { return Core.sortHosts(hosts, 'ip', 'asc'); }

        function stepCursor(dir) {
            const list = ordered();
            if (!list.length) return null;
            const from = cursorKey || selectedKey;
            let idx = list.findIndex(h => keyOf(h) === from);
            idx = idx < 0 ? (dir > 0 ? 0 : list.length - 1) : (idx + dir + list.length) % list.length;
            const h = list[idx];
            cursorKey = keyOf(h);
            labelsDirty = true;
            requestFrame();
            onCursor(h, idx + 1, list.length);
            return h;
        }

        function activateCursor() {
            const n = nodeMap.get(cursorKey);
            if (!n) return false;
            selectedKey = n.key;
            selAnim = { key: n.key, start: performance.now() };
            labelsDirty = true;
            requestFrame();
            onSelect(n.host);
            return true;
        }

        function setFocused(on) {
            focused = !!on;
            labelsDirty = true;
            requestFrame();
        }

        const mql = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
        const onMotion = () => { reduced = D.reducedMotion(); requestFrame(); };
        if (mql) {
            if (mql.addEventListener) mql.addEventListener('change', onMotion);
            else if (mql.addListener) mql.addListener(onMotion);
        }
        const onVisChange = () => { if (!document.hidden) resume(); };
        document.addEventListener('visibilitychange', onVisChange);
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
        if (ro) ro.observe(canvas);
        const stopDpr = D.watchDpr(() => resize());

        return {
            setData, setMode, setPalette, markThemeDirty, setScanState,
            setZoom, getZoom: () => zoom, resetView, fit, triggerRipple, resize, resume,
            relayout: () => { geomDirty = true; requestFrame(); },
            stepCursor, activateCursor, setFocused,
            hostCount: () => hosts.length,
            dispose: () => {
                disposed = true;
                if (rafId) cancelAnimationFrame(rafId);
                if (ro) ro.disconnect();
                stopDpr();
                clearTimeout(settleTimer);
                clearTimeout(layoutTimer);
                disposeNav();
                document.removeEventListener('visibilitychange', onVisChange);
                if (mql) {
                    if (mql.removeEventListener) mql.removeEventListener('change', onMotion);
                    else if (mql.removeListener) mql.removeListener(onMotion);
                }
                palette.dispose();
            }
        };
    }

    window.RadarScope = { createScope, bindNavigation };
})();

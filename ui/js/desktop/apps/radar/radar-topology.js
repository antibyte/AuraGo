/* radar-topology.js - Canvas2D network map: hub-and-spoke layout, curved links, glyph nodes, labels, navigation */
(function () {
    'use strict';

    const D = window.RadarScopeDraw;
    const TAU = Math.PI * 2;
    const INFRA = { router: 1, network_switch: 1, server: 1, nas: 1, vm_container: 1 };
    const FAMILY = {
        router: 0, network_switch: 0, server: 1, nas: 1, vm_container: 1, workstation: 2, laptop: 2, phone: 3, tablet: 3,
        smart_tv: 4, speaker: 4, console: 4, iot: 5, smarthome: 5, camera: 5, printer: 5, unknown: 6
    };
    const familyOf = (category) => window.RadarCore.own(FAMILY, category, 6);
    const isInfra = (category) => window.RadarCore.own(INFRA, category, 0) === 1;

    function createTopology(canvas, _tooltipEl, opts) {
        const ctx = canvas.getContext('2d');
        const Core = window.RadarCore;
        const tr = opts.tr;
        const onSelect = opts.onSelect || (() => {});
        const onHover = opts.onHover || (() => {});
        const onZoomChange = opts.onZoomChange || (() => {});
        const onCursor = opts.onCursor || (() => {});
        const getInsets = opts.getInsets || (() => null);
        const palette = D.createPalette(canvas);
        const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

        let hosts = [];
        let hubKey = '';
        let layoutSig = '';
        let rings = [];
        let extent = 300;
        const states = new Map(); // key -> {x, y, tx, ty, dragged}
        let selectedKey = '';
        let hoveredKey = '';
        let hoveredHost = null;
        let lastPointer = null;
        let gestureUntil = 0;
        let settleTimer = 0;
        let cursorKey = '';
        let focused = false;
        let linkFilter = 'all';
        let scanning = false;
        let zoom = 1;
        let panX = 0;
        let panY = 0;
        let width = 0;
        let height = 0;
        let dpr = 1;
        let baseCx = 0;
        let baseCy = 0;
        let scale = 1;
        let rafId = 0;
        let lastDraw = 0;
        let disposed = false;
        let reduced = D.reducedMotion();
        let selAnim = null;
        let screen = [];
        let screenMap = new Map();
        let labelMap = new Map();
        let ringCaps = [];
        let labelsDirty = true;
        let dragKey = '';
        let tweening = false;

        const keyOf = Core.hostKey;
        const nameOf = Core.hostName;
        function noteGesture() { gestureUntil = performance.now() + 120; }
        function isOffline(h) { return h.diff_status === 'offline' || !h.reachable; }

        function matchesLinkFilter(h) {
            switch (linkFilter) {
                case 'web': return Core.hasWebPort(h);
                case 'ssh': return Core.hasRemotePort(h);
                case 'smart': return h.category === 'iot' || h.category === 'smarthome' || h.category === 'camera';
                case 'alerts': return Core.hasAlert(h);
                default: return true;
            }
        }

        function isWireless(h) {
            const fi = String(h.fritz_interface || '').toLowerCase();
            return fi.indexOf('wlan') >= 0 || fi.indexOf('wifi') >= 0 || fi.indexOf('wi-fi') >= 0 || fi.indexOf('wireless') >= 0;
        }

        // ---- layout (world units) ---------------------------------------------------------------------------------

        function familySort(a, b) {
            const fa = familyOf(a.category);
            const fb = familyOf(b.category);
            if (fa !== fb) return fa - fb;
            return Core.ipToSortNum(a.ip) - Core.ipToSortNum(b.ip) || (keyOf(a) < keyOf(b) ? -1 : 1);
        }

        // Fills tiers (rings) with the nodes; returns the outer radius used.
        function fillTiers(list, startR, label, out) {
            let r = startR;
            let i = 0;
            let tier = 0;
            let outer = startR;
            while (i < list.length) {
                const cap = Math.max(6, Math.floor((TAU * r) / 30));
                const take = Math.min(cap, list.length - i);
                const chunk = list.slice(i, i + take);
                const off = -Math.PI / 2 + tier * 0.41;
                const angles = [];
                chunk.forEach((h, j) => {
                    const a = off + (j / take) * TAU;
                    const stagger = take > 10 ? (j % 2 ? 15 : -15) : 0;
                    angles.push(a);
                    out.set(keyOf(h), { x: Math.cos(a) * (r + stagger), y: Math.sin(a) * (r + stagger) });
                });
                // caption angle = middle of the widest gap
                let best = 0;
                let bestGap = -1;
                for (let j = 0; j < angles.length; j++) {
                    const next = j + 1 < angles.length ? angles[j + 1] : angles[0] + TAU;
                    if (next - angles[j] > bestGap) { bestGap = next - angles[j]; best = angles[j] + bestGap / 2; }
                }
                if (tier === 0) rings.push({ r, label, angle: best });
                else rings.push({ r, label: '', angle: best });
                outer = r;
                i += take;
                tier++;
                r += 70;
            }
            return outer;
        }

        function computeLayout() {
            const hub = hosts.find(h => h.is_gateway) || hosts.find(h => h.is_self) || hosts[0];
            hubKey = hub ? keyOf(hub) : '';
            const sig = hosts.map(h => keyOf(h) + ':' + (h.category || '') + (keyOf(h) === hubKey ? '*' : '')).join('|');
            if (sig === layoutSig) return false;
            layoutSig = sig;
            rings = [];
            const targets = new Map();
            if (hub) {
                targets.set(hubKey, { x: 0, y: 0 });
                const others = hosts.filter(h => keyOf(h) !== hubKey);
                const infra = others.filter(h => h.is_self || isInfra(h.category)).sort(familySort);
                const rest = others.filter(h => !(h.is_self || isInfra(h.category))).sort(familySort);
                let outer = 0;
                if (infra.length) outer = fillTiers(infra, 118, tr('sector_infra'), targets);
                if (rest.length) outer = fillTiers(rest, Math.max(225, outer ? outer + 100 : 225), tr('topo_ring_devices'), targets);
                extent = Math.max(150, outer + 30);
            }
            const seen = new Set();
            targets.forEach((t, k) => {
                seen.add(k);
                let s = states.get(k);
                if (!s) {
                    s = { x: 0, y: 0, tx: t.x, ty: t.y, dragged: false };
                    states.set(k, s);
                } else if (!s.dragged) {
                    s.tx = t.x;
                    s.ty = t.y;
                }
            });
            Array.from(states.keys()).forEach(k => { if (!seen.has(k)) states.delete(k); });
            tweening = true;
            labelsDirty = true;
            return true;
        }

        // ---- geometry ---------------------------------------------------------------------------------------------

        function computeGeometry() {
            const ins = getInsets() || {};
            const l = ins.left || 0;
            baseCx = l + (width - l) / 2;
            baseCy = height / 2;
            const r = Math.max(60, D.fitRadius(baseCx, baseCy, width, height, ins.rects, Math.min(width, height) >= 300 ? 34 : 12));
            scale = Math.max(0.3, Math.min(1.5, r / (extent + 4)));
        }

        function toScreen(s) {
            const k = scale * zoom;
            return { x: baseCx + panX + s.x * k, y: baseCy + panY + s.y * k };
        }

        function nodeRadius(h, isHub) {
            const k = Math.max(0.78, Math.min(1.25, scale * zoom * 1.05));
            return (isHub ? 20 : h.is_self ? 14.5 : 12) * k;
        }

        function buildScreen() {
            screen = [];
            screenMap = new Map();
            hosts.forEach(h => {
                const key = keyOf(h);
                const st = states.get(key);
                if (!st) return;
                const p = toScreen(st);
                const isHub = key === hubKey;
                const hex = Core.catColor(h.category);
                const n = {
                    key, host: h, x: p.x, y: p.y, isHub, r: nodeRadius(h, isHub), hex, rgb: D.hexRgb(hex),
                    active: isHub || matchesLinkFilter(h)
                };
                n.hit = n.r + (coarse ? 12 : 6);
                screen.push(n);
                screenMap.set(key, n);
            });
        }

        function buildLabels(pal) {
            const font = '500 11px ' + pal.ui;
            const hubNode = screenMap.get(hubKey);
            const items = [];
            placeRingCaps(pal);
            const obstacles = ringCaps.map(c => ({ x: c.x, y: c.y, w: c.w, h: c.h }));
            // Big networks: only the contacts that matter get a label until the view is zoomed in; off-screen contacts get none.
            const sparse = screen.length > 120 && zoom < 1.8;
            screen.forEach(n => {
                if (n.x < -30 || n.y < -30 || n.x > width + 30 || n.y > height + 30) return;
                obstacles.push({ key: n.key, x: n.x, y: n.y, r: n.r + 3 });
                const sel = n.key === selectedKey;
                const hov = n.key === hoveredKey;
                const cur = focused && n.key === cursorKey;
                if (sparse && !(sel || hov || cur || n.isHub || n.host.is_self || n.host.diff_status === 'new' || Core.hasAlert(n.host))) return;
                let outward = -Math.PI / 2;
                if (hubNode && !n.isHub) outward = Math.atan2(n.y - hubNode.y, n.x - hubNode.x);
                items.push({
                    key: n.key, text: nameOf(n.host), x: n.x, y: n.y, r: n.r + 2, selected: sel, force: sel || hov || cur,
                    outward, maxW: 140,
                    priority: (sel ? 1000 : 0) + (hov ? 900 : 0) + (cur ? 850 : 0) + (n.isHub ? 700 : 0) + (n.active ? 100 : 0)
                        + (Core.hasAlert(n.host) ? 200 : 0) + (n.host.diff_status === 'new' ? 120 : 0) - (isOffline(n.host) ? 40 : 0)
                });
            });
            labelMap = D.placeLabels(ctx, font, items, { l: 4, t: 4, r: width - 4, b: height - 4 }, obstacles);
        }

        // ---- frame ------------------------------------------------------------------------------------------------

        function stepTween() {
            let moving = false;
            states.forEach(s => {
                if (s.dragged) return;
                const dx = s.tx - s.x;
                const dy = s.ty - s.y;
                if (Math.abs(dx) < 0.3 && Math.abs(dy) < 0.3) { s.x = s.tx; s.y = s.ty; return; }
                if (reduced) { s.x = s.tx; s.y = s.ty; return; }
                s.x += dx * 0.22;
                s.y += dy * 0.22;
                moving = true;
            });
            tweening = moving;
        }

        function drawLinks(pal, now) {
            const hubNode = screenMap.get(hubKey);
            if (!hubNode) return;
            screen.forEach((n, idx) => {
                if (n.isHub) return;
                const h = n.host;
                const alert = Core.hasAlert(h);
                const off = isOffline(h);
                const hot = n.key === selectedKey || n.key === hoveredKey;
                const wireless = isWireless(h);
                const dx = n.x - hubNode.x;
                const dy = n.y - hubNode.y;
                const len = Math.max(1, Math.hypot(dx, dy));
                const bend = (wireless ? 0.17 : 0.07) * (idx % 2 ? 1 : -1);
                const mx = (hubNode.x + n.x) / 2 - (dy / len) * len * bend;
                const my = (hubNode.y + n.y) / 2 + (dx / len) * len * bend;
                ctx.save();
                if (!n.active) {
                    ctx.strokeStyle = 'rgba(148,163,184,0.1)';
                    ctx.lineWidth = 1;
                } else {
                    const lg = ctx.createLinearGradient(hubNode.x, hubNode.y, n.x, n.y);
                    const end = alert ? D.WARN : n.rgb;
                    lg.addColorStop(0, D.rgba(pal.accent, hot ? 0.8 : 0.5));
                    lg.addColorStop(1, D.rgba(end, off ? 0.3 : hot ? 0.95 : alert ? 0.8 : 0.62));
                    ctx.strokeStyle = lg;
                    ctx.lineWidth = hot ? 2 : 1.3;
                }
                if (off) ctx.setLineDash([2, 4]);
                else if (wireless) ctx.setLineDash([5, 5]);
                ctx.beginPath();
                ctx.moveTo(hubNode.x, hubNode.y);
                ctx.quadraticCurveTo(mx, my, n.x, n.y);
                ctx.stroke();
                ctx.restore();
            });
            if (scanning && !reduced) {
                const t = (now % 2200) / 2200;
                D.drawPulseRing(ctx, hubNode.x, hubNode.y, hubNode.r + 4, hubNode.r + 70, t, pal.accent2, 1.4);
            }
        }

        function drawRings(pal) {
            const hubNode = screenMap.get(hubKey);
            if (!hubNode || !rings.length) return;
            const k = scale * zoom;
            ctx.save();
            ctx.lineWidth = 1;
            ctx.strokeStyle = D.rgba(pal.accent, 0.1);
            ctx.setLineDash([2, 6]);
            rings.forEach(rg => {
                ctx.beginPath();
                ctx.arc(hubNode.x, hubNode.y, rg.r * k, 0, TAU);
                ctx.stroke();
            });
            ctx.restore();
        }

        // Ring captions sit at the angle closest to the widest gap where they touch no node.
        function placeRingCaps(pal) {
            ringCaps = [];
            const hubNode = screenMap.get(hubKey);
            if (!hubNode) return;
            const k = scale * zoom;
            const font = '500 10px ' + pal.mono;
            function free(rc) {
                if (rc.x < 4 || rc.y < 4 || rc.x + rc.w > width - 4 || rc.y + rc.h > height - 4) return false;
                for (let i = 0; i < screen.length; i++) {
                    const n = screen[i];
                    const nx = Math.max(rc.x, Math.min(n.x, rc.x + rc.w));
                    const ny = Math.max(rc.y, Math.min(n.y, rc.y + rc.h));
                    const rr = n.r + 10;
                    if ((nx - n.x) * (nx - n.x) + (ny - n.y) * (ny - n.y) < rr * rr) return false;
                }
                for (let i = 0; i < ringCaps.length; i++) {
                    const o = ringCaps[i];
                    if (rc.x < o.x + o.w + 4 && rc.x + rc.w > o.x - 4 && rc.y < o.y + o.h + 4 && rc.y + rc.h > o.y - 4) return false;
                }
                return true;
            }
            rings.forEach(rg => {
                if (!rg.label) return;
                const text = rg.label.toUpperCase();
                const w = Math.ceil(D.textWidth(ctx, font, text)) + 14;
                for (let i = 0; i <= 36; i++) {
                    const signs = i ? [1, -1] : [1];
                    for (let j = 0; j < signs.length; j++) {
                        const a = rg.angle + signs[j] * i * (Math.PI / 36);
                        const x = hubNode.x + Math.cos(a) * rg.r * k;
                        const y = hubNode.y + Math.sin(a) * rg.r * k;
                        const rc = { x: Math.round(x - w / 2), y: Math.round(y - 7.5), w, h: 15, text, font };
                        if (free(rc)) { ringCaps.push(rc); return; }
                    }
                }
            });
        }

        function drawRingCaps(pal) {
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ringCaps.forEach(c => {
                D.roundRectPath(ctx, c.x, c.y, c.w, c.h, 7.5);
                ctx.fillStyle = 'rgba(6,11,20,0.9)';
                ctx.fill();
                ctx.lineWidth = 1;
                ctx.strokeStyle = D.rgba(pal.accent, 0.28);
                ctx.stroke();
                ctx.font = c.font;
                ctx.fillStyle = D.rgba(pal.accent, 0.9);
                ctx.fillText(c.text, c.x + c.w / 2, c.y + c.h / 2 + 0.5);
            });
        }

        function paintNode(n, pal, now, isSel, isHov, isCur) {
            const h = n.host;
            const off = isOffline(h);
            const sev = Core.highestSeverity(h);
            const r = n.r + (isHov || isSel ? 1.5 : 0);
            ctx.save();
            ctx.globalAlpha = n.active ? 1 : 0.3;
            if (isSel) D.drawGlow(ctx, pal.accent2, n.x, n.y, r * 3.8, 0.5, dpr);
            if (!off) D.drawGlow(ctx, n.rgb, n.x, n.y, r * 2.6, isSel || isHov ? 0.9 : 0.5, dpr);
            ctx.fillStyle = 'rgba(7,13,24,0.97)';
            ctx.beginPath();
            ctx.arc(n.x, n.y, r, 0, TAU);
            ctx.fill();
            ctx.lineWidth = n.isHub ? 2 : 1.6;
            ctx.strokeStyle = off ? 'rgba(148,163,184,0.75)' : n.hex;
            if (off) ctx.setLineDash([2.5, 2.5]);
            ctx.beginPath();
            ctx.arc(n.x, n.y, r, 0, TAU);
            ctx.stroke();
            ctx.setLineDash([]);
            if (n.isHub) {
                ctx.strokeStyle = D.rgba(off ? D.SLATE : n.rgb, 0.4);
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.arc(n.x, n.y, r + 4, 0, TAU);
                ctx.stroke();
            }
            if (h.is_self) {
                ctx.strokeStyle = D.rgba(pal.accent2, 0.9);
                ctx.lineWidth = 1;
                ctx.setLineDash([2, 2.5]);
                ctx.beginPath();
                ctx.arc(n.x, n.y, r + 3.5, 0, TAU);
                ctx.stroke();
                ctx.setLineDash([]);
            }
            D.drawGlyph(ctx, h.category, n.x, n.y, r * 1.1, off ? 'rgba(148,163,184,0.85)' : n.hex);
            if (h.diff_status === 'new') {
                const t = reduced ? 0.35 : (now % 1800) / 1800;
                D.drawPulseRing(ctx, n.x, n.y, r + 3, r + 12, t, D.OK, 1.5);
            }
            if (sev === 'critical' || sev === 'warning') {
                ctx.strokeStyle = D.rgba(sev === 'critical' ? D.CRIT : D.WARN, 0.8);
                ctx.lineWidth = 1.3;
                ctx.beginPath();
                ctx.arc(n.x, n.y, r + (n.isHub ? 8 : 4), 0, TAU);
                ctx.stroke();
                D.drawAlertMark(ctx, n.x + r * 0.8, n.y - r * 0.9, sev);
            }
            if (isSel || isCur) D.drawBrackets(ctx, n.x, n.y, r + 7, 4.5, isSel ? 'rgba(255,255,255,0.95)' : D.rgba(pal.accent2, 0.95), 0);
            if (isSel || isHov) {
                ctx.strokeStyle = 'rgba(255,255,255,0.9)';
                ctx.lineWidth = 1.25;
                ctx.beginPath();
                ctx.arc(n.x, n.y, r + 2.5, 0, TAU);
                ctx.stroke();
            }
            ctx.restore();
        }

        function draw(now) {
            if (!ctx || width <= 0 || height <= 0) return;
            const pal = palette.get();
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, width, height);
            if (!hosts.length) return;
            computeGeometry();
            buildScreen();
            if (labelsDirty) {
                if (labelMap.size && now < gestureUntil) {
                    if (!settleTimer) settleTimer = setTimeout(() => { settleTimer = 0; if (!disposed) requestFrame(); }, 130);
                } else {
                    buildLabels(pal);
                    labelsDirty = false;
                }
            }
            drawRings(pal);
            drawLinks(pal, now);
            drawRingCaps(pal);
            const special = [];
            screen.forEach(n => {
                const sel = n.key === selectedKey;
                const hov = n.key === hoveredKey;
                const cur = focused && n.key === cursorKey;
                if (sel || hov || cur) { special.push([n, sel, hov, cur]); return; }
                paintNode(n, pal, now, false, false, false);
            });
            special.forEach(a => paintNode(a[0], pal, now, a[1], a[2], a[3]));
            if (selAnim) {
                const t = (now - selAnim.start) / 700;
                const n = screenMap.get(selAnim.key);
                if (t >= 1 || !n) selAnim = null;
                else D.drawPulseRing(ctx, n.x, n.y, n.r + 5, n.r + 28, t, [255, 255, 255], 1.6);
            }
            const font = '500 11px ' + pal.ui;
            labelMap.forEach((lab, key) => {
                const n = screenMap.get(key);
                if (!n) return;
                // a cached layout follows its node while a gesture or the layout tween is running
                const sx = n.x - lab.ax;
                const sy = n.y - lab.ay;
                if (sx || sy) { ctx.save(); ctx.translate(sx, sy); }
                D.drawLabel(ctx, lab, {
                    font, accent: pal.accent2, sel: key === selectedKey, hov: key === hoveredKey || (focused && key === cursorKey),
                    offline: isOffline(n.host), dim: !n.active
                });
                if (sx || sy) ctx.restore();
            });
        }

        // ---- loop -------------------------------------------------------------------------------------------------

        function isVisible() {
            return !disposed && !document.hidden && canvas.isConnected && canvas.offsetParent !== null;
        }

        function needsLoop() {
            if (reduced) return false;
            return tweening || scanning || !!selAnim || hosts.some(h => h.diff_status === 'new');
        }

        function tick(now) {
            rafId = 0;
            if (disposed || !isVisible()) return;
            const hot = tweening || scanning || !!selAnim;
            if (!hot && !reduced && now - lastDraw < 30) {
                rafId = requestAnimationFrame(tick);
                return;
            }
            if (tweening || reduced) stepTween();
            if (tweening) { labelsDirty = true; gestureUntil = Math.max(gestureUntil, performance.now() + 120); }
            lastDraw = now;
            draw(now);
            if (needsLoop()) rafId = requestAnimationFrame(tick);
        }

        function requestFrame() {
            if (rafId || disposed) return;
            rafId = requestAnimationFrame(tick);
        }

        function resize() {
            const rect = canvas.getBoundingClientRect();
            if (rect.width < 2 || rect.height < 2) return;
            width = Math.max(10, Math.round(rect.width));
            height = Math.max(10, Math.round(rect.height));
            dpr = Math.min(2, window.devicePixelRatio || 1);
            D.sizeCanvas(canvas, width, height, dpr);
            labelsDirty = true;
            stepTween();
            draw(performance.now());
            requestFrame();
        }

        // ---- interaction ------------------------------------------------------------------------------------------

        function hitTest(x, y) {
            let best = null;
            let bestD = Infinity;
            for (let i = screen.length - 1; i >= 0; i--) {
                const n = screen[i];
                const d = Math.hypot(x - n.x, y - n.y);
                if (d <= n.hit && d < bestD) { best = n; bestD = d; }
            }
            return best;
        }

        function clampZoom(z) { return Math.max(0.5, Math.min(3.2, z)); }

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
            zoom = Math.abs(z1 - 1) < 0.015 ? 1 : z1;
            onZoomChange(zoom);
            noteGesture();
            labelsDirty = true;
            requestFrame();
        }

        function resetView() {
            zoom = 1;
            panX = 0;
            panY = 0;
            states.forEach(s => { s.dragged = false; });
            layoutSig = '';
            computeLayout();
            onZoomChange(zoom);
            labelsDirty = true;
            requestFrame();
        }

        function fit() {
            panX = 0;
            panY = 0;
            zoom = 1;
            onZoomChange(zoom);
            labelsDirty = true;
            requestFrame();
        }

        const disposeNav = window.RadarScope.bindNavigation(canvas, {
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
                labelsDirty = true;
                requestFrame();
            },
            onDragStart(x, y) {
                const n = hitTest(x, y);
                if (!n) return false;
                dragKey = n.key;
                return true;
            },
            onDragMove(x, y) {
                const s = states.get(dragKey);
                if (!s) return;
                const k = scale * zoom;
                s.x = s.tx = (x - baseCx - panX) / k;
                s.y = s.ty = (y - baseCy - panY) / k;
                s.dragged = true;
                onHover(null);
                labelsDirty = true;
                requestFrame();
            },
            onDragEnd() { dragKey = ''; },
            onZoomAt: (f, x, y) => zoomAt(zoom * f, x, y),
            onReset: resetView
        });

        function stepCursor(dir) {
            const list = Core.sortHosts(hosts, 'ip', 'asc');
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
            const n = screenMap.get(cursorKey);
            if (!n) return false;
            selectedKey = n.key;
            selAnim = { key: n.key, start: performance.now() };
            labelsDirty = true;
            requestFrame();
            onSelect(n.host);
            return true;
        }

        const mql = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
        const onMotion = () => { reduced = D.reducedMotion(); requestFrame(); };
        if (mql) {
            if (mql.addEventListener) mql.addEventListener('change', onMotion);
            else if (mql.addListener) mql.addListener(onMotion);
        }
        const onVisChange = () => { if (!document.hidden) requestFrame(); };
        document.addEventListener('visibilitychange', onVisChange);
        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null;
        if (ro) ro.observe(canvas);
        const stopDpr = D.watchDpr(() => resize());

        return {
            setData(nextHosts, nextSelected) {
                hosts = Array.isArray(nextHosts) ? nextHosts : [];
                if (nextSelected !== undefined) {
                    const k = nextSelected || '';
                    if (k && k !== selectedKey) selAnim = { key: k, start: performance.now() };
                    selectedKey = k;
                }
                if (hoveredKey) {
                    const hh = hosts.find(h => keyOf(h) === hoveredKey);
                    if (!hh) {
                        hoveredKey = '';
                        hoveredHost = null;
                        canvas.classList.remove('is-hovering');
                        onHover(null);
                    } else if (hh !== hoveredHost && lastPointer) {
                        hoveredHost = hh;
                        onHover(hh, lastPointer.x, lastPointer.y, 18, Core.catColor(hh.category));
                    }
                }
                computeLayout();
                labelsDirty = true;
                requestFrame();
            },
            setLinkFilter(f) { linkFilter = f || 'all'; labelsDirty = true; requestFrame(); },
            setScanState(on) { scanning = !!on; requestFrame(); },
            setPalette() { palette.invalidate(); labelsDirty = true; requestFrame(); },
            markThemeDirty() { reduced = D.reducedMotion(); palette.invalidate(); labelsDirty = true; requestFrame(); },
            setZoom(z) { zoomAt(z); },
            getZoom: () => zoom,
            resetView, fit, resize,
            resume: requestFrame,
            relayout() { labelsDirty = true; requestFrame(); },
            stepCursor, activateCursor,
            setFocused(on) { focused = !!on; labelsDirty = true; requestFrame(); },
            dispose() {
                disposed = true;
                if (rafId) cancelAnimationFrame(rafId);
                if (ro) ro.disconnect();
                stopDpr();
                clearTimeout(settleTimer);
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

    window.RadarTopology = { createTopology };
})();

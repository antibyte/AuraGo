/* radar-scope.js - 60 fps HiDPI Canvas2D tactical Radar Scope */
(function () {
    'use strict';

    const PALETTES = {
        emerald: { rgb: [16, 185, 129], hex: '#10b981', glow: '#34d399', ring: 'rgba(16,185,129,0.22)', grid: 'rgba(16,185,129,0.12)' },
        cyan: { rgb: [6, 182, 212], hex: '#06b6d4', glow: '#22d3ee', ring: 'rgba(6,182,212,0.22)', grid: 'rgba(6,182,212,0.12)' },
        amber: { rgb: [245, 158, 11], hex: '#f59e0b', glow: '#fbbf24', ring: 'rgba(245,158,11,0.22)', grid: 'rgba(245,158,11,0.12)' }
    };

    function parseColorToRGB(raw) {
        const s = String(raw || '').trim();
        let m = s.match(/^#([0-9a-f]{6})$/i);
        if (m) {
            return [parseInt(m[1].slice(0, 2), 16), parseInt(m[1].slice(2, 4), 16), parseInt(m[1].slice(4, 6), 16)];
        }
        m = s.match(/^#([0-9a-f]{3})$/i);
        if (m) {
            return [parseInt(m[1][0] + m[1][0], 16), parseInt(m[1][1] + m[1][1], 16), parseInt(m[1][2] + m[1][2], 16)];
        }
        m = s.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/i);
        if (m) return [Number(m[1]), Number(m[2]), Number(m[3])];
        return [16, 185, 129];
    }

    function createScope(canvas, tooltipEl, opts) {
        const ctx = canvas.getContext('2d');
        const tr = opts.tr;
        const onSelect = opts.onSelect || (() => {});
        const onHover = opts.onHover || (() => {});
        const onZoomChange = opts.onZoomChange || (() => {});
        const catLabel = opts.catLabel || (c => c);
        const Core = window.RadarCore;

        let hosts = [];
        let positions = new Map();
        let screenNodes = [];
        let mode = 'latency';
        let paletteName = 'emerald';
        let scanning = false;
        let activeHostIp = '';
        let activeProbeLabel = '';
        let selectedKey = '';
        let hoveredKey = '';
        let zoom = 1;
        let panX = 0;
        let panY = 0;
        let sweepAngle = -Math.PI / 2;
        let rafId = 0;
        let lastFrameTime = 0;
        let disposed = false;
        let width = 0;
        let height = 0;
        let dpr = 1;
        let ripples = [];
        let dragging = false;
        let dragMoved = false;
        let dragStartX = 0;
        let dragStartY = 0;
        let dragPanX = 0;
        let dragPanY = 0;
        let themeRGB = [16, 185, 129];
        let themeDirty = true;

        function prefersReducedMotion() {
            if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return true;
            return document.body && document.body.getAttribute('data-animations') === 'false';
        }

        function currentPalette() {
            if (paletteName === 'theme') {
                if (themeDirty) {
                    const accent = getComputedStyle(canvas.closest('.rdr-app') || document.body).getPropertyValue('--vd-accent') || '#10b981';
                    themeRGB = parseColorToRGB(accent);
                    themeDirty = false;
                }
                const [r, g, b] = themeRGB;
                return {
                    rgb: themeRGB,
                    hex: 'rgb(' + r + ',' + g + ',' + b + ')',
                    glow: 'rgba(' + Math.min(255, r + 40) + ',' + Math.min(255, g + 40) + ',' + Math.min(255, b + 40) + ',1)',
                    ring: 'rgba(' + r + ',' + g + ',' + b + ',0.24)',
                    grid: 'rgba(' + r + ',' + g + ',' + b + ',0.13)'
                };
            }
            return PALETTES[paletteName] || PALETTES.emerald;
        }

        function resize() {
            const rect = canvas.getBoundingClientRect();
            width = Math.max(10, Math.round(rect.width));
            height = Math.max(10, Math.round(rect.height));
            dpr = Math.min(2, window.devicePixelRatio || 1);
            if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
                canvas.width = Math.round(width * dpr);
                canvas.height = Math.round(height * dpr);
            }
            drawFrame(performance.now());
        }

        function setData(nextHosts, nextSelected) {
            hosts = Array.isArray(nextHosts) ? nextHosts : [];
            if (nextSelected !== undefined) selectedKey = nextSelected || '';
            positions = Core.computeScopePositions(hosts, mode);
            drawFrame(performance.now());
            schedule();
        }

        function triggerRipple(hostKey, isNew) {
            if (prefersReducedMotion()) return;
            ripples.push({ key: hostKey, start: performance.now(), duration: isNew ? 1600 : 1000, isNew: !!isNew });
            if (ripples.length > 24) ripples.shift();
            schedule();
        }

        function setMode(nextMode) {
            mode = nextMode === 'sectors' ? 'sectors' : 'latency';
            positions = Core.computeScopePositions(hosts, mode);
            drawFrame(performance.now());
        }

        function setPalette(nextPalette) {
            paletteName = nextPalette || 'emerald';
            themeDirty = true;
            drawFrame(performance.now());
        }

        function markThemeDirty() {
            themeDirty = true;
            drawFrame(performance.now());
        }

        function setScanState(isScanning, hostIp, probeLabel) {
            scanning = !!isScanning;
            activeHostIp = hostIp || '';
            activeProbeLabel = probeLabel || '';
            schedule();
            drawFrame(performance.now());
        }

        function setZoom(nextZoom) {
            zoom = Math.max(0.6, Math.min(3.5, nextZoom));
            onZoomChange(zoom);
            drawFrame(performance.now());
        }

        function resetView() {
            zoom = 1;
            panX = 0;
            panY = 0;
            onZoomChange(zoom);
            drawFrame(performance.now());
        }

        function drawFrame(now) {
            if (!ctx || width <= 0 || height <= 0) return;
            const pal = currentPalette();
            const [pr, pg, pb] = pal.rgb;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, width, height);

            const cx = width * 0.5 + panX;
            const cy = height * 0.5 + panY;
            const radius = Math.max(60, Math.min(width, height) * 0.42) * zoom;

            // Subtle ambient phosphor disk
            const bgGrad = ctx.createRadialGradient(cx, cy, radius * 0.04, cx, cy, radius * 1.05);
            bgGrad.addColorStop(0, 'rgba(' + pr + ',' + pg + ',' + pb + ',0.11)');
            bgGrad.addColorStop(0.55, 'rgba(' + pr + ',' + pg + ',' + pb + ',0.035)');
            bgGrad.addColorStop(1, 'rgba(0,0,0,0)');
            ctx.fillStyle = bgGrad;
            ctx.beginPath();
            ctx.arc(cx, cy, radius * 1.05, 0, Math.PI * 2);
            ctx.fill();

            // Outer bezel ring & degree ticks
            ctx.strokeStyle = 'rgba(' + pr + ',' + pg + ',' + pb + ',0.38)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(cx, cy, radius, 0, Math.PI * 2);
            ctx.stroke();

            ctx.font = '10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (let deg = 0; deg < 360; deg += 5) {
                const rad = (deg - 90) * (Math.PI / 180);
                const isMajor = deg % 30 === 0;
                const isMid = deg % 15 === 0;
                const inner = radius - (isMajor ? 9 : isMid ? 6 : 3);
                ctx.strokeStyle = isMajor ? 'rgba(' + pr + ',' + pg + ',' + pb + ',0.45)' : 'rgba(' + pr + ',' + pg + ',' + pb + ',0.18)';
                ctx.lineWidth = isMajor ? 1.2 : 0.8;
                ctx.beginPath();
                ctx.moveTo(cx + Math.cos(rad) * inner, cy + Math.sin(rad) * inner);
                ctx.lineTo(cx + Math.cos(rad) * radius, cy + Math.sin(rad) * radius);
                ctx.stroke();
                if (isMajor && radius >= 110) {
                    const lx = cx + Math.cos(rad) * (radius + 14);
                    const ly = cy + Math.sin(rad) * (radius + 14);
                    ctx.fillStyle = 'rgba(203,213,225,0.48)';
                    ctx.fillText(deg + '°', lx, ly);
                }
            }

            // Concentric rings
            const ringSpecs = [
                { f: 0.28, label: '<1ms' },
                { f: 0.50, label: '5ms' },
                { f: 0.72, label: '25ms' },
                { f: 0.90, label: '>25ms' }
            ];
            ringSpecs.forEach((rs, idx) => {
                ctx.strokeStyle = idx === 3 ? pal.grid : pal.ring;
                ctx.lineWidth = 1;
                ctx.setLineDash(idx === 3 ? [4, 4] : []);
                ctx.beginPath();
                ctx.arc(cx, cy, radius * rs.f, 0, Math.PI * 2);
                ctx.stroke();
                ctx.setLineDash([]);
                if (mode === 'latency' && radius >= 120) {
                    ctx.fillStyle = 'rgba(' + pr + ',' + pg + ',' + pb + ',0.62)';
                    ctx.textAlign = 'left';
                    ctx.fillText(rs.label, cx + 6, cy - radius * rs.f + 10);
                }
            });

            // Crosshairs or sector dividers
            if (mode === 'sectors') {
                Core.SECTOR_GROUPS.forEach(sec => {
                    const rad = (sec.startDeg * Math.PI) / 180;
                    ctx.strokeStyle = pal.grid;
                    ctx.lineWidth = 1;
                    ctx.beginPath();
                    ctx.moveTo(cx, cy);
                    ctx.lineTo(cx + Math.cos(rad) * radius, cy + Math.sin(rad) * radius);
                    ctx.stroke();

                    if (radius >= 120) {
                        const mid = ((sec.startDeg + sec.endDeg) * 0.5 * Math.PI) / 180;
                        ctx.fillStyle = 'rgba(226,232,240,0.58)';
                        ctx.textAlign = 'center';
                        ctx.fillText(catLabel(sec.cats[0]), cx + Math.cos(mid) * (radius * 0.80), cy + Math.sin(mid) * (radius * 0.80));
                    }
                });
            } else {
                ctx.strokeStyle = pal.grid;
                ctx.lineWidth = 1;
                ctx.beginPath();
                ctx.moveTo(cx - radius, cy);
                ctx.lineTo(cx + radius, cy);
                ctx.moveTo(cx, cy - radius);
                ctx.lineTo(cx, cy + radius);
                ctx.stroke();
            }

            // Rotating phosphor sweep wedge
            if (!prefersReducedMotion()) {
                const wedgeArc = scanning ? 0.62 : 0.42;
                const steps = 18;
                for (let s = 0; s < steps; s++) {
                    const a0 = sweepAngle - wedgeArc * (s / steps);
                    const a1 = sweepAngle - wedgeArc * ((s + 1) / steps);
                    const alpha = (1 - s / steps) * (scanning ? 0.24 : 0.09);
                    ctx.fillStyle = 'rgba(' + pr + ',' + pg + ',' + pb + ',' + alpha.toFixed(3) + ')';
                    ctx.beginPath();
                    ctx.moveTo(cx, cy);
                    ctx.arc(cx, cy, radius, a1, a0);
                    ctx.closePath();
                    ctx.fill();
                }
                ctx.strokeStyle = 'rgba(' + pr + ',' + pg + ',' + pb + ',' + (scanning ? 0.85 : 0.42) + ')';
                ctx.lineWidth = scanning ? 2 : 1.25;
                ctx.beginPath();
                ctx.moveTo(cx, cy);
                ctx.lineTo(cx + Math.cos(sweepAngle) * radius, cy + Math.sin(sweepAngle) * radius);
                ctx.stroke();
            }

            // Center AuraGo beacon
            const pulse = prefersReducedMotion() ? 0.5 : (0.5 + 0.5 * Math.sin(now * 0.004));
            ctx.fillStyle = 'rgba(' + pr + ',' + pg + ',' + pb + ',' + (0.14 + pulse * 0.14).toFixed(3) + ')';
            ctx.beginPath();
            ctx.arc(cx, cy, 12 + pulse * 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = pal.hex;
            ctx.beginPath();
            ctx.arc(cx, cy, 6, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#e2e8f0';
            ctx.lineWidth = 1.5;
            ctx.stroke();

            // Active ripples
            const aliveRipples = [];
            ripples.forEach(rp => {
                const t = (now - rp.start) / rp.duration;
                if (t >= 1) return;
                aliveRipples.push(rp);
                const pos = positions.get(rp.key);
                if (!pos) return;
                const rx = cx + pos.x * radius;
                const ry = cy + pos.y * radius;
                ctx.strokeStyle = rp.isNew
                    ? 'rgba(52,211,153,' + (1 - t).toFixed(3) + ')'
                    : 'rgba(' + pr + ',' + pg + ',' + pb + ',' + ((1 - t) * 0.75).toFixed(3) + ')';
                ctx.lineWidth = 1.6;
                ctx.beginPath();
                ctx.arc(rx, ry, 8 + t * 28, 0, Math.PI * 2);
                ctx.stroke();
            });
            ripples = aliveRipples;

            // Compute screen positions & draw blips
            screenNodes = [];
            const labelCandidates = [];
            let targetNode = null;

            hosts.forEach(h => {
                const key = h.host_key || h.ip;
                const pos = positions.get(key) || { x: 0, y: 0 };
                const sx = cx + pos.x * radius;
                const sy = cy + pos.y * radius;
                const isSel = key === selectedKey;
                const isHov = key === hoveredKey;
                const isOffline = h.diff_status === 'offline' || !h.reachable;
                const sev = Core.highestSeverity(h);
                const catColor = Core.CATEGORY_COLORS[h.category] || '#cbd5e1';
                const nodeR = h.is_self ? 8 : h.is_gateway ? 9 : (isSel || isHov ? 8.5 : 6.2);

                screenNodes.push({ key, host: h, x: sx, y: sy, r: nodeR + 6 });
                if (scanning && activeHostIp && h.ip === activeHostIp) {
                    targetNode = { x: sx, y: sy, host: h };
                }
                if (h.is_self) return;

                // Subtle vector tether for gateway / selected / hovered
                if (h.is_gateway || isSel || isHov) {
                    ctx.strokeStyle = isSel ? 'rgba(' + pr + ',' + pg + ',' + pb + ',0.55)' : 'rgba(245,158,11,0.28)';
                    ctx.lineWidth = isSel ? 1.4 : 1;
                    ctx.setLineDash([3, 4]);
                    ctx.beginPath();
                    ctx.moveTo(cx, cy);
                    ctx.lineTo(sx, sy);
                    ctx.stroke();
                    ctx.setLineDash([]);
                }

                // Security alert halo
                if (sev === 'critical' || sev === 'warning') {
                    ctx.strokeStyle = sev === 'critical' ? 'rgba(239,68,68,0.68)' : 'rgba(245,158,11,0.58)';
                    ctx.lineWidth = 1.6;
                    ctx.beginPath();
                    ctx.arc(sx, sy, nodeR + 5, 0, Math.PI * 2);
                    ctx.stroke();
                }

                // NEW pulse ring
                if (h.diff_status === 'new') {
                    const p = prefersReducedMotion() ? 0.5 : (0.5 + 0.5 * Math.sin(now * 0.006));
                    ctx.strokeStyle = 'rgba(52,211,153,' + (0.45 + p * 0.45).toFixed(2) + ')';
                    ctx.lineWidth = 1.5;
                    ctx.beginPath();
                    ctx.arc(sx, sy, nodeR + 3 + p * 4, 0, Math.PI * 2);
                    ctx.stroke();
                }

                // Port micro-orbit dots (up to 6)
                const portCount = Math.min(6, (h.ports || []).length);
                if (portCount > 0 && !isOffline) {
                    const orbitR = nodeR + 4.5;
                    for (let i = 0; i < portCount; i++) {
                        const a = (i / portCount) * Math.PI * 2 + (prefersReducedMotion() ? 0 : now * 0.0005);
                        ctx.fillStyle = 'rgba(226,232,240,0.75)';
                        ctx.beginPath();
                        ctx.arc(sx + Math.cos(a) * orbitR, sy + Math.sin(a) * orbitR, 1.35, 0, Math.PI * 2);
                        ctx.fill();
                    }
                }

                // Main blip
                ctx.save();
                if (isOffline) {
                    ctx.setLineDash([2.5, 2.5]);
                    ctx.strokeStyle = 'rgba(148,163,184,0.65)';
                    ctx.lineWidth = 1.4;
                    ctx.beginPath();
                    ctx.arc(sx, sy, nodeR, 0, Math.PI * 2);
                    ctx.stroke();
                } else {
                    ctx.fillStyle = catColor;
                    ctx.shadowColor = catColor;
                    ctx.shadowBlur = isSel || isHov ? 16 : 8;
                    ctx.beginPath();
                    ctx.arc(sx, sy, nodeR, 0, Math.PI * 2);
                    ctx.fill();
                    ctx.shadowBlur = 0;
                    if (isSel || isHov || h.is_gateway) {
                        ctx.strokeStyle = '#ffffff';
                        ctx.lineWidth = 1.6;
                        ctx.stroke();
                    }
                }
                ctx.restore();

                const labelText = h.custom_label || h.display_name || h.ip;
                const shortLabel = labelText.length > 18 ? labelText.slice(0, 17) + '…' : labelText;
                const estW = Math.max(40, shortLabel.length * 6.2 + 8);
                labelCandidates.push({
                    key,
                    text: shortLabel,
                    x: sx,
                    y: sy + nodeR + 8,
                    w: estW,
                    h: 13,
                    isSel,
                    isHov,
                    isOffline,
                    priority: (isSel ? 1000 : 0) + (isHov ? 800 : 0) + (h.is_gateway ? 500 : 0) + (h.diff_status === 'new' ? 200 : 0) + (h.ports ? h.ports.length : 0)
                });
            });

            // Deep-scan target-lock reticle
            if (targetNode) {
                ctx.save();
                ctx.strokeStyle = pal.glow;
                ctx.lineWidth = 1.6;
                ctx.setLineDash([5, 4]);
                ctx.beginPath();
                ctx.moveTo(cx, cy);
                ctx.lineTo(targetNode.x, targetNode.y);
                ctx.stroke();
                ctx.setLineDash([]);

                ctx.translate(targetNode.x, targetNode.y);
                if (!prefersReducedMotion()) ctx.rotate(now * 0.0022);
                const br = 16;
                const bl = 5;
                [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([dx, dy]) => {
                    ctx.beginPath();
                    ctx.moveTo(dx * br, dy * (br - bl));
                    ctx.lineTo(dx * br, dy * br);
                    ctx.lineTo(dx * (br - bl), dy * br);
                    ctx.stroke();
                });
                ctx.restore();

                if (activeProbeLabel) {
                    const txt = activeProbeLabel.slice(0, 22);
                    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
                    const tw = ctx.measureText(txt).width + 10;
                    ctx.fillStyle = 'rgba(4,12,20,0.88)';
                    ctx.fillRect(targetNode.x - tw / 2, targetNode.y - 32, tw, 15);
                    ctx.strokeStyle = pal.hex;
                    ctx.lineWidth = 1;
                    ctx.strokeRect(targetNode.x - tw / 2, targetNode.y - 32, tw, 15);
                    ctx.fillStyle = pal.glow;
                    ctx.textAlign = 'center';
                    ctx.fillText(txt, targetNode.x, targetNode.y - 24.5);
                }
            }

            // De-collided labels
            const visibleLabels = Core.decollideLabels(labelCandidates, height);
            ctx.font = '500 10.5px system-ui, -apple-system, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'top';
            labelCandidates.forEach(lc => {
                if (!visibleLabels.has(lc.key) && !lc.isSel && !lc.isHov) return;
                ctx.fillStyle = lc.isOffline ? 'rgba(148,163,184,0.6)' : (lc.isSel || lc.isHov ? '#f8fafc' : 'rgba(226,232,240,0.86)');
                ctx.fillText(lc.text, lc.x, lc.y);
            });
        }

        function tick(now) {
            rafId = 0;
            if (disposed || document.hidden || canvas.offsetParent === null) return;
            const dt = lastFrameTime ? Math.min(0.1, (now - lastFrameTime) / 1000) : 0.016;
            lastFrameTime = now;
            if (!prefersReducedMotion()) {
                sweepAngle = (sweepAngle + dt * (scanning ? 2.1 : 0.48)) % (Math.PI * 2);
            }
            drawFrame(now);
            const hasAnim = scanning || ripples.length > 0 || hosts.some(h => h.diff_status === 'new');
            if (!prefersReducedMotion() && (hasAnim || hosts.length > 0)) {
                rafId = requestAnimationFrame(tick);
            }
        }

        function schedule() {
            if (disposed || rafId || prefersReducedMotion() || document.hidden) return;
            lastFrameTime = 0;
            rafId = requestAnimationFrame(tick);
        }

        function hitTest(clientX, clientY) {
            const rect = canvas.getBoundingClientRect();
            const x = clientX - rect.left;
            const y = clientY - rect.top;
            let best = null;
            let bestDist = Infinity;
            for (let i = 0; i < screenNodes.length; i++) {
                const n = screenNodes[i];
                const d = Math.hypot(x - n.x, y - n.y);
                if (d <= n.r && d < bestDist) {
                    best = n;
                    bestDist = d;
                }
            }
            return { node: best, localX: x, localY: y };
        }

        function updateTooltip(node, lx, ly) {
            if (!tooltipEl) return;
            if (!node) {
                tooltipEl.hidden = true;
                return;
            }
            const h = node.host;
            tooltipEl.textContent = '';
            const nameEl = document.createElement('div');
            nameEl.className = 'rdr-tooltip-name';
            nameEl.textContent = h.custom_label || h.display_name || h.ip;
            const metaEl = document.createElement('div');
            metaEl.className = 'rdr-tooltip-meta';
            const parts = [h.ip];
            if (h.vendor) parts.push(h.vendor);
            else if (h.mac) parts.push(h.mac);
            const pCount = (h.ports || []).length;
            if (pCount) parts.push(pCount + ' ' + tr('col_ports').toLowerCase());
            if (h.rtt_avg_ms) parts.push(h.rtt_avg_ms.toFixed(1) + ' ms');
            metaEl.textContent = parts.join(' · ');
            tooltipEl.appendChild(nameEl);
            tooltipEl.appendChild(metaEl);
            tooltipEl.hidden = false;
            const left = Math.min(Math.max(8, lx + 14), Math.max(8, width - 260));
            const top = Math.min(Math.max(8, ly + 14), Math.max(8, height - 64));
            tooltipEl.style.left = left + 'px';
            tooltipEl.style.top = top + 'px';
        }

        function onPointerDown(ev) {
            dragging = true;
            dragMoved = false;
            dragStartX = ev.clientX;
            dragStartY = ev.clientY;
            dragPanX = panX;
            dragPanY = panY;
            try { canvas.setPointerCapture(ev.pointerId); } catch (_) {}
        }

        function onPointerMove(ev) {
            if (dragging) {
                const dx = ev.clientX - dragStartX;
                const dy = ev.clientY - dragStartY;
                if (Math.hypot(dx, dy) > 4) dragMoved = true;
                panX = dragPanX + dx;
                panY = dragPanY + dy;
                drawFrame(performance.now());
                return;
            }
            const hit = hitTest(ev.clientX, ev.clientY);
            const nextHover = hit.node ? hit.node.key : '';
            if (nextHover !== hoveredKey) {
                hoveredKey = nextHover;
                canvas.classList.toggle('is-hovering', !!nextHover);
                onHover(hit.node ? hit.node.host : null);
                drawFrame(performance.now());
            }
            updateTooltip(hit.node, hit.localX, hit.localY);
        }

        function onPointerUp(ev) {
            if (!dragging) return;
            dragging = false;
            try { canvas.releasePointerCapture(ev.pointerId); } catch (_) {}
            if (!dragMoved) {
                const hit = hitTest(ev.clientX, ev.clientY);
                if (hit.node) {
                    selectedKey = hit.node.key;
                    onSelect(hit.node.host);
                    drawFrame(performance.now());
                }
            }
        }

        function onWheel(ev) {
            ev.preventDefault();
            const factor = ev.deltaY < 0 ? 1.12 : 0.89;
            setZoom(zoom * factor);
        }

        function onDblClick() {
            resetView();
        }

        function onPointerLeave() {
            hoveredKey = '';
            canvas.classList.remove('is-hovering');
            updateTooltip(null, 0, 0);
            drawFrame(performance.now());
        }

        function onVisChange() {
            if (!document.hidden) schedule();
        }

        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
        if (ro) ro.observe(canvas);
        canvas.addEventListener('pointerdown', onPointerDown);
        canvas.addEventListener('pointermove', onPointerMove);
        canvas.addEventListener('pointerup', onPointerUp);
        canvas.addEventListener('pointerleave', onPointerLeave);
        canvas.addEventListener('wheel', onWheel, { passive: false });
        canvas.addEventListener('dblclick', onDblClick);
        document.addEventListener('visibilitychange', onVisChange);
        resize();
        schedule();

        return {
            setData,
            setMode,
            setPalette,
            markThemeDirty,
            setScanState,
            setZoom,
            getZoom: () => zoom,
            resetView,
            triggerRipple,
            resize,
            resume: schedule,
            dispose: () => {
                disposed = true;
                if (rafId) cancelAnimationFrame(rafId);
                if (ro) ro.disconnect();
                canvas.removeEventListener('pointerdown', onPointerDown);
                canvas.removeEventListener('pointermove', onPointerMove);
                canvas.removeEventListener('pointerup', onPointerUp);
                canvas.removeEventListener('pointerleave', onPointerLeave);
                canvas.removeEventListener('wheel', onWheel);
                canvas.removeEventListener('dblclick', onDblClick);
                document.removeEventListener('visibilitychange', onVisChange);
            }
        };
    }

    window.RadarScope = { createScope };
})();

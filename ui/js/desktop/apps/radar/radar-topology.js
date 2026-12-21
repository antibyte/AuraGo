/* radar-topology.js - interactive Canvas2D network topology constellation */
(function () {
    'use strict';

    function createTopology(canvas, tooltipEl, opts) {
        const ctx = canvas.getContext('2d');
        const Core = window.RadarCore;
        const tr = opts.tr;
        const onSelect = opts.onSelect || (() => {});

        let hosts = [];
        let selectedKey = '';
        let hoveredKey = '';
        let linkFilter = 'all';
        let nodeCoords = new Map();
        let width = 0;
        let height = 0;
        let dpr = 1;
        let zoom = 1;
        let panX = 0;
        let panY = 0;
        let dragMode = '';
        let dragKey = '';
        let dragMoved = false;
        let dragStartX = 0;
        let dragStartY = 0;
        let dragOriginX = 0;
        let dragOriginY = 0;

        function computeLayout() {
            const existing = new Map(nodeCoords);
            nodeCoords = new Map();
            const hub = hosts.find(h => h.is_gateway) || hosts.find(h => h.is_self) || hosts[0];
            if (!hub) return;
            const hubKey = hub.host_key || hub.ip;
            nodeCoords.set(hubKey, existing.get(hubKey) || { x: 0, y: 0 });

            const others = hosts.filter(h => (h.host_key || h.ip) !== hubKey);
            const infra = others.filter(h => h.is_self || h.category === 'server' || h.category === 'nas' || h.category === 'network_switch' || h.category === 'vm_container');
            const rest = others.filter(h => infra.indexOf(h) < 0);

            infra.forEach((h, i) => {
                const k = h.host_key || h.ip;
                if (existing.has(k)) { nodeCoords.set(k, existing.get(k)); return; }
                const a = (i / Math.max(1, infra.length)) * Math.PI * 2 - Math.PI / 2;
                nodeCoords.set(k, { x: Math.cos(a) * 115, y: Math.sin(a) * 115 });
            });
            rest.forEach((h, i) => {
                const k = h.host_key || h.ip;
                if (existing.has(k)) { nodeCoords.set(k, existing.get(k)); return; }
                const a = (i / Math.max(1, rest.length)) * Math.PI * 2 - Math.PI / 3;
                const r = 215 + (i % 2) * 32;
                nodeCoords.set(k, { x: Math.cos(a) * r, y: Math.sin(a) * r });
            });
        }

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

        function toScreen(pt) {
            return { x: width * 0.5 + panX + pt.x * zoom, y: height * 0.5 + panY + pt.y * zoom };
        }

        function draw() {
            if (!ctx || width <= 0 || height <= 0) return;
            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
            ctx.clearRect(0, 0, width, height);

            const hub = hosts.find(h => h.is_gateway) || hosts.find(h => h.is_self) || hosts[0];
            if (!hub) return;
            const hubKey = hub.host_key || hub.ip;
            const hubPos = toScreen(nodeCoords.get(hubKey) || { x: 0, y: 0 });

            // Links
            hosts.forEach(h => {
                const k = h.host_key || h.ip;
                if (k === hubKey) return;
                const pt = toScreen(nodeCoords.get(k) || { x: 0, y: 0 });
                const active = matchesLinkFilter(h);
                const wireless = isWireless(h);
                ctx.save();
                ctx.strokeStyle = active
                    ? (Core.hasAlert(h) ? 'rgba(245,158,11,0.68)' : 'rgba(56,189,248,0.45)')
                    : 'rgba(148,163,184,0.12)';
                ctx.lineWidth = active ? (k === selectedKey || k === hoveredKey ? 2.2 : 1.35) : 0.8;
                if (wireless) ctx.setLineDash([5, 5]);
                ctx.beginPath();
                ctx.moveTo(hubPos.x, hubPos.y);
                if (wireless) {
                    const mx = (hubPos.x + pt.x) * 0.5;
                    const my = (hubPos.y + pt.y) * 0.5;
                    const dx = pt.x - hubPos.x;
                    const dy = pt.y - hubPos.y;
                    ctx.quadraticCurveTo(mx - dy * 0.12, my + dx * 0.12, pt.x, pt.y);
                } else {
                    ctx.lineTo(pt.x, pt.y);
                }
                ctx.stroke();
                ctx.restore();
            });

            // Nodes
            hosts.forEach(h => {
                const k = h.host_key || h.ip;
                const pt = toScreen(nodeCoords.get(k) || { x: 0, y: 0 });
                const isHub = k === hubKey;
                const isSel = k === selectedKey;
                const isHov = k === hoveredKey;
                const active = isHub || matchesLinkFilter(h);
                const r = (isHub ? 18 : h.is_self ? 14 : 11) * Math.min(1.25, Math.max(0.8, zoom));
                const color = Core.CATEGORY_COLORS[h.category] || '#94a3b8';

                ctx.save();
                ctx.globalAlpha = active ? 1 : 0.28;
                ctx.fillStyle = 'rgba(7,15,27,0.92)';
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, r, 0, Math.PI * 2);
                ctx.fill();
                ctx.strokeStyle = isSel || isHov ? '#ffffff' : color;
                ctx.lineWidth = isSel || isHov ? 2.6 : 2;
                ctx.stroke();

                ctx.fillStyle = color;
                ctx.beginPath();
                ctx.arc(pt.x, pt.y, r * 0.42, 0, Math.PI * 2);
                ctx.fill();

                const name = String(h.custom_label || h.display_name || h.ip).slice(0, 18);
                ctx.font = (isHub || isSel ? '600 ' : '500 ') + '11px system-ui, -apple-system, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'top';
                ctx.fillStyle = isSel || isHov ? '#f8fafc' : '#cbd5e1';
                ctx.fillText(name, pt.x, pt.y + r + 5);
                ctx.restore();
            });
        }

        function hitTest(clientX, clientY) {
            const rect = canvas.getBoundingClientRect();
            const lx = clientX - rect.left;
            const ly = clientY - rect.top;
            for (let i = hosts.length - 1; i >= 0; i--) {
                const h = hosts[i];
                const k = h.host_key || h.ip;
                const pt = toScreen(nodeCoords.get(k) || { x: 0, y: 0 });
                if (Math.hypot(lx - pt.x, ly - pt.y) <= 18) return { host: h, key: k, lx, ly };
            }
            return { host: null, key: '', lx, ly };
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
            draw();
        }

        function onPointerDown(ev) {
            const hit = hitTest(ev.clientX, ev.clientY);
            dragMoved = false;
            dragStartX = ev.clientX;
            dragStartY = ev.clientY;
            if (hit.host) {
                dragMode = 'node';
                dragKey = hit.key;
                const orig = nodeCoords.get(hit.key) || { x: 0, y: 0 };
                dragOriginX = orig.x;
                dragOriginY = orig.y;
            } else {
                dragMode = 'pan';
                dragKey = '';
                dragOriginX = panX;
                dragOriginY = panY;
            }
            try { canvas.setPointerCapture(ev.pointerId); } catch (_) {}
        }

        function onPointerMove(ev) {
            if (dragMode) {
                const dx = ev.clientX - dragStartX;
                const dy = ev.clientY - dragStartY;
                if (Math.hypot(dx, dy) > 4) dragMoved = true;
                if (dragMode === 'node' && dragKey) {
                    nodeCoords.set(dragKey, { x: dragOriginX + dx / zoom, y: dragOriginY + dy / zoom });
                } else {
                    panX = dragOriginX + dx;
                    panY = dragOriginY + dy;
                }
                draw();
                return;
            }
            const hit = hitTest(ev.clientX, ev.clientY);
            if (hit.key !== hoveredKey) {
                hoveredKey = hit.key;
                canvas.classList.toggle('is-hovering', !!hit.key);
                draw();
            }
            if (tooltipEl) {
                if (!hit.host) {
                    tooltipEl.hidden = true;
                } else {
                    tooltipEl.textContent = '';
                    const n = document.createElement('div');
                    n.className = 'rdr-tooltip-name';
                    n.textContent = hit.host.custom_label || hit.host.display_name || hit.host.ip;
                    const m = document.createElement('div');
                    m.className = 'rdr-tooltip-meta';
                    m.textContent = hit.host.ip + (hit.host.fritz_interface ? ' · ' + hit.host.fritz_interface : '') + ((hit.host.ports || []).length ? ' · ' + hit.host.ports.length + ' ' + tr('col_ports').toLowerCase() : '');
                    tooltipEl.appendChild(n);
                    tooltipEl.appendChild(m);
                    tooltipEl.hidden = false;
                    tooltipEl.style.left = Math.min(width - 250, Math.max(8, hit.lx + 14)) + 'px';
                    tooltipEl.style.top = Math.min(height - 60, Math.max(8, hit.ly + 14)) + 'px';
                }
            }
        }

        function onPointerUp(ev) {
            if (!dragMode) return;
            const prevMode = dragMode;
            dragMode = '';
            try { canvas.releasePointerCapture(ev.pointerId); } catch (_) {}
            if (!dragMoved && prevMode === 'node') {
                const hit = hitTest(ev.clientX, ev.clientY);
                if (hit.host) {
                    selectedKey = hit.key;
                    onSelect(hit.host);
                    draw();
                }
            }
        }

        function onWheel(ev) {
            ev.preventDefault();
            zoom = Math.max(0.5, Math.min(3.2, zoom * (ev.deltaY < 0 ? 1.12 : 0.89)));
            draw();
        }

        const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
        if (ro) ro.observe(canvas);
        canvas.addEventListener('pointerdown', onPointerDown);
        canvas.addEventListener('pointermove', onPointerMove);
        canvas.addEventListener('pointerup', onPointerUp);
        canvas.addEventListener('wheel', onWheel, { passive: false });
        resize();

        return {
            setData: (nextHosts, nextSelected) => {
                hosts = Array.isArray(nextHosts) ? nextHosts : [];
                if (nextSelected !== undefined) selectedKey = nextSelected || '';
                computeLayout();
                draw();
            },
            setLinkFilter: (f) => { linkFilter = f || 'all'; draw(); },
            resetView: () => { zoom = 1; panX = 0; panY = 0; nodeCoords.clear(); computeLayout(); draw(); },
            resize,
            dispose: () => {
                if (ro) ro.disconnect();
                canvas.removeEventListener('pointerdown', onPointerDown);
                canvas.removeEventListener('pointermove', onPointerMove);
                canvas.removeEventListener('pointerup', onPointerUp);
                canvas.removeEventListener('wheel', onWheel);
            }
        };
    }

    window.RadarTopology = { createTopology };
})();

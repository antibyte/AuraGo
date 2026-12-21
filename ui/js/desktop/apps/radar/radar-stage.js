/* radar-stage.js - the .rdr-stage element: scope + topology canvases, glass HUD clusters, legend, tooltip, overlays */
(function () {
    'use strict';

    const UI = window.RadarUI;
    const el = UI.el;

    // Static, trusted inline SVG (never built from network data).
    const SYMBOLS = {
        gateway: '<circle cx="8" cy="8" r="2.6" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r="4.9"/><circle cx="8" cy="8" r="7" opacity=".5"/>',
        self: '<circle cx="8" cy="8" r="2.4" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r="5"/><path d="M8 0.8v2.6M8 12.6v2.6M0.8 8h2.6M12.6 8h2.6"/>',
        fresh: '<circle cx="8" cy="8" r="3" fill="currentColor" stroke="none"/><circle cx="8" cy="8" r="5.6" stroke-dasharray="1.6 2"/>',
        alert: '<path d="M8 2l6.4 11.2H1.6z" fill="currentColor" stroke-linejoin="round"/><path d="M8 6.6v3" stroke="#060b14"/>',
        offline: '<circle cx="8" cy="8" r="4.8" stroke-dasharray="2 2"/>',
        wired: '<path d="M1 8h14"/>',
        wireless: '<path d="M1 8h14" stroke-dasharray="3 2.4"/>',
        rings: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>',
        sectors: '<circle cx="12" cy="12" r="9"/><path d="M12 12V3M12 12l7.8 4.5M12 12l-7.8 4.5"/>'
    };

    function svgSym(name, size, cls) {
        const s = el('span', 'rdr-sym' + (cls ? ' ' + cls : ''));
        const box = name === 'rings' || name === 'sectors' ? '0 0 24 24' : '0 0 16 16';
        s.innerHTML = '<svg viewBox="' + box + '" width="' + size + '" height="' + size + '" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" aria-hidden="true">' + SYMBOLS[name] + '</svg>';
        return s;
    }

    function create(app) {
        const tr = app.tr;
        const state = app.state;
        const Core = window.RadarCore;

        let view = state.view === 'topology' ? 'topology' : 'scope';
        let overlayKind = 'none';
        let lastHosts = [];
        let lastSelected = '';
        let legendPref = app.prefs ? app.prefs.get('legendOpen', null) : null;
        let legendSig = '';
        let insetSig = '';
        let tipKey = '';
        let tipW = 0;
        let tipH = 0;
        let audioOn = false;

        const stage = el('div', 'rdr-stage');
        const scopeCanvas = el('canvas', 'rdr-canvas');
        const topoCanvas = el('canvas', 'rdr-canvas');
        [[scopeCanvas, tr('scope_aria')], [topoCanvas, tr('topo_aria')]].forEach(([c, label]) => {
            c.setAttribute('tabindex', '0');
            c.setAttribute('role', 'application');
            c.setAttribute('aria-label', label);
        });
        topoCanvas.hidden = true;

        // ---- tooltip ----------------------------------------------------------------------------------------------
        const tip = el('div', 'rdr-tooltip');
        tip.hidden = true;
        tip.setAttribute('role', 'tooltip');

        function chip(text, cls) { return el('span', 'rdr-tip-chip' + (cls ? ' ' + cls : ''), text); }

        function buildTip(h) {
            tip.textContent = '';
            tip.style.setProperty('--rdr-cat', Core.catColor(h.category));
            const head = el('div', 'rdr-tooltip-head');
            head.appendChild(el('div', 'rdr-tooltip-name', Core.hostName(h)));
            head.appendChild(el('div', 'rdr-tooltip-cat', app.catLabel(h.category)));
            tip.appendChild(head);
            const meta = el('div', 'rdr-tooltip-meta', h.ip);
            if (h.vendor) meta.appendChild(el('span', 'rdr-tooltip-vendor', h.vendor));
            tip.appendChild(meta);
            const chips = el('div', 'rdr-tip-chips');
            if (h.rtt_avg_ms) chips.appendChild(chip(app.fmt.ms(h.rtt_avg_ms) + ' ms', 'is-mono'));
            const pc = (h.ports || []).length;
            if (pc) chips.appendChild(chip(tr('tooltip_ports', { count: pc }), 'is-mono'));
            if (h.is_self) chips.appendChild(chip(tr('self_badge')));
            if (h.is_gateway) chips.appendChild(chip(tr('gateway_badge')));
            if (h.diff_status === 'new') chips.appendChild(chip(tr('new_badge'), 'is-ok'));
            if (h.diff_status === 'offline' || !h.reachable) chips.appendChild(chip(tr('offline_badge'), 'is-muted'));
            if (Core.hasAlert(h)) chips.appendChild(chip(tr('legend_alert'), 'is-warn'));
            if (chips.childNodes.length) tip.appendChild(chips);
        }

        // Follows the pointer; the card never covers the contact: it takes the first corner that clears the contact circle.
        function showTip(h, x, y, r) {
            if (!h) {
                if (!tip.hidden) tip.hidden = true;
                tipKey = '';
                return;
            }
            // rebuilt when another device is hovered or the hovered device's data changed
            const key = Core.hostKey(h) + '|' + [h.custom_label, h.display_name, h.vendor, h.category, h.rtt_avg_ms, (h.ports || []).length,
                h.diff_status, h.reachable, h.is_gateway, Core.hasAlert(h)].join('~');
            const first = tip.hidden || key !== tipKey;
            if (first) {
                buildTip(h);
                tip.hidden = false;
                tipKey = key;
                tipW = tip.offsetWidth;
                tipH = tip.offsetHeight;
            }
            const W = stage.clientWidth;
            const H = stage.clientHeight;
            const gap = (r || 10) + 6;
            const cand = [[x + gap, y + gap], [x - gap - tipW, y + gap], [x + gap, y - gap - tipH], [x - gap - tipW, y - gap - tipH]];
            let pos = null;
            for (let i = 0; i < cand.length; i++) {
                const c = cand[i];
                if (c[0] >= 6 && c[1] >= 6 && c[0] + tipW <= W - 6 && c[1] + tipH <= H - 6) { pos = c; break; }
            }
            if (!pos) pos = [Math.max(6, Math.min(W - tipW - 6, cand[0][0])), Math.max(6, Math.min(H - tipH - 6, cand[0][1]))];
            tip.style.transform = 'translate(' + Math.round(pos[0]) + 'px,' + Math.round(pos[1]) + 'px)';
        }

        // ---- HUD helpers ------------------------------------------------------------------------------------------
        function hudBtn(act, label, opts) {
            const o = opts || {};
            const b = el('button', 'rdr-hud-btn' + (o.cls ? ' ' + o.cls : ''));
            b.type = 'button';
            b.setAttribute('data-act', act);
            b.setAttribute('aria-label', label);
            b.title = label;
            if (o.pressed !== undefined) b.setAttribute('aria-pressed', o.pressed ? 'true' : 'false');
            if (o.iconEl) b.appendChild(o.iconEl);
            else if (o.icon) b.appendChild(UI.iconEl(o.icon, o.size || 15));
            if (o.text) b.appendChild(el('span', 'rdr-hud-label', o.text));
            return b;
        }
        function cluster(label, cls) {
            const c = el('div', 'rdr-hud-cluster' + (cls ? ' ' + cls : ''));
            c.setAttribute('role', 'group');
            c.setAttribute('aria-label', label);
            return c;
        }
        function setPressed(btn, on) {
            btn.classList.toggle('is-active', !!on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
        }

        // top left: scope layout | link filter
        const hudTL = el('div', 'rdr-hud-tl');
        const scopeCluster = cluster(tr('hud_scope_layout'));
        const scopeModeBtns = new Map();
        [['latency', tr('scope_mode_latency'), 'rings'], ['sectors', tr('scope_mode_sectors'), 'sectors']].forEach(([id, label, sym]) => {
            const b = hudBtn('scope-mode-' + id, label, { iconEl: svgSym(sym, 15), text: label, pressed: id === state.scopeMode, cls: id === state.scopeMode ? 'is-active' : '' });
            b.addEventListener('click', () => app.actions.setScopeMode(id));
            scopeCluster.appendChild(b);
            scopeModeBtns.set(id, b);
        });
        const topoCluster = cluster(tr('hud_link_filter'));
        topoCluster.hidden = true;
        const topoBtns = new Map();
        [['all', tr('topo_filter_all'), 'topology'], ['web', tr('topo_filter_web'), 'external'], ['ssh', tr('topo_filter_ssh'), 'plug'],
            ['smart', tr('topo_filter_smart'), 'wifi'], ['alerts', tr('topo_filter_alerts'), 'alert-triangle']].forEach(([id, label, icon]) => {
            const b = hudBtn('topo-filter-' + id, label, { icon, text: label, pressed: id === state.topoFilter, cls: id === state.topoFilter ? 'is-active' : '' });
            b.addEventListener('click', () => app.actions.setTopoFilter(id));
            topoCluster.appendChild(b);
            topoBtns.set(id, b);
        });
        hudTL.appendChild(scopeCluster);
        hudTL.appendChild(topoCluster);

        // top right: palette, sound, legend
        const hudTR = el('div', 'rdr-hud-tr');
        const palCluster = cluster(tr('hud_palette'), 'rdr-hud-pal');
        const palBtns = new Map();
        [['emerald', '#10b981', tr('palette_emerald')], ['cyan', '#06b6d4', tr('palette_cyan')], ['amber', '#f59e0b', tr('palette_amber')],
            ['theme', 'var(--vd-accent, #10b981)', tr('palette_theme')]].forEach(([id, col, label]) => {
            const b = hudBtn('palette-' + id, label, { pressed: id === state.palette, cls: 'rdr-hud-swatch' + (id === state.palette ? ' is-active' : '') });
            const dot = el('span', 'rdr-palette-dot');
            dot.style.setProperty('--rdr-sw', col);
            b.appendChild(dot);
            b.addEventListener('click', () => app.actions.setPalette(id));
            palCluster.appendChild(b);
            palBtns.set(id, b);
        });
        const toolCluster = cluster(tr('legend_title'));
        const audioBtn = hudBtn('audio', tr('audio_off'), { icon: 'volume-off', pressed: false });
        audioBtn.addEventListener('click', () => app.actions.toggleAudio());
        const legendBtn = hudBtn('legend-toggle', tr('legend_title'), { icon: 'legend', pressed: false });
        legendBtn.addEventListener('click', () => {
            legendPref = !legendIsOpen();
            if (app.prefs) app.prefs.set('legendOpen', legendPref);
            applyLegend();
        });
        toolCluster.appendChild(audioBtn);
        toolCluster.appendChild(legendBtn);
        hudTR.appendChild(palCluster);
        hudTR.appendChild(toolCluster);

        // bottom right: zoom
        const hudBR = el('div', 'rdr-hud-br');
        const zoomCluster = cluster(tr('zoom_reset'));
        const zoomOutBtn = hudBtn('zoom-out', tr('zoom_out'), { icon: 'minus' });
        const zoomValBtn = hudBtn('zoom-reset', tr('zoom_reset'), { cls: 'rdr-hud-zoomval rdr-mono', text: '100%' });
        const zoomInBtn = hudBtn('zoom-in', tr('zoom_in'), { icon: 'plus' });
        const zoomFitBtn = hudBtn('zoom-fit', tr('zoom_fit'), { icon: 'fit' });
        [zoomOutBtn, zoomValBtn, zoomInBtn, zoomFitBtn].forEach(b => zoomCluster.appendChild(b));
        hudBR.appendChild(zoomCluster);

        // ---- legend (bottom left) ---------------------------------------------------------------------------------
        const legend = el('div', 'rdr-legend');
        legend.hidden = true;
        const legendHead = el('div', 'rdr-legend-head');
        legendHead.appendChild(el('span', 'rdr-label', tr('legend_title')));
        const legendCats = el('ul', 'rdr-legend-cats');
        const legendKey = el('div', 'rdr-legend-key');
        const legendRead = el('div', 'rdr-legend-read rdr-mono');
        legend.appendChild(legendHead);
        legend.appendChild(legendCats);
        legend.appendChild(legendKey);
        legend.appendChild(legendRead);
        const keyItems = [
            ['gateway', tr('gateway_badge'), '', false], ['self', tr('stage_this_host'), '', false], ['fresh', tr('legend_new'), 'is-ok', false],
            ['alert', tr('legend_alert'), 'is-warn', false], ['offline', tr('legend_offline'), 'is-muted', false],
            ['wired', tr('legend_wired'), '', true], ['wireless', tr('legend_wireless'), '', true]
        ];
        const keyEls = keyItems.map(([sym, label, cls, topoOnly]) => {
            const row = el('div', 'rdr-legend-sym');
            row.appendChild(svgSym(sym, 14, cls));
            row.appendChild(el('span', '', label));
            legendKey.appendChild(row);
            return { row, topoOnly };
        });

        function renderLegend() {
            const counts = new Map();
            lastHosts.forEach(h => {
                const c = Core.catKey(h.category);
                counts.set(c, (counts.get(c) || 0) + 1);
            });
            const rows = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
            const sig = view + '|' + state.scopeMode + '|' + lastHosts.length + '|' + rows.map(r => r.join(':')).join(',');
            if (sig === legendSig) return;
            legendSig = sig;
            legendCats.textContent = '';
            rows.forEach(([cat, n]) => {
                const li = el('li', 'rdr-legend-cat');
                li.style.setProperty('--rdr-cat', Core.CATEGORY_COLORS[cat]);
                const g = el('span', 'rdr-legend-glyph');
                g.innerHTML = Core.categorySvg(cat, 13);
                li.appendChild(g);
                li.appendChild(el('span', 'rdr-legend-name', app.catLabel(cat)));
                li.appendChild(el('span', 'rdr-legend-n rdr-mono', String(n)));
                legendCats.appendChild(li);
            });
            keyEls.forEach(k => { k.row.hidden = k.topoOnly && view !== 'topology'; });
            const wide = rows.length > 8;
            legendCats.classList.toggle('is-two', wide);
            if (legend.classList.contains('is-wide') !== wide) {
                legend.classList.toggle('is-wide', wide);
                relayoutViews();
            }
            let read = tr('legend_devices', { count: lastHosts.length });
            if (view === 'scope' && state.scopeMode === 'latency') read += ' \u00b7 1 \u00b7 5 \u00b7 25 \u00b7 100 ms';
            legendRead.textContent = read;
            legend.hidden = !legendIsOpen() || !lastHosts.length || stage.hidden;
        }

        function legendIsOpen() {
            if (legendPref !== null && legendPref !== undefined) return !!legendPref;
            return stage.clientWidth >= 720;
        }

        function applyLegend() {
            const open = legendIsOpen();
            setPressed(legendBtn, open);
            legend.hidden = !open || !lastHosts.length || stage.hidden;
            relayoutViews();
        }

        // Free area for the views: the centre moves right of the legend, the radius stays clear of every visible HUD box.
        function getInsets() {
            const w = stage.clientWidth;
            const sr = stage.getBoundingClientRect();
            const rects = [];
            [scopeCluster, topoCluster, palCluster, toolCluster, zoomCluster, legend].forEach(c => {
                if (c.hidden || !c.offsetParent) return;
                const r = c.getBoundingClientRect();
                rects.push({ l: r.left - sr.left, t: r.top - sr.top, r: r.right - sr.left, b: r.bottom - sr.top });
            });
            return { left: !legend.hidden && w >= 640 ? legend.offsetWidth + 22 : 0, rects };
        }

        function relayoutViews() {
            scope.relayout();
            topo.relayout();
        }

        // ---- overlays ---------------------------------------------------------------------------------------------
        const overlay = el('div', 'rdr-empty-overlay');
        overlay.hidden = true;
        const card = el('div', 'rdr-empty-card');
        overlay.appendChild(card);
        let startQuick = null;
        let startDeep = null;
        let cardKind = '';
        let cardSig = '';

        function buildCard(kind) {
            card.textContent = '';
            startQuick = null;
            startDeep = null;
            card.setAttribute('role', kind === 'loading' ? 'status' : (kind === 'load-error' ? 'alert' : 'group'));
            card.classList.toggle('is-error', kind === 'load-error');
            if (kind === 'loading') {
                const sp = el('span', 'rdr-spinner');
                card.appendChild(sp);
                card.appendChild(el('div', 'rdr-empty-title', tr('stage_loading')));
                return;
            }
            if (kind === 'load-error') {
                window.RadarViews.util.loadError(card, app, 'empty-retry');
                return;
            }
            if (kind === 'first-run') {
                const btns = window.RadarViews.util.firstRun(card, app, 'empty-start');
                startQuick = btns.quick;
                startDeep = btns.deep;
                return;
            }
            const icon = UI.iconEl(kind === 'no-match' ? 'search' : 'radar', 28);
            icon.classList.add('rdr-empty-icon');
            card.appendChild(icon);
            if (kind === 'no-match') {
                card.appendChild(el('h3', 'rdr-empty-title', tr('stage_nomatch_title')));
                card.appendChild(el('p', 'rdr-empty-text', tr('no_match')));
                const clr = el('button', 'rdr-btn rdr-btn-primary', tr('stage_clear_filters'));
                clr.type = 'button';
                clr.setAttribute('data-act', 'clear-filters');
                clr.addEventListener('click', () => app.actions.clearFilters());
                card.appendChild(clr);
                return;
            }
            card.appendChild(el('h3', 'rdr-empty-title', tr('stage_nodevices_title')));
            card.appendChild(el('p', 'rdr-empty-text', tr('stage_nodevices_text')));
            if (state.dockerNotice) {
                const dn = el('p', 'rdr-empty-hint');
                dn.appendChild(UI.iconEl('info', 14));
                dn.appendChild(el('span', '', tr('docker_bridge_title')));
                card.appendChild(dn);
            }
            const actions = el('div', 'rdr-empty-actions');
            startQuick = el('button', 'rdr-btn rdr-btn-primary');
            startQuick.type = 'button';
            startQuick.setAttribute('data-act', 'empty-start');
            startQuick.appendChild(UI.iconEl('play', 15));
            startQuick.appendChild(el('span', '', tr('start_scan')));
            startQuick.addEventListener('click', () => app.actions.startScan('quick'));
            actions.appendChild(startQuick);
            startDeep = el('button', 'rdr-btn');
            startDeep.type = 'button';
            startDeep.setAttribute('data-act', 'empty-start-deep');
            startDeep.appendChild(UI.iconEl('layers', 15));
            startDeep.appendChild(el('span', '', tr('mode_deep')));
            startDeep.addEventListener('click', () => app.actions.startScan('deep'));
            actions.appendChild(startDeep);
            card.appendChild(actions);
        }

        // ---- views ------------------------------------------------------------------------------------------------
        function announceCursor(h, idx, total) {
            app.actions.announce((h.custom_label || h.display_name || h.ip) + ', ' + h.ip + ' (' + idx + '/' + total + ')');
        }
        function onZoomChange(z) { zoomValBtn.querySelector('.rdr-hud-label').textContent = Math.round(z * 100) + '%'; }

        const scope = window.RadarScope.createScope(scopeCanvas, null, {
            tr, catLabel: app.catLabel,
            onSelect: (h) => app.actions.selectHost(h),
            onHover: showTip, onZoomChange: (z) => { if (view === 'scope') onZoomChange(z); }, onCursor: announceCursor, getInsets
        });
        const topo = window.RadarTopology.createTopology(topoCanvas, null, {
            tr,
            onSelect: (h) => app.actions.selectHost(h),
            onHover: showTip, onZoomChange: (z) => { if (view === 'topology') onZoomChange(z); }, onCursor: announceCursor, getInsets
        });
        const active = () => (view === 'scope' ? scope : topo);

        zoomInBtn.addEventListener('click', () => active().setZoom(active().getZoom() * 1.2));
        zoomOutBtn.addEventListener('click', () => active().setZoom(active().getZoom() / 1.2));
        zoomValBtn.addEventListener('click', () => active().resetView());
        zoomFitBtn.addEventListener('click', () => active().fit());

        function onKey(ev) {
            if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
            const v = active();
            let handled = true;
            switch (ev.key) {
                case 'ArrowRight': case 'ArrowDown': v.stepCursor(1); break;
                case 'ArrowLeft': case 'ArrowUp': v.stepCursor(-1); break;
                case 'Enter': case ' ': v.activateCursor(); break;
                case '+': case '=': v.setZoom(v.getZoom() * 1.2); break;
                case '-': case '_': v.setZoom(v.getZoom() / 1.2); break;
                case '0': v.resetView(); break;
                default: handled = false;
            }
            if (handled) { ev.preventDefault(); ev.stopPropagation(); }
        }
        const onFocus = () => active().setFocused(true);
        const onBlur = () => { scope.setFocused(false); topo.setFocused(false); };
        [scopeCanvas, topoCanvas].forEach(c => {
            c.addEventListener('keydown', onKey);
            c.addEventListener('focus', onFocus);
            c.addEventListener('blur', onBlur);
        });

        stage.appendChild(scopeCanvas);
        stage.appendChild(topoCanvas);
        stage.appendChild(hudTL);
        stage.appendChild(hudTR);
        stage.appendChild(hudBR);
        stage.appendChild(legend);
        stage.appendChild(tip);
        stage.appendChild(overlay);

        const stageRO = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => {
            if (stage.hidden) return;
            const sig = stage.clientWidth >= 720 ? 'wide' : 'narrow';
            const open = legendIsOpen();
            const key = sig + '|' + open;
            if (key === insetSig) return;
            insetSig = key;
            applyLegend();
        }) : null;
        if (stageRO) stageRO.observe(stage);

        function syncControls() {
            const blocked = state.readonly || state.scanning;
            [startQuick, startDeep].forEach(b => {
                if (!b) return;
                b.disabled = blocked;
                if (state.readonly) b.title = tr('readonly_banner'); else b.removeAttribute('title');
            });
        }

        function setView(next) {
            const isStage = next === 'scope' || next === 'topology';
            stage.hidden = !isStage;
            if (isStage) view = next;
            scopeCanvas.hidden = !(isStage && view === 'scope');
            topoCanvas.hidden = !(isStage && view === 'topology');
            scopeCluster.hidden = !(isStage && view === 'scope');
            topoCluster.hidden = !(isStage && view === 'topology');
            showTip(null);
            legendSig = '';
            if (!isStage) { legend.hidden = true; return; }
            const v = active();
            v.setData(lastHosts, lastSelected);
            v.resize();
            v.resume();
            onZoomChange(v.getZoom());
            renderLegend();
            applyLegend();
        }

        function setData(hosts, selectedKey) {
            lastHosts = Array.isArray(hosts) ? hosts : [];
            lastSelected = selectedKey || '';
            if (!stage.hidden) active().setData(lastHosts, lastSelected);
            renderLegend();
            legend.hidden = !legendIsOpen() || !lastHosts.length || stage.hidden;
        }

        function setScanState(scanning, progress) {
            const p = progress || {};
            scope.setScanState(!!scanning, p.active_host || '', p.active_probe || '');
            topo.setScanState(!!scanning);
            stage.classList.toggle('is-scanning', !!scanning);
        }

        // kind: none | loading | load-error | first-run | no-devices | no-match
        function setOverlay(kind) {
            overlayKind = kind || 'none';
            overlay.hidden = overlayKind === 'none';
            overlay.setAttribute('data-kind', overlayKind);
            if (overlayKind !== 'none') {
                // Rebuild only when something shown on the card changed (keeps focus and hover on its buttons).
                let target = '';
                try { target = app.deck && app.deck.getTarget ? app.deck.getTarget() : ''; } catch (_) { /* deck not ready */ }
                const err = state.error || {};
                const sig = [overlayKind, target, state.subnet, state.readonly ? 1 : 0, state.scanning ? 1 : 0, err.message || '', err.code || ''].join('|');
                if (sig !== cardSig) {
                    cardSig = sig;
                    buildCard(overlayKind);
                }
                cardKind = overlayKind;
            }
            stage.classList.toggle('has-overlay', overlayKind !== 'none' && overlayKind !== 'no-match');
            stage.classList.toggle('has-error', overlayKind === 'load-error');
            syncControls();
        }

        function setPalette(id) {
            palBtns.forEach((btn, k) => { btn.classList.toggle('is-active', k === id); btn.setAttribute('aria-pressed', k === id ? 'true' : 'false'); });
            scope.setPalette(id);
            topo.setPalette(id);
        }

        function setScopeMode(id) {
            scopeModeBtns.forEach((btn, k) => setPressed(btn, k === id));
            scope.setMode(id);
            renderLegend();
        }

        function setTopoFilter(id) {
            topoBtns.forEach((btn, k) => setPressed(btn, k === id));
            topo.setLinkFilter(id);
        }

        function setAudioOn(on) {
            audioOn = !!on;
            const label = audioOn ? tr('audio_on') : tr('audio_off');
            audioBtn.title = label;
            audioBtn.setAttribute('aria-label', label);
            setPressed(audioBtn, audioOn);
            const icon = audioBtn.querySelector('.rdr-icon');
            if (icon) icon.innerHTML = UI.icon(audioOn ? 'volume' : 'volume-off', 15);
        }

        function resize() {
            if (stage.hidden) return;
            active().resize();
        }

        function markThemeDirty() {
            scope.markThemeDirty();
            topo.markThemeDirty();
        }

        // initial pressed states
        setPressed(legendBtn, legendIsOpen());

        return {
            el: stage,
            setData,
            setView,
            setScanState,
            setOverlay,
            getOverlay: () => overlayKind,
            setPalette,
            setScopeMode,
            setTopoFilter,
            setAudioOn,
            syncControls,
            triggerRipple: (key, isNew) => scope.triggerRipple(key, isNew),
            markThemeDirty,
            resize,
            dispose: () => {
                if (stageRO) stageRO.disconnect();
                [scopeCanvas, topoCanvas].forEach(c => {
                    c.removeEventListener('keydown', onKey);
                    c.removeEventListener('focus', onFocus);
                    c.removeEventListener('blur', onBlur);
                });
                scope.dispose();
                topo.dispose();
            }
        };
    }

    window.RadarStage = { create };
})();

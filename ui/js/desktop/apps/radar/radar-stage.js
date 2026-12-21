/* radar-stage.js - the .rdr-stage element: scope + topology canvases, HUD groups, tooltip, empty overlay */
(function () {
    'use strict';

    const UI = window.RadarUI;
    const el = UI.el;

    function create(app) {
        const tr = app.tr;
        const state = app.state;

        let view = state.view === 'topology' ? 'topology' : 'scope';
        let overlayKind = 'none';

        const stage = el('div', 'rdr-stage');
        const scopeCanvas = el('canvas', 'rdr-canvas');
        scopeCanvas.setAttribute('aria-label', tr('view_scope'));
        const topoCanvas = el('canvas', 'rdr-canvas');
        topoCanvas.setAttribute('aria-label', tr('view_topology'));
        topoCanvas.hidden = true;
        const tooltipEl = el('div', 'rdr-tooltip');
        tooltipEl.hidden = true;

        // --- HUD: top left (scope layout | topology link filter) ---
        const hudTL = el('div', 'rdr-hud-tl');
        const scopeModePill = el('div', 'rdr-hud-pill');
        const scopeModeBtns = new Map();
        [['latency', tr('scope_mode_latency')], ['sectors', tr('scope_mode_sectors')]].forEach(([id, label]) => {
            const b = el('button', id === state.scopeMode ? 'is-active' : '', label);
            b.type = 'button';
            b.setAttribute('data-act', 'scope-mode-' + id);
            b.addEventListener('click', () => app.actions.setScopeMode(id));
            scopeModePill.appendChild(b);
            scopeModeBtns.set(id, b);
        });
        hudTL.appendChild(scopeModePill);

        const topoFilterPill = el('div', 'rdr-hud-pill');
        topoFilterPill.hidden = true;
        const topoBtns = new Map();
        [
            ['all', tr('topo_filter_all')],
            ['web', tr('topo_filter_web')],
            ['ssh', tr('topo_filter_ssh')],
            ['smart', tr('topo_filter_smart')],
            ['alerts', tr('topo_filter_alerts')]
        ].forEach(([tf, tl]) => {
            const tb = el('button', tf === state.topoFilter ? 'is-active' : '', tl);
            tb.type = 'button';
            tb.setAttribute('data-act', 'topo-filter-' + tf);
            tb.addEventListener('click', () => app.actions.setTopoFilter(tf));
            topoFilterPill.appendChild(tb);
            topoBtns.set(tf, tb);
        });
        hudTL.appendChild(topoFilterPill);

        // --- HUD: top right (palette, audio) ---
        const hudTR = el('div', 'rdr-hud-tr');
        const palPill = el('div', 'rdr-hud-pill');
        const palBtns = new Map();
        [
            ['emerald', '#10b981', tr('palette_emerald')],
            ['cyan', '#06b6d4', tr('palette_cyan')],
            ['amber', '#f59e0b', tr('palette_amber')],
            ['theme', 'var(--vd-accent, #10b981)', tr('palette_theme')]
        ].forEach(([pid, pcol, plabel]) => {
            const pb = el('button', pid === state.palette ? 'is-active' : '');
            pb.type = 'button';
            pb.title = plabel;
            pb.setAttribute('aria-label', plabel);
            pb.setAttribute('data-act', 'palette-' + pid);
            const dot = el('span', 'rdr-palette-dot');
            dot.style.background = pcol;
            pb.appendChild(dot);
            pb.addEventListener('click', () => app.actions.setPalette(pid));
            palPill.appendChild(pb);
            palBtns.set(pid, pb);
        });
        hudTR.appendChild(palPill);

        const audioPill = el('div', 'rdr-hud-pill');
        const audioBtn = el('button', '', tr('audio_off'));
        audioBtn.type = 'button';
        audioBtn.setAttribute('data-act', 'audio');
        audioBtn.addEventListener('click', () => app.actions.toggleAudio());
        audioPill.appendChild(audioBtn);
        hudTR.appendChild(audioPill);

        // --- HUD: bottom right (zoom, scope only) ---
        const hudBR = el('div', 'rdr-hud-br');
        const zoomPill = el('div', 'rdr-hud-pill');
        const zoomOutBtn = el('button', '', '−');
        zoomOutBtn.type = 'button';
        zoomOutBtn.setAttribute('aria-label', tr('zoom_out'));
        zoomOutBtn.setAttribute('data-act', 'zoom-out');
        const zoomValBtn = el('button', 'rdr-mono', '100%');
        zoomValBtn.type = 'button';
        zoomValBtn.setAttribute('aria-label', tr('zoom_reset'));
        zoomValBtn.setAttribute('data-act', 'zoom-reset');
        const zoomInBtn = el('button', '', '+');
        zoomInBtn.type = 'button';
        zoomInBtn.setAttribute('aria-label', tr('zoom_in'));
        zoomInBtn.setAttribute('data-act', 'zoom-in');
        zoomPill.appendChild(zoomOutBtn);
        zoomPill.appendChild(zoomValBtn);
        zoomPill.appendChild(zoomInBtn);
        hudBR.appendChild(zoomPill);

        // --- Overlay ---
        const emptyOverlay = el('div', 'rdr-empty-overlay');
        emptyOverlay.hidden = true;
        const emptyCard = el('div', 'rdr-empty-card');
        emptyCard.appendChild(el('h3', '', tr('empty_title')));
        emptyCard.appendChild(el('p', '', tr('empty_body')));
        const emptyStartBtn = el('button', 'rdr-btn rdr-btn-primary', tr('start_scan'));
        emptyStartBtn.type = 'button';
        emptyStartBtn.setAttribute('data-act', 'empty-start');
        emptyStartBtn.addEventListener('click', () => app.actions.startScan());
        emptyCard.appendChild(emptyStartBtn);
        emptyOverlay.appendChild(emptyCard);

        stage.appendChild(scopeCanvas);
        stage.appendChild(topoCanvas);
        stage.appendChild(hudTL);
        stage.appendChild(hudTR);
        stage.appendChild(hudBR);
        stage.appendChild(tooltipEl);
        stage.appendChild(emptyOverlay);

        const scope = window.RadarScope.createScope(scopeCanvas, tooltipEl, {
            tr,
            catLabel: app.catLabel,
            onSelect: (h) => app.actions.selectHost(h),
            onZoomChange: (z) => { zoomValBtn.textContent = Math.round(z * 100) + '%'; }
        });
        const topo = window.RadarTopology.createTopology(topoCanvas, tooltipEl, {
            tr,
            onSelect: (h) => app.actions.selectHost(h)
        });

        zoomInBtn.addEventListener('click', () => scope.setZoom(scope.getZoom() * 1.2));
        zoomOutBtn.addEventListener('click', () => scope.setZoom(scope.getZoom() * 0.83));
        zoomValBtn.addEventListener('click', () => scope.resetView());

        function syncControls() {
            emptyStartBtn.disabled = state.readonly || state.scanning;
        }

        // Shows the stage for scope/topology and hides it for the list views. The canvas that
        // becomes visible is resized (a hidden canvas has no size) and drawn.
        function setView(next) {
            const isStage = next === 'scope' || next === 'topology';
            stage.hidden = !isStage;
            if (isStage) view = next;
            scopeCanvas.hidden = !(isStage && view === 'scope');
            topoCanvas.hidden = !(isStage && view === 'topology');
            scopeModePill.hidden = !(isStage && view === 'scope');
            topoFilterPill.hidden = !(isStage && view === 'topology');
            zoomPill.hidden = !(isStage && view === 'scope');
            tooltipEl.hidden = true;
            if (!isStage) return;
            if (view === 'scope') { scope.resize(); scope.resume(); }
            else topo.resize();
        }

        function setData(hosts, selectedKey) {
            if (view === 'scope') scope.setData(hosts, selectedKey);
            else topo.setData(hosts, selectedKey);
        }

        function setScanState(scanning, progress) {
            const p = progress || {};
            scope.setScanState(!!scanning, p.active_host || '', p.active_probe || '');
        }

        // kind: none | loading | first-run | no-devices | no-match
        function setOverlay(kind) {
            overlayKind = kind || 'none';
            emptyOverlay.hidden = overlayKind === 'none' || overlayKind === 'no-match';
            emptyOverlay.setAttribute('data-kind', overlayKind);
            syncControls();
        }

        function setPalette(id) {
            palBtns.forEach((btn, k) => btn.classList.toggle('is-active', k === id));
            scope.setPalette(id);
        }

        function setScopeMode(id) {
            scopeModeBtns.forEach((btn, k) => btn.classList.toggle('is-active', k === id));
            scope.setMode(id);
        }

        function setTopoFilter(id) {
            topoBtns.forEach((btn, k) => btn.classList.toggle('is-active', k === id));
            topo.setLinkFilter(id);
        }

        function setAudioOn(on) {
            audioBtn.textContent = on ? tr('audio_on') : tr('audio_off');
            audioBtn.classList.toggle('is-active', !!on);
        }

        function resize() {
            if (stage.hidden) return;
            if (view === 'scope') scope.resize(); else topo.resize();
        }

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
            markThemeDirty: () => scope.markThemeDirty(),
            resize,
            dispose: () => { scope.dispose(); topo.dispose(); }
        };
    }

    window.RadarStage = { create };
})();

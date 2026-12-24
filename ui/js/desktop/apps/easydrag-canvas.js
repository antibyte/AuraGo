// EasyDrag canvas: viewport (one CSS transform), dot grid, node cards, zoom control,
// minimap, empty state and an accessible node list.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};
    // READABLE_ZOOM is the smallest zoom of an automatic fit (at 0.86 a 16 px name renders at 13.76 px, a 14 px
    // summary at 12.04 px and 12 px pills and port labels at 10.32 px); READABLE_PAD the room it leaves at the
    // trigger end. Below ZOOMED_OUT the cards show their labels only, in a larger size.
    const READABLE_ZOOM = 0.86;
    const READABLE_PAD = 48;
    const ZOOMED_OUT = 0.7;
    const PORT_TIP_KEY = 'aurago.easydrag.hint.ports';
    // The minimap's size (the stylesheet draws it at the same), and how long it stays after a pan or zoom.
    const MINI_W = 180;
    const MINI_H = 112;
    const MINI_HOLD_MS = 1200;
    // GLIDE_MS is how long cards and wires travel to their places after an auto layout.
    const GLIDE_MS = 260;
    const QUICK_STARTS = ['trigger.schedule', 'trigger.webhook', 'trigger.manual', 'trigger.email'];

    // clip shortens text to about max characters at a word boundary (when one lies in the second half)
    // and adds "…"; text that fits stays as it is.
    function clip(text, max) {
        if (text.length <= max) return text;
        const space = text.slice(0, max + 1).lastIndexOf(' ');
        const cut = space >= max / 2 ? text.slice(0, space) : text.slice(0, max - 1);
        return cut.replace(/[\s,;:.·–-]+$/, '') + '…';
    }

    // portLabel names the output port of node n: switch cases and decision choices by their
    // configured labels, any other port by its translation. The connect picker uses it too.
    function portLabel(t, n, port) {
        if (port.startsWith('case_')) {
            const idx = Number(port.slice(5)) - 1;
            const c = n && n.params && Array.isArray(n.params.cases) ? n.params.cases[idx] : null;
            return (c && c.label) || t('easydrag.ui.port_case', { n: idx + 1 });
        }
        if (port.startsWith('choice_')) {
            const id = port.slice('choice_'.length);
            const question = n && n.params && Array.isArray(n.params.questions) ? n.params.questions[0] : null;
            const option = question && Array.isArray(question.options) ? question.options.find(item => item && item.id === id) : null;
            if (question && question.type === 'noul') return t('easydrag.decision.' + id);
            return (option && option.label) || id;
        }
        return ED.core.tr(t, 'easydrag.ui.port_' + port, port);
    }

    function create(ed) {
        const core = ED.core;
        const G = ED.geometry;
        const { t, esc } = ed;
        const bag = core.bag();
        // renderStats counts card renders (renderNode), state paints (paintState) and wire draws
        // (wires.js); the b5 F6 check reads them to guard the cost of run events. The S0.0 counters
        // count calls of the other hot paths: wireScans (wires.js renderFor), groups (groups.js
        // render), allRects, minimap (drawMinimap), edgeNear and align (interact.js alignTo).
        // scripts/test-easydrag-render-baseline.mjs pins them; each is one ++ and does nothing else.
        if (!ed.renderStats) ed.renderStats = { cards: 0, paints: 0, wires: 0, wireScans: 0, groups: 0, allRects: 0, minimap: 0, edgeNear: 0, align: 0 };

        // tip is a control's tooltip: its words and its shortcut.
        function tip(key, action) {
            const row = ED.actions && ED.actions.row(action);
            return row && row.shortcut ? t(key) + ' (' + ED.actions.display(row.shortcut, t) + ')' : t(key);
        }
        function control(zoom, icon, key, action) {
            return '<button type="button" class="ed-icon-btn" data-ed-zoom="' + zoom + '" title="' + esc(tip(key, action)) + '" aria-label="' + esc(t(key)) + '">' + core.icon(icon) + '</button>';
        }

        const el = core.el(
            '<div class="ed-canvas" tabindex="0" role="application" aria-roledescription="' + esc(t('easydrag.ui.canvas_role')) + '" aria-label="' + esc(t('easydrag.ui.canvas_label')) + '">' +
            '<div class="ed-grid" aria-hidden="true"></div>' +
            '<div class="ed-world">' +
            '<svg class="ed-wires" overflow="visible" width="1" height="1" aria-hidden="true"><g class="ed-wires-layer"></g><g class="ed-wires-pills"></g><path class="ed-wire-preview" d="" hidden></path></svg>' +
            '<div class="ed-nodes"></div>' +
            '</div>' +
            '<div class="ed-overlay" aria-hidden="true"><div class="ed-select-box" hidden></div></div>' +
            emptyMarkup() +
            '<div class="ed-port-tip" data-ed-port-tip hidden>' + core.icon('info') + '<span>' + esc(t('easydrag.ui.port_tip')) + '</span>' +
            '<button type="button" class="ed-icon-btn" data-ed-port-tip-close aria-label="' + esc(t('easydrag.ui.port_tip_dismiss')) + '" title="' + esc(t('easydrag.ui.port_tip_dismiss')) + '">' + core.icon('x') + '</button></div>' +
            // fit | out, percentage, in | tidy; each tooltip names its shortcut
            '<div class="ed-zoom" role="toolbar" aria-label="' + esc(t('easydrag.ui.zoom_label')) + '">' +
            control('fit', 'fit', 'easydrag.ui.zoom_fit', 'view.zoom_fit') +
            '<span class="ed-zoom-sep" role="separator"></span>' +
            control('out', 'minus', 'easydrag.ui.zoom_out', 'view.zoom_out') +
            '<button type="button" class="ed-zoom-value" data-ed-zoom="reset" title="' + esc(tip('easydrag.ui.zoom_reset', 'view.zoom_reset')) + '">100%</button>' +
            control('in', 'plus', 'easydrag.ui.zoom_in', 'view.zoom_in') +
            '<span class="ed-zoom-sep" role="separator"></span>' +
            '<button type="button" class="ed-icon-btn" data-ed-canvas-cmd="auto-layout" title="' + esc(tip('easydrag.ui.auto_layout', 'edit.auto_layout')) + '" aria-label="' + esc(t('easydrag.ui.auto_layout')) + '">' + core.icon('tidy') + '</button>' +
            '</div>' +
            '<div class="ed-minimap is-whole" title="' + esc(t('easydrag.ui.minimap')) + '"><svg viewBox="0 0 ' + MINI_W + ' ' + MINI_H + '" preserveAspectRatio="xMidYMid meet"><g class="ed-minimap-wires"></g><g class="ed-minimap-nodes"></g><rect class="ed-minimap-view" rx="3"></rect></svg></div>' +
            '<div class="ed-sr-only" aria-live="polite" data-ed-live></div>' +
            '</div>');

        // The screen-reader step list is a region beside the canvas, not inside it: role="application"
        // keeps browse mode out of its content (U4). The editor appends listRegion to .ed-body.
        const listRegion = core.el('<section class="ed-sr-only ed-node-region" aria-label="' + esc(t('easydrag.ui.node_list')) + '"><header class="ed-outline-head" hidden><h3>' + esc(t('easydrag.ui.node_list')) + '</h3><button type="button" class="ed-icon-btn" data-ed-outline-close aria-label="' + esc(t('easydrag.ui.close')) + '">' + core.icon('x') + '</button></header><ul class="ed-node-list"></ul></section>');

        const grid = el.querySelector('.ed-grid');
        const world = el.querySelector('.ed-world');
        const nodesHost = el.querySelector('.ed-nodes');
        const wiresSvg = el.querySelector('.ed-wires');
        const emptyEl = el.querySelector('.ed-empty');

        // emptyMarkup is the empty flow's stage: a large "+" (the quick-add with the triggers), one tile per common trigger that
        // places it at once, and two quiet links. A block has no triggers of its own, so it keeps the "+" only.
        function emptyMarkup() {
            const tiles = ed.isBlock ? '' : QUICK_STARTS.map(type => {
                const info = ed.catalog.types.get(type);
                return info ? '<button type="button" class="ed-start-tile" data-ed-quick-start="' + esc(type) + '" data-cat="' + esc(core.catOf(info)) + '">' +
                    '<span class="ed-palette-tile">' + core.icon(info.icon) + '</span><span class="ed-start-name">' + esc(info.label) + '</span></button>' : '';
            }).join('');
            const link = (name, text) => '<button type="button" class="ed-start-link" data-ed-empty-link="' + name + '">' + esc(text) + '</button>';
            return '<div class="ed-empty" hidden><div class="ed-start">' +
                '<button type="button" class="ed-start-add" data-ed-empty-add><span class="ed-start-plus">' + core.icon('plus') + '</span><span>' + esc(t('easydrag.ui.empty_first_step')) + '</span></button>' +
                (tiles ? '<div class="ed-start-tiles" role="group" aria-label="' + esc(t('easydrag.ui.empty_title')) + '">' + tiles + '</div>' +
                    '<p class="ed-start-more">' + link('templates', t('easydrag.ui.empty_or_template')) +
                    (ED.authoring ? '<span aria-hidden="true">·</span>' + link('describe', t('easydrag.ui.authoring_title')) : '') + '</p>' : '') +
                '</div></div>';
        }
        const zoomValue = el.querySelector('.ed-zoom-value');
        const minimap = el.querySelector('.ed-minimap svg');
        const minimapWires = minimap.querySelector('.ed-minimap-wires');
        const minimapNodes = minimap.querySelector('.ed-minimap-nodes');
        const minimapView = minimap.querySelector('.ed-minimap-view');
        const listEl = listRegion.querySelector('.ed-node-list');
        const liveEl = el.querySelector('[data-ed-live]');

        // The port tip (U14) explains connecting until the first flow with a connection is seen on this
        // device or the tip is dismissed (PORT_TIP_KEY).
        const portTip = el.querySelector('[data-ed-port-tip]');
        portTip.hidden = true;
        let portTipSeen = !!core.storage.get(PORT_TIP_KEY, false);
        function syncPortTip() {
            const doc = ed.model.doc;
            if (doc.edges.length && !ed.runView && !portTipSeen) { portTipSeen = true; core.storage.set(PORT_TIP_KEY, true); }
            portTip.hidden = !!(ed.readonly || ed.runView || portTipSeen || doc.nodes.length < 2 || doc.edges.length);
        }

        // Every timeout the canvas starts is tracked, so dispose can clear the ones still pending.
        const timers = new Set();
        let animTimer = 0;
        let handMoves = 0;
        let miniDrag = null;
        const voice = core.announcer(liveEl);
        // The visible flow bounds and both SVG layers share the same lifetime. Panning
        // outside the flow changes the minimap scale, but never the graph geometry.
        let minimapKey = '';
        let minimapModel = null;
        let minimapBounds = null;
        let selectionTick = 0;
        let minimapMarks = -1;

        // forgetCaches drops what was cached for the current document (on a reset).
        function forgetCaches() {
            cards.forget();
            minimapModel = null;
            minimapKey = '';
            minimapMarks = -1;
        }

        function later(fn, ms) {
            const id = setTimeout(() => { timers.delete(id); fn(); }, ms);
            timers.add(id);
            return id;
        }

        function cancel(id) { clearTimeout(id); timers.delete(id); }

        const cards = ED.card.create(ed, { canvas: el, host: nodesHost, later });
        const viewFrame = core.frame(applyView);
        let drawnView = null;
        let canvasSize = null;
        const listUpdate = core.debounce(drawList, 400);

        function info(n) { return ed.model.info(n.type); }

        function outCount(n) { return ed.model.outputs(n).length; }

        function nodeRect(id) {
            const n = ed.model.node(id);
            return n ? G.nodeRect(n.position, outCount(n)) : null;
        }

        function size() {
            const rect = el.getBoundingClientRect();
            return { w: rect.width || 800, h: rect.height || 600, left: rect.left, top: rect.top };
        }

        function clientToWorld(clientX, clientY) {
            const s = size();
            return G.toWorld(ed.view, { x: clientX - s.left, y: clientY - s.top });
        }

        function applyView() {
            drawMinimap();
            const v = ed.view;
            if (v === drawnView) return;
            world.style.transform = 'translate(' + v.x + 'px,' + v.y + 'px) scale(' + v.zoom + ')';
            // Tile one extra step on each side so the grid can move as a single layer.
            const step = (v.zoom < 0.5 ? 48 : 24) * v.zoom;
            if (!drawnView || drawnView.zoom !== v.zoom) {
                grid.style.inset = -step + 'px';
                grid.style.backgroundSize = step + 'px ' + step + 'px';
                el.classList.toggle('is-zoomed-out', v.zoom < ZOOMED_OUT);
                zoomValue.textContent = Math.round(v.zoom * 100) + '%';
            }
            grid.style.transform = 'translate(' + (v.x % step) + 'px,' + (v.y % step) + 'px)';
            drawnView = v;
        }

        // setView coerces the view: an x or y that is not a finite number becomes 0 and clampZoom
        // maps a bad zoom to 1, so a corrupt stored viewport or a NaN cannot reach the transforms.
        function setView(view, opts) {
            const v = view && typeof view === 'object' ? view : {};
            ed.view = { x: Number.isFinite(v.x) ? v.x : 0, y: Number.isFinite(v.y) ? v.y : 0, zoom: G.clampZoom(v.zoom) };
            // peek marks a move by the person's own hand (drag, wheel, zoom, minimap).
            if (opts && opts.peek) { handMoves++; peek(); }
            el.classList.toggle('is-animating', !!(opts && opts.animate) && (ED.delight ? ED.delight.allow('view') : !matchMedia('(prefers-reduced-motion: reduce)').matches));
            if (opts && opts.animate) {
                cancel(animTimer);
                animTimer = later(() => el.classList.remove('is-animating'), 260);
            }
            viewFrame.request();
            ed.bus.emit('view', ed.view);
        }

        function allRects() { ed.renderStats.allRects++; return ed.groups ? ed.groups.rects() : ed.model.doc.nodes.map(n => G.nodeRect(n.position, outCount(n))); }

        // visibleArea is the part of the canvas that the run drawer (right) and a palette floating over
        // the canvas (left, narrow windows) leave free; with too little left, the whole canvas. The
        // drawer is measured by its width: it slides in with a transform, which a client rect follows.
        function visibleArea() {
            const s = size();
            const find = sel => (ed.root && typeof ed.root.querySelector === 'function' ? ed.root.querySelector(sel) : null);
            let left = 0;
            let right = 0;
            const drawer = find('.ed-drawer');
            if (drawer) right = clampCover(drawer.offsetWidth, s.w);
            const palette = find('.ed-palette:not(.is-collapsed)');
            if (palette && typeof getComputedStyle === 'function' && getComputedStyle(palette).position === 'absolute') {
                left = clampCover(palette.getBoundingClientRect().right - s.left, s.w);
            }
            const outline = find('.ed-node-region.is-outline');
            if (outline && typeof getComputedStyle === 'function' && getComputedStyle(outline).position === 'absolute') left = Math.max(left, clampCover(outline.getBoundingClientRect().right - s.left, s.w));
            // The floating run dock covers the bottom edge (easydrag-dock.js).
            const dock = find('.ed-dock');
            const under = dock && dock.offsetHeight && typeof getComputedStyle === 'function' && getComputedStyle(dock).position === 'absolute' ? dock.offsetHeight + 16 : 0;
            const h = Math.max(0, s.h - under) || s.h;
            if (s.w - left - right < 240) return { left: 0, w: s.w, h };
            return { left, w: s.w - left - right, h };
        }

        function clampCover(value, max) { return Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : 0; }

        // fit shows the whole flow in the free part of the canvas. opts.readable (the automatic fits:
        // opening a flow, the run view) never goes below READABLE_ZOOM: a flow that does not fit then
        // starts at its trigger, READABLE_PAD from the left edge, and is centred vertically when its
        // height fits, else on the trigger's row. An explicit Fit (Shift+1, the button) shows it all.
        function fit(opts) {
            const area = visibleArea();
            const box = G.bounds(allRects());
            const pad = area.w < 600 ? Math.min(36, Math.max(18, area.w * 0.06)) : 72;
            const v = G.fit(box, { w: area.w, h: area.h }, pad, 1);
            if (opts && opts.readable && box && v.zoom < READABLE_ZOOM) { setView(readable(box, area), opts); return; }
            setView({ x: v.x + area.left, y: v.y, zoom: v.zoom }, opts);
        }

        function readable(box, area) {
            const zoom = READABLE_ZOOM;
            const anchor = anchorRect() || box;
            const x = box.w * zoom <= area.w - 2 * READABLE_PAD
                ? area.left + (area.w - box.w * zoom) / 2 - box.x * zoom
                : area.left + READABLE_PAD - anchor.x * zoom;
            const y = box.h * zoom <= area.h - 2 * READABLE_PAD
                ? (area.h - box.h * zoom) / 2 - box.y * zoom
                : area.h / 2 - (anchor.y + anchor.h / 2) * zoom;
            return { x, y, zoom };
        }

        // anchorRect is the card of the leftmost enabled trigger, else of the leftmost step.
        function anchorRect() {
            const nodes = ed.model.doc.nodes;
            const triggers = nodes.filter(n => { const i = info(n); return i && i.trigger && !(n.settings && n.settings.disabled); });
            const pick = (triggers.length ? triggers : nodes).slice().sort((a, b) => a.position.x - b.position.x)[0];
            return pick ? ed.groups ? ed.groups.visualRect(pick.id) : G.nodeRect(pick.position, outCount(pick)) : null;
        }

        // center is the world point in the middle of the canvas and the zoom: stored that way, a view
        // suits any window size (setCenter places it again).
        function center() {
            const s = canvasSize || size();
            return { cx: (s.w / 2 - ed.view.x) / ed.view.zoom, cy: (s.h / 2 - ed.view.y) / ed.view.zoom, zoom: ed.view.zoom };
        }

        function setCenter(c, opts) {
            const s = size();
            const zoom = G.clampZoom(c && c.zoom);
            setView({ x: s.w / 2 - Number(c.cx) * zoom, y: s.h / 2 - Number(c.cy) * zoom, zoom }, opts);
        }

        // restoreView places a view stored by center() ({cx, cy, zoom}) and reports whether it shows a
        // step. The older form {x, y, zoom} (screen offsets of another window size) is not used: it
        // returns false and leaves the view, and the caller fits instead.
        function restoreView(stored) {
            if (!stored || typeof stored !== 'object' || !Number.isFinite(stored.cx) || !Number.isFinite(stored.cy)) return false;
            setCenter(stored);
            return anyNodeVisible();
        }

        // anyNodeVisible reports whether a card overlaps the free part of the canvas.
        function anyNodeVisible() {
            const a = visibleArea();
            const v = ed.view;
            return allRects().some(r => {
                const left = r.x * v.zoom + v.x;
                const top = r.y * v.zoom + v.y;
                return left + r.w * v.zoom > a.left && left < a.left + a.w && top + r.h * v.zoom > 0 && top < a.h;
            });
        }

        function zoomBy(factor, center) {
            const s = size();
            const point = center || { x: s.w / 2, y: s.h / 2 };
            setView(G.zoomAt(ed.view, ed.view.zoom * factor, point), { peek: true });
        }

        // centerOn puts a step in the middle of the free part of the canvas, at a readable zoom.
        function centerOn(id, opts) {
            if (ed.groups) ed.groups.expandFor(id);
            const rect = nodeRect(id);
            if (!rect) return;
            const zoom = Math.max(ed.view.zoom, READABLE_ZOOM);
            // With the result panel open the other cards in view matter too (and the dock).
            if (ed.results && ed.results.isOpen()) { reveal(rect, zoom, true); return; }
            const a = visibleArea();
            setView({ x: a.left + a.w / 2 - (rect.x + rect.w / 2) * zoom, y: a.h / 2 - (rect.y + rect.h / 2) * zoom, zoom }, opts);
        }

        // Panel changes move only an obscured selection, retaining the user's zoom and context.
        function ensureSelected() {
            if (ed.selection.size > 1 || ed.root.classList.contains('is-inspector')) return;
            // Without a selection the step the open result panel tells about stays in view.
            const id = ed.selection.size ? ed.selection.values().next().value : ed.focusStep && ed.focusStep();
            if (!id) return;
            const rect = ed.groups ? ed.groups.visualRect(id) : nodeRect(id);
            if (!rect) return;
            if (ed.results && ed.results.isOpen()) { if (!ed.results.held()) reveal(rect, ed.view.zoom); return; }
            const a = visibleArea(), v = ed.view, pad = 24;
            const left = rect.x * v.zoom + v.x, top = rect.y * v.zoom + v.y;
            const width = rect.w * v.zoom, height = rect.h * v.zoom;
            const dx = width > a.w - pad * 2 ? a.left + a.w / 2 - left - width / 2 : Math.max(a.left + pad - left, Math.min(0, a.left + a.w - pad - left - width));
            const dy = height > a.h - pad * 2 ? a.h / 2 - top - height / 2 : Math.max(pad - top, Math.min(0, a.h - pad - top - height));
            if (dx || dy) setView({ x: v.x + dx, y: v.y + dy, zoom: v.zoom });
        }

        // reveal pans (never zooms) for the open result panel: the chosen card into the horizontal view (to
        // its middle with centred), then vertically so that every card standing in that view lies between
        // the header and the run dock. Too tall for that, the cards beside the dock may reach the canvas's
        // foot; still too tall, the chosen card goes to the middle.
        function reveal(rect, zoom, centred) {
            const a = visibleArea(), v = ed.view, side = 24, head = 14, foot = 6;
            const sx = r => (r.x - rect.x) * zoom + rect.x * v.zoom + v.x;
            const sy = r => (r.y - rect.y) * zoom + rect.y * v.zoom + v.y;
            const left = sx(rect), width = rect.w * zoom;
            const dx = centred || width > a.w - side * 2 ? a.left + a.w / 2 - left - width / 2 : Math.max(a.left + side - left, Math.min(0, a.left + a.w - side - left - width));
            const inView = allRects().filter(r => { const mid = sx(r) + dx + r.w * zoom / 2; return mid > a.left && mid < a.left + a.w; }).concat(rect);
            const lowest = head - Math.min(...inView.map(sy));
            const highest = floor => Math.min(...inView.map(r => floor(r) - sy(r) - r.h * zoom));
            const dock = ed.root.querySelector && ed.root.querySelector('.ed-dock');
            const box = a.h < size().h && dock && dock.getBoundingClientRect ? dock.getBoundingClientRect() : null;
            const under = r => !!box && sx(r) + dx < box.right - size().left && sx(r) + dx + r.w * zoom > box.left - size().left;
            let most = highest(() => a.h - foot);
            if (lowest > most) most = highest(r => (under(r) ? a.h : size().h) - foot);
            const dy = lowest <= most ? Math.max(lowest, Math.min(most, 0)) : a.h / 2 - sy(rect) - rect.h * zoom / 2;
            const next = { x: (rect.x * v.zoom + v.x + dx) - rect.x * zoom, y: (rect.y * v.zoom + v.y + dy) - rect.y * zoom, zoom };
            if (Math.abs(next.x - v.x) < 1 && Math.abs(next.y - v.y) < 1 && zoom === v.zoom) return;
            setView(next, { animate: !ed.root.classList.contains('is-resizing-panel') });
        }

        function focusSelection() {
            const ids = new Set(ed.selection);
            if (!ids.size) { fit({ animate: true, readable: true }); return; }
            const add = (seed, edges, side) => {
                const seen = new Set(seed), stack = Array.from(seed);
                while (stack.length) edges(stack.pop()).forEach(e => { const id = e[side].node; if (!seen.has(id)) { seen.add(id); stack.push(id); ids.add(id); } });
            };
            add(ed.selection, id => ed.model.incoming(id), 'source');
            add(ed.selection, id => ed.model.outgoing(id), 'target');
            const a = visibleArea();
            const v = G.fit(G.bounds(Array.from(ids, id => ed.groups ? ed.groups.visualRect(id) : nodeRect(id)).filter(Boolean)), { w: a.w, h: a.h }, Math.min(48, Math.max(18, a.w * 0.06)), 1);
            setView({ x: v.x + a.left, y: v.y, zoom: v.zoom }, { animate: true });
        }

        function setOutline(open) {
            ed.outlineOpen = !!open;
            listRegion.classList.toggle('ed-sr-only', !open);
            listRegion.classList.toggle('is-outline', !!open);
            listRegion.querySelector('.ed-outline-head').hidden = !open;
            listEl.querySelectorAll('button').forEach(b => { b.tabIndex = open ? 0 : -1; });
            ed.bus.emit('outline', !!open);
        }

        // ── node cards ──────────────────────────────────────────────────────────

        // renderNodes redraws these cards. The open output ends are marked again when a card got new
        // markup or wires changed (wiring): a removed wire does not redraw the card it left.
        function renderNodes(ids, wiring) {
            const counts = cards.issueCounts();
            let rebuilt = false;
            (ids || []).forEach(id => {
                const n = ed.model.node(id);
                if (n) rebuilt = cards.render(n, counts) || rebuilt;
                else cards.remove(id);
            });
            if (rebuilt || wiring) markPorts();
            afterRender();
        }

        function markPorts() {
            cards.markPorts(new Set(ed.model.doc.edges.map(e => e.source.node + '\n' + e.source.port)));
        }

        function render() {
            const present = new Set(ed.model.doc.nodes.map(n => n.id));
            cards.ids().forEach(id => { if (!present.has(id)) cards.remove(id); });
            const counts = cards.issueCounts();
            ed.model.doc.nodes.forEach(n => cards.render(n, counts));
            markPorts();
            afterRender();
        }

        let tidyShape = '';
        function afterRender() {
            emptyEl.hidden = ed.model.doc.nodes.length > 0 || !!ed.runView || !!ed.readonly;
            viewFrame.request();
            listUpdate();
            syncPortTip();
            // Its look depends on these three only; asking the registry on every drag frame would cost.
            const shape = [!!ed.readonly, !!ed.runView, ed.model.doc.nodes.length > 1].join();
            if (shape !== tidyShape) { tidyShape = shape; syncTidy(); }
        }

        // The run painted last and how far its change log (ed.run.changes, runs.js) was followed. A new
        // run object, one without a log, or no run repaints every card's state; markup never changes here.
        let runShown = null;
        let runSeen = 0;
        function onRun() {
            const run = ed.run;
            const log = run && Array.isArray(run.changes) ? run.changes : null;
            const counts = cards.issueCounts();
            if (!run || run !== runShown || !log || runSeen > log.length) {
                runShown = run;
                runSeen = log ? log.length : 0;
                ed.model.doc.nodes.forEach(n => cards.paint(n, counts));
            } else {
                const ids = new Set(log.slice(runSeen));
                runSeen = log.length;
                ids.forEach(id => { const n = ed.model.node(id); if (n) cards.paint(n, counts); });
            }
            selectionTick++;
            viewFrame.request();
        }

        function onIssues() {
            const counts = cards.issueCounts();
            ed.model.doc.nodes.forEach(n => cards.paint(n, counts));
            selectionTick++;
            viewFrame.request();
        }

        // refreshSelection updates the card classes and the tools' tab stops.
        function refreshSelection() {
            // several selected cards: a toolbar of its own shows only on the one under the pointer
            el.classList.toggle('is-multi', ed.selection.size > 1);
            ed.model.doc.nodes.forEach(n => cards.refresh(n));
            listEl.querySelectorAll('[data-ed-focus-node]').forEach(button => button.setAttribute('aria-current', ed.selection.has(button.dataset.edFocusNode) ? 'step' : 'false'));
            selectionTick++;
            viewFrame.request();
        }

        // ── minimap ─────────────────────────────────────────────────────────────

        // The minimap shows while the person pans or zooms and stays MINI_HOLD_MS, and as long as the
        // pointer is on it or on the controls; is-whole hides it when the whole flow is in view anyway.
        // It is drawn all the time, so it is current the moment it appears.
        const miniBox = el.querySelector('.ed-minimap');
        let miniTimer = 0;
        let miniHeld = 0;
        function peek() {
            if (!miniBox.classList.contains('is-shown')) miniBox.classList.add('is-shown');
            cancel(miniTimer);
            if (!miniHeld && !miniDrag) miniTimer = later(() => miniBox.classList.remove('is-shown'), MINI_HOLD_MS);
        }
        [miniBox, el.querySelector('.ed-zoom')].forEach(host => {
            bag.listen(host, 'pointerenter', () => { miniHeld++; peek(); syncTidy(); });
            bag.listen(host, 'pointerleave', () => { miniHeld = Math.max(0, miniHeld - 1); peek(); });
        });

        // drawMinimap draws the node layer in world coordinates and places it with a transform, so a
        // pan or zoom only moves the layer and the view rectangle.
        function drawMinimap() {
            ed.renderStats.minimap++;
            const key = ed.model.version + ':' + (ed.groups ? ed.groups.version : 0);
            const rebuilt = minimapModel !== ed.model || key !== minimapKey;
            if (rebuilt) minimapBounds = G.bounds(allRects());
            const flow = minimapBounds;
            const s = canvasSize || size();
            const viewRect = { x: -ed.view.x / ed.view.zoom, y: -ed.view.y / ed.view.zoom, w: s.w / ed.view.zoom, h: s.h / ed.view.zoom };
            miniBox.classList.toggle('is-whole', !flow || (flow.x >= viewRect.x && flow.y >= viewRect.y && flow.x + flow.w <= viewRect.x + viewRect.w && flow.y + flow.h <= viewRect.y + viewRect.h));
            const box = flow ? G.bounds([flow, viewRect]) : viewRect;
            // 6 px of air inside the frame, so neither a card nor the view box runs into it
            const scale = Math.min((MINI_W - 12) / box.w, (MINI_H - 12) / box.h);
            const ox = (MINI_W - box.w * scale) / 2 - box.x * scale;
            const oy = (MINI_H - box.h * scale) / 2 - box.y * scale;
            if (minimap.dataset.scale !== String(scale)) {
                minimap.dataset.scale = scale;
                // Add only the missing part of the 2 px minimum. Half-pixel steps
                // keep the inherited stroke stable as the map scale drifts.
                const extra = Math.max(0, 2 - scale * G.NODE_H);
                minimapNodes.style.strokeWidth = Math.ceil(extra * 2) / 2 + 'px';
            }
            if (minimap.dataset.ox !== String(ox)) minimap.dataset.ox = ox;
            if (minimap.dataset.oy !== String(oy)) minimap.dataset.oy = oy;
            if (rebuilt) {
                minimapModel = ed.model;
                minimapKey = key;
                const byId = new Map(ed.model.doc.nodes.map(n => [n.id, n]));
                const wires = ed.model.doc.edges.map(e => {
                    if (ed.groups && !ed.groups.edgeVisible(e)) return '';
                    const src = byId.get(e.source && e.source.node);
                    const dst = byId.get(e.target && e.target.node);
                    if (!src || !dst) return '';
                    let a = { x: src.position.x + G.NODE_W, y: src.position.y + G.NODE_H / 2 }, b = { x: dst.position.x, y: dst.position.y + G.NODE_H / 2 };
                    if (ed.groups) { a = ed.groups.endpoint(src.id, 'out', a); b = ed.groups.endpoint(dst.id, 'in', b); }
                    return '<line class="ed-minimap-wire" x1="' + a.x.toFixed(1) + '" y1="' + a.y.toFixed(1) + '" x2="' + b.x.toFixed(1) + '" y2="' + b.y.toFixed(1) + '"></line>';
                }).join('');
                const rectsMarkup = ed.model.doc.nodes.map(n => {
                    if (ed.groups && ed.groups.hidden(n.id)) return '';
                    const rc = G.nodeRect(n.position, outCount(n));
                    const st = cards.statusOf(n.id);
                    return '<rect x="' + rc.x + '" y="' + rc.y + '" width="' + rc.w + '" height="' + rc.h +
                        '" rx="12" data-node-id="' + esc(n.id) + '" data-cat="' + esc(core.catOf(info(n))) + '"' +
                        (st ? ' data-status="' + esc(st) + '"' : '') +
                        (ed.selection.has(n.id) ? ' class="is-selected"' : '') + '></rect>';
                }).join('') + (ed.groups ? ed.groups.list().filter(group => ed.groups.collapsed.has(group.id)).map(group => { const rc = ed.groups.bounds(group); return '<rect x="' + rc.x + '" y="' + rc.y + '" width="' + rc.w + '" height="' + rc.h + '" rx="12" data-group-id="' + esc(group.id) + '" data-cat="logic"></rect>'; }).join('') : '');
                minimapWires.innerHTML = wires;
                minimapNodes.innerHTML = rectsMarkup;
            }
            // Selection and run status patch the rects already in the layer. A pan keeps the
            // same tick, so it only moves the matrix and the view rectangle below.
            if (rebuilt || minimapMarks !== selectionTick) {
                const rects = minimapNodes.querySelectorAll('rect');
                for (const rect of rects) {
                    const group = rect.dataset.groupId && ed.groups && ed.groups.group(rect.dataset.groupId), ids = group ? group.members : [rect.dataset.nodeId];
                    const statuses = ids.map(cards.statusOf), st = ['error', 'running', 'queued', 'success'].find(value => statuses.includes(value)) || '';
                    if ((rect.getAttribute('data-status') || '') !== st) {
                        if (st) rect.setAttribute('data-status', st);
                        else rect.removeAttribute('data-status');
                    }
                    const selected = ids.some(id => ed.selection.has(id));
                    if (rect.classList.contains('is-selected') !== selected) rect.classList.toggle('is-selected', selected);
                }
                minimapMarks = selectionTick;
            }
            const matrix = 'matrix(' + scale + ' 0 0 ' + scale + ' ' + ox.toFixed(1) + ' ' + oy.toFixed(1) + ')';
            if (minimapNodes.getAttribute('transform') !== matrix) {
                minimapWires.setAttribute('transform', matrix);
                minimapNodes.setAttribute('transform', matrix);
            }
            minimapView.setAttribute('x', (viewRect.x * scale + ox).toFixed(1));
            minimapView.setAttribute('y', (viewRect.y * scale + oy).toFixed(1));
            minimapView.setAttribute('width', (viewRect.w * scale).toFixed(1));
            minimapView.setAttribute('height', (viewRect.h * scale).toFixed(1));
        }

        function minimapToWorld(event) {
            const rect = minimap.getBoundingClientRect();
            const sx = (event.clientX - rect.left) / rect.width * MINI_W;
            const sy = (event.clientY - rect.top) / rect.height * MINI_H;
            const scale = Number(minimap.dataset.scale) || 1;
            return { x: (sx - Number(minimap.dataset.ox)) / scale, y: (sy - Number(minimap.dataset.oy)) / scale };
        }

        function panMinimap(event) {
            const p = minimapToWorld(event);
            const s = size();
            setView({ x: s.w / 2 - p.x * ed.view.zoom, y: s.h / 2 - p.y * ed.view.zoom, zoom: ed.view.zoom }, { peek: true });
        }

        bag.listen(minimap, 'pointerdown', (event) => {
            event.preventDefault();
            event.stopPropagation();
            if (miniDrag) miniDrag.detach();
            panMinimap(event);
            miniDrag = core.capturePointer(minimap, event, panMinimap, () => { miniDrag = null; peek(); });
        });
        bag.add(() => { if (miniDrag) miniDrag.detach(); });

        // ── auto-layout and multi-selection alignment ───────────────────────────

        // glide lets cards, wires and group frames travel from the places in from (id -> position) to
        // their new ones. The document already holds the new places: each frame borrows the positions in
        // between, draws, and puts the real ones back before anything else can read them. Reduced motion
        // shows the end at once.
        let gliding = null;
        function glide(from) {
            endGlide();
            if (!ED.delight || !ED.delight.allow('layout') || typeof requestAnimationFrame !== 'function') return;
            const moves = ed.model.doc.nodes.map(node => ({ node, from: from.get(node.id), to: node.position }))
                .filter(m => m.from && (m.from.x !== m.to.x || m.from.y !== m.to.y));
            if (!moves.length) return;
            const started = Date.now();
            const run = gliding = { moves, raf: 0, frames: 0, timer: later(endGlide, GLIDE_MS + 200) };
            const step = () => {
                if (gliding !== run) return;
                const k = Math.min(1, (Date.now() - started) / GLIDE_MS);
                if (k >= 1 || ++run.frames > 40) { endGlide(); return; }
                const eased = 1 - Math.pow(1 - k, 3);
                run.moves.forEach(m => { m.node.position = { x: m.from.x + (m.to.x - m.from.x) * eased, y: m.from.y + (m.to.y - m.from.y) * eased }; });
                drawGlide(run.moves);
                run.moves.forEach(m => { m.node.position = m.to; });
                run.raf = requestAnimationFrame(step);
            };
            step();
        }

        function drawGlide(moves) {
            moves.forEach(m => { const card = cards.get(m.node.id); if (card) card.style.transform = 'translate(' + m.node.position.x + 'px,' + m.node.position.y + 'px)'; });
            ed.bus.emit('glide-frame');
        }

        function endGlide() {
            const run = gliding;
            if (!run) return;
            gliding = null;
            cancel(run.timer);
            if (run.raf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(run.raf);
            drawGlide(run.moves);
        }
        // a press on the canvas takes over: everything is where it belongs before it is grabbed
        bag.listen(el, 'pointerdown', endGlide, true);
        bag.add(() => { gliding = null; });

        // autoLayout arranges steps into topological columns from left to right and sorts each
        // column by the vertical barycenter of its predecessors to reduce wire crossings.
        function autoLayout() {
            if (ed.readonly || ed.runView) return;
            const nodes = ed.model.doc.nodes;
            if (nodes.length < 2) return;
            const edges = ed.model.doc.edges;
            const rank = new Map();
            const preds = new Map();
            nodes.forEach(n => { rank.set(n.id, 0); preds.set(n.id, []); });
            edges.forEach(e => {
                const u = e.source && e.source.node;
                const v = e.target && e.target.node;
                if (u && v && u !== v && preds.has(v) && rank.has(u)) preds.get(v).push({ u, port: e.source.port });
            });
            const maxPass = Math.min(nodes.length, 64);
            for (let pass = 0; pass < maxPass; pass++) {
                let changed = false;
                edges.forEach(e => {
                    const u = e.source && e.source.node;
                    const v = e.target && e.target.node;
                    if (!rank.has(u) || !rank.has(v) || u === v) return;
                    const next = Math.min(maxPass, rank.get(u) + 1);
                    if (next > rank.get(v)) { rank.set(v, next); changed = true; }
                });
                if (!changed) break;
            }
            const layers = new Map();
            nodes.forEach(n => {
                const r = rank.get(n.id) || 0;
                if (!layers.has(r)) layers.set(r, []);
                layers.get(r).push(n);
            });
            const assignedY = new Map();
            const positions = {};
            let left = 80;
            const outputs = new Map(nodes.map(n => [n.id, ed.model.outputs(n)]));
            // Where a wire starts: the step's row, plus a fraction for the port, so that the step
            // behind the upper output ("Ja") comes to lie above the one behind the lower output.
            const startY = p => { const list = outputs.get(p.u) || []; return assignedY.get(p.u) + Math.max(0, list.indexOf(p.port)) / (list.length + 1); };
            const barycenter = n => { const list = (preds.get(n.id) || []).filter(p => assignedY.has(p.u)); return list.length ? list.reduce((s, p) => s + startY(p), 0) / list.length : n.position.y; };
            Array.from(layers.keys()).sort((a, b) => a - b).forEach(r => {
                const col = layers.get(r);
                col.sort((a, b) => barycenter(a) - barycenter(b) || a.position.y - b.position.y);
                let y = 80;
                col.forEach(n => {
                    const x = G.snap(left);
                    const sy = G.snap(y);
                    positions[n.id] = { x, y: sy };
                    assignedY.set(n.id, sy);
                    y = sy + G.nodeHeight(outCount(n)) + 48;
                });
                left += G.COL_PITCH + Math.max(0, ...col.map(n => ED.card.layoutRoom(t, n, ed.model.outputs(n))));
            });
            if (ed.groups) Object.keys(positions).forEach(id => { if (!ed.groups.movable([id]).length) delete positions[id]; });
            const from = new Map(nodes.map(n => [n.id, { x: n.position.x, y: n.position.y }]));
            ed.model.moveNodes(positions, 'auto-layout:' + Date.now());
            fit({ animate: true });
            glide(from);
        }

        function alignSelection(axis) {
            if (ed.readonly || ed.runView) return;
            const ids = ed.groups ? ed.groups.movable(ed.selection) : Array.from(ed.selection);
            if (ids.length < 2) return;
            const sel = ids.map(id => ed.model.node(id)).filter(Boolean);
            if (sel.length < 2) return;
            const positions = {};
            if (axis === 'horizontal') {
                const targetY = G.snap(sel.reduce((s, n) => s + n.position.y, 0) / sel.length);
                sel.forEach(n => { positions[n.id] = { x: n.position.x, y: targetY }; });
            } else {
                const targetX = G.snap(sel.reduce((s, n) => s + n.position.x, 0) / sel.length);
                sel.forEach(n => { positions[n.id] = { x: targetX, y: n.position.y }; });
            }
            ed.model.moveNodes(positions, 'align:' + axis + ':' + Date.now());
        }

        // ── accessible list and live region ─────────────────────────────────────

        // drawList fills the screen-reader list of steps. Its buttons are not tab stops: on the
        // keyboard the canvas is the one path (arrow keys move between steps and are announced);
        // the list serves a screen reader's browse mode.
        function drawList() {
            // One pass over nodes and edges: the labels each node leads to, in edge order.
            const byId = new Map(ed.model.doc.nodes.map(n => [n.id, n]));
            const leadsTo = new Map();
            ed.model.doc.edges.forEach(e => {
                const other = byId.get(e.target.node);
                if (!other) return;
                if (!leadsTo.has(e.source.node)) leadsTo.set(e.source.node, []);
                leadsTo.get(e.source.node).push(other.label || (info(other) && info(other).label) || other.type);
            });
            const nodeMarkup = n => {
                const targets = (leadsTo.get(n.id) || []).join(', ');
                const i = info(n);
                const name = n.label || (i && i.label) || n.type;
                return '<li><button type="button" class="ed-outline-step' + (n.settings && n.settings.disabled ? ' is-off' : '') + '" tabindex="' + (ed.outlineOpen ? '0' : '-1') + '" aria-current="' + (ed.selection.has(n.id) ? 'step' : 'false') + '" data-ed-focus-node="' + esc(n.id) + '" data-cat="' + esc(core.catOf(i)) + '" aria-label="' + esc(name + (targets ? ' → ' + targets : '')) + '">' +
                    '<span class="ed-tile' + (i && i.trigger ? ' is-trigger' : '') + '">' + core.icon(i ? i.icon : 'tool') + '</span>' +
                    '<span class="ed-outline-text"><span class="ed-outline-name">' + esc(name) + '</span>' + (targets ? '<span class="ed-outline-next">→ ' + esc(targets) + '</span>' : '') + '</span></button></li>';
            };
            listEl.innerHTML = (ed.groups ? ed.groups.list().map(group => '<li class="ed-outline-group"><button type="button" tabindex="' + (ed.outlineOpen ? '0' : '-1') + '" data-ed-outline-group="' + esc(group.id) + '"><strong>' + esc(group.title) + '</strong><small data-ed-outline-count="' + esc(group.id) + '">' + esc(ed.groups.countText(group)) + '</small></button><ul>' + group.members.map(id => byId.get(id)).filter(Boolean).map(nodeMarkup).join('') + '</ul></li>').join('') : '') + ed.model.doc.nodes.filter(node => !ed.groups || !ed.groups.memberOf(node.id)).map(nodeMarkup).join('');
        }

        // announce speaks text through the canvas's live region (core.announcer). ed.announce lets the
        // modules without a canvas (the palette, the inspector) speak too (core.say).
        function announce(text) { voice.announce(text); }
        ed.announce = announce;

        bag.listen(listEl, 'click', (event) => {
            const group = event.target.closest('[data-ed-outline-group]');
            if (group && ed.groups) { ed.groups.select(group.dataset.edOutlineGroup); ed.groups.open(group.dataset.edOutlineGroup); return; }
            const btn = event.target.closest('[data-ed-focus-node]');
            if (btn) ed.bus.emit('focus-node', btn.dataset.edFocusNode);
        });
        bag.listen(listRegion.querySelector('[data-ed-outline-close]'), 'click', () => { setOutline(false); el.focus({ preventScroll: true }); });

        // The tidy button follows the registry: off, with its reason, when there is nothing to arrange.
        const tidy = el.querySelector('[data-ed-canvas-cmd="auto-layout"]');
        function syncTidy() { if (ED.actions) ED.actions.paint(tidy, 'edit.auto_layout', { host: ed }, { name: true }); }
        bag.listen(tidy, 'focus', syncTidy);
        bag.listen(tidy, 'click', () => ED.actions.run('edit.auto_layout', { host: ed }));

        bag.listen(el.querySelector('.ed-zoom'), 'click', (event) => {
            const btn = event.target.closest('[data-ed-zoom]');
            if (!btn) return;
            const action = btn.dataset.edZoom;
            if (action === 'in') zoomBy(1.2);
            else if (action === 'out') zoomBy(1 / 1.2);
            else if (action === 'reset') { const s = size(); setView(G.zoomAt(ed.view, 1, { x: s.w / 2, y: s.h / 2 }), { animate: true, peek: true }); }
            else fit({ animate: true });
        });

        bag.listen(el.querySelector('[data-ed-empty-add]'), 'click', () => {
            const s = size();
            ed.bus.emit('quick-add', { x: s.left + s.w / 2, y: s.top + s.h / 2, filter: 'trigger' });
        });
        // A quick start places its trigger in the middle of the free canvas and opens it.
        bag.listen(emptyEl, 'click', (event) => {
            const tile = event.target.closest('[data-ed-quick-start]');
            if (!tile) return;
            const mid = center();
            const id = ED.palette.place(ed, tile.dataset.edQuickStart, { x: mid.cx - G.NODE_W / 2, y: mid.cy - G.NODE_H / 2 });
            if (!id) return;
            centerOn(id, { animate: true });
            ed.bus.emit('open-detail', { nodeId: id });
        });

        bag.listen(portTip.querySelector('[data-ed-port-tip-close]'), 'click', () => {
            portTipSeen = true;
            core.storage.set(PORT_TIP_KEY, true);
            portTip.hidden = true;
            el.focus({ preventScroll: true });
        });

        bag.add(ed.bus.on('model', change => {
            endGlide();
            if (change.kind === 'reset') forgetCaches();
            // A node that comes, goes or gets a new key or label can change the summaries of other cards:
            // check them all (signatures keep the markup of the unaffected ones).
            if (change.kind === 'reset' || change.kind === 'undo' || change.kind === 'redo' || change.meta || cards.relabelled(change.nodes)) render();
            else renderNodes(change.nodes.concat(affectedByEdges(change.edges)), change.structural);
        }));
        bag.add(ed.bus.on('selection', refreshSelection));
        bag.add(ed.bus.on('group-view', () => { selectionTick++; viewFrame.request(); }));
        bag.add(ed.bus.on('run', onRun));
        bag.add(ed.bus.on('issues', onIssues));

        function affectedByEdges(edgeIds) {
            const ids = new Set();
            (edgeIds || []).forEach(id => {
                const e = ed.model.edge(id);
                if (e) { ids.add(e.source.node); ids.add(e.target.node); }
            });
            return Array.from(ids);
        }

        // The ring round the canvas is for the keyboard: it shows while a key was the last input, never
        // after a press or when the app puts the focus here by itself.
        // On the window, not the document: outside-click handlers count the document's own listeners.
        // (A test page without a real window has nothing to listen to.)
        if (typeof window.addEventListener === 'function') {
            bag.listen(window, 'keydown', event => { if (!['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) el.classList.add('is-keys'); }, true);
            bag.listen(window, 'pointerdown', () => el.classList.remove('is-keys'), true);
        }

        // Only hit testing needs a fresh screen origin. Pans and stored centres use
        // the size of the canvas, which the observer tracks independently of the view.
        const resize = new ResizeObserver(entries => {
            const rect = entries?.[0]?.contentRect;
            canvasSize = rect && rect.width && rect.height ? { w: rect.width, h: rect.height } : null;
            viewFrame.request();
        });
        resize.observe(el);
        bag.add(() => resize.disconnect());
        bag.add(() => {
            viewFrame.cancel();
            listUpdate.cancel();
            voice.cancel();
            timers.forEach(id => clearTimeout(id));
            timers.clear();
        });

        return {
            el, world, wiresSvg, nodesHost, listRegion,
            render, renderNodes, setView, peek, fit, zoomBy, centerOn, center, setCenter, restoreView, anyNodeVisible, size, clientToWorld, nodeRect, announce, ensureSelected, focusSelection, setOutline,
            autoLayout, alignSelection, visibleArea, hand: () => handMoves,
            nodeEl: id => cards.get(id),
            dispose() { bag.dispose(); listRegion.remove(); }
        };
    }

    ED.canvas = { create, portLabel, clip };
})();

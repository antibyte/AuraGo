// EasyDrag wires: one SVG layer under the cards, hover actions (insert, delete), path
// highlight, item-count pills after runs, flow animation and the connection preview.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};
    const SVG = 'http://www.w3.org/2000/svg';
    const PILL_H = 20;
    // PULSE_MS is how long the light takes along a wire when its data arrives (the CSS animation is 720ms).
    const PULSE_MS = 760;
    // PILL_SPOTS are the shares of the free part a pill tries, from the middle outwards.
    const PILL_SPOTS = [0.5, 0.55, 0.45, 0.6, 0.4, 0.65, 0.35, 0.7, 0.3, 0.75, 0.25, 0.8, 0.2];

    function create(ed, canvas) {
        const core = ED.core;
        const G = ED.geometry;
        const { t, esc } = ed;
        const bag = core.bag();
        const layer = canvas.wiresSvg.querySelector('.ed-wires-layer');
        const pills = canvas.wiresSvg.querySelector('.ed-wires-pills');
        const previewPath = canvas.wiresSvg.querySelector('.ed-wire-preview');
        const groups = new Map();
        const pillEls = new Map(); // edge id -> its run pill: { g, count, full, bare }
        const timers = new Set();
        let hoverEdge = null;
        let hideTimer = 0;
        // pinned: a tapped wire keeps its actions open until the next press elsewhere (a finger has no hover).
        let pinned = false;
        let tappedAt = -1000; // when the last tap on a wire opened the actions
        let pathNode = null;
        let pathSet = new Set();
        // highlight's path is valid for this model and version (a run view brings its own model).
        let pathModel = null;
        let pathVersion = -1;
        let markedEdge = null;
        let dropTarget = null;

        const actions = core.el('<div class="ed-wire-actions" hidden>' +
            '<button type="button" class="ed-wire-btn" data-ed-wire="insert" title="' + esc(t('easydrag.ui.wire_insert')) + '" aria-label="' + esc(t('easydrag.ui.wire_insert')) + '">' + core.icon('plus') + '</button>' +
            '<button type="button" class="ed-wire-btn ed-wire-btn--danger" data-ed-wire="delete" title="' + esc(t('easydrag.ui.wire_delete')) + '" aria-label="' + esc(t('easydrag.ui.wire_delete')) + '">' + core.icon('trash') + '</button></div>');
        canvas.world.appendChild(actions);

        // nodeMap is an id -> node Map for passes over every wire (one lookup each instead of a scan).
        function nodeMap() { return new Map(ed.model.doc.nodes.map(n => [n.id, n])); }

        function ends(e, byId) {
            if (ed.groups && !ed.groups.edgeVisible(e)) return null;
            const src = byId ? byId.get(e.source.node) : ed.model.node(e.source.node);
            const dst = byId ? byId.get(e.target.node) : ed.model.node(e.target.node);
            if (!src || !dst) return null;
            const outs = ed.model.outputs(src);
            const ins = ed.model.inputs(dst);
            const idx = outs.indexOf(e.source.port);
            const inIdx = Math.max(0, ins.indexOf(e.target.port));
            const point = (id, side, fallback) => ed.groups ? ed.groups.endpoint(id, side, fallback) : fallback;
            const b = point(dst.id, 'in', G.portPoint(dst.position, 'in', inIdx, ed.model.outputs(dst).length, ins.length));
            // An output the node type does not have is drawn under the card, so the
            // edge can be selected and deleted. portPoint would sit on the only real
            // output when the step has one. A missing step is still not drawn.
            // New connections and paste still refuse that port on their own.
            if (idx < 0) {
                return {
                    a: point(src.id, 'out', { x: src.position.x + G.NODE_W, y: src.position.y + G.nodeHeight(outs.length) + 8 }),
                    b, src, dst, broken: true
                };
            }
            // Wires leave a labelled output level until they are past its label (geometry's lead).
            const from = G.portPoint(src.position, 'out', idx, outs.length);
            from.lead = stubOf(src);
            return { a: point(src.id, 'out', from), b, src, dst };
        }

        function edgeState(e) {
            const run = ed.run && ed.run.edges && ed.run.edges.get(e.id);
            return run ? run.state : '';
        }

        function drawEdge(e, byId) {
            if (ed.renderStats) ed.renderStats.wires++;
            const geo = ends(e, byId);
            let g = groups.get(e.id);
            const pill = pillEls.get(e.id);
            if (!geo) {
                if (g) { g.remove(); groups.delete(e.id); }
                if (pill) { pill.g.remove(); pillEls.delete(e.id); }
                return;
            }
            const created = !g;
            if (created) {
                g = document.createElementNS(SVG, 'g');
                g.setAttribute('class', 'ed-edge');
                g.dataset.edgeId = e.id;
                // hit first and line last: drawEdge reaches them as firstChild and lastChild.
                ['ed-wire-hit', 'ed-wire-head', 'ed-wire'].forEach(name => {
                    const path = document.createElementNS(SVG, 'path');
                    path.setAttribute('class', name);
                    g.appendChild(path);
                });
                layer.appendChild(g);
                groups.set(e.id, g);
            }
            const d = G.wirePath(geo.a, geo.b);
            g.firstChild.setAttribute('d', d);
            g.lastChild.setAttribute('d', d);
            // A small chevron ends the wire at the input port; a wire always enters it from the left.
            g.querySelector('.ed-wire-head').setAttribute('d', 'M' + (geo.b.x - 11) + ' ' + (geo.b.y - 4.5) + 'L' + (geo.b.x - 5) + ' ' + geo.b.y + 'L' + (geo.b.x - 11) + ' ' + (geo.b.y + 4.5));
            const state = edgeState(e);
            g.dataset.state = state;
            const cls = ['ed-edge'];
            if (state) cls.push('is-' + state);
            if (geo.broken) cls.push('is-broken');
            if (e.source.port === 'error') cls.push('is-error-port');
            if (geo.src.settings.disabled || geo.dst.settings.disabled) cls.push('is-disabled');
            if (ed.selectedEdge === e.id) { cls.push('is-selected'); markedEdge = e.id; }
            if (dropTarget === e.id) cls.push('is-drop-target');
            if (pathNode && pathSet.has(e.source.node) && pathSet.has(e.target.node)) cls.push('is-path');
            g.setAttribute('class', cls.join(' '));
            // a new idle wire goes under the wires already drawn above it
            if (created && rankOf(g) === 0 && layer.firstChild !== g) layer.insertBefore(g, layer.firstChild);
            stack(g);
            if (pill) {
                pill.g.setAttribute('class', 'ed-pill' + (state ? ' is-' + state : '') + (hoverEdge === e.id && !actions.hidden ? ' is-under' : ''));
                placePill(pill, e, geo);
            }
        }

        // stack keeps the drawing order: idle wires below, wires that carry data above them, the hovered,
        // selected and drop-target ones on top. A wire moves only when its rank changes, so a press on
        // the hovered wire keeps its element in place for the click.
        const RANKS = [null, ['is-delivered', 'is-flowing'], ['is-hover', 'is-selected', 'is-drop-target', 'is-path']];
        const rankOf = g => (RANKS[2].some(c => g.classList.contains(c)) ? 2 : RANKS[1].some(c => g.classList.contains(c)) ? 1 : 0);
        function stack(g) {
            const rank = rankOf(g);
            if (Number(g.dataset.rank || 0) === rank) return;
            g.dataset.rank = rank;
            const above = Array.from(layer.children).find(other => other !== g && Number(other.dataset.rank || 0) > rank);
            if (above) layer.insertBefore(g, above);
            else layer.appendChild(g);
        }

        // render redraws every wire and rebuilds the run pills (after a run or a structural change).
        function render() {
            const byId = nodeMap();
            const present = new Set(ed.model.doc.edges.map(e => e.id));
            Array.from(groups.keys()).forEach(id => { if (!present.has(id)) { groups.get(id).remove(); groups.delete(id); } });
            buildPills();
            ed.model.doc.edges.forEach(e => drawEdge(e, byId));
            if (hoverEdge && !present.has(hoverEdge)) hideActions(true);
        }

        // renderFor redraws the wires of moved or edited nodes; their pills only move.
        function renderFor(nodeIds) {
            if (ed.renderStats) ed.renderStats.wireScans++;
            const set = new Set(nodeIds || []);
            const byId = nodeMap();
            ed.model.doc.edges.forEach(e => { if (set.has(e.source.node) || set.has(e.target.node)) drawEdge(e, byId); });
            if (hoverEdge) placeActions(hoverEdge);
        }

        // syncPill makes, updates or removes the item-count pill of one wire from the current run;
        // drawEdge places it.
        function syncPill(e) {
            const info = ed.run && ed.run.edges ? ed.run.edges.get(e.id) : null;
            const count = info && info.count ? Number(info.count) : 0;
            const old = pillEls.get(e.id);
            if (old && old.count === count) return;
            if (old) { old.g.remove(); pillEls.delete(e.id); }
            if (!count) { markCounts(); return; }
            const g = document.createElementNS(SVG, 'g');
            g.setAttribute('class', 'ed-pill');
            const full = ED.format.plural(t, 'easydrag.ui.run_items', count);
            g.innerHTML = '<title>' + esc(full) + '</title><rect height="' + PILL_H + '" rx="' + (PILL_H / 2) + '"></rect><text y="14" text-anchor="middle">' + esc(full) + '</text>';
            pills.appendChild(g);
            pillEls.set(e.id, { g, count, full, bare: String(count) });
            markCounts();
        }

        // While wires carry counts, a card's "+" shows at its open outputs only: on a wire it would lie
        // on the count, and the wire has its own "+" under the pointer.
        function markCounts() { canvas.el.classList.toggle('has-counts', pillEls.size > 0); }

        // pillWidth writes text into the pill and returns the width it needs: measured where the
        // browser can, else estimated from the characters (CJK ones are wide).
        function pillWidth(pill, text) {
            const label = pill.g.querySelector('text');
            label.textContent = text;
            const measured = typeof label.getComputedTextLength === 'function' ? label.getComputedTextLength() : 0;
            const estimate = Array.from(text).reduce((sum, ch) => sum + (ch.charCodeAt(0) > 0x2e7f ? 12 : 7), 0);
            return Math.max(PILL_H, Math.ceil(measured || estimate) + 14);
        }

        // buildPills makes one pill per wire with a count in the current run (after a structural change
        // or a new run).
        function buildPills() {
            pills.innerHTML = '';
            pillEls.clear();
            markCounts();
            if (!ed.run || !ed.run.edges) return;
            ed.model.doc.edges.forEach(syncPill);
        }

        // onRun repaints the wires of the steps a run event touched (ed.run.changes, runs.js); a new run
        // object, one without a log, or no run redraws them all (F6).
        let runShown = null;
        let runSeen = 0;
        function onRun() {
            const run = ed.run;
            const log = run && Array.isArray(run.changes) ? run.changes : null;
            if (!run || run !== runShown || !log || runSeen > log.length) {
                runShown = run;
                runSeen = log ? log.length : 0;
                render();
                return;
            }
            const ids = new Set(log.slice(runSeen));
            runSeen = log.length;
            const done = new Set();
            ids.forEach(id => ed.model.incoming(id).concat(ed.model.outgoing(id)).forEach(e => {
                if (done.has(e.id)) return;
                done.add(e.id);
                const g = groups.get(e.id);
                const was = g ? g.dataset.state || '' : '';
                syncPill(e);
                drawEdge(e);
                const now = edgeState(e);
                if ((now === 'flowing' && was !== 'flowing') || (now === 'delivered' && was !== 'flowing' && was !== 'delivered')) pulse(e.id);
            }));
        }

        // stubOf is the width of the labels beside the source card of a wire.
        function stubOf(src) { return ED.card.stubWidth(ED.card.portLabels(t, src, ed.model.outputs(src))); }

        // obstacles are what a pill must not lie under: every card, and the source card's port labels
        // (they are cards' layer, above the wires).
        function obstacles(geo, stub) {
            const list = ed.model.doc.nodes.filter(n => !(ed.groups && ed.groups.hidden(n.id))).map(n => {
                const rect = G.nodeRect(n.position, ed.model.outputs(n).length);
                return { x: rect.x - 4, y: rect.y, w: rect.w + 8, h: rect.h };
            });
            if (stub && !geo.broken) {
                const outs = ed.model.outputs(geo.src);
                outs.forEach((port, i) => {
                    const p = G.portPoint(geo.src.position, 'out', i, outs.length);
                    list.push({ x: p.x + 7, y: p.y - 16, w: stub, h: 14 });
                    // an output without a wire shows its "+" after the label
                    if (!ed.model.doc.edges.some(e => e.source.node === geo.src.id && e.source.port === port)) list.push({ x: p.x + stub - 6, y: p.y - 13, w: 30, h: 26 });
                });
            }
            return list;
        }

        // pillSpot picks where the pill of a wire stands and what it says. It keeps the full words
        // ("5 Einträge") wherever a free spot on the wire takes them, trying the middle of the part
        // beside the source labels first; only cards standing closer than that leave the bare number.
        function pillSpot(pill, geo) {
            const stub = stubOf(geo.src);
            const start = geo.a.x + 7 + stub;
            const spot = share => (geo.b.x < geo.a.x ? G.bezierPoint(geo.a, geo.b, share) : G.wirePointAtX(geo.a, geo.b, start + (geo.b.x - 4 - start) * share));
            const blocked = obstacles(geo, stub);
            for (const bare of [false, true]) {
                const width = pillWidth(pill, bare ? pill.bare : pill.full);
                for (const share of PILL_SPOTS) {
                    const p = spot(share);
                    const box = { x: p.x - width / 2, y: p.y - PILL_H / 2, w: width, h: PILL_H };
                    if (!blocked.some(rect => G.intersects(box, rect))) return { p, width, bare };
                }
            }
            // No free spot at all: beside a column of labelled outputs the number rides just above its
            // wire, clear of the "+" of the output below.
            const last = spot(0.5);
            return { p: stub ? { x: last.x, y: last.y - 8 } : last, width: pillWidth(pill, pill.bare), bare: true };
        }

        function placePill(pill, e, geo) {
            const { p, width, bare } = pillSpot(pill, geo);
            pill.g.classList.toggle('is-bare', bare);
            const rect = pill.g.querySelector('rect');
            rect.setAttribute('width', width);
            pill.g.querySelector('text').setAttribute('x', width / 2);
            pill.g.setAttribute('transform', 'translate(' + (p.x - width / 2).toFixed(1) + ',' + (p.y - PILL_H / 2).toFixed(1) + ')');
            pill.at = p;
        }

        // pulse sends one light along a wire whose data just arrived, when motion is wanted.
        function pulse(edgeId) {
            const g = groups.get(edgeId);
            if (!g || !ED.delight || !ED.delight.allow('run')) return;
            const light = document.createElementNS(SVG, 'path');
            light.setAttribute('class', 'ed-wire-pulse');
            light.setAttribute('pathLength', '100');
            light.setAttribute('d', g.lastChild.getAttribute('d'));
            g.insertBefore(light, g.lastChild);
            const timer = setTimeout(() => { timers.delete(timer); light.remove(); }, PULSE_MS);
            timers.add(timer);
        }

        // ── hover actions ───────────────────────────────────────────────────────

        function placeActions(edgeId) {
            const e = ed.model.edge(edgeId);
            const geo = e && ends(e);
            if (!geo) { hideActions(true); return; }
            const pill = pillEls.get(edgeId);
            const mid = (pill && pill.at) || G.wireMidpoint(geo.a, geo.b);
            actions.style.transform = 'translate(' + mid.x + 'px,' + mid.y + 'px) scale(' + (1 / Math.max(ed.view.zoom, 0.6)) + ') translate(-50%,-50%)';
        }

        function showActions(edgeId) {
            if (ed.readonly || ed.runView) return;
            clearTimeout(hideTimer);
            hoverEdge = edgeId;
            ed.hoverEdge = edgeId;
            placeActions(edgeId);
            actions.hidden = false;
            groups.forEach((g, id) => { g.classList.toggle('is-hover', id === edgeId); stack(g); });
            pillEls.forEach((pill, id) => pill.g.classList.toggle('is-under', id === edgeId));
        }

        function hideActions(now) {
            clearTimeout(hideTimer);
            const hide = () => {
                actions.hidden = true;
                pinned = false;
                hoverEdge = null;
                ed.hoverEdge = null;
                groups.forEach(g => { g.classList.remove('is-hover'); stack(g); });
                pillEls.forEach(pill => pill.g.classList.remove('is-under'));
            };
            if (now) hide(); else hideTimer = setTimeout(hide, 220);
        }

        bag.listen(layer, 'pointerover', (event) => {
            // A finger has no hover: its tap (tapEdge) opens the actions, and they must not appear under it first.
            if (pinned || event.pointerType === 'touch') return;
            const g = event.target.closest('.ed-edge');
            if (g && !ed.dragging) showActions(g.dataset.edgeId);
        });
        bag.listen(layer, 'pointerout', (event) => {
            if (pinned) return;
            if (!event.relatedTarget || !event.relatedTarget.closest || !event.relatedTarget.closest('.ed-wire-actions, .ed-edge')) hideActions(false);
        });
        bag.listen(actions, 'pointerenter', () => clearTimeout(hideTimer));
        bag.listen(actions, 'pointerleave', () => { if (!pinned) hideActions(false); });
        bag.listen(actions, 'pointerdown', event => event.stopPropagation());
        // A press anywhere else on the canvas puts a pinned wire's actions away (a press on a wire
        // pins it again when the tap ends).
        bag.listen(canvas.el, 'pointerdown', (event) => {
            if (pinned && !event.target.closest('.ed-wire-actions')) hideActions(true);
        }, true);
        bag.listen(actions, 'click', (event) => {
            // The actions open at the end of a tap, under the finger: the click that ends that tap is not a press on a button.
            if (Date.now() - tappedAt < 350) return;
            if (ed.readonly || ed.runView) { hideActions(true); return; }
            const btn = event.target.closest('[data-ed-wire]');
            if (!btn || !hoverEdge) return;
            const edgeId = hoverEdge;
            if (btn.dataset.edWire === 'delete') {
                core.removeConnection(ed, edgeId);
                hideActions(true);
                return;
            }
            if (ed.groups) { const edge = ed.model.edge(edgeId); if (edge) { ed.groups.expandFor(edge.source.node); ed.groups.expandFor(edge.target.node); } }
            ED.palette.requestInsert(ed, edgeId, btn);
            hideActions(true);
        });
        function selectEdge(edgeId) {
            ed.selectedEdge = edgeId;
            ed.selection.clear();
            ed.bus.emit('selection', ed.selection); // marks the wire through markSelected
        }

        // tapEdge is a finger's tap on a wire (easydrag-interact.js): the wire is selected and its actions stay
        // open, so Insert and Delete can be tapped.
        function tapEdge(edgeId) {
            if (!ed.model.edge(edgeId)) return;
            selectEdge(edgeId);
            showActions(edgeId);
            pinned = !actions.hidden;
            tappedAt = Date.now();
        }

        bag.listen(layer, 'click', (event) => {
            const g = event.target.closest('.ed-edge');
            if (!g) return;
            event.stopPropagation();
            selectEdge(g.dataset.edgeId);
        });

        // markSelected moves the is-selected class to ed.selectedEdge without redrawing any wire.
        function markSelected() {
            const next = ed.selectedEdge || null;
            const prev = markedEdge && markedEdge !== next ? groups.get(markedEdge) : null;
            if (prev) { prev.classList.remove('is-selected'); stack(prev); }
            const g = next && groups.get(next);
            if (g) { g.classList.add('is-selected'); stack(g); }
            markedEdge = next;
        }

        // highlight marks the whole path through a node (ancestors and descendants). The same node in
        // an unchanged document needs no redraw (hovering fires it for every element of a card).
        function highlight(nodeId) {
            const next = nodeId || null;
            // Entering empty canvas to pan has no path to clear, even after an edit.
            if (next === pathNode && (!next || (pathModel === ed.model && pathVersion === ed.model.version))) return;
            pathNode = next;
            pathModel = ed.model;
            pathVersion = ed.model.version;
            pathSet = new Set();
            if (pathNode && ed.model.node(pathNode)) {
                pathSet = new Set([pathNode, ...ed.model.upstream(pathNode), ...ed.model.downstream(pathNode)]);
            }
            canvas.el.classList.toggle('has-path', !!pathNode);
            const byId = nodeMap();
            ed.model.doc.edges.forEach(e => drawEdge(e, byId));
        }

        // markDropTarget marks the wire a dragged card would be inserted into (null clears it). It looks
        // the wire up by id in groups: edge ids come from documents and never go into a selector.
        function markDropTarget(edgeId) {
            const next = edgeId || null;
            if (next === dropTarget) return;
            const prev = dropTarget && groups.get(dropTarget);
            if (prev) { prev.classList.remove('is-drop-target'); stack(prev); }
            dropTarget = next;
            const g = next && groups.get(next);
            if (g) { g.classList.add('is-drop-target'); stack(g); }
        }

        // preview draws the wire that follows the pointer while connecting.
        function preview(a, b, state) {
            // SVG elements do not reflect the HTML hidden property.
            previewPath.toggleAttribute('hidden', !a || !b);
            if (!a || !b) return;
            previewPath.setAttribute('d', G.previewPath(a, b));
            previewPath.setAttribute('class', 'ed-wire-preview' + (state ? ' is-' + state : ''));
        }

        bag.add(ed.bus.on('model', change => {
            if (change.kind === 'reset') { pathModel = null; pathVersion = -1; hideActions(true); }
            if (change.structural || change.kind !== 'change' || change.meta) render();
            else renderFor(change.nodes);
        }));
        bag.add(ed.bus.on('run', onRun));
        bag.add(ed.bus.on('group-view', () => { hideActions(true); render(); }));
        bag.add(ed.bus.on('selection', () => {
            if (ed.selection.size) { ed.selectedEdge = null; }
            if (pinned && ed.selectedEdge !== hoverEdge) hideActions(true);
            markSelected();
        }));
        bag.add(ed.bus.on('view', () => { if (hoverEdge) placeActions(hoverEdge); }));

        // an auto layout in motion: draw between the places (canvas.glide)
        bag.add(ed.bus.on('glide-frame', () => render()));

        return {
            render, renderFor, highlight, preview, markDropTarget, ends, tapEdge,
            hideActions: () => hideActions(true),
            dispose() { clearTimeout(hideTimer); timers.forEach(clearTimeout); timers.clear(); bag.dispose(); actions.remove(); }
        };
    }

    ED.wires = { create };
})();

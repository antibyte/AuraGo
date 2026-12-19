/* Docker Manager map: the Map section (host level: published ports, stacks and single containers, shared networks; stack level: ports, services by
   dependency depth, volumes and binds) and the "Map" tab of the stack pane. A classic script (window.DockerManagerMap) with no DOM work at load.
   The graph and the layout are pure (docker-manager-topology.js). This file draws them: HTML buttons as nodes over one SVG for the edges, inside a stage
   that pans and zooms. create(deps) gets the deps of docker-manager.js ("sections" there) and returns the section object
   {id, html, patch, live, loads, action, key, dispose} plus mount(el, {hostId, stack, name, key}) -> {update(opts), dispose()}, which panes.js calls for
   the stack pane tab (the same picture, locked to one stack). Structure is written only when it changed; live numbers (CPU meters) are patched in place. */
(function () {
    'use strict';

    const K_MIN = 0.1, K_MAX = 2.5, FIT_FLOOR = 0.2, FIT_MARGIN = 20, READ_MARGIN = 16, READ_K = 0.9, MAX_LOADS = 50, NARROW = 560, MINI_W = 150, MINI_H = 100, INLINE_CHIPS = 3;
    const KIND_GLYPH = { stack: 'stacks', single: 'box', service: 'box', network: 'networks', volume: 'volumes', bind: 'folder', fold: 'containers', port: 'link' };
    const KIND_LABEL = { stack: 'map_legend_stack', single: 'map_legend_container', service: 'map_kind_service', network: 'map_legend_network', volume: 'map_legend_volume', bind: 'map_legend_bind', fold: 'map_legend_container', port: 'map_legend_port' };
    const HOST_LEGEND = ['port', 'stack', 'single', 'network'], STACK_LEGEND = ['port', 'service', 'volume', 'bind', 'network'];
    let counter = 0;

    function makeView(deps, cfg) {
        const { t, esc, views, model, state, store } = deps;
        const T = deps.topology || window.DockerManagerTopology, sm = deps.stackModel || window.DockerManagerStackModel;
        const insight = deps.insight || window.DockerManagerInsight;
        const glyph = views.glyph, locked = !!cfg.locked, uid = (deps.uid || 'dm') + '-mp' + (++counter);
        const c = {
            host: null, stackName: '', graph: null, lay: null, sig: '', refs: null, orient: 'h', width: 0, query: '', ctx: null, mode: '', stateKey: '',
            view: { k: 1, x: 0, y: 0, user: false }, needFit: true, nodeEls: new Map(), edgeEls: new Map(), meters: new Map(), keyIndex: new Map(), lit: { nodes: new Set(), edges: new Set() },
            pinned: '', hover: '', focus: '', active: '', returnFocus: '', suppress: false, selected: '', conn: new Map(), ids: [], size: { w: 0, h: 0 }
        };
        const lifetime = new AbortController(), signal = lifetime.signal;
        let frame = null, el = null, observer = null, fitFrame = 0, statFrame = 0, unsubscribe = null, disposed = false;
        let barEl, crumbsEl, toolsEl, viewEl, stageEl, svgEl, nodesEl, stateEl, noticeEl, legendEl, loadsEl, liveEl, miniEl, miniNodesEl, miniViewEl;

        // ---- frame --------------------------------------------------------------------------------------------------

        function build(root) {
            el = root;
            const helpId = uid + '-help';
            root.innerHTML = '<div class="dm-mp" data-locked="' + (locked ? '1' : '0') + '">'
                + '<div class="dm-mp-bar"><nav class="dm-mp-crumbs" aria-label="' + esc(t('map_path')) + '"></nav><div class="dm-mp-tools" role="group" aria-label="' + esc(t('nav_map')) + '">'
                + '<button type="button" class="dm-mp-tool is-text" data-mp-act="open-stack" hidden>' + glyph('stacks') + '<span>' + esc(t('map_open_stack')) + '</span></button>'
                + '<button type="button" class="dm-mp-tool" data-mp-act="zoom-out" aria-label="' + esc(t('map_zoom_out')) + '" data-tip="' + esc(t('map_zoom_out')) + '">' + glyph('minus') + '</button>'
                + '<button type="button" class="dm-mp-tool" data-mp-act="zoom-in" aria-label="' + esc(t('map_zoom_in')) + '" data-tip="' + esc(t('map_zoom_in')) + '">' + glyph('plus') + '</button>'
                + '<button type="button" class="dm-mp-tool" data-mp-act="fit" aria-label="' + esc(t('map_fit')) + '" data-tip="' + esc(t('map_fit')) + '">' + glyph('fit') + '</button></div></div>'
                + '<div class="dm-mp-view" role="group" aria-label="' + esc(t('map_label')) + '" aria-describedby="' + helpId + '"><div class="dm-mp-stage"><svg class="dm-mp-edges" aria-hidden="true" focusable="false"></svg><div class="dm-mp-nodes"></div></div>'
                + '<div class="dm-mp-fades" aria-hidden="true"><i data-e="t"></i><i data-e="b"></i><i data-e="l"></i><i data-e="r"></i></div>'
                + '<div class="dm-mp-mini" hidden aria-hidden="true"><svg focusable="false"><g class="dm-mp-mini-nodes"></g><rect class="dm-mp-mini-view"/></svg></div>'
                + '<div class="dm-mp-state" hidden></div><p class="dm-mp-notice" role="status" hidden></p><div class="dm-mp-loads" aria-hidden="true"></div><span class="dm-sr-only" id="' + helpId + '">' + esc(t('map_help')) + '</span><span class="dm-sr-only" role="status" data-mp-live></span></div>'
                + '<div class="dm-mp-legend"></div></div>';
            frame = root.firstElementChild;
            barEl = frame.querySelector('.dm-mp-bar'); crumbsEl = frame.querySelector('.dm-mp-crumbs'); toolsEl = frame.querySelector('.dm-mp-tools');
            viewEl = frame.querySelector('.dm-mp-view'); stageEl = frame.querySelector('.dm-mp-stage'); svgEl = frame.querySelector('.dm-mp-edges'); nodesEl = frame.querySelector('.dm-mp-nodes');
            stateEl = frame.querySelector('.dm-mp-state'); noticeEl = frame.querySelector('.dm-mp-notice'); legendEl = frame.querySelector('.dm-mp-legend'); loadsEl = frame.querySelector('.dm-mp-loads');
            liveEl = frame.querySelector('[data-mp-live]');
            miniEl = frame.querySelector('.dm-mp-mini'); miniNodesEl = frame.querySelector('.dm-mp-mini-nodes'); miniViewEl = frame.querySelector('.dm-mp-mini-view');
            if (locked) crumbsEl.hidden = true;
            wire();
        }

        // ---- view: pan, zoom, fit -----------------------------------------------------------------------------------

        // The size of the view, read once and kept until the view reports a new size (scheduleFit): a read after the nodes were written would force
        // a layout of every node (130 ms with 3,000 containers) each time.
        let boxW = 0, boxH = 0;
        const vsize = () => {
            if (!boxW || !boxH) { boxW = viewEl.clientWidth; boxH = viewEl.clientHeight; }
            return { w: boxW, h: boxH };
        };
        const applyView = () => {
            const v = c.view;
            stageEl.style.transform = 'translate(' + Math.round(v.x * 10) / 10 + 'px,' + Math.round(v.y * 10) / 10 + 'px) scale(' + Math.round(v.k * 1000) / 1000 + ')';
            viewEl.style.setProperty('--mp-k', String(Math.round(v.k * 1000) / 1000));
            viewEl.style.setProperty('--mp-x', Math.round(v.x) + 'px');
            viewEl.style.setProperty('--mp-y', Math.round(v.y) + 'px');
            // The dots fade out at low zoom instead of getting dense.
            viewEl.style.setProperty('--mp-dots', String(Math.round(Math.max(0, Math.min(1, (v.k - 0.3) / 0.4)) * 100) / 100));
            paintChrome();
        };
        // Soft edge fades where the picture goes on, and the minimap (hidden when everything is in view).
        function paintChrome() {
            const lay = c.lay, v = c.view, { w: vw, h: vh } = vsize();
            if (!lay || !vw || !vh || !miniEl) return;
            const w = lay.width * v.k, h = lay.height * v.k, eps = 6;
            const more = (v.y < -eps ? 't' : '') + (v.y + h > vh + eps ? 'b' : '') + (v.x < -eps ? 'l' : '') + (v.x + w > vw + eps ? 'r' : '');
            if (more) viewEl.setAttribute('data-more', more); else viewEl.removeAttribute('data-more');
            const hide = !more && c.lay.nodes.length > 0 || !c.lay.nodes.length;
            if (miniEl.hidden !== hide) miniEl.hidden = hide;
            if (hide) return;
            miniViewEl.setAttribute('x', String(Math.round(-v.x / v.k)));
            miniViewEl.setAttribute('y', String(Math.round(-v.y / v.k)));
            miniViewEl.setAttribute('width', String(Math.round(vw / v.k)));
            miniViewEl.setAttribute('height', String(Math.round(vh / v.k)));
        }
        // The zoom the map starts at: everything in view when that is a reading size, else the reading floor. The floor is 0.9 (12.5 px text shows at
        // 11 px or more) while the picture is that wide for the window; the width wins below it, never under 0.7 (0.6 in a narrow window).
        function startK(lay, vw, vh) {
            const kfit = Math.min((vw - FIT_MARGIN * 2) / lay.width, (vh - FIT_MARGIN * 2) / lay.height), kmin = vw <= NARROW ? (T.MIN_K_NARROW || 0.6) : (T.MIN_K || 0.7);
            return Math.min(1, Math.max(kfit, kmin, Math.min(READ_K, (vw - FIT_MARGIN * 2) / lay.width)));
        }
        // The reading view. A picture that does not fit starts top-centred with a small margin.
        function fit() {
            const lay = c.lay, { w: vw, h: vh } = vsize();
            if (!lay || !vw || !vh) { c.needFit = true; return; }
            const k = startK(lay, vw, vh);
            c.view.k = k;
            c.view.x = lay.width * k <= vw - READ_MARGIN * 2 ? (vw - lay.width * k) / 2 : READ_MARGIN;
            c.view.y = lay.height * k <= vh - READ_MARGIN * 2 ? (vh - lay.height * k) / 2 : READ_MARGIN;
            c.view.user = false;
            c.needFit = false;
            applyView();
        }
        // "Fit": everything in view, as small as it must be.
        function fitAll() {
            const lay = c.lay, { w: vw, h: vh } = vsize();
            if (!lay || !vw || !vh) { c.needFit = true; return; }
            const kfit = Math.min((vw - FIT_MARGIN * 2) / lay.width, (vh - FIT_MARGIN * 2) / lay.height), k = Math.min(1, Math.max(kfit, Math.min(FIT_FLOOR, 1)));
            c.view.k = k;
            c.view.x = lay.width * k <= vw - FIT_MARGIN * 2 ? (vw - lay.width * k) / 2 : FIT_MARGIN;
            c.view.y = lay.height * k <= vh - FIT_MARGIN * 2 ? (vh - lay.height * k) / 2 : FIT_MARGIN;
            c.view.user = k < startK(lay, vw, vh);
            c.needFit = false;
            applyView();
        }
        // The picture cannot be pushed out of the viewport: a margin of it always stays in view.
        function clampView() {
            const lay = c.lay, v = c.view, { w: vw, h: vh } = vsize();
            if (!lay || !vw || !vh) return;
            const keep = 80, axis = (at, content, room) => (content > room - READ_MARGIN * 2 ? Math.max(room - content - READ_MARGIN, Math.min(READ_MARGIN, at)) : Math.max(keep - content, Math.min(room - keep, at)));
            v.x = axis(v.x, lay.width * v.k, vw);
            v.y = axis(v.y, lay.height * v.k, vh);
        }
        function zoomAt(factor, px, py) {
            const v = c.view, k = Math.max(K_MIN, Math.min(K_MAX, v.k * factor));
            if (k === v.k) return;
            v.x = px - (px - v.x) * (k / v.k);
            v.y = py - (py - v.y) * (k / v.k);
            v.k = k;
            v.user = true;
            applyView();
        }
        const zoomCentre = factor => { const size = vsize(); zoomAt(factor, size.w / 2, size.h / 2); };
        function scheduleFit() {
            boxW = boxH = 0;
            if (fitFrame || disposed) return;
            fitFrame = requestAnimationFrame(() => {
                fitFrame = 0;
                if (disposed) return;
                // The stack level runs top-down in a narrow column: a width across that line lays the picture out again.
                const mustFlip = c.graph && c.graph.level === 'stack' && vsize().w && vsize().w < NARROW && c.orient !== 'v';
                if (c.graph && (mustFlip || !c.view.user)) { layoutAndRender(); return; }
                if (c.needFit) fit();
            });
        }
        function ensureVisible(id) {
            const p = c.lay && c.lay.nodes.find(n => n.id === id);
            if (!p) return;
            const v = c.view, { w: vw, h: vh } = vsize(), m = 24;
            const l = p.x * v.k + v.x, r = (p.x + p.w) * v.k + v.x, tp = p.y * v.k + v.y, b = (p.y + p.h) * v.k + v.y;
            let dx = 0, dy = 0;
            if (l < m) dx = m - l; else if (r > vw - m) dx = vw - m - r;
            if (tp < m) dy = m - tp; else if (b > vh - m) dy = vh - m - b;
            if (dx || dy) { v.x += dx; v.y += dy; v.user = true; applyView(); }
        }

        // ---- graph --------------------------------------------------------------------------------------------------

        const hostEntry = id => state.byHost[id] || null;
        const stackListing = id => (state.stacks[id] && state.stacks[id].listing) || null;

        function resolveHost(ctx) {
            if (ctx.locked) return state.hosts.find(h => h.id === ctx.locked.hostId) || { id: ctx.locked.hostId, name: ctx.locked.hostId, color: 'gray' };
            const list = ctx.scopeHosts || [];
            if (!list.length) return null;
            if (ctx.scope !== 'all' && list.length === 1) return list[0];
            const wanted = deps.pref ? deps.pref('map.host', '') : '';
            return list.find(h => h.id === wanted) || list.find(h => { const e = hostEntry(h.id); return e && e.containers && e.containers.length; }) || list[0];
        }

        function buildGraph(host, ctx) {
            const entry = hostEntry(host.id), containers = entry && Array.isArray(entry.containers) ? entry.containers : [], listing = stackListing(host.id) || {};
            if (c.stackName || ctx.locked) {
                const name = ctx.locked ? ctx.locked.name : c.stackName;
                return T.stackGraph({ hostId: host.id, name, containers: containers.filter(x => x && x.compose_project === name), others: containers.filter(x => x && x.compose_project !== name), stack: ctx.locked ? ctx.locked.detail : (listing.stacks || []).find(s => s.name === name) || null });
            }
            return T.hostGraph({ hostId: host.id, containers, stacks: listing.stacks, external: listing.external });
        }

        function update(ctx) {
            if (disposed || !frame) return;
            c.ctx = ctx;
            c.query = String(ctx.query || '').trim().toLowerCase();
            const host = resolveHost(ctx);
            if (host && (!c.host || c.host.id !== host.id)) { c.host = host; c.stackName = ''; c.pinned = ''; c.view.user = false; c.needFit = true; c.refs = null; }
            else if (host) c.host = host;
            if (!host) { showState('loading', null); paintBar(ctx, null); paintLegend(); return; }
            const entry = hostEntry(host.id), health = model.hostHealth(host, entry);
            paintBar(ctx, host);
            if (!entry || (!entry.loaded && !(entry.containers && entry.containers.length))) {
                showState(health.state === 'error' ? 'error' : 'loading', host, health);
                return;
            }
            const containers = entry.containers || [], listing = stackListing(host.id);
            if (c.stackName && !ctx.locked && !containers.some(x => x.compose_project === c.stackName) && !((listing && listing.stacks) || []).some(s => s.name === c.stackName)) c.stackName = '';
            const level = ctx.locked || c.stackName ? 'stack' : 'host';
            const refs = [entry.containers, listing, host.id, level, level === 'stack' ? (ctx.locked ? ctx.locked.name : c.stackName) : '', ctx.locked && ctx.locked.detail, health.state];
            const changed = !c.refs || refs.length !== c.refs.length || refs.some((v, i) => v !== c.refs[i]);
            c.refs = refs;
            if (changed) {
                c.graph = buildGraph(host, ctx);
                layoutAndRender();
            }
            const empty = level === 'host' && !c.graph.nodes.length;
            if (empty) { showState(health.state === 'error' ? 'error' : 'empty', host, health); } else if (level === 'stack' && c.graph.draft && !c.graph.nodes.some(n => n.kind === 'service')) showState('draft', host); else showState('', host);
            decorate();
            paintNotice();
        }

        function layoutAndRender() {
            if (!c.graph) return;
            const size = vsize();
            c.lay = T.layout(c.graph, { width: size.w || 0, height: size.h || 0 });
            c.orient = c.lay.orientation;
            render();
            if (c.needFit || !c.view.user) fit(); else applyView();
        }

        // ---- markup -------------------------------------------------------------------------------------------------

        // The image without its registry path (ghcr.io/org/name:tag -> name:tag); the tooltip keeps the full reference.
        const shortImage = image => String(image || '').replace(/^sha256:(.{12}).*$/, '$1').split('/').pop();
        function problemText(code) {
            if (!code) return '';
            if (code.startsWith('exited:')) return t('status_exited_code', { code: code.slice(7) });
            return t('status_' + code);
        }
        function subText(n) {
            switch (n.kind) {
                case 'stack':
                    if (n.draft || n.status === 'draft') return t('stack_status_draft');
                    if (n.problem) return problemText(n.problem);
                    if (n.running === 0 && n.total > 0) return t('stack_status_' + (['error', 'stopped'].includes(n.status) ? n.status : 'stopped'));
                    return t('map_sub_services', { running: n.running, total: n.total });
                case 'single': return n.problem ? problemText(n.problem) : n.running ? shortImage(n.image) : t('status_' + (n.state === 'exited' ? 'exited_code' : n.state || 'unknown'), { code: 0 });
                case 'service':
                    if (n.missing) return t('map_not_running');
                    if (n.problem) return problemText(n.problem);
                    return n.containerIds.length > 1 ? t('map_replicas', { n: n.containerIds.length }) : shortImage(n.image);
                case 'network': return t('map_sub_members', { n: n.count });
                case 'fold': return t('map_fold_sub');
                default: return '';
            }
        }
        const nameOf = n => (n.kind === 'fold' ? t('map_fold', { n: n.count }) : n.label);
        function portLinks(n) {
            const host = c.host, address = sm.linkAddress(host, window.location.hostname);
            return sm.portLinks(n.ports, address);
        }
        const markOf = tone => (tone === 'warn' || tone === 'bad' ? '<span class="dm-mp-mark" data-tone="' + tone + '" aria-hidden="true">' + glyph(tone === 'bad' ? 'xcircle' : 'warning') + '</span>' : '');

        function nodeLabel(n) {
            const conn = c.conn.get(n.id) || [];
            let detail = subText(n);
            if (n.kind === 'stack' || n.kind === 'single' || n.kind === 'service') { const status = n.problem ? problemText(n.problem) : ''; if (status && detail !== status) detail += ', ' + status; }
            const names = conn.slice(0, 6).join(', ') + (conn.length > 6 ? ' ' + t('map_aria_more', { n: conn.length - 6 }) : '');
            const head = n.kind === 'port' ? t('map_ports_label', { ports: n.label.split(' ').join(', ') }) : t('map_aria_node', { kind: t(KIND_LABEL[n.kind]), name: nameOf(n), detail: detail || '' }).replace(/\s+/g, ' ').trim();
            return head + ' ' + (conn.length ? t('map_aria_links', { names }) : t('map_aria_alone'));
        }

        // One chip per published port: a link where an address exists (cluster boxes), plain text inside a card. The tooltip says protocol and target.
        const chipTip = (l, port) => t('map_tip_port', { proto: String(l.protocol || 'tcp').toUpperCase(), port: l.label, target: port && port.private_port ? port.private_port : l.label });
        function chipsHtml(n, limit, plain) {
            const links = portLinks(n), shown = links.slice(0, limit), more = links.length - shown.length;
            return shown.map(l => {
                const text = l.label + (l.protocol && l.protocol !== 'tcp' ? '/' + l.protocol : ''), port = n.ports.find(x => String(x.public_port) === String(l.label) && (x.protocol || 'tcp') === (l.protocol || 'tcp')), tip = chipTip(l, port);
                return l.url && !plain ? '<a class="dm-mp-chip is-link" href="' + esc(l.url) + '" target="_blank" rel="noopener noreferrer" tabindex="-1" data-tip="' + esc(tip + '\n' + t('map_port_open', { port: l.label })) + '">' + esc(text) + '</a>'
                    : '<span class="dm-mp-chip" data-tip="' + esc(tip) + '">' + esc(text) + '</span>';
            }).join('') + (more > 0 ? '<span class="dm-mp-chip is-more">' + esc(t('map_more', { n: more })) + '</span>' : '');
        }
        const alsoText = n => {
            const names = n.alsoIn || [];
            return names.length ? t('map_also_in', { names: names.slice(0, 4).join(', ') + (names.length > 4 ? ' ' + t('map_more', { n: names.length - 4 }) : '') }) : '';
        };

        function nodeHtml(n, p) {
            const style = 'left:' + p.x + 'px;top:' + p.y + 'px;width:' + p.w + 'px;height:' + p.h + 'px', also = alsoText(n);
            const label = esc(nodeLabel(n) + (also ? ' ' + also + '.' : ''));
            if (n.kind === 'port') {
                const count = Math.min(n.ports.length, 4) + (n.ports.length > 4 ? 1 : 0);
                return '<div class="dm-mp-node" data-node="' + esc(n.id) + '" data-kind="port" role="group" tabindex="-1" aria-label="' + label + '" data-tip-cb="' + uid + '-node" style="' + style + ';--mp-cols:' + (count > 1 ? 2 : 1) + '">' + chipsHtml(n, 4, false) + '</div>';
            }
            const name = nameOf(n), sub = n.kind === 'network' ? String(n.count) : subText(n), stopped = (n.kind === 'stack' || n.kind === 'single' || n.kind === 'service') && !n.running;
            const known = n.kind === 'stack' || n.kind === 'single' || n.kind === 'service';
            const tip = n.kind === 'volume' || n.kind === 'bind' ? [n.ref].concat(n.dest || []).join('\n') : n.kind === 'network' ? [name, also].filter(Boolean).join('\n') : !known && (name.length > 20 || sub.length > 26) ? name + (sub ? ' · ' + sub : '') : '';
            const meter = known ? '<span class="dm-mp-meter" aria-hidden="true"><i></i></span>' : '';
            const chips = p.chips && n.ports && n.ports.length ? '<span class="dm-mp-chips">' + chipsHtml(n, INLINE_CHIPS, true) + '</span>' : '';
            const shared = n.kind === 'network' && also ? '<span class="dm-mp-shared" aria-hidden="true">' + glyph('link') + '</span>' : '';
            return '<button type="button" class="dm-mp-node" data-node="' + esc(n.id) + '" data-kind="' + n.kind + '" data-tone="' + esc(n.tone || 'idle') + '"' + (stopped ? ' data-stopped="1"' : '') + (n.compact ? ' data-compact="1"' : '')
                + (n.draft ? ' data-draft="1"' : '') + (n.missing ? ' data-missing="1"' : '') + (chips ? ' data-chips="1"' : '') + (shared ? ' data-shared="1"' : '') + ' tabindex="-1" aria-label="' + label + '"'
                + (known ? ' data-tip-cb="' + uid + '-node"' : tip ? ' data-tip="' + esc(tip) + '"' : '') + ' style="' + style + '">'
                + '<span class="dm-mp-ico">' + glyph(KIND_GLYPH[n.kind]) + '</span><span class="dm-mp-txt"><span class="dm-mp-name">' + esc(name) + '</span>' + (sub ? '<span class="dm-mp-sub' + (n.problem ? ' is-problem' : '') + '">' + esc(sub) + '</span>' : '') + '</span>'
                + markOf(n.tone) + shared + chips + meter + '</button>';
        }

        // The hover summary of a node, for the shared tooltip: stack or container: name, state, load; port cluster: protocol and target of every port.
        function nodeTip(id) {
            const n = !disposed && c.graph && c.graph.index[id];
            if (!n) return '';
            if (n.kind === 'port') return n.ports.slice(0, 8).map(port => t('map_tip_port', { proto: String(port.protocol || 'tcp').toUpperCase(), port: port.public_port, target: port.private_port || port.public_port })).join('\n');
            const lines = [nameOf(n)];
            const sub = subText(n);
            if (sub) lines.push(sub);
            const m = c.meters.get(id);
            if (m && deps.charts) {
                let cpu = 0, mem = 0, sampled = false;
                for (const k of m.keys) {
                    const at = k.indexOf('/'), ring = store.liveRing(k.slice(0, at), k.slice(at + 1)), last = ring && ring[ring.length - 1];
                    if (last && Number.isFinite(Number(last.cpu))) { cpu += Number(last.cpu); mem += Number(last.mem) || 0; sampled = true; }
                }
                lines.push(sampled ? t('ovw_tip_load', { cpu: deps.charts.percent(cpu, deps.lang), mem: deps.charts.bytes(mem, deps.lang) }) : t('ovw_tip_nodata'));
            }
            return lines.join('\n');
        }

        function render() {
            const g = c.graph, lay = c.lay;
            // The direct neighbours of every node, by name, for the aria labels.
            c.conn = new Map();
            const nameById = id => { const n = g.index[id]; return n ? (n.kind === 'port' ? n.label.split(' ').join('/') : nameOf(n)) : ''; };
            for (const e of g.edges) {
                if (!c.conn.has(e.from)) c.conn.set(e.from, []);
                if (!c.conn.has(e.to)) c.conn.set(e.to, []);
                c.conn.get(e.from).push(nameById(e.to));
                c.conn.get(e.to).push(nameById(e.from));
            }
            const placed = new Map(lay.nodes.map(p => [p.id, p]));
            const html = g.nodes.filter(n => placed.has(n.id)).map(n => nodeHtml(n, placed.get(n.id))).join('');
            const blocks = lay.blocks.map(b => '<div class="dm-mp-block" style="left:' + b.x + 'px;top:' + b.y + 'px;width:' + b.w + 'px"><span class="dm-mp-block-title">' + esc(t(b.id === 'ports' ? 'map_ports_only' : 'map_compact')) + '</span><span class="dm-mp-block-count">' + b.count + '</span></div>').join('');
            const edges = lay.edges.filter(e => !e.hidden).map(e => '<g class="dm-mp-link" data-edge="' + esc(e.id) + '" data-kind="' + e.kind + '"><path d="' + e.path + '"/><circle cx="' + e.x1 + '" cy="' + e.y1 + '" r="3.5"/><circle cx="' + e.x2 + '" cy="' + e.y2 + '" r="3.5"/></g>').join('');
            const loads = locked ? loadIdsFlat().map(k => '<span data-load="' + esc(k) + '"></span>').join('') : '';
            const sig = lay.width + 'x' + lay.height + '|' + html + blocks + edges + '|' + loads;
            const sizeChanged = !c.size || c.size.w !== lay.width || c.size.h !== lay.height;
            if (sig !== c.sig) {
                const had = frame.contains(document.activeElement) && document.activeElement.closest ? document.activeElement.closest('[data-node]') : null, hadId = had ? had.dataset.node : '';
                c.sig = sig;
                stageEl.style.width = lay.width + 'px';
                stageEl.style.height = lay.height + 'px';
                svgEl.setAttribute('viewBox', '0 0 ' + lay.width + ' ' + lay.height);
                svgEl.setAttribute('width', String(lay.width));
                svgEl.setAttribute('height', String(lay.height));
                svgEl.innerHTML = edges;
                nodesEl.innerHTML = blocks + html;
                paintMini(lay, g);
                loadsEl.innerHTML = loads;
                c.nodeEls = new Map([...nodesEl.querySelectorAll('[data-node]')].map(x => [x.dataset.node, x]));
                c.edgeEls = new Map([...svgEl.querySelectorAll('[data-edge]')].map(x => [x.dataset.edge, x]));
                c.meters = new Map();
                c.keyIndex = new Map();
                for (const n of g.nodes) {
                    const nodeEl = c.nodeEls.get(n.id), meter = nodeEl && nodeEl.querySelector('.dm-mp-meter i');
                    if (!meter || !n.runningIds || !n.runningIds.length) continue;
                    const keys = n.runningIds.slice(0, 12).map(id => c.host.id + '/' + id.slice(0, 12));
                    c.meters.set(n.id, { el: meter, keys });
                    for (const k of keys) { if (!c.keyIndex.has(k)) c.keyIndex.set(k, []); c.keyIndex.get(k).push(n.id); }
                }
                c.lit = { nodes: new Set(), edges: new Set() };
                if (!c.nodeEls.has(c.active)) c.active = '';
                if (!c.nodeEls.has(c.pinned)) c.pinned = '';
                chooseActive();
                paintMeters(null);
                if (hadId && c.nodeEls.has(hadId)) c.nodeEls.get(hadId).focus({ preventScroll: true });
                if (c.returnFocus && c.nodeEls.has(c.returnFocus)) { focusNode(c.returnFocus); c.returnFocus = ''; }
                reapplyLit();
            }
            if (sizeChanged) { c.size = { w: lay.width, h: lay.height }; if (!c.view.user) c.needFit = true; }
            paintLegend();
            c.ids = lay.nodes.map(p => p.id);
        }

        // The minimap: one rectangle per node, the frame of the viewport is moved by applyView.
        function paintMini(lay, g) {
            const s = Math.min(Math.min(MINI_W, (vsize().w || MINI_W) * 0.17) / lay.width, Math.min(MINI_H, (vsize().h || MINI_H) * 0.22) / lay.height, 1);
            miniEl.style.width = Math.max(24, Math.round(lay.width * s)) + 'px';
            miniEl.style.height = Math.max(16, Math.round(lay.height * s)) + 'px';
            const svg = miniEl.firstElementChild;
            svg.setAttribute('viewBox', '0 0 ' + lay.width + ' ' + lay.height);
            miniNodesEl.innerHTML = lay.nodes.map(p => { const n = g.index[p.id], tone = n && (n.tone === 'bad' || n.tone === 'warn') ? ' class="is-' + n.tone + '"' : ''; return '<rect x="' + p.x + '" y="' + p.y + '" width="' + p.w + '" height="' + p.h + '"' + tone + '/>'; }).join('');
        }

        function chooseActive() {
            if (c.active && c.nodeEls.has(c.active)) { setActive(c.active); return; }
            const sel = c.selected && c.graph.nodes.find(n => n.containerIds && n.containerIds.includes(c.selected));
            let pick = sel ? sel.id : '';
            if (!pick) {
                const first = c.lay.nodes.filter(p => c.graph.index[p.id].kind !== 'port' && c.graph.index[p.id].lane !== 'top').sort((a, b) => a.x - b.x || a.y - b.y)[0] || c.lay.nodes[0];
                pick = first ? first.id : '';
            }
            setActive(pick);
        }
        function setActive(id) {
            const prev = c.nodeEls.get(c.active);
            if (prev && c.active !== id) prev.tabIndex = -1;
            c.active = id;
            const next = c.nodeEls.get(id);
            if (next) next.tabIndex = 0;
        }

        // ---- decoration: selection, search, lit path, meters --------------------------------------------------------

        function decorate() {
            const detail = c.ctx && c.ctx.detailKey ? String(c.ctx.detailKey) : '', hostId = c.host ? c.host.id : '';
            const sel = detail && detail.startsWith(hostId + '/') ? detail.slice(hostId.length + 1) : '';
            c.selected = sel;
            const q = c.query;
            let matches = 0;
            const owners = new Map();
            for (const n of c.graph.nodes) {
                const nodeEl = c.nodeEls.get(n.id);
                if (!nodeEl) continue;
                const isSel = !!sel && !!n.containerIds && n.containerIds.includes(sel);
                nodeEl.classList.toggle('is-selected', isSel);
                if (isSel) nodeEl.setAttribute('aria-current', 'true'); else nodeEl.removeAttribute('aria-current');
                let hit = !q || (n.search || '').includes(q);
                if (n.kind === 'port') { owners.set(n.id, n.owner); continue; }
                if (hit) matches++;
                nodeEl.classList.toggle('is-faded', !hit);
            }
            for (const [id, owner] of owners) { const o = c.nodeEls.get(owner); c.nodeEls.get(id).classList.toggle('is-faded', !!o && o.classList.contains('is-faded')); }
            c.matches = matches;
            for (const e of c.graph.edges) {
                const link = c.edgeEls.get(e.id);
                if (link) link.classList.toggle('is-faded', !!q && c.nodeEls.get(e.from)?.classList.contains('is-faded') === true && c.nodeEls.get(e.to)?.classList.contains('is-faded') === true);
            }
            const pinnedEl = c.nodeEls.get(c.pinned);
            for (const [id, node] of c.nodeEls) {
                const pinned = !!pinnedEl && id === c.pinned;
                node.classList.toggle('is-pinned', pinned);
                if (node.dataset.kind === 'network' || node.dataset.kind === 'volume' || node.dataset.kind === 'bind') node.setAttribute('aria-pressed', String(pinned));
            }
        }

        function setLit(id) {
            const next = id && c.graph && c.graph.index[id] ? T.neighbours(c.graph, id) : null;
            const nodes = new Set(next ? next.nodes : []), edges = new Set(next ? next.edges : []);
            for (const x of c.lit.nodes) if (!nodes.has(x)) c.nodeEls.get(x)?.classList.remove('is-lit');
            for (const x of c.lit.edges) if (!edges.has(x)) c.edgeEls.get(x)?.classList.remove('is-lit');
            for (const x of nodes) if (!c.lit.nodes.has(x)) c.nodeEls.get(x)?.classList.add('is-lit');
            for (const x of edges) if (!c.lit.edges.has(x)) c.edgeEls.get(x)?.classList.add('is-lit');
            c.lit = { nodes, edges };
            if (next) viewEl.setAttribute('data-lit', '1'); else viewEl.removeAttribute('data-lit');
        }
        const wanted = () => c.hover || c.focus || c.pinned;
        function reapplyLit() { c.lit = { nodes: new Set(), edges: new Set() }; viewEl.removeAttribute('data-lit'); setLit(wanted()); }

        function paintMeters(keys) {
            for (const [id, m] of c.meters) {
                if (keys && !m.keys.some(k => keys.has(k))) continue;
                let cpu = 0, sampled = false;
                for (const k of m.keys) {
                    const at = k.indexOf('/'), ring = store.liveRing(k.slice(0, at), k.slice(at + 1)), last = ring && ring[ring.length - 1];
                    if (last && Number.isFinite(Number(last.cpu))) { cpu += Number(last.cpu); sampled = true; }
                }
                const step = sampled && insight && insight.heat ? insight.heat(cpu) : null, shown = sampled ? Math.max(cpu > 0 ? 3 : 0, Math.min(100, cpu)) : 0;
                m.el.style.width = Math.round(shown * 10) / 10 + '%';
                if (step == null) m.el.removeAttribute('data-heat'); else m.el.setAttribute('data-heat', String(step));
                void id;
            }
        }
        function live(keys) { if (!disposed && c.graph) paintMeters(keys instanceof Set ? keys : null); }

        // The stats of a container are keyed by its 12-character id. The containers on the picture whose stats the window should ask for: running ones in reading order, at most 50 per host.
        function loadIdsFlat() {
            const out = [];
            if (!c.graph || !c.host) return out;
            const seen = new Set();
            for (const p of (c.lay ? c.lay.nodes : [])) {
                const n = c.graph.index[p.id];
                for (const id of (n && n.runningIds) || []) { if (out.length >= MAX_LOADS) return out; const short = id.slice(0, 12); if (!seen.has(short)) { seen.add(short); out.push(c.host.id + '/' + short); } }
            }
            return out;
        }
        function loads() {
            const out = {};
            for (const k of loadIdsFlat()) { const at = k.indexOf('/'); (out[k.slice(0, at)] || (out[k.slice(0, at)] = [])).push(k.slice(at + 1)); }
            return out;
        }

        // ---- bar, legend, states ------------------------------------------------------------------------------------

        function paintBar(ctx, host) {
            const level = c.stackName && !locked ? 'stack' : 'host';
            frame.dataset.level = ctx.locked || c.stackName ? 'stack' : 'host';
            if (locked) { barEl.dataset.empty = '1'; barEl.hidden = false; return; }
            const hosts = ctx.scopeHosts || [], picker = ctx.scope === 'all' && hosts.length > 1;
            let html = '';
            if (level === 'stack') html += '<button type="button" class="dm-mp-back" data-mp-act="back" aria-label="' + esc(t('map_back')) + '" data-tip="' + esc(t('map_back')) + '">' + glyph('chevron', 'dm-mp-back-glyph') + '</button>';
            if (picker) {
                html += '<div class="dm-segmented dm-mp-hosts" role="group" aria-label="' + esc(t('map_host_picker')) + '">' + hosts.map(h => {
                    const health = model.hostHealth(h, hostEntry(h.id));
                    return '<button type="button" data-mp-act="host" data-host-id="' + esc(h.id) + '" aria-pressed="' + String(host && h.id === host.id) + '"><span class="dm-chip-dot dm-mp-hostdot" data-host-color="' + esc(h.color || 'gray') + '" aria-hidden="true"></span>'
                        + esc(h.name) + (health.state === 'error' ? glyph('warning', 'dm-mp-hostwarn') : '') + '</button>';
                }).join('') + '</div>';
            } else if (host) html += '<span class="dm-chip dm-mp-host" data-host-color="' + esc(host.color || 'gray') + '"><span class="dm-chip-dot" aria-hidden="true"></span>' + esc(host.name) + '</span>';
            if (level === 'stack') html += '<span class="dm-mp-sep" aria-hidden="true">›</span><strong class="dm-mp-stackname" aria-current="page" data-tip="' + esc(c.stackName) + '">' + esc(c.stackName) + '</strong>';
            if (html !== c.barHtml) { c.barHtml = html; crumbsEl.innerHTML = html; }
            const openBtn = toolsEl.querySelector('[data-mp-act="open-stack"]');
            const managed = level === 'stack' && host && ((stackListing(host.id) || {}).stacks || []).some(s => s.name === c.stackName);
            openBtn.hidden = !managed || locked;
        }

        function paintLegend() {
            const kinds = c.graph && c.graph.level === 'stack' ? STACK_LEGEND : HOST_LEGEND;
            const html = '<ul class="dm-mp-kinds">' + kinds.map(k => '<li data-kind="' + k + '">' + glyph(KIND_GLYPH[k]) + '<span>' + esc(t(KIND_LABEL[k])) + '</span></li>').join('') + '</ul><span class="dm-mp-hint">' + esc(t('map_legend_hint')) + '</span>';
            if (html !== c.legendHtml) { c.legendHtml = html; legendEl.innerHTML = html; }
        }

        function showState(mode, host, health) {
            const key = mode + '|' + (host ? host.id : '') + '|' + (health ? health.state + health.reason : '') + '|' + (c.ctx ? String(c.ctx.canMutate) + String(c.ctx.canEditHosts) : '');
            frame.dataset.state = mode;
            stateEl.hidden = !mode;
            if (mode === 'loading' || mode === 'error' || mode === 'empty') { nodesEl.hidden = true; svgEl.hidden = true; } else { nodesEl.hidden = false; svgEl.hidden = false; }
            if (key === c.stateKey) return;
            c.stateKey = key;
            if (!mode) { stateEl.innerHTML = ''; return; }
            let html = '';
            if (mode === 'loading') html = '<div class="dm-mp-state-inner"><span class="dm-spinner" aria-hidden="true"></span><p>' + esc(t('loading')) + '</p></div>';
            else if (mode === 'error') {
                html = '<div class="dm-mp-state-inner" data-tone="bad">' + glyph('warning', 'dm-mp-state-glyph') + '<h3>' + esc(t('banner_title', { host: host ? host.name : '' })) + '</h3><p>' + esc(health ? views.reasonText(health.reason) : '') + '</p><div class="dm-mp-state-actions">'
                    + '<button type="button" class="dm-btn" data-mp-act="retry">' + glyph('refresh') + '<span>' + esc(t('banner_retry')) + '</span></button>'
                    + (c.ctx && c.ctx.canEditHosts && host && !host.builtin ? '<button type="button" class="dm-btn" data-mp-act="edit-host">' + glyph('edit') + '<span>' + esc(t('host_edit_title')) + '</span></button>' : '') + '</div></div>';
            } else if (mode === 'empty') {
                html = '<div class="dm-mp-state-inner">' + glyph('stacks', 'dm-mp-state-glyph') + '<h3>' + esc(t('map_empty_title')) + '</h3><p>' + esc(t('map_empty_body')) + '</p>'
                    + (c.ctx && c.ctx.canMutate ? '<div class="dm-mp-state-actions"><button type="button" class="dm-btn is-primary" data-mp-act="new-stack">' + glyph('plus') + '<span>' + esc(t('new_stack')) + '</span></button></div>' : '') + '</div>';
            } else if (mode === 'draft') html = '<div class="dm-mp-state-inner">' + glyph('deploy', 'dm-mp-state-glyph') + '<h3>' + esc(t('map_draft_title')) + '</h3><p>' + esc(t('map_draft_body')) + '</p></div>';
            stateEl.innerHTML = html;
        }

        function paintNotice() {
            let text = '';
            if (c.graph && c.graph.level === 'stack' && c.graph.draft && c.graph.nodes.some(n => n.kind === 'service')) text = t('map_draft_title') + '. ' + t('map_draft_body');
            else if (c.query && c.matches === 0 && c.graph && c.graph.nodes.length) text = t('no_match_title');
            noticeEl.hidden = !text;
            if (noticeEl.textContent !== text) noticeEl.textContent = text;
        }

        // ---- interaction --------------------------------------------------------------------------------------------

        function drill(name, viaKeyboard) {
            if (locked || !name) return;
            c.stackName = name;
            c.returnFocus = '';
            c.refs = null;
            c.view.user = false;
            c.needFit = true;
            c.pinned = '';
            c.active = '';
            if (c.ctx) update(c.ctx);
            const first = viaKeyboard && c.lay && c.lay.nodes.filter(p => c.graph.index[p.id].kind === 'service').sort((a, b) => a.x - b.x || a.y - b.y)[0];
            if (first) focusNode(first.id);
            say(t('map_entered', { name }));
        }
        function back() {
            if (locked || !c.stackName) return false;
            const was = 's:' + c.stackName;
            c.stackName = '';
            c.refs = null;
            c.view.user = false;
            c.needFit = true;
            c.pinned = '';
            c.active = '';
            c.returnFocus = was;
            if (c.ctx) update(c.ctx);
            if (c.returnFocus && c.nodeEls.has(c.returnFocus)) { focusNode(c.returnFocus); c.returnFocus = ''; }
            return true;
        }
        function say(text) { if (liveEl) liveEl.textContent = text; }
        function focusNode(id) {
            const node = c.nodeEls.get(id);
            if (!node) return;
            setActive(id);
            node.focus({ preventScroll: true });
            ensureVisible(id);
        }

        function nodeClick(id, viaKeyboard) {
            const n = c.graph && c.graph.index[id];
            if (!n) return;
            if (n.kind === 'stack') { drill(n.label, viaKeyboard); return; }
            if (n.kind === 'single' || n.kind === 'service') { if (n.key && deps.openDetail) deps.openDetail(n.key, 'overview', true); return; }
            if (n.kind === 'fold') { if (deps.setFilter) deps.setFilter('stopped'); if (deps.setSection) deps.setSection('containers'); return; }
            // A network chip that other stacks share leads to the host level with that network lit.
            if (n.kind === 'network' && n.alsoIn && n.alsoIn.length && !locked && c.stackName) { c.stackName = ''; c.refs = null; c.view.user = false; c.needFit = true; c.active = ''; c.pinned = id; if (c.ctx) update(c.ctx); return; }
            c.pinned = c.pinned === id ? '' : id;
            decorate();
            reapplyLit();
        }

        function act(button) {
            switch (button.dataset.mpAct) {
                case 'back': back(); break;
                case 'zoom-in': zoomCentre(1.25); break;
                case 'zoom-out': zoomCentre(0.8); break;
                case 'fit': fitAll(); break;
                case 'host': if (c.host && button.dataset.hostId !== c.host.id) { deps.setPref && deps.setPref('map.host', button.dataset.hostId); c.stackName = ''; c.host = null; c.refs = null; if (c.ctx) update(c.ctx); } break;
                case 'open-stack': if (c.host && c.stackName && deps.openStack) deps.openStack(c.host.id + '/' + c.stackName, 'overview', true); break;
                case 'retry': if (c.host && deps.retryHost) deps.retryHost(c.host.id); break;
                case 'edit-host': if (c.host && deps.editHost) deps.editHost(c.host.id); break;
                case 'new-stack': if (deps.openNewStack) deps.openNewStack(); break;
                default: break;
            }
        }

        function nearest(fromId, dir) {
            const lay = c.lay;
            if (!lay) return '';
            const from = lay.nodes.find(n => n.id === fromId);
            if (!from) return '';
            const cx = from.x + from.w / 2, cy = from.y + from.h / 2;
            let best = '', score = Infinity;
            for (const n of lay.nodes) {
                if (n.id === fromId || !c.nodeEls.has(n.id)) continue;
                const dx = n.x + n.w / 2 - cx, dy = n.y + n.h / 2 - cy;
                const along = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy, across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
                if (along <= 4) continue;
                const s = along + across * 2.2;
                if (s < score) { score = s; best = n.id; }
            }
            return best;
        }

        function onKey(event) {
            if (disposed || event.altKey || event.ctrlKey || event.metaKey) return false;
            const target = event.target, inView = target && target.closest && target.closest('.dm-mp-view');
            if (!inView && !(target && target.closest && target.closest('.dm-mp-bar'))) return false;
            const node = target.closest('[data-node]'), key = event.key;
            const take = () => { event.preventDefault(); event.stopPropagation(); return true; };
            if (key === 'Escape') {
                if (c.pinned) { c.pinned = ''; decorate(); reapplyLit(); return take(); }
                if (!locked && c.stackName) { back(); return take(); }
                return false;
            }
            if (!inView) return false;
            if (key === '+' || key === '=') { zoomCentre(1.25); return take(); }
            if (key === '-' || key === '_') { zoomCentre(0.8); return take(); }
            if (key === '0') { fitAll(); return take(); }
            const dir = { ArrowRight: 'right', ArrowLeft: 'left', ArrowDown: 'down', ArrowUp: 'up' }[key];
            if (dir && node) { const next = nearest(node.dataset.node, dir); if (next) focusNode(next); return take(); }
            if ((key === 'Enter' || key === ' ') && node && node.dataset.kind === 'port') {
                const link = node.querySelector('a[href]');
                if (link) link.click(); else nodeClick(node.dataset.node);
                return take();
            }
            return false;
        }

        function wire() {
            const opts = { signal };
            frame.addEventListener('click', event => {
                if (c.suppress) { c.suppress = false; return; }
                const button = event.target.closest('[data-mp-act]');
                if (button && frame.contains(button)) { act(button); return; }
                if (event.target.closest('a')) return;
                const node = event.target.closest('[data-node]');
                if (node) nodeClick(node.dataset.node, event.detail === 0);
                else if (c.pinned && event.target.closest('.dm-mp-view')) { c.pinned = ''; decorate(); reapplyLit(); }
            }, opts);
            viewEl.addEventListener('pointerover', event => {
                const node = event.target.closest('[data-node]');
                if (!node) return;
                c.hover = node.dataset.node;
                setLit(wanted());
            }, opts);
            viewEl.addEventListener('pointerout', event => {
                const node = event.target.closest('[data-node]');
                if (!node || (event.relatedTarget && node.contains(event.relatedTarget))) return;
                c.hover = '';
                setLit(wanted());
            }, opts);
            viewEl.addEventListener('focusin', event => {
                const node = event.target.closest('[data-node]');
                if (!node) return;
                c.focus = node.dataset.node;
                if (c.active !== c.focus) setActive(c.focus);
                setLit(wanted());
            }, opts);
            viewEl.addEventListener('focusout', event => {
                if (!event.target.closest('[data-node]')) return;
                if (event.relatedTarget && event.relatedTarget.closest && event.relatedTarget.closest('[data-node]')) return;
                c.focus = '';
                setLit(wanted());
            }, opts);
            // The viewport never scrolls by itself (focus can try); the stage moves with the transform only.
            viewEl.addEventListener('scroll', () => { viewEl.scrollTop = 0; viewEl.scrollLeft = 0; }, opts);
            if (locked) frame.addEventListener('keydown', event => { onKey(event); }, opts);

            viewEl.addEventListener('wheel', event => {
                event.preventDefault();
                const box = viewEl.getBoundingClientRect(), unit = event.deltaMode === 1 ? 16 : 1;
                if (event.ctrlKey || event.metaKey) zoomAt(Math.exp(-event.deltaY * unit * 0.0022), event.clientX - box.left, event.clientY - box.top);
                else {
                    let dx = event.deltaX * unit, dy = event.deltaY * unit;
                    if (event.shiftKey && !dx) { dx = dy; dy = 0; }
                    c.view.x -= dx; c.view.y -= dy; c.view.user = true;
                    clampView();
                    applyView();
                }
            }, { signal, passive: false });

            const pointers = new Map();
            let drag = null, pinch = null;
            const release = id => { try { if (viewEl.hasPointerCapture(id)) viewEl.releasePointerCapture(id); } catch (error) { /* already released */ } };
            viewEl.addEventListener('pointerdown', event => {
                if (event.pointerType === 'mouse' && event.button !== 0) return;
                pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
                if (pointers.size === 2) {
                    const [a, b] = [...pointers.values()];
                    pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
                    drag = null;
                } else if (pointers.size === 1) drag = { id: event.pointerId, sx: event.clientX, sy: event.clientY, ox: c.view.x, oy: c.view.y, moved: false };
            }, opts);
            viewEl.addEventListener('pointermove', event => {
                const known = pointers.get(event.pointerId);
                if (!known) return;
                known.x = event.clientX; known.y = event.clientY;
                if (pinch && pointers.size === 2) {
                    const [a, b] = [...pointers.values()], dist = Math.hypot(a.x - b.x, a.y - b.y) || 1, box = viewEl.getBoundingClientRect();
                    zoomAt(dist / pinch.dist, (a.x + b.x) / 2 - box.left, (a.y + b.y) / 2 - box.top);
                    pinch.dist = dist;
                    c.suppress = true;
                    return;
                }
                if (!drag || drag.id !== event.pointerId) return;
                const dx = event.clientX - drag.sx, dy = event.clientY - drag.sy;
                if (!drag.moved && Math.hypot(dx, dy) > 5) {
                    drag.moved = true;
                    try { viewEl.setPointerCapture(event.pointerId); } catch (error) { /* the pointer is gone */ }
                    viewEl.classList.add('is-panning');
                }
                if (drag.moved) { c.view.x = drag.ox + dx; c.view.y = drag.oy + dy; c.view.user = true; applyView(); }
            }, opts);
            const end = event => {
                if (!pointers.has(event.pointerId)) return;
                pointers.delete(event.pointerId);
                release(event.pointerId);
                if (drag && drag.id === event.pointerId) {
                    if (drag.moved) { c.suppress = true; setTimeout(() => { c.suppress = false; }, 0); }
                    drag = null;
                }
                if (pointers.size < 2) pinch = null;
                if (!pointers.size) viewEl.classList.remove('is-panning');
            };
            viewEl.addEventListener('pointerup', end, opts);
            viewEl.addEventListener('pointercancel', end, opts);
            viewEl.addEventListener('lostpointercapture', end, opts);

            // The minimap: click or drag moves the view (the centre of the viewport goes to the point).
            let miniDrag = false;
            const miniTo = event => {
                const lay = c.lay, box = miniEl.getBoundingClientRect();
                if (!lay || !box.width) return;
                const v = c.view, sx = (event.clientX - box.left) / box.width * lay.width, sy = (event.clientY - box.top) / box.height * lay.height;
                v.x = viewEl.clientWidth / 2 - sx * v.k;
                v.y = viewEl.clientHeight / 2 - sy * v.k;
                v.user = true;
                clampView();
                applyView();
            };
            miniEl.addEventListener('pointerdown', event => {
                event.stopPropagation();
                if (event.pointerType === 'mouse' && event.button !== 0) return;
                miniDrag = true;
                try { miniEl.setPointerCapture(event.pointerId); } catch (error) { /* the pointer is gone */ }
                miniTo(event);
            }, opts);
            miniEl.addEventListener('pointermove', event => { if (miniDrag) { event.stopPropagation(); miniTo(event); } }, opts);
            const miniEnd = event => { if (!miniDrag) return; miniDrag = false; try { miniEl.releasePointerCapture(event.pointerId); } catch (error) { /* released */ } };
            miniEl.addEventListener('pointerup', miniEnd, opts);
            miniEl.addEventListener('pointercancel', miniEnd, opts);
            miniEl.addEventListener('click', event => event.stopPropagation(), opts);
            // The summary of a node in the shared tooltip.
            if (deps.tip && typeof deps.tip.on === 'function') deps.tip.on(uid + '-node', node => nodeTip(node.dataset.node));
            // Escape while a tooltip that the pointer opened is showing: the shell's tooltip would eat the key, so the map takes it first (one press goes back).
            window.addEventListener('keydown', event => {
                if (disposed || event.key !== 'Escape' || event.defaultPrevented || !frame.isConnected || event.altKey || event.ctrlKey || event.metaKey) return;
                const tipEl = deps.root && deps.root.querySelector ? deps.root.querySelector('.dm-tooltip') : null;
                if (!tipEl || tipEl.hidden || !tipEl.id || !frame.querySelector('[aria-describedby="' + tipEl.id + '"]')) return;
                const target = event.target;
                if (target && target.closest && target.closest('[role="dialog"], [aria-modal="true"], dialog')) return;
                const focused = document.activeElement;
                if (focused && frame.contains(focused) && focused.matches && focused.matches(':focus-visible') && focused.closest('[data-tip], [data-tip-cb]')) return;
                if (!c.pinned && (locked || !c.stackName)) return;
                tipEl.dispatchEvent(new Event('pointerdown', { bubbles: true }));
                if (c.pinned) { c.pinned = ''; decorate(); reapplyLit(); } else back();
                event.preventDefault();
                event.stopPropagation();
            }, { signal, capture: true });

            if (typeof ResizeObserver === 'function') { observer = new ResizeObserver(scheduleFit); observer.observe(viewEl); }
            if (locked && store && typeof store.onStats === 'function') {
                unsubscribe = store.onStats(() => {
                    if (statFrame || disposed) return;
                    statFrame = requestAnimationFrame(() => { statFrame = 0; if (!disposed) paintMeters(null); });
                });
            }
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            lifetime.abort();
            if (observer) observer.disconnect();
            cancelAnimationFrame(fitFrame);
            cancelAnimationFrame(statFrame);
            if (unsubscribe) unsubscribe();
            if (deps.tip && typeof deps.tip.off === 'function') deps.tip.off(uid + '-node');
            if (frame && frame.parentNode) frame.remove();
        }

        return { build, update, live, loads, onKey, dispose, scheduleFit, get root() { return el; }, get frame() { return frame; } };
    }

    // ---- section and tab -------------------------------------------------------------------------------------------------

    function create(deps) {
        let view = null;
        const ctxOf = snap => ({
            scopeHosts: snap.scopeHosts, hosts: snap.hosts, scope: snap.state.scope, query: snap.query, canMutate: snap.canMutate, canEditHosts: snap.canEditHosts,
            detailKey: snap.state.detail ? snap.state.detail.key : ''
        });
        function ensure(el) {
            const host = el.querySelector('[data-map-host]') || el;
            if (!view || view.root !== host || !view.frame || !host.contains(view.frame)) {
                if (view) view.dispose();
                view = makeView(deps, { locked: false });
                view.build(host);
            }
            return view;
        }
        function mount(el, opts) {
            const instance = makeView(deps, { locked: true });
            instance.build(el);
            const run = next => {
                const o = next || {};
                instance.update({ locked: { hostId: o.hostId, name: o.name || (o.stack && o.stack.name) || '', detail: o.stack || null }, query: '', canMutate: deps.canMutate ? deps.canMutate() : false, canEditHosts: false, detailKey: deps.state.detail ? deps.state.detail.key : '' });
            };
            run(opts);
            return { update: run, dispose: () => instance.dispose(), live: keys => instance.live(keys), loads: () => instance.loads() };
        }
        return {
            id: 'map',
            html: () => '<div class="dm-map" data-map-host></div>',
            patch(el, snap) { ensure(el).update(ctxOf(snap)); },
            live(el, keys) { if (view) view.live(keys); },
            loads: () => (view ? view.loads() : {}),
            action: () => false,
            key: event => (view ? view.onKey(event) : false),
            mount,
            dispose() { if (view) view.dispose(); view = null; }
        };
    }

    function mount(el, opts, deps) {
        return create(deps || { t: key => key, esc: value => String(value), views: { glyph: () => '' }, model: {}, state: { hosts: [], byHost: {}, stacks: {} }, store: {} }).mount(el, opts);
    }

    window.DockerManagerMap = { create, mount };
})();

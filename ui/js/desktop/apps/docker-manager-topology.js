/* Docker Manager topology: pure graph building and layout for the map (host level and stack level). A classic script
   (window.DockerManagerTopology) with no DOM work at load, so that scripts/test-docker-manager-ui.mjs can run it in a Node vm.
   Everything here is deterministic: the same input gives the same picture, with no clock, no randomness and no DOM.

     hostGraph(input)    input {hostId, containers, stacks, external, foldAfter}; stacks/external are the listing of the host. The result is
                         {level: 'host', nodes, edges, folded}: nodes are stacks (kind 'stack'), single containers ('single'), one folded node of
                         stopped singles ('fold'), port clusters ('port', one per owner) and networks shared by two or more owners ('network').
     stackGraph(input)   input {hostId, name, containers, stack}; stack may carry service_list (a draft stack has no containers). The result is
                         {level: 'stack', nodes, edges, draft}: services ('service'), port clusters, volumes and binds ('volume'|'bind') and
                         network chips ('network', lane 'top', edges of kind 'member' that are not drawn).
     layout(graph, size) -> {width, height, orientation, nodes: [{id, x, y, w, h}], edges: [{id, from, to, kind, hidden, path, x1, y1, x2, y2}],
                         blocks: [{id, x, y, w, h, count}]}   size {width} below 560 runs a stack level top-down.
     neighbours(graph, id) -> {nodes: [ids], edges: [ids]}   the whole connected path of a node (upstream and downstream, siblings stay out). */
(function () {
    'use strict';

    const BUILTIN_NETWORKS = new Set(['bridge', 'host', 'none']);
    const DEPENDS_LABEL = 'com.docker.compose.depends_on', SERVICE_LABEL = 'com.docker.compose.service';
    const MAX_STORAGE = 24, MAX_PORT_CHIPS = 4, DEFAULT_FOLD_AFTER = 120, FOLD_MIN = 3, PORT_BLOCK_MIN = 10, INLINE_CHIPS = 3, LANE = 8;
    const PAD = 28, COL_GAP = 120, ROW_GAP = 14, COMPACT_GAP = 12, BLOCK_GAP = 72, CHIP_GAP = 10, NARROW = 560, CHIP_ROW = 28, MIN_K = 0.7, MIN_K_NARROW = 0.6;
    // Node sizes (w x h). A port cluster's height follows its chips (portHeight).
    const SIZES = { stack: [232, 62], single: [232, 62], service: [232, 62], volume: [204, 40], bind: [204, 40], network: [184, 38], port: [148, 36], fold: [208, 44], compact: [208, 44] };

    const text = value => (value == null ? '' : String(value));
    const lower = value => text(value).toLowerCase();
    const array = value => (Array.isArray(value) ? value : []);
    const byText = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
    const cmpLabel = (a, b) => byText(lower(a.label), lower(b.label)) || byText(a.id, b.id);
    const idOf = c => text(c && (c.full_id || c.id));
    const nameOf = c => text(array(c && c.names)[0] || (c && c.id) || '').replace(/^\//, '');
    const serviceOf = c => text(c && (c.compose_service || (c.labels && c.labels[SERVICE_LABEL])));

    // ---- states ------------------------------------------------------------------------------------------------------

    const TONE_RANK = { ok: 0, idle: 0, warn: 1, bad: 2 };
    // Mirrors model.statusOf for the map: running is calm, restarting and unhealthy warn, a crash or dead is bad, stopped is idle.
    function toneOf(c) {
        const state = lower(c && c.state), health = lower(c && c.health);
        if (state === 'running') return health === 'unhealthy' ? 'warn' : 'ok';
        if (state === 'restarting') return 'warn';
        if (state === 'dead') return 'bad';
        if (state === 'exited') { const m = /^exited \((-?\d+)\)/i.exec(text(c && c.status).trim()); return m && Number(m[1]) !== 0 ? 'bad' : 'idle'; }
        return 'idle';
    }
    // The reason of a problem container as a code the map turns into words: restarting, unhealthy, dead or exited:<code>.
    function problemOf(c) {
        const state = lower(c && c.state);
        if (state === 'restarting') return 'restarting';
        if (state === 'dead') return 'dead';
        if (state === 'running') return lower(c && c.health) === 'unhealthy' ? 'unhealthy' : '';
        const m = state === 'exited' ? /^exited \((-?\d+)\)/i.exec(text(c && c.status).trim()) : null;
        return m && Number(m[1]) !== 0 ? 'exited:' + m[1] : '';
    }
    const firstProblem = list => { for (const c of list) { const p = problemOf(c); if (p) return p; } return ''; };
    const worst = tones => tones.reduce((out, tone) => ((TONE_RANK[tone] || 0) > (TONE_RANK[out] || 0) ? tone : out), 'idle');
    const STACK_TONE = { running: 'ok', partial: 'warn', error: 'bad', stopped: 'idle', draft: 'idle' };
    const isRunning = c => lower(c && c.state) === 'running';

    // Published ports of containers in the shape of stackModel.portLinks: one entry per public port and protocol.
    function portsOf(containers, service) {
        const seen = new Set(), out = [];
        for (const c of containers) {
            if (!isRunning(c)) continue;
            for (const p of array(c.ports)) {
                const pub = Number(p && (p.public || p.public_port)) || 0;
                if (!pub) continue;
                const proto = text(p.type || p.protocol || 'tcp'), key = pub + '/' + proto;
                if (seen.has(key)) continue;
                seen.add(key);
                out.push({ service: service || serviceOf(c), ip: text(p.ip), public_port: pub, private_port: Number(p.private || p.private_port) || 0, protocol: proto });
            }
        }
        return out.sort((a, b) => a.public_port - b.public_port);
    }
    function mergePorts(...lists) {
        const seen = new Set(), out = [];
        for (const list of lists) for (const p of array(list)) {
            const pub = Number(p && p.public_port) || 0, key = pub + '/' + text(p && p.protocol || 'tcp');
            if (!pub || seen.has(key)) continue;
            seen.add(key);
            out.push(p);
        }
        return out.sort((a, b) => a.public_port - b.public_port);
    }
    const networksOf = containers => [...new Set(containers.flatMap(c => array(c.networks).map(text).filter(Boolean)))].sort();
    // A port cluster is as wide as its chips (two columns of at most two rows): the chip width follows the digits of the label.
    const chipLabel = p => text(p && p.public_port) + (p && p.protocol && p.protocol !== 'tcp' ? '/' + p.protocol : '');
    const chipWidth = label => Math.round(label.length * 7.4 + 20);
    function portWidth(ports) {
        const items = ports.slice(0, MAX_PORT_CHIPS).map(p => chipWidth(chipLabel(p)));
        if (ports.length > MAX_PORT_CHIPS) items.push(chipWidth('+' + (ports.length - MAX_PORT_CHIPS)));
        const cols = [0, 0];
        items.forEach((w, i) => { cols[i % 2] = Math.max(cols[i % 2], w); });
        return Math.max(52, cols[0] + (cols[1] ? cols[1] + 4 : 0) + 18);
    }
    const portHeight = count => { const shown = Math.min(count, MAX_PORT_CHIPS), items = shown + (count > MAX_PORT_CHIPS ? 1 : 0), rows = Math.max(1, Math.ceil(items / 2)); return 14 + rows * 26 - 4; };

    function addNode(graph, node) { graph.nodes.push(node); graph.index[node.id] = node; return node; }
    function addEdge(graph, from, to, kind, hidden) {
        const id = 'e:' + from + '>' + to;
        if (graph.edgeIds.has(id)) return;
        graph.edgeIds.add(id);
        graph.edges.push({ id, from, to, kind: kind || 'link', hidden: !!hidden });
    }
    function newGraph(level) { return { level, nodes: [], edges: [], index: {}, edgeIds: new Set() }; }
    function finish(graph) { delete graph.edgeIds; return graph; }

    function portNode(graph, owner, ports, col) {
        if (!ports.length) return;
        const node = addNode(graph, { id: 'p:' + owner.id, kind: 'port', label: ports.map(p => p.public_port).join(' '), ports, col, tone: 'idle', owner: owner.id, h: portHeight(ports.length), w: portWidth(ports) });
        owner.portNode = node.id;
        addEdge(graph, node.id, owner.id, 'port');
    }

    // ---- host level -------------------------------------------------------------------------------------------------

    function hostGraph(input) {
        const o = input || {}, hostId = text(o.hostId), containers = array(o.containers).filter(c => c && typeof c === 'object');
        const graph = newGraph('host');
        graph.hostId = hostId;
        const byProject = new Map(), singles = [];
        for (const c of containers) {
            const project = text(c.compose_project);
            if (project) { if (!byProject.has(project)) byProject.set(project, []); byProject.get(project).push(c); } else singles.push(c);
        }
        const owners = [];
        const used = new Set();
        const listed = array(o.stacks).map(s => ({ s, managed: true })).concat(array(o.external).map(s => ({ s, managed: false })));
        for (const item of listed) {
            const name = text(item.s && item.s.name);
            if (!name || used.has(name)) continue;
            used.add(name);
            owners.push({ name, managed: item.managed, summary: item.s, containers: byProject.get(name) || [] });
        }
        for (const [name, list] of byProject) if (!used.has(name)) { used.add(name); owners.push({ name, managed: false, summary: null, containers: list }); }

        const ownerNodes = [];
        for (const owner of owners) {
            const running = owner.containers.filter(isRunning).length, summary = owner.summary || {};
            const total = Math.max(owner.containers.length, Number(summary.services && summary.services.total) || 0);
            const status = text(summary.status) || (running === 0 ? 'stopped' : running === owner.containers.length ? 'running' : 'partial');
            const tones = owner.containers.map(toneOf);
            const tone = owner.containers.length ? worst(tones.concat(STACK_TONE[status] === 'warn' ? ['warn'] : [])) : (STACK_TONE[status] || 'idle');
            const node = {
                id: 's:' + owner.name, kind: 'stack', label: owner.name, status, tone: status === 'error' ? 'bad' : tone, running, total, managed: owner.managed, draft: status === 'draft' && !owner.containers.length,
                key: hostId + '/' + owner.name, problem: firstProblem(owner.containers), containerIds: owner.containers.map(idOf), runningIds: owner.containers.filter(isRunning).map(idOf),
                ports: mergePorts(portsOf(owner.containers), summary.ports), networks: networksOf(owner.containers), images: [...new Set(owner.containers.map(c => text(c.image)))].sort()
            };
            node.search = lower([node.label, node.images.join(' '), node.networks.join(' '), node.ports.map(p => p.public_port).join(' ')].join(' '));
            ownerNodes.push(node);
        }
        const singleNodes = singles.map(c => {
            const tone = toneOf(c), node = {
                id: 'c:' + idOf(c), kind: 'single', label: nameOf(c), image: text(c.image), state: lower(c.state), tone, running: isRunning(c) ? 1 : 0, total: 1, key: hostId + '/' + idOf(c),
                problem: problemOf(c), containerIds: [idOf(c)], runningIds: isRunning(c) ? [idOf(c)] : [], ports: portsOf([c]), networks: networksOf([c]), images: [text(c.image)]
            };
            node.search = lower([node.label, node.image, node.networks.join(' '), node.ports.map(p => p.public_port).join(' ')].join(' '));
            return node;
        });
        // Many nodes: the stopped singles without a problem fold into one node.
        let folded = [];
        let keepSingles = singleNodes;
        if (ownerNodes.length + singleNodes.length > (Number(o.foldAfter) || DEFAULT_FOLD_AFTER)) {
            folded = singleNodes.filter(n => n.tone === 'idle' && n.state !== 'running' && n.state !== 'restarting');
            if (folded.length >= FOLD_MIN) { const gone = new Set(folded.map(n => n.id)); keepSingles = singleNodes.filter(n => !gone.has(n.id)); } else folded = [];
        }
        const members = ownerNodes.concat(keepSingles);
        // Networks shared by two or more owners (the built-in ones are never links).
        const byNetwork = new Map();
        for (const node of members) for (const net of node.networks) if (!BUILTIN_NETWORKS.has(net)) { if (!byNetwork.has(net)) byNetwork.set(net, []); byNetwork.get(net).push(node); }
        const shared = new Map([...byNetwork].filter(([, list]) => list.length >= 2));
        for (const node of members) node.linked = node.ports.length > 0 || node.networks.some(n => shared.has(n));
        // Many owners that have only ports and no shared network: a compact block of cards with their port chips inside, not a tall column of port boxes.
        const portOnly = members.filter(n => n.ports.length > 0 && !n.networks.some(x => shared.has(x)));
        if (portOnly.length >= PORT_BLOCK_MIN) for (const node of portOnly) { node.linked = false; node.inlinePorts = true; }
        for (const node of members) {
            node.col = 1;
            node.compact = !node.linked;
            node.order = (node.tone === 'bad' ? 0 : node.tone === 'warn' ? 1 : 2);
            addNode(graph, node);
        }
        for (const node of members) if (node.linked) portNode(graph, node, node.ports, 0);
        for (const [net, list] of [...shared].sort((a, b) => byText(a[0], b[0]))) {
            const id = 'n:' + net;
            addNode(graph, { id, kind: 'network', label: net, col: 2, tone: 'idle', count: list.length, search: lower(net), order: 0 });
            for (const node of list) addEdge(graph, node.id, id, 'net');
        }
        if (folded.length) {
            addNode(graph, { id: 'f:stopped', kind: 'fold', label: '', count: folded.length, col: 1, compact: true, tone: 'idle', containerIds: folded.map(n => n.containerIds[0]), search: '', order: 3 });
        }
        graph.folded = folded.length;
        return finish(graph);
    }

    // ---- stack level ------------------------------------------------------------------------------------------------

    function parseDepends(value) {
        return text(value).split(',').map(part => part.split(':')[0].trim()).filter(Boolean);
    }
    const shortVolume = (name, project) => {
        let label = text(name);
        if (project && label.startsWith(project + '_')) label = label.slice(project.length + 1);
        if (/^[0-9a-f]{40,}$/i.test(label)) label = label.slice(0, 12);
        return label;
    };

    function stackGraph(input) {
        const o = input || {}, hostId = text(o.hostId), name = text(o.name), containers = array(o.containers).filter(c => c && typeof c === 'object');
        const graph = newGraph('stack');
        graph.hostId = hostId;
        graph.name = name;
        const stack = o.stack || {};
        // The other owners on the host (stacks by project, singles by name) per network, for "also in ..." on the network chips.
        const alsoIn = new Map();
        for (const c of array(o.others)) {
            if (!c || typeof c !== 'object') continue;
            const owner = text(c.compose_project) || nameOf(c);
            if (!owner || owner === name) continue;
            for (const net of array(c.networks).map(text)) if (net && !BUILTIN_NETWORKS.has(net)) { if (!alsoIn.has(net)) alsoIn.set(net, new Set()); alsoIn.get(net).add(owner); }
        }
        const byService = new Map();
        for (const c of containers) { const s = serviceOf(c) || nameOf(c); if (!byService.has(s)) byService.set(s, []); byService.get(s).push(c); }
        const declared = new Map(array(stack.service_list).map(s => [text(s && s.name), s]).filter(([n]) => n));
        for (const n of declared.keys()) if (!byService.has(n)) byService.set(n, []);
        graph.draft = containers.length === 0;
        graph.serviceCount = byService.size;
        const names = [...byService.keys()].sort(byText);
        // depends_on: edge dependent -> dependency; depth 0 = nothing depends on the service (the entry points, next to the ports).
        const needs = new Map(names.map(n => [n, []]));
        for (const n of names) {
            const label = byService.get(n).map(c => c.labels && c.labels[DEPENDS_LABEL]).find(Boolean);
            for (const d of parseDepends(label)) if (d !== n && byService.has(d) && !needs.get(n).includes(d)) needs.get(n).push(d);
        }
        const depth = new Map(names.map(n => [n, 0]));
        for (let pass = 0; pass < names.length; pass++) {
            let changed = false;
            for (const n of names) for (const d of needs.get(n)) if (depth.get(d) < depth.get(n) + 1 && depth.get(n) + 1 <= names.length) { depth.set(d, depth.get(n) + 1); changed = true; }
            if (!changed) break;
        }
        const maxDepth = names.reduce((m, n) => Math.max(m, depth.get(n)), 0);
        const hasPorts = names.some(n => portsOf(byService.get(n), n).length);
        const firstCol = 1;
        const nets = new Map();
        for (const n of names) {
            const list = byService.get(n), spec = declared.get(n) || {}, running = list.filter(isRunning).length;
            const tone = list.length ? worst(list.map(toneOf)) : 'idle';
            const node = {
                id: 'svc:' + n, kind: 'service', label: n, image: text((list[0] && list[0].image) || spec.image), tone, running, total: list.length, missing: list.length === 0,
                problem: firstProblem(list), key: list.length ? hostId + '/' + idOf(list.find(isRunning) || list[0]) : '', containerIds: list.map(idOf), runningIds: list.filter(isRunning).map(idOf),
                ports: portsOf(list, n), networks: networksOf(list), col: firstCol + depth.get(n), order: 0, state: lower((list.find(isRunning) || list[0] || spec).state)
            };
            node.search = lower([n, node.image, node.networks.join(' '), node.ports.map(p => p.public_port).join(' ')].join(' '));
            addNode(graph, node);
            for (const net of node.networks) if (net !== 'none') { if (!nets.has(net)) nets.set(net, []); nets.get(net).push(node.id); }
        }
        for (const n of names) for (const d of needs.get(n)) addEdge(graph, 'svc:' + n, 'svc:' + d, 'dep');
        if (hasPorts) for (const n of names) portNode(graph, graph.index['svc:' + n], graph.index['svc:' + n].ports, 0);
        // Volumes and binds on the right; one node per volume or path, shared ones connect several services.
        const storageCol = firstCol + maxDepth + 1, storage = new Map();
        for (const n of names) for (const c of byService.get(n)) for (const m of array(c.mounts)) {
            const type = lower(m && m.type);
            if (type !== 'volume' && type !== 'bind') continue;
            const ref = type === 'volume' ? text(m.name) : text(m.source);
            if (!ref) continue;
            const key = type + ':' + ref;
            if (!storage.has(key)) storage.set(key, { type, ref, services: new Set(), dest: new Set() });
            storage.get(key).services.add(n);
            if (m.destination) storage.get(key).dest.add(text(m.destination));
        }
        const storageList = [...storage.values()].sort((a, b) => byText(a.type, b.type) || byText(lower(a.ref), lower(b.ref)));
        for (const item of storageList.slice(0, MAX_STORAGE)) {
            const id = (item.type === 'volume' ? 'vol:' : 'bind:') + item.ref;
            addNode(graph, { id, kind: item.type, label: item.type === 'volume' ? shortVolume(item.ref, name) : item.ref, ref: item.ref, dest: [...item.dest].sort(), col: storageCol, tone: 'idle', order: 0, search: lower(item.ref) });
            for (const s of [...item.services].sort(byText)) addEdge(graph, 'svc:' + s, id, 'vol');
        }
        graph.storageMore = Math.max(0, storageList.length - MAX_STORAGE);
        for (const [net, ids] of [...nets].sort((a, b) => byText(a[0], b[0]))) {
            const id = 'n:' + net;
            const also = alsoIn.has(net) ? [...alsoIn.get(net)].sort((a, b) => byText(lower(a), lower(b))) : [];
            addNode(graph, { id, kind: 'network', label: net, lane: 'top', tone: 'idle', count: ids.length, col: 0, search: lower(net), order: 0, alsoIn: also });
            for (const sid of ids) addEdge(graph, id, sid, 'member', true);
        }
        return finish(graph);
    }

    // ---- paths ------------------------------------------------------------------------------------------------------

    const adjacency = new WeakMap();
    function adjacencyOf(graph) {
        let adj = adjacency.get(graph);
        if (!adj) {
            adj = { out: new Map(), in: new Map() };
            for (const edge of graph.edges) {
                if (!adj.out.has(edge.from)) adj.out.set(edge.from, []);
                if (!adj.in.has(edge.to)) adj.in.set(edge.to, []);
                adj.out.get(edge.from).push(edge);
                adj.in.get(edge.to).push(edge);
            }
            adjacency.set(graph, adj);
        }
        return adj;
    }
    function neighbours(graph, id) {
        const nodes = new Set(), edges = new Set();
        if (!graph || !graph.index || !graph.index[id]) return { nodes: [], edges: [] };
        nodes.add(id);
        const adj = adjacencyOf(graph), start = graph.index[id];
        const walk = (dir, from, limit) => {
            const queue = [[from, 0]];
            while (queue.length) {
                const [current, d] = queue.shift();
                if (d >= limit) continue;
                for (const edge of adj[dir].get(current) || []) {
                    const next = dir === 'out' ? edge.to : edge.from;
                    edges.add(edge.id);
                    if (!nodes.has(next)) { nodes.add(next); queue.push([next, d + 1]); }
                }
            }
        };
        // A network chip marks its members only; every other node lights its whole path.
        walk('out', id, start.lane === 'top' ? 1 : Infinity);
        walk('in', id, Infinity);
        return { nodes: [...nodes], edges: [...edges] };
    }

    // ---- layout -----------------------------------------------------------------------------------------------------

    const sizeOf = node => {
        if (node.kind === 'virtual') return [LANE, LANE];
        const base = SIZES[node.compact ? (node.kind === 'fold' ? 'fold' : 'compact') : node.kind] || SIZES.stack;
        if (node.kind === 'port') return [node.w || base[0], node.h || base[1]];
        if (node.kind === 'network' && node.lane === 'top') return [Math.max(96, Math.min(244, Math.round(text(node.label).length * 8.2 + 96 + (node.alsoIn && node.alsoIn.length ? 22 : 0)))), 32];
        return base;
    };

    function barycentreOrder(columns, adj, key, passes) {
        const index = new Map();
        const reindex = col => col.forEach((id, i) => index.set(id, i));
        columns.forEach(reindex);
        const pass = (cols, refOf) => {
            for (const c of cols) {
                const col = columns[c], ref = refOf(c);
                if (!col || !ref) continue;
                const score = new Map();
                for (const id of col) {
                    const near = (adj.get(id) || []).filter(n => ref.has(n));
                    score.set(id, near.length ? near.reduce((sum, n) => sum + index.get(n), 0) / near.length : index.get(id));
                }
                col.sort((a, b) => score.get(a) - score.get(b) || index.get(a) - index.get(b) || byText(a, b));
                reindex(col);
            }
        };
        const sets = columns.map(col => new Set(col));
        const n = columns.length;
        for (let i = 0; i < passes; i++) {
            pass([...Array(Math.max(0, n - 1)).keys()].map(k => k + 1), c => sets[c - 1]);
            pass([...Array(Math.max(0, n - 1)).keys()].map(k => n - 2 - k), c => sets[c + 1]);
        }
        void key;
    }

    // The stack level picks the orientation that shows the picture larger in the viewport (always top-down in a narrow column).
    function layout(graph, size) {
        const o = size && size.orientation, width = Number(size && size.width) || 0, height = Number(size && size.height) || 0;
        if (o === 'v' || o === 'h') return build(graph, size, o === 'v');
        if (!graph || graph.level !== 'stack') return build(graph, size, false);
        if (width > 0 && width < NARROW) return build(graph, size, true);
        const wide = build(graph, size, false);
        if (!(width > 0 && height > 0)) return wide;
        const tall = build(graph, size, true), scale = r => Math.min(1, (width - 40) / r.width, (height - 40) / r.height), kmin = MIN_K;
        // The reading view never goes below kmin, so the orientation that spills less over the viewport wins (sideways spill counts triple: the wheel scrolls vertically).
        const spill = r => { const k = Math.min(1, Math.max(scale(r), kmin)); return Math.max(0, r.width * k - (width - 40)) * 3 + Math.max(0, r.height * k - (height - 40)); };
        const sw = spill(wide), st = spill(tall);
        if (sw > 0 || st > 0) return st + 40 < sw ? tall : wide;
        return scale(tall) > scale(wide) * 1.25 ? tall : wide;
    }

    function build(graph, size, vertical) {
        const g = graph || { level: 'host', nodes: [], edges: [] };
        const viewW = Number(size && size.width) || 0, viewH = Number(size && size.height) || 0;
        // A narrow host level keeps the port chips inside the cards of their owners instead of a column of their own.
        const narrowHost = g.level === 'host' && viewW > 0 && viewW < NARROW;
        const virt = new Map();
        const nodeOf = id => virt.get(id) || g.index[id];
        const inlineOwners = new Set(narrowHost ? g.nodes.filter(n => n.kind === 'port' && g.index[n.owner]).map(n => n.owner) : []);
        // L = axis of the columns (x, or y when vertical), O = axis inside a column.
        const sz = node => {
            const [w, h0] = sizeOf(node), h = inlineOwners.has(node.id) ? h0 + CHIP_ROW : h0;
            return vertical ? { l: h, o: w, w, h } : { l: w, o: h, w, h };
        };
        const top = g.nodes.filter(n => n.lane === 'top').sort(cmpLabel);
        const compact = g.nodes.filter(n => n.compact && n.lane !== 'top').sort((a, b) => (a.order - b.order) || cmpLabel(a, b));
        const compactIds = new Set(compact.map(n => n.id));
        const main = g.nodes.filter(n => n.lane !== 'top' && !compactIds.has(n.id) && !(narrowHost && n.kind === 'port'));
        const placed = new Map();

        // Columns (collapsed: empty ones vanish).
        const colKeys = [...new Set(main.map(n => n.col))].sort((a, b) => a - b);
        const columns = colKeys.map(k => main.filter(n => n.col === k).sort((a, b) => (a.order - b.order) || cmpLabel(a, b)).map(n => n.id));
        const inMain = new Set(main.map(n => n.id));
        // Routed lanes: an edge that skips columns gets one virtual node (a thin lane) in every column it crosses, so that it passes between the cards.
        const colOf = new Map();
        columns.forEach((col, i) => col.forEach(id => colOf.set(id, i)));
        const routes = new Map();
        const adj = new Map();
        const link = (x, y) => {
            if (!adj.has(x)) adj.set(x, []);
            if (!adj.has(y)) adj.set(y, []);
            adj.get(x).push(y);
            adj.get(y).push(x);
        };
        for (const e of g.edges) {
            if (e.hidden || !inMain.has(e.from) || !inMain.has(e.to)) continue;
            const a = colOf.get(e.from), b = colOf.get(e.to), chain = [e.from];
            if (b > a) for (let ci = a + 1; ci < b; ci++) {
                const id = 'v:' + e.id + '@' + ci;
                virt.set(id, { id, kind: 'virtual', edge: e.id });
                columns[ci].push(id);
                colOf.set(id, ci);
                chain.push(id);
            }
            chain.push(e.to);
            routes.set(e.id, chain);
            for (let i = 0; i + 1 < chain.length; i++) link(chain[i], chain[i + 1]);
        }
        barycentreOrder(columns, adj, null, 4);

        // Row thickness: a node and its port cluster share a slot; the anchor column is the fullest one that is not the ports.
        const portOf = new Map(main.filter(n => n.kind === 'port').map(n => [n.owner, n]));
        let anchor = 0, best = -1;
        columns.forEach((col, i) => { const count = col.filter(id => { const k = nodeOf(id).kind; return k !== 'port' && k !== 'virtual'; }).length; if (count > best) { best = count; anchor = i; } });
        const pos = new Map();
        const szId = id => sz(nodeOf(id));
        const centreOf = id => pos.get(id) + szId(id).o / 2;
        const gap = vertical ? 28 : ROW_GAP;
        // Anchor column packed in order, each slot as thick as the node or its port cluster.
        let cursor = 0;
        for (const id of columns[anchor] || []) {
            const own = szId(id).o, port = portOf.get(id), slot = Math.max(own, port ? sz(port).o : 0);
            pos.set(id, cursor + (slot - own) / 2);
            if (port) pos.set(port.id, cursor + (slot - sz(port).o) / 2);
            cursor += slot + gap;
        }
        const settle = (ci, ref) => {
            const col = columns[ci];
            let floor = -Infinity;
            for (const id of col) {
                const node = nodeOf(id), own = szId(id).o;
                let want;
                if (node.kind === 'port' && pos.has(node.owner)) want = pos.get(node.owner) + szId(node.owner).o / 2 - own / 2;
                else {
                    const near = (adj.get(id) || []).filter(n => ref.has(n) && pos.has(n));
                    want = near.length ? near.reduce((s, n) => s + centreOf(n), 0) / near.length - own / 2 : (floor === -Infinity ? 0 : floor);
                }
                const value = Math.max(want, floor);
                pos.set(id, value);
                floor = value + own + gap;
            }
        };
        for (let ci = anchor - 1; ci >= 0; ci--) settle(ci, new Set(columns[ci + 1]));
        for (let ci = anchor + 1; ci < columns.length; ci++) {
            // Ports of the owners in the anchor column were placed with them; every other column follows its left neighbour.
            settle(ci, new Set(columns[ci - 1]));
        }
        // A second pass from the right pulls a column back up when it drifted below what it is connected to; a last sweep per column keeps
        // the order and the gaps (nothing overlaps), and the port clusters follow their owners again.
        for (let ci = columns.length - 2; ci >= 0; ci--) {
            if (ci === anchor || columns[ci].some(id => nodeOf(id).kind === 'port')) continue;
            const ref = new Set(columns[ci + 1]);
            let ceiling = Infinity;
            for (let k = columns[ci].length - 1; k >= 0; k--) {
                const id = columns[ci][k], own = szId(id).o, near = (adj.get(id) || []).filter(n => ref.has(n) && pos.has(n));
                if (near.length) {
                    const want = near.reduce((sum, n) => sum + centreOf(n), 0) / near.length - own / 2;
                    if (want < pos.get(id)) pos.set(id, Math.min(want, ceiling - own));
                }
                ceiling = pos.get(id) - gap;
            }
            let floor = -Infinity;
            for (const id of columns[ci]) { const v = Math.max(pos.get(id), floor); pos.set(id, v); floor = v + szId(id).o + gap; }
        }
        columns.forEach((col, ci) => { if (col.some(id => nodeOf(id).kind === 'port')) settle(ci, new Set()); });
        let minO = Infinity, maxO = -Infinity;
        for (const id of pos.keys()) { const v = pos.get(id); minO = Math.min(minO, v); maxO = Math.max(maxO, v + szId(id).o); }
        if (!Number.isFinite(minO)) { minO = 0; maxO = 0; }
        // Column offsets along L.
        const colL = [];
        let lcur = 0;
        columns.forEach(col => {
            const thick = col.reduce((m, id) => Math.max(m, szId(id).l), 0);
            colL.push({ at: lcur, thick });
            lcur += thick + (vertical ? 76 : COL_GAP);
        });
        const mainL = columns.length ? lcur - (vertical ? 76 : COL_GAP) : 0, mainO = maxO - minO;
        const originO = PAD, originL = PAD;
        // Network chips on the top lane, wrapped to the content width.
        let topH = 0;
        const out = [];
        const contentW = (vertical ? mainO : mainL);
        const topWidth = Math.max(contentW, vertical ? 0 : 460);
        if (top.length) {
            let x = 0, y = 0, rowH = 32;
            for (const node of top) {
                const [w, h] = sizeOf(node);
                if (x > 0 && x + w > topWidth) { x = 0; y += rowH + 8; }
                placed.set(node.id, { id: node.id, x: PAD + x, y: PAD + y, w, h });
                x += w + CHIP_GAP;
            }
            topH = y + rowH + 28;
        }
        const mainTop = PAD + topH;
        for (const [ci, col] of columns.entries()) {
            for (const id of col) {
                const node = nodeOf(id);
                if (node.kind === 'virtual') continue;
                // Port clusters sit flush towards their owners (the end of the column), everything else is centred in its column.
                const s = sz(node), l = colL[ci].at + (node.kind === 'port' ? colL[ci].thick - s.l : (colL[ci].thick - s.l) / 2), o = pos.get(id) - minO;
                const x = vertical ? originO + o : originL + l, y = vertical ? mainTop + l : mainTop + o;
                const p = { id, x: Math.round(x), y: Math.round(y), w: s.w, h: s.h };
                if (inlineOwners.has(id)) p.chips = true;
                placed.set(id, p);
            }
        }
        let bodyW = vertical ? mainO : mainL, bodyH = vertical ? mainL : mainO;
        // The compact blocks: nodes without links in a grid, below the picture or (when that fits the viewport better) beside it. Cards that carry
        // their port chips inside form a block of their own, always below.
        const blocks = [];
        const plain = compact.filter(n => !(n.ports && n.ports.length)), withPorts = compact.filter(n => n.ports && n.ports.length);
        const cw = SIZES.compact[0], ch = SIZES.compact[1], headH = 32, cell = cw + COMPACT_GAP, rowH = ch + COMPACT_GAP;
        const gridW = (cols, w) => cols * (w + COMPACT_GAP) - COMPACT_GAP, gridH = (rows, h) => headH + rows * (h + COMPACT_GAP) - COMPACT_GAP;
        if (plain.length && !withPorts.length) {
            const below = { perRow: Math.max(1, Math.floor((Math.max(bodyW, 3 * cw + 2 * COMPACT_GAP) + COMPACT_GAP) / cell)) };
            below.cols = Math.min(below.perRow, plain.length);
            below.rows = Math.ceil(plain.length / below.perRow);
            const belowW = Math.max(bodyW, gridW(below.cols, cw)), belowH = columns.length ? bodyH + BLOCK_GAP + gridH(below.rows, ch) : gridH(below.rows, ch);
            // Beside the picture: as many columns as the height of the picture needs (one to three).
            const fitRows = Math.max(1, Math.floor((bodyH - headH + COMPACT_GAP) / rowH));
            const sideCols = Math.max(1, Math.min(3, Math.ceil(plain.length / fitRows)));
            const sideRows = Math.ceil(plain.length / sideCols);
            const sideW = bodyW + BLOCK_GAP * 0.75 + gridW(sideCols, cw), sideH = Math.max(bodyH, gridH(sideRows, ch));
            let beside = false;
            if (columns.length && !vertical && viewW > 0 && viewH > 0) {
                const kBelow = Math.min(1, (viewW - 40) / (belowW + 2 * PAD), (viewH - 40) / (belowH + 2 * PAD + topH)), kSide = Math.min(1, (viewW - 40) / (sideW + 2 * PAD), (viewH - 40) / (sideH + 2 * PAD + topH));
                beside = kSide > kBelow * 1.08;
            }
            if (beside) {
                const x0 = PAD + bodyW + BLOCK_GAP * 0.75, y0 = mainTop;
                plain.forEach((node, i) => { placed.set(node.id, { id: node.id, x: x0 + (i % sideCols) * cell, y: y0 + headH + Math.floor(i / sideCols) * rowH, w: cw, h: ch }); });
                blocks.push({ id: 'compact', x: x0, y: y0, w: gridW(Math.min(sideCols, plain.length), cw), h: gridH(sideRows, ch), count: plain.length });
                bodyW = bodyW + BLOCK_GAP * 0.75 + gridW(Math.min(sideCols, plain.length), cw);
                bodyH = Math.max(bodyH, gridH(sideRows, ch));
            } else {
                const startY = mainTop + (columns.length ? bodyH + BLOCK_GAP : 0);
                plain.forEach((node, i) => { placed.set(node.id, { id: node.id, x: PAD + (i % below.perRow) * cell, y: startY + headH + Math.floor(i / below.perRow) * rowH, w: cw, h: ch }); });
                blocks.push({ id: 'compact', x: PAD, y: startY, w: gridW(below.cols, cw), h: gridH(below.rows, ch), count: plain.length });
                bodyW = belowW;
                bodyH = startY + gridH(below.rows, ch) - mainTop;
            }
        } else if (compact.length) {
            const kMin = viewW > 0 && viewW < NARROW ? MIN_K_NARROW : MIN_K;
            const groups = [{ id: 'ports', list: withPorts, w: SIZES.stack[0], h: SIZES.stack[1] + CHIP_ROW - 8, chips: true }, { id: 'compact', list: plain, w: cw, h: ch, chips: false }].filter(x => x.list.length);
            let y = mainTop + (columns.length ? bodyH + BLOCK_GAP : 0);
            for (const grp of groups) {
                const step = grp.w + COMPACT_GAP, want = Math.max(bodyW, viewW > 0 ? viewW / kMin - 2 * PAD : 3 * step);
                const perRow = Math.max(1, Math.min(8, Math.floor((want + COMPACT_GAP) / step))), cols = Math.min(perRow, grp.list.length), rows = Math.ceil(grp.list.length / perRow);
                grp.list.forEach((node, i) => {
                    const p = { id: node.id, x: PAD + (i % perRow) * step, y: y + headH + Math.floor(i / perRow) * (grp.h + COMPACT_GAP), w: grp.w, h: grp.h };
                    if (grp.chips) p.chips = true;
                    placed.set(node.id, p);
                });
                blocks.push({ id: grp.id, x: PAD, y, w: gridW(cols, grp.w), h: gridH(rows, grp.h), count: grp.list.length });
                bodyW = Math.max(bodyW, gridW(cols, grp.w));
                y += gridH(rows, grp.h) + BLOCK_GAP * 0.6;
                bodyH = y - BLOCK_GAP * 0.6 - mainTop;
            }
        }
        for (const node of g.nodes) if (placed.has(node.id)) out.push(placed.get(node.id));
        const totalW = PAD * 2 + Math.max(bodyW, top.length ? topWidth : 0), totalH = mainTop + bodyH + PAD;

        // Edges: smooth paths between the sides of the nodes; the attachment points of one side are spread along it. An edge that crosses columns runs
        // straight through each crossed column on its lane and curves only in the gaps between the columns, so it never passes behind a card.
        const Lbase = vertical ? mainTop : originL, Obase = vertical ? originO : mainTop;
        const colStart = ci => Lbase + colL[ci].at, colEnd = ci => colStart(ci) + colL[ci].thick;
        const lane = new Map();
        for (const id of virt.keys()) lane.set(id, Obase + pos.get(id) - minO + LANE / 2);
        const sides = new Map();
        const visible = g.edges.filter(e => placed.has(e.from) && placed.has(e.to));
        const centre = id => { if (lane.has(id)) return lane.get(id); const p = placed.get(id); return vertical ? p.x + p.w / 2 : p.y + p.h / 2; };
        for (const e of visible) {
            if (e.hidden) continue;
            const route = routes.get(e.id) || [e.from, e.to];
            for (const [id, side, other] of [[e.from, 'out', route[1]], [e.to, 'in', route[route.length - 2]]]) {
                const key = id + '|' + side;
                if (!sides.has(key)) sides.set(key, []);
                sides.get(key).push({ edge: e, other });
            }
        }
        const attach = new Map();
        for (const [key, list] of sides) {
            const id = key.slice(0, key.lastIndexOf('|')), p = placed.get(id), span = vertical ? p.w : p.h;
            list.sort((a, b) => centre(a.other) - centre(b.other) || byText(a.edge.id, b.edge.id));
            const step = Math.min(10, Math.max(0, (span - 20) / Math.max(1, list.length)));
            list.forEach((item, i) => attach.set(item.edge.id + '|' + (key.endsWith('|out') ? 'out' : 'in'), (span / 2) + (i - (list.length - 1) / 2) * step));
        }
        const edgesOut = visible.map(e => {
            const a = placed.get(e.from), b = placed.get(e.to);
            if (e.hidden) return { id: e.id, from: e.from, to: e.to, kind: e.kind, hidden: true, path: '', x1: 0, y1: 0, x2: 0, y2: 0 };
            const so = attach.get(e.id + '|out'), si = attach.get(e.id + '|in'), route = routes.get(e.id);
            const oa = (vertical ? a.x : a.y) + so, ob = (vertical ? b.x : b.y) + si, la = vertical ? a.y + a.h : a.x + a.w, lb = vertical ? b.y : b.x;
            const pt = (l, o) => (vertical ? r(o) + ' ' + r(l) : r(l) + ' ' + r(o));
            const x1 = vertical ? oa : la, y1 = vertical ? la : oa, x2 = vertical ? ob : lb, y2 = vertical ? lb : ob;
            let path;
            if (route && colOf.has(e.from) && colOf.has(e.to) && colOf.get(e.to) > colOf.get(e.from)) {
                let pl = la, po = oa;
                path = 'M' + pt(pl, po);
                const run = l => { if (l > pl + 0.5) { path += 'L' + pt(l, po); pl = l; } };
                const hop = (nl, no) => { const mid = (nl - pl) / 2; path += 'C' + pt(pl + mid, po) + ' ' + pt(nl - mid, no) + ' ' + pt(nl, no); pl = nl; po = no; };
                run(colEnd(colOf.get(e.from)));
                for (let i = 1; i < route.length - 1; i++) {
                    const ci = colOf.get(route[i]);
                    hop(colStart(ci), lane.get(route[i]));
                    run(colEnd(ci));
                }
                hop(colStart(colOf.get(e.to)), ob);
                run(lb);
            } else {
                const d = Math.max(vertical ? 32 : 40, Math.abs(lb - la) * 0.5);
                path = 'M' + pt(la, oa) + 'C' + pt(la + d, oa) + ' ' + pt(lb - d, ob) + ' ' + pt(lb, ob);
            }
            return { id: e.id, from: e.from, to: e.to, kind: e.kind, hidden: false, path, x1: r(x1), y1: r(y1), x2: r(x2), y2: r(y2) };
        });
        return { width: Math.round(totalW), height: Math.round(totalH), orientation: vertical ? 'v' : 'h', nodes: out, edges: edgesOut, blocks };
    }
    const r = n => Math.round(n * 10) / 10;

    window.DockerManagerTopology = { hostGraph, stackGraph, layout, neighbours, BUILTIN_NETWORKS, SIZES, NARROW, MIN_K, MIN_K_NARROW, INLINE_CHIPS, CHIP_ROW };
})();

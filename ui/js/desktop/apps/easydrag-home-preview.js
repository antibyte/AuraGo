// EasyDrag flow pictures for the start page: the mini preview of a flow card, the icon chain of a
// template card and the large picture of the template preview. Pure markup, no names in the mini
// preview, so a long flow name or step label never breaks a picture.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};

    // The glyph of a step whose type the catalog does not know: by category.
    const CATEGORY_ICONS = Object.freeze({
        trigger: 'bolt', logic: 'git-branch', ai: 'sparkles', web: 'world-www', documents: 'file-text',
        notify: 'bell', smart_home: 'home-signal', planner: 'calendar-event', tool: 'tool'
    });
    const W = 300;
    const H = 132;
    // The side margin keeps the outer tiles clear of the card's checkbox and buttons.
    const PAD = 24;
    const MAX_COLUMNS = 5;
    const MAX_ROWS = 3;
    const MAX_TILES = 8;

    function catalogType(app, type) {
        return (app && app.catalog && app.catalog.types && type && app.catalog.types.get(type)) || null;
    }

    function category(value) {
        const name = String(value || '');
        return name.startsWith('tool:') ? 'tool' : name || 'tool';
    }

    // step is what a picture needs of a step: its category, glyph and name.
    function step(app, node) {
        const info = catalogType(app, node.type);
        const cat = category(node.category || (info && info.category));
        return { info, cat, icon: (info && info.icon) || CATEGORY_ICONS[cat] || 'tool', label: (info && info.label) || node.type || '' };
    }

    function iconOf(app) {
        return node => step(app, node).icon;
    }

    function n(value) { return Math.round(value * 10) / 10; }

    // columnsOf sorts the steps into columns by x (a gap wider than half a card starts a new one)
    // and each column by y. What does not fit is counted as hidden.
    function columnsOf(nodes) {
        const gap = ((ED.geometry && ED.geometry.NODE_W) || 200) / 2;
        const order = nodes.map((node, index) => index).sort((a, b) => nodes[a].x - nodes[b].x || nodes[a].y - nodes[b].y);
        const columns = [];
        let last = null;
        for (const index of order) {
            if (last === null || nodes[index].x - last > gap) columns.push([]);
            last = nodes[index].x;
            columns[columns.length - 1].push(index);
        }
        columns.forEach(column => column.sort((a, b) => nodes[a].y - nodes[b].y));
        const shown = [];
        let tiles = 0, hidden = 0;
        for (const column of columns) {
            const room = shown.length < MAX_COLUMNS ? Math.max(0, Math.min(MAX_ROWS, MAX_TILES - tiles)) : 0;
            const part = column.slice(0, room);
            hidden += column.length - part.length;
            tiles += part.length;
            if (part.length) shown.push(part);
        }
        // "+N" needs a place of its own: the last tile gives way when every column is taken.
        if (hidden && shown.length >= MAX_COLUMNS) {
            const tail = shown[shown.length - 1];
            hidden += tail.length;
            shown.pop();
        }
        return { shown, hidden };
    }

    // The tiles carry the soft light of the canvas cards: from the top, with a shade at the foot. Each
    // drawing owns its gradient, so no picture depends on another one staying in the document.
    let drawings = 0;
    function light(id) {
        return '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop class="ed-mini-stop-light" offset="0"></stop>' +
            '<stop class="ed-mini-stop-clear" offset="0.52"></stop><stop class="ed-mini-stop-shade" offset="1"></stop></linearGradient></defs>';
    }

    function wire(a, b, size, height) {
        const x1 = a.x + size, y1 = a.y + size / 2, x2 = b.x, y2 = b.y + size / 2;
        if (x2 > x1) {
            const dx = Math.max(8, (x2 - x1) * 0.55);
            return '<path d="M' + n(x1) + ' ' + n(y1) + ' C' + n(x1 + dx) + ' ' + n(y1) + ' ' + n(x2 - dx) + ' ' + n(y2) + ' ' + n(x2) + ' ' + n(y2) + '"></path>';
        }
        // A wire that runs back goes round below the tiles.
        const low = Math.min(height - 4, Math.max(y1, y2) + size * 0.95);
        return '<path d="M' + n(x1) + ' ' + n(y1) + ' C' + n(x1 + 22) + ' ' + n(y1) + ' ' + n(x1 + 14) + ' ' + n(low) + ' ' + n((x1 + x2) / 2) + ' ' + n(low) +
            ' S' + n(x2 - 22) + ' ' + n(y2) + ' ' + n(x2) + ' ' + n(y2) + '"></path>';
    }

    function glyph(name, x, y, size) {
        const box = size * 0.56;
        return ED.core.icon(name).replace(/^<svg class="[^"]*"/, '<svg class="ed-mini-glyph" x="' + n(x + (size - box) / 2) + '" y="' + n(y + (size - box) / 2) + '" width="' + n(box) + '" height="' + n(box) + '"');
    }

    // flow draws a flow as small icon tiles joined by wires. nodes: [{x, y, category, type}],
    // edges: [[from, to]] (without them the steps are chained from left to right), iconOf(node)
    // names a step's glyph; without it the tiles stay plain. room is the height (in the 300 x 132
    // drawing) to keep free at the foot, where a card lays its state chips over the picture.
    function flow(nodes, esc, edges, glyphOf, room) {
        const height = H - (room || 0);
        if (!nodes || !nodes.length) {
            return '<svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true"><rect class="ed-mini-empty" x="' + (W / 2 - 23) + '" y="' + (height / 2 - 23) + '" width="46" height="46" rx="12"></rect>' +
                '<path class="ed-mini-plus" d="M' + (W / 2 - 8) + ' ' + (height / 2) + 'h16M' + (W / 2) + ' ' + (height / 2 - 8) + 'v16"></path></svg>';
        }
        const { shown, hidden } = columnsOf(nodes);
        const count = shown.length + (hidden ? 1 : 0);
        const rows = Math.max(1, ...shown.map(column => column.length));
        let size = count <= 3 ? 48 : count === 4 ? 42 : 36;
        if (rows === 3) size = Math.min(size, room ? 26 : 32);
        else if (rows === 2 && room) size = Math.min(size, 40);
        const pitch = count > 1 ? Math.min((W - 2 * PAD - size) / (count - 1), size * 1.9) : 0;
        const left = (W - (size + pitch * (count - 1))) / 2;
        const rowPitch = size + (rows === 3 ? (room ? 5 : 9) : (room ? 8 : 16));
        const place = new Map();
        shown.forEach((column, c) => column.forEach((index, r) => {
            place.set(index, { x: left + c * pitch, y: height / 2 - size / 2 + (r - (column.length - 1) / 2) * rowPitch });
        }));
        const more = hidden ? { x: left + shown.length * pitch, y: height / 2 - size / 2 } : null;
        let pairs = Array.isArray(edges) && edges.length ? edges.filter(Array.isArray) : null;
        if (!pairs) {
            const order = nodes.map((node, index) => index).sort((a, b) => nodes[a].x - nodes[b].x);
            pairs = order.slice(1).map((index, i) => [order[i], index]);
        }
        const drawn = new Set();
        const ports = new Map();
        let lines = '';
        for (const [from, to] of pairs) {
            const a = place.get(from), b = place.get(to) || (nodes[to] ? more : null);
            if (!a || !b) continue;
            const key = from + '>' + (place.has(to) ? to : 'more');
            if (drawn.has(key)) continue;
            drawn.add(key);
            lines += wire(a, b, size, height);
            ports.set('o' + from, { x: a.x + size, y: a.y + size / 2 });
            ports.set(place.has(to) ? 'i' + to : 'i', { x: b.x, y: b.y + size / 2 });
        }
        const shine = 'ed-mini-light-' + (++drawings);
        const tiles = Array.from(place, ([index, at]) => {
            const node = nodes[index];
            const cat = category(node.category);
            const shape = ' x="' + n(at.x) + '" y="' + n(at.y) + '" width="' + size + '" height="' + size + '" rx="' + (cat === 'trigger' ? size / 2 : n(size * 0.27)) + '"';
            return '<g class="ed-mini-tile" data-cat="' + esc(cat) + '"><rect class="ed-mini-box"' + shape + '></rect><rect class="ed-mini-shine" fill="url(#' + shine + ')"' + shape + '></rect>' +
                (glyphOf ? glyph(glyphOf(node), at.x, at.y, size) : '') + '</g>';
        }).join('');
        const dots = Array.from(ports.values(), p => '<circle cx="' + n(p.x) + '" cy="' + n(p.y) + '" r="2.4"></circle>').join('');
        const rest = more ? '<g class="ed-mini-more"><circle cx="' + n(more.x + size / 2) + '" cy="' + n(more.y + size / 2) + '" r="' + n(size * 0.44) + '"></circle>' +
            '<text x="' + n(more.x + size / 2) + '" y="' + n(more.y + size / 2) + '" text-anchor="middle" dominant-baseline="central">+' + hidden + '</text></g>' : '';
        return '<svg viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">' + light(shine) + '<g class="ed-mini-wires">' + lines + '</g><g class="ed-mini-ports">' + dots + '</g>' + tiles + rest + '</svg>';
    }

    // tile is the HTML icon tile of a step.
    function tile(app, node) {
        const info = step(app, node);
        return '<span class="ed-tile ed-tpl-tile' + (info.info && info.info.trigger ? ' is-trigger' : '') + '" data-cat="' + ED.core.esc(info.cat) + '">' + ED.core.icon(info.icon) + '</span>';
    }

    // stepsOf is the template's steps; a server that sends none gets one step per category.
    function stepsOf(template) {
        if (Array.isArray(template.steps) && template.steps.length) return template.steps;
        return (template.categories || []).map((cat, i) => ({ type: '', category: cat, x: i * 300, y: 200 }));
    }

    // chain is the icon row of a template card: up to five tiles with arrows.
    function chain(app, template) {
        const steps = stepsOf(template).slice().sort((a, b) => a.x - b.x || a.y - b.y);
        const shown = steps.length > 5 ? steps.slice(0, 4) : steps;
        const arrow = '<span class="ed-tpl-arrow">' + ED.core.icon('chevron-right') + '</span>';
        return '<div class="ed-tpl-chain" aria-hidden="true">' + shown.map(node => tile(app, node)).join(arrow) +
            (steps.length > 5 ? arrow + '<span class="ed-tpl-rest">+' + (steps.length - 4) + '</span>' : '') + '</div>';
    }

    // picture is the large view of a template: its steps by column, each with its name, and the
    // connections between neighbouring columns. A branch carries its port word.
    function picture(app, template) {
        const steps = stepsOf(template);
        const links = Array.isArray(template.links) ? template.links : [];
        const columns = [];
        const gap = ((ED.geometry && ED.geometry.NODE_W) || 200) / 2;
        let last = null;
        steps.map((node, index) => index).sort((a, b) => steps[a].x - steps[b].x || steps[a].y - steps[b].y).forEach(index => {
            if (last === null || steps[index].x - last > gap) columns.push([]);
            last = steps[index].x;
            columns[columns.length - 1].push(index);
        });
        const portWord = index => {
            const link = links.find(row => row.to === index && row.port && row.port !== 'out');
            if (!link) return '';
            const key = 'easydrag.ui.port_' + link.port;
            return '<span class="ed-tpl-port">' + ED.core.esc(ED.core.tr(app.t, key, link.port)) + '</span>';
        };
        const arrow = '<li class="ed-tpl-link" aria-hidden="true">' + ED.core.icon('chevron-right') + '</li>';
        return '<ol class="ed-tpl-picture">' + columns.map(column => '<li class="ed-tpl-column">' + column.map(index =>
            '<div class="ed-tpl-step">' + portWord(index) + tile(app, steps[index]) + '<span class="ed-tpl-name">' + ED.core.esc(step(app, steps[index]).label) + '</span></div>').join('') + '</li>').join(arrow) + '</ol>';
    }

    ED.homePreview = { flow, chain, picture, iconOf, stepsOf, step, CATEGORY_ICONS };
})();

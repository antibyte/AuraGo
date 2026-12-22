// Pure geometry of the form designer: snapping, alignment, hit tests and view math. Rectangles are { x, y, w, h }.
(function () {
    'use strict';
    const MARGIN = 16;
    const SPACING = 8;
    const AXES = { x: { pos: 'x', size: 'w', cross: 'y', span: 'h' }, y: { pos: 'y', size: 'h', cross: 'x', span: 'w' } };
    const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
    const copy = r => ({ x: r.x, y: r.y, w: r.w, h: r.h });
    // start, center, end
    const lines = (r, axis) => {
        const a = AXES[axis];
        return [r[a.pos], r[a.pos] + r[a.size] / 2, r[a.pos] + r[a.size]];
    };
    // Centers of odd sizes fall between pixels, so half a pixel still counts as aligned.
    const holds = (anchor, value, target) => Math.abs(value - target) < (anchor === 1 ? 0.75 : 0.25);

    function bbox(rects) {
        if (!rects.length) return { x: 0, y: 0, w: 0, h: 0 };
        const x = Math.min(...rects.map(r => r.x));
        const y = Math.min(...rects.map(r => r.y));
        return { x, y, w: Math.max(...rects.map(r => r.x + r.w)) - x, h: Math.max(...rects.map(r => r.y + r.h)) - y };
    }
    function contains(outer, inner) {
        return inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w &&
            inner.y + inner.h <= outer.y + outer.h;
    }
    function intersects(a, b) {
        return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    }

    // Later rectangles lie on top. A container only answers where nothing else does.
    function hit(rects, x, y, isContainer) {
        let container = -1;
        for (let i = rects.length - 1; i >= 0; i--) {
            const r = rects[i];
            if (x < r.x || y < r.y || x >= r.x + r.w || y >= r.y + r.h) continue;
            if (!isContainer?.(r, i)) return i;
            if (container < 0) container = i;
        }
        return container;
    }
    // Containers are picked only when fully enclosed, everything else as soon as it is touched.
    function pick(rects, box, isContainer) {
        const area = { x: Math.min(box.x, box.x + box.w), y: Math.min(box.y, box.y + box.h), w: Math.abs(box.w), h: Math.abs(box.h) };
        const found = [];
        rects.forEach((r, i) => {
            if (isContainer?.(r, i) ? contains(area, r) : intersects(area, r)) found.push(i);
        });
        return found;
    }

    // The elements sharing a row (axis x) or column (axis y) with box, ordered along the axis. A frame around the
    // box is no neighbor, and neither is what lies inside another neighbor.
    function neighbors(box, others, axis) {
        const a = AXES[axis];
        const row = others.filter(r => r[a.cross] < box[a.cross] + box[a.span] && box[a.cross] < r[a.cross] + r[a.span] &&
            !contains(r, box));
        return row.filter((r, i) => !row.some((o, j) => j !== i && contains(o, r) && (!contains(r, o) || j < i)))
            .sort((p, q) => p[a.pos] - q[a.pos]);
    }
    // Neighboring pairs with free room between them.
    function pairs(row, axis) {
        const a = AXES[axis];
        const out = [];
        for (let i = 1; i < row.length; i++) {
            const p = row[i - 1], q = row[i];
            const from = p[a.pos] + p[a.size], to = q[a.pos];
            const blocked = row.some(r => r !== p && r !== q && r[a.pos] < to && r[a.pos] + r[a.size] > from);
            if (to > from && !blocked) out.push({ a: p, b: q, from, to, size: to - from });
        }
        return out;
    }

    function positions(box, others, area, axis) {
        const a = AXES[axis];
        const size = box[a.size], limit = area[a.size];
        const out = [];
        for (const other of others) {
            for (const target of lines(other, axis)) out.push(target, target - size / 2, target - size);
        }
        out.push((limit - size) / 2, MARGIN, limit - MARGIN - size);
        const row = neighbors(box, others, axis);
        for (const gap of pairs(row, axis)) {
            out.push(gap.b[a.pos] + gap.b[a.size] + gap.size, gap.a[a.pos] - gap.size - size);
            // Between the two, when the room divides evenly.
            const rest = gap.size - size;
            if (rest > 0 && rest % 2 === 0) out.push(gap.from + rest / 2);
        }
        return out;
    }

    function snapAxis(box, others, area, axis, grid, reach) {
        const a = AXES[axis];
        const wanted = box[a.pos], max = area[a.size] - box[a.size];
        let best = null;
        for (const candidate of positions(box, others, area, axis)) {
            const p = Math.round(candidate);
            if (p < 0 || p > max || Math.abs(candidate - wanted) > reach) continue;
            if (best === null || Math.abs(candidate - wanted) < best.distance) {
                best = { p, distance: Math.abs(candidate - wanted) };
            }
        }
        if (best) return best.p;
        return grid > 0 ? Math.round(wanted / grid) * grid : Math.round(wanted);
    }

    // Guide lines of one axis for the given anchors (0 start, 1 center, 2 end) of box.
    function guidesFor(box, others, area, axis, anchors) {
        const a = AXES[axis];
        const other = axis === 'x' ? 'y' : 'x';
        const b = AXES[other];
        const found = new Map();
        const add = (at, from, to) => {
            const key = Math.round(at);
            const guide = found.get(key);
            if (!guide) found.set(key, { axis, at: key, from, to });
            else Object.assign(guide, { from: Math.min(guide.from, from), to: Math.max(guide.to, to) });
        };
        const own = lines(box, axis);
        for (const anchor of anchors) {
            for (const r of others) {
                for (const target of lines(r, axis)) {
                    if (holds(anchor, own[anchor], target)) {
                        add(target, Math.min(box[b.pos], r[b.pos]), Math.max(box[b.pos] + box[b.size], r[b.pos] + r[b.size]));
                    }
                }
            }
            const limit = area[a.size];
            const fixed = [MARGIN, limit / 2, limit - MARGIN][anchor];
            if (holds(anchor, own[anchor], fixed)) add(fixed, 0, area[b.size]);
        }
        return [...found.values()];
    }

    // The gaps next to the box that are as wide as another one beside them.
    function equalGaps(box, others, axis) {
        const a = AXES[axis];
        const row = neighbors(box, others, axis);
        row.push(box);
        row.sort((p, q) => p[a.pos] - q[a.pos]);
        const all = pairs(row, axis);
        const before = all.find(g => g.b === box), after = all.find(g => g.a === box);
        const found = new Set();
        const match = (p, q) => {
            if (p && q && p.size === q.size) found.add(p).add(q);
        };
        match(before, after);
        if (before) match(all.find(g => g.b === before.a), before);
        if (after) match(after, all.find(g => g.a === after.b));
        const b = AXES[axis === 'x' ? 'y' : 'x'];
        return [...found].map(g => {
            const low = Math.max(g.a[b.pos], g.b[b.pos]);
            const high = Math.min(g.a[b.pos] + g.a[b.size], g.b[b.pos] + g.b[b.size]);
            // Both overlap the box, though not necessarily each other.
            const at = low < high ? (low + high) / 2 : box[b.pos] + box[b.size] / 2;
            return { axis, from: g.from, to: g.to, at: Math.round(at), size: g.size };
        });
    }

    // box is the wanted place. A locked axis ('x' moves sideways only) leaves the other coordinate untouched.
    function snapMove(box, others, area, o = {}) {
        const { grid = 8, reach = 5, off = false, axis = '' } = o;
        const out = { x: Math.round(box.x), y: Math.round(box.y), w: box.w, h: box.h };
        const free = ['x', 'y'].filter(id => !axis || axis === id);
        for (const id of free) {
            const a = AXES[id];
            if (!off) out[id] = snapAxis(out, others, area, id, grid, reach);
            out[id] = clamp(out[id], 0, Math.max(0, area[a.size] - out[a.size]));
        }
        if (off) return { x: out.x, y: out.y, guides: [], gaps: [] };
        return {
            x: out.x, y: out.y,
            guides: ['x', 'y'].flatMap(id => guidesFor(out, others, area, id, [0, 1, 2])),
            gaps: ['x', 'y'].flatMap(id => equalGaps(out, others, id))
        };
    }

    // The nearest alignment of a single edge, else the grid.
    function snapEdge(value, others, area, axis, grid, reach) {
        const limit = area[AXES[axis].size];
        const targets = [MARGIN, limit / 2, limit - MARGIN];
        for (const r of others) targets.push(...lines(r, axis));
        let best = null;
        for (const target of targets) {
            const distance = Math.abs(target - value);
            if (distance <= reach && (best === null || distance < Math.abs(best - value))) best = target;
        }
        if (best !== null) return Math.round(best);
        return grid > 0 ? Math.round(value / grid) * grid : Math.round(value);
    }

    // box is the wanted rectangle and edges ('n', 'se', ...) says which of its sides move.
    function snapResize(box, edges, others, area, o = {}) {
        const { grid = 8, reach = 5, off = false, ratio = 0, min = { w: 8, h: 8 } } = o;
        const out = copy(box);
        const side = {};
        for (const id of ['x', 'y']) {
            const a = AXES[id];
            const low = id === 'x' ? 'w' : 'n', high = id === 'x' ? 'e' : 's';
            const dir = edges.includes(high) ? 1 : edges.includes(low) ? -1 : 0;
            const fixed = Math.round(dir < 0 ? box[a.pos] + box[a.size] : box[a.pos]);
            if (!dir) {
                out[a.pos] = Math.round(box[a.pos]);
                out[a.size] = Math.round(box[a.size]);
                continue;
            }
            side[id] = {
                a, dir, fixed, least: min[a.size], most: dir > 0 ? area[a.size] - fixed : fixed,
                edge: dir > 0 ? box[a.pos] + box[a.size] : box[a.pos]
            };
        }
        const snap = id => off ? Math.round(side[id].edge) : snapEdge(side[id].edge, others, area, id, grid, reach);
        const length = id => (snap(id) - side[id].fixed) * side[id].dir;
        const sizes = {};
        if (ratio > 0 && side.x && side.y) {
            // The larger of the two wishes leads and keeps its snapping; the other side follows.
            const { x, y } = side;
            const wide = Math.abs(x.edge - x.fixed) >= Math.abs(y.edge - y.fixed) * ratio;
            let w = wide ? length('x') : length('y') * ratio;
            w = Math.max(w, x.least, y.least * ratio);
            w = Math.min(w, x.most, y.most * ratio);
            sizes.x = Math.round(w);
            sizes.y = Math.min(Math.round(w / ratio), y.most);
        } else {
            for (const id of Object.keys(side)) {
                sizes[id] = Math.min(Math.max(length(id), side[id].least), side[id].most);
            }
        }
        for (const id of Object.keys(side)) {
            const { a, dir, fixed } = side[id];
            out[a.size] = sizes[id];
            out[a.pos] = dir > 0 ? fixed : fixed - sizes[id];
        }
        out.guides = off ? [] : Object.keys(side).flatMap(id => guidesFor(out, others, area, id, [side[id].dir > 0 ? 2 : 0]));
        return out;
    }

    function align(rects, how) {
        const b = bbox(rects);
        return rects.map(r => {
            const out = copy(r);
            if (how === 'left') out.x = b.x;
            else if (how === 'center') out.x = Math.round(b.x + (b.w - r.w) / 2);
            else if (how === 'right') out.x = b.x + b.w - r.w;
            else if (how === 'top') out.y = b.y;
            else if (how === 'middle') out.y = Math.round(b.y + (b.h - r.h) / 2);
            else if (how === 'bottom') out.y = b.y + b.h - r.h;
            return out;
        });
    }
    // Equal gaps between the first and the last element of the row; the result keeps the input order.
    function spread(rects, axis) {
        const a = AXES[axis];
        const out = rects.map(copy);
        if (out.length < 3) return out;
        const order = [...out].sort((p, q) => p[a.pos] - q[a.pos] || p[a.size] - q[a.size]);
        const first = order[0], last = order[order.length - 1];
        const used = order.reduce((sum, r) => sum + r[a.size], 0);
        const gap = (last[a.pos] + last[a.size] - first[a.pos] - used) / (order.length - 1);
        const start = first[a.pos];
        let before = 0;
        order.forEach((r, i) => {
            r[a.pos] = Math.round(start + before + gap * i);
            before += r[a.size];
        });
        return out;
    }
    function same(rects, side) {
        return rects.map(r => ({ ...copy(r), [side]: rects[0][side] }));
    }
    // Proportional resize of a group from one bounding box to another.
    function scale(rects, from, to) {
        const sx = to.w / (from.w || 1), sy = to.h / (from.h || 1);
        return rects.map(r => ({
            x: Math.round(to.x + (r.x - from.x) * sx), y: Math.round(to.y + (r.y - from.y) * sy),
            w: Math.max(8, Math.round(r.w * sx)), h: Math.max(8, Math.round(r.h * sy))
        }));
    }

    // A place for a new element: below the selected one, right of it, the first gap from the top left, else a cascade.
    function freeSpot(rects, size, area, near) {
        const free = (x, y) => x >= 0 && y >= 0 && x + size.w <= area.w && y + size.h <= area.h &&
            !rects.some(r => intersects({ x: x - SPACING, y: y - SPACING, w: size.w + 2 * SPACING, h: size.h + 2 * SPACING }, r));
        const up = n => Math.ceil(n / SPACING) * SPACING;
        if (near) {
            for (const spot of [{ x: near.x, y: up(near.y + near.h + SPACING) }, { x: up(near.x + near.w + SPACING), y: near.y }]) {
                if (free(spot.x, spot.y)) return spot;
            }
        }
        for (let y = MARGIN; y + size.h <= area.h; y += SPACING) {
            for (let x = MARGIN; x + size.w <= area.w; x += SPACING) {
                if (free(x, y)) return { x, y };
            }
        }
        const cascade = length => {
            const max = Math.max(0, length);
            return Math.min(max, MARGIN + (MARGIN * rects.length) % Math.max(MARGIN, max));
        };
        return { x: cascade(area.w - size.w), y: cascade(area.h - size.h) };
    }

    // Screen pixels: the place for the action bar that hides the least, preferring the ones next to the selection.
    function placeBar({ sel, bar, view, win, others = [] }) {
        const gap = 10, edge = 8;
        const center = sel.x + sel.w / 2 - bar.w / 2;
        const columns = [center, sel.x + sel.w - bar.w, sel.x];
        const places = [];
        for (const top of [sel.y + sel.h + gap, sel.y - gap - bar.h]) {
            for (const left of columns) places.push([left, top]);
        }
        places.push([center, win.y + win.h + gap], [center, win.y - gap - bar.h]);
        const covered = (a, b) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) *
            Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
        let best = null;
        for (const [left, top] of places) {
            const at = {
                x: Math.round(clamp(left, edge, Math.max(edge, view.w - bar.w - edge))),
                y: Math.round(clamp(top, edge, Math.max(edge, view.h - bar.h - edge))), w: bar.w, h: bar.h
            };
            // Being pushed onto the selection itself is worse than hiding a neighbor.
            const cost = others.reduce((sum, r) => sum + covered(at, r), 0) + 4 * covered(at, sel);
            if (!best || cost < best.cost) best = { left: at.x, top: at.y, cost };
        }
        return { left: best.left, top: best.top };
    }

    // A view maps world points to the screen: screen = world * zoom + (x, y). bottom is kept free for the hint line.
    const zoomLimit = zoom => clamp(zoom, 0.2, 4);
    function fitView(win, view, o = {}) {
        const { pad = 48, bottom = 40, max = 1 } = o;
        const height = view.h - bottom;
        const zoom = zoomLimit(Math.min(max, (view.w - 2 * pad) / (win.w || 1), (height - 2 * pad) / (win.h || 1)));
        return {
            x: Math.round((view.w - win.w * zoom) / 2 - win.x * zoom),
            y: Math.round((height - win.h * zoom) / 2 - win.y * zoom), zoom
        };
    }
    function zoomAt(view, point, zoom) {
        const next = zoomLimit(zoom);
        const factor = next / view.zoom;
        return { x: point.x - (point.x - view.x) * factor, y: point.y - (point.y - view.y) * factor, zoom: next };
    }

    window.WasBasIDE.designerGeometry = {
        bbox, contains, intersects, hit, pick, snapMove, snapResize, align, spread, same, scale, freeSpot, placeBar, fitView, zoomAt
    };
})();

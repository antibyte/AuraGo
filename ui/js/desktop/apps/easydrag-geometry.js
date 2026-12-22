// EasyDrag geometry: card sizes, port positions, wire curves, hit tests and viewport math.
// Pure functions in world coordinates; screen = world * zoom + (view.x, view.y).
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};

    const NODE_W = 232;
    const NODE_H = 80;
    const PORT_TOP = 28;
    const PORT_PITCH = 24;
    // COL_PITCH is the distance from one column of laid-out cards to the next: it leaves 128 px
    // between two cards, room for a wire's count pill ("5 Einträge") with wire on both sides.
    const COL_PITCH = 360;
    const GRID = 8;
    const MIN_ZOOM = 0.25;
    const MAX_ZOOM = 2;

    function nodeHeight(outputCount) {
        return Math.max(NODE_H, 2 * PORT_TOP + (outputCount - 1) * PORT_PITCH);
    }

    // portPoint returns the world position of a port. side is "in" or "out".
    function portPoint(position, side, index, outputCount, inputCount) {
        const h = nodeHeight(Math.max(outputCount || 0, inputCount || 0));
        if (side === 'in') {
            const y = inputCount > 1 ? PORT_TOP + (index || 0) * PORT_PITCH : h / 2;
            return { x: position.x, y: position.y + y };
        }
        const y = outputCount > 1 ? PORT_TOP + index * PORT_PITCH : h / 2;
        return { x: position.x + NODE_W, y: position.y + y };
    }

    // A wire leaves a port and enters one horizontally. Forward it is one cubic whose handles grow with
    // the distance. Backward (the target left of the source) one cubic would run through both cards, so
    // the wire takes three pieces: a turn down or up to a free lane, a straight run back, and a turn in.
    // The lane lies halfway between the ports when there is room between them, else under both cards.
    const BACK_HANDLE = 56;
    const BACK_GAP = 128;
    const BACK_DROP = 88;

    function forwardOffset(a, b) {
        return Math.max(36, Math.min(240, (b.x - a.x) * 0.5 + Math.min(60, Math.abs(b.y - a.y) * 0.2)));
    }

    function pt(x, y) { return { x, y }; }

    function cubic(a, b, handle) { return [a, pt(a.x + handle, a.y), pt(b.x - handle, b.y), b]; }

    // leadOf is the straight run a wire makes before it curves. A source point with a lead (the width of
    // the labels beside its card's outputs) keeps its wires level until they have passed those labels,
    // as far as the target leaves room.
    function leadOf(a, b) {
        if (!a.lead) return 0;
        return b.x >= a.x ? Math.max(0, Math.min(a.lead, b.x - a.x - 40)) : a.lead;
    }

    // line is the straight piece from a to b written as a cubic, so every caller samples it like a curve.
    function line(a, b) {
        const dx = (b.x - a.x) / 3;
        const dy = (b.y - a.y) / 3;
        return [a, pt(a.x + dx, a.y + dy), pt(b.x - dx, b.y - dy), b];
    }

    // curve is the bent part of the wire: one cubic forward, three pieces backward.
    function curve(a, b) {
        if (b.x >= a.x) return [cubic(a, b, forwardOffset(a, b))];
        const lane = Math.abs(b.y - a.y) >= BACK_GAP ? (a.y + b.y) / 2 : Math.max(a.y, b.y) + BACK_DROP;
        const from = pt(a.x, lane);
        const to = pt(b.x, lane);
        return [
            [a, pt(a.x + BACK_HANDLE, a.y), pt(a.x + BACK_HANDLE, lane), from],
            line(from, to),
            [to, pt(b.x - BACK_HANDLE, lane), pt(b.x - BACK_HANDLE, b.y), b]
        ];
    }

    // wireParts splits the wire from a to b into its lead (or null) and the bent part after it.
    function wireParts(a, b) {
        const lead = leadOf(a, b);
        const start = lead ? pt(a.x + lead, a.y) : a;
        return { lead: lead ? line(a, start) : null, start, bent: curve(start, b) };
    }

    function segments(a, b) {
        const parts = wireParts(a, b);
        return parts.lead ? [parts.lead, ...parts.bent] : parts.bent;
    }

    function r(v) { return Math.round(v * 10) / 10; }

    function xy(p) { return r(p.x) + ' ' + r(p.y); }

    function curveTo(s) { return ' C' + xy(s[1]) + ' ' + xy(s[2]) + ' ' + xy(s[3]); }

    function wirePath(a, b) {
        const parts = wireParts(a, b);
        const list = parts.bent;
        const bent = list.length === 1 ? curveTo(list[0]) : curveTo(list[0]) + ' L' + xy(list[1][3]) + curveTo(list[2]);
        return 'M' + xy(a) + (parts.lead ? ' L' + xy(parts.start) : '') + bent;
    }

    // previewPath is the wire that follows the pointer while connecting: always one cubic, so it ends
    // exactly at the pointer and does not jump to the backward shape under it.
    function previewPath(a, b) {
        const lead = b.x >= a.x ? leadOf(a, b) : 0;
        const start = lead ? pt(a.x + lead, a.y) : a;
        const handle = b.x >= start.x ? forwardOffset(start, b) : Math.max(48, Math.min(240, (start.x - b.x) * 0.5 + 80));
        return 'M' + xy(a) + (lead ? ' L' + xy(start) : '') + curveTo(cubic(start, b, handle));
    }

    function at(s, t) {
        const u = 1 - t;
        const w0 = u * u * u;
        const w1 = 3 * u * u * t;
        const w2 = 3 * u * t * t;
        const w3 = t * t * t;
        return pt(w0 * s[0].x + w1 * s[1].x + w2 * s[2].x + w3 * s[3].x, w0 * s[0].y + w1 * s[1].y + w2 * s[2].y + w3 * s[3].y);
    }

    // bezierPoint is the point at t (0 to 1) along the whole wire, each piece taking an equal share.
    function bezierPoint(a, b, t) {
        const list = segments(a, b);
        const scaled = Math.max(0, Math.min(1, t)) * list.length;
        const i = Math.min(list.length - 1, Math.floor(scaled));
        return at(list[i], scaled - i);
    }

    // wireMidpoint is the middle of the bent part; on a backward wire the middle of its straight run.
    function wireMidpoint(a, b) {
        const bent = wireParts(a, b).bent;
        return at(bent[(bent.length - 1) / 2], 0.5);
    }

    // wirePointAtX is the point of a forward wire above or below x (x only grows along it).
    function wirePointAtX(a, b, x) {
        if (b.x < a.x) return wireMidpoint(a, b);
        const parts = wireParts(a, b);
        if (x <= parts.start.x) return pt(x, a.y);
        const s = parts.bent[0];
        let lo = 0;
        let hi = 1;
        for (let i = 0; i < 24; i++) {
            const mid = (lo + hi) / 2;
            if (at(s, mid).x < x) lo = mid; else hi = mid;
        }
        return at(s, (lo + hi) / 2);
    }

    // wireBounds is the box around a wire's control points; the curve never leaves it.
    function wireBounds(a, b) {
        let x1 = Infinity; let y1 = Infinity; let x2 = -Infinity; let y2 = -Infinity;
        segments(a, b).forEach(s => s.forEach(p => { x1 = Math.min(x1, p.x); y1 = Math.min(y1, p.y); x2 = Math.max(x2, p.x); y2 = Math.max(y2, p.y); }));
        return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
    }

    function distanceToSegment(p, a, b) {
        const vx = b.x - a.x;
        const vy = b.y - a.y;
        const len = vx * vx + vy * vy;
        const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / len)) : 0;
        const x = a.x + t * vx;
        const y = a.y + t * vy;
        return Math.hypot(p.x - x, p.y - y);
    }

    // distanceToWire approximates the distance from p to the wire curve.
    function distanceToWire(p, a, b) {
        let best = Infinity;
        segments(a, b).forEach(seg => {
            let prev = seg[0];
            for (let i = 1; i <= 24; i++) {
                const next = at(seg, i / 24);
                best = Math.min(best, distanceToSegment(p, prev, next));
                prev = next;
            }
        });
        return best;
    }

    function nodeRect(position, outputCount) {
        return { x: position.x, y: position.y, w: NODE_W, h: nodeHeight(outputCount) };
    }

    function contains(rect, p) {
        return p.x >= rect.x && p.x <= rect.x + rect.w && p.y >= rect.y && p.y <= rect.y + rect.h;
    }

    function intersects(a, b) {
        return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
    }

    function normalizeRect(a, b) {
        return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.abs(b.x - a.x), h: Math.abs(b.y - a.y) };
    }

    function bounds(rects) {
        if (!rects.length) return null;
        let minX = Infinity; let minY = Infinity; let maxX = -Infinity; let maxY = -Infinity;
        rects.forEach(rc => {
            minX = Math.min(minX, rc.x); minY = Math.min(minY, rc.y);
            maxX = Math.max(maxX, rc.x + rc.w); maxY = Math.max(maxY, rc.y + rc.h);
        });
        return { x: minX, y: minY, w: maxX - minX, h: maxY - minY };
    }

    // clampZoom keeps the zoom in range; a value that is not a finite number becomes 1.
    function clampZoom(z) { return typeof z === 'number' && isFinite(z) ? Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)) : 1; }

    // fit returns the view that shows box inside a viewport of size, with padding.
    function fit(box, size, padding, maxZoom) {
        if (!box) return { x: size.w / 2, y: size.h / 2, zoom: 1 };
        const pad = padding == null ? 64 : padding;
        const zoom = clampZoom(Math.min((size.w - pad * 2) / Math.max(box.w, 1), (size.h - pad * 2) / Math.max(box.h, 1), maxZoom || 1));
        return {
            x: (size.w - box.w * zoom) / 2 - box.x * zoom,
            y: (size.h - box.h * zoom) / 2 - box.y * zoom,
            zoom
        };
    }

    // zoomAt changes the zoom and keeps the world point under the screen point fixed.
    function zoomAt(view, zoom, screen) {
        const z = clampZoom(zoom);
        const wx = (screen.x - view.x) / view.zoom;
        const wy = (screen.y - view.y) / view.zoom;
        return { x: screen.x - wx * z, y: screen.y - wy * z, zoom: z };
    }

    function toWorld(view, p) { return { x: (p.x - view.x) / view.zoom, y: (p.y - view.y) / view.zoom }; }
    function toScreen(view, p) { return { x: p.x * view.zoom + view.x, y: p.y * view.zoom + view.y }; }
    function snap(v) { return Math.round(v / GRID) * GRID; }

    // freeSpot finds a position near want that does not overlap existing cards.
    function freeSpot(want, rects) {
        const candidate = { x: snap(want.x), y: snap(want.y) };
        for (let i = 0; i < 40; i++) {
            const box = { x: candidate.x, y: candidate.y, w: NODE_W, h: NODE_H };
            if (!rects.some(rc => intersects(box, { x: rc.x - 16, y: rc.y - 16, w: rc.w + 32, h: rc.h + 32 }))) return candidate;
            candidate.y += NODE_H + 32;
        }
        return candidate;
    }

    ED.geometry = {
        NODE_W, NODE_H, PORT_TOP, PORT_PITCH, COL_PITCH, GRID, MIN_ZOOM, MAX_ZOOM,
        nodeHeight, portPoint, wirePath, previewPath, bezierPoint, wirePointAtX, wireMidpoint, wireBounds, distanceToWire, nodeRect, contains, intersects,
        normalizeRect, bounds, clampZoom, fit, zoomAt, toWorld, toScreen, snap, freeSpot
    };
})();

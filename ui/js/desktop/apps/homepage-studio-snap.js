/* Pure snapping for the free-form editor: edges, centres, frame, equal gaps and
   equal sizes. Plain rects {x,y,w,h} in design px, no DOM, fully deterministic. */
(function () {
    'use strict';

    const EPS = 1e-6;
    const AX = { x: { p: 'x', s: 'w' }, y: { p: 'y', s: 'h' } };
    const other = axis => axis === 'x' ? 'y' : 'x';
    const lo = (r, a) => r[AX[a].p];
    const len = (r, a) => r[AX[a].s];
    const hi = (r, a) => lo(r, a) + len(r, a);
    const mid = (r, a) => lo(r, a) + len(r, a) / 2;
    const num = (v, d) => Number.isFinite(Number(v)) ? Number(v) : d;
    const norm = r => ({ x: num(r && r.x, 0), y: num(r && r.y, 0), w: Math.max(0, num(r && r.w, 0)), h: Math.max(0, num(r && r.h, 0)) });
    const frameRect = f => ({ x: num(f && f.x, 0), y: num(f && f.y, 0), w: Math.max(0, num(f && f.w, 0)), h: Math.max(0, num(f && f.h, 0)) });

    // Overlap of two rects along one axis (negative: the distance between them).
    const overlap = (a, b, axis) => Math.min(hi(a, axis), hi(b, axis)) - Math.max(lo(a, axis), lo(b, axis));
    // Distance between a box and a target along the axis perpendicular to `axis`.
    const near = (box, target, axis) => Math.max(0, -overlap(box, target, other(axis)));
    // Position on `axis` for a marker between two rects: middle of their common range, else of their centres.
    const crossMid = (a, b, axis) => {
        const c = other(axis), o = overlap(a, b, c);
        return o > 0 ? Math.max(lo(a, c), lo(b, c)) + o / 2 : (mid(a, c) + mid(b, c)) / 2;
    };

    // Candidate order: distance, then kind (same edge type 0, equal gap .5, mixed 1), then the
    // nearest target, then real objects before the frame, then target order.
    function better(a, b) {
        if (!b) return true;
        const da = Math.abs(a.d), db = Math.abs(b.d);
        if (Math.abs(da - db) > EPS) return da < db;
        if (a.kind !== b.kind) return a.kind < b.kind;
        if (Math.abs(a.near - b.near) > EPS) return a.near < b.near;
        if (a.frame !== b.frame) return a.frame < b.frame;
        if (a.src !== b.src) return a.src < b.src;
        return a.d < b.d;
    }

    // The three snap lines (start, centre, end) of every target plus the frame.
    function lines(targets, frame, axis) {
        const out = [];
        targets.forEach((r, i) => [lo(r, axis), mid(r, axis), hi(r, axis)].forEach((c, type) => out.push({ c, type, src: i, frame: 0, rect: r })));
        [0, len(frame, axis) / 2, len(frame, axis)].forEach((c, type) => out.push({ c, type, src: -1, frame: 1, rect: frame }));
        return out;
    }

    function gapCandidates(box, targets, axis, t) {
        const pos = lo(box, axis), size = len(box, axis), centre = pos + size / 2, c = other(axis);
        const row = targets.map((r, i) => ({ r, i })).filter(o => overlap(box, o.r, c) > 0)
            .sort((a, b) => lo(a.r, axis) - lo(b.r, axis) || a.i - b.i);
        const pairs = [], sizes = [];
        for (let k = 0; k + 1 < row.length; k++) {
            const g = lo(row[k + 1].r, axis) - hi(row[k].r, axis);
            if (g > EPS) { pairs.push({ a: row[k], b: row[k + 1], g }); if (!sizes.some(v => Math.abs(v - g) < EPS)) sizes.push(g); }
        }
        let L = null, R = null;
        row.forEach(o => {
            if (hi(o.r, axis) <= centre + EPS && (!L || hi(o.r, axis) > hi(L.r, axis) + EPS)) L = o;
            if (lo(o.r, axis) >= centre - EPS && (!R || lo(o.r, axis) < lo(R.r, axis) - EPS)) R = o;
        });
        const out = [];
        const add = (x, l, r) => {
            if (Math.abs(x - pos) <= t + EPS) out.push({ d: x - pos, kind: .5, near: 0, frame: 0, src: (l || r).i, gap: { l, r, x }, pairs });
        };
        if (L && R && lo(R.r, axis) - hi(L.r, axis) - size >= 0) add(Math.round((hi(L.r, axis) + lo(R.r, axis) - size) / 2), L, R);
        if (L) sizes.forEach(g => add(hi(L.r, axis) + g, L, null));
        if (R) sizes.forEach(g => add(lo(R.r, axis) - g - size, null, R));
        return out;
    }

    function snapAxis(box, targets, frame, t, axis, tm = t) {
        let best = null;
        const edges = [lo(box, axis), mid(box, axis), hi(box, axis)];
        lines(targets, frame, axis).forEach(line => {
            const n = line.frame ? 0 : near(box, line.rect, axis);
            edges.forEach((e, type) => {
                const d = line.c - e;
                if (Math.abs(d) > (line.type === type ? t : tm) + EPS) return;
                const cand = { d, kind: line.type === type ? 0 : 1, near: n, frame: line.frame, src: line.src };
                if (better(cand, best)) best = cand;
            });
        });
        gapCandidates(box, targets, axis, t).forEach(cand => { if (better(cand, best)) best = cand; });
        return best;
    }

    // Guides: one per snap line that a given edge touches, merged across all aligned objects.
    function guidesFor(axis, rect, edges, targets, frame) {
        const c = other(axis), map = new Map();
        lines(targets, frame, axis).forEach(line => {
            if (!edges.some(e => Math.abs(line.c - e) < .5)) return;
            const from = line.frame ? 0 : lo(line.rect, c), to = line.frame ? len(frame, c) : hi(line.rect, c);
            const key = Math.round(line.c * 2);
            const g = map.get(key) || { axis, pos: line.c, from: lo(rect, c), to: hi(rect, c) };
            g.from = Math.min(g.from, from);
            g.to = Math.max(g.to, to);
            map.set(key, g);
        });
        return [...map.values()].sort((a, b) => a.pos - b.pos);
    }

    function gapMarkers(axis, pick, box, targets) {
        const { l, r, x } = pick.gap, size = len(box, axis), out = [], seen = new Set();
        const add = (from, to, at) => {
            const key = from + ':' + to + ':' + at;
            if (to - from > EPS && !seen.has(key)) { seen.add(key); out.push({ axis, from, to, at }); }
        };
        const news = [];
        if (l) news.push({ from: hi(l.r, axis), to: x, at: crossMid(l.r, box, axis) });
        if (r) news.push({ from: x + size, to: lo(r.r, axis), at: crossMid(r.r, box, axis) });
        news.forEach(m => add(m.from, m.to, m.at));
        news.forEach(m => pick.pairs.forEach(p => {
            if (Math.abs(p.g - (m.to - m.from)) < .5) add(hi(p.a.r, axis), lo(p.b.r, axis), crossMid(p.a.r, p.b.r, axis));
        }));
        return out;
    }

    function move(o) {
        const none = { dx: 0, dy: 0, guides: [], gaps: [] };
        if (!o || o.disabled) return none;
        const box = norm(o.box), frame = frameRect(o.frame), t = Math.max(0, num(o.t, 0));
        const tm = o.tMixed == null ? t : Math.min(t, Math.max(0, num(o.tMixed, t)));
        const targets = (o.targets || []).map(norm);
        const d = { x: 0, y: 0 }, picks = {};
        ['x', 'y'].forEach(axis => {
            if (o.lock === axis) return;
            const pick = snapAxis(box, targets, frame, t, axis, tm);
            if (pick) { picks[axis] = pick; d[axis] = pick.d; }
        });
        const final = { x: box.x + d.x, y: box.y + d.y, w: box.w, h: box.h };
        const guides = [], gaps = [];
        ['x', 'y'].forEach(axis => {
            if (!picks[axis]) return;
            guides.push(...guidesFor(axis, final, [lo(final, axis), mid(final, axis), hi(final, axis)], targets, frame));
            if (picks[axis].gap) gaps.push(...gapMarkers(axis, picks[axis], final, targets));
        });
        return { dx: d.x, dy: d.y, guides, gaps };
    }

    // Best new size of one axis. `raw` is the unsnapped size, h the handle direction (-1 start, 1 end).
    function snapSize(rect, rawRect, targets, frame, t, axis, raw, h, fc, tm = t) {
        const pos = lo(rect, axis), size = len(rect, axis), centre = pos + size / 2, k = fc ? 2 : 1;
        const edges = fc ? [{ e: centre - raw / 2, end: 0 }, { e: centre + raw / 2, end: 1 }]
            : h > 0 ? [{ e: pos + raw, end: 1 }] : [{ e: pos + size - raw, end: 0 }];
        let best = null;
        lines(targets, frame, axis).forEach(line => {
            const n = line.frame ? 0 : near(rawRect, line.rect, axis);
            edges.forEach(edge => {
                const delta = line.c - edge.e;
                const same = line.type === (edge.end ? 2 : 0);
                if (Math.abs(delta) > (same ? t : tm) + EPS) return;
                const cand = { d: delta, grow: k * (edge.end ? 1 : -1) * delta, kind: same ? 0 : 1, near: n, frame: line.frame, src: line.src };
                if (better(cand, best)) best = cand;
            });
        });
        targets.forEach((r, i) => {
            const grow = len(r, axis) - raw;
            if (Math.abs(grow) / k > t + EPS) return;
            const cand = { d: grow / k, grow, kind: 0, near: near(rawRect, r, axis), frame: 0, src: i, size: len(r, axis) };
            if (better(cand, best)) best = cand;
        });
        return best;
    }

    function resize(o) {
        const rect = norm(o.rect), handle = String(o.handle || ''), frame = frameRect(o.frame);
        const min = Math.max(1, num(o.min, 8)), t = Math.max(0, num(o.t, 0)), fc = !!o.fromCenter;
        const tm = o.tMixed == null ? t : Math.min(t, Math.max(0, num(o.tMixed, t)));
        const targets = (o.targets || []).map(norm);
        const hs = { x: handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0, y: handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0 };
        const delta = { x: num(o.dx, 0), y: num(o.dy, 0) };
        const ratio = rect.h > 0 ? rect.w / rect.h : 1;
        const keep = !!o.keepRatio && rect.w > 0 && rect.h > 0 && (hs.x || hs.y);
        const raw = {};
        ['x', 'y'].forEach(a => { raw[a] = len(rect, a) + (hs[a] ? hs[a] * delta[a] * (fc ? 2 : 1) : 0); });
        const lowest = a => a === 'x' ? (keep ? Math.max(min, min * ratio) : min) : (keep ? Math.max(min, min / ratio) : min);
        const dom = keep ? (hs.x && hs.y ? (Math.abs(delta.x) / rect.w >= Math.abs(delta.y) / rect.h ? 'x' : 'y') : (hs.x ? 'x' : 'y')) : '';
        const size = { x: len(rect, 'x'), y: len(rect, 'y') };
        const picks = {}, sizes = [];
        const rawRect = { x: rect.x, y: rect.y, w: Math.max(min, raw.x), h: Math.max(min, raw.y) };
        ['x', 'y'].forEach(a => {
            if (!hs[a] || (keep && a !== dom)) return;
            let next = Math.max(lowest(a), raw[a]);
            if (!o.disabled) {
                const pick = snapSize(rect, rawRect, targets, frame, t, a, next, hs[a], fc, tm);
                if (pick) { picks[a] = pick; next = Math.max(lowest(a), next + pick.grow); }
            }
            size[a] = next;
        });
        if (keep) {
            if (dom === 'x') size.y = size.x / ratio; else size.x = size.y * ratio;
        }
        const out = {};
        ['x', 'y'].forEach(a => {
            const pos = lo(rect, a), old = len(rect, a);
            const changes = hs[a] || keep;
            const s = changes ? Math.max(1, Math.round(size[a])) : old;
            let p = pos;
            if (changes) p = fc || !hs[a] ? Math.round(pos + old / 2 - s / 2) : hs[a] > 0 ? Math.round(pos) : Math.round(pos + old) - s;
            out[a] = { p, s };
        });
        const result = { x: out.x.p, y: out.y.p, w: out.x.s, h: out.y.s };
        const guides = [];
        ['x', 'y'].forEach(a => {
            if (!picks[a]) return;
            if (picks[a].size != null) sizes.push({ axis: a, value: picks[a].size });
            const edges = fc ? [lo(result, a), hi(result, a)] : [hs[a] > 0 ? hi(result, a) : lo(result, a)];
            guides.push(...guidesFor(a, result, edges, targets, frame));
        });
        return { rect: result, guides, sizes };
    }

    function distances(sel, other, frame) {
        const s = norm(sel), out = [];
        const push = (axis, from, to, at) => { if (to - from > EPS) out.push({ axis, from, to, at, value: to - from }); };
        if (other) {
            const o = norm(other);
            ['x', 'y'].forEach(axis => {
                const c = crossMid(s, o, axis);
                if (hi(s, axis) <= lo(o, axis)) push(axis, hi(s, axis), lo(o, axis), c);
                else if (hi(o, axis) <= lo(s, axis)) push(axis, hi(o, axis), lo(s, axis), c);
                else {
                    push(axis, Math.min(lo(s, axis), lo(o, axis)), Math.max(lo(s, axis), lo(o, axis)), c);
                    push(axis, Math.min(hi(s, axis), hi(o, axis)), Math.max(hi(s, axis), hi(o, axis)), c);
                }
            });
            return out;
        }
        const f = frameRect(frame);
        push('x', f.x, s.x, mid(s, 'y'));
        push('x', hi(s, 'x'), f.x + f.w, mid(s, 'y'));
        push('y', f.y, s.y, mid(s, 'x'));
        push('y', hi(s, 'y'), f.y + f.h, mid(s, 'x'));
        return out;
    }

    window.HomepageStudioSnap = { move, resize, distances };
})();

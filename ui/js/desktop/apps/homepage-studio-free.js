/* Free layout core of the Homepage Studio editor. Pure: no DOM, no dependency on Blocks.
   It compiles freely placed items to responsive CSS grid, derives the automatic phone layout and
   converts structured sections to free ones. All emitted numbers are integers or fixed literals.
   The output for a given model is part of the saved file format and must never change (plan A8).

   toFree(block, page, measures, helpers?)
     helpers (optional): { accentInk(page) -> '#rrggbb', mix(a, b, pct) -> '#rrggbb' } where mix returns
     pct percent of colour a over colour b. Without them luminance-based ink and sRGB mixing are
     computed locally with the same formulas as Blocks.
     measures = { d, t, m }, each { width, h, roles } as returned by canvas.measureOffscreen
     (width = paper width, h = section height, both in layout px). t and m are optional.
     roles[key] = { rect:[x,y,w,h] (layout px relative to the section top-left), fontSize } with these keys:
       hero:    image, eyebrow, title, text, cta            split: image, title, text, cta (only if the block has label)
       banner:  title, cta                                   contact: title, text, cta
       gallery: image, image2, image3
       leaf blocks: inner (the .inner box incl. its padding-block), main (main text element font),
                    body (body text font), cta (button element: rect and font, used instead of inner for 'button')
     Font sizes are used as keys main/title/text/cta/body (fontSize only). */
(function () {
    'use strict';

    const REF = { t: 720, m: 350 };
    const GUTTER = { d: 24, t: 24, m: 20 };
    const BPS = ['d', 't', 'm'];
    const BOXES = ['feature', 'price', 'contact', 'banner'];
    const NOT_AUTO = ['shape', 'image', 'icon', 'button', 'divider'];
    const HEAD_LED = ['heading', 'quote', 'stat', 'faq', 'feature', 'price', 'contact', 'banner'];
    const TEXT_LED = ['text', 'list', 'steps', 'button'];
    const LEVEL = { hero: 'h1', heading: 'h2', split: 'h2', banner: 'h2', contact: 'h3', feature: 'h3', price: 'h3' };
    const HEAD_SIZE = { h1: 64, h2: 44, h3: 30 };
    const CONVERTIBLE = ['hero', 'split', 'banner', 'contact', 'gallery', 'heading', 'text', 'quote', 'list', 'steps',
        'button', 'divider', 'image', 'feature', 'price', 'stat', 'faq', 'columns', 'thirds'];
    const MOVED = ['border', 'edge', 'elevation', 'glass', 'fill2', 'angle', 'opacity'];
    const REJECT = ['inset', 'gap', 'ratio', 'valign', 'stack', 'layout', 'crop', 'shadow', 'tabletPad', 'mobilePad'];
    const SECTION_KEYS = ['visible', 'edgeShape', 'fill2', 'angle', 'glass', 'elevation', 'opacity'];
    const ROLES = {
        heading: [['main', ':is(h1,h2,h3)']], text: [['main', 'p']], quote: [['main', 'blockquote'], ['cite', 'cite']],
        stat: [['main', '.number'], ['body', 'p']], button: [['main', '.cta']], list: [['main', 'li']], steps: [['main', 'li']],
        faq: [['main', 'summary'], ['body', 'p']], image: [['caption', 'figcaption']],
        banner: [['main', ':is(h1,h2,h3)'], ['cta', '.cta']],
        feature: [['main', ':is(h1,h2,h3)'], ['body', 'p'], ['cta', '.cta']],
        contact: [['main', ':is(h1,h2,h3)'], ['body', 'p'], ['cta', '.cta']],
        price: [['main', ':is(h1,h2,h3)'], ['body', 'p'], ['cta', '.cta'], ['number', '.number']]
    };
    const DEFAULTS = {
        heading: [560, 60], text: [480, 110], quote: [560, 140], list: [360, 120], steps: [360, 120], button: [180, 52],
        divider: [480, 16], image: [420, 300], gallery: [720, 300], feature: [320, 260], price: [320, 300], stat: [220, 140],
        faq: [560, 120], contact: [480, 220], banner: [720, 160], shape: [200, 200], icon: [48, 48]
    };

    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const round = Math.round;
    const items = section => (section && section.cols && section.cols[0]) || [];
    const frameD = item => (item.f && item.f.d) || [0, 0, 1, 1];
    const copy = v => v == null || typeof v !== 'object' ? v : JSON.parse(JSON.stringify(v));
    const bottomOf = r => r[1] + r[3];
    // Every value this module stores passes through these: whole numbers inside the validator limits, never -0 or NaN.
    const whole = (v, lo, hi) => (clamp(Number.isFinite(v) ? round(v) : lo, lo, hi) + 0);
    const rectN = r => [whole(r[0], -4000, 5600), whole(r[1], 0, 12000), whole(r[2], 1, 6000), whole(r[3], 1, 6000)];
    const heightN = v => whole(v, 40, 6000);

    const isAuto = type => !NOT_AUTO.includes(type);
    const isBox = item => BOXES.includes(item.type) || !!(item.bg || item.tint || item.accent ||
        (item.design && (item.design.border || item.design.fill2 || item.design.glass)));
    const isContainer = item => (item.type === 'shape' && item.kind !== 'line') || item.type === 'image' || isBox(item);

    function visibleAt(item, bp) {
        const v = item.design && item.design.visible;
        if (!v || v === 'all') return true;
        const device = { d: 'desktop', t: 'tablet', m: 'mobile' }[bp];
        if (v === 'desktop' || v === 'tablet' || v === 'mobile') return v === device;
        return v.toLowerCase() !== 'no' + device;
    }

    function mode(section, bp) {
        if (bp === 'd') return 'manual';
        return items(section).some(it => it.f && it.f[bp]) ? 'manual' : 'auto';
    }

    function refWidth(section, bp) {
        return bp === 'd' ? section.w : bp === 't' ? (mode(section, 't') === 'manual' ? REF.t : section.w) : REF.m;
    }

    function unit(bp, md, cw, w) {
        if (bp === 'd') return Math.min(1, (cw - 48) / w);
        if (bp === 't') return md === 'manual' ? (cw - 48) / REF.t : Math.min(1, (cw - 48) / w);
        return Math.min(1.25, (cw - 40) / REF.m);
    }

    function origin(bp, md, cw, w) {
        const ref = bp === 'd' ? w : bp === 't' ? (md === 'manual' ? REF.t : w) : REF.m;
        return (cw - ref * unit(bp, md, cw, w)) / 2;
    }

    // ---- reading order and containment (C2) --------------------------------------------------------
    function contains(a, b, tol = 4) {
        return a[0] - tol <= b[0] && a[1] - tol <= b[1] && b[0] + b[2] <= a[0] + a[2] + tol && b[1] + b[3] <= a[1] + a[3] + tol;
    }
    const containsBand = (a, b) => b[1] >= a[1] - 4 && b[1] + b[3] <= a[1] + a[3] + 4;

    // idx ascending. The parent is the smallest container below the item in z-order whose frame contains it.
    function tree(its, idx) {
        const kids = new Map(), roots = [];
        for (const i of idx) {
            const it = its[i];
            if (it.bleed === 'all') continue;
            const r = frameD(it);
            let best = -1, area = Infinity;
            for (const j of idx) {
                if (j >= i) break;
                const o = its[j];
                if (o.bleed === 'all' || !isContainer(o)) continue;
                const q = frameD(o);
                if (!(o.bleed === 'x' ? containsBand(q, r) : contains(q, r))) continue;
                if (q[2] * q[3] <= area) { best = j; area = q[2] * q[3]; }
            }
            if (best < 0) roots.push(i);
            else (kids.get(best) || kids.set(best, []).get(best)).push(i);
        }
        const sub = i => (kids.get(i) || []).reduce((all, c) => all.concat(sub(c)), [i]);
        return { kids, roots, sub };
    }

    function cutter(its) {
        const fr = i => frameD(its[i]);
        function split(list, axis, frac) {
            const p = axis === 'y' ? 1 : 0, s = axis === 'y' ? 3 : 2;
            const spans = list.map(i => {
                const a = fr(i)[p], z = a + fr(i)[s];
                const shrink = Math.max(2, frac * (z - a));
                let lo = a + shrink, hi = z - shrink;
                if (hi <= lo) lo = hi = (a + z) / 2;
                return { i, lo, hi };
            }).sort((a, b) => a.lo - b.lo || a.i - b.i);
            const groups = [];
            let cur = null;
            for (const v of spans) {
                if (cur && v.lo < cur.hi) { cur.m.push(v.i); cur.hi = Math.max(cur.hi, v.hi); }
                else { cur = { hi: v.hi, m: [v.i] }; groups.push(cur); }
            }
            return groups.map(g => g.m);
        }
        const cut = list => {
            if (!list.length) return { type: 'pile', children: [] };
            if (list.length === 1) return { type: 'leaf', i: list[0] };
            for (const frac of [0, .15, .3]) {
                let g = split(list, 'y', frac);
                if (g.length > 1) return { type: 'stack', children: g.map(cut) };
                g = split(list, 'x', frac);
                if (g.length > 1) return { type: 'row', children: g.map(cut) };
            }
            const sorted = list.slice().sort((a, b) => fr(a)[1] - fr(b)[1] || fr(a)[0] - fr(b)[0] || a - b);
            return { type: 'pile', children: sorted.map(i => ({ type: 'leaf', i })) };
        };
        return cut;
    }

    function order(section) {
        const its = items(section), idx = its.map((_, i) => i), cut = cutter(its), T = tree(its, idx);
        const flat = idx.filter(i => its[i].bleed === 'all');
        const visit = node => {
            if (node.type === 'leaf') {
                flat.push(node.i);
                const k = T.kids.get(node.i);
                if (k && k.length) visit(cut(k));
            } else node.children.forEach(visit);
        };
        visit(cut(T.roots));
        return flat;
    }

    // ---- automatic mobile stack (C3) ---------------------------------------------------------------
    const lineHeight = it => ({ heading: 1.04, banner: 1.04, feature: 1.04, price: 1.04, contact: 1.04, quote: 1.23, stat: 1 })[it.type] || 1.6;

    function autoHeight(it, width) {
        const fr = frameD(it);
        if (it.type === 'gallery') return Math.max(1, round(Math.min(width * fr[3] / Math.max(1, fr[2]), width * 1.25)));
        return Math.ceil(lineHeight(it) * fontSize(it, 'm', 'main')) + 2 * (it.pad || 0);
    }

    // The mobile rule for a single item without children. ref = desktop frame {x, w} the item sits in.
    function leafRect(it, x0, width, y, ref) {
        const fr = frameD(it), t = it.type, A = REF.m;
        if (t === 'shape') {
            if (it.bleed || (it.kind === 'line' && fr[2] >= fr[3])) return [x0, y, width, Math.max(1, fr[3])];
            return null;
        }
        if (t === 'image') {
            const x = it.bleed === 'x' ? 0 : x0, w = it.bleed === 'x' ? A : width;
            return [x, y, w, Math.max(1, round(Math.min(w * fr[3] / Math.max(1, fr[2]), w * 1.25)))];
        }
        if (t === 'button' || t === 'icon') {
            const w = Math.min(fr[2], width);
            const centred = Math.abs(fr[0] + fr[2] / 2 - (ref.x + ref.w / 2)) <= 8;
            const right = !centred && Math.abs(fr[0] + fr[2] - (ref.x + ref.w)) <= 8;
            return [centred ? x0 + round((width - w) / 2) : right ? x0 + width - w : x0, y, w, fr[3]];
        }
        if (t === 'divider') return [x0, y, width, fr[3]];
        return [x0, y, width, autoHeight(it, width)];
    }

    function flow(section) {
        const its = items(section), n = its.length, A = REF.m, W = section.w || 1120;
        const out = new Array(n).fill(null), hidden = new Set();
        const idx = [];
        its.forEach((it, i) => { if (visibleAt(it, 'm')) idx.push(i); });
        const T = tree(its, idx), cut = cutter(its);
        const gap = (d, top) => top ? clamp(d, 24, 44) : clamp(d, 8, 28);
        const members = nd => nd.type === 'leaf' ? T.sub(nd.i) : nd.children.reduce((all, c) => all.concat(members(c)), []);
        const bounds = list => {
            let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            for (const i of list) {
                const r = frameD(its[i]);
                x0 = Math.min(x0, r[0]); y0 = Math.min(y0, r[1]); x1 = Math.max(x1, r[0] + r[2]); y1 = Math.max(y1, r[1] + r[3]);
            }
            return { x0, y0, x1, y1 };
        };

        // Badges and tiles keep their shape: the whole subtree is placed as one scaled composition.
        function isBadge(i) {
            const it = its[i], fr = frameD(it), kids = T.kids.get(i);
            if (!kids || !kids.length || it.bleed) return false;
            if (it.type === 'shape' && it.kind !== 'rect' && it.kind !== 'line') {
                return fr[2] <= 200 || T.sub(i).slice(1).filter(k => isAuto(its[k].type)).length <= 2;
            }
            return (it.type === 'shape' || isBox(it)) && fr[2] <= 200;
        }

        function compose(i, x, width, y) {
            const fr = frameD(its[i]), w = Math.min(fr[2], width), s = w / fr[2];
            for (const k of T.sub(i)) {
                const r = frameD(its[k]);
                out[k] = k === i ? [x, y, w, Math.max(1, round(fr[3] * s))] :
                    [x + round((r[0] - fr[0]) * s), y + round((r[1] - fr[1]) * s), Math.max(1, round(r[2] * s)), Math.max(1, round(r[3] * s))];
            }
            return y + out[i][3];
        }

        function leaf(i, x0, width, y, depth, ref) {
            const it = its[i], fr = frameD(it), kids = T.kids.get(i);
            if (isBadge(i)) {
                const w = Math.min(fr[2], width);
                const centred = Math.abs(fr[0] + fr[2] / 2 - (ref.x + ref.w / 2)) <= 8;
                const right = !centred && Math.abs(fr[0] + fr[2] - (ref.x + ref.w)) <= 8;
                return compose(i, centred ? x0 + round((width - w) / 2) : right ? x0 + width - w : x0, width, y);
            }
            if (kids && kids.length) {
                const b = bounds(kids.reduce((all, c) => all.concat(T.sub(c)), []));
                const inset = clamp(round(Math.min(b.x0 - fr[0], b.y0 - fr[1], fr[0] + fr[2] - b.x1, fr[1] + fr[3] - b.y1)), 16, 24);
                const end = place(cut(kids), x0 + inset, width - 2 * inset, y + inset, depth + 1, { x: fr[0], w: fr[2] });
                let h = end - y + inset;
                if (it.type === 'image') h = Math.max(h, round(Math.min(width * fr[3] / Math.max(1, fr[2]), width * 1.25)));
                out[i] = [x0, y, width, h];
                return y + h;
            }
            const r = leafRect(it, x0, width, y, ref);
            if (!r) { hidden.add(i); return y; }
            out[i] = r;
            return y + r[3];
        }

        function stack(nodes, x0, width, y, depth, ref) {
            let cur = y, prev = null;
            for (const c of nodes) {
                const g = prev ? gap(bounds(members(c)).y0 - bounds(members(prev)).y1, depth === 0) : 0;
                const end = place(c, x0, width, cur + g, depth, ref);
                if (end > cur + g) { cur = end; prev = c; }
            }
            return cur;
        }

        // A band of small single items stays side by side.
        function band(nodes, width) {
            let total = 0;
            for (let k = 0; k < nodes.length; k++) {
                const nd = nodes[k];
                if (nd.type !== 'leaf') return null;
                const it = its[nd.i], fr = frameD(it), badge = isBadge(nd.i);
                if ((T.kids.get(nd.i) || []).length && !(badge && fr[2] <= 170)) return null;
                if (!(badge || it.type === 'icon' || it.type === 'button' || (isAuto(it.type) && !isBox(it) && fr[2] <= 170))) return null;
                total += fr[2];
                if (k) total += clamp(fr[0] - (frameD(its[nodes[k - 1].i])[0] + frameD(its[nodes[k - 1].i])[2]), 8, 28);
            }
            return total <= width ? total : null;
        }

        function putBand(nodes, x0, width, y, total, ref) {
            const frs = nodes.map(nd => frameD(its[nd.i]));
            const lo = Math.min(...frs.map(r => r[0])), hi = Math.max(...frs.map(r => r[0] + r[2]));
            const minY = Math.min(...frs.map(r => r[1]));
            let x = Math.abs((lo + hi) / 2 - (ref.x + ref.w / 2)) <= 8 ? x0 + round((width - total) / 2) : x0, end = y;
            nodes.forEach((nd, k) => {
                const it = its[nd.i], fr = frs[k], w = Math.min(fr[2], width), yy = y + clamp(fr[1] - minY, 0, 28);
                if (isBadge(nd.i)) { end = Math.max(end, compose(nd.i, x, width, yy)); }
                else {
                    const h = it.type === 'icon' || it.type === 'button' ? fr[3] : autoHeight(it, w);
                    out[nd.i] = [x, yy, w, h];
                    end = Math.max(end, yy + h);
                }
                if (k + 1 < nodes.length) x += w + clamp(frs[k + 1][0] - (fr[0] + fr[2]), 8, 28);
            });
            return end;
        }

        // A small icon (or dot) directly beside one text line stays in a row with it: icon at its size,
        // text takes the rest, icon centred on the first line of the text.
        function putPair(nodes, x0, width, y) {
            if (nodes.length !== 2 || nodes.some(nd => nd.type !== 'leaf' || (T.kids.get(nd.i) || []).length)) return null;
            const small = i => { const it = its[i], r = frameD(it); return r[2] <= 64 && r[3] <= 64 && !it.bleed &&
                (it.type === 'icon' || (it.type === 'shape' && it.kind !== 'line')); };
            const k = small(nodes[0].i) ? 0 : small(nodes[1].i) ? 1 : -1;
            if (k < 0) return null;
            const ii = nodes[k].i, ti = nodes[1 - k].i, ic = its[ii], tx = its[ti];
            if (!isAuto(tx.type) || isBox(tx) || tx.type === 'gallery') return null;
            const ir = frameD(ic), tr = frameD(tx), mid = ir[1] + ir[3] / 2;
            const dg = k === 0 ? tr[0] - (ir[0] + ir[2]) : ir[0] - (tr[0] + tr[2]);
            if (mid < tr[1] || mid > tr[1] + tr[3] || dg > 48 || dg < -8) return null;
            const g = clamp(dg, 8, 20), tw = width - ir[2] - g;
            if (tw < 60) return null;
            const th = autoHeight(tx, tw), line = Math.min(th, Math.ceil(lineHeight(tx) * fontSize(tx, 'm', 'main')));
            const iy = ir[3] <= line ? y + round((line - ir[3]) / 2) : y, ty = ir[3] <= line ? y : y + round((ir[3] - line) / 2);
            out[ii] = [k === 0 ? x0 : x0 + width - ir[2], iy, ir[2], ir[3]];
            out[ti] = [k === 0 ? x0 + ir[2] + g : x0, ty, tw, th];
            return Math.max(iy + ir[3], ty + th);
        }

        function place(nd, x0, width, y, depth, ref) {
            if (nd.type === 'leaf') return leaf(nd.i, x0, width, y, depth, ref);
            if (nd.type === 'row') {
                const total = band(nd.children, width);
                if (total != null) return putBand(nd.children, x0, width, y, total, ref);
                const pair = putPair(nd.children, x0, width, y);
                if (pair != null) return pair;
            }
            return stack(nd.children, x0, width, y, depth, ref);
        }

        let minY = Infinity, maxBottom = 0;
        for (const i of idx) {
            if (its[i].bleed === 'all') continue;
            const r = frameD(its[i]);
            minY = Math.min(minY, r[1]);
            maxBottom = Math.max(maxBottom, bottomOf(r));
        }
        const y0 = minY > 0 && minY < Infinity ? clamp(minY, 16, 44) : 0;
        const end = place(cut(T.roots), 0, A, y0, 0, { x: 0, w: W });
        const tail = ((section.h && section.h.d) || 0) - maxBottom;
        const height = end + (tail > 0 ? clamp(tail, 16, 44) : 0);
        for (const i of idx) if (its[i].bleed === 'all') out[i] = [0, 0, A, Math.max(1, height)];
        return { rects: out, hidden, height };
    }

    // ---- frames per breakpoint (C6) ----------------------------------------------------------------
    function frames(section, bp) {
        const its = items(section), h = section.h || {}, W = section.w;
        const vis = its.map(it => visibleAt(it, bp)), md = mode(section, bp);
        if (bp === 'd' || (bp === 't' && md === 'auto')) {
            const rects = its.map((it, i) => vis[i] ? frameD(it).slice() : null);
            const height = Math.max(h.d || 0, ...rects.map(r => r ? bottomOf(r) : 0));
            return { rects, height, width: W, hidden: new Set(), mode: bp === 'd' ? 'manual' : 'auto' };
        }
        if (md === 'auto') {
            const fl = flow(section);
            return { rects: fl.rects, height: fl.height, width: REF.m, hidden: fl.hidden, mode: 'auto' };
        }
        const ref = REF[bp], rects = its.map(() => null), hidden = new Set(), have = [], missing = [];
        its.forEach((it, i) => {
            if (!vis[i]) return;
            if (it.f && it.f[bp]) { rects[i] = it.f[bp].slice(); have.push(i); } else missing.push(i);
        });
        const pos = new Map(order(section).map((v, k) => [v, k]));
        missing.sort((a, b) => pos.get(a) - pos.get(b));
        let cur = have.length ? Math.max(...have.map(i => bottomOf(rects[i]))) + 24 : 24;
        const full = [];
        for (const j of missing) {
            const it = its[j], fr = frameD(it);
            if (it.bleed === 'all') { full.push(j); continue; }
            let r;
            if (bp === 't') {
                const s = REF.t / W;
                r = [round(fr[0] * s), cur, round(fr[2] * s), round(fr[3] * s)];
            } else r = leafRect(it, 0, REF.m, cur, { x: 0, w: W });
            if (!r) { hidden.add(j); continue; }
            rects[j] = r;
            cur = r[1] + r[3] + 24;
        }
        const bottom = have.length ? Math.max(...have.map(i => bottomOf(rects[i]))) : 0;
        const height = Math.max(h[bp] || 0, missing.length ? cur : bottom);
        for (const j of full) rects[j] = [0, 0, ref, Math.max(1, height)];
        return { rects, height, width: ref, hidden, mode: 'manual' };
    }

    // ---- grid compile (C1) -------------------------------------------------------------------------
    function compile(rects, height, width, its, bp) {
        const vis = [];
        rects.forEach((r, i) => { if (r) vis.push(i); });
        const xs = new Set([0, width]), ys = new Set([0]);
        let low = 0;
        for (const i of vis) {
            const r = rects[i], b = its[i].bleed;
            if (b !== 'all') { ys.add(r[1]); ys.add(bottomOf(r)); }
            if (!b) { xs.add(r[0]); xs.add(r[0] + r[2]); }
            low = Math.max(low, bottomOf(r));
        }
        ys.add(Math.max(height, low));
        const X = [...xs].sort((a, b) => a - b), Y = [...ys].sort((a, b) => a - b);
        const xi = new Map(X.map((v, k) => [v, k])), yi = new Map(Y.map((v, k) => [v, k]));
        const cols = X.slice(1).map((v, k) => v - X[k]), rows = Y.slice(1).map((v, k) => v - Y[k]);
        if (!cols.length) cols.push(0);
        if (!rows.length) rows.push(0);
        const autoRows = new Set();
        const autos = vis.filter(i => isAuto(its[i].type));
        for (const i of autos) if (its[i].bleed !== 'all') autoRows.add(yi.get(bottomOf(rects[i])) - 1);
        const areas = rects.map((r, i) => {
            if (!r) return null;
            const it = its[i], b = it.bleed, t = it.type;
            let area;
            if (b === 'all') return { r1: 1, c1: 1, r2: -1, c2: -1, align: 'stretch', fixedH: null, bleed: 'all' };
            if (b === 'x') area = { r1: yi.get(r[1]) + 1, c1: 1, r2: yi.get(bottomOf(r)) + 1, c2: -1, bleed: 'x' };
            else area = { r1: yi.get(r[1]) + 1, c1: xi.get(r[0]) + 1, r2: yi.get(bottomOf(r)) + 1, c2: xi.get(r[0] + r[2]) + 1, bleed: '' };
            if (isAuto(t)) { area.align = isBox(it) ? 'stretch' : 'start'; area.fixedH = null; }
            else if ((t === 'shape' || t === 'image') && autos.some(k => k !== i &&
                (b === 'x' ? containsBand(r, rects[k]) : contains(r, rects[k])))) { area.align = 'stretch'; area.fixedH = null; }
            else { area.align = 'start'; area.fixedH = r[3]; }
            return area;
        });
        return { cols, rows, autoRows, minX: X[0], areas };
    }

    // ---- fonts (C4) --------------------------------------------------------------------------------
    const roles = type => (ROLES[type] || []).map(([role, sel]) => ({ role, sel }));
    const level = item => (item.design && item.design.heading) || LEVEL[item.type] || 'h2';

    function fontSize(item, bp, role = 'main') {
        const d = item.design || {};
        const dflt = role === 'main' ? (['heading', 'banner', 'feature', 'price', 'contact', 'hero', 'split'].includes(item.type) ? HEAD_SIZE[level(item)] :
            ({ quote: 40, stat: 64, faq: 20, button: 15 })[item.type] || 17) : ({ body: 17, cta: 15, cite: 15, number: 40, caption: 14 })[role] || 17;
        let n = role === 'main' ? (HEAD_LED.includes(item.type) ? (d.headingSize != null ? d.headingSize : dflt) : (item.size != null ? item.size : dflt)) :
            role === 'body' ? (item.size != null ? item.size : 17) : dflt;
        if (bp === 't') n = role === 'main' && d.tabletSize ? d.tabletSize : round(Math.min(n, 15 + (n - 15) * .72));
        else if (bp === 'm') n = role === 'main' && d.mobileSize ? d.mobileSize : round(Math.min(n, 16 + (n - 16) * .5));
        return n;
    }
    const floorOf = n => n > 24 ? round(.6 * n) : Math.min(n, 15);

    // ---- CSS (A1, C5) ------------------------------------------------------------------------------
    function baseCSS() {
        return [
            '.sheet .part.free{padding-inline:0;overflow-x:clip}',
            '.sheet .free>.inner{max-width:none;margin:0;padding-block:0}',
            '.sheet .free>.inner>.field{display:grid;justify-content:start;align-content:start;text-rendering:geometricPrecision}',
            '.sheet .field>.part{min-width:0;padding:0}',
            '.sheet .field>.part>.inner{max-width:none;margin:0;padding:0;height:100%}',
            '.sheet .field p{max-width:none}',
            '.sheet .field>.image{contain:size}',
            '.sheet .field>.image figure{display:flex;flex-direction:column;height:100%}',
            '.sheet .field>.image :is(img,.art){flex:1;min-height:0;height:auto;aspect-ratio:auto}',
            '.sheet .field>.button .cta{display:flex;align-items:center;justify-content:center;width:100%;height:100%;padding:0 .6em;text-align:center}',
            '.sheet .field>.icon .glyph{display:block;width:100%;height:100%;background:currentColor;-webkit-mask:var(--m) center/contain no-repeat;mask:var(--m) center/contain no-repeat}',
            '.sheet .field>.divider>.inner{display:flex;align-items:center}',
            '.sheet .field>.gallery .grid{gap:calc(16*var(--u))}'
        ].join('');
    }

    function sectionCSS(section, P) {
        const its = items(section), S = '.sheet .b' + P + '>.inner>.field', I = j => S + '>.b' + P + '-0-' + j;
        function block(bp) {
            const fr = frames(section, bp), width = fr.width, c = compile(fr.rects, fr.height, width, its, bp);
            const u = bp === 'd' || (bp === 't' && fr.mode === 'auto') ? 'min(1px,calc((100cqw - 48px)/' + width + '))' :
                bp === 't' ? 'calc((100cqw - 48px)/720)' : 'min(1.25px,calc((100cqw - 40px)/350))';
            const start = 'calc((100cqw - ' + width + '*var(--u))/2 + ' + c.minX + '*var(--u))';
            const track = n => 'calc(' + n + '*var(--u))';
            let out = S + '{--u:' + u + ';margin-inline-start:' + start + ';grid-template-columns:' + c.cols.map(track).join(' ') +
                ';grid-template-rows:' + c.rows.map((n, k) => c.autoRows.has(k) ? 'minmax(' + track(n) + ',auto)' : track(n)).join(' ') + '}';
            its.forEach((it, j) => {
                if (fr.hidden.has(j)) { out += I(j) + '{display:none}'; return; }
                if (!fr.rects[j]) return;
                const a = c.areas[j];
                let decl = 'grid-area:' + a.r1 + '/' + a.c1 + '/' + a.r2 + '/' + a.c2 + ';align-self:' + a.align + ';height:' +
                    (a.fixedH ? 'calc(' + a.fixedH + '*var(--u))' : 'auto');
                if (a.bleed) decl += ';justify-self:start;width:100cqw;margin-inline-start:calc(-1*((100cqw - ' + width + '*var(--u))/2 + ' + c.minX + '*var(--u)))';
                if (bp === 'd') decl += ';z-index:' + (j + 1) + (it.pad > 0 ? ';padding:calc(' + it.pad + '*var(--u))' : '') +
                    (it.rot ? ';rotate:' + it.rot + 'deg' : '');
                out += I(j) + '{' + decl + '}';
                // Legacy cards live in a .col (a query container) or at page width. A card of at most 640 px
                // therefore gets the small button and the number size of its own width, as inside a column.
                const own = fr.rects[j][2], tight = own <= 640;
                for (const r of roles(it.type)) {
                    if (r.role === 'caption') { out += I(j) + '>.inner ' + r.sel + '{font-size:max(calc(14.45*var(--u)),14px)}'; continue; }
                    let n = fontSize(it, bp, r.role);
                    if (r.role === 'cta') n = tight ? 14 : n;
                    else if (r.role === 'number') n = clamp(round(.06 * (tight ? own : width)), 36, 72);
                    out += I(j) + '>.inner ' + r.sel + '{font-size:max(calc(' + n + '*var(--u)),' + floorOf(n) + 'px)}';
                    if (r.role === 'cta' && !(it.design && it.design.cta === 'plain')) {
                        out += I(j) + '>.inner ' + r.sel + '{padding:' + (tight ? '11px 16px' : '13px 23px') + '}';
                    }
                }
            });
            return out;
        }
        return block('d') + '@container website (640px < width <= 960px){' + block('t') + '}' +
            '@container website (width <= 640px){' + block('m') + '}';
    }

    // ---- editing helpers ---------------------------------------------------------------------------
    function setFrame(section, index, bp, rect) {
        const it = items(section)[index];
        (it.f || (it.f = {}))[bp] = rectN(rect);
    }

    function visibleSet(it) { return BPS.filter(bp => visibleAt(it, bp)); }
    function visibleFrom(set) {
        return { dtm: 'all', dt: 'noMobile', tm: 'noDesktop', dm: 'noTablet', d: 'desktop', t: 'tablet', m: 'mobile' }[set.join('')];
    }

    // Turns an automatic breakpoint into a manual one without changing how it looks (C8). The tablet
    // reference width changes from w to 720, so t frames are scaled by 720/w.
    function materialize(section, bp, measured) {
        if (bp === 'd' || mode(section, bp) !== 'auto') return;
        const its = items(section), cur = frames(section, bp), s = bp === 't' ? REF.t / (section.w || 1) : 1;
        let low = 0;
        its.forEach((it, j) => {
            const r = (measured && measured[j]) || cur.rects[j];
            if (r) {
                const f = rectN([r[0] * s, r[1] * s, r[2] * s, isAuto(it.type) ? Math.ceil(r[3] * s - .05) : r[3] * s]);
                (it.f || (it.f = {}))[bp] = f;
                low = Math.max(low, bottomOf(f));
            } else if (bp === 'm' && cur.hidden.has(j)) {
                (it.f || (it.f = {})).m = [0, 0, 1, 1];
                const rest = visibleSet(it).filter(b => b !== 'm');
                if (rest.length) (it.design || (it.design = {})).visible = visibleFrom(rest);
            }
        });
        (section.h || (section.h = {}))[bp] = heightN(Math.max(cur.height * s, low));
    }

    // Moves an item to another free section. extra (optional): { measured, groups:Map } where measured is
    // canvas.measureItems of the target and groups keeps a moved group together across several calls.
    function adopt(item, from, to, bp, rect, extra) {
        const ex = extra || {}, old = frameD(item).slice();
        const src = items(from), at = src.indexOf(item);
        if (at >= 0) src.splice(at, 1);
        if (item.f) { delete item.f.t; delete item.f.m; } else item.f = {};
        if (bp !== 'd' && mode(to, bp) === 'auto') materialize(to, bp, ex.measured);
        const dest = items(to);
        const lowD = dest.reduce((m, it) => Math.max(m, bottomOf(frameD(it))), 0);
        if (item.group != null) {
            const map = ex.groups || new Map();
            if (!map.has(item.group)) {
                let g = item.group;
                if (dest.some(it => it.group === g)) { g = 1; while (dest.some(it => it.group === g) || [...map.values()].includes(g)) g++; }
                map.set(item.group, g);
            }
            item.group = map.get(item.group);
        }
        dest.push(item);
        const rr = rectN(rect);
        if (bp === 'd') item.f.d = rr;
        else {
            item.f[bp] = rr;
            const s = to.w / refWidth(to, bp), fixed = item.type === 'button' || item.type === 'icon';
            const w = whole(fixed ? old[2] : rr[2] * s, 1, 6000), h = whole(fixed ? old[3] : rr[3] * s, 1, 6000);
            item.f.d = rectN([clamp(round(rr[0] * s), 0, Math.max(0, to.w - w)), clamp(lowD + 24, 0, Math.max(0, 6000 - h)), w, h]);
        }
        const h = to.h || (to.h = {});
        h.d = heightN(Math.max(h.d || 0, bottomOf(item.f.d)));
    }

    function findSpot(section, bp, w, h) {
        const ref = refWidth(section, bp), rects = frames(section, bp).rects.filter(Boolean);
        const uniq = list => [...new Set(list)].sort((a, b) => a - b);
        const xs = uniq([0, ...rects.map(r => r[0] + r[2] + 24)].filter(x => x + w <= ref));
        const ys = uniq([24, ...rects.map(r => bottomOf(r) + 24)]);
        for (const y of ys) {
            for (const x of xs) {
                const hit = rects.some(r => r[0] < x + w + 16 && r[0] + r[2] > x - 16 && r[1] < y + h + 16 && bottomOf(r) > y - 16);
                if (!hit) return [whole(x, -4000, 5600), whole(y, 0, 12000)];
            }
        }
        return [whole((ref - w) / 2, -4000, 5600), whole(Math.max(0, ...rects.map(bottomOf)) + 24, 0, 12000)];
    }

    const asRect = r => Array.isArray(r) ? r : [r.x, r.y, r.w, r.h];
    function union(rects) {
        const x0 = Math.min(...rects.map(r => r[0])), y0 = Math.min(...rects.map(r => r[1]));
        return [x0, y0, Math.max(...rects.map(r => r[0] + r[2])) - x0, Math.max(...rects.map(r => bottomOf(r))) - y0];
    }

    function align(rects, how, ref) {
        const rs = rects.map(r => r.slice());
        if (!rs.length) return rs;
        const b = ref ? asRect(ref) : union(rs);
        for (const r of rs) {
            if (how === 'left') r[0] = b[0];
            else if (how === 'hcenter') r[0] = round(b[0] + (b[2] - r[2]) / 2);
            else if (how === 'right') r[0] = b[0] + b[2] - r[2];
            else if (how === 'top') r[1] = b[1];
            else if (how === 'vmiddle') r[1] = round(b[1] + (b[3] - r[3]) / 2);
            else if (how === 'bottom') r[1] = b[1] + b[3] - r[3];
        }
        return rs.map(rectN);
    }

    function distribute(rects, axis) {
        const rs = rects.map(r => r.slice());
        if (rs.length < 3) return rs;
        const p = axis === 'x' ? 0 : 1, s = axis === 'x' ? 2 : 3;
        const ord = rs.map((_, i) => i).sort((a, b) => rs[a][p] - rs[b][p] || a - b);
        const lo = rs[ord[0]][p], hi = Math.max(...rs.map(r => r[p] + r[s]));
        const gap = (hi - lo - ord.reduce((t, i) => t + rs[i][s], 0)) / (ord.length - 1);
        let cur = lo;
        for (const i of ord) { rs[i][p] = round(cur); cur += rs[i][s] + gap; }
        return rs.map(rectN);
    }

    function groupScale(rects, from, to) {
        const a = asRect(from), b = asRect(to), sx = b[2] / Math.max(1, a[2]), sy = b[3] / Math.max(1, a[3]);
        return rects.map(r => rectN([b[0] + (r[0] - a[0]) * sx, b[1] + (r[1] - a[1]) * sy, r[2] * sx, r[3] * sy]));
    }

    // ---- conversion (C7, pure part) ----------------------------------------------------------------
    function luminance(hex) {
        return hex.slice(1).match(/../g).reduce((sum, pair, i) => {
            const c = parseInt(pair, 16) / 255;
            return sum + [0.2126, 0.7152, 0.0722][i] * (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
        }, 0);
    }
    function accentInk(page) {
        if (!page.autoInk) return '#ffffff';
        const l = luminance(page.accent) + .05;
        return l / .05 > 1.05 / l ? '#000000' : '#ffffff';
    }
    function mix(a, b, pct) {
        const ch = (h, i) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16);
        return '#' + [0, 1, 2].map(i => ('0' + round(ch(a, i) * pct / 100 + ch(b, i) * (100 - pct) / 100).toString(16)).slice(-2)).join('');
    }

    function toFree(block, page, measures, helpers) {
        if (!block || !CONVERTIBLE.includes(block.type) || !measures || !measures.d) return null;
        const hp = helpers || {}, inkOf = hp.accentInk || accentInk, mixOf = hp.mix || mix;
        const W = clamp(round(page.width || 1120), 480, 1600), type = block.type;
        const geo = {};
        for (const bp of BPS) {
            const m = measures[bp];
            const u = m && unit(bp, 'manual', m.width, W);
            if (m && u > 0 && Number.isFinite(u)) geo[bp] = { m, u, x0: origin(bp, 'manual', m.width, W) };
        }
        const entry = (key, bp) => {
            const g = geo[bp], list = Array.isArray(key) ? key : [key];
            for (const k of list) { const e = g && g.m.roles && g.m.roles[k]; if (e) return e; }
            return null;
        };
        // A card inside a column (a query container of at most 640 px) uses min(pad, 38) there, as on a phone.
        const padAt = (bp, b, narrow) => {
            const pad = b.pad || 0, d = b.design || {}, small = narrow ? Math.min(pad, 38) : pad;
            return bp === 'd' ? small : bp === 't' ? (d.tabletPad != null ? d.tabletPad : small) : (d.mobilePad != null ? d.mobilePad : Math.min(pad, 38));
        };
        // ceilW: a button label that fits on one line must not lose its room to rounding, so its width rounds up.
        const framesOf = (key, padded, auto, b, trim, partKey, ceilW) => {
            const f = {};
            for (const bp of BPS) {
                const e = entry(key, bp);
                if (!e || !e.rect) continue;
                const g = geo[bp], r = e.rect, pe = partKey && entry(partKey, bp), p = padded ? padAt(bp, b || block, !!(pe && pe.rect && pe.rect[2] <= 640)) : 0;
                const cut = trim && entry(trim, bp) && entry(trim, bp).rect ? entry(trim, bp).rect[3] : 0;
f[bp] = rectN([(r[0] - g.x0) / g.u, (r[1] + p) / g.u, ceilW ? Math.ceil(r[2] / g.u - .01) : r[2] / g.u, Math.ceil((r[3] - 2 * p - cut) / g.u - (auto ? .05 : .01))]);
            }
            return f.d ? f : null;
        };
        const sizeOf = (key, bp) => { const e = entry(key, bp); return e && e.fontSize ? round(e.fontSize / geo[bp].u) : 0; };
        const hOf = bp => geo[bp] ? heightN(Math.ceil(geo[bp].m.h / geo[bp].u - .01)) : null;
        const fullFrames = () => {
            const f = {};
            for (const bp of BPS) if (geo[bp]) f[bp] = rectN([0, 0, bp === 'd' ? W : REF[bp], hOf(bp)]);
            return f;
        };
        const list = [], shrink = [];
        const fit = (it, key) => { if (it) shrink.push([it, key]); return it; };
        // How much larger or smaller the letters of a text become because sizes are whole numbers.
        const grown = (it, key, bp) => {
            const e = entry(key, bp), d = it.design || {}, exact = e && e.fontSize / geo[bp].u;
            const now = bp === 't' && d.tabletSize || bp === 'm' && d.mobileSize || (bp === 'd' && (d.headingSize || it.size));
            return exact && now ? now / exact : 1;
        };
        let groupId = 0;
        const push = (item, f) => {
            if (!f) return null;
            if (item.design && !Object.keys(item.design).length) delete item.design;
            item.f = f;
            list.push(item);
            return item;
        };
        const sizing = (item, key, head) => {
            const design = item.design || (item.design = {});
            const d = sizeOf(key, 'd'), t = sizeOf(key, 't'), m = sizeOf(key, 'm');
            if (head) { if (d) design.headingSize = clamp(d, 12, 144); }
            else if (d) item.size = clamp(d, 10, 112);
            if (t) design.tabletSize = clamp(t, 12, 120);
            if (m) design.mobileSize = clamp(m, 12, 96);
        };
        const base = (t, al, radius) => ({ type: t, pad: 0, align: al, radius: radius || 0 });
        const cover = type === 'hero' && !!(block.design && block.design.layout === 'cover');
        const white = cover && !block.fg;

        const picture = (suffix, key, radius, art) => {
            const item = base('image', 'left', radius);
            item.src = block['src' + suffix] || ''; item.alt = block['alt' + suffix] || ''; item.caption = '';
            if (art && !item.src) item.art = art;
            const d = block.design || {};
            if (d.focal != null || d.focalX != null) {
                item.design = {};
                if (d.focalX != null) item.design.focalX = d.focalX;
                if (d.focal != null) item.design.focal = d.focal;
            }
            return push(item, framesOf(key, false));
        };
        const heading = (key) => {
            const item = base('heading', block.align, 0), d = block.design || {};
            item.title = block.title || '';
            if (block.marks && block.marks.title) item.marks = { title: copy(block.marks.title) };
            item.design = {};
            const tag = level(block);
            if (tag !== 'h2') item.design.heading = tag;
            if (d.lineHeight) item.design.lineHeight = d.lineHeight;
            if (d.tracking != null) item.design.tracking = d.tracking;
            sizing(item, key, true);
            if (white) item.fg = '#ffffff';
            return fit(push(item, framesOf(key, false, true)), key);
        };
        const body = (key) => {
            const item = base('text', block.align, 0);
            item.text = block.text || '';
            if (block.marks && block.marks.text) item.marks = { text: copy(block.marks.text) };
            sizing(item, key, false);
            if (white) item.fg = '#ffffff';
            return fit(push(item, framesOf(key, false, true)), key);
        };
        const action = (key, label, extra) => {
            const item = Object.assign(base('button', 'left', block.radius), { label: label || '', href: block.href || '' }, extra);
            const d = block.design || {};
            if (d.cta) (item.design || (item.design = {})).cta = d.cta;
            sizing(item, key, false);
            if (item.size === 15) delete item.size;
            return push(item, framesOf(key, false, false, null, null, null, true));
        };

        // A collapsing element (eyebrow) becomes a pre-wrap paragraph: runs of blanks, tabs and breaks (not no-break
        // spaces) shrink to one space and the ends are trimmed, and mark ranges move with their letters.
        const collapse = (text, runs) => {
            const map = [];
            let out = '', i = 0;
            const blank = ch => ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r' || ch === '\f';
            while (i < text.length) {
                if (blank(text[i])) {
                    let j = i;
                    while (j < text.length && blank(text[j])) j++;
                    const keep = out.length > 0 && j < text.length;
                    for (let k = i; k < j; k++) map[k] = out.length;
                    if (keep) out += ' ';
                    i = j;
                } else { map[i] = out.length; out += text[i]; i++; }
            }
            map[text.length] = out.length;
            const marks = [];
            for (const r of runs || []) {
                const a = map[r[0]], z = map[r[1]];
                if (z > a) marks.push([a, z].concat(r.slice(2)));
            }
            return { text: out, marks };
        };

        const leafItem = (b, pre, boxed) => {
            const K = k => Array.isArray(k) ? k.map(x => pre + x) : pre + k;
            const item = base(b.type, b.align, b.radius);
            const skip = ['type', 'pad', 'align', 'radius', 'bg', 'fg', 'tint', 'accent', 'anchor', 'design'];
            for (const k of Object.keys(b)) if (!skip.includes(k)) item[k] = copy(b[k]);
            const dsg = {};
            for (const [k, v] of Object.entries(b.design || {})) {
                if (REJECT.includes(k) || (pre ? (MOVED.includes(k) && k !== 'opacity') || k === 'edgeShape' : SECTION_KEYS.includes(k))) continue;
                dsg[k] = v;
            }
            if (Object.keys(dsg).length) item.design = dsg;
            if (pre) { const fgc = b.fg || (b.accent ? inkOf(page) : ''); if (fgc) item.fg = fgc; }
            if (HEAD_LED.includes(b.type)) {
                sizing(item, K('main'), true);
                if (entry(K('body'), 'd') && entry(K('body'), 'd').fontSize && ROLES[b.type].some(r => r[0] === 'body')) item.size = clamp(sizeOf(K('body'), 'd'), 10, 112);
            } else if (TEXT_LED.includes(b.type)) sizing(item, b.type === 'button' ? K(['main', 'cta']) : K('main'), false);
            return push(item, framesOf(b.type === 'button' ? K(['cta', 'inner']) : K('inner'), b.type !== 'button', isAuto(b.type), b, b.type === 'image' && !b.caption ? K('caption') : null, pre ? K('part') : null, b.type === 'button'));
        };

        if (type === 'hero' || type === 'split') {
            const image = picture('', 'image', block.radius);
            if (image && cover) {
                image.bleed = 'all';
                push({ type: 'shape', pad: 0, align: 'left', radius: 0, kind: 'rect', bg: '#000000', bleed: 'all',
                    design: { opacity: clamp((block.design && block.design.shade) || 45, 10, 100) } }, fullFrames());
                image.f = fullFrames();
            }
            if (type === 'hero' && block.eyebrow) {
                const item = base('text', block.align, 0);
                const flat = collapse(block.eyebrow, block.marks && block.marks.eyebrow);
                item.text = flat.text; item.size = 12;
                item.design = { font: hp.systemFont || 0, caps: true, weight: 600, lineHeight: 140, trackEm: 15 };
                if (flat.marks.length) item.marks = { text: flat.marks };
                if (white) item.fg = '#ffffff';
                fit(push(item, framesOf('eyebrow', false, true)), 'eyebrow');
            }
            heading('title');
            body('text');
            if (type === 'hero' || 'label' in block) action('cta', block.label);
        } else if (type === 'banner') {
            heading('title');
            action('cta', block.label, { bg: '@paper', fg: '@ink' });
        } else if (type === 'contact') {
            heading('title');
            body('text');
            action('cta', block.label);
        } else if (type === 'gallery') {
            picture('', 'image', block.radius, 4);
            picture('2', 'image2', block.radius, 5);
            picture('3', 'image3', block.radius, 6);
        } else if (type === 'columns' || type === 'thirds') {
            block.cols.forEach((col, c) => col.forEach((child, i) => {
                if (child.type === 'space' || !CONVERTIBLE.includes(child.type) || child.type === 'columns' || child.type === 'thirds') return;
                const pre = c + '.' + i + ':';
                const holds = child.bg || child.tint || child.accent;
                const g = holds ? ++groupId : 0;
                if (holds) {
                    const cd = child.design || {}, shape = { type: 'shape', pad: 0, align: 'left', radius: child.radius || 0, kind: 'rect',
                        bg: child.bg || (child.accent ? '@accent' : mixOf(page.ink, page.paper, 6)) };
                    const sd = {};
                    for (const k of MOVED) if (cd[k] != null) sd[k] = cd[k];
                    if (cd.shadow && sd.elevation == null) sd.elevation = 'medium';
                    if (cd.visible) sd.visible = cd.visible;
                    if (Object.keys(sd).length) shape.design = sd;
                    shape.group = g;
                    const f = framesOf(pre + 'part', false);
                    if (f) { const at = list.length; push(shape, f); if (list.length === at) shape.group = 0; }
                }
                const item = leafItem(child, pre, !!holds);
                if (item && holds) item.group = g;
            }));
            if (list.length > 200) return null;
        } else {
            leafItem(block, '', false);
        }
        if (!list.length) return null;
        for (const bp of BPS) {
            const fits = shrink.filter(([it]) => it.f && it.f[bp]), its = fits.map(([it]) => it);
            const pos = r => block.align === 'center' ? r[0] + r[2] / 2 : block.align === 'right' ? r[0] + r[2] : r[0];
            // The lines keep their breaks when the box changes by the factor of the letters. More room would pull a word up.
            const next = fits.map(([it, key]) => {
                const r = it.f[bp], wide = Math.max(...its.filter(o => Math.abs(pos(o.f[bp]) - pos(r)) <= 2).map(o => o.f[bp][2])), w = Math.ceil(wide * grown(it, key, bp) - .01) + 1;
                return [block.align === 'center' ? round(pos(r) - w / 2) : block.align === 'right' ? r[0] + r[2] - w : r[0], r[1], w, r[3]];
            });
            its.forEach((it, k) => { it.f[bp] = rectN(next[k]); });
        }

        const bd = block.design || {};
        const section = { type: 'free', pad: 0, align: 'left', radius: block.radius || 0, w: W, h: { d: hOf('d') } };
        if (geo.t) section.h.t = hOf('t');
        if (geo.m) section.h.m = hOf('m');
        const bg = block.bg || (block.accent ? '@accent' : block.tint ? mixOf(page.ink, page.paper, 6) : '');
        const fg = block.fg || (block.accent ? inkOf(page) : '');
        if (bg) section.bg = bg;
        if (fg) section.fg = fg;
        if (block.anchor) section.anchor = block.anchor;
        const design = {};
        for (const k of SECTION_KEYS) if (bd[k] != null) design[k] = bd[k];
        if (bd.shadow && !design.elevation) design.elevation = 'medium';
        if (Object.keys(design).length) section.design = design;
        section.cols = [list];
        return section;
    }

    window.HomepageStudioFree = {
        REF, GUTTER, BPS, isAuto, isBox, isContainer, visibleAt, mode, refWidth, unit, origin, order, frames, flow, compile,
        convertible: CONVERTIBLE.slice(), rect: rectN, height: heightN, fontSize, roles, baseCSS, sectionCSS, setFrame, materialize, adopt, findSpot, align, distribute, groupScale, toFree,
        defaults: DEFAULTS
    };
})();

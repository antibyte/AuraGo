/* Layers panel of the Homepage Studio builder: a tree of sections, columns and items that stays in sync with the canvas. */
(function () {
    'use strict';
    const ICONS = {
        nav: 'menu', hero: 'layout-dashboard', split: 'panel-left', columns: 'columns-2', thirds: 'kanban', banner: 'megaphone', footer: 'equal',
        heading: 'heading', text: 'text-align-start', quote: 'quote', list: 'list', steps: 'list-ordered', button: 'mouse-pointer', divider: 'minus', space: 'expand',
        image: 'image', gallery: 'grid-3x3', feature: 'component', price: 'tag', stat: 'chart-bar', faq: 'circle-question-mark', contact: 'mail',
        free: 'app-window', shape: 'shapes', icon: 'sparkles', column: 'columns-2', group: 'group'
    };
    const TEXT_KEYS = ['title', 'text', 'value', 'label', 'eyebrow', 'caption', 'by', 'alt'];
    const DRAG_START = 5, EDGE = 30, INDENT = 14;

    function create(ed, container) {
        const B = ed.B, F = ed.F, st = ed.state, Ic = ed.Ic, lab = ed.label;
        const ctl = new AbortController();
        const { signal } = ctl;
        const collapsed = new Set();     // keys of rows the user folded
        const els = new Map();           // row key -> element
        let rows = [], byKey = new Map();
        let focusKey = '', anchorKey = '', hoverKey = '', edit = null, drag = null, press = null, stale = true;

        const list = document.createElement('div');
        list.className = 'hpb-layer-list';
        list.setAttribute('role', 'tree');
        list.setAttribute('aria-multiselectable', 'true');
        list.setAttribute('aria-label', lab('layers'));
        const line = document.createElement('div');
        line.className = 'hpb-layer-line';
        line.hidden = true;
        const hint = document.createElement('p');
        hint.className = 'hpb-layer-empty';
        hint.textContent = lab('layersEmpty');
        container.replaceChildren(list, line, hint);

        const pathOf = (P, j) => P + '.0.' + j;
        const excerpt = b => {
            for (const k of TEXT_KEYS) if (typeof b[k] === 'string' && b[k].trim()) return b[k].trim().replace(/\s+/g, ' ').slice(0, 60);
            return '';
        };
        // A free section has no text of its own: it is named after its largest heading.
        const headline = s => {
            let best = '', size = 0;
            for (const it of s.cols[0]) {
                const n = typeof it.title === 'string' && it.title.trim() ? F.fontSize(it, 'd') : 0;
                if (n > size) { size = n; best = it.title.trim().replace(/\s+/g, ' ').slice(0, 60); }
            }
            return best;
        };
        const nameOf = b => b.name || excerpt(b) || (b.type === 'free' && headline(b)) || lab(b.type);

        // ---- model -> rows -------------------------------------------------------------------------
        function buildRows() {
            const bp = ed.bp(), sel = new Set(st.paths), out = [];
            const push = r => { r.selected = r.selected ?? sel.has(r.path); out.push(r); return r; };
            const item = (P, j, b, depth) => push({ key: pathOf(P, j), kind: 'item', path: pathOf(P, j), paths: [pathOf(P, j)], P, depth,
                type: b.type, name: nameOf(b), hidden: !F.visibleAt(b, bp), lock: !!b.lock, free: true, canLock: true });
            st.page.blocks.forEach((s, P) => {
                const path = String(P), cols = B.columns(s.type) ? s.cols : [];
                const open = !collapsed.has(path), count = cols.reduce((n, c) => n + c.length, 0);
                push({ key: path, kind: 'section', path, paths: [path], P, depth: 0, type: s.type, name: nameOf(s), hidden: !F.visibleAt(s, bp),
                    expandable: count > 0, expanded: open, selected: sel.has(path) });
                if (!open || !count) return;
                if (s.type === 'free') {
                    const items = s.cols[0], seen = new Set();
                    for (let j = items.length - 1; j >= 0; j--) {
                        const it = items[j];
                        if (it.group == null) { item(P, j, it, 1); continue; }
                        if (seen.has(it.group)) continue;
                        seen.add(it.group);
                        const members = [];
                        items.forEach((m, k) => { if (m.group === it.group) members.unshift(k); });
                        const key = 'g:' + P + ':' + it.group, paths = members.map(k => pathOf(P, k)), open2 = !collapsed.has(key);
                        push({ key, kind: 'group', path: paths[0], paths, P, depth: 1, type: 'group', name: lab('layerGroup') + ' ' + it.group,
                            hidden: members.every(k => !F.visibleAt(items[k], bp)), lock: members.every(k => items[k].lock), canLock: true,
                            expandable: true, expanded: open2, selected: paths.every(p => sel.has(p)) });
                        if (open2) members.forEach(k => item(P, k, items[k], 2));
                    }
                    return;
                }
                cols.forEach((col, c) => {
                    const key = P + '.' + c, shown = !collapsed.has(key);
                    push({ key, kind: 'column', path: path, paths: [path], P, depth: 1, type: 'column', name: lab('layerColumn') + ' ' + (c + 1),
                        expandable: col.length > 0, expanded: shown, selected: st.slot === key });
                    if (shown) col.forEach((b, j) => push({ key: key + '.' + j, kind: 'item', path: key + '.' + j, paths: [key + '.' + j], P, depth: 2, type: b.type,
                        name: nameOf(b), hidden: !F.visibleAt(b, bp), lock: false, free: false }));
                });
            });
            return out;
        }

        // ---- rows -> DOM ---------------------------------------------------------------------------
        const glyph = (id, size = 14) => Ic.has(id) ? Ic.svg(id, { size }) : '';
        function makeRow() {
            const el = document.createElement('div');
            el.className = 'hpb-layer';
            el.setAttribute('role', 'treeitem');
            const small = (what) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.tabIndex = -1;
                b.dataset.layer = what;
                return b;
            };
            const icon = document.createElement('span'), name = document.createElement('span');
            icon.className = 'hpb-layer-ico';
            icon.setAttribute('aria-hidden', 'true');
            name.className = 'hpb-layer-name';
            el.append(small('toggle'), icon, name, small('lock'), small('hide'));
            return el;
        }
        function fill(el, r) {
            const [twist, icon, name, lock, hide] = el.children;
            el.dataset.key = r.key;
            if (r.kind === 'column') delete el.dataset.jump; else el.dataset.jump = r.path;
            el.dataset.kind = r.kind;
            el.style.setProperty('--d', r.depth);
            el.className = 'hpb-layer' + (r.selected ? ' is-selected' : '') + (r.hidden ? ' is-hidden' : '') + (r.lock ? ' is-locked' : '');
            el.tabIndex = r.tab ? 0 : -1;
            el.setAttribute('aria-level', r.depth + 1);
            el.setAttribute('aria-selected', String(!!r.selected));
            el.setAttribute('aria-label', r.name);
            if (r.expandable) el.setAttribute('aria-expanded', String(r.expanded)); else el.removeAttribute('aria-expanded');
            twist.hidden = !r.expandable;
            twist.innerHTML = glyph(r.expanded ? 'chevron-down' : 'chevron-right', 12);
            twist.setAttribute('aria-label', lab(r.expanded ? 'collapseLayer' : 'expandLayer'));
            icon.innerHTML = glyph(ICONS[r.type] || 'square');
            if (!edit || edit.key !== r.key) name.textContent = r.name;
            lock.hidden = !r.canLock;
            lock.innerHTML = glyph(r.lock ? 'lock' : 'lock-open', 13);
            lock.setAttribute('aria-pressed', String(!!r.lock));
            lock.setAttribute('aria-label', lab(r.lock ? 'unlock' : 'lock'));
            lock.title = lock.getAttribute('aria-label');
            hide.hidden = r.kind === 'column';
            hide.innerHTML = glyph(r.hidden ? 'eye-off' : 'eye', 13);
            hide.setAttribute('aria-pressed', String(!!r.hidden));
            hide.setAttribute('aria-label', lab(r.hidden ? 'showLayer' : 'hideLayer'));
            hide.title = hide.getAttribute('aria-label');
        }
        const sig = r => JSON.stringify([r.key, r.kind, r.depth, r.type, r.name, r.hidden, r.lock, r.canLock, r.expandable, r.expanded, r.selected, r.tab]);

        function render() {
            if (!st.page || container.hidden) { stale = true; return; }
            stale = false;
            const had = container.contains(document.activeElement);
            rows = buildRows();
            byKey = new Map(rows.map(r => [r.key, r]));
            hint.hidden = rows.length > 0;
            const tabKey = byKey.has(focusKey) ? focusKey : (rows.find(r => r.selected) || rows[0] || {}).key;
            rows.forEach((r, i) => {
                r.tab = r.key === tabKey;
                let el = els.get(r.key);
                if (!el) { el = makeRow(); els.set(r.key, el); }
                const s = sig(r);
                if (el._sig !== s) { fill(el, r); el._sig = s; }
                if (list.children[i] !== el) list.insertBefore(el, list.children[i] || null);
            });
            for (const [key, el] of els) if (!byKey.has(key)) { el.remove(); els.delete(key); }
            if (had && !container.contains(document.activeElement)) els.get(tabKey)?.focus({ preventScroll: true });
        }

        // ---- selection -----------------------------------------------------------------------------
        function expandTo(path) {
            const p = String(path || '').split('.');
            if (!p[0]) return;
            collapsed.delete(p[0]);
            if (p.length === 3) {
                collapsed.delete(p[0] + '.' + p[1]);
                const it = ed.block(path);
                if (it && it.group != null) collapsed.delete('g:' + p[0] + ':' + it.group);
            }
        }
        function onSelect() {
            if (!st.page) return;
            expandTo(st.path);
            if (!container.hidden) { render(); els.get(st.path)?.scrollIntoView({ block: 'nearest' }); } else stale = true;
        }
        function selectRow(r, e = {}) {
            if (!r) return;
            const toggle = e.ctrlKey || e.metaKey, range = e.shiftKey;
            const inFree = x => x.free || x.kind === 'group';
            if (range && byKey.has(anchorKey) && inFree(r)) {
                const a = rows.findIndex(x => x.key === anchorKey), z = rows.findIndex(x => x.key === r.key);
                const span = rows.slice(Math.min(a, z), Math.max(a, z) + 1).filter(x => inFree(x) && x.P === r.P);
                if (span.length && rows[a].P === r.P) { ed.select([...new Set(span.flatMap(x => x.paths))], { scroll: true }); return; }
            }
            if (toggle && inFree(r) && st.paths.length && st.paths.every(p => B.inFree(st.page, p) && p.split('.')[0] === String(r.P))) {
                ed.select(r.paths, { toggle: true, scroll: true });
                anchorKey = r.key;
                return;
            }
            anchorKey = r.key;
            if (r.kind === 'column') ed.select(String(r.P), { slot: r.key, scroll: true });
            else {
                // a member row enters its group, so only that item is selected
                const g = r.kind === 'item' && r.free ? ed.block(r.path)?.group : null;
                ed.select(r.paths, g != null ? { scroll: true, group: r.P + ':' + g } : { scroll: true });
            }
        }
        function toggleOpen(r, open) {
            if (open) collapsed.delete(r.key); else collapsed.add(r.key);
            render();
        }

        // ---- row actions ---------------------------------------------------------------------------
        function act(r, what) {
            if (!ed.canEdit() || !ed.arrange) return;
            if (!r.paths.every(p => st.paths.includes(p))) ed.select(r.paths);
            ed.arrange.run(what);
        }
        function rename(r) {
            if (!ed.canEdit() || !r || r.kind !== 'item' || !r.free || edit) return;
            const el = els.get(r.key), b = ed.block(r.path);
            if (!el || !b) return;
            const input = document.createElement('input');
            input.type = 'text';
            input.maxLength = 80;
            input.value = b.name || r.name;
            input.setAttribute('aria-label', lab('rename'));
            edit = { key: r.key };
            el.children[2].replaceChildren(input);
            input.focus();
            input.select();
            const done = (save, refocus = true) => {
                if (!edit) return;
                edit = null;
                const value = input.value.trim().slice(0, 80);
                el._sig = null;
                render();
                if (refocus) els.get(r.key)?.focus({ preventScroll: true });
                if (!save || value === r.name) return;
                ed.commit(p => {
                    const target = B.locate(p, r.path).block;
                    if (!target) return;
                    if (value) target.name = value; else delete target.name;
                }, { settle: false });
            };
            input.addEventListener('keydown', e => {
                e.stopPropagation();
                if (e.key === 'Enter') { e.preventDefault(); done(true); }
                else if (e.key === 'Escape') { e.preventDefault(); done(false); }
            }, { signal });
            input.addEventListener('blur', () => done(true, false), { signal });
        }

        const rowOf = target => {
            const el = target instanceof Element ? target.closest('.hpb-layer') : null;
            return el && list.contains(el) ? byKey.get(el.dataset.key) : null;
        };

        // ---- drag and drop -------------------------------------------------------------------------
        const sectionRows = P => rows.filter(x => x.P === P);
        function payloadOf(r) {
            if (r.kind === 'section') return { from: 'section', index: r.P };
            if (!r.free && r.kind === 'item') return { from: 'block', path: r.path };
            if (r.kind === 'column') return null;
            const mine = r.kind === 'item' && r.paths.every(p => st.paths.includes(p)) ? st.paths.filter(p => p.split('.')[0] === String(r.P) && B.inFree(st.page, p)) : r.paths;
            return { from: 'items', section: r.P, indices: mine.map(p => Number(p.split('.')[2])).sort((a, b) => a - b) };
        }
        const payloadBlocks = p => p.from === 'block' ? [ed.block(p.path)] : p.from === 'items' ? p.indices.map(j => st.page.blocks[p.section].cols[0][j]) : [];

        // Free rects for items that leave their section: the group keeps its relative layout, placed at a free spot.
        function freeRects(P, payload, bp) {
            const sec = st.page.blocks[P], keyed = [];
            if (payload.from === 'block') {
                const b = ed.block(payload.path), size = (F.defaults && F.defaults[b.type]) || [240, 80];
                return new Map([['n0', [...F.findSpot(sec, bp, size[0], size[1]), size[0], size[1]]]]);
            }
            payload.indices.forEach(j => {
                const it = st.page.blocks[payload.section].cols[0][j], r = it.f[bp] || it.f.d;
                keyed.push([j, r]);
            });
            const x0 = Math.min(...keyed.map(([, r]) => r[0])), y0 = Math.min(...keyed.map(([, r]) => r[1]));
            const w = Math.max(...keyed.map(([, r]) => r[0] + r[2])) - x0, h = Math.max(...keyed.map(([, r]) => r[1] + r[3])) - y0;
            const [sx, sy] = F.findSpot(sec, bp, Math.min(w, F.refWidth(sec, bp)), h);
            return new Map(keyed.map(([j, r]) => [j, [sx + r[0] - x0, sy + r[1] - y0, r[2], r[3]]]));
        }

        // The drop plan for a pointer over row r: { target | reorder, line:{key, below, depth}, into }.
        function plan(payload, r, frac) {
            const P = r.P, sec = st.page.blocks[P], bp = ed.bp(), upper = frac < .5;
            const gap = () => {
                const own = sectionRows(P), a = els.get(own[0].key), z = els.get(own.at(-1).key);
                const mid = (a.offsetTop + z.offsetTop + z.offsetHeight) / 2, above = els.get(r.key).offsetTop + els.get(r.key).offsetHeight * frac < mid;
                return { target: { kind: 'gap', index: above ? P : P + 1 }, line: { key: above ? own[0].key : own.at(-1).key, below: !above, depth: 0 } };
            };
            if (payload.from === 'section') return gap();
            const onlyItems = payloadBlocks(payload).some(b => B.itemOnly.includes(b.type));
            const toFree = () => {
                const kids = rows.filter(x => x.P === P && x.depth > 0);
                return { target: { kind: 'free', section: P, bp, rects: freeRects(P, payload, bp) },
                    line: kids.length ? { key: kids[0].key, below: false, depth: 1 } : null, into: kids.length ? '' : String(P) };
            };
            const free = sec.type === 'free';
            if (r.kind === 'section') {
                if (free && frac > .3 && frac < .7) return payload.from === 'items' && payload.section === P ? reorderPlan(payload, P, null, true, r) : toFree();
                return gap();
            }
            if (free) {
                if (payload.from === 'items' && payload.section === P) return reorderPlan(payload, P, Number(r.path.split('.')[2]), upper, r);
                return toFree();
            }
            if (onlyItems) return gap();
            if (r.kind === 'column') {
                const c = r.key, count = sec.cols[Number(c.split('.')[1])].length;
                return { target: { kind: 'list', slot: c, index: r.expanded ? 0 : count }, line: { key: c, below: true, depth: 2 } };
            }
            const [, c, j] = r.path.split('.').map(Number);
            return { target: { kind: 'list', slot: P + '.' + c, index: j + (upper ? 0 : 1) }, line: { key: r.key, below: !upper, depth: 2 } };
        }
        function reorderPlan(payload, P, ref, above, r) {
            let key = r.key;
            if (r.kind === 'group' && !above && r.expanded) key = rows.filter(x => x.P === P && x.depth === 2 && r.paths.includes(x.path)).at(-1)?.key || key;
            if (r.kind === 'section') key = rows.find(x => x.P === P && x.depth > 0)?.key || key;
            return { reorder: { P, idxs: payload.indices, ref, above }, line: { key, below: r.kind !== 'section' && !above, depth: r.kind === 'section' ? 1 : r.depth } };
        }

        // Moves the units (groups count as one) just above or below the reference unit; null ref = to the front.
        function orderAfter(s, { idxs, ref, above }) {
            const items = s.cols[0], key = i => items[i].group != null ? 'g' + items[i].group : 'i' + i, units = new Map();
            items.forEach((_, i) => { const k = key(i); (units.get(k) || units.set(k, []).get(k)).push(i); });
            const moving = new Set(idxs.map(key)), refKey = ref == null ? null : key(ref);
            if (refKey && moving.has(refKey)) return null;
            const go = [...units].filter(([k]) => moving.has(k)), rest = [...units].filter(([k]) => !moving.has(k));
            rest.splice(refKey == null ? rest.length : rest.findIndex(([k]) => k === refKey) + (above ? 1 : 0), 0, ...go);
            const next = rest.flatMap(([, m]) => m);
            return next.every((v, i) => v === i) ? null : next;
        }
        function reorder(spec) {
            if (!orderAfter(st.page.blocks[spec.P], spec)) return;
            ed.commit(p => {
                ed.presettle?.(p, spec.P);
                const s = p.blocks[spec.P], old = s.cols[0], next = orderAfter(s, spec);
                if (!next) return;
                s.cols[0] = next.map(i => old[i]);
                st.paths = spec.idxs.map(j => pathOf(spec.P, next.indexOf(j)));
                st.slot = '';
            });
        }

        function showLine(p) {
            line.hidden = !p || !p.line;
            for (const el of els.values()) el.classList.toggle('is-drop-into', !!p && p.into === el.dataset.key);
            if (!p || !p.line) return;
            const el = els.get(p.line.key);
            if (!el) { line.hidden = true; return; }
            line.style.top = (el.offsetTop + (p.line.below ? el.offsetHeight : 0) - 1) + 'px';
            line.style.left = (8 + p.line.depth * INDENT) + 'px';
        }
        function overRow(x, y) {
            const box = container.getBoundingClientRect();
            if (x < box.left || x > box.right || y < box.top || y > box.bottom || !rows.length) return null;
            const hit = document.elementFromPoint(x, y)?.closest?.('.hpb-layer');
            if (hit && list.contains(hit)) return { r: byKey.get(hit.dataset.key), el: hit };
            const first = els.get(rows[0].key), last = els.get(rows.at(-1).key);
            return y > last.getBoundingClientRect().bottom ? { r: rows.at(-1), el: last, tail: true } : y < first.getBoundingClientRect().top ? { r: rows[0], el: first, head: true } : null;
        }
        function aim(e) {
            const o = overRow(e.clientX, e.clientY);
            if (!o || !o.r) { drag.plan = null; showLine(null); return; }
            const box = o.el.getBoundingClientRect();
            const frac = o.tail ? 1 : o.head ? 0 : (e.clientY - box.top) / box.height;
            drag.plan = plan(drag.payload, o.r, frac);
            showLine(drag.plan);
        }
        function beginDrag(r, e) {
            const payload = payloadOf(r);
            if (!payload || !payload.from) return false;
            const ghost = document.createElement('div');
            ghost.className = 'hpb-layer-ghost';
            const count = payload.indices ? payload.indices.length : 1;
            ghost.textContent = count > 1 ? r.name + ' +' + (count - 1) : r.name;
            container.append(ghost);
            list.classList.add('is-dragging');
            drag = { payload, ghost, plan: null, last: e, raf: 0 };
            ed.overlay?.hover(null);
            tick();
            return true;
        }
        function place(e) {
            const box = container.getBoundingClientRect();
            drag.ghost.style.top = (e.clientY - box.top + container.scrollTop + 10) + 'px';
            drag.ghost.style.left = (e.clientX - box.left + container.scrollLeft + 12) + 'px';
        }
        // Scrolls near the edges and re-aims on every frame, so the line follows while the list moves under a still pointer.
        function tick() {
            if (!drag) return;
            const box = container.getBoundingClientRect(), y = drag.last.clientY;
            const speed = y < box.top + EDGE ? -(box.top + EDGE - y) / 3 : y > box.bottom - EDGE ? (y - box.bottom + EDGE) / 3 : 0;
            if (speed) container.scrollTop += Math.max(-24, Math.min(24, speed));
            place(drag.last);
            aim(drag.last);
            drag.raf = requestAnimationFrame(tick);
        }
        function endDrag(commit) {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onCancel);
            document.removeEventListener('keydown', onKey, true);
            press = null;
            if (!drag) return;
            const d = drag;
            drag = null;
            cancelAnimationFrame(d.raf);
            d.ghost.remove();
            list.classList.remove('is-dragging');
            showLine(null);
            if (!commit || !d.plan) return;
            if (d.plan.reorder) reorder(d.plan.reorder);
            else if (d.plan.target) ed.arrange?.drop(d.payload, d.plan.target);
        }
        function onMove(e) {
            if (e.pointerId !== press.id) return;
            if (!drag) {
                if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < DRAG_START) return;
                if (!beginDrag(press.row, e)) { endDrag(false); return; }
                suppress = true;
            }
            drag.last = e;
        }
        function onUp(e) {
            if (e.pointerId !== press.id) return;
            const was = !!drag;
            if (was) { drag.last = e; aim(e); }
            endDrag(was);
            if (was) setTimeout(() => { suppress = false; });
        }
        function onCancel() { endDrag(false); suppress = false; }
        function onKey(e) {
            if (e.key !== 'Escape') return;
            e.preventDefault();
            e.stopPropagation();
            endDrag(false);
            setTimeout(() => { suppress = false; });
        }
        let suppress = false;

        list.addEventListener('pointerdown', e => {
            if (e.button !== 0 || edit || press || !ed.canEdit() || e.target.closest('button,input')) return;
            const row = rowOf(e.target);
            if (!row || row.kind === 'column' || row.lock) return;
            press = { x: e.clientX, y: e.clientY, id: e.pointerId, row };
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onCancel);
            document.addEventListener('keydown', onKey, true);
        }, { signal });

        // ---- clicks, hover, keyboard ---------------------------------------------------------------
        list.addEventListener('click', e => {
            if (suppress) return;
            const r = rowOf(e.target);
            if (!r) return;
            const what = e.target.closest('[data-layer]')?.dataset.layer;
            if (what === 'toggle') toggleOpen(r, !r.expanded);
            else if (what === 'lock' || what === 'hide') act(r, what === 'lock' ? 'lock' : 'hide');
            else if (!edit) selectRow(r, e);
        }, { signal });
        list.addEventListener('dblclick', e => {
            const r = rowOf(e.target);
            if (r && e.target.closest('.hpb-layer-name')) rename(r);
        }, { signal });
        list.addEventListener('focusin', e => {
            const r = rowOf(e.target);
            if (r && e.target === els.get(r.key) && focusKey !== r.key) { focusKey = r.key; render(); }
        }, { signal });
        list.addEventListener('contextmenu', e => {
            const r = rowOf(e.target);
            if (!r || r.kind === 'column' || !ed.arrange?.menu) return;
            e.preventDefault();
            ed.arrange.menu(e, { path: r.path, kind: r.kind === 'section' ? 'section' : 'item' });
        }, { signal });
        list.addEventListener('pointermove', e => {
            if (drag) return;
            const r = rowOf(e.target), key = r && r.kind !== 'column' ? r.key : '';
            if (key === hoverKey) return;
            hoverKey = key;
            ed.overlay?.hover(key ? r.path : null);
        }, { signal });
        list.addEventListener('pointerleave', () => { hoverKey = ''; ed.overlay?.hover(null); }, { signal });

        function move(r, step) {
            const i = rows.findIndex(x => x.key === r.key), at = Math.max(0, Math.min(rows.length - 1, i + step));
            return rows[at];
        }
        function focusRow(r, e) {
            if (!r) return;
            focusKey = r.key;
            render();
            els.get(r.key)?.focus();
            if (!e.ctrlKey && !e.metaKey) selectRow(r, { shiftKey: e.shiftKey });
        }
        function shift(r, up) {
            if (!ed.canEdit() || !ed.arrange) return;
            if (!r.paths.every(p => st.paths.includes(p))) ed.select(r.paths);
            if (r.kind === 'column') return;
            if (r.free || r.kind === 'group') ed.arrange.run('order', up ? 'forward' : 'backward');
            else ed.arrange.run('move', up ? 'up' : 'down');
            if (st.path && els.has(st.path)) { focusKey = st.path; render(); els.get(st.path).focus(); }
        }
        list.addEventListener('keydown', e => {
            const el = e.target;
            if (edit || !el.classList?.contains('hpb-layer')) return;
            const r = byKey.get(el.dataset.key);
            if (!r || e.isComposing) return;
            const handled = () => { e.preventDefault(); e.stopPropagation(); };
            if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) { handled(); shift(r, e.key === 'ArrowUp'); return; }
            if (e.altKey || ((e.ctrlKey || e.metaKey) && e.key.length === 1)) return;
            switch (e.key) {
                case 'ArrowDown': handled(); focusRow(move(r, 1), e); break;
                case 'ArrowUp': handled(); focusRow(move(r, -1), e); break;
                case 'Home': handled(); focusRow(rows[0], e); break;
                case 'End': handled(); focusRow(rows.at(-1), e); break;
                case 'ArrowRight':
                    handled();
                    if (r.expandable && !r.expanded) toggleOpen(r, true); else if (r.expandable) focusRow(move(r, 1), e);
                    break;
                case 'ArrowLeft': {
                    handled();
                    if (r.expandable && r.expanded) { toggleOpen(r, false); break; }
                    const parent = rows.slice(0, rows.indexOf(r)).reverse().find(x => x.depth < r.depth);
                    if (parent) focusRow(parent, { ctrlKey: true });
                    break;
                }
                case ' ': handled(); selectRow(r, { ctrlKey: true }); break;
                case 'F2': handled(); rename(r); break;
                case 'Enter': handled(); if (r.free && r.kind === 'item') rename(r); else selectRow(r, {}); break;
                case 'Delete': case 'Backspace':
                    if (r.kind === 'column' || !ed.canEdit()) break;
                    handled();
                    if (!r.paths.every(p => st.paths.includes(p))) ed.select(r.paths);
                    ed.arrange?.run('delete');
                    break;
                default:
            }
        }, { signal });

        // ---- lifecycle -----------------------------------------------------------------------------
        const offs = [ed.on('select', onSelect), ed.on('device', () => render())];
        const watch = new MutationObserver(() => { if (!container.hidden && stale) { render(); els.get(st.path)?.scrollIntoView({ block: 'nearest' }); } });
        watch.observe(container, { attributes: true, attributeFilter: ['hidden'] });
        function dispose() {
            if (signal.aborted) return;
            endDrag(false);
            ctl.abort();
            watch.disconnect();
            offs.forEach(off => off());
            ed.overlay?.hover(null);
            els.clear();
            container.replaceChildren();
        }
        ed.signal?.addEventListener('abort', dispose, { once: true });
        return { refresh: render, dispose };
    }
    window.HomepageStudioLayers = { create };
})();

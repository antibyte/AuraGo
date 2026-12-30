/* Homepage Studio pro editor: every pointer gesture. One state machine
   idle -> armed -> active (move | resize | rotate | secResize | marquee | pan) -> idle.
   Every exit leaves through cleanup(), which restores all previews. Drop commits go through
   ed.arrange / ed.media / ed.commit, never straight into the model. */
(function () {
    'use strict';

    const MOUSE_PX = 4, TOUCH_PX = 8, HOLD_MS = 350, SNAP_PX = 6, GAP_PX = 10, EDGE_PX = 40, SCROLL_MAX = 18;
    const FONT_TYPES = ['heading', 'text', 'quote', 'stat'];
    const MULTI_ROLE = ['hero', 'split', 'banner', 'contact', 'gallery'];
    const NOT_CONVERTIBLE = ['free', 'columns', 'thirds', 'nav', 'footer', 'space'];
    const NO_LIST = ['shape', 'icon'];
    const MODS = ['Shift', 'Control', 'Alt', 'Meta'];

    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const secOf = path => Number(String(path).split('.')[0]);
    const itemOf = path => Number(String(path).split('.')[2]);
    const safe = fn => { try { fn(); } catch (err) { /* cleanup has to run to the end */ } };
    const obj = r => ({ x: r[0], y: r[1], w: r[2], h: r[3] });
    const arr = r => [r.x, r.y, r.w, r.h];
    const unionOf = (a, r) => {
        if (!a) return { x: r[0], y: r[1], w: r[2], h: r[3] };
        const x = Math.min(a.x, r[0]), y = Math.min(a.y, r[1]);
        return { x, y, w: Math.max(a.x + a.w, r[0] + r[2]) - x, h: Math.max(a.y + a.h, r[1] + r[3]) - y };
    };
    const norm180 = a => { const v = ((a + 180) % 360 + 360) % 360 - 180; return v === -180 ? 180 : v; };

    function create(ed) {
        let g = null, last = null, raf = 0, disposed = false;
        let swallow = false, swallowTimer = 0, space = false, savedCursor = null;
        let wheelAcc = 0, wheelAt = null, wheelRaf = 0;
        const offs = [];

        const cv = () => ed.canvas, ov = () => ed.overlay;
        const stage = () => ed.q('.hpb-stage');
        const page = () => ed.state.page;
        const gone = () => disposed || (ed.shell && ed.shell.isConnected === false) || !!(ed.studio && ed.studio.disposed);
        const pt = e => ({ cx: e.clientX, cy: e.clientY, shift: !!e.shiftKey, ctrl: !!(e.ctrlKey || e.metaKey), alt: !!e.altKey });
        const pathOf = e => (e.composedPath ? e.composedPath() : [e.target]);
        const el1 = n => n && n.nodeType === 1;

        // ---- cursor, swallowed clicks ---------------------------------------------------------
        function setCursor(v) {
            const s = stage(); if (!s) return;
            if (savedCursor === null) savedCursor = s.style.cursor || '';
            s.style.cursor = v;
        }
        function restoreCursor() {
            const s = stage();
            if (s && savedCursor !== null) s.style.cursor = space ? 'grab' : savedCursor;
            if (!space) savedCursor = null;
        }
        function clearSwallow() { swallow = false; clearTimeout(swallowTimer); }
        function swallowAfterRelease() {
            swallow = true; clearTimeout(swallowTimer);
            swallowTimer = setTimeout(() => { swallow = false; }, 4000);
            const done = () => {
                window.removeEventListener('pointerup', done, true); window.removeEventListener('pointercancel', done, true);
                clearTimeout(swallowTimer); swallowTimer = setTimeout(() => { swallow = false; }, 300);
            };
            if (g && g.id != null) { window.addEventListener('pointerup', done, true); window.addEventListener('pointercancel', done, true); }
            else done();
        }

        // ---- cleanup: the one place that restores everything ----------------------------------
        function cleanup() {
            const x = g;
            if (!x) return false;
            g = null;
            clearTimeout(x.timer);
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
            window.removeEventListener('pointermove', move, true);
            window.removeEventListener('pointerup', up, true);
            window.removeEventListener('pointercancel', abortEvent, true);
            window.removeEventListener('touchmove', touchMove, true);
            const c = cv(), o = ov(), s = stage();
            if (c) {
                if (x.tr.size) safe(() => c.translate([...x.tr], 0, 0));
                x.placed.forEach(p => safe(() => c.place(p, null)));
                x.rotated.forEach(p => safe(() => c.rotate(p, null)));
                if (x.preview) safe(() => c.preview(null));
                x.lifted.forEach(i => safe(() => c.lift(i, false)));
            }
            x.els.forEach(el => safe(() => { el.style.translate = ''; }));
            if (x.ghost) safe(() => x.ghost.remove());
            if (x.chip) safe(() => x.chip.remove());
            if (x.dup) safe(() => x.dup.remove());
            if (o && x.phase === 'active') {
                [() => o.guides(null), () => o.gaps(null), () => o.labels(null), () => o.marquee(null), () => o.insertion(null),
                    () => o.target(null), () => o.ghostBox(null), () => o.follow && o.follow(null), () => x.hover && o.hover(null), () => o.setDragging(false)].forEach(safe);
            }
            if (s) {
                safe(() => { ['is-gesture', 'is-' + x.kind].forEach(n => s.classList.remove(n)); });
                if (x.captured) safe(() => s.releasePointerCapture(x.id));
            }
            if (x.phase === 'active') restoreCursor();
            if (x.emitted) safe(() => ed.emit('gesture', { active: false }));
            return true;
        }

        function cancel() {
            const wasActive = !!g && g.phase === 'active' && g.source !== 'file';
            if (g && wasActive) swallowAfterRelease();
            return cleanup();
        }
        const abortEvent = e => { if (g && (g.id == null || e.pointerId === g.id)) cancel(); };

        // ---- arming ---------------------------------------------------------------------------
        function arm(e, kind, extra) {
            const touch = e.pointerType === 'touch';
            cv().settle();
            const p0 = cv().toPaper(e.clientX, e.clientY);
            g = Object.assign({
                kind, phase: 'armed', id: e.pointerId, x0: e.clientX, y0: e.clientY, p0, touch,
                held: !touch || !!(extra && extra.instant), tr: new Set(), placed: new Set(), rotated: new Set(), lifted: new Set(),
                els: [], preview: false, ghost: null, chip: null, emitted: false, captured: false, dirty: false, result: null,
                pageRef: page()
            }, extra);
            last = pt(e);
            window.addEventListener('pointermove', move, true);
            window.addEventListener('pointerup', up, true);
            window.addEventListener('pointercancel', abortEvent, true);
            if (touch) {
                window.addEventListener('touchmove', touchMove, { capture: true, passive: false });
                if (!g.held) {
                    const me = g;
                    me.timer = setTimeout(() => {
                        if (g !== me) return;
                        me.held = true;
                        if (navigator.vibrate) safe(() => navigator.vibrate(8));
                        if (Math.hypot(last.cx - me.x0, last.cy - me.y0) >= TOUCH_PX) cleanup();
                    }, HOLD_MS);
                }
            }
            return g;
        }

        const touchMove = e => { if (g && g.touch && (g.held || g.phase === 'active') && e.cancelable) e.preventDefault(); };

        function down(e) {
            if (gone()) return;
            clearSwallow();
            const s = stage(), path = pathOf(e);
            if (!s || !path.includes(s)) return;
            if (g) { const touched = g.touch || e.pointerType === 'touch'; cancel(); if (touched) return; }
            if (!e.isPrimary || !ed.canEdit() || !cv()) return;
            const first = path[0];
            if (el1(first) && first.closest && first.closest('.hpb-menu,.hpb-help,.hpb-quick,.hpb-plus,.hpb-format,[data-sec]:not([data-sec=move])')) return;
            const r = s.getBoundingClientRect();
            if (e.clientX - r.left >= s.clientWidth || e.clientY - r.top >= s.clientHeight) return;   // scrollbar
            const editing = cv().editing && cv().editing();
            if (editing) {
                if (el1(first) && first.closest && first.closest('[contenteditable]')) return;       // text selection stays native
                safe(() => cv().endEdit(true));
            }
            if (e.button === 1 || (space && e.button === 0)) {
                e.preventDefault();
                arm(e, 'pan', { instant: true, sl: s.scrollLeft, st: s.scrollTop });
                begin();
                return;
            }
            if (e.button !== 0) return;
            const spec = decide(e, path, first);
            if (!spec) return;
            if (e.pointerType !== 'touch' || spec.instant) e.preventDefault();
            arm(e, spec.kind, spec);
            if (spec.focus !== false) safe(() => cv().focus(ed.state.path));
        }

        // Decides what a pointerdown means. Returns null when nothing may start.
        function decide(e, path, first) {
            const B = ed.B, pg = page(), mod = e.ctrlKey || e.metaKey || e.shiftKey;
            const hEl = path.find(n => el1(n) && n.dataset && n.dataset.h !== undefined);
            if (hEl) return decideHandle(e, path, hEl);
            const sec = path.find(n => el1(n) && n.dataset && n.dataset.sec === 'move');
            if (sec) {
                const holder = path.find(n => el1(n) && n.dataset && n.dataset.section !== undefined);
                const i = holder ? Number(holder.dataset.section) : NaN;
                if (!Number.isInteger(i) || !pg.blocks[i]) return null;
                if (!ed.state.paths.includes(String(i))) ed.select(String(i));
                return { kind: 'move', payload: { from: 'section', index: i }, instant: true };
            }
            const hit = cv().hit(e.clientX, e.clientY);
            if (!hit || hit.kind === 'paper' || !hit.path) return e.pointerType === 'touch' ? null : { kind: 'marquee', sec: -1, focus: false };
            if (hit.kind === 'item') {
                const before = ed.state.paths.slice();
                if (mod) { ed.select(hit.path, { toggle: true }); if (!ed.state.paths.includes(hit.path)) return null; }
                else if (!before.includes(hit.path)) ed.select(hit.path);
                const P = secOf(hit.path), blocks = pg.blocks[P] && pg.blocks[P].cols ? pg.blocks[P].cols[0] : [];
                const indices = ed.state.paths.filter(p => B.inFree(pg, p) && secOf(p) === P).map(itemOf)
                    .filter(j => blocks[j] && !blocks[j].lock).sort((a, b) => a - b);
                const sole = !mod && before.length === 1 && before[0] === hit.path;
                const click = sole && hit.field ? { path: hit.path, field: hit.field } : null;
                if (!indices.length || !indices.includes(itemOf(hit.path))) return { kind: 'click', click, altPick: e.altKey && !mod, focus: true };
                return { kind: 'move', payload: { from: 'items', section: P, indices }, click, altPick: e.altKey && !mod, probe: cv().el(hit.path) };
            }
            if (hit.kind === 'block') {
                if (!ed.state.paths.includes(hit.path)) ed.select(hit.path);
                const b = B.locate(pg, hit.path).block;
                if (b && b.lock) return { kind: 'click' };
                return { kind: 'move', payload: { from: 'block', path: hit.path }, probe: cv().el(hit.path) };
            }
            const P = Number(hit.section != null ? hit.section : hit.path), b = pg.blocks[P];
            if (!b) return null;
            if (b.type === 'free') return e.pointerType === 'touch' ? null : { kind: 'marquee', sec: P, focus: false };
            if (NOT_CONVERTIBLE.includes(b.type)) return e.pointerType === 'touch' ? null : { kind: 'marquee', sec: -1, focus: false };
            const he = el1(first) && first.closest ? first : null;
            let role = '', el = null;
            if (MULTI_ROLE.includes(b.type)) {
                const f = he && he.closest('[data-field]'), im = he && he.closest('img,.art'), cta = he && he.closest('.cta');
                if (f) { role = f.dataset.field; el = f; } else if (im) { role = 'image'; el = im; } else if (cta) { role = 'cta'; el = cta; }
            } else { role = hit.field || 'main'; el = he && he.closest('[data-block]'); }
            if (!role || !el) return e.pointerType === 'touch' ? null : { kind: 'marquee', sec: -1, focus: false };
            if (!ed.state.paths.includes(String(P))) ed.select(String(P));
            return { kind: 'move', payload: { from: 'virtual', section: P, role, el }, probe: el };
        }

        function decideHandle(e, path, hEl) {
            const pg = page(), B = ed.B, h = hEl.dataset.h;
            const holder = path.find(n => el1(n) && n.dataset && (n.dataset.path !== undefined || n.dataset.section !== undefined));
            if (h === 'sec-s') {
                const P = holder && holder.dataset.section !== undefined ? Number(holder.dataset.section) : secOf(holder && holder.dataset.path);
                return pg.blocks[P] && pg.blocks[P].type === 'free' ? { kind: 'secResize', P, instant: true, focus: false } : null;
            }
            let paths = holder && holder.dataset.path !== undefined ? [holder.dataset.path] : ed.state.paths.slice();
            paths = paths.filter(p => B.inFree(pg, p));
            if (!paths.length) return null;
            const P = secOf(paths[0]);
            paths = paths.filter(p => secOf(p) === P);
            const list = pg.blocks[P].cols[0];
            const idx = paths.map(itemOf);
            if (idx.some(j => !list[j] || list[j].lock)) return null;
            if (h === 'rot') return idx.length === 1 ? { kind: 'rotate', P, indices: idx, instant: true, focus: false } : null;
            return { kind: 'resize', P, indices: idx, handle: h, instant: true, focus: false };
        }

        // ---- pointer flow ---------------------------------------------------------------------
        function move(e) {
            if (!g || (g.id != null && e.pointerId !== g.id)) return;
            if (g.id != null && e.pointerType === 'mouse' && e.buttons === 0) { cancel(); return; }   // the release was missed
            const list = e.getCoalescedEvents ? e.getCoalescedEvents() : [];
            last = pt(list.length ? list[list.length - 1] : e);
            if (g.phase === 'armed') {
                const dist = Math.hypot(last.cx - g.x0, last.cy - g.y0);
                if (g.touch && !g.held) { if (dist >= TOUCH_PX) cleanup(); return; }
                if (dist >= (g.touch ? TOUCH_PX : MOUSE_PX) && g.kind !== 'click') {
                    if (!begin()) return;
                }
                else return;
            }
            g.dirty = true;
            request();
        }

        function up(e) {
            if (!g || (g.id != null && e.pointerId !== g.id)) return;
            last = Object.assign(last || {}, { shift: !!e.shiftKey, ctrl: !!(e.ctrlKey || e.metaKey), alt: !!e.altKey });
            finish();
        }

        function finish() {
            const x = g;
            if (!x) return;
            if (x.phase === 'armed') {
                cleanup();
                if (x.altPick) {                                  // Alt+click without movement picks the item below
                    const h = cv().hit(x.x0, x.y0, { alt: true });
                    if (h && h.path) { ed.select(h.path); return; }
                }
                if (x.click && ed.state.paths.length === 1 && ed.state.paths[0] === x.click.path) {
                    safe(() => cv().startEdit(x.click.path, x.click.field, { cx: x.x0, cy: x.y0 }));
                }
                return;
            }
            if (x.dirty) { x.dirty = false; frame(); }
            const res = x.result;
            cleanup();
            if (x.source !== 'file') { swallow = true; clearTimeout(swallowTimer); swallowTimer = setTimeout(() => { swallow = false; }, 300); }
            commit(x, res);
        }

        function commit(x, res) {
            const ar = ed.arrange;
            if (x.kind === 'move') {
                if (!res || !res.target) return;
                ar.drop(x.payload, res.target, { duplicate: !!res.dup });
            } else if (x.kind === 'resize' || x.kind === 'rotate') {
                if (res) ar.applyFrames(x.P, res.rects, { bp: x.bp, fonts: res.fonts, rot: res.rot });
            } else if (x.kind === 'secResize') {
                if (res && res.h != null) {
                    ed.commit(p => { const s = p.blocks[x.P]; s.h = Object.assign({}, s.h, { [x.bp]: ed.F.height(Math.max(res.h, x.bottom || 0)) }); });
                }
            } else if (x.kind === 'marquee') {
                if (res) ed.select(res.paths, { add: !!res.add });
            }
        }

        function request() {
            if (!raf && g && g.phase === 'active') raf = requestAnimationFrame(tick);
        }

        function tick() {
            raf = 0;
            const x = g;
            if (!x || x.phase !== 'active') return;
            const s = stage();
            if (!s || s.isConnected === false || (x.probe && x.probe.isConnected === false) || ed.state.page !== x.pageRef || gone()) { cancel(); return; }
            let scrolled = false;
            x.scrolling = false;
            if (x.autoscroll && last && x.kind !== 'pan') scrolled = autoScroll(s);
            if (x.dirty || scrolled) { x.dirty = false; frame(); }
            if (x.scrolling) request();
        }

        function edgeSpeed(near, far) {
            const v = d => Math.ceil(Math.pow(clamp(d / EDGE_PX, 0, 1), 1.7) * SCROLL_MAX);
            if (near < EDGE_PX && near > -EDGE_PX) return -v(EDGE_PX - near);
            if (far < EDGE_PX && far > -EDGE_PX) return v(EDGE_PX - far);
            return 0;
        }

        function autoScroll(s) {
            const r = s.getBoundingClientRect();
            const vx = last.cy >= r.top - EDGE_PX && last.cy <= r.bottom + EDGE_PX ? edgeSpeed(last.cx - r.left, r.right - last.cx) : 0;
            const vy = last.cx >= r.left - EDGE_PX && last.cx <= r.right + EDGE_PX ? edgeSpeed(last.cy - r.top, r.bottom - last.cy) : 0;
            if (!vx && !vy) return false;
            const bx = s.scrollLeft, by = s.scrollTop;
            if (vx) s.scrollLeft = bx + vx;
            if (vy) s.scrollTop = by + vy;
            const moved = s.scrollLeft !== bx || s.scrollTop !== by;
            g.scrolling = moved;
            return moved;
        }

        // ---- begin ----------------------------------------------------------------------------
        function begin() {
            const x = g, s = stage();
            if (!x || !s || !cv()) { cleanup(); return false; }
            clearTimeout(x.timer);
            x.phase = 'active';
            x.dirty = true;
            if (x.id != null) { try { s.setPointerCapture(x.id); x.captured = true; } catch (err) { /* capture is optional */ } }
            ['is-gesture', 'is-' + x.kind].forEach(n => s.classList.add(n));
            setCursor(x.kind === 'pan' ? 'grabbing' : x.kind === 'marquee' ? 'crosshair' : x.kind === 'move' ? 'grabbing' : '');
            x.s0 = cv().scale(); x.cw0 = cv().paperWidth();
            x.emitted = true;
            ed.emit('gesture', { active: true });
            if (ov()) { ov().setDragging(true); }
            x.bp = ed.bp();
            let ok = true;
            if (x.kind !== 'pan') x.geo = readGeo(x.kind === 'move');
            const setup = { move: beginMove, resize: beginResize, rotate: beginRotate, secResize: beginSecResize, marquee: beginMarquee, pan: () => true }[x.kind];
            try { ok = setup ? setup() !== false : false; } catch (err) { ok = false; }
            if (!ok || g !== x) { if (g === x) cleanup(); return false; }
            x.autoscroll = x.kind !== 'pan';
            if (x.kind === 'pan') frame();
            return true;
        }

        // ---- geometry cache -------------------------------------------------------------------
        function readGeo(full) {
            const c = cv(), pg = page(), F = ed.F, bp = g.bp, n = pg.blocks.length;
            const secs = pg.blocks.map((b, i) => ({ type: b.type, box: c.sectionBox(i) || { x: 0, y: 0, w: c.paperWidth(), h: 0 } }));
            const bounds = secs.map(s => s.box.y);
            bounds.push(n ? secs[n - 1].box.y + secs[n - 1].box.h : 0);
            const cw = c.paperWidth();
            const geo = { k: c.k(), s: c.scale(), cw, bp, W: pg.width, secs, bounds, free: new Map(), struct: new Map(), cols: new Map() };
            geo.uRef = F.unit(bp, 'manual', cw, pg.width);
            geo.oRef = F.origin(bp, 'manual', cw, pg.width);
            if (full) pg.blocks.forEach((b, i) => { if (ed.B.columns(b.type) > 1) geo.cols.set(i, readCols(i)); });
            return geo;
        }

        function paperRect(el) {
            const c = cv(), r = el.getBoundingClientRect(), a = c.toPaper(r.left, r.top), b = c.toPaper(r.right, r.bottom);
            return { x: a.x, y: a.y, w: b.x - a.x, h: b.y - a.y };
        }

        function readCols(i) {
            const root = cv().sectionEl(i);
            if (!root) return [];
            return Array.from(root.querySelectorAll('[data-slot]')).map(el => ({
                slot: el.dataset.slot, rect: paperRect(el),
                kids: Array.from(el.querySelectorAll(':scope > [data-block]')).map(paperRect)
            }));
        }

        function freeInfo(P) {
            const geo = g.geo;
            let f = geo.free.get(P);
            if (f) return f;
            const sec = page().blocks[P], fld = cv().field(P), fr = ed.F.frames(sec, geo.bp);
            const live = ed.live ? ed.live(P) : null;          // what the user sees, including rows pushed by grown text
            const mh = geo.secs[P].box.h / fld.u;
            f = { kind: 'free', P, sec, key: 'f' + P, x0: fld.x0, y0: fld.y0, u: fld.u, ref: fr.width, height: mh > 0 ? Math.max(1, Math.round(mh)) : fr.height,
                rects: Array.isArray(live) ? live : fr.rects, hidden: fr.hidden };
            geo.free.set(P, f);
            return f;
        }

        function targetsOf(f, skip) {
            const out = [];
            f.rects.forEach((r, j) => { if (r && !(f.hidden && f.hidden.has(j)) && !(skip && skip.has(j))) out.push({ x: r[0], y: r[1], w: r[2], h: r[3], id: j }); });
            return out;
        }

        function structInfo(P) {
            const geo = g.geo;
            let f = geo.struct.get(P);
            if (f) return f;
            const box = geo.secs[P].box, u = geo.uRef, x0 = geo.oRef, y0 = box.y;
            const skip = g.els[0] || (g.payload && g.payload.el);
            const targets = [];
            const root = cv().sectionEl(P);
            if (root) {
                Array.from(root.querySelectorAll('[data-field],img,.art,.cta')).forEach((el, id) => {
                    if (skip && (el === skip || el.contains(skip) || skip.contains(el))) return;
                    const r = paperRect(el);
                    if (r.w < 1 || r.h < 1) return;
                    targets.push({ x: Math.round((r.x - x0) / u), y: Math.round((r.y - y0) / u), w: Math.round(r.w / u), h: Math.round(r.h / u), id });
                });
            }
            f = { kind: 'convert', P, key: 's' + P, x0, y0, u, ref: geo.W, height: Math.round(box.h / u), targets };
            geo.struct.set(P, f);
            return f;
        }

        // ---- move ------------------------------------------------------------------------------
        function newSizes(blocks) {
            const F = ed.F, sizes = blocks.map(b => (b.f && b.f.d) ? [b.f.d[2], b.f.d[3], b.f.d[0], b.f.d[1]] : (F.defaults[b.type] || [320, 160]).concat([null, null]));
            const keep = sizes.every(s => s[2] != null);
            let y = 0;
            const rects = sizes.map(s => {
                if (keep) return [s[2], s[3], s[0], s[1]];
                const r = [0, y, s[0], s[1]]; y += s[1] + 24; return r;
            });
            const u = rects.reduce(unionOf, null);
            return rects.map(r => [r[0] - u.x, r[1] - u.y, r[2], r[3]]).concat([[u.w, u.h]]);
        }

        function beginMove() {
            const x = g, c = cv(), pg = page(), geo = x.geo;
            x.paths = []; x.items = [];
            if (x.factory) { x.payload = x.factory(); if (!x.payload) return false; }
            const pay = x.payload;
            x.rects0 = new Map();
            x.srcSec = -1;
            if (pay.from === 'items') {
                const src = x.src = freeInfo(pay.section);
                let u0 = null;
                pay.indices.forEach(j => { const r = src.rects[j]; if (r) { x.rects0.set(j, r.slice()); u0 = unionOf(u0, r); } });
                if (!u0) return false;
                x.U0 = u0; x.srcSec = pay.section; x.movers = new Set(pay.indices);
                x.startBox = { x: src.x0 + u0.x * src.u, y: src.y0 + u0.y * src.u, w: u0.w * src.u, h: u0.h * src.u };
                x.paths = pay.indices.map(j => pay.section + '.0.' + j);
                x.items = pay.indices.map(j => pg.blocks[pay.section].cols[0][j]);
            } else if (pay.from === 'block' || pay.from === 'virtual') {
                const r = pay.from === 'block' ? c.blockBox(pay.path) : paperRect(pay.el);
                x.startBox = { x: r.x, y: r.y, w: r.w, h: r.h };
                x.U0 = { x: 0, y: 0, w: Math.max(1, Math.round(r.w / geo.uRef)), h: Math.max(1, Math.round(r.h / geo.uRef)) };
                x.rects0.set('n0', [0, 0, x.U0.w, x.U0.h]);
                x.srcSec = pay.from === 'block' ? secOf(pay.path) : pay.section;
                if (pay.from === 'block') x.paths = [pay.path]; else x.els = [pay.el];
                x.items = pay.from === 'block' ? [ed.B.locate(pg, pay.path).block] : [];
            } else if (pay.from === 'section') {
                const b = geo.secs[pay.index].box;
                x.startBox = { x: b.x, y: b.y, w: b.w, h: b.h };
                x.U0 = { x: 0, y: 0, w: b.w, h: b.h };
                x.srcSec = pay.index; x.paths = [String(pay.index)]; x.items = [];
            } else {
                // new blocks (palette, preset, paste) and OS files: the exact ghost follows the pointer
                x.p0 = c.toPaper(last.cx, last.cy);
                x.ghost = c.ghost(pay.blocks, pg);
                x.items = pay.blocks;
                if (pay.section) {
                    const w = x.ghost ? x.ghost.w : geo.cw, h = x.ghost ? x.ghost.h : 160;
                    x.U0 = { x: 0, y: 0, w, h };
                    x.startBox = { x: x.p0.x - Math.min(w / 2, 160 / geo.k), y: x.p0.y - Math.min(h / 2, 24 / geo.k), w, h };
                } else {
                    const rel = newSizes(pay.blocks), size = rel.pop();
                    rel.forEach((r, k) => x.rects0.set('n' + k, r));
                    x.U0 = { x: 0, y: 0, w: size[0], h: size[1] };
                    const w = size[0] * geo.uRef, h = size[1] * geo.uRef;
                    x.startBox = { x: x.p0.x - Math.min(w / 2, 200 / geo.k), y: x.p0.y - Math.min(h / 2, 120 / geo.k), w, h };
                }
            }
            if (pay.from === 'items' || pay.from === 'block' || pay.from === 'virtual' || pay.from === 'section') {
                const L = pay.from === 'items' ? pay.section : pay.from === 'section' ? pay.index : x.srcSec;
                if (pg.blocks[L]) { if (pay.from === 'section') c.lift(L, true, { section: true }); else c.lift(L, true); x.lifted.add(L); }
            }
            x.stick = { key: '', x: null, y: null };
            x.tkey = '';
            x.hover = false;
            return true;
        }

        function nearestBoundary(py) {
            const b = g.geo.bounds;
            let best = 0;
            b.forEach((v, i) => { if (Math.abs(v - py) < Math.abs(b[best] - py)) best = i; });
            return best;
        }

        function boundaryAt(py) {
            const geo = g.geo, n = geo.secs.length;
            if (!n) return 0;
            if (py <= geo.bounds[0]) return 0;
            if (py >= geo.bounds[n]) return n;
            const r = (g.tkey.startsWith('gap') ? GAP_PX + 4 : GAP_PX) / geo.k;
            for (let i = 0; i <= n; i++) {
                if (Math.abs(py - geo.bounds[i]) > r) continue;
                const inside = py < geo.bounds[i] ? i - 1 : i;
                if (inside === g.srcSec) continue;
                return i;
            }
            return -1;
        }

        function sectionAt(py) {
            const b = g.geo.bounds, n = g.geo.secs.length;
            for (let i = 0; i < n; i++) if (py < b[i + 1]) return i;
            return n - 1;
        }

        function itemOnly() { return g.items && g.items.some(b => b && NO_LIST.includes(b.type)); }

        function gapTarget(index, boxX) {
            const geo = g.geo;
            return { kind: 'gap', index, x: Math.round((boxX - geo.oRef) / geo.uRef), key: 'gap' + index };
        }

        function targetAt(p, boxX) {
            const x = g, pay = x.payload, geo = x.geo, pg = page();
            if (pay.from === 'section' || (pay.from === 'new' && pay.section)) {
                const i = boundaryAt(p.y);
                return gapTarget(i >= 0 ? i : nearestBoundary(p.y), boxX);
            }
            const gi = boundaryAt(p.y);
            if (gi >= 0) return gapTarget(gi, boxX);
            const i = sectionAt(p.y), b = pg.blocks[i];
            if (!b) return gapTarget(0, boxX);
            if (b.type === 'free') return { kind: 'free', section: i, key: 'f' + i };
            if (ed.B.columns(b.type) > 1 && pay.from !== 'virtual' && !itemOnly()) {
                const cols = geo.cols.get(i) || [];
                if (cols.length) {
                    let col = cols.find(cl => p.x >= cl.rect.x && p.x <= cl.rect.x + cl.rect.w);
                    if (!col) col = cols.reduce((a, cl) => Math.abs(cl.rect.x + cl.rect.w / 2 - p.x) < Math.abs(a.rect.x + a.rect.w / 2 - p.x) ? cl : a);
                    const index = col.kids.filter(k => k.y + k.h / 2 < p.y).length;
                    return { kind: 'list', slot: col.slot, index, col, key: 'list' + col.slot + ':' + index };
                }
            }
            const convertible = !NOT_CONVERTIBLE.includes(b.type);
            const ownVirtual = pay.from !== 'virtual' || pay.section === i;
            if (convertible && ownVirtual && pay.from !== 'block') return { kind: 'convert', section: i, key: 's' + i };
            return gapTarget(nearestBoundary(p.y), boxX);
        }

        // Keeps a snap until the item is clearly away from it (hysteresis).
        function snapMove(T, box, thr, lock) {
            const S = ed.S, st = g.stick;
            if (last.ctrl) { st.x = st.y = null; return { dx: 0, dy: 0, guides: [], gaps: [] }; }
            if (st.key !== T.key) { st.key = T.key; st.x = st.y = null; }
            const args = { box, targets: T.targets, frame: { w: T.ref, h: T.height }, t: thr, tMixed: thr * .6, disabled: false, lock };
            let res = S.move(args);
            const d = { x: res.dx, y: res.dy };
            let held = false;
            ['x', 'y'].forEach(a => {
                const raw = box[a];
                if (res.guides.some(gd => gd.axis === a)) { st[a] = raw + d[a]; return; }
                if (st[a] != null && lock !== a && Math.abs(raw - st[a]) <= thr * 1.5) { d[a] = st[a] - raw; held = true; } else st[a] = null;
            });
            if (held) {
                const moved = Object.assign({}, box, { x: box.x + d.x, y: box.y + d.y });
                const r2 = S.move(Object.assign({}, args, { box: moved, t: .5 }));
                res = { dx: d.x, dy: d.y, guides: r2.guides, gaps: r2.gaps };
            }
            return res;
        }

        function axisLock(dx, dy) {
            const x = g;
            const ax = Math.abs(dx), ay = Math.abs(dy), want = ax >= ay ? 'y' : 'x';
            if (!x.lockAxis) { if (ax + ay > 0) x.lockAxis = want; }
            else if (x.lockAxis !== want && Math.max(ax, ay) > Math.min(ax, ay) * 1.25 + 2) x.lockAxis = want;
            return x.lockAxis || '';
        }

        function fileTarget(p) {
            const x = g, c = cv();
            if (x.hitAt && Math.hypot(last.cx - x.hitAt.cx, last.cy - x.hitAt.cy) < 2) return x.hitAt.target;
            let target = null;
            const h = c.hit(last.cx, last.cy);
            // the picture under the pointer inside the hit block (the hit element is the whole part, not the leaf)
            const pic = h && h.path && c.pictureAt ? c.pictureAt(last.cx, last.cy, h.path) : null;
            if (pic) target = { kind: 'replace', path: pic.path, suffix: ['', '2', '3'][Math.min(pic.index, 2)], key: 'r' + pic.path + ':' + pic.index, box: pic.box };
            x.hitAt = { cx: last.cx, cy: last.cy, target };
            return target;
        }

        function showTarget(t) {
            const x = g, o = ov(), key = t ? t.key : '';
            if (key === x.tkey) return;
            x.tkey = key;
            safe(() => {
                o.insertion(null); o.ghostBox(null);
                if (x.hover) { o.hover(null); x.hover = false; }
                if (x.kguides) { o.guides(null); o.gaps(null); x.kguides = ''; }
                if (!t) { o.target(null); return; }
                if (t.kind === 'replace') { o.target(null); o.ghostBox(t.box, ''); return; }
                o.target(t.kind === 'gap' || t.kind === 'list' || t.section === x.srcSec ? null : t.section, t.kind);
                if (t.kind === 'gap') o.insertion({ x: 0, y: x.geo.bounds[t.index], w: x.geo.cw, kind: 'gap' });
                if (t.kind === 'list') {
                    const kids = t.col.kids, r = t.col.rect;
                    const y = !kids.length ? r.y + 4 : t.index === 0 ? kids[0].y : t.index >= kids.length ? kids[kids.length - 1].y + kids[kids.length - 1].h
                        : (kids[t.index - 1].y + kids[t.index - 1].h + kids[t.index].y) / 2;
                    o.insertion({ x: r.x, y, w: r.w, kind: 'list' });
                }
            });
        }

        function showChip(on) {
            const x = g;
            if (!on) { if (x.chip) x.chip.style.display = 'none'; return; }
            if (!x.chip) {
                const d = document.createElement('div');
                d.setAttribute('aria-hidden', 'true');
                d.style.cssText = 'position:fixed;left:0;top:0;width:18px;height:18px;margin:-9px 0 0 -9px;border-radius:50%;pointer-events:none;' +
                    'z-index:2147483000;background:rgba(40,44,52,.55);border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35)';
                (document.body || document.documentElement).appendChild(d);
                x.chip = d;
            }
            x.chip.style.display = '';
            x.chip.style.transform = 'translate(' + last.cx + 'px,' + last.cy + 'px)';
        }

        function motion(dxp, dyp) {
            const x = g, c = cv();
            if (x.payload.from === 'items' && ov() && ov().follow) ov().follow(dxp, dyp);
            if (x.paths.length && x.payload.from !== 'virtual') { c.translate(x.paths, dxp, dyp); x.paths.forEach(p => x.tr.add(p)); }
            x.els.forEach(el => { el.style.translate = (dxp || dyp) ? dxp + 'px ' + dyp + 'px' : ''; });
        }

        // Alt: a real copy of the moved items follows the pointer while the originals stay.
        function dupGhost(on, p) {
            const x = g, o = ov();
            if (!on) {
                if (x.dup) { safe(() => x.dup.remove()); x.dup = null; }
                if (x.pill) { safe(() => o.labels(null)); x.pill = false; }
                return null;
            }
            if (!x.dup && !x.dupFailed) {
                try {
                    const blocks = x.items.map((item, n) => {
                        const it = ed.B.clone(item), r = x.rects0.get(x.payload.indices[n]);
                        it.f = { d: r.slice() }; if (x.bp !== 'd') it.f[x.bp] = r.slice();
                        return it;
                    });
                    x.dup = cv().ghost(blocks, page());
                } catch (err) { x.dup = null; }
                if (!x.dup) x.dupFailed = true;
            }
            safe(() => o.labels([{ x: p.x + 16 / x.geo.k, y: p.y - 16 / x.geo.k, text: '+' }]));
            x.pill = true;
            return x.dup;
        }

        function frameMove() {
            const x = g, c = cv(), o = ov(), geo = x.geo, pay = x.payload, p = c.toPaper(last.cx, last.cy);
            const sr = stage().getBoundingClientRect();
            let inside = last.cx >= sr.left && last.cx <= sr.right && last.cy >= sr.top && last.cy <= sr.bottom;
            if (pay.from === 'new' || x.source === 'file') {   // new things need the pointer on (or just beside) the paper
                const m = 16 / geo.k, n = geo.secs.length;
                // an empty page takes a drop anywhere on the stage; below the last section the drop appends
                if (n) inside = inside && (p.y > geo.bounds[n] || (p.x >= -m && p.x <= geo.cw + m && p.y >= geo.bounds[0] - m));
            }
            let dpx = p.x - x.p0.x, dpy = p.y - x.p0.y, lock = '';
            if (last.shift) { lock = axisLock(dpx, dpy); if (lock === 'x') dpx = 0; else dpy = 0; } else x.lockAxis = '';
            const boxX = x.startBox.x + dpx, boxY = x.startBox.y + dpy;
            let t = null;
            if (inside) t = x.source === 'file' ? (fileTarget(p) || targetAt(p, boxX)) : targetAt(p, boxX);
            let target = null, dup = false;
            if (t && (t.kind === 'free' || t.kind === 'convert')) {
                const T = t.kind === 'free' ? freeInfo(t.section) : structInfo(t.section);
                if (!T.targets) T.targets = targetsOf(T, T.P === x.srcSec ? x.movers : null);
                const U0 = x.U0;
                const box = { x: (boxX - T.x0) / T.u, y: (boxY - T.y0) / T.u, w: U0.w, h: U0.h };
                const snap = snapMove(T, box, SNAP_PX / (geo.k * T.u), lock);
                const fx = Math.round(box.x + snap.dx), fy = Math.round(box.y + snap.dy);
                const rects = new Map();
                x.rects0.forEach((r, key) => rects.set(key, [fx + (r[0] - U0.x), fy + (r[1] - U0.y), r[2], r[3]]));
                target = { kind: t.kind, section: t.section, bp: geo.bp, rects };
                const px = T.x0 + fx * T.u, py = T.y0 + fy * T.u;
                dup = last.alt && pay.from === 'items';
                const copy = dupGhost(dup, p);
                if (dup) {
                    motion(0, 0);
                    if (copy) copy.move(px, py);
                    else safe(() => o.ghostBox({ x: px, y: py, w: U0.w * T.u, h: U0.h * T.u }, '+'));
                } else if (pay.from === 'items') motion(px - x.startBox.x, py - x.startBox.y);
                else if (x.ghost) x.ghost.move(px, py);
                else motion(px - x.startBox.x, py - x.startBox.y);
                showTarget(t);
                const gk = JSON.stringify([snap.guides, snap.gaps, T.P]);
                if (gk !== x.kguides) { x.kguides = gk; safe(() => { o.guides(snap.guides, T.P); o.gaps(snap.gaps, T.P); }); }
            } else {
                showTarget(t);
                if (t && t.kind === 'replace') { target = { kind: 'replace', path: t.path, suffix: t.suffix }; }
                else if (t && t.kind === 'list') target = { kind: 'list', slot: t.slot, index: t.index };
                else if (t && t.kind === 'gap') target = { kind: 'gap', index: t.index, x: t.x };
                dup = last.alt && pay.from === 'items';
                if (pay.from === 'section') motion(0, dpy);
                else if (x.ghost) { if (t && t.kind === 'replace') x.ghost.move(-99999, -99999); else x.ghost.move(boxX, boxY); }
                else if (dup) { motion(0, 0); const copy = dupGhost(true, p); if (copy) copy.move(boxX, boxY); }
                else motion(dpx, dpy);
                if (!dup) dupGhost(false, p);
            }
            if (x.payload.from === 'new' || x.source === 'file') showChip(!t && !x.ghost);
            x.result = { target, dup };
        }

        // ---- resize ----------------------------------------------------------------------------
        // A clone of the section whose frames are the live rects, so neighbours do not jump when a preview starts.
        function pinned(f) {
            const clone = ed.B.clone(f.sec);
            f.rects.forEach((r, j) => { if (r && !(f.hidden && f.hidden.has(j))) ed.F.setFrame(clone, j, g.bp, r); });
            return clone;
        }

        function beginResize() {
            const x = g, pg = page(), F = ed.F;
            const f = x.info = freeInfo(x.P);
            x.items = x.indices.map(j => pg.blocks[x.P].cols[0][j]);
            x.starts = x.indices.map(j => f.rects[j]);
            if (x.starts.some(r => !r)) return false;
            x.U0 = x.starts.reduce(unionOf, null);
            x.single = x.indices.length === 1;
            x.rot = x.single ? (x.items[0].rot || 0) : 0;
            x.baseKeep = x.single && x.items[0].type === 'image' && x.handle.length === 2;
            x.autoItem = x.single && F.isAuto(x.items[0].type);
            x.targets = targetsOf(f, new Set(x.indices));
            x.css = F.mode(f.sec, x.bp) !== 'auto';
            if (x.css) x.clone = pinned(f);
            x.paths = x.indices.map(j => x.P + '.0.' + j);
            cv().lift(x.P, true); x.lifted.add(x.P);
            return true;
        }

        function frameResize() {
            const x = g, c = cv(), o = ov(), F = ed.F, f = x.info, p = c.toPaper(last.cx, last.cy), geo = x.geo;
            let dx = (p.x - x.p0.x) / f.u, dy = (p.y - x.p0.y) / f.u, handle = x.handle;
            if (x.autoItem) {                                 // text height follows the content
                if (!/[ew]/.test(handle)) { dx = 0; dy = 0; } else { handle = handle.replace(/[ns]/, ''); dy = 0; }
            }
            if (x.rot) {
                const a = x.rot * Math.PI / 180, lx = dx * Math.cos(a) + dy * Math.sin(a), ly = -dx * Math.sin(a) + dy * Math.cos(a);
                dx = lx; dy = ly;
            }
            const keep = x.baseKeep ? !last.shift : last.shift && !x.autoItem;
            const it = x.items[0], thin = x.single && (it.type === 'divider' || (it.type === 'shape' && it.kind === 'line'));
            const res = ed.S.resize({ rect: x.U0, handle, dx, dy, keepRatio: keep, fromCenter: last.alt, targets: x.rot ? [] : x.targets, frame: { w: f.ref, h: f.height },
                t: SNAP_PX / (geo.k * f.u), tMixed: .6 * SNAP_PX / (geo.k * f.u), disabled: last.ctrl || !!x.rot, min: thin ? 1 : 8 });
            let rect = Object.assign({}, res.rect);
            if (x.rot && !last.alt) {                         // keep the opposite corner fixed in world space
                const a = x.rot * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), U = x.U0;
                const hx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0, hy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0;
                const world = (r, ax, ay) => { const cx = r.x + r.w / 2, cy = r.y + r.h / 2, vx = ax - cx, vy = ay - cy; return [cx + vx * cs - vy * sn, cy + vx * sn + vy * cs]; };
                const w0 = world(U, U.x + U.w / 2 - hx * U.w / 2, U.y + U.h / 2 - hy * U.h / 2);
                const w1 = world(rect, rect.x + rect.w / 2 - hx * rect.w / 2, rect.y + rect.h / 2 - hy * rect.h / 2);
                rect.x = Math.round(rect.x + w0[0] - w1[0]); rect.y = Math.round(rect.y + w0[1] - w1[1]);
            }
            const rects = x.single ? [arr(rect)] : F.groupScale(x.starts, arr(x.U0), arr(rect));
            const map = new Map(), fonts = new Map();
            x.indices.forEach((j, n) => map.set(j, rects[n]));
            const sx = rect.w / Math.max(1, x.U0.w), sy = rect.h / Math.max(1, x.U0.h);
            if (handle.length === 2 && (x.single || Math.abs(sx - sy) < .002)) {
                x.items.forEach((item, n) => { if (FONT_TYPES.includes(item.type)) fonts.set(x.indices[n], clamp(Math.round(F.fontSize(item, x.bp) * sx), 8, 400)); });
            }
            let css = '';
            if (x.css) {                                      // exactly what the commit renders: compiled CSS of a cloned section
                const clone = x.clone;
                x.indices.forEach((j, n) => F.setFrame(clone, j, x.bp, rects[n]));
                const bottom = Math.max(...rects.map(r => r[1] + r[3]));
                clone.h = Object.assign({}, clone.h, { [x.bp]: Math.max(f.sec.h && f.sec.h[x.bp] || 0, f.height, bottom) });
                css = F.sectionCSS(clone, x.P);
            } else {
                x.indices.forEach((j, n) => {
                    const r = rects[n];                          // place(): paper px relative to the section
                    c.place(x.paths[n], [f.x0 + r[0] * f.u, r[1] * f.u, r[2] * f.u, r[3] * f.u]); x.placed.add(x.paths[n]);
                });
            }
            css += Array.from(fonts, ([j, n]) => '[data-block="' + x.P + '.0.' + j + '"] :is(h1,h2,h3,p,blockquote,.number){font-size:calc(' + n + ' * var(--u))!important}').join('');
            if (css) { c.preview(css); x.preview = true; }
            const ur = x.single ? rect : rects.reduce(unionOf, null);
            const px = f.x0 + (ur.x + ur.w / 2) * f.u, py = f.y0 + (ur.y + ur.h) * f.u + 16 / geo.k;
            safe(() => {
                if (o.update) o.update();
                o.guides(res.guides, x.P);
                o.labels([{ x: px, y: py, text: Math.round(ur.w) + ' × ' + Math.round(ur.h) }]);
            });
            x.result = { rects: map, fonts: fonts.size ? fonts : undefined };
        }

        // ---- rotate ----------------------------------------------------------------------------
        function beginRotate() {
            const x = g, pg = page(), c = cv();
            const f = x.info = freeInfo(x.P), j = x.indices[0], item = pg.blocks[x.P].cols[0][j];
            x.rect = f.rects[j];
            if (!x.rect) return false;
            x.path = x.P + '.0.' + j; x.rot0 = item.rot || 0;
            const b = c.itemBox(x.path);
            x.centre = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
            x.a0 = Math.atan2(x.p0.y - x.centre.y, x.p0.x - x.centre.x) * 180 / Math.PI;
            return true;
        }

        function frameRotate() {
            const x = g, c = cv(), p = c.toPaper(last.cx, last.cy);
            let a = x.rot0 + (Math.atan2(p.y - x.centre.y, p.x - x.centre.x) * 180 / Math.PI - x.a0);
            if (last.shift) a = Math.round(a / 15) * 15;
            else [0, 90, 180, -90, -180].forEach(s => { if (Math.abs(norm180(a) - s) <= 4 || Math.abs(a - s) <= 4) a = s; });
            const deg = Math.round(norm180(a));
            c.rotate(x.path, deg); x.rotated.add(x.path);
            safe(() => ov().labels([{ x: p.x + 16 / x.geo.k, y: p.y - 16 / x.geo.k, text: deg + '°' }]));
            x.result = { rects: new Map([[x.indices[0], x.rect.slice()]]), rot: new Map([[x.indices[0], deg]]) };
        }

        // ---- section height --------------------------------------------------------------------
        function beginSecResize() {
            const x = g, F = ed.F, pg = page(), sec = pg.blocks[x.P];
            if (F.mode(sec, x.bp) === 'auto') return false;
            x.info = freeInfo(x.P);
            x.h0 = x.info.height;
            x.bottom = Math.max(1, ...x.info.rects.map(r => r ? r[1] + r[3] : 0));
            x.clone = pinned(x.info);
            x.lastH = null;
            return true;
        }

        function frameSecResize() {
            const x = g, c = cv(), f = x.info, p = c.toPaper(last.cx, last.cy);
            const h = ed.F.height(Math.max(x.bottom, Math.round(x.h0 + (p.y - x.p0.y) / f.u)));
            if (h !== x.lastH) {
                x.lastH = h;
                const clone = x.clone;
                clone.h = Object.assign({}, clone.h, { [x.bp]: h });
                c.preview(ed.F.sectionCSS(clone, x.P)); x.preview = true;
                const b = x.geo.secs[x.P].box;
                safe(() => ov().ghostBox({ x: b.x, y: b.y, w: b.w, h: h * f.u }, h + ' px'));
            }
            x.result = { h };
        }

        // ---- marquee ---------------------------------------------------------------------------
        function beginMarquee() {
            const x = g, pg = page();
            x.cands = [];
            pg.blocks.forEach((b, P) => {
                if (b.type !== 'free' || (x.sec >= 0 && x.sec !== P)) return;
                const f = freeInfo(P);
                b.cols[0].forEach((item, j) => {
                    const r = f.rects[j];
                    if (!r || item.lock || (f.hidden && f.hidden.has(j))) return;
                    x.cands.push({ P, path: P + '.0.' + j, x: f.x0 + r[0] * f.u, y: f.y0 + r[1] * f.u, w: r[2] * f.u, h: r[3] * f.u });
                });
            });
            return true;
        }

        function frameMarquee() {
            const x = g, p = cv().toPaper(last.cx, last.cy);
            const r = { x: Math.min(p.x, x.p0.x), y: Math.min(p.y, x.p0.y), w: Math.abs(p.x - x.p0.x), h: Math.abs(p.y - x.p0.y) };
            safe(() => ov().marquee(r));
            const hit = x.cands.filter(m => m.x < r.x + r.w && m.x + m.w > r.x && m.y < r.y + r.h && m.y + m.h > r.y);
            const by = new Map();
            hit.forEach(m => by.set(m.P, (by.get(m.P) || 0) + Math.max(0, Math.min(m.x + m.w, r.x + r.w) - Math.max(m.x, r.x)) * Math.max(0, Math.min(m.y + m.h, r.y + r.h) - Math.max(m.y, r.y))));
            let best = -1;
            by.forEach((area, P) => { if (best < 0 || area > by.get(best)) best = P; });
            const paths = hit.filter(m => m.P === best).map(m => m.path);
            const keepSection = !paths.length && x.sec >= 0 && !last.shift ? [String(x.sec)] : paths;
            x.result = { paths: keepSection, add: last.shift };
        }

        function framePan() {
            const x = g, s = stage(), z = cv().k() / cv().scale();
            s.scrollLeft = x.sl - (last.cx - x.x0) / z;
            s.scrollTop = x.st - (last.cy - x.y0) / z;
        }

        function frame() {
            const x = g;
            if (!x || x.phase !== 'active' || !last) return;
            ({ move: frameMove, resize: frameResize, rotate: frameRotate, secResize: frameSecResize, marquee: frameMarquee, pan: framePan })[x.kind]();
        }

        // ---- OS files --------------------------------------------------------------------------
        const hasFiles = e => !!(e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files'));
        function fileOk(e) {
            const items = e.dataTransfer.items ? Array.from(e.dataTransfer.items) : [];
            return !items.length || items.some(i => i.kind === 'file' && (!i.type || /^image\//.test(i.type)));
        }

        function over(e) {
            if (gone() || !hasFiles(e) || !ed.canEdit() || !cv()) return;
            const s = stage();
            if (!s || !pathOf(e).includes(s)) return;
            e.preventDefault();
            if (!fileOk(e)) { e.dataTransfer.dropEffect = 'none'; return; }
            e.dataTransfer.dropEffect = 'copy';
            last = pt(e);
            if (g && g.source !== 'file') return;
            if (!g) {
                const blocks = [ed.arrange.make('image')];
                g = { kind: 'move', phase: 'armed', id: null, source: 'file', payload: { from: 'new', blocks, section: false }, x0: e.clientX, y0: e.clientY,
                    p0: cv().toPaper(e.clientX, e.clientY), touch: false, held: true, tr: new Set(), placed: new Set(), rotated: new Set(), lifted: new Set(),
                    els: [], preview: false, ghost: null, chip: null, emitted: false, captured: false, dirty: false, result: null, pageRef: page() };
                if (!begin()) return;
            }
            g.dirty = true;
            request();
        }

        function leave(e) {
            if (!g || g.source !== 'file') return;
            const s = stage();
            if (e.relatedTarget && s && (s.contains(e.relatedTarget) || ed.shell.contains(e.relatedTarget))) return;
            cleanup();
        }

        function dropFile(e) {
            if (!g || g.source !== 'file') return;
            e.preventDefault();
            last = pt(e);
            frame();
            const file = Array.from((e.dataTransfer && e.dataTransfer.files) || []).find(f => /^image\//.test(f.type));
            g.dirty = false;
            const x = g, res = x.result;
            cleanup();
            if (file && res && res.target && ed.media) ed.media.upload(file, res.target);
        }

        // ---- keys, blur, wheel -----------------------------------------------------------------
        function isTyping(n) {
            return !!(el1(n) && (n.isContentEditable || (n.closest && n.closest('input,textarea,select,button,[contenteditable],[role=menu]'))));
        }

        function key(e) {
            if (gone()) { dispose(); return; }
            const down = e.type === 'keydown';
            if (e.key === 'Escape') {
                if (g) { e.preventDefault(); e.stopPropagation(); cancel(); }
                return;
            }
            if (MODS.includes(e.key)) {
                if (g && g.phase === 'active' && last) {
                    last = Object.assign(last, { shift: !!e.shiftKey, ctrl: !!(e.ctrlKey || e.metaKey), alt: !!e.altKey });
                    g.dirty = true; request();
                    if (e.key === 'Alt' && down) e.preventDefault();
                }
                return;
            }
            if (e.key === ' ' || e.code === 'Space') {
                if (!down) { if (space) { space = false; restoreCursor(); stage() && stage().classList.remove('is-space'); } return; }
                const first = pathOf(e)[0];
                if (g) { e.preventDefault(); return; }
                if (space || isTyping(first) || !ed.shell || !pathOf(e).includes(ed.shell) || e.ctrlKey || e.metaKey || e.altKey) return;
                e.preventDefault();
                space = true;
                setCursor('grab');
                stage() && stage().classList.add('is-space');
            }
        }

        function lost(e) { if (g && g.phase === 'active' && g.id != null && e.pointerId === g.id) cancel(); }
        function blur() {                                  // focus changes must not abort a drag
            if (space) { space = false; restoreCursor(); }
            if (g && last) { last.shift = last.ctrl = last.alt = false; if (g.phase === 'active') { g.dirty = true; request(); } }
        }
        function hidden() { if (document.hidden) { blur(); cancel(); } }
        function context(e) {
            if (!g) return;
            if (g.touch) { e.preventDefault(); return; }
            if (g.phase === 'active' || g.phase === 'armed') { e.preventDefault(); cancel(); }
        }

        function wheel(e) {
            if (!(e.ctrlKey || e.metaKey) || gone()) return;
            const s = stage();
            if (!s || !pathOf(e).includes(s) || !cv()) return;
            e.preventDefault();
            wheelAcc += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
            wheelAt = { clientX: e.clientX, clientY: e.clientY };
            if (!wheelRaf) {
                wheelRaf = requestAnimationFrame(() => {
                    wheelRaf = 0;
                    const next = clamp(cv().scale() * Math.exp(-wheelAcc * .0022), .25, 2);
                    wheelAcc = 0;
                    cv().zoom(next, wheelAt);
                });
            }
        }

        // ---- public ----------------------------------------------------------------------------
        function startPalette(e, factory) {
            if (gone() || !ed.canEdit() || !cv() || typeof factory !== 'function') return;
            if (g) cancel();
            clearSwallow();
            if (e.pointerType !== 'touch') e.preventDefault();
            arm(e, 'move', { factory, payload: null, fresh: true });
        }

        function dispose() {
            if (disposed) return;
            cleanup();
            disposed = true;
            clearTimeout(swallowTimer);
            if (wheelRaf) cancelAnimationFrame(wheelRaf);
            offs.forEach(off => safe(off));
            offs.length = 0;
        }

        // ---- wiring ----------------------------------------------------------------------------
        const root = ed.shell || stage();
        const listen = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); offs.push(() => target.removeEventListener(type, fn, opts)); };
        listen(root, 'pointerdown', down);
        ['dragenter', 'dragover'].forEach(t => listen(root, t, over));
        listen(root, 'dragleave', leave);
        listen(root, 'drop', dropFile);
        listen(root, 'wheel', wheel, { passive: false });
        listen(root, 'lostpointercapture', lost, true);
        listen(window, 'keydown', key, true);
        listen(window, 'keyup', key, true);
        listen(window, 'blur', blur);
        listen(window, 'contextmenu', context, true);
        listen(document, 'visibilitychange', hidden);
        ['draw', 'commit', 'device', 'zoom', 'layout'].forEach(t => {
            if (!ed.on) return;
            const soft = t === 'zoom' || t === 'layout';
            const off = ed.on(t, () => {
                if (!g || g.phase !== 'active') return;
                if (soft && g.s0 != null && Math.abs(cv().scale() - g.s0) < 1e-6 && Math.abs(cv().paperWidth() - g.cw0) < .5) return;
                cancel();
            });
            if (typeof off === 'function') offs.push(off);
        });

        return {
            active: () => !!g && g.phase === 'active',
            cancel,
            consumeClick: () => swallow,
            startPalette,
            dispose
        };
    }

    window.HomepageStudioDrag = { create };
})();

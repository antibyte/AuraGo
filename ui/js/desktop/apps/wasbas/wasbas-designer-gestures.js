// Input of the form designer's surface: pointer gestures (move, resize, marquee, pan, pinch), wheel and modifier
// keys, and the drag from the element list. It shows nothing itself; the canvas draws what these gestures describe.
(function () {
    'use strict';
    const IDE = window.WasBasIDE;

    const SLOP = 3;          // screen px before a press becomes a drag
    const REACH = 6;         // snap distance on screen
    const clamp = (n, min, max) => Math.min(max, Math.max(min, n));

    function createDesignerGestures(core, kit) {
        const { F, S, C, G } = core;
        const word = (key, vars) => core.word(key, vars);
        const esc = value => core.esc(value);
        const {
            work, stage, visual, children, chosen, isFrame, themeOf, indexOf, rectOf, node, px, widget, position,
            local, screenRect, modelPoint, clientOf, overlay, render, toggled, focus, endEdit, numberNext, pan, zoomTo, flush
        } = kit;

        const touches = new Map();   // pointer id -> client position
        let drag = null;             // the pointer gesture on the surface
        let palette = null;          // a drag coming from the element list
        let press = null;            // what the last press hit, for the double-click
        let space = false;
        let pressing = false;
        let frame = 0;

        /* ---------- pointer gestures ---------- */

        const mods = e => ({ shift: e.shiftKey, ctrl: e.ctrlKey || e.metaKey, alt: e.altKey });

        function begin(e, state) {
            drag = {
                id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, mods: mods(e),
                moved: false, gesture: null, guides: [], gaps: [], ...state
            };
            try { work.setPointerCapture(e.pointerId); } catch (_) { /* a synthetic pointer */ }
        }
        function startPan(e) {
            begin(e, { type: 'pan', from: { x: kit.view().x, y: kit.view().y } });
            work.classList.add('wb-fd-panning');
        }
        function startPinch() {
            const [a, b] = [...touches.values()];
            drag = {
                type: 'pinch', moved: true, from: { ...kit.view() },
                mid: local((a.x + b.x) / 2, (a.y + b.y) / 2), span: Math.hypot(a.x - b.x, a.y - b.y) || 1
            };
            overlay();
        }
        // What a press changes is already under the pointer, so the view must not move meanwhile.
        function onPointerDown(e) {
            pressing = true;
            try { pressed(e); } finally { pressing = false; }
        }
        function pressed(e) {
            if (!core.model || kit.dead() || e.target.closest('.wb-fd-foot, .wb-fd-edit, [data-template]')) return;
            if (e.target.closest('.wb-fd-float')) {
                // Pressing the bar neither moves the focus nor reaches the surface.
                e.preventDefault();
                return;
            }
            if (e.pointerType === 'touch') {
                touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
                if (touches.size === 2 && !drag?.gesture && !palette) {
                    e.preventDefault();
                    stop();
                    startPinch();
                    return;
                }
                if (touches.size > 1) return;
            }
            if (drag || palette || e.button > 2) return;
            e.preventDefault();
            endEdit(true);
            focus();   // blurs inspector fields first, which applies them
            if (e.button === 1 || e.button === 0 && space) return startPan(e);
            if (e.button !== 0) return;
            const handle = e.target.closest('[data-size]');
            if (handle) {
                press = null;
                return startResize(e, handle.dataset.size, !!handle.closest('.wb-fd-window'));
            }
            const winNode = e.target.closest('.wbf-window');
            let f = core.form;
            if (winNode) {
                f = core.forms().find(o => o.name === winNode.dataset.form) || f;
                if (f !== core.form) core.select([], { form: f });
                if (e.target.closest('.wbf-title') || !e.target.closest('.wbf-client')) {
                    press = { zone: 'title' };
                    return begin(e, { type: 'window', from: rectOf(f) });
                }
            }
            const list = children();
            const at = modelPoint(f, e.clientX, e.clientY);
            const i = winNode ? G.hit(list, at.x, at.y, isFrame(list)) : -1;
            const c = i < 0 ? null : list[i];
            if (core.mode === 'order') {
                press = null;
                if (c && C.focusable(c.kind)) numberNext(c);
                return;
            }
            if (!c) {
                press = { zone: winNode ? 'client' : 'outside' };
                const toggle = e.shiftKey || e.ctrlKey || e.metaKey;
                return begin(e, { type: 'marquee', from: at, box: { ...at, w: 0, h: 0 }, base: toggle ? chosen() : [], picked: [], toggle });
            }
            press = { zone: 'item', name: c.name };
            const selected = core.selection.includes(c);
            const toggle = e.shiftKey || e.ctrlKey || e.metaKey;
            if (!selected && !toggle) core.select([c]);
            begin(e, { type: 'move', name: c.name, selected, toggle, at });
        }

        function startResize(e, edges, win) {
            const f = core.form;
            if (win) return begin(e, { type: 'resize', win: true, edges, from: rectOf(f) });
            const list = chosen();
            if (!list.length) return;
            const moving = list.length > 1 ? core.withContents(list).filter(visual) : list;
            begin(e, {
                type: 'resize', edges, idx: moving.map(indexOf), rects: moving.map(rectOf),
                others: children().filter(c => !moving.includes(c)).map(rectOf)
            });
        }

        // The first movement past the threshold turns a press into a gesture.
        function engage() {
            const d = drag;
            d.moved = true;
            if (d.type === 'move') {
                const c = core.model.controls.find(o => o.name === d.name);
                if (!core.selection.includes(c)) core.select([...chosen(), c]);
                const picked = chosen();
                const moving = core.withContents(picked).filter(visual);
                d.idx = moving.map(indexOf);
                d.picked = picked.map(indexOf);
                d.rects = moving.map(rectOf);
                d.bbox = G.bbox(d.rects);
                d.others = children().filter(o => !moving.includes(o)).map(rectOf);
            }
            if (d.type === 'move' || d.type === 'window' || d.type === 'resize') {
                core.hint(d.type === 'resize' ? 'size' : 'move');
                d.gesture = core.gesture('pointer');
            }
        }
        function dropGhosts(d = drag) {
            if (!d?.ghosts) return;
            for (const g of d.ghosts) g.node.remove();
            d.ghosts = null;
        }
        function makeGhosts() {
            const client = clientOf(core.form);
            drag.ghosts = drag.idx.map((index, n) => {
                const c = core.model.controls[index];
                const el = node('div', 'wb-fd-ghost');
                el.append(widget(c));
                client.append(el);
                return { node: el, index, picked: drag.picked.includes(index), rect: drag.rects[n] };
            });
        }

        // Follows the pointer from where the gesture began, so the grab point cannot drift.
        function apply() {
            const d = drag;
            if (!d?.moved) return;
            const z = kit.view().zoom;
            const dx = (d.x - d.x0) / z, dy = (d.y - d.y0) / z;
            const o = { grid: core.snap ? 8 : 0, reach: REACH / z, off: d.mods.ctrl };
            const round = n => o.grid && !o.off ? Math.round(n / 8) * 8 : Math.round(n);
            if (d.type === 'pan') {
                kit.moveView({ x: d.from.x + d.x - d.x0, y: d.from.y + d.y - d.y0, zoom: z });
            } else if (d.type === 'marquee') {
                const at = modelPoint(core.form, d.x, d.y);
                d.box = { x: d.from.x, y: d.from.y, w: at.x - d.from.x, h: at.y - d.from.y };
                const list = children();
                const found = G.pick(list, d.box, isFrame(list)).map(i => list[i]);
                d.picked = [...d.base, ...found.filter(c => !d.base.includes(c))];
                overlay();
            } else if (d.type === 'window') {
                const sideways = Math.abs(dx) >= Math.abs(dy);
                const x = clamp(d.mods.shift && !sideways ? d.from.x : round(d.from.x + dx), 0, 4096);
                const y = clamp(d.mods.shift && sideways ? d.from.y : round(d.from.y + dy), 0, 4096);
                const index = indexOf(core.form);
                d.gesture.update(model => Object.assign(model.controls[index], { x, y }));
            } else if (d.type === 'move') applyMove(d, dx, dy, o);
            else if (d.win) applyWindowSize(d, dx, dy, round);
            else applyResize(d, dx, dy, o);
        }
        function applyMove(d, dx, dy, o) {
            const f = core.form;
            const axis = d.mods.shift ? (Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y') : '';
            const wanted = { x: d.bbox.x + (axis === 'y' ? 0 : dx), y: d.bbox.y + (axis === 'x' ? 0 : dy), w: d.bbox.w, h: d.bbox.h };
            const copying = d.mods.alt;
            // A copy may land anywhere, so the originals count as neighbors then.
            const others = copying ? [...d.others, ...d.rects] : d.others;
            const snap = G.snapMove(wanted, others, { w: f.w, h: f.h }, { ...o, axis });
            const mx = snap.x - d.bbox.x, my = snap.y - d.bbox.y;
            const rects = d.rects.map(r => ({ x: r.x + mx, y: r.y + my, w: r.w, h: r.h }));
            d.guides = snap.guides;
            d.gaps = snap.gaps;
            if (copying) {
                if (!d.ghosts) {
                    d.gesture.update(() => {});
                    makeGhosts();
                }
                d.ghosts.forEach((g, n) => {
                    g.rect = rects[n];
                    position(g.node, rects[n]);
                });
                overlay();
            } else {
                dropGhosts();
                d.gesture.update(model => d.idx.forEach((i, n) => Object.assign(model.controls[i], { x: rects[n].x, y: rects[n].y })));
            }
            d.delta = { x: mx, y: my };
        }
        function applyResize(d, dx, dy, o) {
            const f = core.form, from = G.bbox(d.rects);
            const wanted = { ...from };
            if (d.edges.includes('e')) wanted.w += dx;
            if (d.edges.includes('w')) { wanted.x += dx; wanted.w -= dx; }
            if (d.edges.includes('s')) wanted.h += dy;
            if (d.edges.includes('n')) { wanted.y += dy; wanted.h -= dy; }
            // The smallest element of a group must keep its 8 px.
            const min = {
                w: Math.max(...d.rects.map(r => Math.ceil(8 * from.w / Math.max(8, r.w)))),
                h: Math.max(...d.rects.map(r => Math.ceil(8 * from.h / Math.max(8, r.h))))
            };
            const to = G.snapResize(wanted, d.edges, d.others, { w: f.w, h: f.h },
                { ...o, min, ratio: d.mods.shift ? from.w / from.h : 0 });
            const rects = d.rects.length > 1 ? G.scale(d.rects, from, to) : [{ x: to.x, y: to.y, w: to.w, h: to.h }];
            for (const r of rects) {
                r.x = clamp(r.x, 0, Math.max(0, f.w - r.w));
                r.y = clamp(r.y, 0, Math.max(0, f.h - r.h));
            }
            d.guides = to.guides;
            d.gesture.update(model => d.idx.forEach((i, n) => Object.assign(model.controls[i], rects[n])));
        }
        function applyWindowSize(d, dx, dy, round) {
            const own = children();
            const least = (floor, current, edge) => edge > current ? current : Math.max(floor, edge);
            const minW = least(160, d.from.w, Math.max(0, ...own.map(c => c.x + c.w)));
            const minH = least(96, d.from.h, Math.max(0, ...own.map(c => c.y + c.h)));
            let w = d.edges.includes('e') ? round(d.from.w + dx) : d.from.w;
            let h = d.edges.includes('s') ? round(d.from.h + dy) : d.from.h;
            if (d.mods.shift && d.edges === 'se') {
                const ratio = d.from.w / d.from.h;
                if (Math.abs(dx) >= Math.abs(dy) * ratio) h = Math.round(w / ratio);
                else w = Math.round(h * ratio);
            }
            w = clamp(w, minW, 2048);
            h = clamp(h, minH, 1536);
            const index = indexOf(core.form);
            d.gesture.update(model => Object.assign(model.controls[index], { w, h }));
        }

        function commitCopies(d) {
            const sources = d.ghosts, list = children(), fi = indexOf(core.form);
            const refuse = list.length + sources.length > 128 ? 'limit' :
                sources.some(g => F.canvasKind(core.model.controls[g.index].kind)) ? 'canvas' : '';
            if (refuse) {
                dropGhosts(d);
                d.gesture.cancel();
                core.note(word(refuse), 'error');
                return;
            }
            const rects = sources.map(g => g.rect);
            dropGhosts(d);
            d.gesture.commit(model => {
                const taken = new Set(model.controls.map(c => c.name.toLowerCase()));
                const picked = [];
                const copies = sources.map((g, n) => {
                    const c = structuredClone(model.controls[g.index]);
                    const prefix = F.kinds[c.kind].prefix;
                    let number = 1;
                    while (taken.has((prefix + number).toLowerCase())) number++;
                    c.name = prefix + number;
                    taken.add(c.name.toLowerCase());
                    Object.assign(c, { x: rects[n].x, y: rects[n].y });
                    if (g.picked) picked.push(c);
                    return c;
                });
                let at = fi + 1;
                while (at < model.controls.length && model.controls[at].kind !== 'Form' && !F.components[model.controls[at].kind]) at++;
                model.controls.splice(at, 0, ...copies);
                return picked;
            });
        }

        function schedule() {
            if (!frame) frame = requestAnimationFrame(() => { frame = 0; apply(); });
        }
        function onPointerMove(e) {
            if (palette) return movePalette(e);
            if (e.pointerType === 'touch' && touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (!drag) return;
            if (drag.type === 'pinch') {
                if (touches.size < 2) return;
                const [a, b] = [...touches.values()];
                const mid = local((a.x + b.x) / 2, (a.y + b.y) / 2);
                const scaled = G.zoomAt(drag.from, drag.mid, drag.from.zoom * Math.hypot(a.x - b.x, a.y - b.y) / drag.span);
                kit.moveView({ x: scaled.x + mid.x - drag.mid.x, y: scaled.y + mid.y - drag.mid.y, zoom: scaled.zoom });
                return;
            }
            if (e.pointerId !== drag.id) return;
            // The button came up where no event reached us.
            if (e.pointerType === 'mouse' && !e.buttons) return stop();
            drag.x = e.clientX;
            drag.y = e.clientY;
            drag.mods = mods(e);
            if (!drag.moved) {
                if (Math.hypot(drag.x - drag.x0, drag.y - drag.y0) < SLOP) return;
                engage();
            }
            schedule();
        }
        function release() {
            const d = drag;
            drag = null;
            cancelAnimationFrame(frame);
            frame = 0;
            work.classList.remove('wb-fd-panning');
            if (d?.id != null && work.hasPointerCapture(d.id)) work.releasePointerCapture(d.id);
            return d;
        }
        // Ends the gesture without applying it.
        function stop() {
            if (!drag) return false;
            dropGhosts();
            const d = release();
            d.gesture?.cancel();
            core.hint(null);
            if (core.model && !kit.dead()) render('model');
            return true;
        }
        function onPointerUp(e) {
            if (e.pointerType === 'touch') touches.delete(e.pointerId);
            if (palette) return dropPalette(e);
            if (!drag) return;
            if (drag.type === 'pinch') {
                if (touches.size < 2) release();
                overlay();
                return;
            }
            if (e.pointerId !== drag.id) return;
            drag.x = e.clientX;
            drag.y = e.clientY;
            drag.mods = mods(e);
            if (drag.moved) apply();
            const d = release();
            if (d.ghosts) commitCopies(d);
            else d.gesture?.commit();
            if (d.gesture) core.hint(null);
            if (d.type === 'marquee') {
                core.select(d.moved ? d.picked : d.toggle ? core.selection : []);
            } else if (d.type === 'move' && !d.moved) {
                const c = core.model.controls.find(o => o.name === d.name);
                if (c && d.toggle) core.select(toggled(c));
                else if (c && d.selected && core.selection.length > 1) core.select([c]);
            } else if (d.type === 'window' && !d.moved) core.select([]);
            if (!kit.dead()) render('model');
        }

        /* ---------- drag from the element list ---------- */

        function paletteGhost(theme) {
            const { kind } = palette;
            if (palette.ghost && palette.theme === theme) return palette.ghost;
            palette.ghost?.remove();
            palette.theme = theme;
            let el;
            if (F.components[kind]) el = node('div', 'wb-fd-drag wb-fd-chip', C.art(kind) + '<span>' + esc(core.name(kind)) + '</span>');
            else {
                el = node('div', 'wb-fd-drag wbf-window');
                F.applyTheme(null, theme, el);
                const c = S.make(kind, 1, 0, 0);
                palette.size = { w: c.w, h: c.h };
                el.append(widget(c));
            }
            document.body.append(el);
            palette.ghost = el;
            return el;
        }
        function startPalette(kind, event) {
            if (!core.model || kit.dead() || drag || palette || !(F.kinds[kind] || F.components[kind])) return;
            flush();
            palette = { kind, id: event.pointerId, x0: event.clientX, y0: event.clientY, x: event.clientX, y: event.clientY,
                ctrl: event.ctrlKey, moved: false, ghost: null, target: null };
        }
        function movePalette(e) {
            const p = palette;
            if (e.pointerId !== p.id) return;
            if (e.type === 'pointermove' && e.pointerType === 'mouse' && !e.buttons) return endPalette();
            p.x = e.clientX;
            p.y = e.clientY;
            p.ctrl = e.ctrlKey || e.metaKey;
            if (!p.moved) {
                if (Math.hypot(p.x - p.x0, p.y - p.y0) < SLOP) return;
                p.moved = true;
                core.hint('move');
            }
            placePalette();
        }
        function placePalette() {
            const p = palette, z = kit.view().zoom;
            const under = document.elementFromPoint(p.x, p.y);
            const onStage = !!under && stage.contains(under);
            const winNode = onStage ? under.closest('.wbf-window') : null;
            const f = winNode && core.forms().find(o => o.name === winNode.dataset.form);
            p.inside = onStage;
            p.target = null;
            const ghost = paletteGhost(themeOf(f || core.form));
            let left, top;
            if (F.components[p.kind]) {
                left = p.x + 12;
                top = p.y + 12;
            } else {
                const size = f ? { w: Math.min(p.size.w, f.w), h: Math.min(p.size.h, f.h) } : p.size;
                ghost.firstChild.style.width = size.w + 'px';
                ghost.firstChild.style.height = size.h + 'px';
                ghost.style.width = size.w + 'px';
                ghost.style.height = size.h + 'px';
                left = p.x - size.w * z / 2;
                top = p.y - size.h * z / 2;
                if (f) {
                    const at = modelPoint(f, p.x, p.y);
                    const snap = G.snapMove({ x: at.x - size.w / 2, y: at.y - size.h / 2, ...size },
                        core.children(f).filter(visual).map(rectOf), { w: f.w, h: f.h },
                        { grid: core.snap ? 8 : 0, reach: REACH / z, off: p.ctrl });
                    const r = screenRect(f, { ...size, x: snap.x, y: snap.y }), origin = work.getBoundingClientRect();
                    left = r.x + origin.left;
                    top = r.y + origin.top;
                    p.target = { form: f, x: snap.x, y: snap.y, guides: snap.guides, gaps: snap.gaps };
                }
                ghost.style.transform = 'scale(' + z + ')';
            }
            ghost.style.left = px(left);
            ghost.style.top = px(top);
            ghost.classList.toggle('wb-fd-nowhere', F.components[p.kind] ? !onStage : !p.target);
            overlay();
        }
        function endPalette() {
            const p = palette;
            if (!p) return null;
            palette = null;
            p.ghost?.remove();
            core.hint(null);
            overlay();
            return p;
        }
        function dropPalette(e) {
            if (e.pointerId !== palette.id) return;
            if (palette.moved) movePalette(e);
            const p = endPalette();
            if (!p?.moved) return;
            // Releasing over the tile again must not count as a click on it.
            const swallow = event => event.stopPropagation();
            window.addEventListener('click', swallow, true);
            setTimeout(() => window.removeEventListener('click', swallow, true), 0);
            if (e.type !== 'pointerup') return;
            if (F.components[p.kind]) {
                if (!p.inside) return;
                core.run('insert', { kind: p.kind, x: 0, y: 0, form: core.form });
            } else {
                if (!p.target) return;
                core.run('insert', { kind: p.kind, x: p.target.x, y: p.target.y, form: p.target.form });
            }
            focus();
        }
        // A free place for a click insert: inside a selected frame, else near the selection, else the first gap.
        function spot(kind) {
            if (!core.model || !F.kinds[kind]) return null;
            const f = core.form, d = F.kinds[kind];
            const want = { w: Math.min(d.w, f.w), h: Math.min(d.h, f.h) };
            const list = children(), picked = chosen();
            const near = picked.length === 1 ? picked[0] : null;
            if (near?.kind === 'Frame' && want.w <= near.w - 16 && want.h <= near.h - 24) {
                const inside = core.contents(near).filter(visual).map(c => ({ x: c.x - near.x, y: c.y - near.y, w: c.w, h: c.h }));
                const at = G.freeSpot(inside, want, { w: near.w, h: near.h });
                return { x: near.x + at.x, y: near.y + at.y };
            }
            return G.freeSpot(list.map(rectOf), want, { w: f.w, h: f.h }, near && rectOf(near));
        }

        /* ---------- listeners ---------- */

        core.on(stage, 'pointerdown', onPointerDown);
        core.on(window, 'pointermove', onPointerMove);
        core.on(window, 'pointerup', onPointerUp);
        core.on(window, 'pointercancel', e => {
            touches.delete(e.pointerId);
            if (palette) return dropPalette(e);
            stop();
        });
        core.on(work, 'lostpointercapture', e => {
            if (e.target === work && drag && e.pointerId === drag.id) stop();
        });
        core.on(window, 'blur', () => {
            space = false;
            touches.clear();
            endPalette();
            stop();
        });
        core.on(stage, 'dblclick', e => {
            if (!press || core.mode === 'order' || e.shiftKey || e.ctrlKey || e.metaKey ||
                e.target.closest('.wb-fd-foot, .wb-fd-float, .wb-fd-edit, [data-template], [data-size]')) return;
            if (press.zone === 'client') core.select([]);
            else if (press.zone !== 'item' || !core.selection.some(c => c.name === press.name)) return;
            core.run('code');
        });
        core.on(stage, 'wheel', e => {
            if (!core.model || e.target.closest('.wb-fd-edit, .wb-fd-tray')) return;
            e.preventDefault();
            if (drag?.gesture) return;
            const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
            if (e.ctrlKey || e.metaKey) {
                zoomTo(kit.view().zoom * Math.exp(-clamp(e.deltaY * unit, -60, 60) * 0.004), local(e.clientX, e.clientY));
            } else if (e.shiftKey && !e.deltaX) pan(-e.deltaY * unit, 0);
            else pan(-e.deltaX * unit, -e.deltaY * unit);
        }, { passive: false });
        // Scrolling of the surface is done by the view alone.
        core.on(stage, 'scroll', e => {
            if (e.target === work || e.target === stage) e.target.scrollTop = e.target.scrollLeft = 0;
        }, true);
        core.on(work, 'keydown', e => {
            if (e.key !== ' ' || e.ctrlKey || e.metaKey || e.altKey || e.target !== work) return;
            e.preventDefault();
            e.stopPropagation();
            space = true;
            work.classList.add('wb-fd-space');
        });
        core.on(window, 'keyup', e => {
            if (e.key !== ' ') return;
            space = false;
            work.classList.remove('wb-fd-space');
        }, true);
        // Modifiers count while they are held, also when the pointer rests.
        const onModifier = e => {
            if (!['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
            if (drag?.gesture) {
                if (e.key === 'Alt') e.preventDefault();
                drag.mods = mods(e);
                schedule();
            } else if (palette?.moved) {
                palette.ctrl = e.ctrlKey || e.metaKey;
                placePalette();
            }
        };
        core.on(window, 'keydown', onModifier, true);
        core.on(window, 'keyup', onModifier, true);

        function reset() {
            endPalette();
            if (drag) {
                dropGhosts();
                release().gesture?.cancel();
            }
            touches.clear();
            press = null;
        }

        return {
            drag: () => drag, palette: () => palette, pressing: () => pressing,
            stop, endPalette, reset, startPalette, spot
        };
    }

    IDE.createDesignerGestures = createDesignerGestures;
})();

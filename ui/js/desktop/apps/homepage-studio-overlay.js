/* Homepage Studio editor overlay: everything drawn over the canvas (selection frames, handles, guides,
   labels, section bar, quick toolbar, "+" buttons) plus the context menu and modal dialogs.
   The overlay is not scaled: positions are paper px * canvas.scale(), so every part keeps a constant
   screen size at every zoom level. Pointer gestures belong to drag.js, which reads data-h, data-path,
   data-section and data-sec; clicks on [data-quick], [data-sec] and [data-gap] are handled here. */
(function () {
    'use strict';
    const HANDLES = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
    const ANGLE = { e: 0, se: 45, s: 90, sw: 135, w: 180, nw: 225, n: 270, ne: 315 };
    const CURSOR = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
    const NOT_CONVERTIBLE = ['nav', 'footer', 'space', 'free'];
    const EDITABLE = ['heading', 'text', 'quote', 'list', 'steps', 'button', 'stat', 'faq', 'feature', 'price', 'contact', 'banner', 'hero', 'split'];
    const FOCUSABLE = 'button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),[tabindex]:not([tabindex="-1"])';
    const HOLD = '.hpb-secbar,.hpb-plus,.hpb-convert,.hpb-sel.is-edge';
    const ZONE = 28;
    const r2 = v => Math.round(v * 100) / 100;
    const make = (tag, className, html) => {
        const n = document.createElement(tag);
        if (className) n.className = className;
        if (html) n.innerHTML = html;
        return n;
    };
    // Cached writers: a node is only touched when its value really changes.
    const css = (n, v) => { if (n._c !== v) { n._c = v; n.style.cssText = v; } };
    const cls = (n, v) => { if (n._k !== v) { n._k = v; n.className = v; } };
    const text = (n, v) => { if (n._t !== v) { n._t = v; n.textContent = v; } };
    const attr = (n, k, v) => {
        const key = '_a' + k;
        if (n[key] === v) return;
        n[key] = v;
        if (v == null) n.removeAttribute(k); else n.setAttribute(k, v);
    };
    const show = (n, on) => { if (n.hidden === on) n.hidden = !on; };

    function create(ed) {
        const { state } = ed;
        const B = ed.B || window.HomepageStudioBlocks;
        const Ic = ed.Ic || window.HomepageStudioIcons;
        const label = key => ed.label(key);
        const esc = B.esc;
        const svg = (id, size = 16) => Ic && Ic.has(id) ? Ic.svg(id, { size, stroke: 1.8 }) : '';
        const stage = ed.q('.hpb-stage');
        let root = ed.q('.hpb-overlay');
        if (!root) {
            root = make('div', 'hpb-overlay');
            (ed.q('.hpb-world') || stage).append(root);
        }
        const offs = [];
        const listen = (target, type, fn, opts) => {
            target.addEventListener(type, fn, opts);
            offs.push(() => target.removeEventListener(type, fn, opts));
        };
        const canvas = () => ed.canvas;

        let s = 1, dp = window.devicePixelRatio || 1, rw = 0;
        let vis = { l: 0, t: 0, r: 0, b: 0 };
        let hoverPath = null, held = -1, barP = -1, dragging = false;
        let raf = 0, last = 0, menuOpen = null, disposed = false;
        const sc = () => { s = (canvas() && canvas().scale()) || 1; return s; };
        const sn = v => Math.round(v * dp) / dp;

        // Selection frames live in one container so a move can translate them with a single transform.
        const followEl = make('div', 'hpb-follow');
        root.append(followEl);
        function pool(tag, className, init, parent) {
            const list = [];
            let used = 0;
            return {
                start() { used = 0; },
                next() {
                    let n = list[used++];
                    if (!n) {
                        n = make(tag, className);
                        n._c = '';
                        if (init) init(n);
                        (parent || root).append(n);
                        list.push(n);
                    }
                    if (n.hidden) n.hidden = false;
                    return n;
                },
                stop() { for (let i = used; i < list.length; i++) if (!list[i].hidden) list[i].hidden = true; }
            };
        }
        const single = (className, hidden = true) => {
            const n = make('div', className);
            n.hidden = hidden;
            n._c = '';
            root.append(n);
            return n;
        };
        const targetEl = single('hpb-target'), ghostEl = single('hpb-ghost'), marqueeEl = single('hpb-marquee');
        const hoverEl = single('hpb-hover'), groupEl = single('hpb-group-box'), edgeEl = single('hpb-sel is-edge');
        const insertEl = single('hpb-insert'), badgeEl = single('hpb-badge'), grpEl = single('hpb-grp');
        followEl.append(groupEl);
        const pSel = pool('div', 'hpb-sel', null, followEl);
        const pGuide = pool('div', 'hpb-guide');
        const pGap = pool('div', 'hpb-gap', n => n.append(make('i')));
        const pLabel = pool('div', 'hpb-label');
        const pPlus = pool('button', 'hpb-plus', n => {
            n.type = 'button';
            n.innerHTML = svg('plus', 14) + '<span></span>';
            n.lastChild.textContent = label('addHere');
            n.title = label('addHere');
            n.setAttribute('aria-label', label('addHere'));
        });
        const bar = make('div', 'hpb-secbar');
        bar.hidden = true;
        bar.setAttribute('role', 'toolbar');
        bar.setAttribute('aria-orientation', 'vertical');
        const quick = make('div', 'hpb-quick');
        quick.hidden = true;
        quick.setAttribute('role', 'toolbar');
        quick.setAttribute('aria-label', label('quickBar'));
        const convertEl = make('button', 'hpb-convert', svg('move', 16) + '<span></span>');
        convertEl.type = 'button';
        convertEl.hidden = true;
        convertEl.dataset.sec = 'convert';
        convertEl.lastChild.textContent = label('q_convert');
        convertEl.title = label('q_convert');
        root.append(bar, convertEl, quick);
        let ptrZone = -1, zones = [], plusCands = [], quickRect = null, followed = false, ovTop = 0, zfc = 1;

        // ---- geometry helpers -------------------------------------------------------------------------
        function boxCss(b, rot) {
            let css0;
            if (rot) {
                css0 = `width:${r2(b.w * s)}px;height:${r2(b.h * s)}px;transform:translate(${r2(b.x * s)}px,${r2(b.y * s)}px) rotate(${rot}deg)`;
            } else {
                const x1 = sn(b.x * s), y1 = sn(b.y * s);
                const w = Math.max(1 / dp, sn((b.x + b.w) * s) - x1), h = Math.max(1 / dp, sn((b.y + b.h) * s) - y1);
                css0 = `width:${r2(w)}px;height:${r2(h)}px;transform:translate(${r2(x1)}px,${r2(y1)}px)`;
            }
            return css0;
        }
        function aabb(b) {
            const x = b.x * s, y = b.y * s, w = b.w * s, h = b.h * s;
            if (!b.rot) return { l: x, t: y, r: x + w, b: y + h };
            const a = b.rot * Math.PI / 180, c = Math.abs(Math.cos(a)), n = Math.abs(Math.sin(a));
            const rx = (w * c + h * n) / 2, ry = (w * n + h * c) / 2, cx = x + w / 2, cy = y + h / 2;
            return { l: cx - rx, t: cy - ry, r: cx + rx, b: cy + ry };
        }
        const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

        // ---- selection frames and handles ------------------------------------------------------------
        function ensureHandles(n, names) {
            n._hs = n._hs || {};
            for (const name of names) {
                if (n._hs[name]) continue;
                const h = make('span', 'hpb-h');
                h.dataset.h = name;
                if (name === 'rot') h.title = label('rotate');
                if (name === 'sec-s') { h.title = label('sectionHeight'); h.style.cursor = 'ns-resize'; }
                n.append(h);
                n._hs[name] = h;
            }
        }
        function cursors(n, rot) {
            if (n._rot === rot) return;
            n._rot = rot;
            for (const name of HANDLES) {
                const a = (((ANGLE[name] + rot) % 180) + 180) % 180;
                if (n._hs[name]) n._hs[name].style.cursor = CURSOR[Math.round(a / 45) % 4];
            }
        }
        // o: {rot, primary, locked, kind:'item'|'group'|'sec'|'', path, section, base, extra}
        function frame(n, b, o) {
            const rot = o.rot || 0;
            css(n, boxCss(b, rot));
            const wpx = b.w * s, hpx = b.h * s;
            let c = o.base || 'hpb-sel';
            if (o.primary) c += ' is-primary';
            if (o.extra) c += ' ' + o.extra;
            if (o.locked) {
                c += ' is-locked';
                if (!n._lock) { n._lock = make('i', 'hpb-lock', svg('lock', 12)); n.append(n._lock); }
            }
            if (o.kind === 'item' || o.kind === 'group') {
                ensureHandles(n, HANDLES);
                c += ' has-h';
                if (o.kind === 'item') { ensureHandles(n, ['rot']); c += ' has-rot'; }
                if (wpx < 40) c += ' no-ns';
                if (hpx < 40) c += ' no-ew';
                if (Math.min(wpx, hpx) < 28) c += ' is-tiny';
                cursors(n, rot);
            } else if (o.kind === 'sec') {
                ensureHandles(n, ['sec-s']);
                c += ' has-sec';
            }
            cls(n, c);
            attr(n, 'data-path', o.path || null);
            attr(n, 'data-section', o.section == null ? null : String(o.section));
        }
        function selection() {
            const out = [];
            const cv = canvas();
            for (const path of state.paths || []) {
                const block = ed.block(path);
                if (!block) continue;
                const parts = path.split('.');
                const free = parts.length === 3 && B.inFree(state.page, path);
                const box = free ? cv.itemBox(path) : cv.blockBox(path);
                if (!box) continue;
                out.push({ path, P: parseInt(parts[0], 10), block, free, section: parts.length === 1,
                    box: { x: box.x, y: box.y, w: box.w, h: box.h, rot: free ? (box.rot ?? block.rot ?? 0) : 0 } });
            }
            return out;
        }
        function drawSelection(entries) {
            pSel.start();
            show(groupEl, false);
            if (entries.length === 1) {
                const e = entries[0], locked = !!e.block.lock;
                const cv = canvas(), typing = !!(cv.editing && cv.editing());
                const kind = locked || typing ? '' : e.free ? 'item' : e.section && e.block.type === 'free' ? 'sec' : '';
                frame(pSel.next(), e.box, { rot: e.box.rot, primary: true, locked, kind, extra: typing ? 'is-editing' : '',
                    path: e.section ? null : e.path, section: e.section ? e.P : null });
            } else if (entries.length > 1) {
                entries.slice(0, 120).forEach(e => frame(pSel.next(), e.box, { rot: e.box.rot, primary: e.path === state.path,
                    locked: !!e.block.lock, path: e.path, extra: 'is-multi' }));
                let u = null;
                for (const e of entries) {
                    const a = aabb(e.box);
                    u = u ? { l: Math.min(u.l, a.l), t: Math.min(u.t, a.t), r: Math.max(u.r, a.r), b: Math.max(u.b, a.b) } : a;
                }
                show(groupEl, true);
                frame(groupEl, { x: u.l / s, y: u.t / s, w: (u.r - u.l) / s, h: (u.b - u.t) / s },
                    { base: 'hpb-group-box', kind: entries.some(e => e.block.lock) ? '' : 'group', section: entries[0].P });
            }
            pSel.stop();
            drawGroupOutline(entries);
        }
        // Entered group: a thin dashed frame around all members; the selected member acts on its own.
        function drawGroupOutline(entries) {
            let u = null;
            const gi = state.group && entries.length ? state.group.split(':') : null;
            const items = gi && state.page.blocks[parseInt(gi[0], 10)] && state.page.blocks[parseInt(gi[0], 10)].cols;
            if (items && items[0]) {
                items[0].forEach((it, j) => {
                    if (String(it.group) !== gi[1]) return;
                    const b = canvas().itemBox(gi[0] + '.0.' + j);
                    if (!b) return;
                    const a = aabb({ x: b.x, y: b.y, w: b.w, h: b.h, rot: b.rot ?? it.rot ?? 0 });
                    u = u ? { l: Math.min(u.l, a.l), t: Math.min(u.t, a.t), r: Math.max(u.r, a.r), b: Math.max(u.b, a.b) } : a;
                });
            }
            show(grpEl, !!u);
            if (u) css(grpEl, boxCss({ x: (u.l - 5) / s, y: (u.t - 5) / s, w: (u.r - u.l + 10) / s, h: (u.b - u.t + 10) / s }, 0));
        }
        function drawHover() {
            const cv = canvas();
            let on = false;
            if (hoverPath != null && hoverPath !== '' && !dragging && !state.paths.includes(hoverPath)) {
                const block = ed.block(hoverPath);
                if (block) {
                    const parts = hoverPath.split('.');
                    const free = parts.length === 3 && B.inFree(state.page, hoverPath);
                    const box = free ? cv.itemBox(hoverPath) : cv.blockBox(hoverPath);
                    if (box) {
                        on = true;
                        const rot = free ? (box.rot ?? block.rot ?? 0) : 0;
                        css(hoverEl, boxCss(box, rot));
                        cls(hoverEl, 'hpb-hover' + (parts.length === 1 ? ' is-section' : ''));
                        const a = aabb({ ...box, rot });
                        let bx = a.l, by = a.t - 22;
                        if (by < vis.t + 2) { by = a.t + 4; bx += 4; }
                        text(badgeEl, (free && block.name) || label(block.type));
                        badgeEl._bx = bx;
                        badgeEl._by = by;
                    }
                }
            }
            show(hoverEl, on);
            show(badgeEl, on);
            if (on && badgeEl._bx != null) {
                if (badgeEl._wt !== badgeEl._t) { badgeEl._wt = badgeEl._t; badgeEl._w = badgeEl.offsetWidth; }
                const bx = clamp(badgeEl._bx, vis.l + 2, Math.max(vis.l + 2, vis.r - (badgeEl._w || 60) - 2));
                const by = clamp(badgeEl._by, vis.t + 2, Math.max(vis.t + 2, vis.b - 24));
                css(badgeEl, `transform:translate(${r2(sn(bx))}px,${r2(sn(by))}px)`);
            }
        }

        // ---- section bar, convert pill, "+" buttons, section edge handle ------------------------------
        function drawSection(entries) {
            const cv = canvas(), blocks = state.page.blocks, n = blocks.length;
            let P = held >= 0 ? held : hoverPath != null && hoverPath !== '' ? parseInt(hoverPath, 10) : NaN;
            if (!(P >= 0)) P = state.path ? parseInt(state.path, 10) : -1;
            const sb = P >= 0 && P < n && !dragging && ed.canEdit() ? cv.sectionBox(P) : null;
            if (!sb) {
                barP = -1;
                plusCands = [];
                zones = [];
                show(bar, false);
                show(convertEl, false);
                show(edgeEl, false);
                return;
            }
            barP = P;
            const block = blocks[P];
            const conv = !NOT_CONVERTIBLE.includes(block.type);
            const top = sb.y * s, bottom = (sb.y + sb.h) * s;
            const sig = (P === 0 ? 'T' : '') + (P === n - 1 ? 'B' : '');
            if (bar._sig !== sig) {
                bar._sig = sig;
                const btn = (cmd, icon, key, extra = '') => `<button type="button" data-sec="${cmd}" title="${esc(label(key))}" aria-label="${esc(label(key))}"${extra}>${svg(icon, 16)}</button>`;
                bar.innerHTML = btn('move', 'grip-vertical', 'moveSection') + btn('up', 'chevron-up', 'up', P === 0 ? ' disabled' : '') +
                    btn('down', 'chevron-down', 'down', P === n - 1 ? ' disabled' : '') + btn('duplicate', 'copy', 'duplicate') +
                    btn('delete', 'trash', 'delete');
            }
            // Icon-only bar: outside the paper when there are 44 px, else inside the left edge (6 px).
            const side = vis.l <= -44 ? 'is-left' : 'is-in';
            // Narrow stage: only for a selected section, as a horizontal bar inside its top edge.
            const compact = side === 'is-in' && vis.r - vis.l < 560;
            const own = entries.length === 1 && entries[0].section && entries[0].P === P;
            const barH = compact ? 32 : 5 * 30 + 10;
            let y = compact ? Math.max(top, vis.t) + 4 : Math.max(top + 8, vis.t + 8);
            y = Math.max(top + 4, Math.min(y, bottom - barH - 8));
            show(bar, !compact || own);
            cls(bar, 'hpb-secbar ' + (compact ? 'is-top' : side));
            css(bar, `transform:translate(${r2(sn(side === 'is-in' ? Math.max(0, vis.l) : 0))}px,${r2(sn(y))}px)`);
            attr(bar, 'data-section', String(P));
            // "Arrange freely" pill: top right inside the section, kept within the visible stage.
            const typing = !!(cv.editing && cv.editing());
            show(convertEl, conv && !typing);
            if (conv && !typing) {
                const cx = Math.min((sb.x + sb.w) * s, vis.r) - 8;
                const cy = Math.min(Math.max(top + 8, vis.t + 8), Math.max(top + 8, bottom - 44));
                css(convertEl, `transform:translate(${r2(sn(cx))}px,${r2(sn(cy))}px)`);
            }
            // Free sections: invisible frame that carries the bottom-edge resize handle.
            const selSec = entries.length === 1 && entries[0].section && entries[0].P === P;
            const edge = block.type === 'free' && !selSec && !block.lock;
            show(edgeEl, edge);
            if (edge) frame(edgeEl, { x: sb.x, y: sb.y, w: sb.w, h: sb.h }, { base: 'hpb-sel is-edge', kind: 'sec', section: P });
            plusCands = [[P, sb.y * s], [P + 1, (sb.y + sb.h) * s]];
            zones = plusCands.map(([i, py]) => ({ i, y: ovTop + py * zfc }));
        }
        // "+" buttons: only in the pointer's boundary zone or for a selected section; never under the quick toolbar.
        function drawPlus(entries) {
            const selSec = entries.length === 1 && entries[0].section;
            pPlus.start();
            for (const [i, py] of plusCands) {
                if (!(selSec || i === ptrZone)) continue;
                const x = rw / 2;
                if (quickRect && x + 15 > quickRect.l - 6 && x - 15 < quickRect.r + 6 && py + 15 > quickRect.t - 6 && py - 15 < quickRect.b + 6) continue;
                const b = pPlus.next();
                css(b, `transform:translate(${r2(sn(x))}px,${r2(sn(py))}px)`);
                attr(b, 'data-gap', String(i));
            }
            pPlus.stop();
        }

        // ---- quick toolbar --------------------------------------------------------------------------
        function quickSpec(entries) {
            const first = entries[0], b = first.block, locked = !!b.lock;
            const a = [];
            const dup = ['duplicate', 'copy', 'duplicate', 'Ctrl+D'], del = ['delete', 'trash', 'delete', 'Del', 'danger'], more = ['more', 'ellipsis', 'q_more', ''];
            if (entries.length === 1) {
                if (EDITABLE.includes(b.type)) a.push(['edit', 'pencil', 'q_edit', 'Enter']);
                else if (b.type === 'image') a.push(['replaceImage', 'image', 'q_replace', '']);
                if (first.free) a.push('|', ['forward', 'bring-to-front', 'q_forward', 'Ctrl+]'], ['backward', 'send-to-back', 'q_backward', 'Ctrl+[']);
                a.push('|', dup);
                if (first.free) a.push(['lock', locked ? 'lock' : 'lock-open', locked ? 'q_unlock' : 'q_lock', 'Ctrl+Shift+L', locked ? 'pressed' : '']);
                a.push(del, '|', more);
            } else {
                const same = entries.every(e => e.block.group && e.block.group === b.group);
                a.push(['align', 'align-left', 'q_align', '', 'menu'], ['distribute', 'distribute-h', 'q_distribute', '', entries.length < 3 ? 'disabled' : 'menu'], '|',
                    same ? ['ungroup', 'ungroup', 'q_ungroup', 'Ctrl+Shift+G'] : ['group', 'group', 'q_group', 'Ctrl+G'], '|', dup, del, '|', more);
            }
            return a.filter((x, i, arr) => !(x === '|' && (i === 0 || arr[i - 1] === '|' || i === arr.length - 1)));
        }
        const shortText = id => ed.arrange && ed.arrange.shortcut ? ed.arrange.shortcut(id) : id;
        function drawQuick(entries) {
            const cv = canvas();
            const ok = entries.length && !dragging && ed.canEdit() && !(cv.editing && cv.editing()) && entries.every(e => !e.section);
            quickRect = null;
            if (!ok) { show(quick, false); return; }
            const spec = quickSpec(entries);
            const sig = spec.map(x => Array.isArray(x) ? x[0] + x[1] + (x[4] || '') : x).join();
            show(quick, true);
            if (quick._sig !== sig) {
                quick._sig = sig;
                quick.innerHTML = spec.map((x, i) => {
                    if (x === '|') return '<i class="hpb-sep" role="separator"></i>';
                    const [cmd, icon, key, short, flag] = x, name = esc(label(key));
                    return `<button type="button" data-quick="${cmd}" tabindex="${i === 0 ? 0 : -1}" title="${name}${short ? ' (' + esc(shortText(short)) + ')' : ''}" aria-label="${name}"` +
                        (flag === 'pressed' ? ' aria-pressed="true"' : cmd === 'lock' ? ' aria-pressed="false"' : '') +
                        (flag === 'menu' ? ' aria-haspopup="menu"' : '') + (flag === 'disabled' ? ' disabled' : '') +
                        (flag === 'danger' ? ' class="is-danger"' : '') + `>${svg(icon, 16)}</button>`;
                }).join('');
                quick._w = quick.offsetWidth;
                quick._h = quick.offsetHeight;
            }
            let bb = null;
            for (const e of entries) {
                const a = aabb(e.box);
                bb = bb ? { l: Math.min(bb.l, a.l), t: Math.min(bb.t, a.t), r: Math.max(bb.r, a.r), b: Math.max(bb.b, a.b) } : a;
            }
            const w = quick._w || 200, h = quick._h || 38;
            const handleRoom = entries.length === 1 && entries[0].free && !entries[0].block.lock ? 34 : 10;
            const x = clamp((bb.l + bb.r) / 2 - w / 2, vis.l + 6, Math.max(vis.l + 6, vis.r - w - 6));
            let y = bb.t - handleRoom - h;
            if (y < vis.t + 6) {
                const below = bb.b + 10;
                y = below + h <= vis.b - 6 ? below : clamp(bb.t + 8, vis.t + 6, Math.max(vis.t + 6, vis.b - h - 6));
            }
            css(quick, `transform:translate(${r2(sn(x))}px,${r2(sn(y))}px)`);
            quickRect = { l: x, t: y, r: x + w, b: y + h };
        }

        // ---- update ---------------------------------------------------------------------------------
        function run() {
            raf = 0;
            last = performance.now();
            const cv = canvas();
            if (disposed || !cv || !state.page || state.preview || !root.isConnected) { root.hidden = true; return; }
            root.hidden = false;
            sc();
            const rr = root.getBoundingClientRect(), sr = stage.getBoundingClientRect();
            rw = root.offsetWidth;
            const zf = rw && rr.width ? rr.width / rw : 1;
            dp = (window.devicePixelRatio || 1) * zf;
            ovTop = rr.top;
            zfc = zf;
            const l = (sr.left + stage.clientLeft - rr.left) / zf, t = (sr.top + stage.clientTop - rr.top) / zf;
            vis = { l, t, r: l + stage.clientWidth / zf, b: t + stage.clientHeight / zf };
            const entries = selection();
            drawSelection(entries);
            drawHover();
            drawSection(entries);
            drawQuick(entries);
            drawPlus(entries);
        }
        function update() {
            // During a gesture the selected boxes are re-read immediately (drag.js calls this once per frame).
            if (dragging) { if (raf) { cancelAnimationFrame(raf); raf = 0; } run(); return; }
            if (raf) return;
            if (performance.now() - last > 30) run();
            else raf = requestAnimationFrame(run);
        }
        function hover(path) {
            const p = path == null ? null : String(path);
            if (p === hoverPath) return;
            hoverPath = p;
            update();
        }
        function setDragging(on) {
            on = !!on;
            if (dragging === on) return;
            dragging = on;
            root.classList.toggle('is-dragging', on);
            if (on) { closeMenu(); clearDist(); }
            else follow(null);
            if (raf) { cancelAnimationFrame(raf); raf = 0; }
            run();
        }

        // Move preview: translate the whole selection-frame layer in paper px (one transform, no DOM reads).
        function follow(dx, dy) {
            const on = dx != null && dy != null;
            if (!on && !followed) return;
            followed = on;
            sc();
            const v = on ? `translate(${r2(sn(dx * s))}px,${r2(sn(dy * s))}px)` : '';
            if (followEl._f !== v) { followEl._f = v; followEl.style.transform = v; }
        }

        // ---- transient gesture feedback (called by drag.js, drawn immediately) ----------------------
        function field(P) { return canvas() && canvas().field(P); }
        function guides(list, P) {
            pGuide.start();
            const f = list && list.length ? field(P) : null;
            if (f) {
                sc();
                for (const g of list) {
                    const n = pGuide.next();
                    if (g.axis === 'x') {
                        const x = sn((f.x0 + g.pos * f.u) * s), y1 = Math.max((f.y0 + g.from * f.u) * s, vis.t), y2 = Math.min((f.y0 + g.to * f.u) * s, vis.b);
                        css(n, `height:${r2(Math.max(0, y2 - y1))}px;transform:translate(${r2(x)}px,${r2(y1)}px)`);
                        cls(n, 'hpb-guide is-x');
                    } else {
                        const y = sn((f.y0 + g.pos * f.u) * s), x1 = Math.max((f.x0 + g.from * f.u) * s, vis.l), x2 = Math.min((f.x0 + g.to * f.u) * s, vis.r);
                        css(n, `width:${r2(Math.max(0, x2 - x1))}px;transform:translate(${r2(x1)}px,${r2(y)}px)`);
                        cls(n, 'hpb-guide is-y');
                    }
                }
            }
            pGuide.stop();
        }
        function gaps(list, P) { drawGaps(list, list && list.length ? field(P) : null); }
        function drawGaps(list, f) {
            pGap.start();
            if (f) {
                sc();
                for (const g of list) {
                    const n = pGap.next(), len = (g.to - g.from) * f.u * s;
                    if (g.axis === 'x') {
                        css(n, `width:${r2(len)}px;transform:translate(${r2((f.x0 + g.from * f.u) * s)}px,${r2(sn((f.y0 + g.at * f.u) * s))}px)`);
                        cls(n, 'hpb-gap is-x');
                    } else {
                        css(n, `height:${r2(len)}px;transform:translate(${r2(sn((f.x0 + g.at * f.u) * s))}px,${r2((f.y0 + g.from * f.u) * s)}px)`);
                        cls(n, 'hpb-gap is-y');
                    }
                    text(n.firstChild, String(Math.round(g.to - g.from)));
                }
            }
            pGap.stop();
        }
        // list: [{x, y, text, below?}] paper px. The pill is centred on the point, or hangs below it.
        function labels(list) {
            pLabel.start();
            if (list) {
                sc();
                for (const it of list) {
                    const n = pLabel.next();
                    css(n, `transform:translate(${r2(sn(clamp(it.x * s, vis.l + 36, vis.r - 36)))}px,${r2(sn(clamp(it.y * s, vis.t + 14, vis.b - 24)))}px)`);
                    cls(n, 'hpb-label' + (it.below ? ' is-below' : ''));
                    text(n, it.text);
                }
            }
            pLabel.stop();
        }
        function marquee(r) {
            show(marqueeEl, !!r);
            if (!r) return;
            sc();
            const x = Math.min(r.x, r.x + r.w), y = Math.min(r.y, r.y + r.h);
            css(marqueeEl, boxCss({ x, y, w: Math.abs(r.w), h: Math.abs(r.h) }, 0));
        }
        function insertion(line) {
            show(insertEl, !!line);
            if (!line) return;
            sc();
            cls(insertEl, 'hpb-insert is-' + (line.kind || 'list'));
            css(insertEl, `width:${r2(Math.max(2, line.w * s))}px;transform:translate(${r2(sn(line.x * s))}px,${r2(sn(line.y * s))}px)`);
        }
        function target(P, kind) {
            const cv = canvas();
            let box = null;
            if (P != null && P !== '') {
                const str = String(P), idx = parseInt(str, 10);
                box = (str.includes('.') && cv.blockBox(str)) || cv.sectionBox(idx);
            }
            show(targetEl, !!box);
            if (!box) return;
            sc();
            cls(targetEl, 'hpb-target is-' + (kind || 'free'));
            css(targetEl, boxCss(box, 0));
            attr(targetEl, 'data-label', kind === 'convert' ? label('q_convert') : null);
        }
        function ghostBox(rect, caption) {
            show(ghostEl, !!rect);
            if (!rect) return;
            sc();
            css(ghostEl, boxCss(rect, 0));
            attr(ghostEl, 'data-label', caption || null);
        }

        // ---- Alt + hover: distances from the selection to the element under the pointer ----------------
        let altDown = false, altShown = false, ptr = null, distRaf = 0;
        function clearDist() {
            if (!altShown) return;
            altShown = false;
            drawGaps(null, null);
        }
        const paperRect = path => {
            const cv = canvas(), free = path.split('.').length === 3 && B.inFree(state.page, path), b = free ? cv.itemBox(path) : cv.blockBox(path);
            if (!b) return null;
            const a = aabb({ x: b.x, y: b.y, w: b.w, h: b.h, rot: free ? (b.rot || 0) : 0 });
            return { l: a.l / s, t: a.t / s, r: a.r / s, b: a.b / s };
        };
        function showDist() {
            distRaf = 0;
            const cv = canvas(), S = ed.S || window.HomepageStudioSnap;
            const paths = state.paths || [];
            const ok = altDown && ptr && S && cv && !dragging && state.page && !state.preview && ed.canEdit() && paths.length &&
                !(cv.editing && cv.editing()) && paths.every(p => p.includes('.'));
            if (!ok) { clearDist(); return; }
            sc();
            const P = parseInt(paths[0], 10), sb = paths.every(p => parseInt(p, 10) === P) && cv.sectionBox(P);
            if (!sb) { clearDist(); return; }
            let sel = null;
            for (const p of paths) {
                const r = paperRect(p);
                if (r) sel = sel ? { l: Math.min(sel.l, r.l), t: Math.min(sel.t, r.t), r: Math.max(sel.r, r.r), b: Math.max(sel.b, r.b) } : r;
            }
            if (!sel) { clearDist(); return; }
            // free sections measure in design px (the inspector's frame units); other blocks in page px
            const f = cv.field(P) || { x0: sb.x, y0: sb.y, u: 1 };
            const toDesign = r => ({ x: (r.l - f.x0) / f.u, y: (r.t - f.y0) / f.u, w: (r.r - r.l) / f.u, h: (r.b - r.t) / f.u });
            const h = cv.hit(ptr.x, ptr.y, {});
            let other = null;
            if (h && h.path && (h.kind === 'item' || h.kind === 'block') && !paths.includes(h.path) && parseInt(h.path, 10) === P) {
                const r = paperRect(h.path);
                if (r) other = toDesign(r);
            }
            const list = S.distances(toDesign(sel), other, { x: (sb.x - f.x0) / f.u, y: (sb.y - f.y0) / f.u, w: sb.w / f.u, h: sb.h / f.u }).filter(d => d.value >= 1).map(d => ({ ...d, value: Math.round(d.value) }));
            altShown = list.length > 0;
            drawGaps(list, altShown ? f : null);
            if (!altShown) drawGaps(null, null);
        }
        const askDist = () => { if (altDown && !distRaf) distRaf = requestAnimationFrame(showDist); };
        listen(window, 'keydown', e => {
            if (e.key !== 'Alt' || e.repeat || altDown || !ed.shell || !ed.shell.contains(e.target)) return;
            altDown = true;
            askDist();
        });
        listen(window, 'keyup', e => {
            if (e.key !== 'Alt' || !altDown) return;
            altDown = false;
            if (altShown) e.preventDefault();   // do not let the browser menu take focus after a real use
            clearDist();
        });
        listen(window, 'blur', () => { altDown = false; clearDist(); });
        listen(stage, 'pointermove', e => { ptr = { x: e.clientX, y: e.clientY }; askDist(); }, { passive: true });
        listen(stage, 'pointerleave', () => { ptr = null; clearDist(); });

        // ---- clicks on the toolbar, section bar and "+" buttons ------------------------------------
        const run_ = (cmd, arg) => { if (ed.arrange && ed.arrange.run) ed.arrange.run(cmd, arg); };
        function moveSection(P, d) {
            ed.commit(page => {
                const list = page.blocks, j = P + d;
                if (j < 0 || j >= list.length) return;
                [list[P], list[j]] = [list[j], list[P]];
                state.paths = [String(j)];
                state.slot = '';
            });
        }
        function gap(i) {
            if (ed.sections && ed.sections.openAt) { ed.sections.openAt(i); return; }
            ed.commit(page => {
                const b = ed.arrange && ed.arrange.make ? ed.arrange.make('free') : B.makeBlock('free', ed.label);
                b.w = page.width;
                page.blocks.splice(i, 0, b);
                state.paths = [String(i)];
                state.slot = '';
            });
        }
        function sectionAction(cmd) {
            const P = barP;
            if (P < 0) return;
            if (cmd === 'move') ed.select(String(P));
            else if (cmd === 'up') moveSection(P, -1);
            else if (cmd === 'down') moveSection(P, 1);
            else if (cmd === 'convert') { if (ed.arrange && ed.arrange.convert) ed.arrange.convert(P); }
            else if (cmd === 'duplicate' || cmd === 'delete') { ed.select(String(P)); run_(cmd); }
        }
        function quickAction(cmd, btn) {
            const r = btn.getBoundingClientRect();
            if (cmd === 'forward' || cmd === 'backward') run_('order', cmd);
            else if (cmd === 'align') {
                const items = [['left', 'align-left', 'q_alignLeft'], ['hcenter', 'align-center-h', 'q_alignCenter'], ['right', 'align-right', 'q_alignRight'], null,
                    ['top', 'align-top', 'q_alignTop'], ['vmiddle', 'align-center-v', 'q_alignMiddle'], ['bottom', 'align-bottom', 'q_alignBottom']];
                openMenu(items.map(x => x ? { key: 'align-' + x[0], icon: x[1], label: label(x[2]), run: () => run_('align', x[0]) } : '-'), r.left, r.bottom + 4, r);
            } else if (cmd === 'distribute') {
                openMenu([['x', 'distribute-h', 'q_distH'], ['y', 'distribute-v', 'q_distV']].map(x => ({ key: 'distribute-' + x[0], icon: x[1], label: label(x[2]), run: () => run_('distribute', x[0]) })), r.left, r.bottom + 4, r);
            } else if (cmd === 'more') {
                const path = state.path, parts = path.split('.');
                const kind = parts.length === 1 ? 'section' : parts.length === 3 && B.inFree(state.page, path) ? 'item' : 'block';
                if (ed.arrange && ed.arrange.menu) {
                    ed.arrange.menu({ clientX: r.left, clientY: r.bottom + 4, type: 'contextmenu', target: btn, preventDefault() {}, stopPropagation() {} },
                        { path, kind, section: parseInt(parts[0], 10), el: null });
                }
            } else run_(cmd);
        }
        listen(root, 'click', e => {
            const t = e.target.closest && e.target.closest('[data-quick],[data-sec],[data-gap]');
            if (!t || !root.contains(t) || t.disabled) return;
            e.preventDefault();
            e.stopPropagation();
            if (!ed.canEdit()) return;
            if (t.dataset.quick) quickAction(t.dataset.quick, t);
            else if (t.dataset.sec) sectionAction(t.dataset.sec);
            else if (t.dataset.gap != null) gap(Number(t.dataset.gap));
        });
        // Buttons are plain controls: their pointerdown must not reach the stage gesture handler.
        listen(root, 'pointerdown', e => {
            const t = e.target.closest && e.target.closest('.hpb-quick,.hpb-plus,.hpb-secbar,.hpb-convert');
            if (t && !e.target.closest('[data-sec=move]')) e.stopPropagation();
        });
        listen(stage, 'pointermove', e => {
            let z = -1;
            for (const c of zones) if (Math.abs(e.clientY - c.y) <= ZONE) { z = c.i; break; }
            if (z !== ptrZone) { ptrZone = z; update(); }
        }, { passive: true });
        listen(stage, 'pointerleave', () => { if (ptrZone >= 0) { ptrZone = -1; update(); } });
        listen(root, 'pointerover', e => {
            if (barP >= 0 && held !== barP && e.target.closest && e.target.closest(HOLD)) held = barP;
        });
        listen(root, 'pointerout', e => {
            if (held < 0) return;
            const to = e.relatedTarget;
            if (!(to && to.closest && to.closest(HOLD))) { held = -1; update(); }
        });
        listen(root, 'keydown', e => {
            const host = e.target.closest && e.target.closest('.hpb-quick,.hpb-secbar');
            if (!host || !['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
            const list = [...host.querySelectorAll('button:not(:disabled)')], i = list.indexOf(e.target);
            if (i < 0) return;
            const fwd = e.key === 'ArrowRight' || e.key === 'ArrowDown';
            const next = e.key === 'Home' ? 0 : e.key === 'End' ? list.length - 1 : (i + (fwd ? 1 : -1) + list.length) % list.length;
            list.forEach((b, j) => { b.tabIndex = j === next ? 0 : -1; });
            list[next].focus();
            e.preventDefault();
        });

        // ---- context menu ---------------------------------------------------------------------------
        function closeMenu() { if (menuOpen) menuOpen.close(false); }
        function placeMenu(el, cx, cy, anchor) {
            const shell = ed.shell, sr = shell.getBoundingClientRect();
            const zf = shell.offsetWidth && sr.width ? sr.width / shell.offsetWidth : 1;
            const W = shell.clientWidth, H = shell.clientHeight;
            el.style.maxHeight = Math.max(80, H - 12) + 'px';
            shell.append(el);
            const w = el.offsetWidth, h = el.offsetHeight;
            let x = (cx - sr.left) / zf, y = (cy - sr.top) / zf;
            if (x + w > W - 6) x = anchor ? (anchor.left - sr.left) / zf - w + 4 : W - w - 6;
            if (y + h > H - 6) y = anchor && !anchor.sub ? Math.max(6, (anchor.top - sr.top) / zf - h - 4) : H - h - 6;
            el.style.left = Math.round(Math.max(6, x)) + 'px';
            el.style.top = Math.round(Math.max(6, y)) + 'px';
        }
        function openLevel(m, items, cx, cy, from, anchor) {
            const depth = from ? from.level + 1 : 0;
            while (m.stack.length > depth) m.stack.pop().remove();
            const el = make('div', 'hpb-menu' + (depth ? ' is-sub' : ''));
            el.setAttribute('role', 'menu');
            el.setAttribute('aria-label', label('contextMenu'));
            el.tabIndex = -1;
            el.level = depth;
            let typed = '', typedAt = 0;
            const nav = () => [...el.querySelectorAll('.hpb-mi:not(:disabled)')];
            const entries = new Map();
            for (const item of items) {
                if (!item || item === '-' || item.separator) { el.append(make('i', 'hpb-ms')); continue; }
                if (item.group) { el.append(make('div', 'hpb-mh', esc(item.group))); continue; }
                const b = make('button', 'hpb-mi' + (item.danger ? ' is-danger' : ''));
                b.type = 'button';
                b.tabIndex = -1;
                b.dataset.menu = item.key;
                b.setAttribute('role', item.checked !== undefined ? 'menuitemcheckbox' : 'menuitem');
                if (item.checked !== undefined) b.setAttribute('aria-checked', String(!!item.checked));
                if (item.disabled) { b.disabled = true; b.setAttribute('aria-disabled', 'true'); }
                if (item.items) { b.setAttribute('aria-haspopup', 'menu'); b.setAttribute('aria-expanded', 'false'); }
                b.innerHTML = `<span class="hpb-mg">${item.checked ? svg('check', 14) : item.icon ? svg(item.icon, 15) : ''}</span><span class="hpb-ml">${esc(item.label)}</span>` +
                    (item.items ? `<span class="hpb-mc">${svg('chevron-right', 14)}</span>` : item.shortcut ? `<kbd>${esc(item.shortcut)}</kbd>` : '');
                entries.set(b, item);
                el.append(b);
            }
            const openSub = (b, item) => {
                if (b.getAttribute('aria-expanded') === 'true' && m.stack.length > depth + 1) return m.stack[depth + 1];
                el.querySelectorAll('[aria-expanded=true]').forEach(x => x.setAttribute('aria-expanded', 'false'));
                b.setAttribute('aria-expanded', 'true');
                const r = b.getBoundingClientRect();
                return openLevel(m, item.items, r.right - 4, r.top - 5, { level: depth, btn: b }, { left: r.left, top: r.top, sub: true });
            };
            const focusFirst = menuEl => { const f = menuEl.querySelector('.hpb-mi:not(:disabled)'); if (f) f.focus({ preventScroll: true }); };
            el.addEventListener('contextmenu', e => e.preventDefault());
            el.addEventListener('pointerover', e => {
                const b = e.target.closest('.hpb-mi');
                if (!b || b.disabled || b === document.activeElement) return;
                b.focus({ preventScroll: true });
                const item = entries.get(b);
                if (item && item.items) openSub(b, item);
                else { while (m.stack.length > depth + 1) m.stack.pop().remove(); el.querySelectorAll('[aria-expanded=true]').forEach(x => x.setAttribute('aria-expanded', 'false')); }
            });
            el.addEventListener('click', e => {
                const b = e.target.closest('.hpb-mi');
                if (!b || b.disabled) return;
                const item = entries.get(b);
                e.stopPropagation();
                if (item.items) { const sub = openSub(b, item); focusFirst(sub); return; }
                m.close(true);
                if (item.run) item.run();
            });
            el.addEventListener('keydown', e => {
                e.stopPropagation();
                const list = nav(), i = list.indexOf(document.activeElement);
                const go = j => { if (list.length) list[(j + list.length) % list.length].focus({ preventScroll: true }); };
                let handled = true;
                if (e.key === 'ArrowDown') go(i + 1);
                else if (e.key === 'ArrowUp') go(i < 0 ? -1 : i - 1);
                else if (e.key === 'Home') go(0);
                else if (e.key === 'End') go(-1);
                else if (e.key === 'ArrowRight') {
                    const item = entries.get(document.activeElement);
                    if (item && item.items) focusFirst(openSub(document.activeElement, item)); else handled = false;
                } else if (e.key === 'ArrowLeft' || e.key === 'Escape') {
                    if (depth > 0) {
                        m.stack.pop().remove();
                        from.btn.setAttribute('aria-expanded', 'false');
                        from.btn.focus({ preventScroll: true });
                    } else if (e.key === 'Escape') m.close(true);
                    else handled = false;
                } else if (e.key === 'Tab') m.close(true);
                else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey && e.key !== ' ') {
                    const now = Date.now();
                    typed = now - typedAt > 700 ? e.key.toLowerCase() : typed + e.key.toLowerCase();
                    typedAt = now;
                    const order = typed.length === 1 ? [...list.slice(i + 1), ...list.slice(0, i + 1)] : [...list.slice(Math.max(i, 0)), ...list.slice(0, Math.max(i, 0))];
                    const hit = order.find(b => entries.get(b).label.toLowerCase().startsWith(typed));
                    if (hit) hit.focus({ preventScroll: true });
                } else handled = false;
                if (handled) e.preventDefault();
            });
            m.stack.push(el);
            placeMenu(el, cx, cy, anchor);
            return el;
        }
        function openMenu(items, cx, cy, anchor) {
            closeMenu();
            if (!ed.shell || !items || !items.length) return () => {};
            const prev = document.activeElement;
            const m = { stack: [], off: [], close: null };
            menuOpen = m;
            m.close = restore => {
                if (menuOpen !== m) return;
                menuOpen = null;
                m.off.forEach(f => f());
                m.stack.forEach(n => n.remove());
                if (restore && prev && prev.isConnected && prev.focus) prev.focus({ preventScroll: true });
            };
            const first = openLevel(m, items, cx, cy, null, anchor ? { left: anchor.left, top: anchor.top } : null);
            const outside = e => { if (!e.composedPath().some(n => m.stack.includes(n))) m.close(false); };
            const away = e => { if (!m.stack.some(n => n.contains(e.target))) m.close(false); };
            const leave = () => m.close(false);
            document.addEventListener('pointerdown', outside, true);
            window.addEventListener('scroll', away, true);
            window.addEventListener('blur', leave);
            window.addEventListener('resize', leave);
            m.off.push(() => {
                document.removeEventListener('pointerdown', outside, true);
                window.removeEventListener('scroll', away, true);
                window.removeEventListener('blur', leave);
                window.removeEventListener('resize', leave);
            });
            const f = first.querySelector('.hpb-mi:not(:disabled)');
            (f || first).focus({ preventScroll: true });
            return () => m.close(true);
        }

        // ---- modal dialog ---------------------------------------------------------------------------
        function dialog(node, opts = {}) {
            closeMenu();
            const prev = document.activeElement;
            const layer = make('div', 'hpb-modal'), box = make('div', 'hpb-help');
            box.setAttribute('role', 'dialog');
            box.setAttribute('aria-modal', 'true');
            box.tabIndex = -1;
            if (opts.label) box.setAttribute('aria-label', opts.label);
            const x = make('button', 'hpb-dlg-x', svg('x', 16));
            x.type = 'button';
            x.dataset.dialog = 'close';
            x.title = label('close');
            x.setAttribute('aria-label', label('close'));
            if (typeof node === 'string') box.innerHTML = node; else if (node) box.append(node);
            box.append(x);
            layer.append(box);
            const focusables = () => [...box.querySelectorAll(FOCUSABLE)].filter(n => !n.hidden && n.getClientRects().length);
            const close = () => {
                if (!layer.isConnected) return;
                layer.remove();
                if (prev && prev.isConnected && prev.focus) prev.focus({ preventScroll: true });
            };
            layer.addEventListener('keydown', e => {
                e.stopPropagation();
                if (e.key === 'Escape') { e.preventDefault(); close(); return; }
                if (e.key !== 'Tab') return;
                const list = focusables();
                if (!list.length) { e.preventDefault(); box.focus(); return; }
                const first = list[0], lastEl = list[list.length - 1];
                if (e.shiftKey && (document.activeElement === first || document.activeElement === box)) { e.preventDefault(); lastEl.focus(); }
                else if (!e.shiftKey && document.activeElement === lastEl) { e.preventDefault(); first.focus(); }
            });
            layer.addEventListener('pointerdown', e => { if (e.target === layer) close(); });
            x.addEventListener('click', close);
            ed.shell.append(layer);
            const list = focusables();
            (list.find(n => n !== x) || box).focus({ preventScroll: true });
            return close;
        }

        // ---- wiring ---------------------------------------------------------------------------------
        const scheduled = () => update();
        listen(stage, 'scroll', scheduled, { passive: true });
        listen(window, 'resize', scheduled);
        if (typeof ResizeObserver === 'function') {
            const ro = new ResizeObserver(scheduled);
            ro.observe(stage);
            offs.push(() => ro.disconnect());
        }
        if (ed.on) for (const type of ['select', 'commit', 'draw', 'device', 'zoom', 'layout', 'editing']) offs.push(ed.on(type, () => { scheduled(); askDist(); }));
        if (ed.signal) ed.signal.addEventListener('abort', dispose, { once: true });
        function dispose() {
            if (disposed) return;
            disposed = true;
            if (distRaf) cancelAnimationFrame(distRaf);
            closeMenu();
            if (raf) cancelAnimationFrame(raf);
            offs.splice(0).forEach(f => { if (typeof f === 'function') f(); });
            root.remove();
        }

        return {
            update, hover, setDragging, follow, guides, gaps, labels, marquee, insertion, target, ghostBox,
            menu: (items, cx, cy) => openMenu(items, cx, cy), closeMenu: () => closeMenu(), dialog, dispose
        };
    }

    window.HomepageStudioOverlay = { create };
})();

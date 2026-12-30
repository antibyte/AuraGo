/* Canvas of the Homepage Studio editor: the paper (a scaled shadow host), the keyed DOM patching, the blob image
   cache, device and zoom, the coordinate system (client px -> paper px -> design px of a free section), hit testing,
   offscreen measuring and inline text editing. Pointer gestures live in drag.js, chrome in overlay.js.
   Conversions use one path: paper = (client - hostRect.topLeft) / k, with k = hostRect.width / host.offsetWidth.
   design = (paper - field(i).origin) / field(i).u. */
(function () {
    'use strict';
    const B = window.HomepageStudioBlocks;
    const F = window.HomepageStudioFree;

    // Editor-only CSS. It must never change a box size (plan A4); outlines and shadows do not take space.
    const editing = `
.sheet{position:relative}
.sheet.editing{-webkit-user-select:none;user-select:none}
.part{cursor:pointer}
.part:focus,.part:focus-visible{outline:none}
[data-field]{cursor:text;outline:none}
[data-field][contenteditable],[data-field][contenteditable] *{-webkit-user-select:text;user-select:text}
[data-field][contenteditable]{background:color-mix(in srgb,var(--mark,#1862d4) 8%,transparent);border-radius:2px;-webkit-box-decoration-break:clone;box-decoration-break:clone}
[data-field]:empty{position:relative;display:inline-block;min-width:1em;min-height:1.2em;vertical-align:top}
[data-field]:empty::before{content:'…';position:absolute;left:0;top:0;opacity:.5;white-space:nowrap}
.col{min-height:68px;outline:1px dashed color-mix(in srgb,var(--mark,#1862d4) 55%,transparent)}
.col:empty::after{content:'+';display:grid;place-items:center;min-height:68px;color:var(--mark,#1862d4);font-size:28px}
.col.active{outline:2px solid var(--mark,#1862d4)}
.sheet .photo-target{outline:4px solid var(--mark,#1862d4);outline-offset:-4px}
.lift{overflow:visible!important;z-index:20}
.is-section{z-index:20;opacity:.78;box-shadow:0 10px 28px rgba(0,0,0,.3)}
`;
    const KEEP = ['selected', 'active', 'lift', 'is-section', 'photo-target'];
    const STEPS = [.25, .33, .5, .67, .75, .9, 1, 1.1, 1.25, 1.5, 1.75, 2];
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

    function create(ed) {
        const { state, signal } = ed;
        const q = ed.q || (sel => ed.shell.querySelector(sel));
        const host = q('.hpb-paper');
        const stage = q('.hpb-stage');
        const world = q('.hpb-world');
        const shadow = host.shadowRoot || host.attachShadow({ mode: 'open' });
        const on = (el, type, fn, options) => el.addEventListener(type, fn, { ...options, signal });
        const emit = (type, detail) => { if (ed.emit) ed.emit(type, detail); };
        const tpl = document.createElement('template');
        const styleBase = document.createElement('style');
        const styleDesign = document.createElement('style');
        styleBase.dataset.base = '';
        styleDesign.dataset.design = '';
        shadow.append(styleBase, styleDesign);
        Object.assign(host.style, { position: 'absolute', left: '0', top: '0', transformOrigin: '0 0' });
        if (world) Object.assign(world.style, { position: 'relative', marginInline: 'auto' });

        let sheet = null, lastShell = '', lastDesign = null, lastMode = '', lastHTML = [], drawNo = 0, disposed = false;
        let cw = 1280, scale = 1, curBp = 'd', frame = 0;
        const invalid = new Set();
        const marked = new Set();
        const blobs = new Map();
        const saved = new Map();
        let previewStyle = null, tabbing = false, composing = false;
        let edit = null;                         // { field, path, key, changed }

        const page = () => state.page;
        const paths = () => state.paths || (state.path ? [state.path] : []);
        const blockAt = path => { try { return B.locate(state.page, path).block || null; } catch (e) { return null; } };
        const parse = html => { tpl.innerHTML = html; return tpl.content.firstElementChild; };
        const elAt = path => (path === '' || path == null ? null : shadow.querySelector('[data-block="' + path + '"]'));

        // ---- images: data URL -> cached blob URL ------------------------------------------------------
        function imageURL(src) {
            if (typeof src !== 'string' || !/^data:image\/[a-z0-9.+-]+;base64,/i.test(src)) return src;
            let e = blobs.get(src);
            if (!e) {
                try {
                    const bin = atob(src.slice(src.indexOf(',') + 1));
                    const bytes = new Uint8Array(bin.length);
                    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
                    e = { url: URL.createObjectURL(new Blob([bytes], { type: src.slice(5, src.indexOf(';')) })), used: drawNo };
                } catch (err) { return src; }
                blobs.set(src, e);
            }
            e.used = drawNo;
            return e.url;
        }
        function sweepBlobs(all) {
            for (const [key, e] of blobs) {
                if (all || drawNo - e.used >= 2) { URL.revokeObjectURL(e.url); blobs.delete(key); }
            }
        }

        // ---- device, zoom, paper geometry -------------------------------------------------------------
        function maxWidth() {
            return Math.max(page().width || 1120, ...page().blocks.filter(b => b.type === 'free').map(b => b.w || 0));
        }
        function padding() {
            const cs = getComputedStyle(stage);
            return { x: (parseFloat(cs.paddingLeft) || 0) + (parseFloat(cs.paddingRight) || 0),
                y: (parseFloat(cs.paddingTop) || 0) + (parseFloat(cs.paddingBottom) || 0) };
        }
        let laidWidth = 0, laidHeight = 0;
        function layout() {
            if (!state.page || !stage.clientWidth) return;
            laidWidth = stage.clientWidth; laidHeight = stage.clientHeight;
            const pad = padding();
            const avail = Math.max(160, stage.clientWidth - pad.x);
            const device = state.device || 'fluid';
            const zoom = state.zoom == null ? 'fit' : state.zoom;
            let width, s;
            if (device === 'fluid') {
                s = zoom === 'fit' ? 1 : clamp(zoom, .25, 2);
                width = Math.max(320, Math.round(avail / s));
            } else {
                width = ({ mobile: 390, tablet: 768 })[device] || (state.preview ? Math.max(1000, avail) : Math.max(1280, maxWidth() + 160));
                s = zoom === 'fit' ? Math.min(1, avail / width) : clamp(zoom, .25, 2);
            }
            cw = width;
            scale = s;
            curBp = cw > 960 ? 'd' : cw > 640 ? 't' : 'm';
            host.style.width = cw + 'px';
            host.style.transform = s === 1 ? '' : 'scale(' + s + ')';
            host.style.minHeight = Math.max(0, (stage.clientHeight - pad.y - 2) / s) + 'px';
            updateWorld();
        }
        function updateWorld() {
            if (!world) return;
            world.style.width = Math.round(cw * scale) + 'px';
            world.style.height = Math.ceil(host.offsetHeight * scale) + 'px';
        }
        function schedule() {
            if (!frame && !disposed) frame = requestAnimationFrame(() => { frame = 0; layout(); emit('layout', {}); });
        }
        // A gesture reads paper coordinates, so it cannot wait for the frame that lays out a resized stage.
        function settle() {
            if (stage.clientWidth === laidWidth && stage.clientHeight === laidHeight) return;
            cancelAnimationFrame(frame);
            frame = 0;
            layout();
            emit('layout', {});
        }
        const resizer = new ResizeObserver(schedule);
        resizer.observe(stage);
        resizer.observe(host);

        function geo() {
            const r = host.getBoundingClientRect();
            return { left: r.left, top: r.top, k: r.width / (host.offsetWidth || 1) || 1 };
        }
        const k = () => geo().k;
        function toPaper(cx, cy) {
            const g = geo();
            return { x: (cx - g.left) / g.k, y: (cy - g.top) / g.k };
        }
        const toOverlay = (px, py) => ({ x: px * scale, y: py * scale });

        function zoom(v, anchor) {
            if (v === undefined) return scale;
            const before = anchor && toPaper(anchor.clientX, anchor.clientY);
            let z = v;
            if (v === 'in') z = STEPS.find(n => n > scale + .001) || 2;
            else if (v === 'out') z = [...STEPS].reverse().find(n => n < scale - .001) || .25;
            else if (v !== 'fit') z = clamp(Number(v) || 1, .25, 2);
            state.zoom = z;
            layout();
            if (before) {
                const g = geo();
                stage.scrollLeft += g.left + before.x * g.k - anchor.clientX;
                stage.scrollTop += g.top + before.y * g.k - anchor.clientY;
            }
            emit('zoom', { zoom: state.zoom, scale });
            return scale;
        }
        function device(v) {
            state.device = v;
            layout();
            emit('device', { device: v, width: cw, bp: curBp });
        }

        // ---- boxes -----------------------------------------------------------------------------------
        function rectOf(r, g) {
            return { x: (r.left - g.left) / g.k, y: (r.top - g.top) / g.k, w: r.width / g.k, h: r.height / g.k };
        }
        function sectionBox(i) {
            const el = sheet && sheet.children[i];
            return el ? rectOf(el.getBoundingClientRect(), geo()) : null;
        }
        function blockBox(path) {
            const el = elAt(path);
            return el ? rectOf(el.getBoundingClientRect(), geo()) : null;
        }
        // The untransformed layout box: rotation and the preview translate are taken out.
        function boxOf(el, g) {
            const cs = getComputedStyle(el);
            if (cs.display === 'none') return null;
            const r = el.getBoundingClientRect();
            const rot = parseFloat(cs.rotate) || 0;
            const t = (el.style.translate || '').split(/\s+/).map(parseFloat);
            const tx = t[0] || 0, ty = t[1] || 0;
            if (!rot && !tx && !ty) return Object.assign(rectOf(r, g), { rot: 0 });
            const w = parseFloat(cs.width) || el.offsetWidth, h = parseFloat(cs.height) || el.offsetHeight;
            const cx = (r.left + r.width / 2 - g.left) / g.k - tx, cy = (r.top + r.height / 2 - g.top) / g.k - ty;
            return { x: cx - w / 2, y: cy - h / 2, w, h, rot };
        }
        function itemBox(path) {
            const el = elAt(path);
            return el ? boxOf(el, geo()) : null;
        }
        function field(i) {
            const s = state.page && state.page.blocks[i];
            if (!s || s.type !== 'free') return null;
            const md = F.mode(s, curBp), box = sectionBox(i);
            return { x0: F.origin(curBp, md, cw, s.w), y0: box ? box.y : 0, u: F.unit(curBp, md, cw, s.w), mode: md, ref: F.refWidth(s, curBp) };
        }
        function measureItems(i) {
            const s = state.page && state.page.blocks[i], f = field(i);
            if (!f) return [];
            const g = geo();
            return s.cols[0].map((_, j) => {
                const el = elAt(i + '.0.' + j), b = el && boxOf(el, g);
                return b ? [(b.x - f.x0) / f.u, (b.y - f.y0) / f.u, b.w / f.u, b.h / f.u] : null;
            });
        }

        // ---- hit testing -----------------------------------------------------------------------------
        function hit(cx, cy, { alt = false } = {}) {
            const g = geo();
            const w = host.offsetWidth * g.k, h = host.offsetHeight * g.k;
            if (cx < g.left || cy < g.top || cx > g.left + w || cy > g.top + h) return null;
            const stack = shadow.elementsFromPoint(cx, cy);
            const parts = [];
            let slot = '';
            for (const e of stack) {
                const p = e.closest('[data-block]');
                if (p && !parts.includes(p)) parts.push(p);
                if (!slot) slot = (e.closest('[data-slot]') || {}).dataset?.slot || '';
            }
            const depth = p => p.dataset.block.split('.').length;
            const items = parts.filter(p => depth(p) === 3 && B.inFree(state.page, p.dataset.block));
            let part = null, kind = '';
            if (items.length) {
                const open = items.filter(p => !(blockAt(p.dataset.block) || {}).lock);
                part = alt ? items[1] || items[0] : open[0] || null;
                kind = 'item';
            }
            if (!part) {
                part = parts.find(p => depth(p) === 3 && !B.inFree(state.page, p.dataset.block)) || null;
                kind = 'block';
            }
            if (!part) {
                part = parts.find(p => depth(p) === 1) || null;
                kind = 'section';
            }
            if (!part) return { path: '', kind: 'paper', section: -1, el: host };
            const path = part.dataset.block;
            let key;
            for (const e of stack) {
                if (e.closest('[data-block]') !== part) continue;
                const f = e.closest('[data-field]');
                if (f && f.closest('[data-block]') === part) { key = f.dataset.field; break; }
            }
            if (key === undefined && kind !== 'section') {
                const own = [...part.querySelectorAll('[data-field]')].filter(f => f.closest('[data-block]') === part);
                if (own.length === 1) key = own[0].dataset.field;
            }
            const out = { path, kind, section: Number(path.split('.')[0]), el: part };
            if (key !== undefined) out.field = key;
            if (kind === 'section' && slot) out.slot = slot;
            return out;
        }

        // The picture (img or .art) under the pointer that belongs to the block part `path`, with its paper box.
        function pictureAt(cx, cy, path) {
            const g = geo();
            for (const e of shadow.elementsFromPoint(cx, cy)) {
                const im = e.closest('img,.art'), part = im && im.closest('[data-block]');
                if (!im || !part || part.dataset.block !== path) continue;
                const all = Array.from(part.querySelectorAll('img,.art')).filter(n => n.closest('[data-block]') === part);
                return { path, index: Math.max(0, all.indexOf(im)), box: rectOf(im.getBoundingClientRect(), g) };
            }
            return null;
        }
        // Lets the next draw rewrite the children of the open text field (format bar commits).
        function refreshOpen() { if (edit) edit.refresh = true; }

        // ---- keyed morph (C16) -----------------------------------------------------------------------
        function syncClass(a, b) {
            const want = b.getAttribute('class') || '';
            const have = want.split(/\s+/);
            const extra = KEEP.filter(c => a.classList.contains(c) && !have.includes(c));
            const value = (want + ' ' + extra.join(' ')).trim();
            if ((a.getAttribute('class') || '') !== value) {
                if (value) a.setAttribute('class', value); else a.removeAttribute('class');
            }
        }
        function syncAttrs(a, b) {
            const mine = edit && a === edit.field;
            for (const at of Array.from(a.attributes)) {
                if (at.name === 'class' || b.hasAttribute(at.name)) continue;
                if (mine && (at.name === 'contenteditable' || at.name === 'spellcheck')) continue;
                a.removeAttribute(at.name);
            }
            for (const at of Array.from(b.attributes)) {
                if (at.name === 'class') continue;
                if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value);
            }
            syncClass(a, b);
        }
        const keyOf = n => (n.nodeType === 1 && n.getAttribute('data-block')) || '';
        function morph(a, b) {
            if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName) { a.replaceWith(b); return; }
            if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
            syncAttrs(a, b);
            if (edit && a === edit.field) {
                // The open field stays untouched while typing; after a format commit its children follow the model.
                if (!edit.refresh) return;
                edit.refresh = false;
            }
            const pool = new Map();
            for (let c = a.firstChild; c; c = c.nextSibling) { const key = keyOf(c); if (key) pool.set(key, c); }
            let ai = a.firstChild;
            for (const bc of Array.from(b.childNodes)) {
                const key = keyOf(bc);
                const m = key ? pool.get(key) : (ai && !keyOf(ai) && ai.nodeName === bc.nodeName ? ai : null);
                if (m) {
                    if (m !== ai) a.insertBefore(m, ai); else ai = ai.nextSibling;
                    if (key) pool.delete(key);
                    morph(m, bc);
                } else a.insertBefore(bc, ai);
            }
            while (ai) { const next = ai.nextSibling; ai.remove(); ai = next; }
        }
        // <main class="sheet editing" style="page variables"> without sections.
        function shellHTML(p, isEdit) {
            return B.render(Object.assign({}, p, { blocks: [] }), isEdit);
        }

        function highlight() {
            const want = new Set();
            if (!state.preview && state.page) {
                for (const p of paths()) { const el = elAt(p); if (el) want.add(el); }
            }
            for (const el of marked) if (!want.has(el)) el.classList.remove('selected');
            for (const el of want) if (!marked.has(el)) el.classList.add('selected');
            marked.clear();
            for (const el of want) marked.add(el);
            const active = shadow.querySelector('.col.active');
            const slotEl = !state.preview && state.slot ? shadow.querySelector('[data-slot="' + state.slot + '"]') : null;
            if (active && active !== slotEl) active.classList.remove('active');
            if (slotEl) slotEl.classList.add('active');
        }
        function invalidate(i) {
            if (i === undefined) lastHTML = [];
            else invalid.add(Number(i));
        }

        function draw({ scroll = false } = {}) {
            const p = state.page;
            if (!p || disposed) return [];
            drawNo++;
            const isEdit = !state.preview;
            const mode = isEdit ? 'edit' : 'view';
            const focused = shadow.activeElement;
            const changed = [];
            if (mode !== lastMode) {
                lastMode = mode;
                lastHTML = [];
                styleBase.textContent = B.styles + (isEdit ? editing : '');
                lastDesign = null;
            }
            const shell = shellHTML(p, isEdit);
            if (!sheet) {
                sheet = parse(shell);
                shadow.insertBefore(sheet, styleDesign.nextSibling);
                lastShell = shell;
            } else if (shell !== lastShell) {
                syncAttrs(sheet, parse(shell));
                lastShell = shell;
            }
            const design = B.designCSS(p, isEdit);
            if (design !== lastDesign) { styleDesign.textContent = design; lastDesign = design; }
            host.lang = p.lang || '';
            host.style.background = p.blocks.length ? p.paper : '';
            layout();
            const opts = { image: imageURL };
            const html = p.blocks.map((_, i) => B.renderSection(p, i, isEdit, opts));
            html.forEach((markup, i) => {
                const cur = sheet.children[i];
                if (cur && !invalid.has(i) && markup === lastHTML[i] && (!isEdit || cur.dataset.block === String(i))) return;
                const next = parse(markup);
                if (cur) morph(cur, next); else sheet.append(next);
                changed.push(i);
            });
            while (sheet.children.length > html.length) sheet.lastElementChild.remove();
            lastHTML = html;
            invalid.clear();
            if (edit) edit.refresh = false;
            if (edit && !edit.field.isConnected) endEdit(false);
            stage.classList.toggle('is-empty', isEdit && !p.blocks.length);
            highlight();
            if (focused && !focused.isConnected && state.path && isEdit) focus(state.path);
            if (scroll && state.path) reveal(state.path);
            updateWorld();
            sweepBlobs(false);
            emit('draw', { changed });
            return changed;
        }

        // ---- selection helpers, scrolling -------------------------------------------------------------
        function focus(path) {
            const el = elAt(path);
            if (el) el.focus({ preventScroll: true });
        }
        function reveal(path) {
            const el = elAt(path);
            if (!el) return;
            const r = el.getBoundingClientRect(), s = stage.getBoundingClientRect(), m = 24;
            let dy = 0, dx = 0;
            if (r.top < s.top + m) dy = r.top - s.top - m;
            else if (r.bottom > s.bottom - m) dy = Math.min(r.bottom - s.bottom + m, r.top - s.top - m);
            if (r.left < s.left + m) dx = r.left - s.left - m;
            else if (r.right > s.right - m) dx = Math.min(r.right - s.right + m, r.left - s.left - m);
            if (dy) stage.scrollTop += dy;
            if (dx) stage.scrollLeft += dx;
        }
        const sectionEl = i => (sheet && sheet.children[i]) || null;

        // ---- gesture previews ------------------------------------------------------------------------
        function translate(list, dx, dy) {
            for (const path of list) {
                const el = elAt(path);
                if (!el) continue;
                const whole = !String(path).includes('.');
                if (!dx && !dy) {
                    el.style.removeProperty('translate');
                    if (whole) el.classList.remove('is-section');
                } else {
                    el.style.translate = dx + 'px ' + dy + 'px';
                    if (whole) el.classList.add('is-section');
                }
            }
        }
        function rotate(path, deg) {
            const el = elAt(path);
            if (!el) return;
            if (deg == null) el.style.removeProperty('rotate'); else el.style.rotate = deg + 'deg';
        }
        // rect: [x, y, w, h] or {x, y, w, h} in paper px, origin at the top-left corner of the item's section.
        function place(path, rect) {
            const el = elAt(path);
            if (!el) return;
            if (!rect) {
                const old = saved.get(el);
                if (old) {
                    for (const key of ['position', 'left', 'top', 'width', 'height', 'margin', 'zIndex']) el.style[key] = old[key];
                    saved.delete(el);
                }
                return;
            }
            if (!saved.has(el)) {
                const old = {};
                for (const key of ['position', 'left', 'top', 'width', 'height', 'margin', 'zIndex']) old[key] = el.style[key];
                saved.set(el, old);
            }
            const [x, y, w, h] = Array.isArray(rect) ? rect : [rect.x, rect.y, rect.w, rect.h];
            Object.assign(el.style, { position: 'absolute', left: x + 'px', top: y + 'px', width: w + 'px', height: h + 'px', margin: '0' });
        }
        function preview(css) {
            if (css == null || css === '') {
                if (previewStyle) previewStyle.remove();
                previewStyle = null;
                return;
            }
            if (!previewStyle) { previewStyle = document.createElement('style'); previewStyle.dataset.preview = ''; }
            if (previewStyle.textContent !== css) previewStyle.textContent = css;
            shadow.append(previewStyle);
        }
        // A path without a dot (a whole section moved by translate) gets the class is-section automatically.
        function lift(i, on) {
            const el = sectionEl(i);
            if (el) el.classList.toggle('lift', !!on);
        }

        // ---- offscreen measuring ---------------------------------------------------------------------
        const NAMED = {
            hero: { image: ':is(img,.art)', eyebrow: '.eyebrow', title: ':is(h1,h2,h3)', text: 'p', cta: '.cta' },
            split: { image: ':is(img,.art)', title: ':is(h1,h2,h3)', text: 'p', cta: '.cta' },
            banner: { title: ':is(h1,h2,h3)', cta: '.cta' },
            contact: { title: ':is(h1,h2,h3)', text: 'p', cta: '.cta' }
        };
        function entry(el, g, top) {
            const r = el.getBoundingClientRect(), cs = getComputedStyle(el);
            return { rect: [(r.left - g.left) / g.k, (r.top - top) / g.k, r.width / g.k, r.height / g.k],
                fontSize: parseFloat(cs.fontSize) || 0, lineHeight: parseFloat(cs.lineHeight) || 0,
                letterSpacing: parseFloat(cs.letterSpacing) || 0, fontWeight: parseInt(cs.fontWeight, 10) || 400, textAlign: cs.textAlign };
        }
        // Keys per block type: hero image/eyebrow/title/text/cta, split image/title/text/cta, banner title/cta,
        // contact title/text/cta, gallery image/image2/image3, leaf inner/main/body/cta/... (see F.roles).
        // columns and thirds: for every child j of column c the same keys of that child prefixed "c.j:" (for
        // example "0.1:inner", "0.1:main", "0.1:body", "0.1:cta") plus "c.j:part" = rect of the child's .part box.
        function rolesOf(block, section, g, top0, prefix = '') {
            const out = {}, top = top0 == null ? section.getBoundingClientRect().top : top0;
            const put = (key, el) => { if (el && !out[prefix + key]) out[prefix + key] = entry(el, g, top); };
            if (block.cols && block.type !== 'free') {
                section.querySelectorAll(':scope .col').forEach((col, c) => {
                    const kids = block.cols[c] || [];
                    [...col.children].filter(el => el.matches('.part')).forEach((el, j) => {
                        const child = kids[j];
                        if (!child) return;
                        const key = c + '.' + j + ':';
                        Object.assign(out, rolesOf(child, el, g, top, key));
                        out[key + 'part'] = entry(el, g, top);
                    });
                });
                return out;
            }
            const named = NAMED[block.type];
            if (named) for (const key of Object.keys(named)) put(key, section.querySelector(named[key]));
            else if (block.type === 'gallery') {
                const all = section.querySelectorAll(':is(img,.art)');
                ['image', 'image2', 'image3'].forEach((key, n) => put(key, all[n]));
            } else {
                const inner = section.querySelector('.inner');
                put('inner', inner);
                for (const role of F.roles(block.type)) put(role.role, inner && inner.querySelector(role.sel));
                put('cta', inner && inner.querySelector('.cta'));
            }
            return out;
        }
        // Same CSS pipeline as the canvas, in a hidden host. Images without a loaded decode borrow the aspect ratio of
        // the already loaded canvas image, so nothing here waits.
        function measureOffscreen(p, i, widths) {
            const block = p.blocks[i];
            if (!block) return [];
            const mount = document.createElement('div');
            mount.style.cssText = 'position:absolute;left:-99999px;top:0;visibility:hidden;pointer-events:none';
            mount.inert = true;
            (world || stage).append(mount);
            const results = [];
            try {
                const root = mount.attachShadow({ mode: 'open' });
                const css = document.createElement('style');
                css.textContent = B.styles + editing + B.designCSS(p, true);
                root.append(css);
                const main = parse(shellHTML(p, true));
                main.insertAdjacentHTML('beforeend', B.renderSection(p, i, true, { image: imageURL }));
                root.append(main);
                const ratios = new Map();
                for (const im of shadow.querySelectorAll('img')) if (im.naturalWidth) ratios.set(im.getAttribute('src'), im.naturalWidth / im.naturalHeight);
                for (const im of main.querySelectorAll('img')) {
                    const ratio = ratios.get(im.getAttribute('src'));
                    if (!(im.complete && im.naturalWidth) && ratio && getComputedStyle(im).aspectRatio === 'auto') im.style.aspectRatio = String(ratio);
                }
                const section = main.firstElementChild;
                for (const width of widths) {
                    mount.style.width = width + 'px';
                    const r = mount.getBoundingClientRect();
                    const g = { left: r.left, top: r.top, k: r.width / (mount.offsetWidth || 1) || 1 };
                    const box = section.getBoundingClientRect();
                    results.push({ width, h: box.height / g.k, roles: rolesOf(block, section, g) });
                }
            } finally {
                mount.remove();
            }
            return results;
        }

        // Ghosts live in a layer of the shell, not in the paper, so they show from the first pixel of a palette drag.
        let fly = null;
        function layer() {
            if (!fly) {
                fly = document.createElement('div');
                fly.className = 'hpb-fly';
                fly.inert = true;
                fly.setAttribute('aria-hidden', 'true');
                fly.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;z-index:7';
            }
            if (!fly.isConnected) ed.shell.append(fly);
            return fly;
        }
        // ---- ghost: exact preview of blocks that are not on the page yet (C14) --------------------------
        function ghost(blocks, source) {
            const p = source || state.page;
            const sectionish = blocks.some(b => !B.itemTypes.includes(b.type));
            let fake;
            if (sectionish) fake = blocks.map(b => B.clone(b));
            else {
                const rects = blocks.map((b, n) => {
                    const own = b.f && (b.f[curBp] || b.f.d);
                    const d = F.defaults[b.type] || [200, 100];
                    return own ? own.slice() : [0, n * 24 + blocks.slice(0, n).reduce((sum, o) => sum + (F.defaults[o.type] || [0, 100])[1], 0), d[0], d[1]];
                });
                const x0 = Math.min(...rects.map(r => r[0])), y0 = Math.min(...rects.map(r => r[1]));
                const h = Math.max(...rects.map(r => r[1] + r[3])) - y0;
                const items = blocks.map((b, n) => {
                    const it = B.clone(b);
                    const r = [rects[n][0] - x0, rects[n][1] - y0, rects[n][2], rects[n][3]];
                    it.f = { d: r };
                    if (curBp !== 'd') it.f[curBp] = r;
                    return it;
                });
                const section = { type: 'free', pad: 0, align: 'left', radius: 0, w: p.width || 1120, h: { d: Math.max(1, h) }, cols: [items] };
                if (curBp !== 'd') section.h[curBp] = Math.max(1, h);
                fake = [section];
            }
            const page2 = Object.assign({}, p, { blocks: fake });
            const gh = document.createElement('div');
            gh.className = 'ghost-host';
            gh.inert = true;
            gh.setAttribute('aria-hidden', 'true');
            gh.style.cssText = 'position:absolute;left:0;top:0;transform-origin:0 0;pointer-events:none;visibility:hidden';
            gh.style.width = cw + 'px';
            gh.style.opacity = '.92';
            gh.style.filter = 'drop-shadow(0 6px 14px rgba(0,0,0,.28))';
            const root = gh.attachShadow({ mode: 'open' });
            const css = document.createElement('style');
            css.textContent = B.styles + '.sheet{position:relative;background:transparent!important;min-height:0!important}' + B.designCSS(page2, true);
            root.append(css);
            const main = parse(shellHTML(page2, true));
            main.insertAdjacentHTML('beforeend', fake.map((_, i) => B.renderSection(page2, i, true, { image: imageURL })).join(''));
            root.append(main);
            layer().append(gh);
            // Measured untransformed, relative to the ghost host: layout px of the ghost equal paper px.
            const gr = gh.getBoundingClientRect();
            const g = { left: gr.left, top: gr.top, k: gr.width / (gh.offsetWidth || 1) || 1 };
            let box;
            if (sectionish) box = rectOf(main.getBoundingClientRect(), g);
            else {
                const parts = [...main.querySelectorAll('.field > .part')].map(el => rectOf(el.getBoundingClientRect(), g));
                const x0 = Math.min(...parts.map(r => r.x)), y0 = Math.min(...parts.map(r => r.y));
                box = { x: x0, y: y0, w: Math.max(...parts.map(r => r.x + r.w)) - x0, h: Math.max(...parts.map(r => r.y + r.h)) - y0 };
            }
            // Over the dark stage a dark ghost vanishes: it gets a paper coloured backing until its centre is over the paper.
            const back = document.createElement('div');
            back.style.cssText = 'position:absolute;pointer-events:none;border-radius:8px;opacity:0;box-shadow:0 0 0 6px ' + B.cssColor(p.paper || '#ffffff') + ';' +
                'background:' + B.cssColor(p.paper || '#ffffff') + ';left:' + box.x + 'px;top:' + box.y + 'px;width:' + box.w + 'px;height:' + box.h + 'px';
            root.insertBefore(back, main);
            return {
                w: box.w, h: box.h,
                // px, py: paper px of the top-left corner. Screen position and scale come from the live paper rectangle.
                move(px, py) {
                    if (!host.getClientRects().length) { gh.style.visibility = 'hidden'; return; }
                    const pg = geo(), lr = fly.getBoundingClientRect(), kl = lr.width / (fly.offsetWidth || 1) || 1;
                    const x = (pg.left + (px - box.x) * pg.k - lr.left) / kl, y = (pg.top + (py - box.y) * pg.k - lr.top) / kl;
                    gh.style.transform = 'translate(' + x + 'px,' + y + 'px) scale(' + (pg.k / kl) + ')';
                    const mx = px + box.w / 2, my = py + box.h / 2;
                    back.style.opacity = mx < 0 || mx > cw || my < 0 || my > host.offsetHeight ? '1' : '0';
                    gh.style.visibility = 'visible';
                },
                remove() {
                    gh.remove();
                    if (fly && !fly.firstElementChild) fly.remove();
                }
            };
        }

        // ---- inline text editing (A23, A24) ----------------------------------------------------------
        function readText(el) {
            let out = '';
            const walk = n => {
                for (let c = n.firstChild; c; c = c.nextSibling) {
                    if (c.nodeType === 3) out += c.nodeValue;
                    else if (c.nodeName === 'BR') { if (c.nextSibling || c.parentNode !== el) out += '\n'; }
                    else if (c.nodeType === 1) {
                        if ((c.nodeName === 'DIV' || c.nodeName === 'P') && out && !out.endsWith('\n')) out += '\n';
                        walk(c);
                    }
                }
            };
            walk(el);
            return out.replace(/\r/g, '');
        }
        function sync() {
            if (!edit || composing) return;
            const { path, key } = edit, value = readText(edit.field);
            state.editing = { path, key };
            const done = ed.commit(page => {
                const b = (() => { try { return B.locate(page, path).block; } catch (e) { return null; } })();
                if (!b) return;
                if (key.startsWith('link')) { const link = b.links && b.links[Number(key.slice(4))]; if (link) link.label = value; }
                else if (b.items) b.items[Number(key)] = value;
                else B.editText(b, key, value);
            }, { merge: 'field:' + path + ':' + key, mode: 'inline' });
            if (done) edit.changed = true;
            invalid.add(Number(path.split('.')[0]));
        }
        function caretAt(fieldEl, cx, cy) {
            if (cx == null || cy == null || !document.caretPositionFromPoint) return null;
            try {
                const pos = document.caretPositionFromPoint(cx, cy, { shadowRoots: [shadow] });
                if (pos && fieldEl.contains(pos.offsetNode)) return pos;
            } catch (e) { /* option not supported */ }
            return null;
        }
        function startEdit(path, key, { cx, cy, selectAll } = {}) {
            if (state.preview || !state.page || (ed.canEdit && !ed.canEdit())) return false;
            const part = elAt(path);
            if (!part) return false;
            const fields = [...part.querySelectorAll('[data-field]')].filter(f => f.closest('[data-block]') === part);
            const target = key == null ? fields[0] : fields.find(f => f.dataset.field === String(key));
            if (!target) return false;
            if (edit && edit.field === target) return true;
            endEdit(true);
            const pos = selectAll ? null : caretAt(target, cx, cy);
            target.setAttribute('contenteditable', 'plaintext-only');
            if (target.contentEditable !== 'plaintext-only') target.setAttribute('contenteditable', 'true');
            target.setAttribute('spellcheck', 'true');
            edit = { field: target, path, key: target.dataset.field, changed: false };
            state.editing = { path, key: edit.key };
            if (!paths().includes(path) && ed.select) ed.select(path);
            target.focus({ preventScroll: true });
            const sel = document.getSelection();
            const range = document.createRange();
            if (selectAll) range.selectNodeContents(target);
            else if (pos) { range.setStart(pos.offsetNode, pos.offset); range.collapse(true); }
            else { range.selectNodeContents(target); range.collapse(false); }
            sel.removeAllRanges();
            sel.addRange(range);
            emit('editing', { path, key: edit.key, on: true });
            return true;
        }
        function endEdit(commit = true) {
            if (!edit) return;
            const cur = edit;
            if (commit && cur.field.isConnected) { composing = false; sync(); }
            edit = null;
            state.editing = null;
            cur.field.removeAttribute('contenteditable');
            cur.field.removeAttribute('spellcheck');
            if (cur.field === shadow.activeElement) cur.field.blur();
            const section = Number(cur.path.split('.')[0]);
            invalid.add(section);
            emit('editing', { path: cur.path, key: cur.key, on: false });
            if (commit && cur.changed && state.page && (state.page.blocks[section] || {}).type === 'free') {
                if (ed.settle) ed.settle([section]); else emit('settle', { sections: [section] });
            }
        }
        const editingNow = () => (edit ? { path: edit.path, key: edit.key } : null);

        on(shadow, 'input', e => {
            if (!edit || e.target !== edit.field || e.isComposing) return;
            sync();
        });
        on(shadow, 'compositionstart', e => { if (edit && e.target === edit.field) composing = true; });
        on(shadow, 'compositionend', e => {
            if (!edit || e.target !== edit.field) return;
            composing = false;
            queueMicrotask(sync);
        });
        on(shadow, 'paste', e => {
            if (!edit || e.target !== edit.field) return;
            e.preventDefault();
            const text = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
            if (text) document.execCommand('insertText', false, text.replace(/\r\n?/g, '\n'));
        });
        on(shadow, 'drop', e => {
            if (edit && edit.field.contains(e.target) && !(e.dataTransfer && e.dataTransfer.types.includes('Files'))) e.preventDefault();
        });
        on(shadow, 'focusout', e => {
            if (!edit || e.target !== edit.field || !document.hasFocus()) return;
            if (e.relatedTarget && edit.field.contains(e.relatedTarget)) return;
            endEdit(true);
        });
        on(shadow, 'keydown', e => {
            if (state.preview) return;
            if (e.key === 'Tab') { tabbing = true; setTimeout(() => { tabbing = false; }, 0); }
            if (e.key === 'Escape' && edit && edit.field.contains(e.target)) {
                e.preventDefault();
                e.stopPropagation();
                const path = edit.path;
                endEdit(true);
                focus(path);
            }
        });
        on(shadow, 'focusin', e => {
            if (state.preview || !tabbing || !e.target.matches || !e.target.matches('[data-block]')) return;
            const path = e.target.dataset.block;
            if (!paths().includes(path) && ed.select) ed.select(path);
        });
        on(shadow, 'dblclick', e => {
            if (state.preview || (ed.canEdit && !ed.canEdit()) || (edit && edit.field.contains(e.target))) return;
            const h = hit(e.clientX, e.clientY);
            if (!h) return;
            const b = blockAt(h.path);
            if (b && b.group != null && h.kind === 'item' && state.group !== h.section + ':' + b.group) {
                // double-click on a grouped item enters the group and selects just that member
                e.preventDefault();
                if (ed.select) ed.select([h.path], { group: h.section + ':' + b.group, focus: true });
                return;
            }
            if (h.field === undefined) return;
            e.preventDefault();
            startEdit(h.path, h.field, { cx: e.clientX, cy: e.clientY });
        });
        on(shadow, 'click', e => {
            const link = e.target.closest && e.target.closest('a');
            if (state.preview) {
                const href = link && link.getAttribute('href');
                if (link) e.preventDefault();
                if (!href) return;
                if (href.startsWith('#')) { const t = shadow.getElementById(href.slice(1)); if (t) t.scrollIntoView({ block: 'start' }); }
                else if (B.filename.test(href)) { if (ed.openPage) ed.openPage(href); }
                else if (B.validLink(href)) window.open(href, '_blank', 'noopener,noreferrer');
                return;
            }
            if (link || (e.target.closest && e.target.closest('summary'))) e.preventDefault();
            if (edit && edit.field.contains(e.target)) return;
            if (ed.drag && ed.drag.consumeClick && ed.drag.consumeClick()) { e.preventDefault(); e.stopPropagation(); return; }
            if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey || !ed.select) return;
            const h = e.detail ? hit(e.clientX, e.clientY) : null;
            const path = h ? h.path : ((e.target.closest && e.target.closest('[data-block]')) || {}).dataset?.block || '';
            const slot = h && h.slot ? h.slot : '';
            const same = paths().length === 1 && paths()[0] === path && (state.slot || '') === slot;
            if (!same && !(path === '' && !paths().length)) ed.select(path ? [path] : [], { slot });
        });

        function dispose() {
            if (disposed) return;
            disposed = true;
            cancelAnimationFrame(frame);
            resizer.disconnect();
            if (edit) { edit.field.removeAttribute('contenteditable'); edit = null; state.editing = null; }
            if (fly) fly.remove();
            sweepBlobs(true);
            saved.clear();
            marked.clear();
        }
        signal.addEventListener('abort', dispose, { once: true });
        layout();

        return {
            draw, invalidate, highlight, device, zoom, scale: () => scale, paperWidth: () => cw, bp: () => curBp,
            k, toPaper, toOverlay, pictureAt, refreshOpen, sectionBox, field, itemBox, blockBox, measureItems, el: elAt, sectionEl, hit,
            measureOffscreen, preview, lift, translate, place, rotate, ghost, startEdit, endEdit, editing: editingNow,
            imageURL, reveal, focus, settle, dispose
        };
    }

    window.HomepageStudioCanvas = { create };
})();

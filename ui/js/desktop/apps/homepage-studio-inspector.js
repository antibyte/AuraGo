/* Property panels of the Homepage Studio builder. Which sections show up depends on the selection:
   a free section, one or several free items, a block inside columns or a structured section, or the page.
   Controls come from HomepageStudioControls; every change goes through ed.commit (one undo step per action,
   sliders, typing and scrubbing share a merge key). */
(function () {
    'use strict';
    const B = window.HomepageStudioBlocks;
    const esc = B.esc;
    const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));

    const FREE_REJECT = ['inset', 'gap', 'ratio', 'valign', 'stack', 'layout', 'crop', 'shadow', 'tabletPad', 'mobilePad'];
    const HEAD_LED = ['heading', 'quote', 'stat', 'faq', 'feature', 'price', 'contact', 'banner'];
    const VISIBLE = { dtm: 'all', dt: 'noMobile', tm: 'noDesktop', dm: 'noTablet', d: 'desktop', t: 'tablet', m: 'mobile' };
    const DEVICES = { d: ['desktop', 'monitor'], t: ['tablet', 'tablet'], m: ['mobile', 'smartphone'] };
    const DROP = { elevation: 'none', hover: 'none', enter: 'none', filter: 'none', mask: 'none', edgeShape: 'none', menu: 'wrap' };
    const PLAIN = ['divider', 'space', 'image', 'gallery', 'shape', 'icon', 'columns', 'thirds', 'free'];
    const RANGE = { x: [-4000, 5600], y: [0, 12000], w: [1, 6000], h: [1, 6000] };
    const OPEN = new Set(['arrange', 'content', 'typography', 'fill', 'image', 'shape', 'icon', 'nav', 'page', 'colors']);

    function options(values, value) {
        return values.map(([k, title]) => `<option value="${esc(k)}"${String(k) === String(value) ? ' selected' : ''}>${esc(title)}</option>`).join('');
    }

    function formatting({ shell, state, signal, commit, label, button }) {
        const host = shell.querySelector('.hpb-paper');
        const shadow = host.shadowRoot;
        const bar = document.createElement('div');
        bar.className = 'hpb-format';
        bar.hidden = true;
        bar.setAttribute('role','toolbar');
        bar.setAttribute('aria-label', label('typography'));
        bar.innerHTML = ['bold','italic','underline','link','reset'].map((key,i) =>
            button(key, ['<b>B</b>','<i>I</i>','<u>U</u>','↗','↺'][i], key === 'link' ? 'href' : key)
                .replace('data-do=', 'data-mark=')).join('') +
            `<input type="color" data-mark="ink" aria-label="${esc(label('fg'))}">
            <div class="hpb-row" hidden><input type="text" maxlength="64000" placeholder="${esc(label('href'))}" aria-label="${esc(label('href'))}">
            <button type="button" data-mark="apply" aria-label="${esc(label('create'))}">✓</button></div>`;
        shell.append(bar);
        const link = bar.querySelector('[type=text]');
        let selection = null;
        function hide() {
            bar.hidden = link.parentNode.hidden = true;
            selection = null;
        }
        function position(rect) {
            const bounds = shell.getBoundingClientRect();
            const scale = bounds.width / shell.offsetWidth || 1;
            const x = (rect.left + rect.width / 2 - bounds.left) / scale - bar.offsetWidth / 2;
            const y = (rect.top - bounds.top) / scale - bar.offsetHeight - 8;
            bar.style.left = Math.max(4, Math.min(x, shell.clientWidth - bar.offsetWidth - 4)) + 'px';
            bar.style.top = Math.max(2, y < 0 ? (rect.bottom - bounds.top) / scale + 6 : y) + 'px';
        }
        function read() {
            if (state.preview || !state.page || signal.aborted || shell.classList.contains('is-busy')) return hide();
            if (bar.contains(document.activeElement)) return;
            const field = shadow.activeElement;
            const key = field?.dataset.field;
            if (!B.markFields.includes(key)) return hide();
            const selectionScope = shadow.getSelection?.() || document.getSelection();
            const range = document.getSelection()?.getComposedRanges?.({ shadowRoots: [shadow] })[0] ||
                (selectionScope?.rangeCount ? selectionScope.getRangeAt(0) : null);
            if (!range || range.collapsed || !field.contains(range.startContainer) || !field.contains(range.endContainer)) return hide();
            const r = document.createRange();
            r.selectNodeContents(field);
            r.setEnd(range.startContainer, range.startOffset);
            const start = r.toString().length;
            r.setEnd(range.endContainer, range.endOffset);
            const end = r.toString().length;
            r.setStart(range.startContainer, range.startOffset);
            const path = field.closest('[data-block]').dataset.block;
            const b = B.locate(state.page, path).block;
            if (b[key].slice(start,end) !== r.toString() || end <= start) return hide();
            const rect = r.getBoundingClientRect();
            selection = { b, key, start, end, path, rect };
            const run = b.marks?.[key]?.find(([a,z]) => a <= start && end <= z);
            for (const [i, tool] of ['bold','italic','underline'].entries()) {
                bar.querySelector('[data-mark=' + tool + ']').setAttribute('aria-pressed',String(!!(run?.[2] & 1 << i)));
            }
            link.value = run?.[3] || '';
            link.removeAttribute('aria-invalid');
            link.parentNode.hidden = true;
            bar.querySelector('[type=color]').value = run?.[4] || state.page.accent;
            bar.hidden = false;
            position(rect);
        }
        function restore({ path, key, start, end }) {
            const field = shadow.querySelector(`[data-block="${path}"] [data-field="${key}"]`);
            if (!field) return hide();
            field.focus({ preventScroll: true });
            const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
            const r = document.createRange();
            let node, offset = 0;
            while ((node = walker.nextNode())) {
                if (offset <= start && start < offset + node.length) r.setStart(node, start - offset);
                if (end <= offset + node.length) { r.setEnd(node, end - offset); break; }
                offset += node.length;
            }
            const sel = document.getSelection();
            sel.removeAllRanges();
            sel.addRange(r);
            read();
        }
        function apply(tool, value) {
            if (!selection || state.preview || state.path !== selection.path) return hide();
            if (tool === 'link') {
                link.parentNode.hidden = false;
                position(selection.rect);
                link.focus();
                return;
            }
            if (tool === 'apply') {
                tool = 'link';
                value = link.value.trim();
                if (!B.validLink(value)) {
                    link.setAttribute('aria-invalid', 'true');
                    link.focus();
                    return;
                }
            }
            const current = selection;
            const { b, key, start, end, path } = current;
            if (b !== B.locate(state.page,path).block) return hide();
            commit(() => B.mark(b, key, start, end, tool, value), { mode: 'format' });
            restore(current);
        }
        document.addEventListener('selectionchange', read, { signal });
        shell.querySelector('.hpb-stage').addEventListener('scroll', hide, { signal });
        shell.addEventListener('pointerdown', e => { if (!bar.contains(e.target) && e.target !== host) hide(); }, { signal });
        bar.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
        bar.addEventListener('click', e => {
            const tool = e.target.closest('button')?.dataset.mark;
            if (tool) apply(tool);
        });
        bar.addEventListener('change', e => { if (e.target.type === 'color') apply('ink', e.target.value); });
        link.addEventListener('keydown', e => {
            if (e.key === 'Enter') { e.preventDefault(); apply('apply'); }
            if (e.key === 'Escape') { e.stopPropagation(); hide(); }
        });
        shadow.addEventListener('keydown', e => {
            if (!(e.metaKey || e.ctrlKey) || e.isComposing) return;
            const tool = { b:'bold', i:'italic', u:'underline', k:'link' }[e.key.toLowerCase()];
            if (!tool) return;
            read();
            if (selection) { e.preventDefault(); e.stopPropagation(); apply(tool); }
        }, { signal });
        return hide;
    }

    // The property panels of the selection (or the page) and their edit handlers.
    function create(ed) {
        const { state, label, signal, commit, button, q, names } = ed;
        const { F, St, Ic } = ed;
        const C = window.HomepageStudioControls; // loaded after this file, read when the editor opens
        const pane = q('.hpb-props');
        const L = key => label(key);
        const hideFormat = formatting({ shell: ed.shell, state, signal, commit, label, button });
        const selected = () => state.path ? ed.block(state.path) : null;
        const numeric = new Set([...Object.keys(B.limits), ...Object.keys(St.limits), 'font']);
        const newKeys = new Set([...Object.keys(St.limits), ...Object.keys(St.choices), ...St.bools, ...St.colors, 'font']);
        const openState = new Map();
        let timer = 0, iconQuery = '', ctl = null;

        // ---- the selection
        const whereOf = path => !path.includes('.') ? 'section' : B.inFree(state.page, path) ? 'item' : 'column';
        function allows(b, where, key) {
            if (newKeys.has(key)) return St.allowed(b.type, where).has(key);
            if (b.type === 'free') return key === 'visible';
            return !(where === 'item' && FREE_REJECT.includes(key));
        }
        function target() {
            const paths = state.paths.filter(p => ed.block(p));
            const bs = paths.map(p => ed.block(p)), where = paths.map(whereOf);
            return {
                paths, bs, where, b: bs.at(-1), many: bs.length > 1,
                read(fn) { const v = bs.map(fn); return { value: v[0], mixed: v.some(x => x !== v[0]) }; },
                can: key => bs.every((b, i) => allows(b, where[i], key)),
                all: test => bs.every((b, i) => test(b, where[i]))
            };
        }
        const textual = (b, where) => where === 'item' ? F.roles(b.type).some(r => r.role === 'main') : !PLAIN.includes(b.type);
        const designOf = (b, key) => b.design?.[key];

        // ---- markup helpers
        const limit = (b, key) => key === 'menuLabel' ? B.textLimits.menuLabel : key === 'label' && b?.type === 'icon' ? B.textLimits.iconLabel : B.textLimits.text;
        const row = (...cells) => `<div class="hpi-r2">${cells.join('')}</div>`;
        function text(key, value, kind = 'text', title = key) {
            const max = limit(selected(), key);
            const attrs = `data-key="${esc(key)}" data-fid="k:${esc(key)}"`;
            const control = kind === 'textarea' ? `<textarea ${attrs} rows="3" maxlength="${max}">${esc(value)}</textarea>`
                : `<input type="text" ${attrs} maxlength="${max}" value="${esc(value)}">`;
            return `<label class="hpi-f"><span class="hpi-t">${esc(L(title))}</span>${control}</label>`;
        }
        // Slider of a design key (d:) or block key (k:). required keys have no automatic state.
        function slide(t, id, title, range, initial, o = {}) {
            const key = id.slice(2), design = id[0] === 'd';
            const v = t.read(b => design ? designOf(b, key) : b[key]);
            return C.slider(id, v.mixed ? null : (v.value ?? null), {
                title: L(title), range, initial, unit: o.unit ?? 'px', reset: o.required ? '' : L('reset'),
                auto: v.mixed ? L('mixed') : o.guess ? L('autoShort') : String(initial), attrs: `data-${design ? 'design' : 'key'}="${key}"`
            });
        }
        function choose(t, id, title, choices, fallback) {
            const key = id.slice(2), design = id[0] === 'd';
            const v = t.read(b => (design ? designOf(b, key) : b[key]) ?? fallback);
            return C.select(id, choices, v.value, { title: L(title), mixed: v.mixed ? L('mixed') : '', attrs: `data-${design ? 'design' : 'key'}="${key}"` });
        }
        function colour(t, id, title, fallback) {
            const key = id.slice(2), design = id[0] === 'd', p = state.page;
            const v = t.read(b => (design ? designOf(b, key) : b[key]) || '');
            return C.field(title, C.colour(id, v.mixed ? '' : v.value, {
                page: p, title, tokens: true, optional: true, fallback, none: v.mixed ? L('mixed') : L('auto'),
                names: { paper: L('bg'), ink: L('fg'), accent: L('accent') }
            }));
        }
        const flag = (t, id, title) => {
            const key = id.slice(2), v = t.read(b => !!designOf(b, key));
            return C.check(id, !v.mixed && v.value, { title: L(title) });
        };

        // ---- Arrange
        function rectsOf(P) {
            const s = state.page.blocks[P], fr = F.frames(s, ed.bp()).rects, live = ed.live?.(P);
            return fr.map((r, j) => r && live?.[j] ? live[j].map(Math.round) : r);
        }
        function arrangeBody(t) {
            const P = Number(t.paths[0].split('.')[0]), section = state.page.blocks[P], bp = ed.bp();
            const rects = rectsOf(P), live = t.paths.map(p => rects[Number(p.split('.')[2])]).filter(Boolean);
            const auto = bp !== 'd' && F.mode(section, bp) === 'auto';
            const dis = !live.length || t.all(b => b.lock || b.bleed === 'all');
            const num = (axis, pre, title, i) => {
                const v = live.map(r => r[i]);
                return C.number('geo:' + axis, v[0], { pre, title: L(title), min: RANGE[axis][0], max: RANGE[axis][1], mixed: v.some(x => x !== v[0]),
                    base: v[0], placeholder: L('mixed'), inherited: auto, disabled: dis });
            };
            const rot = t.read(b => b.rot || 0);
            const aligns = [['left', 'align-left', 'alignLeft'], ['hcenter', 'align-center-h', 'alignCenter'], ['right', 'align-right', 'alignRight'],
                ['top', 'align-top', 'alignTop'], ['vmiddle', 'align-center-v', 'alignMiddle'], ['bottom', 'align-bottom', 'alignBottom']]
                .map(([v, icon, key]) => ({ v, icon, title: L(key) }));
            const distribute = [['x', 'distribute-h', 'distributeH'], ['y', 'distribute-v', 'distributeV']]
                .map(([v, icon, key]) => ({ v, icon, title: L(key), disabled: t.bs.length < 3 }));
            const order = [['front', 'bring-to-front', 'bringToFront'], ['forward', 'arrow-up', 'bringForward'],
                ['backward', 'arrow-down', 'sendBackward'], ['back', 'send-to-back', 'sendToBack']].map(([v, icon, key]) => ({ v, icon, title: L(key) }));
            const locked = t.all(b => b.lock), grouped = t.all(b => b.group != null);
            let out = '';
            if (bp !== 'd') {
                out += `<div class="hpi-dev"><span class="hpi-badge${auto ? ' is-auto' : ''}">${Ic.svg(DEVICES[bp][1], { size: 13, stroke: 1.7 })}${esc(L(DEVICES[bp][0]))}${auto ? ' · ' + esc(L('inherited')) : ''}</span>` +
                    (auto ? '' : `<button type="button" class="hpi-link-btn" data-act="auto">${esc(L('backToAuto'))}</button>`) + '</div>';
            }
            out += `<div class="hpi-g4">${num('x', 'X', 'posX', 0)}${num('y', 'Y', 'posY', 1)}${num('w', 'W', 'sizeW', 2)}${num('h', 'H', 'sizeH', 3)}</div>` +
                row(C.number('geo:rot', rot.value, { pre: '°', title: L('rotation'), min: -180, max: 180, mixed: rot.mixed, base: rot.value, placeholder: L('mixed'), disabled: t.all(b => b.lock) }),
                    `<div class="hpi-seg hpi-seg-tog">${C.toggle('a:lock', locked, { icon: locked ? 'lock' : 'lock-open', title: L(locked ? 'unlock' : 'lock') })}` +
                    `${C.toggle('a:group', grouped, { icon: 'group', title: L(grouped ? 'ungroup' : 'group'), disabled: t.bs.length < 2 && !grouped })}</div>`) +
                `<div class="hpi-r62">${C.segmented('a:align', aligns, null, { title: L('align') })}${C.segmented('a:distribute', distribute, null, { title: L('distributeH') })}</div>` +
                C.segmented('a:order', order, null, { title: L('order') });
            if (t.all(b => ['shape', 'image'].includes(b.type))) {
                const v = t.read(b => b.bleed || '');
                out += C.field(L('bleed'), C.segmented('a:bleed', [{ v: '', text: L('bleedOff') }, { v: 'x', text: L('bleedWidth') }, { v: 'all', text: L('bleedFull') }],
                    v.mixed ? null : v.value, { title: L('bleed') }));
            }
            return out;
        }
        function heightBody(t) {
            const s = t.b, bp = ed.bp(), auto = bp !== 'd' && F.mode(s, bp) === 'auto';
            const height = s.h?.[bp] ?? F.frames(s, bp).height;
            let out = '';
            if (bp !== 'd') {
                out += `<div class="hpi-dev"><span class="hpi-badge${auto ? ' is-auto' : ''}">${Ic.svg(DEVICES[bp][1], { size: 13, stroke: 1.7 })}${esc(L(DEVICES[bp][0]))}${auto ? ' · ' + esc(L('inherited')) : ''}</span>` +
                    (auto ? '' : `<button type="button" class="hpi-link-btn" data-act="auto">${esc(L('backToAuto'))}</button>`) + '</div>';
            }
            return out + row(C.number('s:h', height, { pre: 'H', title: L('sectionHeight'), min: 40, max: 6000, inherited: auto, disabled: auto && !s.cols[0].length }), '');
        }

        // ---- Content
        function contentBody(t) {
            if (t.many) return '';
            const b = t.b, p = state.page;
            let out = '';
            if (b.cols && b.type !== 'free') {
                out += `<div class="hpi-cols">` + b.cols.map((_, i) => {
                    const path = B.keyOf(state.path, i);
                    return `<button type="button" data-column="${path}" aria-pressed="${state.slot === path}">+ ${i + 1}</button>`;
                }).join('') + `</div><small class="hpi-hint">${esc(L('columnHint'))}</small>`;
            }
            for (const key of ['eyebrow', 'title', 'value', 'text', 'by', 'caption']) {
                if (key in b) out += text(key, b[key], key === 'text' ? 'textarea' : 'text');
            }
            if ('href' in b) {
                const blocks = p.blocks.flatMap(block => [block, ...(block.cols?.flat() || [])]);
                const anchors = blocks.filter(block => block.anchor && B.safeAnchor(block.anchor)).map(block => ['#' + block.anchor, '#' + block.anchor]);
                const links = options([['', L('linkTo')], ...names().map(n => [n, n]), ...anchors], '');
                const link = (entry, i = '') => `<div class="hpi-link">` + text('label' + i, entry.label, 'text', 'label') + text('href' + i, entry.href, 'text', 'href') +
                    `<div class="hpi-pick"><select data-link="${i}" data-fid="link:${i}" aria-label="${esc(L('linkTo'))}">${links}</select>` +
                    (i !== '' ? button('unlink' + i, 'x', 'delete') : '') + '</div></div>';
                if (b.links) out += b.links.map(link).join('');
                out += link(b);
                if (b.links?.length < 8) out += button('addLink', 'plus', 'href', true);
            }
            if (b.items) out += text('items', b.items.join('\n'), 'textarea');
            return out;
        }
        function shapeBody(t) {
            const v = t.read(b => b.kind);
            const kinds = B.shapeKinds.map(k => ({ v: k, title: L('shape_' + k),
                html: `<span class="hpi-shape${k === 'line' ? ' is-line' : ''}" style="${esc(St.shapeCSS(k))}"></span>` }));
            return C.segmented('k:kind', kinds, v.mixed ? null : v.value, { title: L('shape') });
        }
        function iconBody(t) {
            const b = t.b, query = iconQuery.trim().toLowerCase();
            return `<input type="search" class="hpi-search" data-isearch data-fid="isearch" placeholder="${esc(L('search'))}" aria-label="${esc(L('icon'))}" value="${esc(iconQuery)}">` +
                `<div class="hpi-icons" role="group" aria-label="${esc(L('icon'))}">` + Ic.ids.map(id =>
                    `<button type="button" data-seg="k:icon" data-value="${id}" data-fid="icon:${id}" aria-pressed="${String(id === b.icon)}" title="${id.replaceAll('-', ' ')}" aria-label="${esc(L('icon'))}: ${id.replaceAll('-', ' ')}"` +
                    `${query && !id.includes(query) ? ' hidden' : ''}>${Ic.svg(id, { size: 18, stroke: 1.7 })}</button>`).join('') + '</div>';
        }
        function navBody(t) {
            const b = t.b, burger = designOf(b, 'menu') === 'burger';
            return C.check('d:sticky', !!designOf(b, 'sticky'), { title: L('stickyNav') }) +
                C.field(L('phoneMenu'), C.segmented('d:menu', [{ v: 'wrap', text: L('menuWrap') }, { v: 'burger', text: L('menuBurger') }], designOf(b, 'menu') || 'wrap', { title: L('phoneMenu') })) +
                (burger ? text('menuLabel', b.menuLabel || '', 'text', 'menuLabel') : '');
        }

        // ---- Typography
        function typographyBody(t) {
            const p = state.page, bp = ed.bp(), items = t.where[0] === 'item';
            const textBlocks = t.all((b, w) => textual(b, w));
            if (!textBlocks && !(!t.many && t.b.type === 'free')) return '';
            let out = '';
            if (t.can('font')) {
                const v = t.read(b => designOf(b, 'font') ?? '');
                out += C.select('d:font', [['', L('auto')], ...B.fonts.map((f, i) => [i, f.split(',')[0]])], v.value, { title: L('font'), mixed: v.mixed ? L('mixed') : '' });
            }
            const weight = t.can('weight') && C.select('d:weight', [['', L('auto')], ...[300, 400, 500, 600, 700, 800, 900].map(w => [w, String(w)])],
                t.read(b => designOf(b, 'weight') ?? '').value, { title: L('weight'), bare: true, mixed: t.read(b => designOf(b, 'weight')).mixed ? L('mixed') : '' });
            let size = '';
            if (textBlocks && items) {
                const sizes = t.bs.map(b => F.fontSize(b, bp, 'main'));
                const key = bp === 't' ? 'tabletSize' : 'mobileSize';
                size = C.number('geo:size', sizes[0], { preIcon: 'type', title: L('size'), min: bp === 'm' ? 12 : 10, max: 144, mixed: sizes.some(x => x !== sizes[0]),
                    base: sizes[0], placeholder: L('mixed'), inherited: bp !== 'd' && !t.all(b => designOf(b, key)) });
            }
            if (!size && !textBlocks && t.can('caps')) size = `<div class="hpi-seg hpi-seg-tog">${C.toggle('d:caps', !!designOf(t.b, 'caps'), { text: 'AA', title: L('caps') })}</div>`;
            if (weight || size) out += row(weight || '', size || '');
            if (textBlocks) {
                const aligns = [['left', 'text-align-start'], ['center', 'text-align-center'], ['right', 'text-align-end']];
                if (t.all(b => b.type === 'banner')) aligns.push(['spread', 'move-horizontal']);
                const v = t.read(b => b.type === 'banner' && !b.stacked && b.align === 'left' ? 'spread' : b.align);
                const toggles = [['k:bold', 'bold', 'bold', t.read(b => !!b.bold)], ['k:italic', 'italic', 'italic', t.read(b => !!b.italic)]];
                const caps = t.can('caps') ? t.read(b => !!designOf(b, 'caps')) : null;
                out += `<div class="hpi-r62">` + C.segmented('k:align', aligns.map(([k, icon]) => ({ v: k, icon, title: L(k), attrs: `data-align="${k}"` })), v.mixed ? null : v.value, { title: L('align') }) +
                    `<div class="hpi-seg hpi-seg-tog">${toggles.map(([id, icon, key, r]) => C.toggle(id, !r.mixed && r.value, { icon, title: L(key) })).join('')}` +
                    (caps ? C.toggle('d:caps', !caps.mixed && caps.value, { text: 'AA', title: L('caps') }) : '') + '</div></div>';
                out += colour(t, 'k:fg', L('fg'), t.b.accent ? B.accentInk(p) : p.ink);
                if (!t.many) {
                    const b = t.b, heading = B.heading(b), where = t.where[0];
                    if (heading) out += choose(t, 'd:heading', 'heading', B.choices.heading.map(h => [h, h.toUpperCase()]), heading);
                    if (where !== 'item') {
                        const size0 = designOf(b, 'headingSize') ?? (heading === 'h1' ? 66 : heading === 'h2' ? 44 : 30);
                        out += heading ? slide(t, 'd:headingSize', 'headingSize', B.limits.headingSize, size0) : slide(t, 'k:size', 'size', [10, 112], 17);
                    }
                    out += slide(t, 'd:lineHeight', 'lineHeight', B.limits.lineHeight, heading ? 104 : 160, { unit: '%' }) + slide(t, 'd:tracking', 'tracking', B.limits.tracking, designOf(b, 'trackEm') != null ? Math.round(designOf(b, 'trackEm') * (b.size || 17) / 100) : 0);
                    if ('href' in b && !['nav', 'footer'].includes(b.type) && t.can('cta')) {
                        const names = { outline: L('outlineStyle'), plain: L('text') };
                        out += choose(t, 'd:cta', 'button', B.choices.cta.map(v => [v, names[v] || L(v)]), 'solid');
                    }
                }
            }
            return out;
        }

        // ---- Fill
        function fillBody(t) {
            const p = state.page;
            let out = '';
            const bgOk = t.all(b => !['divider', 'icon', 'space'].includes(b.type));
            if (bgOk) {
                const shape = t.all(b => b.type === 'shape');
                out += colour(t, 'k:bg', L(shape ? 'fill' : 'bg'), t.b.accent ? p.accent : t.b.type === 'shape' ? p.accent : p.paper);
            }
            if (t.all(b => ['divider', 'icon', 'columns', 'thirds', 'free'].includes(b.type))) out += colour(t, 'k:fg', L(['divider', 'icon'].includes(t.b.type) ? 'color' : 'fg'), p.ink);
            if (t.can('fill2')) {
                const v = t.read(b => designOf(b, 'fill2') || '');
                out += C.check('d:grad', !!v.value && !v.mixed, { title: L('gradient') });
                if (v.value && !v.mixed) {
                    out += colour(t, 'd:fill2', L('gradientTo'), p.accent) + slide(t, 'd:angle', 'angle', St.limits.angle, 135, { unit: '°' });
                }
            }
            if (t.can('glass')) out += flag(t, 'd:glass', 'glass');
            if (t.can('opacity')) out += slide(t, 'd:opacity', 'opacity', St.limits.opacity, 100, { unit: '%' });
            return out;
        }

        // ---- Image
        function imageBody(t) {
            let out = '';
            if (!t.many) {
                const b = t.b, canvas = ed.canvas;
                for (const suffix of ['', '2', '3']) {
                    if (!('src' + suffix in b)) continue;
                    const src = b['src' + suffix], url = src && canvas?.imageURL ? canvas.imageURL(src) : '';
                    const number = b.type === 'gallery' ? ' ' + (suffix || '1') : '';
                    out += `<div class="hpi-photo"><div class="hpi-thumb${src ? '' : ' is-blank'}"${url ? ` style="background-image:url(&quot;${esc(url)}&quot;)"` : ''}>${src ? '' : Ic.svg('image', { size: 20 })}</div>` +
                        `<div class="hpi-photo-actions"><button type="button" class="hpi-wide" data-act="pick:${suffix}" data-fid="pick:${suffix}">${Ic.svg('image', { size: 15 })}<span>${esc(L('chooseImage') + number)}</span></button>` +
                        `<label class="hpi-btn" title="${esc(L('upload'))}" aria-label="${esc(L('upload'))}">${Ic.svg('upload', { size: 15 })}<input type="file" hidden data-image="${suffix}" data-vd-picker="homepage-studio" data-vd-picker-title="${esc(L('upload'))}" data-vd-picker-path="Pictures" accept="image/jpeg,image/png,image/webp"></label>` +
                        `<button type="button" data-ai="${suffix}" title="${esc(L('ai'))}" aria-label="${esc(L('ai'))}"${ed.media?.ready() ? '' : ' hidden'}>${Ic.svg('sparkles', { size: 15 })}</button>` +
                        (src ? button('clear' + suffix, 'x', 'delete') : '') + '</div>' +
                        (src ? text('alt' + suffix, b['alt' + suffix], 'text', 'alt') : '') + '</div>';
                }
                if (b.type === 'image' && !b.src) out += artRow(b);
                const first = b.src || b.src2 || b.src3 || '';
                // The focal point moves a photo; the built-in artwork ignores it.
                if (first) {
                    const fx = designOf(b, 'focalX') ?? 50, fy = designOf(b, 'focal') ?? 50;
                    out += C.field(L('focalPoint'), C.pad('pad', fx, fy, { title: L('focalPoint'), image: canvas?.imageURL ? canvas.imageURL(first) : '' }) +
                        (ed.media?.focal && b.src ? `<button type="button" class="hpi-link-btn" data-act="focal">${esc(L('focalOnCanvas'))}</button>` : '')) +
                        slide(t, 'd:focalX', 'focalX', B.limits.focalX, 50, { unit: '%' }) + slide(t, 'd:focal', 'focal', B.limits.focal, 50, { unit: '%' });
                }
                if (['hero', 'split'].includes(b.type) && t.can('layout')) {
                    out += choose(t, 'd:layout', 'layout', B.choices.layout.map(v => [v, L(v === 'normal' ? 'auto' : v)]), 'normal');
                    if (designOf(b, 'layout') === 'cover') out += slide(t, 'd:shade', 'shade', B.limits.shade, 45, { unit: '%' });
                }
                if (t.can('crop')) {
                    const names = { square: '1 ∶ 1', portrait: '4 ∶ 5', wide: '16 ∶ 9', landscape: '3 ∶ 2', auto: L('auto') };
                    out += choose(t, 'd:crop', 'crop', B.choices.crop.map(v => [v, names[v]]), 'auto');
                }
            }
            if (t.can('filter')) {
                const names = { none: L('none'), gray: L('filterGray'), sepia: L('filterSepia'), warm: L('filterWarm'), contrast: L('filterContrast'), soft: L('filterSoft') };
                out += choose(t, 'd:filter', 'filter', St.choices.filter.map(v => [v, names[v]]), 'none');
            }
            if (t.can('mask')) {
                const v = t.read(b => designOf(b, 'mask') ?? 'none');
                const shapes = { none: '', circle: 'border-radius:50%', arch: 'border-radius:999px 999px 0 0', blob: 'border-radius:42% 58% 55% 45%', hexagon: 'clip-path:polygon(25% 3.4%,75% 3.4%,100% 50%,75% 96.6%,25% 96.6%,0 50%)' };
                out += C.field(L('mask'), C.segmented('d:mask', St.choices.mask.map(m => ({ v: m, title: L(m === 'none' ? 'none' : 'mask_' + m),
                    html: `<span class="hpi-shape${m === 'none' ? ' is-none' : ''}" style="${shapes[m]}"></span>` })), v.mixed ? null : v.value, { title: L('mask') }));
            }
            return out;
        }

        // Built-in pictures of an empty image place (key art 1 to 6), drawn with the renderer's own scene rules.
        function artRow(b) {
            const cur = b.art || 1;
            return C.field(L('artwork'), `<div class="hpi-arts" role="group" aria-label="${esc(L('artwork'))}">` + [1, 2, 3, 4, 5, 6].map(k =>
                `<button type="button" data-seg="k:art" data-value="${k}" data-fid="art:${k}" aria-pressed="${String(k === cur)}" aria-label="${esc(L('artwork'))} ${k}"><span data-art="${k}"></span></button>`).join('') + '</div>');
        }
        function paintArt() {
            for (const host of pane.querySelectorAll('[data-art]')) {
                const k = Number(host.dataset.art);
                const css = B.designCSS({ blocks: [{ type: 'image', art: k }] }, true);
                (host.shadowRoot || host.attachShadow({ mode: 'open' })).innerHTML = `<style>${B.styles}${css}:host{display:block;width:100%;height:100%}.art{aspect-ratio:auto;width:100%;height:100%}</style><div class="art v1${k > 1 ? ' s' + k : ''}"><span></span></div>`;
            }
        }

        // ---- Border and effects
        function effectsBody(t) {
            let out = '';
            if (t.can('elevation')) {
                const v = t.read(b => designOf(b, 'elevation') ?? 'none');
                out += C.field(L('elevation'), C.segmented('d:elevation', St.choices.elevation.map(k => ({ v: k, text: L(k) })), v.mixed ? null : v.value, { title: L('elevation') }));
            }
            if (!t.many && designOf(t.b, 'shadow')) out += C.check('d:shadow', true, { title: L('shadow') });
            if (t.can('border') && t.all(b => !['shape', 'icon', 'divider', 'space', 'free'].includes(b.type))) {
                out += slide(t, 'd:border', 'border', B.limits.border, 0);
                if (t.all(b => designOf(b, 'border'))) out += colour(t, 'd:edge', L('edge'), t.b.fg || state.page.ink);
            }
            if (t.all(b => !['divider', 'space', 'icon'].includes(b.type) && !(b.type === 'shape' && b.kind !== 'rect'))) out += slide(t, 'k:radius', 'radius', [0, 80], 0, { required: true });
            if (t.can('hover')) {
                const names = { none: L('none'), lift: L('hoverLift'), grow: L('hoverGrow'), glow: L('hoverGlow'), dim: L('hoverDim') };
                out += choose(t, 'd:hover', 'hover', St.choices.hover.map(v => [v, names[v]]), 'none');
            }
            if (t.can('enter')) {
                const names = { none: L('none'), fade: L('enterFade'), up: L('enterUp'), left: L('enterLeft'), right: L('enterRight'), zoom: L('enterZoom') };
                out += choose(t, 'd:enter', 'enter', St.choices.enter.map(v => [v, names[v]]), 'none');
            }
            if (t.can('edgeShape')) {
                const v = t.read(b => designOf(b, 'edgeShape') ?? 'none');
                const names = { none: L('none'), slant: L('edgeSlant'), curve: L('edgeCurve'), wave: L('edgeWave') };
                out += C.field(L('edgeShape'), C.segmented('d:edgeShape', St.choices.edgeShape.map(k => ({ v: k, text: names[k] })), v.mixed ? null : v.value, { title: L('edgeShape') }));
            }
            return out;
        }

        // ---- Spacing
        function spacingBody(t) {
            const b = t.b, split = ['hero', 'split'].includes(b.type);
            let out = '';
            if (t.all(x => !['free', 'shape', 'icon'].includes(x.type))) out += slide(t, 'k:pad', 'pad', [0, 160], 0, { required: true });
            if (t.many || t.where[0] === 'item') return out;
            if (t.can('inset') && !['shape', 'icon', 'divider', 'space', 'free'].includes(b.type)) out += slide(t, 'd:inset', 'inset', B.limits.inset, 24);
            if (t.can('gap') && (b.cols || split || b.type === 'gallery' || 'href' in b && !['nav', 'footer', 'button'].includes(b.type))) out += slide(t, 'd:gap', 'gap', B.limits.gap, 20);
            if (t.can('ratio') && (b.type === 'columns' || split)) out += slide(t, 'd:ratio', 'ratio', B.limits.ratio, 50, { unit: '%' });
            if (b.cols && t.can('valign') && b.type !== 'free') {
                out += choose(t, 'd:valign', 'valign', B.choices.valign.map(v => [v, L(v === 'middle' ? 'center' : v)]), 'top');
            }
            if (t.can('minH')) out += slide(t, 'd:minH', 'minHeight', St.limits.minH, 0);
            return out;
        }

        // ---- Responsive
        function responsiveBody(t) {
            const bp = ed.bp();
            const vis = F.BPS.map(k => {
                const on = t.all(b => F.visibleAt(b, k));
                return C.toggle('v:' + k, on, { icon: DEVICES[k][1], title: L(DEVICES[k][0]), disabled: false });
            }).join('');
            let out = C.field(L('visibleOn'), `<div class="hpi-seg hpi-seg-tog" style="--n:3">${vis}</div>`);
            if (t.many || t.where[0] === 'item') return out;
            const b = t.b, size = designOf(b, 'headingSize') ?? (B.heading(b) === 'h1' ? 66 : B.heading(b) === 'h2' ? 44 : 30);
            const type = textual(b, t.where[0]);
            if (t.can('stack') && (b.cols || ['hero', 'split'].includes(b.type))) {
                out += choose(t, 'd:stack', 'stack', B.choices.stack.map(v => [v, v === 'normal' ? L('auto') : L(v === 'reverse' ? 'reverseStack' : v)]), 'normal');
            }
            for (const device of ['tablet', 'mobile']) {
                if (!t.can(device + 'Pad') && !type) continue;
                out += `<h4>${esc(L(device))}</h4>`;
                if (t.can(device + 'Pad')) out += slide(t, 'd:' + device + 'Pad', 'pad', B.limits[device + 'Pad'], Math.min(38, b.pad), { guess: true });
                if (type) out += slide(t, 'd:' + device + 'Size', B.heading(b) ? 'headingSize' : 'size', B.limits[device + 'Size'], Math.min(B.heading(b) ? size : b.size || 17, device === 'mobile' ? 38 : 54), { guess: true });
            }
            return out;
        }

        // ---- Page
        function pageBody() {
            const p = state.page, fonts = B.fonts.map((f, i) => [i, f.split(',')[0]]);
            const langs = new Set([p.lang, ...'cs da de el en es fr hi it ja nl no pl pt sv zh'.split(' ')]);
            const names = new Intl.DisplayNames([document.documentElement.lang || 'en'], { type: 'language' });
            const pal = B.palettes.map(([bg, fg, tone], i) => `<button type="button" data-palette="${i}" aria-label="${esc(L('colors'))} ${i + 1}" style="background:${bg};color:${fg};border-bottom:5px solid ${tone}">Aa</button>`).join('');
            const col = (key, title) => C.field(L(title), C.colour('p:' + key, p[key], { page: p, title: L(title), attrs: `data-key="${key}"` }));
            const sel = (key, title, choices, value) => `<label class="hpi-f"><span class="hpi-t">${esc(L(title))}</span><select data-key="${key}" data-fid="k:${key}">${options(choices, value)}</select></label>`;
            return C.section('page', L('page'), text('title', p.title) + text('description', p.description, 'textarea'), open('page')) +
                C.section('colors', L('colors'), `<div class="hpi-palettes">${pal}</div><div class="hpi-g3">${col('paper', 'bg')}${col('ink', 'fg')}${col('accent', 'accent')}</div>`, open('colors')) +
                C.section('typography', L('typography'), sel('font', 'font', fonts, p.font) + sel('headingFont', 'headingFont', [['', L('auto')], ...fonts], p.headingFont ?? ''), open('typography')) +
                C.section('layout', L('layout'), sel('lang', 'language', [...langs].map(code => [code, names.of(code)]), p.lang) +
                    C.slider('p:width', p.width, { title: L('width'), range: [480, 1600], initial: p.width, unit: 'px', reset: '', attrs: 'data-key="width"', auto: L('auto') }), open('layout'));
        }

        // ---- the panel
        function sections(t) {
            const b = t.b, where = t.where[0];
            const free = !t.many && b.type === 'free';
            const list = [];
            if (where === 'item') list.push(['arrange', arrangeBody(t)]);
            if (free) list.push(['arrange', heightBody(t)]);
            const pictureFirst = t.all(x => x.type === 'image');
            if (pictureFirst) list.push(['image', imageBody(t)]);
            list.push(['content', contentBody(t)]);
            if (!t.many && b.type === 'nav') list.push(['nav', navBody(t)]);
            if (!t.many && b.type === 'shape') list.push(['shape', shapeBody(t)]);
            if (!t.many && b.type === 'icon') list.push(['icon', iconBody(t)]);
            list.push(['typography', typographyBody(t)], ['fill', fillBody(t)]);
            if (!pictureFirst && t.all(x => 'src' in x)) list.push(['image', imageBody(t)]);
            list.push(['effects', effectsBody(t)], ['spacing', spacingBody(t)], ['responsive', responsiveBody(t)]);
            if (!t.many) list.push(['anchor', text('anchor', b.anchor || '')]);
            return list;
        }
        const open = key => (openState.has(key) ? openState.get(key) : OPEN.has(key));
        function build() {
            const t = target();
            if (!t.b) return pageBody();
            let html = sections(t).filter(([, body]) => body).map(([key, body]) => C.section(key, L(key === 'spacing' ? (t.where[0] === 'item' ? 'padding' : 'spacingTitle') : key), body, open(key))).join('');
            if (!t.many && t.b.type !== 'free') html += `<div class="hpi-foot">${button('reset', 'rotate-ccw', 'resetStyle', true)}</div>`;
            return html;
        }
        function context() {
            const t = target(), bar = q('.hpb-context');
            bar.innerHTML = t.b ? `<strong>${esc(t.many ? label('selectionCount', { count: t.bs.length }) : L(t.b.type))}</strong>` +
                button('up', 'arrow-up') + button('down', 'arrow-down') + button('duplicate', 'copy') + button('delete', 'trash') + button('page', 'settings') :
                `<strong>${esc(L('page'))}</strong>`;
            if (!t.b) return;
            const free = t.where[0] === 'item';
            const { list, index } = B.locate(state.page, state.path);
            bar.querySelector('[data-do="up"]').disabled = t.many || (free ? false : index === 0);
            bar.querySelector('[data-do="down"]').disabled = t.many || (free ? false : index === list.length - 1);
            if (free) {
                for (const [action, key] of [['up', 'bringForward'], ['down', 'sendBackward']]) {
                    const el = bar.querySelector(`[data-do="${action}"]`);
                    el.title = L(key);
                    el.setAttribute('aria-label', L(key));
                }
            }
        }
        function render() {
            timer = 0;
            if (!state.page || !pane.isConnected) return;
            const active = document.activeElement, focus = active && pane.contains(active) && active.dataset.fid ?
                { fid: active.dataset.fid, start: active.selectionStart, end: active.selectionEnd } : null;
            const key = state.paths.join();
            const same = pane.dataset.sel === key, scroll = pane.scrollTop;
            pane.innerHTML = build();
            pane.dataset.sel = key;
            pane.dataset.path = state.path;
            pane.scrollTop = same ? scroll : 0;
            paintArt();
            ctl.rebind();
            if (focus) {
                const el = pane.querySelector(`[data-fid="${CSS.escape(focus.fid)}"]`);
                if (el) {
                    el.focus({ preventScroll: true });
                    if (el.matches('[data-num]')) el.select();
                    else if (focus.start != null && el.setSelectionRange) { try { el.setSelectionRange(focus.start, focus.end); } catch (_) { /* not a text field */ } }
                }
            }
        }
        function refresh() {
            if (ctl.dragging()) return;
            clearTimeout(timer);
            context();
            render();
        }
        const schedule = () => { if (!timer) timer = setTimeout(render, 0); };
        signal.addEventListener('abort', () => clearTimeout(timer), { once: true });
        pane.addEventListener('toggle', e => {
            const el = e.target;
            if (el.matches?.('details[data-section]')) openState.set(el.dataset.section, el.open);
        }, { capture: true, signal });

        // ---- writes
        const mergeKey = id => 'control:' + state.paths.join() + ':' + id;
        const opts = (id, meta) => ({ merge: mergeKey(id), mode: 'control', amend: !!(meta.scrub && !meta.first), mode: 'control' });
        function each(id, meta, fn) {
            const paths = state.paths.slice();
            return commit(() => { for (const path of paths) { const b = ed.block(path); if (b) fn(b, path); } }, opts(id, meta));
        }
        function setDesign(b, key, value) {
            const v = value === '' || value == null || value === false || DROP[key] === value || (key === 'opacity' && value >= 100) ? undefined : value;
            if (v === undefined) {
                if (b.design) { delete b.design[key]; if (!Object.keys(b.design).length) delete b.design; }
            } else (b.design ||= {})[key] = v;
        }
        function writeDesign(key, value, meta) {
            if (key === 'grad') {
                return each('d:grad', meta, b => {
                    if (!value) { setDesign(b, 'fill2'); setDesign(b, 'angle'); return; }
                    setDesign(b, 'fill2', b.bg === '@accent' ? '@ink' : '@accent');
                });
            }
            let v = value;
            if (numeric.has(key) && v !== '') v = Number(v);
            if (key === 'weight' && v) v = clamp(Math.round(v / 100) * 100, 300, 900);
            return each('d:' + key, meta, b => {
                setDesign(b, key, v);
                if (key === 'menu' && v === 'burger' && !b.menuLabel) b.menuLabel = L('menuLabel').slice(0, 40);
                if (key === 'fill2' && !v) setDesign(b, 'angle');
            });
        }
        function writeKey(key, value, meta) {
            return each('k:' + key, meta, b => {
                if (key === 'align') {
                    b.align = value === 'spread' ? 'left' : value;
                    if (b.type === 'banner') { if (value === 'spread') delete b.stacked; else b.stacked = true; }
                } else if (key === 'art') { if (Number(value) > 1) b.art = Number(value); else delete b.art; }
                else if (['bold', 'italic', 'reverse'].includes(key)) {
                    if (value) b[key] = true; else delete b[key];
                } else if (value === '' || value == null) delete b[key];
                else b[key] = ['pad', 'radius', 'size'].includes(key) ? Number(value) : typeof value === 'string' ? value.slice(0, limit(b, key)) : value;
            });
        }
        function writePage(key, value, meta) {
            return commit(p => {
                if (key === 'width') p.width = clamp(Number(value), 480, 1600);
                else { p[key] = value; if (key === 'accent') p.autoInk = true; }
            }, { merge: 'control:page:' + key, mode: 'control', amend: !!(meta.scrub && !meta.first), mode: 'control' });
        }
        const sectionOf = () => Number(state.paths[0].split('.')[0]);
        function writeFrame(axis, value, meta) {
            const P = sectionOf(), bp = ed.bp(), rects = rectsOf(P), map = new Map(), i = 'xywh'.indexOf(axis);
            for (const path of state.paths) {
                const j = Number(path.split('.')[2]), it = ed.block(path), r = rects[j];
                if (!r || it.lock || it.bleed === 'all') continue;
                const next = r.slice();
                next[i] = clamp(Math.round(value), ...RANGE[axis]);
                if (next[i] !== r[i]) map.set(j, next);
            }
            return map.size ? !!ed.arrange?.applyFrames(P, map, { bp, merge: mergeKey('geo:' + axis), amend: !!(meta.scrub && !meta.first), mode: 'control' }) : false;
        }
        function setFont(item, bp, value) {
            if (!F.roles(item.type).length) return;
            const d = item.design || (item.design = {}), n = Math.round(value);
            if (bp === 't') d.tabletSize = clamp(n, 12, 120);
            else if (bp === 'm') d.mobileSize = clamp(n, 12, 96);
            else {
                const old = F.fontSize(item, 'd', 'main') || n, k = n / old;
                if (HEAD_LED.includes(item.type)) d.headingSize = clamp(n, 12, 144); else item.size = clamp(n, 10, 112);
                if (d.tabletSize) d.tabletSize = clamp(Math.round(d.tabletSize * k), 12, 120);
                if (d.mobileSize) d.mobileSize = clamp(Math.round(d.mobileSize * k), 12, 96);
            }
        }
        function writeHeight(value, meta) {
            const P = sectionOf(), bp = ed.bp(), before = state.page.blocks[P];
            if (before?.type !== 'free') return false;
            const measured = bp !== 'd' && F.mode(before, bp) === 'auto' ? ed.live?.(P) || null : null;
            let manual = false;
            const ok = commit(p => {
                const s = p.blocks[P];
                if (bp !== 'd' && F.mode(s, bp) === 'auto') { F.materialize(s, bp, measured); manual = true; }
                (s.h ||= {})[bp] = clamp(Math.round(value), 40, 6000);
            }, opts('s:h', meta));
            if (ok && manual) ed.notice('madeManual');
            return ok;
        }
        function writeVisible(bp, on) {
            const bs = state.paths.map(p => ed.block(p)).filter(Boolean);
            const sets = bs.map(b => F.BPS.filter(k => k === bp ? on : F.visibleAt(b, k)));
            if (sets.some(s => !s.length)) { ed.message('hideLast', true); return false; }
            return commit(() => {
                bs.forEach((b, i) => {
                    const key = VISIBLE[sets[i].join('')];
                    if (key === 'all') setDesign(b, 'visible'); else (b.design ||= {}).visible = key;
                });
            }, { merge: mergeKey('v:' + bp), mode: 'control' });
        }
        function writeFocal({ x, y }, meta) {
            return each('pad', meta, b => { setDesign(b, 'focalX', x); setDesign(b, 'focal', y); });
        }
        function command(name, value) {
            if (!ed.arrange) return false;
            if (name === 'group') return ed.arrange.run(value ? 'group' : 'ungroup');
            return ed.arrange.run(name, value);
        }

        // ---- hooks of the controls
        function change(id, value, meta = {}) {
            const colon = id.indexOf(':'), kind = id.slice(0, colon), key = id.slice(colon + 1);
            let done = false;
            if (id === 'pad') done = writeFocal(value, meta);
            else if (kind === 'd') done = writeDesign(key, value, meta);
            else if (kind === 'k') done = writeKey(key, value, meta);
            else if (kind === 'p') done = writePage(key, value, meta);
            else if (kind === 'a') done = !!command(key, value);
            else if (kind === 'v') done = writeVisible(key, value);
            else if (kind === 's') done = writeHeight(value, meta);
            else if (key === 'rot') done = each(id, meta, b => { const n = clamp(Math.round(value), -180, 180); if (n) b.rot = n; else delete b.rot; });
            else if (key === 'size') done = each(id, meta, b => setFont(b, ed.bp(), value));
            else if (kind === 'geo') done = writeFrame(key, value, meta);
            if (!meta.continuous) schedule();
            return !!done;
        }
        function reset(id) {
            const key = id.slice(2);
            if (id === 'geo:size') {
                const bp = ed.bp();
                each(id, {}, b => {
                    const d = b.design;
                    if (!d) return;
                    if (bp === 't') delete d.tabletSize; else if (bp === 'm') delete d.mobileSize;
                    if (!Object.keys(d).length) delete b.design;
                });
            } else if (id[0] === 'd') writeDesign(key, '', {});
            else if (id[0] === 'k') writeKey(key, '', {});
            schedule();
        }
        function act(name) {
            if (name === 'auto') ed.arrange?.run('auto', ed.bp());
            else if (name.startsWith('pick:')) ed.media?.pick?.({ path: state.path, suffix: name.slice(5) });
            else if (name === 'focal') ed.media?.focal?.(state.path);
            schedule();
        }
        function palette() {
            const p = state.page, used = new Set();
            B.walk(p, b => {
                for (const c of [b.bg, b.fg, b.design?.edge, b.design?.fill2]) if (/^#[0-9a-f]{6}$/i.test(c || '')) used.add(c.toLowerCase());
                for (const runs of Object.values(b.marks || {})) for (const r of runs) if (/^#[0-9a-f]{6}$/i.test(r[4] || '')) used.add(r[4].toLowerCase());
            });
            for (const c of [p.paper, p.ink, p.accent]) used.delete(c.toLowerCase());
            return { theme: { paper: p.paper, ink: p.ink, accent: p.accent }, used: [...used].slice(0, 14), page: p };
        }

        // Plain fields (text, links, anchor, page selects). Invalid values stay in the field and are not stored.
        function anchorTaken(value) {
            let taken = false;
            B.walk(state.page, (b, path) => { if (b.anchor === value && path !== state.path) taken = true; });
            return taken;
        }
        function input(el) {
            if (el.dataset.isearch !== undefined) {
                iconQuery = el.value;
                const query = iconQuery.trim().toLowerCase();
                for (const b of pane.querySelectorAll('.hpi-icons button')) b.hidden = !!query && !b.dataset.value.includes(query);
                return;
            }
            const key = el.dataset.key;
            if (!key) return;
            const value = key === 'font' ? Number(el.value) : el.value.slice(0, limit(selected(), key));
            const bad = (key.startsWith('href') && !B.validLink(value)) || (key === 'anchor' && (!B.safeAnchor(value) || (value && anchorTaken(value))));
            el.setAttribute('aria-invalid', String(bad));
            if (bad) return;
            commit(() => {
                const target = selected() || state.page;
                const link = key.match(/^(href|label)(\d+)$/);
                if (link) target.links[Number(link[2])][link[1]] = value;
                else if (key === 'headingFont') {
                    if (value === '') delete target.headingFont;
                    else target.headingFont = Number(value);
                } else if (B.markFields.includes(key)) B.editText(target, key, value);
                else if (key === 'anchor' && !value) delete target.anchor;
                else target[key] = key === 'items' ? value.split('\n').slice(0, B.textLimits.items) : value;
            }, { merge: 'control:' + state.path + ':' + key, mode: 'control' });
        }
        // Link pickers are <select> elements and report through the change event.
        function pick(el) {
            const target = el.dataset.link === '' ? selected() : selected().links[Number(el.dataset.link)];
            commit(() => { target.href = el.value; });
        }
        function click(el) {
            if (el.dataset.palette) commit(page => { [page.paper, page.ink, page.accent] = B.palettes[el.dataset.palette]; page.autoInk = true; });
        }
        function mutate(action) {
            const b = selected();
            if (!b) return;
            if (B.inFree(state.page, state.path) && ed.arrange) {
                const run = { delete: ['delete'], duplicate: ['duplicate'], up: ['order', 'forward'], down: ['order', 'backward'] }[action];
                if (run) { ed.arrange.run(...run); return; }
            }
            const { list, index } = B.locate(state.page, state.path);
            const parent = state.path.split('.').slice(0, -1).join('.');
            const set = i => { state.paths = list[i] ? [B.keyOf(parent, i)] : parent ? [parent.split('.')[0]] : []; state.slot = ''; };
            commit(() => {
                if (action === 'delete') {
                    list.splice(index, 1); set(Math.min(index, list.length - 1));
                } else if (action === 'duplicate') {
                    const copy = window.HomepageStudioWorkspace.copy(b, state.page);
                    list.splice(index + 1, 0, copy); set(index + 1);
                } else if (action === 'up' || action === 'down') {
                    const i = index + (action === 'up' ? -1 : 1);
                    if (list[i]) { [list[i], list[index]] = [b, list[i]]; set(i); }
                } else if (action === 'addLink') b.links.push({ label: label('label'), href: '' });
                else if (action.startsWith('unlink')) b.links.splice(Number(action.slice(6)), 1);
                else if (action.startsWith('clear')) {
                    const suffix = action.slice(5);
                    b['src' + suffix] = ''; b['alt' + suffix] = '';
                } else if (action === 'reset') {
                    const fresh = B.makeBlock(b.type, label);
                    for (const key of ['size', 'bg', 'fg', 'bold', 'italic', 'stacked', 'design']) delete b[key];
                    for (const key of ['pad', 'radius', 'align']) b[key] = fresh[key];
                }
            });
        }

        ctl = C.bind(pane, { change, settled: () => schedule(), reset, act, input, palette }, ed);
        return { refresh, hideFormat, input, pick, click, mutate };
    }

    window.HomepageStudioInspector = { create, options, formatting };
})();

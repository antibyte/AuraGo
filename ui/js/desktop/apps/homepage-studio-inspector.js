/* Property panels of the builder, optional per-section design settings and plain-text range formatting. */
(function () {
    'use strict';
    const B = window.HomepageStudioBlocks;
    const esc = B.esc;

    function options(values, value) {
        return values.map(([k, title]) => `<option value="${esc(k)}"${String(k) === String(value) ? ' selected' : ''}>${esc(title)}</option>`).join('');
    }

    function pageFields(p, label, options) {
        const fonts = [['', label('auto')], ...B.fonts.map((font, i) => [i, font.split(',')[0]])];
        const langs = new Set([p.lang, ...'cs da de el en es fr hi it ja nl no pl pt sv zh'.split(' ')]);
        const names = new Intl.DisplayNames([document.documentElement.lang || 'en'], { type: 'language' });
        return `<label>${esc(label('headingFont'))}<select data-key="headingFont">${options(fonts, p.headingFont ?? '')}</select></label>
            <label>${esc(label('language'))}<select data-key="lang">${options([...langs].map(code => [code, names.of(code)]), p.lang)}</select></label>`;
    }

    function controls(b, label, options, open) {
        const d = b.design || {};
        const heading = B.heading(b);
        const image = 'src' in b;
        const split = ['hero', 'split'].includes(b.type);
        const type = !b.cols && !['divider','space','image','gallery'].includes(b.type);
        const title = key => esc(label(key));
        const names = {
            square: '1 ∶ 1', portrait: '4 ∶ 5', wide: '16 ∶ 9', landscape: '3 ∶ 2',
            h1: 'H1', h2: 'H2', h3: 'H3', normal: label('auto'), reverse: label('reverseStack'),
            middle: label('center'), cover: label('cover'), plain: label('text'), outline: label('outlineStyle'),
            noMobile: '− ' + label('mobile'), noDesktop: '− ' + label('desktop'), noTablet: '− ' + label('tablet')
        };
        const select = (k, name = k) => `<label>${title(name)}<select data-design="${k}">` +
            options(B.choices[k].map(v => [v, names[v] || label(v)]), d[k] || (k === 'heading' ? heading : B.choices[k][0])) + '</select></label>';
        const slider = (k, initial, name = k, unit = 'px') => {
            const [min, max] = B.limits[k];
            const value = d[k] ?? initial;
            return `<div class="hpb-adjust"><label>${title(name)}<output>${d[k] == null ? title('auto') : value + ' ' + unit}</output>
                <input type="range" data-design="${k}" data-unit="${unit}" min="${min}" max="${max}" value="${value}"></label>
                <button type="button" data-unset="${k}" title="${title('reset')}" aria-label="${title('reset')} · ${title(name)}"${d[k] == null ? ' disabled' : ''}>↺</button></div>`;
        };
        const section = (key, body) => `<details data-section="${key}"${open.has(key) ? ' open' : ''}><summary>${title(key)}</summary><div>${body}</div></details>`;
        const size = d.headingSize ?? (heading === 'h1' ? 66 : heading === 'h2' ? 44 : 30);
        let out = '';
        if (type) out += section('typography', (heading ? select('heading') + slider('headingSize', size) : '') +
            slider('lineHeight', heading ? 104 : 160, 'lineHeight', '%') + slider('tracking', 0) +
            ('href' in b && !['nav','footer'].includes(b.type) ? select('cta', 'button') : ''));
        if (image) out += section('image', (split ? select('layout') +
            `<div data-shade${d.layout === 'cover' ? '' : ' hidden'}>${slider('shade',45,'shade','%')}</div>` : '') +
            select('crop') + slider('focalX', 50, 'focalX', '%') + slider('focal', 50, 'focal', '%'));
        out += section('spacing', (b.cols || split || b.type === 'gallery' || 'href' in b && !['nav','footer','button'].includes(b.type) ? slider('gap', 20) : '') +
            (b.type === 'columns' || split ? slider('ratio', 50, 'ratio', '%') : '') + (b.cols ? select('valign') : '') +
            slider('inset', 24) + slider('border', 0) +
            `<label>${title('edge')}<input type="color" data-design="edge" value="${d.edge || b.fg || '#808080'}"></label>
            <label class="hpb-check"><input type="checkbox" data-design="shadow"${d.shadow ? ' checked' : ''}> ${title('shadow')}</label>`);
        out += section('responsive', select('visible') + ((b.cols || split) ? select('stack') : '') +
            ['tablet','mobile'].map(device => `<h4>${title(device)}</h4>` + slider(device + 'Pad', Math.min(38,b.pad), 'pad') +
                (type ? slider(device + 'Size', Math.min(heading ? size : b.size || 17, device === 'mobile' ? 38 : 54), heading ? 'headingSize' : 'size') : '')).join(''));
        return out;
    }

    function change(el, b, commit, path) {
        const key = el.dataset.design;
        const value = el.type === 'range' ? Number(el.value) : el.type === 'checkbox' ? el.checked : el.value;
        if (el.type === 'range') {
            el.parentNode.querySelector('output').textContent = value + ' ' + el.dataset.unit;
            el.closest('.hpb-adjust').querySelector('button').disabled = false;
        }
        if (key === 'layout') el.closest('details').querySelector('[data-shade]').hidden = value !== 'cover';
        commit(() => { (b.design ||= {})[key] = value; }, { merge: 'design:' + path + ':' + key, mode: 'control' });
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
            <div class="hpb-row" hidden><input type="text" maxlength="1500" placeholder="${esc(label('href'))}" aria-label="${esc(label('href'))}">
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

    // The property panels of the selected block (or the page) and their edit handlers.
    function create(ed) {
        const { state, label, signal } = ed;
        const { commit, button, q, all, names } = ed;
        const selected = () => state.path ? ed.block(state.path) : null;
        const hideFormat = formatting({ shell: ed.shell, state, signal, commit, label, button });
        function field(key, value, type = 'text', title = key, extra = '') {
            const caption = esc(label(title));
            const attrs = `data-key="${key}" ${extra}`;
            const control = type === 'textarea'
                ? `<textarea ${attrs} rows="3" maxlength="16000">${esc(value)}</textarea>`
                : `<input type="${type}" ${attrs} value="${esc(value)}"${type === 'text' ? ' maxlength="1500"' : ''}>`;
            return `<label>${caption}${control}</label>`;
        }
        function range(key, value, min, max) {
            return `<label>${esc(label(key))} <output>${value} px</output><input type="range" min="${min}" max="${max}" data-key="${key}" value="${value}"></label>`;
        }
        function refresh() {
            const p = state.page;
            const b = selected();
            const bar = q('.hpb-context');
            bar.innerHTML = b ? `<strong>${esc(label(b.type))}</strong>` +
                button('up', '↑') + button('down', '↓') + button('duplicate', '⧉') + button('delete', '×') + button('page', '⚙') :
                `<strong>${esc(label('page'))}</strong>`;
            const pane = q('.hpb-props');
            const same = pane.dataset.path === state.path;
            const scroll = same ? pane.scrollTop : 0;
            const open = new Set(same ? all('.hpb-props details[open]').map(el => el.dataset.section) : []);
            pane.dataset.path = state.path;
            if (!b) {
                pane.innerHTML = field('title', p.title) + field('description', p.description, 'textarea') +
                    `<h4>${esc(label('colors'))}</h4><div class="hpb-palettes">` + B.palettes.map(([bg, fg, tone], i) =>
                        `<button type="button" data-palette="${i}" aria-label="${esc(label('colors'))} ${i + 1}" style="background:${bg};color:${fg};border-bottom:5px solid ${tone}">Aa</button>`
                    ).join('') + '</div><div class="hpb-colors">' + field('paper', p.paper, 'color', 'bg') + field('ink', p.ink, 'color', 'fg') +
                    field('accent', p.accent, 'color') + '</div>' +
                    `<label>${esc(label('font'))}<select data-key="font">${options(B.fonts.map((font, i) => [i, font.split(',')[0]]), p.font)}</select></label>` +
                    pageFields(p, label, options) + range('width', p.width, 480, 1600);
                pane.scrollTop = scroll;
                return;
            }
            const { list, index } = B.locate(p, state.path);
            bar.querySelector('[data-do="up"]').disabled = index === 0;
            bar.querySelector('[data-do="down"]').disabled = index === list.length - 1;
            let fields = '';
            if (b.cols) {
                fields += `<div class="hpb-row">` + b.cols.map((_, i) => {
                    const path = B.keyOf(state.path, i);
                    return `<button type="button" data-column="${path}" aria-pressed="${state.slot === path}">+ ${i + 1}</button>`;
                }).join('') + `</div><small>${esc(label('columnHint'))}</small>`;
            }
            for (const key of ['eyebrow', 'title', 'value', 'text', 'by', 'caption']) {
                if (key in b) fields += field(key, b[key], key === 'text' ? 'textarea' : 'text');
            }
            if ('href' in b) {
                const blocks = p.blocks.flatMap(block => [block, ...(block.cols?.flat() || [])]);
                const anchors = blocks.filter(block => block.anchor && B.safeAnchor(block.anchor)).map(block => ['#' + block.anchor, '#' + block.anchor]);
                const links = options([['', label('linkTo')], ...names().map(n => [n, n]), ...anchors], '');
                const link = (entry, i = '') => `<div class="hpb-link">` +
                    field('label' + i, entry.label, 'text', 'label') + field('href' + i, entry.href, 'text', 'href') +
                    `<div class="hpb-row"><select data-link="${i}" aria-label="${esc(label('href'))}">${links}</select>` +
                    (i !== '' ? button('unlink' + i, '×', 'delete') : '') + '</div></div>';
                if (b.links) fields += b.links.map(link).join('');
                fields += link(b);
                if (b.links?.length < 8) fields += button('addLink', '+', 'href', true);
            }
            if (b.items) fields += field('items', b.items.join('\n'), 'textarea');
            for (const suffix of ['', '2', '3']) {
                if (!('src' + suffix in b)) continue;
                const number = b.type === 'gallery' ? suffix || '1' : '';
                fields += `<div class="hpb-photo"><label>${esc(label('image'))} ${number}<input type="file" data-image="${suffix}" accept="image/jpeg,image/png,image/webp"></label>` +
                    `<button type="button" data-ai="${suffix}"${ed.media?.ready() ? '' : ' hidden'}><span aria-hidden="true">✦</span> ${esc(label('ai'))}</button>` +
                    (b['src' + suffix] ? field('alt' + suffix, b['alt' + suffix], 'text', 'alt') + button('clear' + suffix, '×', 'delete') : '') + '</div>';
            }
            fields += `<h4>${esc(label('layout'))}</h4>`;
            if (!['divider','space','columns','thirds','gallery','nav','footer'].includes(b.type)) {
                const banner = b.type === 'banner';
                const align = banner && !b.stacked && b.align === 'left' ? 'spread' : b.align;
                const choices = banner ? ['left', 'center', 'right', 'spread'] : ['left', 'center', 'right'];
                fields += '<div class="hpb-row">' + choices.map(key =>
                    `<button data-align="${key}" type="button" aria-pressed="${align === key}">${esc(label(key))}</button>`).join('') + '</div>';
            }
            if (['hero','split'].includes(b.type)) fields += button('reverse', '⇄', 'reverse', true);
            if (!['divider','space','image','gallery','columns','thirds'].includes(b.type)) {
                fields += `<div class="hpb-row">${button('bold','<b>B</b>')}${button('italic','<i>I</i>')}${button('reset','↺','reset',true)}</div>` +
                    range('size', b.size || 17, 10, 112);
            } else fields += button('reset','↺','reset',true);
            fields += `<div class="hpb-colors">` + field('bg', b.bg || (b.accent ? p.accent : p.paper), 'color') + field('fg', b.fg || (b.accent ? B.accentInk(p) : p.ink), 'color') + '</div>' +
                range('pad', b.pad, 0, 160) + range('radius', b.radius, 0, 80) + field('anchor', b.anchor || '');
            pane.innerHTML = fields + controls(b, label, options, open);
            pane.scrollTop = scroll;
            for (const key of ['bold', 'italic', 'reverse']) pane.querySelector(`[data-do="${key}"]`)?.setAttribute('aria-pressed', String(!!b[key]));
        }

        // Field edits. Sliders merge into one history step per control.
        function input(el) {
            if (el.dataset.design) { change(el, selected(), commit, state.path); return; }
            const key = el.dataset.key;
            if (!key) return;
            const value = el.type === 'range' || key === 'font' ? Number(el.value) : el.value;
            if (el.type === 'range') el.parentNode.querySelector('output').textContent = value + ' px';
            el.setAttribute('aria-invalid', String((key.startsWith('href') && !B.validLink(value)) || (key === 'anchor' && !B.safeAnchor(value))));
            commit(() => {
                const target = selected() || state.page;
                if (key === 'accent') target.autoInk = true;
                const link = key.match(/^(href|label)(\d+)$/);
                if (link) target.links[Number(link[2])][link[1]] = value;
                else if (key === 'headingFont') {
                    if (value === '') delete target.headingFont;
                    else target.headingFont = Number(value);
                } else if (B.markFields.includes(key)) B.editText(target, key, value);
                else target[key] = key === 'items' ? value.split('\n') : value;
            }, { merge: 'control:' + state.path + ':' + key, mode: 'control' });
        }
        // Link pickers are <select> elements and report through the change event.
        function pick(el) {
            const target = el.dataset.link === '' ? selected() : selected().links[Number(el.dataset.link)];
            commit(() => { target.href = el.value; });
        }
        function click(el) {
            const data = el.dataset;
            if (data.unset) commit(() => { delete selected().design[data.unset]; });
            if (data.align) commit(() => {
                const b = selected();
                b.align = data.align === 'spread' ? 'left' : data.align;
                if (b.type === 'banner') {
                    if (data.align === 'spread') delete b.stacked;
                    else b.stacked = true;
                }
            });
            if (data.palette) commit(page => { [page.paper, page.ink, page.accent] = B.palettes[data.palette]; page.autoInk = true; });
        }
        function mutate(action) {
            const b = selected();
            if (!b) return;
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
                } else if (['bold','italic','reverse'].includes(action)) b[action] = !b[action];
                else if (action === 'addLink') b.links.push({ label: label('label'), href: '' });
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
        return { refresh, hideFormat, input, pick, click, mutate };
    }

    window.HomepageStudioInspector = { create, options, pageFields, controls, change, formatting };
})();

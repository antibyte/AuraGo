/* Manual Homepage Studio editor. External actions require an explicit user choice. */
(function () {
    'use strict';
    const B = window.HomepageStudioBlocks;
    const I = window.HomepageStudioInspector;
    const W = window.HomepageStudioWorkspace;
    const endpoint = '/api/desktop/integrations/homepage/studio-page';
    const imageEndpoint = '/api/desktop/integrations/homepage/studio-image';
    const pageLimit = 2 * 1024 * 1024 - 128;
    const symbols = {
        nav: '☰', hero: 'H1', split: '◧', columns: '▥', thirds: 'Ⅲ', banner: '▰', footer: '⊥',
        heading: 'H2', text: '¶', quote: '“ ”', list: '☷', steps: '1.', button: '↗', divider: '―', space: '↕',
        image: '▧', gallery: '▦', feature: '▤', price: '€', stat: '%', faq: '?', contact: '@'
    };
    const shortcuts = { save: 'Ctrl+S', undo: 'Ctrl+Z', redo: 'Ctrl+Shift+Z', copy: 'Ctrl+C', paste: 'Ctrl+V', pasteStyle: 'Ctrl+Shift+V' };
    const shared = { save: 'annotate_save', delete: 'annotate_delete', cancel: 'annotate_cancel', close: 'newpage_close',
        preview: 'preview_tab', desktop: 'device_desktop', mobile: 'device_mobile', tablet: 'device_tablet',
        status: 'checking_status', readonly: 'readonly_hint', offline: 'status_disabled', sites: 'sites_tab' };
    const esc = B.esc;

    function create({ root, windowId, context, state: studio, tr }) {
        const { api, confirmDialog, readonly } = context;
        const label = key => tr('homepage_studio.' + (shared[key] || 'builder_' + key), key);
        const lang = (window.SYSTEM_LANG || document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
        const state = { page: null, path: '', slot: '', preview: false };
        const studioSites = studio.modules.sites;
        const launch = document.createElement('button');
        launch.type = 'button';
        launch.className = 'vd-hp-btn hpb-start';
        launch.dataset.hpBuilder = '';
        launch.textContent = label('builder');
        launch.title = readonly ? label('readonly') : label('hint');
        launch.disabled = readonly;
        root.querySelector('.vd-hp-header-actions').prepend(launch);
        let id = 0, name = 'index.html', version = '', pages = [];
        let saved = '', serial = 0, generation = 0;
        let undo = [], redo = [], group = '', lastInput = 0;
        let shell, canvas, lifetime, busy = false, lock = !!readonly;
        let imageReady = false, imageJob = null;
        let clipboard, refreshPanel, hideFormat, dismissGallery, publication;
        let reports = new Map();
        const names = () => [...new Set([name, ...pages])];
        function sidebar() {
            refreshPanel({ name, names: names(), limit: pageLimit, other: [...reports].filter(([file]) => file !== name) });
            q('[data-do=copy]').disabled = !state.path;
            q('[data-do=paste]').disabled = !clipboard;
            q('[data-do=pasteStyle]').disabled = !clipboard || !state.path;
        }
        const q = selector => shell.querySelector(selector);
        const all = selector => [...shell.querySelectorAll(selector)];
        const selected = () => state.path && B.locate(state.page, state.path).block;
        const dirty = () => !!state.page && JSON.stringify(state.page) !== saved;
        const revision = () => [name, generation, serial].join('/');
        const button = (action, glyph, key = action, show = false) => {
            const title = esc(label(key));
            const hint = shortcuts[action] ? ' (' + shortcuts[action] + ')' : '';
            return `<button type="button" data-do="${action}" title="${title}${hint}" aria-label="${title}"><span aria-hidden="true">${glyph}</span>${show ? ' ' + title : ''}</button>`;
        };
        function message(key, problem = false) {
            if (!shell) return;
            const node = q('.hpb-message');
            node.textContent = key ? label(key) : '';
            node.classList.toggle('is-error', problem);
            node.hidden = !key;
        }
        function update() {
            if (!shell) return;
            const edits = dirty();
            shell.classList.toggle('is-preview', state.preview);
            shell.classList.toggle('is-busy', busy);
            shell.setAttribute('aria-busy', String(busy && !imageJob));
            q('.hpb-work').inert = q('.hpb-tools').inert = q('.hpb-new').inert = busy || !!publication;
            q('[data-do="publish"]').disabled = lock || !state.page.blocks.length;
            q('[data-do="undo"]').disabled = !undo.length || state.preview;
            q('[data-do="redo"]').disabled = !redo.length || state.preview;
            q('[data-do="save"]').disabled = lock || !state.page.blocks.length || (!edits && !!version);
            q('[data-do="newPage"]').disabled = !id || lock;
            q('[data-do="zip"]').disabled = !state.page.blocks.length;
            q('[data-do="preview"]').setAttribute('aria-pressed', String(state.preview));
            q('.hpb-dirty').hidden = !edits;
            q('.hpb-file').textContent = name;
            q('.hpb-file').title = state.page.title;
            sidebar();
        }
        function options(values, value) {
            return values.map(([k, title]) => `<option value="${esc(k)}"${String(k) === String(value) ? ' selected' : ''}>${esc(title)}</option>`).join('');
        }
        function menus() {
            const sites = (studioSites?.getSites() || []).filter(site => site.status !== 'archived' && site.project_dir);
            const choices = sites.map(site => [site.id, site.name || site.project_dir]);
            if (id && !choices.some(([key]) => Number(key) === id)) choices.unshift([id, state.page.title]);
            q('[data-sites]').innerHTML = options([[0, label('newSite')], ...choices], id);
            q('[data-pages]').innerHTML = options([...new Set([name, ...pages])].map(p => [p, p]), name);
            q('[data-pages]').hidden = !id;
        }
        function choose(path, slot = '') {
            state.path = path;
            state.slot = slot;
            group = '';
            canvas.highlight(false);
            inspector();
            sidebar();
        }

        function palette() {
            q('.hpb-blocks').innerHTML = Object.entries(B.groups).map(([group, types]) =>
                `<section><h4>${esc(label(group))}</h4><div>` + types.map(type =>
                    `<button type="button" draggable="true" data-type="${type}"><span class="hpb-symbol" aria-hidden="true">${symbols[type]}</span>${esc(label(type))}</button>`
                ).join('') + '</div></section>').join('');
        }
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
        function inspector() {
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
                    I.pageFields(p, label, options) + range('width', p.width, 480, 1600);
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
                    `<button type="button" data-ai="${suffix}"${imageReady ? '' : ' hidden'}><span aria-hidden="true">✦</span> ${esc(label('ai'))}</button>` +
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
            pane.innerHTML = fields + I.controls(b, label, options, open);
            pane.scrollTop = scroll;
            for (const key of ['bold', 'italic', 'reverse']) pane.querySelector(`[data-do="${key}"]`)?.setAttribute('aria-pressed', String(!!b[key]));
        }

        function snapshot() {
            return { data: JSON.stringify(state.page), path: state.path, slot: state.slot };
        }
        function historyPush(list, entry) {
            list.push(entry);
            let budget = 12000000;
            for (let i = list.length - 1; i >= 0; i--) {
                budget -= list[i].data.length;
                if (budget < 0 || list.length - i > 60) { list.splice(0, i + 1); break; }
            }
        }
        function commit(change, merge = '', mode = '') {
            if (busy || lock || state.preview) return;
            const before = snapshot();
            change(state.page);
            if (JSON.stringify(state.page) === before.data) return;
            if (!merge || merge !== group || Date.now() - lastInput > 900) historyPush(undo, before);
            group = merge;
            lastInput = Date.now();
            redo = [];
            serial++;
            message('');
            if (mode !== 'format') hideFormat();
            reports.delete(name);
            if (mode !== 'inline') canvas.draw(!mode);
            if (mode !== 'control') inspector();
            update();
        }
        function step(from, to) {
            if (!from.length || busy || state.preview || lock) return;
            historyPush(to, snapshot());
            const item = from.pop();
            hideFormat();
            reports.delete(name);
            Object.assign(state, { page: JSON.parse(item.data), path: item.path, slot: item.slot });
            serial++;
            group = '';
            canvas.draw(true);
            inspector();
            message('');
            update();
        }
        function replace(page, result = {}, isDraft = false) {
            hideFormat();
            if (!id || id !== result.site_id || isDraft) reports.clear();
            else if (reports.size) reports.set(name, W.check(state.page, names(), pageLimit));
            id = result.site_id || 0;
            name = result.page || 'index.html';
            version = result.version || '';
            pages = result.pages || [name];
            Object.assign(state, { page, path: '', slot: '', preview: lock });
            saved = isDraft ? '' : JSON.stringify(page);
            generation++;
            undo = []; redo = []; group = '';
            q('.hpb-new').hidden = true;
            q('.hpb-stage').scrollTop = 0;
            canvas.draw(false);
            inspector();
            menus();
            update();
        }

        function bytes(html) {
            return new TextEncoder().encode(html).length;
        }
        async function save(expected = revision()) {
            if (busy || lock || !shell || expected !== revision() || !state.page.blocks.length) return false;
            let html;
            try { html = B.serialize(state.page); }
            catch (_) { message('invalid', true); return false; }
            if (bytes(html) > pageLimit) { message('tooLarge', true); return false; }
            busy = true;
            group = '';
            update();
            message('saving');
            try {
                const result = await api(endpoint, { method: 'POST', signal: lifetime.signal,
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ site_id: id, page: name, version, html }) });
                if (!shell || expected !== revision()) return false;
                if (!result?.site_id || !result.version || name !== result.page || (id && result.site_id !== id)) throw new Error();
                saved = JSON.stringify(state.page);
                version = result.version;
                id = result.site_id;
                if (!pages.includes(name)) pages.push(name);
                menus();
                message('saved');
                // The normal selection callback refreshes details, history and
                // preview. A local save never publishes to a deployment target.
                studioSites?.setSelected(id);
                const refresh = studioSites?.load();
                refresh?.then(() => { if (shell) menus(); }).catch(() => {});
                return true;
            } catch (err) {
                message(({ 409: 'conflict', 403: 'readonly', 413: 'tooLarge', 422: 'invalid', 503: 'workspace' })[err.status] || 'failed', true);
                return false;
            } finally { busy = false; update(); }
        }

        function inspect() {
            return { dirty: dirty(), revision: revision(), title: label('builder'), label: state.page?.title || name };
        }
        async function canLeave() {
            if (busy) return false;
            if (!dirty()) return true;
            const current = inspect();
            const choice = context.decideSessionAction ? await context.decideSessionAction(current)
                : await confirmDialog?.(label('builder'), label('discard')) ? 'keep' : 'cancel';
            if (!shell || current.revision !== revision()) return false;
            return choice === 'keep' || (choice === 'save' && await save(current.revision));
        }

        async function openPage(filename, site = id, initial = false, jump = '') {
            if (busy || (!initial && !await canLeave())) { if (shell) menus(); return; }
            if (!site) {
                replace(B.newPage('', label, lang));
                message('');
                return;
            }
            const preview = state.preview;
            busy = true;
            update(); message('loading');
            try {
                const data = await api(endpoint + '?site_id=' + encodeURIComponent(site) + '&page=' + encodeURIComponent(filename), { signal: lifetime.signal });
                if (!shell) return;
                if (data?.site_id !== site || data.page !== filename || !data.version) throw new Error();
                const page = B.parse(data.html);
                replace(page, data);
                if (preview) { state.preview = true; canvas.draw(false); }
                else if (jump) {
                    B.walk(page, (_, path) => { if (path === jump) choose(path); });
                    canvas.highlight(true);
                }
                message('');
            } catch (err) {
                if (!shell) return;
                menus();
                message(err.status === 503 ? 'workspace' : 'protected', true);
            } finally { busy = false; update(); }
        }

        async function importPage(file) {
            if (!file || busy || !await canLeave()) return;
            busy = true; update();
            try {
                if (file.size > pageLimit + 128) throw new Error();
                const source = (await file.text()).replace(/\n<!-- AuraGo SHA256 [a-f0-9]{64} -->$/, '');
                if (shell) replace(B.parse(source), {}, true);
                message('');
            } catch (_) { message('protected', true); }
            finally { busy = false; update(); }
        }
        function downloadBlob(blob, filename) {
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url; link.download = filename;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
        }
        function download() {
            try {
                const html = B.serialize(state.page);
                downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), name);
            } catch (_) { message('invalid', true); }
        }
        async function collect(exportZip, signal) {
            const files = [], results = new Map();
            const versions = {};
            const encoder = new TextEncoder();
            let size = 0;
            async function fetchPage(file) {
                if (!B.filename.test(file)) throw new Error();
                const data = await api(endpoint + '?site_id=' + encodeURIComponent(id) + '&page=' + encodeURIComponent(file), { signal });
                if (signal.aborted || data?.site_id !== id || data.page !== file || !data.version) throw new Error();
                return data;
            }
            // Include the active draft even when it has never been saved.
            const first = id ? await fetchPage('index.html') : null;
            if (first?.pages) pages = first.pages;
            const list = names();
            if (list.length > 300) throw new Error();
            for (const file of list) {
                const current = file === name;
                const data = current ? null : file === 'index.html' ? first : await fetchPage(file);
                const page = current ? state.page : B.parse(data.html);
                const bytes = encoder.encode(current ? B.serialize(page) : data.html);
                versions[file] = current ? version : data.version;
                size += bytes.length;
                if (size > 64 * 1024 * 1024) throw new Error();
                if (exportZip) files.push([file,bytes]);
                else results.set(file, W.check(page, list, pageLimit));
            }
            return { files, results, versions, size };
        }
        async function website(exportZip) {
            const { signal } = lifetime;
            busy = true;
            update();
            message('loading');
            try {
                const {files, results} = await collect(exportZip,signal);
                if (signal.aborted) return;
                if (exportZip) downloadBlob(W.zip(files), 'website.zip');
                else reports = results;
                menus();
                message('');
            } catch (_) {
                if (!signal.aborted) message('collectFailed', true);
            } finally { if (!signal.aborted) { busy = false; update(); } }
        }
        function publish() {
            if (lock || busy || publication || !state.page.blocks.length) return;
            hideFormat();
            const expected = revision();
            publication = window.HomepageStudioPublish.open({
                shell, api, label, tr, title:state.page.title, lifetime:lifetime.signal,
                collect:signal => collect(false,signal),
                done() { publication = null; update(); },
                async submit(submitRequest, versions, signal) {
                    if (busy || lock || expected !== revision() || signal.aborted) return {state:'changed'};
                    if ((!version || dirty()) && !await save(expected)) {
                        return {state:'saveFailed',saveError:shell && q('.hpb-message').textContent};
                    }
                    if (signal.aborted || lock || !shell || expected !== revision()) return {state:'changed'};
                    busy = true;
                    update();
                    try {
                        const result = await submitRequest({site_id:id,versions:{...versions,[name]:version}});
                        if (!signal.aborted) studioSites?.load()?.catch(() => {});
                        return result;
                    } finally {
                        busy = false;
                        if (shell) update();
                    }
                }
            });
            update();
        }
        async function prepareImage(file) {
            let bitmap;
            try {
                if (file.size > 24 * 1024 * 1024 || !/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error();
                bitmap = await createImageBitmap(file);
                const ratio = Math.min(1, 1500 / Math.max(bitmap.width, bitmap.height));
                const buffer = document.createElement('canvas');
                buffer.width = Math.max(1, Math.round(bitmap.width * ratio));
                buffer.height = Math.max(1, Math.round(bitmap.height * ratio));
                buffer.getContext('2d').drawImage(bitmap, 0, 0, buffer.width, buffer.height);
                return buffer.toDataURL('image/webp', .82);
            } finally { bitmap?.close(); }
        }
        async function image(file, suffix, slot) {
            if (!file || busy || lock || state.preview || (!slot && !selected())) return;
            const { signal } = lifetime;
            const current = revision(), path = state.path;
            try {
                const src = await prepareImage(file);
                if (signal.aborted || current !== revision() || path !== state.path) return;
                if (src.length > 1500000) { message('tooLarge', true); return; }
                if (slot) {
                    const copy = { ...B.makeBlock('image',label), src, caption: '' };
                    canvas.insert({ type: 'image', copy }, slot);
                } else commit(() => { selected()['src' + suffix] = src; });
            } catch (_) { if (!signal.aborted) message('invalid', true); }
        }
        function dropPhoto(file, target) {
            if (!file || busy || lock || state.preview) return;
            if (target.path) choose(target.path);
            image(file,target.suffix,target.slot);
        }
        async function checkImages() {
            const { signal } = lifetime;
            imageReady = false;
            for (const el of all('[data-ai]')) el.hidden = true;
            try {
                const data = await api(imageEndpoint, { signal });
                if (signal.aborted || lock) return;
                imageReady = data?.ready === true;
                for (const el of all('[data-ai]')) el.hidden = !imageReady;
            } catch (_) { /* Optional. Uploads remain available without a provider. */ }
        }
        function dismissImage() {
            if (!imageJob) return;
            const job = imageJob;
            imageJob = null;
            job.controller.abort();
            job.layer.remove();
            busy = false;
            update();
            if (!lock && job.trigger.isConnected) job.trigger.focus();
        }
        function openImage(trigger) {
            const suffix = trigger.dataset.ai, block = selected();
            if (!imageReady || busy || lock || state.preview || !block || !('src' + suffix in block)) return;
            const layer = document.createElement('div');
            layer.className = 'hpb-ai';
            const target = label(block.type) + (block.type === 'gallery' ? ' · ' + label('image') + ' ' + (suffix || '1') : '');
            layer.innerHTML = `<section role="dialog" aria-modal="true" aria-label="${esc(label('ai'))}">
                <h3>${esc(label('ai'))}</h3><span>${esc(target)}</span>
                <label>${esc(label('aiPrompt'))}<textarea rows="4" maxlength="2000" data-prompt></textarea></label>
                <small>${esc(label('aiNotice'))}</small>
                <div role="status" hidden></div>
                <img alt="" hidden>
                <label hidden>${esc(label('alt'))}<input type="text" maxlength="1500" data-alt></label>
                <div class="hpb-row">
                    <button type="button" data-cancel>${esc(label('cancel'))}</button>
                    <button type="button" data-generate disabled>${esc(label('aiGenerate'))}</button>
                    <button type="button" data-insert hidden>${esc(label('aiInsert'))}</button>
                </div></section>`;
            const job = { layer, trigger, controller: new AbortController() };
            const { signal } = job.controller;
            imageJob = job;
            busy = true;
            update();
            shell.append(layer);
            const prompt = layer.querySelector('[data-prompt]'), alt = layer.querySelector('[data-alt]');
            const generate = layer.querySelector('[data-generate]'), insert = layer.querySelector('[data-insert]');
            const status = layer.querySelector('[role=status]'), preview = layer.querySelector('img');
            const current = () => imageJob === job && !lock && !signal.aborted && selected() === block;
            prompt.addEventListener('input', () => { generate.disabled = !prompt.value.trim(); });
            layer.querySelector('[data-cancel]').addEventListener('click', dismissImage);
            layer.addEventListener('keydown', e => {
                e.stopPropagation();
                if (e.key === 'Escape') { e.preventDefault(); dismissImage(); }
                if (e.key === 'Tab') {
                    const controls = [...layer.querySelectorAll('textarea,input,button')].filter(el => !el.disabled && !el.closest('[hidden]'));
                    const first = controls[0], last = controls.at(-1);
                    if (e.shiftKey && e.target === first) { e.preventDefault(); last.focus(); }
                    else if (!e.shiftKey && e.target === last) { e.preventDefault(); first.focus(); }
                }
            });
            generate.addEventListener('click', async () => {
                if (!current() || generate.disabled || !prompt.value.trim()) return;
                prompt.disabled = generate.disabled = true;
                status.hidden = false;
                status.textContent = label('aiWorking');
                layer.querySelector('[data-cancel]').focus();
                try {
                    const result = await api(imageEndpoint, { method: 'POST', signal,
                        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: prompt.value.trim() }) });
                    if (!current()) return;
                    if (!/^\/files\/generated_images\/[\w-]+\.(?:png|jpe?g|webp)$/i.test(result?.url)) throw new Error();
                    const response = await fetch(result.url, { signal, mode: 'same-origin', redirect: 'error' });
                    if (!response.ok || Number(response.headers.get('Content-Length')) > 24 * 1024 * 1024) throw new Error();
                    const src = await prepareImage(await response.blob());
                    if (!current()) return;
                    if (src.length > 1500000) { status.textContent = label('tooLarge'); generate.hidden = true; return; }
                    preview.src = src;
                    status.hidden = generate.hidden = true;
                    preview.hidden = insert.hidden = alt.parentNode.hidden = false;
                    alt.focus();
                } catch (err) {
                    if (!current()) return;
                    status.textContent = label(err.status === 429 ? 'aiLimit' : 'aiFailed');
                    prompt.disabled = generate.disabled = false;
                }
            });
            insert.addEventListener('click', () => {
                if (!current() || insert.hidden) return;
                dismissImage();
                commit(() => {
                    block['src' + suffix] = preview.src;
                    block['alt' + suffix] = alt.value;
                });
                q(`[data-key="alt${suffix}"]`)?.focus();
            });
            prompt.focus();
        }

        function changeControl(el) {
            if (el.dataset.design) { I.change(el, selected(), commit, state.path); return; }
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
            }, 'control:' + state.path + ':' + key, 'control');
        }
        function mutate(action) {
            const b = selected();
            if (!b) return;
            const { list, index } = B.locate(state.page, state.path);
            const parent = state.path.split('.').slice(0, -1).join('.');
            const set = i => { state.path = list[i] ? B.keyOf(parent, i) : parent.split('.')[0]; state.slot = ''; };
            commit(() => {
                if (action === 'delete') {
                    list.splice(index, 1); set(Math.min(index, list.length - 1));
                } else if (action === 'duplicate') {
                    const copy = W.copy(b, state.page);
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
        function panel(key) {
            shell.dataset.panel = shell.dataset.panel === key ? '' : key;
            for (const name of ['blocks', 'props']) q('[data-do="' + name + '"]').setAttribute('aria-pressed', String(shell.dataset.panel === name));
        }
        async function act(key) {
            if (busy) return;
            switch (key) {
                case 'blocks': case 'props': panel(key); break;
                case 'close': if (await canLeave()) close(); break;
                case 'save': await save(); break;
                case 'publish': publish(); break;
                case 'undo': step(undo, redo); break;
                case 'redo': step(redo, undo); break;
                case 'page': choose(''); break;
                case 'export': download(); break;
                case 'scan': case 'zip': await website(key === 'zip'); break;
                case 'copy':
                    if (selected()) {
                        clipboard = structuredClone(selected());
                        sidebar();
                        message('copied');
                    }
                    break;
                case 'paste':
                    if (clipboard) canvas.add(clipboard.type, W.copy(clipboard,state.page));
                    break;
                case 'pasteStyle':
                    if (clipboard && selected()) commit(() => W.pasteStyle(clipboard,selected()));
                    break;
                case 'import': q('[data-import]').click(); break;
                case 'preview':
                    if (lock) return;
                    hideFormat();
                    state.preview = !state.preview;
                    canvas.draw(false); update(); break;
                case 'newPage':
                    q('.hpb-new').hidden = false;
                    q('[data-slug]').focus(); break;
                case 'cancel': q('.hpb-new').hidden = true; break;
                case 'create': {
                    const slug = q('[data-slug]').value.trim().toLowerCase().replace(/\.html$/, '');
                    const filename = slug + '.html';
                    if (!B.filename.test(filename) || pages.includes(filename)) { message('badName', true); return; }
                    if (!await canLeave()) return;
                    const layout = q('[data-reuse]').value;
                    const blocks = layout === 'duplicate' ? state.page.blocks :
                        layout === 'reuse' ? state.page.blocks.filter(b => ['nav','footer'].includes(b.type)) : [];
                    const page = { ...state.page, blocks: structuredClone(blocks), title: slug, description: '' };
                    replace(page, { site_id: id, page: filename, pages }, true);
                    q('.hpb-new').hidden = true;
                    q('[data-slug]').value = '';
                    message('');
                    break;
                }
                default: mutate(key);
            }
        }
        function templates(trigger) {
            if (dismissGallery || lock || state.preview || busy) return;
            hideFormat();
            const expected = revision();
            dismissGallery = window.HomepageStudioGallery.open({
                shell, trigger, label, lang, signal:lifetime.signal, occupied:!!state.page.blocks.length || dirty(),
                done() { dismissGallery = null; },
                apply(page) {
                    if (lock || busy || state.preview || expected !== revision()) return;
                    if (shell.dataset.panel) panel(shell.dataset.panel);
                    q('.hpb-new').hidden = true;
                    commit(() => { state.page = page; state.path = state.slot = ''; });
                    q('.hpb-stage').scrollTop = 0;
                    q('.hpb-props').scrollTop = 0;
                    q('[data-do=undo]').focus({ preventScroll:true });
                }
            });
        }
        function click(e) {
            const el = e.target.closest('button');
            if (!el || el.disabled || busy) return;
            const data = el.dataset;
            if ('gallery' in data) { templates(el); return; }
            if ('ai' in data) { openImage(el); return; }
            if (data.unset) commit(() => { delete selected().design[data.unset]; });
            if ('do' in data) act(data.do);
            if (data.type) {
                canvas.add(data.type);
                if (shell.dataset.panel) panel('blocks');
            }
            if (data.device) {
                canvas.device(data.device);
                all('[data-device]').forEach(item => item.setAttribute('aria-pressed', String(item === el)));
            }
            if (data.column) {
                choose(state.path, data.column);
                q('[data-tab=blocks]').click();
                if (shell.dataset.panel) panel('blocks');
            }
            if (data.align) commit(() => {
                const b = selected();
                b.align = data.align === 'spread' ? 'left' : data.align;
                if (b.type === 'banner') {
                    if (data.align === 'spread') delete b.stacked;
                    else b.stacked = true;
                }
            });
            if (data.palette) commit(page => { [page.paper, page.ink, page.accent] = B.palettes[data.palette]; page.autoInk = true; });
            if (data.layout) {
                const page = B.newPage(data.layout, label, lang);
                commit(p => { Object.assign(p, page); state.path = state.slot = ''; });
            }
        }
        function keydown(e) {
            if (e.isComposing) return;
            const ctrl = e.metaKey || e.ctrlKey;
            const key = e.key.toLowerCase();
            const typing = e.composedPath().some(el => el.isContentEditable || el.matches?.('input,textarea,select'));
            let action = '';
            if (ctrl && key === 's') action = 'save';
            else if (ctrl && key === 'z') action = e.shiftKey ? 'redo' : 'undo';
            else if (ctrl && key === 'y') action = 'redo';
            else if (ctrl && key === 'd' && selected()) action = 'duplicate';
            else if (ctrl && key === 'c' && !typing && !state.preview && selected()) action = 'copy';
            else if (ctrl && key === 'v' && !typing && !state.preview && clipboard) action = e.shiftKey ? 'pasteStyle' : 'paste';
            else if (key === 'delete' && !typing && selected()) action = 'delete';
            else if (key === 'escape') {
                e.stopPropagation();
                if (!q('.hpb-new').hidden) action = 'cancel';
                else if (state.preview) action = 'preview';
                else if (shell.dataset.panel) action = shell.dataset.panel;
                else if (!typing) action = 'page';
            }
            if (action) { e.preventDefault(); e.stopPropagation(); act(action); }
        }

        function mount() {
            if (shell || lock || studio.disposed) return;
            shell = document.createElement('section');
            shell.className = 'hpb';
            shell.setAttribute('aria-label', label('builder'));
            lifetime = new AbortController();
            const { signal } = lifetime;
            shell.innerHTML = `
                <div class="hpb-tools">
                    ${button('close','←','close')}
                    <strong>${esc(label('builder'))}</strong>
                    <select data-sites aria-label="${esc(label('sites'))}"></select>
                    <select data-pages aria-label="${esc(label('page'))}"></select>
                    ${button('newPage','+')}
                    <span class="hpb-flex"></span>
                    ${button('undo','↶')}${button('redo','↷')}
                    <div class="hpb-devices">${[['fluid','↔'], ['desktop','▭'], ['tablet','▯'], ['mobile','▯']].map(([key, glyph]) =>
                        `<button type="button" aria-pressed="${key === 'fluid'}" aria-label="${esc(label(key))}" title="${esc(label(key))}" data-device="${key}">${glyph}</button>`).join('')}</div>
                    ${button('import','⇧')}<input type="file" hidden data-import accept=".html,text/html">
                    ${button('export','⇩')}${button('zip','ZIP')}${button('preview','◉','preview',true)}${button('save','✓','save',true)}
                    ${button('publish','↗','publish',true)}
                </div>
                <div class="hpb-new" hidden>
                    <label>${esc(label('newPage'))} <input data-slug placeholder="studio" maxlength="63">.html</label>
                    <select data-reuse aria-label="${esc(label('layout'))}">${options(['blank','reuse','duplicate'].map(key => [key,label(key)]), 'blank')}</select>
                    ${button('create','+','create',true)}${button('cancel','×','cancel',true)}
                </div>
                <div class="hpb-message" role="status" hidden></div>
                <div class="hpb-work">
                    <div class="hpb-small">${button('blocks','▦','blocks',true)}${button('props','⚙','props',true)}</div>
                    <aside class="hpb-library">
                        <button type="button" class="hpb-gallery" data-gallery><span aria-hidden="true">▦</span>${esc(label('tpl_gallery'))}</button>
                        <div class="hpb-tabs"></div>
                        <h3></h3>
                        <input type="search" data-search placeholder="${esc(label('search'))}" aria-label="${esc(label('search'))}">
                        <div class="hpb-blocks"></div>
                        <div class="hpb-list" hidden></div>
                        <div class="hpb-clipboard">${button('copy','⧉','copy',true)}${button('paste','＋','paste',true)}${button('pasteStyle','Aa','pasteStyle',true)}</div>
                    </aside>
                    <div class="hpb-stage">
                        <div class="hpb-paper"></div>
                        <div class="hpb-empty">
                            <div class="hpb-empty-art" aria-hidden="true"><div></div><i></i><i></i><i></i></div>
                            <h2>${esc(label('hint'))}</h2>
                            <button type="button" class="hpb-gallery" data-gallery><span aria-hidden="true">▦</span>${esc(label('tpl_browse'))} →</button>
                            <div class="hpb-templates">
                                <button type="button" data-layout="portfolio"><span></span>${esc(label('portfolio'))}</button>
                                <button type="button" data-layout="service"><span></span>${esc(label('service'))}</button>
                            </div>
                        </div>
                        <div class="hpb-drop" hidden></div>
                    </div>
                    <aside class="hpb-settings">
                        <div class="hpb-context"></div>
                        <div class="hpb-props"></div>
                    </aside>
                </div>
                <div class="hpb-foot"><span class="hpb-dirty" title="${esc(label('unsaved'))}">● ${esc(label('unsaved'))}</span><span class="hpb-file"></span>
                    <span class="hpb-flex"></span><span>${esc(label('editHint'))}</span></div>`;
            root.classList.add('hpb-open');
            root.append(shell);
            canvas = window.HomepageStudioCanvas.create({ area: q('.hpb-stage'), palette: q('.hpb-blocks'), state,
                select: choose, action: act, openPage, commit, signal, label, dropPhoto });
            hideFormat = I.formatting({ shell, state, signal, commit, label, button });
            refreshPanel = W.sidebar({ shell, label, state, move: canvas.insert, button, jump(path, file) {
                if (busy) return;
                if (file && file !== name) openPage(file, id, false, path);
                else { choose(path); canvas.highlight(true); }
                if (shell.dataset.panel === 'blocks') panel('props');
            } });
            palette();
            replace(B.newPage('', label, lang));
            checkImages();
            shell.addEventListener('keydown', keydown, { signal });
            shell.addEventListener('click', click, { signal });
            shell.addEventListener('input', e => {
                const el = e.target;
                if (el.hasAttribute('data-search')) {
                    const value = el.value.toLocaleLowerCase().trim();
                    all('[data-type]').forEach(tile => { tile.hidden = !tile.textContent.toLocaleLowerCase().includes(value); });
                    all('.hpb-blocks section').forEach(section => { section.hidden = !section.querySelector('button:not([hidden])'); });
                } else changeControl(el);
            }, { signal });
            shell.addEventListener('change', e => {
                const el = e.target;
                if (el.hasAttribute('data-sites')) openPage('index.html', Number(el.value));
                if (el.hasAttribute('data-pages')) openPage(el.value);
                if (el.hasAttribute('data-link') && el.value) {
                    const target = el.dataset.link === '' ? selected() : selected().links[Number(el.dataset.link)];
                    commit(() => { target.href = el.value; });
                }
                if (el.hasAttribute('data-image')) image(el.files[0], el.dataset.image);
                if (el.hasAttribute('data-import')) importPage(el.files[0]);
                if (el.type === 'file') el.value = '';
            }, { signal });
            q('[data-do="close"]').focus();
            const current = studioSites?.getSelected() || studio.selectedSiteId;
            if (current) openPage('index.html', current, true);
            else if (studio.statusLoaded && !studio.homepageEnabled) message('workspace');
        }
        function close() {
            if (!shell) return;
            dismissImage();
            lifetime.abort();
            shell.remove();
            root.classList.remove('hpb-open');
            shell = canvas = clipboard = refreshPanel = hideFormat = null;
            reports.clear();
            state.page = null;
            saved = ''; undo = []; redo = [];
            if (!studio.disposed) launch.focus();
        }
        function policy(e) {
            if (typeof e.detail?.readonly !== 'boolean') return;
            lock = e.detail.readonly;
            launch.disabled = lock;
            if (shell) {
                dismissGallery?.();
                if (lock) publication?.();
                if (lock) dismissImage();
                else checkImages();
                state.preview = lock;
                canvas.draw(false);
                update();
                message(lock ? 'readonly' : '', lock);
            }
        }
        launch.addEventListener('click', mount);
        document.addEventListener('aurago:desktop-policy', policy);
        context.setWindowBeforeClose?.(windowId, canLeave);
        context.registerSessionAction?.(windowId, {
            inspect, decide: snapshot => context.decideSessionAction(snapshot),
            save: async expected => await save(expected) && !dirty() ? { revision: expected } : null
        });
        return { refreshSites() { if (shell && !busy) menus(); }, dispose() {
            close();
            document.removeEventListener('aurago:desktop-policy', policy);
            context.registerSessionAction?.(windowId, null);
            context.setWindowBeforeClose?.(windowId, null);
            launch.remove();
        } };
    }

    window.HomepageStudioBuilder = { create };
})();

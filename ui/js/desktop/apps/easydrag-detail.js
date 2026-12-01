// EasyDrag step inspector: a non-modal pane on the right of .ed-body (input · parameters ·
// output as tabs so it fits 360px). No backdrop, focus trap, or outside click to close.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};
    // Below this editor width the graph and the inspector take turns (class is-inspector).
    const PANE_BREAK = 760;
    // Step output is untrusted data (web pages, webhooks, model text) and the server accepts
    // JSON nested 10000 levels deep: the recursive renderers stop at MAX_DEPTH levels.
    const MAX_DEPTH = 24;
    // The output tree draws at most TREE_BUDGET entries, and at most MAX_FILES file cards.
    const TREE_BUDGET = 1500;
    const MAX_FILES = 50;
    // THUMBS caches PDF thumbnails by URL plus the file's size and step finish time (an
    // overwritten file gets a new thumbnail): a promise of a PNG data URL ('' when it failed; a
    // failed one is dropped, so a later render tries again). It keeps THUMB_CACHE entries.
    // pdf.js renders at most THUMB_PARALLEL at a time, each at most THUMB_W × THUMB_H pixels.
    const THUMBS = new Map();
    const THUMB_CACHE = 24;
    const THUMB_PARALLEL = 6;
    const THUMB_W = 240;
    const THUMB_H = 480;
    const thumbQueue = [];
    let thumbsActive = 0;

    function sortedNodes(model) {
        return model.doc.nodes.slice().sort((a, b) => a.position.x - b.position.x || a.position.y - b.position.y);
    }

    // safeFileUrl returns the same-origin path of a file under /files/, or '' for anything else.
    // File objects in step output can be forged ({"$type": "file", "web_path": "javascript:…"}).
    // Encoded separators (%2f, %5c) are refused: a server that decodes them could leave /files/.
    function safeFileUrl(path) {
        const origin = window.location && window.location.origin;
        if (typeof path !== 'string' || !path || !origin) return '';
        let url;
        try { url = new URL(path, origin); } catch (err) { return ''; }
        if (url.origin !== origin || !url.pathname.startsWith('/files/') || /%(2f|5c)/i.test(url.pathname)) return '';
        return url.pathname + url.search;
    }

    // capped copies value down to MAX_DEPTH levels; deeper values read "…" (for the JSON view).
    function capped(value, depth) {
        const d = depth || 0;
        if (!value || typeof value !== 'object') return value;
        if (d >= MAX_DEPTH) return '…';
        if (Array.isArray(value)) return value.map(v => capped(v, d + 1));
        const out = Object.create(null);
        Object.keys(value).forEach(k => { out[k] = capped(value[k], d + 1); });
        return out;
    }

    // jsonTree renders a value as nested disclosures. A list or object shows 200 entries and
    // counts the rest; all in all TREE_BUDGET entries and MAX_DEPTH levels are drawn, and what
    // is left reads "…" (budget: {left}, shared by the whole tree).
    function jsonTree(value, esc, depth, budget) {
        const d = depth || 0;
        const b = budget || { left: TREE_BUDGET };
        if (value === null || value === undefined) return '<span class="ed-json-null">null</span>';
        if (typeof value !== 'object') {
            const cls = typeof value === 'string' ? 'ed-json-str' : typeof value === 'number' ? 'ed-json-num' : 'ed-json-bool';
            return '<span class="' + cls + '">' + esc(typeof value === 'string' ? '"' + value + '"' : String(value)) + '</span>';
        }
        if (d >= MAX_DEPTH || b.left <= 0) return '<span class="ed-json-more">…</span>';
        const keys = Array.isArray(value) ? null : Object.keys(value);
        const total = keys ? keys.length : value.length;
        const items = [];
        let i = 0;
        for (; i < Math.min(total, 200) && b.left > 0; i++) {
            b.left--;
            const k = keys ? keys[i] : i;
            items.push('<li><span class="ed-json-key">' + esc(String(k)) + '</span>: ' + jsonTree(value[k], esc, d + 1, b) + '</li>');
        }
        const body = items.join('') + (total > i ? '<li class="ed-json-more">… ' + (total - i) + '</li>' : '');
        const summary = Array.isArray(value) ? '[' + total + ']' : '{' + total + '}';
        return ED.kit.disclosureMarkup({ className: 'ed-json-node', open: d < 2, title: summary, body: '<ul>' + body + '</ul>' });
    }

    function tableOf(output) {
        if (!output || typeof output !== 'object') return null;
        const listKey = Object.keys(output).find(k => Array.isArray(output[k]) && output[k].length && typeof output[k][0] === 'object');
        if (!listKey) return null;
        const rows = output[listKey].slice(0, 50);
        const cols = Array.from(new Set(rows.flatMap(r => Object.keys(r || {})))).slice(0, 8);
        return { listKey, rows, cols, total: output[listKey].length };
    }

    const previewText = ED.mapping.previewText;

    // Recorded child values are inert: reuse the bounded views without file/media previews.
    function recordValueMarkup(ed, value, view) {
        const { esc, t } = ed;
        if (value === undefined) return '<p class="ed-hint">' + esc(t('easydrag.ui.option_none')) + '</p>';
        if (value && typeof value === 'object' && Object.hasOwn(value, '_omitted')) return '<p class="ed-hint">' + esc(t('easydrag.ui.output_truncated')) + '</p>';
        if (view === 'json') return '<pre class="ed-code ed-output-json">' + esc(JSON.stringify(capped(value), null, 2)) + '</pre>';
        if (view === 'table') {
            const table = tableOf(Array.isArray(value) ? { items: value } : value);
            return table ? '<div class="ed-table-wrap"><table class="ed-table"><thead><tr>' + table.cols.map(c => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>' + table.rows.map(r => '<tr>' + table.cols.map(c => '<td>' + esc(ED.mapping.preview(r ? r[c] : null)) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' + (table.total > table.rows.length ? '<p class="ed-hint">' + esc(t('easydrag.ui.tree_more', { count: table.total - table.rows.length })) + '</p>' : '') : '<p class="ed-hint">' + esc(t('easydrag.ui.output_no_table')) + '</p>';
        }
        return '<div class="ed-json-tree">' + jsonTree(value, esc, 0, { left: 100 }) + '</div>';
    }

    function files(value, out, depth) {
        const list = out || [];
        const d = depth || 0;
        if (value && typeof value === 'object' && d < MAX_DEPTH && list.length < MAX_FILES) {
            if (value.$type === 'file') list.push(value);
            else Object.values(value).forEach(v => files(v, list, d + 1));
        }
        return list;
    }

    // renderThumb draws page 1 of a PDF with pdf.js; the loading task owns a worker and is
    // always destroyed.
    async function renderThumb(url) {
        const pdfjs = window.pdfjsLib;
        if (!pdfjs) return '';
        let task = null;
        try {
            task = pdfjs.getDocument({ url });
            const doc = await task.promise;
            const page = await doc.getPage(1);
            // Any page size gives a thumbnail of at most THUMB_W × THUMB_H pixels.
            const size = page.getViewport({ scale: 1 });
            if (!(size.width > 0 && size.height > 0)) return '';
            const viewport = page.getViewport({ scale: Math.min(THUMB_W / size.width, THUMB_H / size.height) });
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.floor(viewport.width));
            canvas.height = Math.max(1, Math.floor(viewport.height));
            await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
            return canvas.toDataURL('image/png');
        } catch (err) {
            return '';
        } finally {
            if (task) Promise.resolve().then(() => task.destroy()).catch(() => { /* already gone */ });
        }
    }

    // queuedThumb renders a thumbnail once a slot of THUMB_PARALLEL is free.
    function queuedThumb(url) {
        return new Promise(resolve => {
            const start = () => {
                thumbsActive++;
                renderThumb(url).catch(() => '').then(src => {
                    thumbsActive--;
                    const next = thumbQueue.shift();
                    if (next) next();
                    resolve(src);
                });
            };
            if (thumbsActive < THUMB_PARALLEL) start(); else thumbQueue.push(start);
        });
    }

    function pdfThumb(url, version) {
        const key = url + '\n' + (version || '');
        const cached = THUMBS.get(key);
        if (cached) return cached;
        const job = queuedThumb(url);
        THUMBS.set(key, job);
        if (THUMBS.size > THUMB_CACHE) THUMBS.delete(THUMBS.keys().next().value);
        job.then(src => { if (!src && THUMBS.get(key) === job) THUMBS.delete(key); });
        return job;
    }

    function open(ed, nodeId, opts) {
        const core = ED.core;
        const { t, esc } = ed;
        // Another step must not open on top of a field the model refused. The typed text stays.
        if (ed.detail && typeof ed.detail.flushPendingEdits === 'function' && ed.detail.flushPendingEdits() === false) return ed.detail;
        close(ed);
        const bag = core.bag();
        let node = ed.model.node(nodeId);
        if (!node) return null;
        let info = ed.model.info(node.type);
        let pane = 'params';
        let narrowTab = opts && ['input', 'output'].includes(opts.column) ? opts.column : 'params';
        let outputView = 'tree';
        let outputSubject = 'output';
        let sourceId = 'last';
        let form = null;
        const pendingFormEdits = new Set();
        let mapping = null;
        let transformDialog = null;
        let lastField = null;
        // What the columns show: run events re-render the output only for a new step object of
        // this node (step_started and step_finished replace it), the input and the form
        // previews only for new run data.
        let shownStep;
        let shownNode = null;
        let shownData = null;
        // Tabs name the panel they show (aria-controls) and each panel its tab (U6). Ids carry the window id.
        const tabId = (kind, id) => 'ed-' + kind + '-tab-' + ed.windowId + '-' + id;
        const panelId = (kind, id) => 'ed-' + kind + '-' + ed.windowId + '-' + id;
        const tab = (kind, id, data, label) => '<button type="button" role="tab" id="' + esc(tabId(kind, id)) + '" aria-controls="' + esc(panelId(kind, id)) + '" ' + data + '="' + id + '">' + esc(label) + '</button>';
        const panel = (kind, id) => ' role="tabpanel" id="' + esc(panelId(kind, id)) + '" aria-labelledby="' + esc(tabId(kind, id)) + '"';
        const el = core.el('<aside class="ed-detail-backdrop"><div class="ed-detail" role="region">' +
            '<header class="ed-detail-head">' +
            '<button type="button" class="ed-icon-btn ed-detail-back" data-ed-detail-back aria-label="' + esc(t('easydrag.ui.inspector_back')) + '" title="' + esc(t('easydrag.ui.inspector_back')) + '">' + core.icon('arrow-left') + '</button>' +
            '<div class="ed-detail-nav"><button type="button" class="ed-icon-btn" data-ed-nav="-1" aria-label="' + esc(t('easydrag.ui.detail_prev')) + '" title="' + esc(t('easydrag.ui.detail_prev')) + '">' + core.icon('chevron-left') + '</button>' +
            '<button type="button" class="ed-icon-btn" data-ed-nav="1" aria-label="' + esc(t('easydrag.ui.detail_next')) + '" title="' + esc(t('easydrag.ui.detail_next')) + '">' + core.icon('chevron-right') + '</button></div>' +
            '<span class="ed-detail-tile"></span><div class="ed-detail-title"><input class="ed-detail-label" maxlength="160" aria-label="' + esc(t('easydrag.ui.detail_label')) + '"><span class="ed-detail-type"></span></div>' +
            '<span class="ed-detail-status"></span>' +
            '<div class="ed-detail-actions"><button type="button" class="ed-icon-btn ed-panel-width-btn" data-ed-detail-size aria-haspopup="menu" title="' + esc(t('easydrag.ui.panel_resize_inspector')) + '" aria-label="' + esc(t('easydrag.ui.panel_resize_inspector')) + '">' + core.icon('fit') + '</button><button type="button" class="ed-btn" data-ed-detail-test>' + core.icon('flask') + '<span>' + esc(t('easydrag.ui.detail_test')) + '</span></button>' +
            '<button type="button" class="ed-icon-btn" data-ed-detail-close aria-label="' + esc(t('easydrag.ui.close')) + '" title="' + esc(t('easydrag.ui.close_hint', { key: 'Esc' })) + '">' + core.icon('x') + '</button></div></header>' +
            '<div class="ed-detail-tabs" role="tablist">' + ['input', 'params', 'output'].map(id => tab('col', id, 'data-ed-narrow', t('easydrag.ui.detail_' + (id === 'params' ? 'parameters' : id)))).join('') + '</div>' +
            '<div class="ed-detail-body">' +
            '<section class="ed-detail-col" data-col="input"' + panel('col', 'input') + '></section>' +
            '<section class="ed-detail-col" data-col="params"' + panel('col', 'params') + '><div class="ed-subtabs" role="tablist">' +
            tab('pane', 'params', 'data-ed-pane', t('easydrag.ui.detail_values')) +
            tab('pane', 'settings', 'data-ed-pane', t('easydrag.ui.detail_settings')) +
            tab('pane', 'note', 'data-ed-pane', t('easydrag.ui.detail_note')) + '</div>' +
            '<div class="ed-detail-pane" data-pane="params"' + panel('pane', 'params') + '></div><div class="ed-detail-pane" data-pane="settings"' + panel('pane', 'settings') + ' hidden></div><div class="ed-detail-pane" data-pane="note"' + panel('pane', 'note') + ' hidden></div></section>' +
            '<section class="ed-detail-col" data-col="output"' + panel('col', 'output') + '><div class="ed-col-head">' +
            '<h3 data-ed-output-title>' + esc(t('easydrag.ui.detail_output')) + '</h3>' +
            '<div class="ed-seg ed-seg--small" role="radiogroup" aria-label="' + esc(t('easydrag.ui.detail_output')) + '" data-ed-subject-group hidden>' +
            '<button type="button" role="radio" data-ed-subject="output">' + esc(t('easydrag.ui.detail_output')) + '</button>' +
            '<button type="button" role="radio" data-ed-subject="params">' + esc(t('easydrag.ui.detail_resolved_params')) + '</button></div>' +
            '<div class="ed-col-tools"><div class="ed-seg ed-seg--small" role="radiogroup" aria-label="' + esc(t('easydrag.ui.output_view_label')) + '">' +
            ['tree', 'table', 'json'].map(v => '<button type="button" role="radio" data-ed-view="' + v + '">' + esc(t('easydrag.ui.view_' + v)) + '</button>').join('') + '</div>' +
            '<button type="button" class="ed-icon-btn" data-ed-copy-json aria-label="' + esc(t('easydrag.ui.copy_json')) + '" title="' + esc(t('easydrag.ui.copy_json')) + '" hidden>' + core.icon('copy') + '</button></div></div>' +
            '<div data-ed-child-slot></div><div class="ed-output-status"></div><div class="ed-output"></div></section>' +
            '</div></div></aside>');
        const host = ed.root.querySelector('.ed-body') || ed.root;
        host.appendChild(el);
        const dialog = el.querySelector('.ed-detail');
        const labelInput = el.querySelector('.ed-detail-label');

        function upstreamList() {
            const ids = ed.model.upstream(node.id);
            return sortedNodes(ed.model).filter(n => ids.has(n.id)).map(n => {
                const i = ed.model.info(n.type);
                return { key: n.key, label: n.label || (i && i.label) || n.type, icon: i ? i.icon : 'tool', cat: core.catOf(i), fields: ed.model.fieldsOf(n), nodeId: n.id };
            });
        }

        // runData is the data the input column offers: in the run view that run's own data
        // (runs.applyRunView), never the editor's last run.
        function runData() { return (ed.runView ? ed.runView.data : ed.lastRunData) || null; }

        function currentStep() { return (ed.run && ed.run.steps && ed.run.steps.get(node.id)) || null; }

        function sources() {
            const list = [];
            const data = runData();
            if (data) list.push({ id: 'last', label: data.label, roots: data.roots });
            list.push({ id: 'schema', label: t('easydrag.ui.input_schema'), roots: {} });
            if (!list.some(s => s.id === sourceId)) sourceId = list[0].id;
            return list;
        }

        function roots() {
            const s = sources().find(x => x.id === sourceId);
            return s ? s.roots : {};
        }

        function renderHead() {
            info = ed.model.info(node.type);
            el.querySelector('.ed-detail-tile').innerHTML = core.icon(info ? info.icon : 'tool');
            el.querySelector('.ed-detail-tile').dataset.cat = core.catOf(info);
            if (document.activeElement !== labelInput) labelInput.value = node.label || ''; if (labelInput.edLimit) labelInput.edLimit.update();
            labelInput.disabled = !!(ed.readonly || ed.runView);
            // A step that still carries its type's label names only its key (the label above says the type).
            el.querySelector('.ed-detail-type').innerHTML = info && node.label === info.label
                ? '<span class="ed-code">' + esc(node.key) + '</span>'
                : esc((info ? info.label : node.type) + ' · ' + node.key);
            const step = ed.run && ed.run.steps && ed.run.steps.get(node.id);
            el.querySelector('.ed-detail-status').innerHTML = step ? ED.status.label(t, ED.status.ofStep(step, !!ed.run && ed.run.mode === 'simulation')) : '';
            // One run at a time: "test this step" waits until the active run ended.
            const busy = !!(ed.run && !ed.run.view && !ed.run.stale && ED.runs && !ED.runs.isFinal(ed.run.status));
            el.querySelector('[data-ed-detail-test]').disabled = !!(ed.readonly || ed.runView || (info && info.trigger) || busy);
            el.querySelector('[data-ed-detail-test]').hidden = !!ed.isBlock;
            const list = sortedNodes(ed.model);
            const idx = list.findIndex(n => n.id === node.id);
            el.querySelector('[data-ed-nav="-1"]').disabled = idx <= 0;
            el.querySelector('[data-ed-nav="1"]').disabled = idx >= list.length - 1;
            dialog.setAttribute('aria-label', node.label || (info && info.label) || node.type);
        }

        function renderInput() {
            const host = el.querySelector('[data-col="input"]');
            shownData = runData();
            // The run view is read-only: its input tree gets a read-only ed (rows are neither
            // draggable nor clickable inserts) and no insert callback.
            const locked = !!ed.runView;
            const env = {
                ed: locked && !ed.readonly ? Object.assign(Object.create(ed), { readonly: true }) : ed, sources: sources(), sourceId, upstream: upstreamList(),
                onSource: id => { sourceId = id; if (form) form.refresh(node, roots()); },
                onTransform: locked ? null : source => {
                    if (closed || ed.readonly || ed.runView || transformDialog) return;
                    const target = mappingTargets().find(param => param.name === lastField);
                    if (!form || !target) { const select = el.querySelector('[data-ed-mapping-target]'); if (select) select.focus(); core.say(ed, t('easydrag.ui.mapping_choose_target')); return; }
                    if (flushPendingEdits() === false) return;
                    const model = ed.model, version = model.version, id = node.id, capturedNode = node, capturedForm = form, field = lastField, original = JSON.stringify(form.value ? form.value(field) : node.params[field]);
                    const current = () => !closed && !ed.readonly && !ed.runView && ed.model === model && model.version === version && node === capturedNode && model.node(id) === capturedNode && JSON.stringify(capturedForm.value ? capturedForm.value(field) : capturedNode.params[field]) === original && form === capturedForm && lastField === field && mappingTargets().some(param => param.name === field);
                    transformDialog = ED.transform.open(ed, Object.assign({}, source, { targetLabel: target.label || field, isCurrent: current, apply: expression => {
                        if (!current() || flushPendingEdits() === false || !current()) return false;
                        model.endCoalescing();
                        try { capturedForm.insert(field, expression); } finally { model.endCoalescing(); }
                        narrowTab = 'params'; applyNarrow();
                        requestAnimationFrame(() => { if (!closed && node.id === id && form === capturedForm) capturedForm.focus(field); });
                        return true;
                    } }));
                    if (transformDialog) { const owned = transformDialog; owned.done.then(() => { if (transformDialog === owned) transformDialog = null; }); }
                },
                onInsert: locked ? () => {} : ref => {
                    if (closed) return;
                    if (!form || !mappingTargets().some(p => p.name === lastField)) {
                        const target = el.querySelector('[data-ed-mapping-target]');
                        if (target) target.focus();
                        core.say(ed, t('easydrag.ui.mapping_choose_target'));
                        return;
                    }
                    form.insert(lastField, ref);
                    narrowTab = 'params';
                    applyNarrow();
                }
            };
            if (!mapping) {
                host.appendChild(core.el('<label class="ed-mapping-target">' + esc(t('easydrag.ui.mapping_target')) + '<select class="ed-input" data-ed-mapping-target></select><span class="ed-hint">' + esc(t('easydrag.ui.mapping_choose_target')) + '</span></label>'));
                mapping = ED.mapping.create(env); host.appendChild(mapping.el);
            }
            else mapping.refresh(env);
            renderMappingTarget();
        }

        function mappingTargets() {
            if (form && form.mappingTargets) return form.mappingTargets();
            return ((info && info.params) || []).filter(p => p.templatable && ED.forms.visible(p, node.params));
        }

        function renderMappingTarget() {
            const select = el.querySelector('[data-ed-mapping-target]');
            if (!select) return;
            const targets = mappingTargets();
            if (!targets.some(p => p.name === lastField)) lastField = null;
            const markup = '<option value="">' + esc(t('easydrag.ui.mapping_choose_target')) + '</option>' + targets.map(p => '<option value="' + esc(p.name) + '">' + esc(p.label || p.name) + '</option>').join('');
            if (select.innerHTML !== markup) select.innerHTML = markup;
            select.value = lastField || '';
            select.disabled = !!(ed.readonly || ed.runView || !targets.length);
        }

        function renderParams() {
            const host = el.querySelector('[data-pane="params"]');
            host.innerHTML = '';
            if (!info) {
                host.innerHTML = '<p class="ed-form-empty">' + esc(t('easydrag.ui.badge_unknown')) + '</p>';
                return;
            }
            const avail = info.availability || {};
            if (avail.state && avail.state !== 'available') {
                const detail = avail.code ? core.tr(t, 'easydrag.availability.' + avail.code, avail.reason || t('easydrag.ui.setup_hint')) : (avail.reason || t('easydrag.ui.setup_hint'));
                host.appendChild(core.el('<div class="ed-callout ed-callout--warn">' + core.icon('settings') + '<div><strong>' + esc(t('easydrag.ui.badge_needs_setup')) + '</strong><p>' + esc(detail) + '</p>' +
                    '<a class="ed-link" href="/config#' + esc(avail.config_section || 'tools') + '" target="_blank" rel="noopener">' + esc(t('easydrag.ui.setup_open')) + '</a></div></div>'));
            }
            if (info.description && !(ED.blockFields && ED.blockFields.handles(node.type))) host.appendChild(core.el('<p class="ed-detail-desc">' + esc(info.description) + '</p>'));
            const boundId = node.id;
            form = ED.forms.render({
                ed, node, info, upstream: upstreamList(), roots: roots(), issues: ed.issues,
                // id is the step the field was built for. A late blur must not write the step shown next.
                onChange: (name, value, id) => {
                    const target = id || boundId;
                    const apply = () => { if (ed.model.node(target)) ed.model.setParam(target, name, value); };
                    if (pendingFormEdits.has(name) && ed.sessionActionCommit) {
                        ed.sessionActionCommit(apply);
                        pendingFormEdits.delete(name);
                    } else apply();
                }
            });
            form.el.addEventListener('input', event => {
                const field = event.target.closest('[data-param]');
                if (field?.dataset.param) pendingFormEdits.add(field.dataset.param);
                ed.sessionActionEdit?.();
            });
            host.appendChild(form.el);
            renderMappingTarget();
            if (opts && opts.param) { const p = opts.param; opts = null; requestAnimationFrame(() => form.focus(p)); }
        }

        // The settings and the note belong to the node they were drawn for (id), not to the
        // node shown when a change event fires.
        function renderSettings() {
            const host = el.querySelector('[data-pane="settings"]');
            const id = node.id;
            const s = node.settings || {};
            const ro = !!(ed.readonly || ed.runView);
            const fenv = { t, esc, readonly: ro };
            const existingKey = host.querySelector('input.ed-code');
            // A refused or uncommitted key stays in the field. Rebuilding from the model would wipe it.
            if (existingKey && existingKey.dataset.edNode === id && existingKey.dataset.edDirty === '1') return;
            host.innerHTML = '';
            const keyId = 'ed-key-' + ed.windowId + '-' + id;
            const keyField = core.el('<div class="ed-field"><div class="ed-field-head"><label for="' + esc(keyId) + '">' + esc(t('easydrag.ui.settings_key')) + '</label></div>' +
                '<input class="ed-input ed-code" id="' + esc(keyId) + '" data-ed-node="' + esc(id) + '" value="' + esc(node.key) + '"' + (ro ? ' disabled' : '') + ' spellcheck="false"><p class="ed-hint">' + esc(t('easydrag.ui.settings_key_hint')) + '</p><p class="ed-error" role="alert" hidden></p></div>');
            const keyInput = keyField.querySelector('input');
            keyInput.addEventListener('input', () => { keyInput.dataset.edDirty = '1'; ed.sessionActionEdit?.(); });
            keyInput.addEventListener('change', () => { commitKey(); });
            host.appendChild(keyField);
            const onError = core.el('<div class="ed-field"><div class="ed-field-head"><label>' + esc(t('easydrag.ui.settings_on_error')) + '</label></div></div>');
            const allowedErrors = Array.isArray(info && info.error_modes) && info.error_modes.length ? info.error_modes : ['stop', 'continue', 'error_port'];
            const errorOptions = [
                { value: 'stop', label: t('easydrag.ui.on_error_stop') },
                { value: 'continue', label: t('easydrag.ui.on_error_continue') },
                { value: 'error_port', label: t('easydrag.ui.on_error_port') }
            ].filter(option => allowedErrors.includes(option.value));
            onError.appendChild(ED.fields.segmented(fenv, errorOptions,
                s.on_error || 'stop', v => ed.model.setSettings(id, { on_error: v === 'stop' ? undefined : v }), { label: t('easydrag.ui.settings_on_error') }));
            onError.appendChild(core.el('<p class="ed-hint">' + esc(t('easydrag.ui.settings_on_error_hint')) + '</p>'));
            host.appendChild(onError);
            const retry = core.el('<div class="ed-field ed-field--row"><label>' + esc(t('easydrag.ui.settings_retries')) +
                '<input type="number" min="0" max="5" class="ed-input" data-k="count" value="' + esc((s.retry && s.retry.count) || 0) + '"' + (ro ? ' disabled' : '') + '></label>' +
                '<label>' + esc(t('easydrag.ui.settings_retry_delay')) + '<input type="number" min="0" max="600" class="ed-input" data-k="delay_seconds" value="' + esc((s.retry && s.retry.delay_seconds) || 10) + '"' + (ro ? ' disabled' : '') + '></label>' +
                '<label>' + esc(t('easydrag.ui.settings_timeout')) + '<input type="number" min="0" max="3600" class="ed-input" data-k="timeout" value="' + esc(s.timeout_seconds || '') + '" placeholder="' + esc(t('easydrag.ui.settings_default')) + '"' + (ro ? ' disabled' : '') + '></label></div>');
            retry.addEventListener('change', () => {
                const current = ed.model.node(id); if (!current || ed.readonly || ed.runView) return;
                const count = ['component.call', 'component.each'].includes(current.type) ? Number((current.settings.retry || {}).count) || 0 : core.clamp(Number(retry.querySelector('[data-k="count"]').value) || 0, 0, 5);
                const delay = core.clamp(Number(retry.querySelector('[data-k="delay_seconds"]').value) || 0, 0, 600);
                const timeout = Number(retry.querySelector('[data-k="timeout"]').value) || undefined;
                ed.model.setSettings(id, { retry: count ? { count, delay_seconds: delay } : undefined, timeout_seconds: timeout });
            });
            host.appendChild(retry);
            if (['component.call', 'component.each'].includes(node.type)) {
                const count = retry.querySelector('[data-k="count"]'), delay = retry.querySelector('[data-k="delay_seconds"]');
                count.max = '0'; count.disabled = true; delay.disabled = true;
                retry.appendChild(core.el('<p class="ed-hint">' + esc(t('easydrag.ui.block_retry_hint')) + '</p>'));
                if (s.retry && s.retry.count) {
                    const reset = core.el('<button type="button" class="ed-btn" data-ed-block-reset-retry>' + esc(t('easydrag.ui.block_reset_retry')) + '</button>');
                    reset.disabled = ro; reset.addEventListener('click', () => { if (!ed.readonly && !ed.runView && ed.model.node(id)) { ed.model.setSettings(id, { retry: { count: 0 } }); renderSettings(); host.querySelector('[data-k="timeout"]').focus(); } });
                    retry.appendChild(reset);
                }
            }
            // WCAG 2.5.7 (U10): the step moves without dragging. Whole pixels; an empty or broken value
            // is refused and the current position shown again. Each change is one undo step.
            const pos = node.position || { x: 0, y: 0 };
            const posId = 'ed-pos-' + ed.windowId + '-' + id;
            const place = core.el('<div class="ed-field" data-ed-position><div class="ed-field-head"><label id="' + esc(posId) + '">' + esc(t('easydrag.ui.settings_position')) + '</label></div>' +
                '<div class="ed-input-unit ed-input-unit--pair" role="group" aria-labelledby="' + esc(posId) + '">' +
                '<label>' + esc(t('easydrag.ui.settings_position_x')) + ' <input type="number" step="1" class="ed-input" data-ed-pos="x" value="' + esc(pos.x) + '"' + (ro || ed.groups && !ed.groups.movable([id]).length ? ' disabled' : '') + '></label>' +
                '<label>' + esc(t('easydrag.ui.settings_position_y')) + ' <input type="number" step="1" class="ed-input" data-ed-pos="y" value="' + esc(pos.y) + '"' + (ro || ed.groups && !ed.groups.movable([id]).length ? ' disabled' : '') + '></label></div>' +
                '<p class="ed-hint">' + esc(t('easydrag.ui.settings_position_hint')) + '</p></div>');
            place.addEventListener('change', () => {
                const input = k => place.querySelector('[data-ed-pos="' + k + '"]');
                const current = ed.model.node(id);
                if (!current || ed.readonly || ed.runView || ed.groups && !ed.groups.movable([id]).length) return;
                const x = Number(input('x').value);
                const y = Number(input('y').value);
                if (input('x').value === '' || input('y').value === '' || !Number.isFinite(x) || !Number.isFinite(y)) {
                    input('x').value = String(current.position.x);
                    input('y').value = String(current.position.y);
                    return;
                }
                ed.model.moveNodes({ [id]: { x: Math.round(x), y: Math.round(y) } });
                const moved = ed.model.node(id);
                if (moved) { input('x').value = String(moved.position.x); input('y').value = String(moved.position.y); }
            });
            host.appendChild(place);
            const disabled = core.el('<div class="ed-field ed-field--inline"><label>' + esc(t('easydrag.ui.settings_disabled')) + '</label></div>');
            disabled.appendChild(ED.fields.toggle(fenv, !!s.disabled, () => ed.model.toggleDisabled([id]), t('easydrag.ui.settings_disabled')));
            host.appendChild(disabled);
            const titleId = 'ed-conns-' + ed.windowId + '-' + id;
            host.appendChild(core.el('<section class="ed-conns" data-ed-connections aria-labelledby="' + esc(titleId) + '">' +
                '<h3 class="ed-conns-title" id="' + esc(titleId) + '" tabindex="-1" data-ed-conns-title>' + esc(t('easydrag.ui.connections_title')) + '</h3>' +
                '<ul class="ed-conns-list" role="list"></ul><p class="ed-hint" data-ed-conns-empty hidden>' + esc(t('easydrag.ui.connections_none')) + '</p></section>'));
            renderConnections();
        }

        // ── connections of the step ─────────────────────────────────────────────

        // The settings pane ends with the step's connections, incoming first: the keyboard way to see
        // and remove a wire, or to put a step into it. The canvas offers these on hover only. The port
        // is the one the wire leaves (the other step's for an incoming wire, this step's for an outgoing one).
        function connectionRows() {
            const out = [];
            const name = n => n.label || n.type;
            const add = (e, dir) => {
                const from = ed.model.node(e.source.node);
                const to = ed.model.node(e.target.node);
                if (!from || !to) return;
                out.push({ id: e.id, dir, other: name(dir === 'in' ? from : to), from: name(from), to: name(to), port: ED.canvas.portLabel(t, from, e.source.port) });
            };
            ed.model.incoming(node.id).forEach(e => add(e, 'in'));
            ed.model.outgoing(node.id).forEach(e => add(e, 'out'));
            return out;
        }

        const connectionButtons = kind => Array.from(el.querySelectorAll('[data-ed-conn-' + kind + ']'));

        // focusConnection puts the focus on the button of that kind for the wire (still there), else on
        // the one now at the same place in the list (the next row, or the last), else on the heading.
        function focusConnection(kind, index, wire) {
            const list = connectionButtons(kind);
            const key = kind === 'remove' ? 'edConnRemove' : 'edConnInsert';
            const target = (wire && list.find(b => b.dataset[key] === wire)) || list[Math.min(index, list.length - 1)] || el.querySelector('[data-ed-conns-title]');
            if (target) target.focus({ preventScroll: true });
        }

        // renderConnections draws the rows again when they changed. A redraw replaces the button that has
        // the focus: the focus stays in the list.
        function renderConnections() {
            const section = el.querySelector('[data-ed-connections]');
            if (!section) return;
            const ro = !!(ed.readonly || ed.runView);
            const rows = connectionRows();
            const signature = JSON.stringify([ro, rows]);
            if (section.dataset.edSig === signature) return;
            section.dataset.edSig = signature;
            const active = document.activeElement;
            const held = ['remove', 'insert'].map(kind => ({ kind, at: connectionButtons(kind).indexOf(active) })).find(x => x.at >= 0);
            const wire = held ? (active.dataset.edConnRemove || active.dataset.edConnInsert) : '';
            const button = (r, kind, icon, text) => '<button type="button" class="ed-icon-btn" data-ed-conn-' + kind + '="' + esc(r.id) + '" title="' + esc(text) + '" aria-label="' + esc(text) + '">' + core.icon(icon) + '</button>';
            section.querySelector('ul').innerHTML = rows.map(r => '<li class="ed-conn" data-ed-conn="' + esc(r.id) + '" data-ed-conn-dir="' + r.dir + '">' +
                '<span class="ed-conn-text">' + esc(t(r.dir === 'in' ? 'easydrag.ui.connections_from' : 'easydrag.ui.connections_to', { name: r.other })) + '</span>' +
                '<span class="ed-chip ed-chip--muted ed-conn-port">' + esc(r.port) + '</span>' +
                (ro ? '' : button(r, 'insert', 'plus', t('easydrag.ui.connections_insert', { from: r.from, to: r.to })) + button(r, 'remove', 'x', t('easydrag.ui.connections_remove', { from: r.from, to: r.to }))) +
                '</li>').join('');
            section.querySelector('[data-ed-conns-empty]').hidden = rows.length > 0;
            if (held) focusConnection(held.kind, held.at, wire);
        }

        // A typed note is saved 400 ms after the last key, or at once when the view moves to
        // another node or closes (flushNote).
        let pendingNote = null;
        const saveNote = core.debounce(() => flushNote(), 400);

        function flushNote() {
            saveNote.cancel();
            if (!pendingNote) return;
            const { id, value } = pendingNote;
            // Keep the text when the step is already gone so the caller can refuse the switch.
            if (!ed.model.node(id)) return;
            pendingNote = null;
            const commit = () => ed.model.setSettings(id, { notes: value || undefined });
            if (ed.sessionActionCommit) ed.sessionActionCommit(commit); else commit();
        }

        // commitKey writes the key field. A refused key stays on screen and flushPendingEdits
        // returns false; nothing puts the previous key back into the input.
        function commitKey() {
            const keyInput = el.querySelector('[data-pane="settings"] input.ed-code');
            if (!keyInput || keyInput.disabled) return true;
            // The settings pane is not rebuilt on another tab. Its input still names the step
            // it was drawn for, and a hidden field from that step must not write the step shown now.
            const id = keyInput.dataset.edNode;
            if (id !== node.id) return true;
            const current = ed.model.node(id);
            if (!current) return false;
            const err = keyInput.closest('.ed-field').querySelector('.ed-error');
            if (keyInput.value.trim() === current.key) {
                keyInput.dataset.edInvalid = '';
                keyInput.dataset.edDirty = '';
                if (err) { err.hidden = true; err.textContent = ''; }
                return true;
            }
            const commit = () => ed.model.setKey(id, keyInput.value.trim());
            const res = keyInput.dataset.edDirty === '1' && ed.sessionActionCommit
                ? ed.sessionActionCommit(commit)
                : commit();
            if (!res.ok) {
                keyInput.dataset.edInvalid = '1';
                keyInput.dataset.edDirty = '1';
                if (err) {
                    err.hidden = false;
                    err.textContent = core.tr(t, 'easydrag.ui.key_' + res.reason, t('easydrag.ui.key_invalid'));
                }
                return false;
            }
            keyInput.dataset.edInvalid = '';
            keyInput.dataset.edDirty = '';
            if (err) { err.hidden = true; err.textContent = ''; }
            return true;
        }

        // flushPendingEdits writes a buffered field and the debounced note before save, test,
        // publish, switch, run view or leave. False means the text is still in the inputs.
        function flushPendingEdits() {
            let ok = true;
            flushNote();
            if (pendingNote) ok = false;
            if (form && typeof form.flush === 'function') {
                if (form.flush() === false) ok = false;
                else pendingFormEdits.clear();
            }
            if (!commitKey()) ok = false;
            return ok;
        }

        function hasPendingEdits() {
            const current = ed.model.node(node.id);
            if (!current) return !!pendingNote && pendingNote.id === node.id;
            const settings = current.settings || {};
            const noteInput = el.querySelector('[data-pane="note"] textarea');
            const note = pendingNote && pendingNote.id === node.id ? pendingNote.value : noteInput?.value;
            if (note != null && note !== String(settings.notes || '')) return true;
            const keyInput = el.querySelector('[data-pane="settings"] input.ed-code');
            if (keyInput && keyInput.dataset.edNode === node.id && keyInput.dataset.edDirty === '1' && keyInput.value.trim() !== current.key) return true;
            if (labelInput && labelInput.value !== (current.label || '')) return true;
            return pendingFormEdits.size > 0;
        }

        function renderNote() {
            const host = el.querySelector('[data-pane="note"]');
            const ro = !!(ed.readonly || ed.runView);
            if (host.querySelector('textarea') && document.activeElement === host.querySelector('textarea')) return;
            const id = node.id;
            host.innerHTML = '<textarea class="ed-input ed-note" rows="10" aria-label="' + esc(t('easydrag.ui.detail_note')) + '" placeholder="' + esc(t('easydrag.ui.note_placeholder')) + '"' + (ro ? ' disabled' : '') + '>' + esc((node.settings || {}).notes || '') + '</textarea>';
            host.querySelector('textarea').addEventListener('input', (event) => { pendingNote = { id, value: event.target.value }; ed.sessionActionEdit?.(); saveNote(); });
        }

        function renderOutput() {
            const step = currentStep();
            const childSlot = el.querySelector('[data-ed-child-slot]');
            if (ed.childHistory) ed.childHistory.detach(childSlot);
            childSlot.innerHTML = ED.childHistory ? ED.childHistory.actionMarkup(ed, step, node.type) : '';
            const simulation = !!(ed.run && ed.run.mode === 'simulation');
            const status = el.querySelector('.ed-output-status');
            const out = el.querySelector('.ed-output');
            const hasParams = !!(step && step.params != null && typeof step.params === 'object');
            if (!hasParams && outputSubject === 'params') outputSubject = 'output';
            const subjGroup = el.querySelector('[data-ed-subject-group]');
            const titleEl = el.querySelector('[data-ed-output-title]');
            const copyBtn = el.querySelector('[data-ed-copy-json]');
            if (subjGroup) subjGroup.hidden = !hasParams;
            if (titleEl) titleEl.hidden = hasParams;
            if (copyBtn) copyBtn.hidden = !step || (step.status === 'error' && outputSubject === 'output');
            el.querySelectorAll('[data-ed-subject]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.edSubject === outputSubject)));
            // A new result of the same node keeps the scroll position; another node starts at the top.
            const scroll = shownNode === node.id ? out.scrollTop || 0 : 0;
            shownStep = step;
            shownNode = node.id;
            el.querySelectorAll('[data-ed-view]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.edView === outputView)));
            if (!step) {
                status.innerHTML = '';
                out.innerHTML = '<div class="ed-output-empty">' + core.icon('flask') + '<p>' + esc(t('easydrag.ui.output_none')) + '</p></div>';
                return;
            }
            const parts = [ED.status.label(t, ED.status.ofStep(step, !!simulation))];
            if (simulation) parts.push('<span class="ed-chip ed-chip--muted">' + esc(t('easydrag.ui.simulation_title')) + '</span>');
            if (step.duration_ms) parts.push(esc(core.fmt.duration(step.duration_ms)));
            if (!simulation && step.output && step.output.tokens) parts.push(esc(t('easydrag.ui.output_tokens', { count: (step.output.tokens.input || 0) + (step.output.tokens.output || 0) })));
            if (step.item_count) parts.push(esc(t('easydrag.ui.output_items', { count: step.item_count })));
            if (step.output_truncated) parts.push('<span class="ed-chip ed-chip--warn">' + esc(t('easydrag.ui.output_truncated')) + '</span>');
            if (step.effect_uncertain) parts.push('<span class="ed-chip ed-chip--muted" title="' + esc(t('easydrag.ui.step_effect_uncertain_hint')) + '">' + ED.status.label(t, ED.status.of('effect_uncertain', 'effect')) + '</span>');
            status.innerHTML = parts.join(' · ');
            if (step.status === 'error' && outputSubject === 'output') {
                out.innerHTML = '<div class="ed-callout ed-callout--error">' + core.icon('alert') + '<div><strong>' + esc(t('easydrag.ui.output_error')) + '</strong><p>' + esc(core.stepErrorText(t, step)) + '</p></div></div>';
                return;
            }
            const payload = outputSubject === 'params' && hasParams ? step.params : (step.output || {});
            const text = outputSubject === 'output' && outputView !== 'json' ? previewText(payload, ed.model.fieldsOf(node)) : '';
            // A fixture can name any existing file. Simulation presents its metadata as inert
            // JSON only; never resolve it into a real file link or thumbnail/media request.
            const fileList = outputSubject === 'output' && !simulation ? files(payload) : [];
            let html = text ? '<section class="ed-result-preview"><h4>' + esc(t('easydrag.ui.output_preview')) + '</h4><p>' + esc(text) + '</p></section>' : '';
            if (node.type === 'component.each' && outputSubject === 'output' && ED.batches) html += ED.batches.resultMarkup(ed, step, outputView === 'json');
            html += fileList.map(f => {
                const mime = String(f.mime || '');
                const url = safeFileUrl(f.web_path);
                const media = !url ? '' : mime.startsWith('image/') ? '<img src="' + esc(url) + '" alt="" loading="lazy">'
                    : mime.startsWith('audio/') ? '<audio controls preload="none" src="' + esc(url) + '"></audio>'
                    : mime === 'application/pdf' ? '<img class="ed-pdf-thumb" data-pdf="' + esc(url) + '" data-pdf-version="' + esc((f.size || '') + '|' + (step.finished_at || '')) + '" alt="" hidden>' : '';
                return '<div class="ed-file-card">' + media + '<div class="ed-file-meta">' + core.icon('file-text') + '<span>' + esc(f.name || f.path || '') + '</span>' +
                    (f.size ? '<span class="ed-muted">' + esc(core.fmt.bytes(f.size)) + '</span>' : '') +
                    (url ? '<a class="ed-link" href="' + esc(url) + '" target="_blank" rel="noopener">' + esc(t('easydrag.ui.output_open')) + '</a>' : '') + '</div></div>';
            }).join('');
            if (outputView === 'json') html += '<pre class="ed-code ed-output-json">' + esc(JSON.stringify(capped(payload), null, 2)) + '</pre>';
            else if (outputView === 'table') {
                const table = tableOf(payload);
                html += table ? '<div class="ed-table-wrap"><table class="ed-table"><thead><tr>' + table.cols.map(c => '<th>' + esc(c) + '</th>').join('') + '</tr></thead><tbody>' +
                    table.rows.map(r => '<tr>' + table.cols.map(c => '<td>' + esc(ED.mapping.preview(r ? r[c] : null)) + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>' +
                    (table.total > table.rows.length ? '<p class="ed-hint">' + esc(t('easydrag.ui.tree_more', { count: table.total - table.rows.length })) + '</p>' : '')
                    : '<p class="ed-hint">' + esc(t('easydrag.ui.output_no_table')) + '</p>';
            } else html += '<div class="ed-json-tree">' + jsonTree(payload, esc) + '</div>';
            out.innerHTML = html;
            out.scrollTop = scroll;
            // PDF thumbnails come from the cache (pdf.js renders each file version once). Without
            // pdf.js, or when it fails, the card keeps its "open" link only (no embedded frame for
            // files from step output).
            out.querySelectorAll('img[data-pdf]').forEach(img => {
                pdfThumb(img.dataset.pdf, img.dataset.pdfVersion).then(src => {
                    if (!out.contains(img)) return; // redrawn meanwhile
                    if (!src) { img.remove(); return; }
                    img.src = src;
                    img.hidden = false;
                });
            });
        }

        function applyPane() {
            el.querySelectorAll('[data-ed-pane]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.edPane === pane)));
            el.querySelectorAll('.ed-detail-pane').forEach(p => { p.hidden = p.dataset.pane !== pane; });
            if (pane === 'settings') { renderSettings(); renderConnections(); }
            if (pane === 'note') renderNote();
        }

        // The inspector is one column at every width (the Input / Parameters / Output tabs).
        // Under PANE_BREAK the editor shows that column or the graph, not both.
        function syncPane() {
            const width = ed.root.getBoundingClientRect().width;
            ed.root.classList.toggle('is-inspector', width > 0 && width < PANE_BREAK);
        }

        function applyNarrow() {
            dialog.classList.add('is-narrow');
            dialog.classList.toggle('is-mapping-wide', el.getBoundingClientRect().width >= 640 && narrowTab !== 'output');
            el.querySelectorAll('[data-ed-narrow]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.edNarrow === narrowTab)));
            el.querySelectorAll('.ed-detail-col').forEach(c => { c.classList.toggle('is-active', c.dataset.col === narrowTab); });
            syncPane();
        }

        bag.listen(window, 'resize', () => { applyNarrow(); });
        bag.listen(document, 'fullscreenchange', () => { applyNarrow(); });

        function renderAll() {
            renderHead();
            renderInput();
            renderParams();
            applyPane();
            renderOutput();
            applyNarrow();
        }

        function go(delta) {
            const list = sortedNodes(ed.model);
            const idx = list.findIndex(n => n.id === node.id);
            const next = list[idx + delta];
            if (!next) return;
            if (flushPendingEdits() === false) return;
            if (transformDialog) { transformDialog.close(); transformDialog = null; }
            node = next;
            lastField = null;
            mapping = null;
            el.querySelector('[data-col="input"]').innerHTML = '';
            if (pane !== 'settings') {
                const settingsHost = el.querySelector('[data-pane="settings"]');
                if (settingsHost) settingsHost.innerHTML = '';
            }
            ed.selection.clear();
            ed.selection.add(node.id);
            ed.bus.emit('selection', ed.selection);
            renderAll();
        }

        // force closes even when a field is invalid (the step was deleted). Otherwise the
        // typed text stays and the inspector stays open.
        function closeSelf(force) {
            if (!force && flushPendingEdits() === false) return;
            close(ed);
        }

        // stepGroup moves to the next tab or radio of a group and selects it.
        function stepGroup(group, item, delta) {
            const items = Array.from(group.querySelectorAll('[role="tab"], [role="radio"]')).filter(b => !b.disabled);
            const next = items[(items.indexOf(item) + delta + items.length) % items.length];
            if (next && next !== item) { next.focus(); next.click(); }
        }

        bag.listen(el, 'focusin', (event) => {
            const field = event.target.closest && event.target.closest('.ed-field[data-param]');
            if (field && mappingTargets().some(p => p.name === field.dataset.param)) { lastField = field.dataset.param; renderMappingTarget(); }
        });
        bag.listen(el, 'change', event => {
            if (event.target.matches('[data-ed-mapping-target]')) lastField = event.target.value || null;
        });
        bag.listen(el, 'dragover', (event) => {
            if (!event.target.closest('[data-ed-narrow="params"]') || !event.dataTransfer ||
                !Array.from(event.dataTransfer.types).includes('application/x-easydrag-ref')) return;
            event.preventDefault();
            narrowTab = 'params';
            applyNarrow();
        });
        bag.listen(el, 'click', (event) => {
            const nav = event.target.closest('[data-ed-nav]');
            if (nav) { go(Number(nav.dataset.edNav)); return; }
            if (event.target.closest('[data-ed-detail-back]') || event.target.closest('[data-ed-detail-close]')) { closeSelf(); return; }
            const size = event.target.closest('[data-ed-detail-size]');
            // the desktop closes context menus on a document click; the opening click must not reach it
            if (size) { event.stopPropagation(); ed.bus.emit('panel-size-menu', { kind: 'inspector', anchor: size }); return; }
            if (event.target.closest('[data-ed-detail-test]')) { ed.bus.emit('node-test', { nodeId: node.id }); return; }
            const rm = event.target.closest('[data-ed-conn-remove]');
            if (rm) { if (!ed.readonly && !ed.runView) core.removeConnection(ed, rm.dataset.edConnRemove); return; }
            const ins = event.target.closest('[data-ed-conn-insert]');
            if (ins) {
                const index = connectionButtons('insert').indexOf(ins);
                if (!ed.readonly && !ed.runView) ED.palette.requestInsert(ed, ins.dataset.edConnInsert, ins, { restoreFocus: () => focusConnection('insert', index) });
                return;
            }
            const p = event.target.closest('[data-ed-pane]');
            if (p) { pane = p.dataset.edPane; applyPane(); return; }
            const nt = event.target.closest('[data-ed-narrow]');
            if (nt) { narrowTab = nt.dataset.edNarrow; applyNarrow(); return; }
            const subj = event.target.closest('[data-ed-subject]');
            const children = event.target.closest('[data-ed-child-open]');
            if (children && ed.childHistory) { ed.childHistory.open(currentStep(), { host: el.querySelector('[data-ed-child-slot]'), opener: children }); return; }
            if (subj) { outputSubject = subj.dataset.edSubject; renderOutput(); return; }
            if (event.target.closest('[data-ed-copy-json]')) {
                const step = currentStep();
                if (!step) return;
                const payload = outputSubject === 'params' && step.params != null ? step.params : (step.output || {});
                const json = JSON.stringify(capped(payload), null, 2);
                const copyButton = event.target.closest('[data-ed-copy-json]'); const failed = () => ed.ctx.notify({ title: t('easydrag.ui.copy_json'), message: t('easydrag.ui.copy_json_failed'), type: 'error' });
                if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') navigator.clipboard.writeText(json).then(() => { ED.kit.flash(copyButton, t('easydrag.ui.copy_json_done')); core.say(ed, t('easydrag.ui.copy_json_done')); }, failed);
                else failed();
                return;
            }
            const v = event.target.closest('[data-ed-view]');
            if (v) { outputView = v.dataset.edView; renderOutput(); }
        });
        bag.listen(el, 'keydown', (event) => {
            // Tab leaves normally; Escape closes from chrome, never from an active field.
            if (event.defaultPrevented || event.isComposing || core.isEditable(event.target)) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                closeSelf();
                return;
            }
            if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
            const delta = event.key === 'ArrowRight' ? 1 : -1;
            // In a tab or radio group the arrows move within the group, not to another node.
            const item = event.target.closest('[role="tab"], [role="radio"]');
            const group = item && item.closest('[role="tablist"], [role="radiogroup"]');
            if (group) { event.preventDefault(); stepGroup(group, item, delta); return; }
            if (event.target.closest('.ed-tree')) return;
            event.preventDefault();
            go(delta);
        });
        bag.listen(labelInput, 'input', () => ed.model.setLabel(node.id, labelInput.value)); bag.add(ED.kit.limit(labelInput, { max: 80, counter: false, count: value => Array.from(value).length, t }).detach);
        bag.add(ed.bus.on('model', change => {
            const current = ed.model.node(node.id);
            if (!current) { closeSelf(true); return; }
            node = current;
            renderHead();
            if (form && (change.nodes.includes(node.id) || change.kind !== 'change')) form.refresh(node, roots(), ed.issues);
            renderMappingTarget();
            if (pane === 'settings' && change.nodes.includes(node.id) && !el.querySelector('[data-pane="settings"]').contains(document.activeElement)) renderSettings();
            // A wire added or removed, also one that touches no step (an undo of a disconnect), or a
            // neighbour renamed: the connections list follows whatever the settings pane does.
            if (pane === 'settings') renderConnections();
        }));
        // refreshData shows new run data in the input tree and the form previews.
        function refreshData() {
            if (runData() === shownData) return;
            if (mapping) renderInput();
            if (form) form.refresh(node, roots(), ed.issues);
        }
        bag.add(ed.bus.on('run', () => {
            renderHead();
            if (currentStep() !== shownStep) renderOutput();
            refreshData();
        }));
        bag.add(ed.bus.on('last-run', refreshData));
        bag.add(ed.bus.on('schema', () => { if (mapping) renderInput(); renderMappingTarget(); }));
        bag.add(ed.bus.on('issues', () => { if (form) form.refresh(node, roots(), ed.issues); }));
        const narrowFrame = core.frame(applyNarrow);
        const ro = new ResizeObserver(() => narrowFrame.request());
        ro.observe(ed.root);
        ro.observe(el);
        bag.add(() => { ro.disconnect(); narrowFrame.cancel(); });

        // ed.detail exists before the first render, so a render that throws still closes cleanly.
        let closed = false;
        ed.detail = {
            nodeId: () => node.id,
            // flushNote writes a note still waiting for its 400 ms into the draft (editor.leave()).
            flushNote: () => flushNote(),
            // Editor calls this before save, test, publish, switch, run view and leave.
            flushPendingEdits: () => flushPendingEdits(),
            hasPendingEdits,
            close: () => {
                if (closed) return;
                closed = true;
                if (transformDialog) { transformDialog.close(); transformDialog = null; }
                if (ed.childHistory) ed.childHistory.detach(el);
                try { flushPendingEdits(); } catch (err) { console.error('EasyDrag inspector flush failed', err); }
                bag.dispose();
                ed.root.classList.remove('is-inspector');
                el.remove(); // a panel in the body's row: an invisible one kept its width and left an empty strip beside the next inspector
                ed.detail = null;
                ed.bus.emit('detail-closed', node.id);
            }
        };
        try {
            renderAll();
            ed.bus.emit('detail-opened', el);
        } catch (err) {
            console.error('EasyDrag detail view failed', err);
            ed.detail.close();
            return null;
        }
        // The label field takes focus; in the run view (label disabled) the close button does.
        if (!(opts && opts.param)) (labelInput.disabled ? el.querySelector('[data-ed-detail-close]') : labelInput).focus({ preventScroll: true });
        requestAnimationFrame(() => el.classList.add('is-open'));
        return ed.detail;
    }

    function close(ed) { if (ed.detail) ed.detail.close(); }

    ED.detail = { open, close, jsonTree, safeFileUrl, previewText, recordValueMarkup };
})();

// EasyDrag output view: what a step delivered, as Vorschau (tree) / Tabelle / JSON with its result
// preview, file cards and status line. The inspector's output column and the docked result panel
// mount the same view, so both keep the same bounds and the same safety rules: step output is
// untrusted, a simulation is shown as inert data and only same-origin files under /files/ are linked.
//
//   const view = ED.output.mount(ed, host);       // writes its markup into host, listens on host
//   view.show({ node, step, simulation });        // step: a run step or null; simulation defaults to ed.run's mode
//   view.step();                                  // the step object drawn last (run events replace it)
//   view.dispose();                               // removes the listeners and closes an open child run
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};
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
        if (!total) return '<span class="ed-json-null">' + (keys ? '{}' : '[]') + '</span>'; // nothing to unfold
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
        if (value === undefined) return '<p class="ed-hint">' + esc(t('easydrag.ui.value_none')) + '</p>';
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

    function mount(ed, host) {
        const core = ED.core;
        const { t, esc } = ed;
        const bag = core.bag();
        let outputView = 'tree';
        let outputSubject = 'output';
        let current = { node: null, step: null, simulation: false };
        let shownStep;
        let shownNode = null;
        host.innerHTML = '<div class="ed-col-head"><h3 data-ed-output-title>' + esc(t('easydrag.ui.detail_output')) + '</h3>' +
                '<div class="ed-seg ed-seg--small" role="radiogroup" aria-label="' + esc(t('easydrag.ui.detail_output')) + '" data-ed-subject-group hidden>' +
                '<button type="button" role="radio" data-ed-subject="output">' + esc(t('easydrag.ui.detail_output')) + '</button>' +
                '<button type="button" role="radio" data-ed-subject="params">' + esc(t('easydrag.ui.detail_resolved_params')) + '</button></div>' +
                '<div class="ed-col-tools"><div class="ed-seg ed-seg--small" role="radiogroup" aria-label="' + esc(t('easydrag.ui.output_view_label')) + '">' +
                ['tree', 'table', 'json'].map(v => '<button type="button" role="radio" data-ed-view="' + v + '">' + esc(t('easydrag.ui.view_' + v)) + '</button>').join('') + '</div>' +
                '<button type="button" class="ed-icon-btn" data-ed-copy-json aria-label="' + esc(t('easydrag.ui.copy_json')) + '" title="' + esc(t('easydrag.ui.copy_json')) + '" hidden>' + core.icon('copy') + '</button></div></div>' +
                '<div data-ed-child-slot></div><div class="ed-output-status"></div><div class="ed-output"></div>';

        function render() {
            const { node, step } = current;
            const childSlot = host.querySelector('[data-ed-child-slot]');
            if (ed.childHistory) ed.childHistory.detach(childSlot);
            childSlot.innerHTML = ED.childHistory ? ED.childHistory.actionMarkup(ed, step, node.type) : '';
            const simulation = current.simulation;
            const status = host.querySelector('.ed-output-status');
            const out = host.querySelector('.ed-output');
            const hasParams = !!(step && step.params != null && typeof step.params === 'object');
            if (!hasParams && outputSubject === 'params') outputSubject = 'output';
            const subjGroup = host.querySelector('[data-ed-subject-group]');
            const titleEl = host.querySelector('[data-ed-output-title]');
            const copyBtn = host.querySelector('[data-ed-copy-json]');
            if (subjGroup) subjGroup.hidden = !hasParams;
            if (titleEl) titleEl.hidden = hasParams;
            if (copyBtn) copyBtn.hidden = !step || (step.status === 'error' && outputSubject === 'output');
            host.querySelectorAll('[data-ed-subject]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.edSubject === outputSubject)));
            // A new result of the same node keeps the scroll position; another node starts at the top.
            const scroll = shownNode === node.id ? out.scrollTop || 0 : 0;
            shownStep = step;
            shownNode = node.id;
            host.querySelectorAll('[data-ed-view]').forEach(b => b.setAttribute('aria-checked', String(b.dataset.edView === outputView)));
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

        function show(next) {
            const simulation = next.simulation === undefined ? !!(ed.run && ed.run.mode === 'simulation') : !!next.simulation;
            current = { node: next.node, step: next.step || null, simulation };
            render();
        }

        bag.listen(host, 'click', event => {
            if (!current.node) return;
            const subj = event.target.closest('[data-ed-subject]');
            const children = event.target.closest('[data-ed-child-open]');
            if (children && ed.childHistory) { ed.childHistory.open(current.step, { host: host.querySelector('[data-ed-child-slot]'), opener: children }); return; }
            if (subj) { outputSubject = subj.dataset.edSubject; render(); return; }
            const copyButton = event.target.closest('[data-ed-copy-json]');
            if (copyButton) {
                const step = current.step;
                if (!step) return;
                const payload = outputSubject === 'params' && step.params != null ? step.params : (step.output || {});
                const json = JSON.stringify(capped(payload), null, 2);
                const failed = () => ed.ctx.notify({ title: t('easydrag.ui.copy_json'), message: t('easydrag.ui.copy_json_failed'), type: 'error' });
                if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') navigator.clipboard.writeText(json).then(() => { ED.kit.flash(copyButton, t('easydrag.ui.copy_json_done')); core.say(ed, t('easydrag.ui.copy_json_done')); }, failed);
                else failed();
                return;
            }
            const v = event.target.closest('[data-ed-view]');
            if (v) { outputView = v.dataset.edView; render(); }
        });
        // The arrows move within a radio group and select, as in every group of the editor.
        bag.listen(host, 'keydown', event => {
            if (event.defaultPrevented || event.isComposing || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
            const item = event.target.closest('[role="radio"]');
            const group = item && item.closest('[role="radiogroup"]');
            if (!group) return;
            event.preventDefault();
            const items = Array.from(group.querySelectorAll('[role="radio"]')).filter(b => !b.disabled);
            const next = items[(items.indexOf(item) + (event.key === 'ArrowRight' ? 1 : -1) + items.length) % items.length];
            if (next && next !== item) { next.focus(); next.click(); }
        });

        return {
            show,
            step: () => shownStep,
            dispose() {
                if (ed.childHistory) ed.childHistory.detach(host.querySelector('[data-ed-child-slot]') || host);
                bag.dispose();
            }
        };
    }

    ED.output = { mount, jsonTree, safeFileUrl, recordValueMarkup, previewText };
})();

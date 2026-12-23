// EasyDrag start page frame: the header with its live counts and the "…" menu, the attention strip
// (only when something needs the user), the one tool row (search, status, "View") and the two
// in-page panels. easydrag-home.js keeps the flows, the requests and the choices.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};
    const FILTERS = ['all', 'active', 'inactive', 'drafts', 'errors'];
    let panelCount = 0;

    // matches is the one rule of a status segment: the list and its count use it.
    function matches(flow, filter) {
        if (filter === 'active') return !!flow.enabled;
        // "Paused" (the stored filter id stays "inactive"): published and switched off. A flow that
        // was never published is not paused; it shows under All.
        if (filter === 'inactive') return !!flow.published && !flow.enabled;
        if (filter === 'drafts') return !flow.published || !!flow.has_unpublished_changes;
        // Cancelled is not an error. Only last_run.status "error" counts.
        if (filter === 'errors') return !!flow.last_run && flow.last_run.status === 'error';
        return true;
    }

    // markup is the header, the attention strip and the tool row. filter is the stored segment.
    function markup(app, filter) {
        const core = ED.core;
        const { t, esc } = app;
        const uid = ++panelCount;
        const item = (attribute, icon, label, extra, cls) => '<button type="button" class="ed-home-menu-item' + (cls ? ' ' + cls : '') + '" ' + attribute + '>' +
            core.icon(icon) + '<span>' + esc(label) + '</span>' + (extra || '') + '</button>';
        const field = (label, control) => '<label class="ed-home-field"><span>' + esc(label) + '</span>' + control + '</label>';
        const view = (id, icon, label) => '<button type="button" role="radio" data-ed-library-view="' + id + '" aria-checked="' + (id === 'cards') + '">' + core.icon(icon) + '<span>' + esc(label) + '</span></button>';
        return '<header class="ed-home-hero">' +
            '<div class="ed-home-brand"><h1>EasyDrag</h1><p class="ed-home-counts" data-ed-home-counts></p></div>' +
            '<div class="ed-home-actions">' +
            '<button type="button" class="ed-btn ed-home-describe" data-ed-authoring>' + core.icon('sparkles') + '<span>' + esc(t('easydrag.ui.home_describe')) + '</span></button>' +
            '<button type="button" class="ed-btn ed-btn--primary ed-home-new" data-ed-new>' + core.icon('plus') + '<span>' + esc(t('easydrag.ui.home_new')) + '</span></button>' +
            '<button type="button" class="ed-btn ed-home-more" data-ed-home-more aria-expanded="false" aria-controls="ed-home-more-' + uid + '" aria-label="' + esc(t('easydrag.ui.more')) + '" title="' + esc(t('easydrag.ui.more')) + '">' + core.icon('dots') +
            '<span class="ed-home-badge" data-ed-home-approvals hidden></span></button>' +
            '<input type="file" accept=".json,.easydrag.json,application/json" hidden data-ed-import-file data-vd-picker="easydrag" data-vd-picker-path="Documents">' +
            '<input type="file" accept=".easydrag-pack.json,.json,application/json" hidden data-ed-pack-import-file data-vd-picker="easydrag" data-vd-picker-path="Documents"></div>' +
            '<div class="ed-home-panel ed-home-panel--more" id="ed-home-more-' + uid + '" data-ed-home-more-panel hidden>' +
            item('data-ed-authoring', 'sparkles', t('easydrag.ui.home_describe'), '', 'ed-home-phone-only') +
            item('data-ed-import', 'upload', t('easydrag.ui.home_import')) +
            item('data-ed-pack-import', 'download', t('easydrag.ui.pack_import')) +
            item('data-ed-approval-inbox', 'check', t('easydrag.ui.approval_inbox'), '<span class="ed-home-badge" data-ed-home-approvals hidden></span>') +
            '</div></header>' +
            '<div class="ed-pack-status" data-ed-pack-status hidden role="status" aria-live="polite"></div>' +
            '<section class="ed-attention" data-ed-home-attention aria-label="' + esc(t('easydrag.ui.home_attention_label')) + '" hidden></section>' +
            '<div class="ed-home-toolbar">' +
            '<div class="ed-search">' + core.icon('search') + '<input type="search" maxlength="4000" placeholder="' + esc(t('easydrag.ui.home_search')) + '" aria-label="' + esc(t('easydrag.ui.home_search')) + '" enterkeyhint="search" inputmode="search" data-ed-home-search></div>' +
            '<div class="ed-home-view" data-ed-library-tools>' +
            '<button type="button" class="ed-btn ed-home-view-btn" data-ed-home-view aria-expanded="false" aria-controls="ed-home-view-' + uid + '">' + core.icon('adjustments') + '<span>' + esc(t('easydrag.ui.home_view')) + '</span>' +
            '<span class="ed-home-dot" data-ed-home-dot hidden><span class="ed-sr-only">' + esc(t('easydrag.ui.home_view_changed')) + '</span></span></button>' +
            '<div class="ed-home-panel ed-home-panel--view" id="ed-home-view-' + uid + '" data-ed-home-view-panel hidden>' +
            field(t('easydrag.ui.home_sort'), '<select class="ed-input ed-input--small ed-home-sort" data-ed-home-sort>' +
                '<option value="updated">' + esc(t('easydrag.ui.home_sort_updated')) + '</option>' +
                '<option value="last_run">' + esc(t('easydrag.ui.home_sort_last_run')) + '</option>' +
                '<option value="name">' + esc(t('easydrag.ui.home_sort_name')) + '</option></select>') +
            '<div class="ed-seg ed-home-viewseg" role="radiogroup" aria-label="' + esc(t('easydrag.ui.library_view')) + '">' + view('cards', 'grid', t('easydrag.ui.library_cards')) + view('list', 'list', t('easydrag.ui.library_list')) + '</div>' +
            '<button type="button" class="ed-home-check" aria-pressed="false" data-ed-library-favorites>' + core.icon('star') + '<span>' + esc(t('easydrag.ui.library_favorites')) + '</span><i aria-hidden="true">' + core.icon('check') + '</i></button>' +
            '<div data-ed-home-organization></div>' +
            '<div class="ed-library-saved"><label class="ed-home-field"><span>' + esc(t('easydrag.ui.library_saved_filters')) + '</span><span class="ed-library-presets">' +
            '<select class="ed-input ed-input--small" data-ed-library-filter aria-label="' + esc(t('easydrag.ui.library_saved_filters')) + '"></select>' +
            '<button type="button" class="ed-icon-btn" data-ed-library-save aria-label="' + esc(t('easydrag.ui.library_filter_save')) + '" title="' + esc(t('easydrag.ui.library_filter_save')) + '">' + core.icon('plus') + '</button>' +
            '<button type="button" class="ed-icon-btn" data-ed-library-delete disabled aria-label="' + esc(t('easydrag.ui.library_filter_delete')) + '" title="' + esc(t('easydrag.ui.library_filter_delete')) + '">' + core.icon('trash') + '</button></span></label></div>' +
            '<p class="ed-hint ed-home-local" data-ed-library-local>' + esc(t('easydrag.ui.library_local')) + '</p>' +
            '<button type="button" class="ed-btn ed-home-reset" data-ed-home-reset hidden>' + core.icon('undo') + '<span>' + esc(t('easydrag.ui.home_view_reset')) + '</span></button>' +
            '</div></div>' +
            '<div class="ed-home-strip"><div class="ed-seg ed-home-status" role="radiogroup" aria-label="' + esc(t('easydrag.ui.home_filter')) + '">' +
            FILTERS.map(f => '<button type="button" role="radio" data-ed-filter="' + f + '" aria-checked="' + (f === filter) + '"><span>' + esc(t('easydrag.ui.home_filter_' + f)) + '</span><span class="ed-seg-count" data-ed-count="' + f + '"></span></button>').join('') +
            '</div></div></div>';
    }

    // create wires one start page. host: {app, el, bag, open(flowId), showErrors()}.
    function create(host) {
        const core = ED.core;
        const { app, el, bag } = host;
        const { t, esc } = app;
        let flows = [], runtime = null, approvals = 0, moreApprovals = false, waiting = null, sequence = 0, disposed = false, strip = '';
        const controller = new AbortController();
        bag.add(() => { disposed = true; controller.abort(); });

        const panels = [['[data-ed-home-more]', '[data-ed-home-more-panel]'], ['[data-ed-home-view]', '[data-ed-home-view-panel]']]
            .map(([button, panel]) => ({ button: el.querySelector(button), panel: el.querySelector(panel) }));
        function setOpen(entry, open) {
            entry.panel.hidden = !open;
            entry.button.setAttribute('aria-expanded', String(open));
        }
        const inside = (entry, node) => !!node && (node === entry.button || entry.panel.contains(node));
        panels.forEach(entry => {
            bag.listen(entry.button, 'click', event => {
                event.stopPropagation();
                const open = entry.panel.hidden;
                panels.forEach(other => setOpen(other, other === entry && open));
            });
            bag.listen(entry.panel, 'keydown', event => close(entry, event));
            bag.listen(entry.button, 'keydown', event => close(entry, event));
            const leave = event => { if (!entry.panel.hidden && event.relatedTarget && !inside(entry, event.relatedTarget)) setOpen(entry, false); };
            bag.listen(entry.panel, 'focusout', leave);
            bag.listen(entry.button, 'focusout', leave);
        });
        function close(entry, event) {
            if (event.key !== 'Escape' || entry.panel.hidden) return;
            event.preventDefault();
            event.stopPropagation();
            setOpen(entry, false);
            entry.button.focus();
        }
        bag.listen(document, 'pointerdown', event => {
            panels.forEach(entry => { if (!entry.panel.hidden && !inside(entry, event.target)) setOpen(entry, false); });
        }, true);
        // An action that opens a dialog closes its panel first and leaves the focus on the panel's
        // button, so the dialog gives it back to something that is still there.
        const LEAVING = '[data-ed-import], [data-ed-pack-import], [data-ed-approval-inbox], [data-ed-authoring], [data-ed-library-save], [data-ed-folders-manage], .ed-block-library-link';
        bag.listen(el, 'click', event => {
            if (!event.target || !event.target.closest || !event.target.closest(LEAVING)) return;
            panels.forEach(entry => {
                if (entry.panel.hidden || !inside(entry, event.target)) return;
                setOpen(entry, false);
                entry.button.focus();
            });
        }, true);

        function paintCounts(loaded) {
            const line = el.querySelector('[data-ed-home-counts]');
            const failed = flows.filter(f => matches(f, 'errors')).length;
            const parts = !loaded || !flows.length ? [] : [ED.format.plural(t, 'easydrag.ui.home_count_active', flows.filter(f => matches(f, 'active')).length)]
                .concat(failed ? ['<b>' + esc(t('easydrag.ui.home_count_failed', { count: failed })) + '</b>'] : [], [t('easydrag.ui.home_count_total', { count: flows.length })]);
            line.innerHTML = parts.map(part => part.startsWith('<b>') ? part : esc(part)).map(part => '<span>' + part + '</span>').join('');
            FILTERS.forEach(f => {
                const badge = el.querySelector('[data-ed-count="' + f + '"]');
                if (badge) badge.textContent = loaded && flows.length ? String(flows.filter(flow => matches(flow, f)).length) : '';
            });
        }

        // The status filters are one row. Where it does not fit, it scrolls sideways, fades at the cut
        // edge and keeps the chosen filter in sight (without scrolling the page).
        const statusStrip = el.querySelector('.ed-home-strip');
        let chosenShown = '';
        function fitStrip(follow) {
            if (!statusStrip.getBoundingClientRect) return;
            const chosen = follow && statusStrip.querySelector('[aria-checked="true"]');
            if (chosen && chosen.getBoundingClientRect) {
                const box = statusStrip.getBoundingClientRect(), at = chosen.getBoundingClientRect();
                const before = at.left - box.left - 32, after = at.right - box.right + 32;
                if (before < 0) statusStrip.scrollLeft += before;
                else if (after > 0) statusStrip.scrollLeft += after;
            }
            const left = statusStrip.scrollLeft || 0;
            statusStrip.classList.toggle('is-cut-start', left > 1);
            statusStrip.classList.toggle('is-cut-end', left + statusStrip.clientWidth < statusStrip.scrollWidth - 1);
        }
        bag.listen(statusStrip, 'scroll', () => fitStrip(false));
        if (typeof ResizeObserver === 'function') {
            const watcher = new ResizeObserver(() => fitStrip(true));
            watcher.observe(statusStrip);
            bag.add(() => watcher.disconnect());
        }

        function paintAttention() {
            const rows = [];
            const row = (kind, value, text, action, label) => rows.push('<div class="ed-attention-row" data-kind="' + kind + '">' + ED.status.disc(value, 18, { t, hidden: true }) +
                '<span>' + esc(text) + '</span><button type="button" class="ed-btn ed-btn--small" ' + action + '>' + esc(label) + '</button></div>');
            const failed = flows.filter(f => f.enabled && matches(f, 'errors'));
            if (failed.length) row('failed', 'failed', ED.format.plural(t, 'easydrag.ui.home_attention_failed', failed.length), 'data-ed-attention="failed"', t('easydrag.ui.home_attention_show'));
            if (approvals) row('approvals', 'blocked', ED.format.plural(t, 'easydrag.ui.home_attention_approvals', approvals, moreApprovals ? { count: ED.format.number(approvals) + '+' } : undefined), 'data-ed-attention="approvals"', t('easydrag.ui.home_attention_show'));
            if (runtime && runtime.blocked_count > 0) row('blocked', 'uncertain', ED.format.plural(t, 'easydrag.ui.home_attention_blocked', runtime.blocked_count), 'data-ed-attention="blocked"', t('easydrag.ui.open_settings'));
            const next = rows.join('');
            const section = el.querySelector('[data-ed-home-attention]');
            // Runtime values arrive every few seconds: only a change replaces the rows and their focus.
            if (next !== strip) { strip = next; section.innerHTML = next; }
            section.hidden = !next;
        }

        function paintBadges() {
            el.querySelectorAll('[data-ed-home-approvals]').forEach(badge => {
                badge.hidden = !approvals;
                badge.textContent = approvals ? approvals + (moreApprovals ? '+' : '') : '';
            });
        }

        async function loadApprovals() {
            if (!ED.durable || !ED.durable.supported(app) || !app.api.approvalList) return;
            const mine = ++sequence;
            let page = null;
            try { page = await app.api.approvalList('', controller.signal); } catch (err) { page = null; }
            if (disposed || mine !== sequence) return;
            approvals = page ? (Array.isArray(page.items) ? page.items : []).filter(item => item && item.state === 'pending').length : 0;
            moreApprovals = !!(page && page.next_cursor);
            paintBadges();
            paintAttention();
        }

        bag.listen(el.querySelector('[data-ed-home-attention]'), 'click', event => {
            const button = event.target.closest('[data-ed-attention]');
            if (!button) return;
            event.stopPropagation();
            const kind = button.dataset.edAttention;
            if (kind === 'blocked') core.openFlowSettings();
            else if (kind === 'approvals') el.querySelector('[data-ed-approval-inbox]').click();
            else {
                const failed = flows.filter(f => f.enabled && matches(f, 'errors'));
                if (failed.length === 1) host.open(failed[0].id);
                else host.showErrors();
            }
        });

        // update paints what follows from the loaded list. view.changed: the "View" panel differs from
        // its defaults. The tool row leaves while there is nothing to search or filter.
        function update(view) {
            flows = view.flows;
            paintCounts(view.loaded);
            paintAttention();
            el.querySelector('[data-ed-home-dot]').hidden = !view.changed;
            el.querySelector('[data-ed-home-reset]').hidden = !view.changed;
            const bare = !!view.error || !view.loaded || !flows.length;
            el.querySelector('.ed-home-toolbar').hidden = bare;
            const chosen = statusStrip.querySelector('[aria-checked="true"]');
            const name = chosen ? chosen.getAttribute('data-ed-filter') : '';
            fitStrip(name !== chosenShown);
            chosenShown = name;
            if (view.error) panels.forEach(entry => setOpen(entry, false));
        }

        function runtimeChanged(value) {
            runtime = value;
            paintAttention();
            const next = value ? value.waiting_count : null;
            if (next !== waiting) { waiting = next; void loadApprovals(); }
        }

        return { update, loadApprovals, runtimeChanged };
    }

    ED.homeToolbar = { FILTERS, matches, markup, create };
})();

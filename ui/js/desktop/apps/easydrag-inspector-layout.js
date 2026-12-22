// The step inspector's frame: head, tab row, the three columns, the two sections under the fields
// ("Einstellungen" and "Notiz", closed by default with a one-line summary), the marks on the tabs,
// which column shows at which width, and the large view with all three side by side.
// easydrag-detail.js owns the content.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};
    // Below this editor width the graph and the inspector take turns (class is-inspector).
    const PANE_BREAK = 760;
    // Below this panel width the head draws its buttons closer together (class is-compact).
    const COMPACT_BREAK = 380;
    // Below this width finger-sized buttons leave the name no room beside the tile (class is-snug).
    const SNUG_BREAK = 480;
    // From this editor width the large view has room for its three columns.
    const WIDE_BREAK = 1024;
    // Up to this editor width the inspector lies over the whole body, the rail included (CSS: 560 px).
    const PHONE_BREAK = 560;
    // What the large view and the phone view cover: taken out of the keyboard order while they show.
    const COVERED_WIDE = ['.ed-rail', '.ed-palette', '.ed-node-region', '.ed-canvas'];
    const COVERED_PHONE = ['.ed-rail'];
    const SECTIONS = ['settings', 'note'];
    const TABS = ['input', 'params', 'output'];

    // Tabs and section heads name the panel they show (aria-controls) and each panel its tab or head (U6). Ids carry the window id.
    const tabId = (ed, kind, id) => 'ed-' + kind + '-tab-' + ed.windowId + '-' + id;
    const panelId = (ed, kind, id) => 'ed-' + kind + '-' + ed.windowId + '-' + id;

    function markup(ed) {
        const core = ED.core;
        const { t, esc } = ed;
        const button = (cls, data, icon, label, title) => '<button type="button" class="ed-icon-btn' + (cls ? ' ' + cls : '') + '" ' + data + ' aria-label="' + esc(label) + '" title="' + esc(title || label) + '">' + core.icon(icon) + '</button>';
        const tab = id => '<button type="button" role="tab" id="' + esc(tabId(ed, 'col', id)) + '" aria-controls="' + esc(panelId(ed, 'col', id)) + '" data-ed-narrow="' + id + '">' +
            '<span class="ed-tab-label">' + esc(t('easydrag.ui.detail_' + (id === 'params' ? 'parameters' : id))) + '</span><span class="ed-tab-mark" data-ed-mark="' + id + '" hidden></span></button>';
        const column = (id, body) => '<section class="ed-detail-col" data-col="' + id + '" role="tabpanel" id="' + esc(panelId(ed, 'col', id)) + '" aria-labelledby="' + esc(tabId(ed, 'col', id)) + '">' + body + '</section>';
        const section = (id, title) => ED.kit.disclosureMarkup({
            className: 'ed-detail-section', id: panelId(ed, 'pane', id), title, attrs: { 'data-ed-box': id },
            body: '<div class="ed-detail-pane" data-pane="' + id + '"></div>'
        });
        const test = t('easydrag.ui.detail_test');
        return '<aside class="ed-detail-backdrop"><div class="ed-detail" role="region" tabindex="-1">' +
            '<header class="ed-detail-head">' +
            button('ed-detail-back', 'data-ed-detail-back', 'arrow-left', t('easydrag.ui.inspector_back')) +
            '<span class="ed-detail-tile"></span>' +
            '<div class="ed-detail-title"><input class="ed-detail-label" maxlength="160" aria-keyshortcuts="F2" aria-label="' + esc(t('easydrag.ui.detail_label')) + '">' +
            '<span class="ed-detail-meta"><span class="ed-detail-type"></span><span class="ed-help" tabindex="0" role="note" data-ed-detail-help hidden>' + core.icon('info') + '</span></span></div>' +
            '<div class="ed-detail-actions">' +
            '<div class="ed-detail-nav">' + button('', 'data-ed-nav="-1"', 'chevron-left', t('easydrag.ui.detail_prev')) + button('', 'data-ed-nav="1"', 'chevron-right', t('easydrag.ui.detail_next')) + '</div>' +
            button('ed-panel-width-btn', 'data-ed-detail-size aria-haspopup="menu"', 'panel-width', t('easydrag.ui.panel_resize_inspector')) +
            button('ed-detail-wide', 'data-ed-detail-wide aria-pressed="false" hidden', 'maximize', t('easydrag.ui.inspector_wide')) +
            button('', 'data-ed-detail-close', 'x', t('easydrag.ui.close'), t('easydrag.ui.close_hint', { key: 'Esc' })) +
            '</div></header>' +
            '<div class="ed-detail-bar"><div class="ed-detail-tabs" role="tablist">' + TABS.map(tab).join('') + '</div>' +
            '<button type="button" class="ed-btn ed-btn--small ed-detail-test" data-ed-detail-test aria-label="' + esc(test) + '">' + core.icon('flask') + '<span>' + esc(test) + '</span></button>' +
            '<span class="ed-detail-status"></span>' +
            // the column titles of the large view (the tab row is their place there)
            TABS.map(id => '<h3 class="ed-wide-title" data-ed-wide-title="' + id + '">' + esc(t('easydrag.ui.detail_' + (id === 'params' ? 'parameters' : id))) + '</h3>').join('') + '</div>' +
            '<div class="ed-detail-body">' +
            column('input', '') +
            column('params', '<div class="ed-detail-pane" data-pane="params"></div>' +
                '<div class="ed-detail-more">' + section('settings', t('easydrag.ui.detail_settings')) + section('note', t('easydrag.ui.detail_note')) + '</div>') +
            column('output', '') +
            '</div></div></aside>';
    }

    // settingsSummary names only what differs from the default, in one line.
    function settingsSummary(t, settings) {
        const s = settings || {};
        const parts = [];
        if (s.on_error && s.on_error !== 'stop') parts.push(t('easydrag.ui.settings_summary_error', { mode: t(s.on_error === 'continue' ? 'easydrag.ui.on_error_continue' : 'easydrag.ui.on_error_port') }));
        if (s.retry && s.retry.count) parts.push(t('easydrag.ui.settings_summary_retries', { count: s.retry.count }));
        if (s.timeout_seconds) parts.push(t('easydrag.ui.settings_summary_timeout', { seconds: s.timeout_seconds }));
        if (s.disabled) parts.push(t('easydrag.ui.settings_disabled'));
        return parts.join(' · ');
    }

    // create binds the frame of one open inspector. hooks: node() (the step shown), renderSection(id)
    // (draws the pane of an open section).
    function create(ed, el, hooks) {
        const { t, esc } = ed;
        const dialog = el.querySelector('.ed-detail');
        const bar = el.querySelector('.ed-detail-bar');
        const openSections = new Set();
        const wideButton = el.querySelector('[data-ed-detail-wide]');
        let wide = false;
        let tabShown = 'params';
        const canWide = () => ed.root.getBoundingClientRect().width >= WIDE_BREAK;
        // Only what this frame made inert is given back: a collapsed library keeps its own.
        let inerted = [];
        function cover(selectors) {
            inerted.forEach(node => node.removeAttribute('inert'));
            inerted = selectors.map(selector => ed.root.querySelector(selector)).filter(node => node && node.getAttribute('inert') === null);
            inerted.forEach(node => node.setAttribute('inert', ''));
        }

        function setWide(on) {
            const next = !!on && canWide();
            if (next === wide) return;
            wide = next;
            ed.root.classList.toggle('is-detail-wide', wide);
            dialog.classList.toggle('is-wide', wide);
            const label = t(wide ? 'easydrag.ui.inspector_wide_exit' : 'easydrag.ui.inspector_wide');
            wideButton.setAttribute('aria-pressed', String(wide));
            wideButton.setAttribute('aria-label', label);
            wideButton.setAttribute('title', label);
            wideButton.innerHTML = ED.core.icon(wide ? 'minimize' : 'maximize');
            applyNarrow(tabShown);
        }
        const box = id => el.querySelector('[data-ed-box="' + id + '"]');
        SECTIONS.forEach(id => {
            const head = box(id).querySelector('.ed-disclosure-head');
            head.setAttribute('data-ed-pane', id);
            head.edBound = true; // the inspector toggles it (kit.attach would toggle a second time)
            head.id = tabId(ed, 'pane', id);
            const body = box(id).querySelector('.ed-disclosure-body');
            body.setAttribute('role', 'region');
            body.setAttribute('aria-labelledby', head.id);
        });

        function applySections() {
            SECTIONS.forEach(id => {
                const open = openSections.has(id);
                ED.kit.setOpen(box(id), open);
                if (open) hooks.renderSection(id);
            });
        }

        function toggle(id) {
            if (openSections.has(id)) openSections.delete(id); else openSections.add(id);
            ED.kit.setOpen(box(id), openSections.has(id));
            if (openSections.has(id)) hooks.renderSection(id);
        }

        function reveal(id) {
            if (!openSections.has(id)) toggle(id);
        }

        function setSummary(id, text) {
            ED.kit.setCount(box(id), text);
            box(id).querySelector('.ed-disclosure-count').setAttribute('title', text);
        }

        function summaries() {
            const settings = (hooks.node() || {}).settings || {};
            setSummary('settings', settingsSummary(t, settings));
            setSummary('note', String(settings.notes || '').trim().split('\n')[0]);
        }

        function setMark(id, html, kind) {
            const node = el.querySelector('[data-ed-mark="' + id + '"]');
            node.hidden = !html;
            node.innerHTML = html;
            node.setAttribute('data-ed-kind', kind);
        }

        // marks: how many steps feed this one, how many problems it has, how its last run ended.
        function marks({ inputs, step, simulation }) {
            const id = (hooks.node() || {}).id;
            const issues = (ed.issues || []).filter(issue => issue.node_id === id);
            setMark('input', inputs ? esc(String(inputs)) : '', 'count');
            setMark('params', issues.length ? esc(String(issues.length)) : '', issues.some(issue => issue.severity === 'error') ? 'error' : 'warn');
            setMark('output', step ? ED.status.disc(ED.status.ofStep(step, simulation), 14, { t }) : '', 'status');
            fitBar(); // a mark takes room from the test button
        }

        // head completes the drawn head: help is the step type's description (a tooltip beside the type).
        function head(info, node, help) {
            const tip = el.querySelector('[data-ed-detail-help]');
            tip.hidden = !help;
            tip.setAttribute('aria-label', help || '');
            tip.setAttribute('title', help || '');
            dialog.setAttribute('aria-label', node.label || (info && info.label) || node.type);
        }

        // The inspector is one column at every width (the Input / Parameters / Output tabs).
        // Under PANE_BREAK the editor shows that column or the graph, not both.
        function applyNarrow(tab) {
            tabShown = tab;
            if (wide && !canWide()) { setWide(false); return; }
            wideButton.hidden = !canWide();
            const width = el.getBoundingClientRect().width;
            dialog.classList.add('is-narrow');
            dialog.classList.toggle('is-compact', !wide && width > 0 && width < COMPACT_BREAK);
            dialog.classList.toggle('is-snug', !wide && width > 0 && width < SNUG_BREAK);
            dialog.classList.toggle('is-mapping-wide', !wide && width >= 640 && tab !== 'output');
            el.querySelectorAll('[data-ed-narrow]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.edNarrow === tab)));
            el.querySelectorAll('.ed-detail-col').forEach(c => { c.classList.toggle('is-active', c.dataset.col === tab); });
            const rootWidth = ed.root.getBoundingClientRect().width;
            ed.root.classList.toggle('is-inspector', rootWidth > 0 && rootWidth < PANE_BREAK);
            cover(wide ? COVERED_WIDE : rootWidth > 0 && rootWidth <= PHONE_BREAK ? COVERED_PHONE : []);
            fitBar();
        }

        // The test button says as much as the three tabs leave room for: the full words, the short
        // word, or the icon alone. Its accessible name is always the full words.
        function fitBar() {
            const words = el.querySelector('[data-ed-detail-test]').querySelector('span');
            // the button has to end before the bar's right padding, not merely inside the bar
            const button = words.parentElement;
            const full = () => bar.scrollWidth <= bar.clientWidth && !(button.getBoundingClientRect().right > bar.getBoundingClientRect().right - 15);
            bar.classList.remove('is-test-compact');
            words.textContent = t('easydrag.ui.detail_test');
            if (full()) return;
            words.textContent = t('easydrag.ui.detail_test_short');
            if (!full()) bar.classList.add('is-test-compact');
        }

        // dispose gives the covered parts back; it runs before "detail-closed", which focuses the canvas.
        return { applySections, toggle, reveal, summaries, marks, head, applyNarrow, isOpen: id => openSections.has(id), setWide, isWide: () => wide, dispose: () => { setWide(false); cover([]); } };
    }

    ED.inspectorLayout = { markup, create, settingsSummary };
})();

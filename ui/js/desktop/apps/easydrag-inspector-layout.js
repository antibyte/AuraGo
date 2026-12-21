// The step inspector's frame: its markup (head, column tabs, the three columns) and which column
// shows at which width. easydrag-detail.js owns the content.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};
    // Below this editor width the graph and the inspector take turns (class is-inspector).
    const PANE_BREAK = 760;

    function markup(ed) {
        const core = ED.core;
        const { t, esc } = ed;
        // Tabs name the panel they show (aria-controls) and each panel its tab (U6). Ids carry the window id.
        const tabId = (kind, id) => 'ed-' + kind + '-tab-' + ed.windowId + '-' + id;
        const panelId = (kind, id) => 'ed-' + kind + '-' + ed.windowId + '-' + id;
        const tab = (kind, id, data, label) => '<button type="button" role="tab" id="' + esc(tabId(kind, id)) + '" aria-controls="' + esc(panelId(kind, id)) + '" ' + data + '="' + id + '">' + esc(label) + '</button>';
        const panel = (kind, id) => ' role="tabpanel" id="' + esc(panelId(kind, id)) + '" aria-labelledby="' + esc(tabId(kind, id)) + '"';
        return '<aside class="ed-detail-backdrop"><div class="ed-detail" role="region">' +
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
            '<section class="ed-detail-col" data-col="output"' + panel('col', 'output') + '></section>' +
            '</div></div></aside>';
    }

    // The inspector is one column at every width (the Input / Parameters / Output tabs).
    // Under PANE_BREAK the editor shows that column or the graph, not both.
    function syncPane(ed) {
        const width = ed.root.getBoundingClientRect().width;
        ed.root.classList.toggle('is-inspector', width > 0 && width < PANE_BREAK);
    }

    function applyNarrow(ed, el, narrowTab) {
        const dialog = el.querySelector('.ed-detail');
        dialog.classList.add('is-narrow');
        dialog.classList.toggle('is-mapping-wide', el.getBoundingClientRect().width >= 640 && narrowTab !== 'output');
        el.querySelectorAll('[data-ed-narrow]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.edNarrow === narrowTab)));
        el.querySelectorAll('.ed-detail-col').forEach(c => { c.classList.toggle('is-active', c.dataset.col === narrowTab); });
        syncPane(ed);
    }

    ED.inspectorLayout = { markup, applyNarrow };
})();

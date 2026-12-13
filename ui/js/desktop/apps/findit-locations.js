(function () {
    'use strict';
    const M = window.FindItModel, D = window.FindItDialogs, esc = M.esc, asList = M.asArray;

    function create(c) {
        const { state, tr, canWrite, canPrint, dialogOptions, draw, apiQuery, apiCommand, withBusy, loadLocations, icon, sprite, noteText } = c;
        let scope = 'subtree', query = '', offset = 0, page = null, loading = false, error = '', serial = 0, timer;
        const limit = M.PAGE_SIZE;
        function reset() {
            serial++;
            clearTimeout(timer);
            scope = 'subtree'; query = ''; offset = 0; page = null; loading = false; error = '';
        }
        state.signal.addEventListener('abort', reset, { once: true });

        async function reload() {
            clearTimeout(timer);
            const location = state.locationSelected;
            if (state.view !== 'locations' || !location || location.archived) return;
            const request = ++serial;
            const current = () => !state.disposed && state.view === 'locations' && request === serial && state.locationSelected?.id === location.id;
            loading = true; error = ''; draw();
            try {
                const result = await apiQuery({ operation: 'location_contents', entity: 'locations', id: location.id, query, location_scope: scope, limit, offset });
                if (!current()) return;
                if (offset > 0 && result.total <= offset) {
                    offset = Math.max(0, Math.floor((result.total - 1) / limit) * limit);
                    return reload();
                }
                page = result; state.lastLoadedAt = Date.now();
            } catch (reason) {
                if (current() && reason.name !== 'AbortError') { page = null; error = noteText(reason); }
            } finally {
                if (current()) { loading = false; draw(); }
            }
        }
        function search(text) {
            clearTimeout(timer);
            serial++; query = text; offset = 0;
            timer = setTimeout(reload, 220);
        }
        function handle(target) {
            const data = target.dataset;
            if (data.locationScope) {
                scope = data.locationScope; offset = 0; page = null;
            } else if (data.contentsPage) {
                offset = Math.max(0, offset + (data.contentsPage === 'next' ? limit : -limit));
            } else if (data.contentsClear != null) {
                query = ''; offset = 0;
            } else if (data.contentsRetry == null) return false;
            void reload();
            return true;
        }

        function renderPage() {
            if (error) return `<p role="alert">${esc(error)} <button type="button" class="fi-tool-button" data-contents-retry>${esc(tr('refresh'))}</button></p>`;
            if (!page) return `<p role="status">${esc(tr('loading_parts'))}</p>`;
            if (!page.total) return `<div class="fi-empty-compact"><p>${esc(query ? tr('no_match_title') : tr('location_empty'))}</p>
                ${query ? `<button type="button" class="fi-tool-button" data-contents-clear>${esc(tr('clear_filters'))}</button>` :
                    canWrite() ? `<button type="button" class="fi-tool-button" data-action="create-here" ${state.pendingInitialStocks.length ? 'disabled' : ''}>${icon('plus', 15)}${esc(tr('new_item'))}</button>` : ''}
                </div>`;
            const rows = page.items.map(item => {
                const unit = tr('unit_' + item.unit, item.unit);
                const quantities = ['on_hand', 'reserved', 'available'].map(key => `<span><small>${esc(tr(key))}</small>${esc(M.fmtQuantity(item.availability[key]))} ${esc(unit)}</span>`).join('');
                return `<button type="button" data-location-item="${esc(item.id)}" class="fi-content-row">
                    <span class="fi-table-part">${sprite(item, true)}<span><strong>${esc(item.name)}</strong><small>${esc([item.manufacturer, item.part_number].filter(Boolean).join(' · '))}</small></span></span>${quantities}</button>`;
            }).join('');
            const nav = page.total > limit ? `<nav class="fi-pagination" aria-label="${esc(tr('pagination'))}">
                <button type="button" data-contents-page="prev" ${!offset ? 'disabled' : ''}>${esc(tr('previous'))}</button>
                <span>${offset + 1}–${offset + page.items.length} / ${page.total}</span>
                <button type="button" data-contents-page="next" ${offset+limit >= page.total ? 'disabled' : ''}>${esc(tr('next'))}</button></nav>` : '';
            return `<div class="fi-content-list" aria-busy="${loading}">${rows}</div>${nav}`;
        }
        function renderDetail(selected, rows) {
            const byId = new Map(rows.map(row => [row.id, row]));
            const chain = [];
            for (let node = selected; node && chain.length <= 64; node = byId.get(node.parent_id)) chain.unshift(node);
            const path = chain.map(node => node === selected
                ? `<span aria-current="location">${esc(node.name)}</span>`
                : `<button type="button" data-select-location="${esc(node.id)}">${esc(node.name)}</button>`).join(' › ');
            const children = rows.filter(row => row.parent_id === selected.id).map(row =>
                `<button type="button" class="fi-tool-button" data-select-location="${esc(row.id)}">${icon('box', 15)}${esc(row.name)}${icon('arrow', 14)}</button>`).join('');
            return `${state.mobile ? `<button type="button" class="fi-mobile-back" data-action="back-locations">${icon('back', 16)}${esc(tr('back_to_list'))}</button>` : ''}
                ${chain.length > 1 ? `<nav aria-label="${esc(tr('location'))}" class="fi-place-path">${path}</nav>` : ''}
                <div class="fi-place-head"><h2>${esc(selected.name)}</h2>
                    <div class="fi-detail-toolbar"><button type="button" class="fi-tool-button" data-action="print-location-label" ${canPrint() ? '' : 'disabled'}>${icon('barcode', 15)}${esc(tr('print_location_label'))}</button>
                    ${canWrite() && !selected.archived ? `<button type="button" class="fi-tool-button" data-action="edit-location">${icon('edit', 15)}${esc(tr('edit'))}</button><button type="button" class="fi-danger-button" data-action="archive-location">${esc(tr('archive_location'))}</button>` : ''}</div>
                </div>
                ${selected.description ? `<p class="fi-description">${esc(selected.description)}</p>` : ''}
                ${children ? `<div class="fi-subplaces">${children}</div>` : ''}
                ${selected.archived ? `<p>${esc(tr('error_not_found'))}</p>` : `<section class="fi-contents">
                    <header><h3>${esc(tr('items_stored'))} <span aria-live="polite">${page?.total ?? '…'}</span></h3>
                    <div role="group" aria-label="${esc(tr('location'))}" class="fi-scope">${['subtree', 'direct'].map(value => `<button type="button" data-location-scope="${value}" aria-pressed="${scope === value}">${esc(value === 'subtree' ? tr('scope_subtree') : tr('scope_direct'))}</button>`).join('')}</div></header>
                    <label class="fi-search">${icon('search', 16)}<input data-contents-search type="search" value="${esc(query)}" placeholder="${esc(tr('search_placeholder'))}" aria-label="${esc(tr('search'))}"></label>
                    ${renderPage()}</section>`}`;
        }

        function renderLocations() {
            const rows = asList(state.locations), selected = state.locationSelected;
            const entries = rows.map(item => `<button type="button" data-select-location="${esc(item.id)}" class="fi-entity-row ${selected?.id === item.id ? 'is-selected' : ''}" aria-current="${selected?.id === item.id}">
                <span class="fi-location-mark">${icon('pin', 17)}</span><span><b>${esc(item.name)}</b><small>${esc(asList(item.path).slice(0, -1).join(' › ') || tr('root_location'))}</small></span></button>`).join('');
            return `<div class="fi-page-toolbar fi-place-toolbar"><div><h1>${esc(tr('locations'))}</h1></div>
                ${canWrite() ? `<button type="button" class="fi-primary" data-action="new-location">${icon('plus', 16)}${esc(tr('new_location'))}</button>` : ''}</div>
                <div class="fi-entity-layout fi-places ${state.mobilePanel === 'detail' ? 'fi-show-detail' : ''}">
                <section class="fi-entity-list">${entries || `<p class="fi-empty-compact">${esc(tr('no_locations'))}</p>`}</section>
                <section class="fi-entity-detail">${selected ? renderDetail(selected, rows) : `<div class="fi-detail-empty"><div class="fi-detail-empty-icon">${icon('pin', 25)}</div><h2>${esc(tr('select_location'))}</h2><p>${esc(tr('select_location_help'))}</p></div>`}</section></div>`;
        }
        async function locationForm(location = null, retryValues = null) {
            if (!canWrite()) return false;
            const result = await D.openForm(dialogOptions({ title: location ? 'edit_location' : 'new_location', fields: [
                { key: 'name', label: 'location', type: 'text', required: true },
                { key: 'kind', label: 'location_kind', type: 'select', options: ['room', 'cabinet', 'shelf', 'drawer', 'box', 'rack', 'other'] },
                { key: 'parent_id', label: 'parent_location', type: 'select', allowEmpty: true, emptyLabel: 'root_location', options: asList(state.locations).filter(item => item.id !== location?.id).map(item => ({ value: item.id, label: asList(item.path).join(' › ') || item.name })) },
                { key: 'description', label: 'description', type: 'textarea', wide: true }
            ], values: retryValues || { name: location?.name || '', kind: location?.kind || 'box', parent_id: location?.parent_id || '', description: location?.description || '' }, submitLabel: location ? 'save' : 'create_location' }));
            if (!result) return false;
            let commandAcknowledged = false;
            const saved = await withBusy(async () => {
                await apiCommand({ operation: location ? 'update' : 'create', entity: 'locations', id: location?.id, expected_version: location?.version, data: result });
                commandAcknowledged = true;
                state.notice = location ? tr('location_saved') : tr('location_created'); await loadLocations(); await reload();
            });
            if (!saved && !commandAcknowledged && canWrite() && !state.disposed && !state.signal.aborted) return locationForm(location, result);
            return saved;
        }
        async function archiveLocation() {
            const location = state.locationSelected; if (!location) return;
            if (!await D.openConfirm(dialogOptions({ title: 'archive_location', confirmLabel: 'archive' }))) return;
            await withBusy(async () => {
                await apiCommand({ operation: 'archive', entity: 'locations', id: location.id, expected_version: location.version, data: {} });
                reset(); state.locationSelected = null; state.mobilePanel = 'list';
                if (state.locationId === location.id) state.locationId = '';
                state.notice = tr('location_archived'); await loadLocations();
            });
        }
        return { renderLocations, locationForm, archiveLocation, reset, reload, search, handle };
    }
    window.FindItLocations = { create };
})();

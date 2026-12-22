// Mailer search: the field in the list head, its filter tokens and the advanced form.
(function () {
    'use strict';

    const FIELDS = { sender: 'from', recipient: 'filter_recipient', subject: 'subject', since: 'filter_since', through: 'filter_through' };
    const TYPING_PAUSE = 260;

    function mount(inst) {
        const V = window.MailerViews, { esc } = V;
        const t = (ctx, key, vars) => V.t(ctx, key, vars);
        const icon = (name, size = 16) => window.MailerIcons.icon(name, size);
        const root = inst.mailerRoot;
        const box = root.querySelector('[data-search-box]');
        const label = key => esc(t(inst.ctx, key));
        let timer = 0, form = null, drawnTags = '';

        box.innerHTML = `<button type="button" class="vd-mailer-icon-button vd-mailer-open-rail" data-do="open-rail" data-open-rail title="${label('rail_open')}" aria-label="${label('rail_open')}">${icon('menu', 18)}</button>
            ${icon('search')}<span class="vd-mailer-filter-tags" data-filter-tags hidden></span>
            <input type="search" data-search placeholder="${label('search_placeholder')}" aria-label="${label('search')}" autocomplete="off" enterkeyhint="search">
            <button type="button" class="vd-mailer-icon-button" data-clear-search title="${label('clear_search')}" aria-label="${label('clear_search')}" hidden>${icon('close')}</button>
            <kbd class="vd-mailer-key" aria-hidden="true">${/Mac|iP(hone|ad)/.test(navigator.platform || '') ? '⌘' : 'Ctrl'} K</kbd>
            <button type="button" class="vd-mailer-icon-button" data-toggle-filters aria-haspopup="dialog" aria-expanded="false" title="${label('filter_title')}" aria-label="${label('filter_title')}">${icon('tune')}</button>`;
        const input = box.querySelector('[data-search]'), clear = box.querySelector('[data-clear-search]');
        const toggle = box.querySelector('[data-toggle-filters]'), tags = box.querySelector('[data-filter-tags]');
        const special = () => inst.view === 'drafts' || inst.view === 'outbox';

        function paint() {
            const active = !special();
            const filters = Object.keys(inst.filters);
            input.disabled = !active;
            if (document.activeElement !== input && input.value !== inst.query) input.value = inst.query;
            clear.hidden = !active || !(input.value || inst.query || filters.length || inst.oldestFirst);
            toggle.disabled = !active || inst.remoteSearch;
            toggle.classList.toggle('is-filtered', active && !!filters.length);
            if (toggle.disabled) close();
            const fields = active ? filters.filter(key => Object.hasOwn(FIELDS, key)) : [];
            tags.hidden = !fields.length;
            const markup = fields.map(key => {
                const text = esc(t(inst.ctx, FIELDS[key]) + ' · ' + inst.filters[key]);
                return `<button type="button" class="vd-mailer-token" data-drop-filter="${key}" title="${text}" aria-label="${esc(t(inst.ctx, 'filter_remove', { filter: t(inst.ctx, FIELDS[key]) }))}"><span>${text}</span>${icon('close', 12)}</button>`;
            }).join('');
            if (markup !== drawnTags) tags.innerHTML = drawnTags = markup;
        }

        function open(text) {
            if (input.disabled) return;
            if (text !== undefined) input.value = text;
            input.focus();
            input.select();
        }

        function formMarkup() {
            const fields = Object.entries(FIELDS).map(([field, key]) => {
                const date = field === 'since' || field === 'through';
                const type = date ? 'type="date" min="1678-01-01" max="2261-12-31"' : 'type="text" maxlength="240"';
                return `<label>${label(key)}<input ${type} name="${field}" autocomplete="off"></label>`;
            });
            return `<form class="vd-mailer-filters" data-filter-form aria-label="${label('filter_title')}">
                <div class="vd-mailer-filter-fields">${fields.join('')}</div>
                <p>${label('local_search_notice')}</p>
                <div class="vd-mailer-filter-controls">
                <button type="button" class="vd-mailer-button" data-reset-filters>${label('filter_reset')}</button>
                <button type="button" class="vd-mailer-button" data-close-filters>${label('cancel')}</button>
                <button type="submit" class="vd-mailer-button vd-mailer-primary">${label('search')}</button></div>
            </form>`;
        }

        function openAdvanced() {
            if (toggle.disabled) return;
            const handle = inst.layer.open(toggle, {
                className: 'vd-mailer-filter-popover', label: t(inst.ctx, 'filter_title'), placement: 'bottom-end',
                html: formMarkup(), focus: 'input', onClose: () => { form = null; }
            });
            const found = handle.node.querySelector('form');
            if (!found) return;
            form = handle;
            for (const field of Object.keys(FIELDS)) found.elements[field].value = inst.filters[field] || '';
        }

        function close() {
            if (!form) return false;
            form.close();
            return true;
        }

        function reset(alsoQuery) {
            clearTimeout(timer);
            close();
            if (alsoQuery) input.value = '';
            inst.app.search(Object.assign({ filters: {}, oldestFirst: false }, alsoQuery ? { query: '', remote: false } : {}));
        }

        const run = () => {
            clearTimeout(timer);
            inst.app.search({ query: input.value.trim() });
        };

        inst.hooks.on('input', '[data-search]', () => {
            clearTimeout(timer);
            clear.hidden = !input.value && !Object.keys(inst.filters).length;
            if (!input.value.trim()) run();
            else timer = setTimeout(run, TYPING_PAUSE);
        });
        inst.hooks.on('keydown', '[data-search]', event => {
            if (event.key === 'Enter') { event.preventDefault(); run(); }
            else if (event.key === 'ArrowDown') { event.preventDefault(); inst.list.focusCursor(); }
            else if (event.key === 'Escape') {
                event.preventDefault();
                if (input.value) { input.value = ''; run(); } else inst.list.focusCursor();
            } else return false;
        });
        inst.hooks.on('input', '[data-filter-form] input[type="date"]', (event, node) => node.form.elements.through.setCustomValidity(''));
        inst.hooks.on('submit', '[data-filter-form]', (event, node) => {
            event.preventDefault();
            const { since, through } = node.elements;
            if (since.value && through.value && through.value < since.value) {
                through.setCustomValidity(t(inst.ctx, 'filter_range_error'));
                through.reportValidity();
                return;
            }
            const filters = Object.assign({}, inst.filters);
            for (const field of Object.keys(FIELDS)) {
                const value = node.elements[field].value.trim();
                if (value) filters[field] = value;
                else delete filters[field];
            }
            close();
            inst.app.search({ filters, query: input.value.trim() });
        });
        inst.hooks.on('click', '[data-toggle-filters]', openAdvanced);
        inst.hooks.on('click', '[data-close-filters]', () => { close(); });
        inst.hooks.on('click', '[data-reset-filters]', () => reset(false));
        inst.hooks.on('click', '[data-clear-search]', () => { reset(true); input.focus(); });
        inst.hooks.on('click', '[data-drop-filter]', (event, node) => {
            const filters = Object.assign({}, inst.filters);
            delete filters[node.dataset.dropFilter];
            toggle.focus();
            inst.app.search({ filters });
        });

        inst.paint.set('palette', paint);
        inst.cleanups.push(() => clearTimeout(timer));

        return { open, openAdvanced, close, isOpen: () => !!form };
    }

    window.MailerPalette = { mount };
})();

    // The list of all open and recently closed tabs with a filter: at the end of the strip as soon as tabs are cut off, and
    // everywhere with its command.

    function closeTabPicker() {
        if (state.tabPicker) state.tabPicker.handle.close();
    }

    function toggleTabPicker() {
        if (state.tabPicker) return closeTabPicker();
        if (!state.openTabs.length && !state.tabNavigation.closed.length) return;
        const owner = state;
        const trigger = shellPart('[data-tab-toggle]');
        const search = tr('codeStudio.filterTabs', 'Filter by file name or path');
        const picker = { index: Math.max(0, state.activeTabIndex) };
        const handle = openPopover(trigger && !trigger.hidden ? trigger : shellPart('[data-tab-more]'), body => {
            body.dataset.tabPicker = '';
            body.innerHTML = `<div class="cs-popover-head cs-tab-filter">${csIcon('search', 15)}
                    <input type="text" autocomplete="off" spellcheck="false" aria-label="${esc(search)}" placeholder="${esc(search)}">
                </div>
                <div class="cs-popover-scroll cs-tab-results"></div>
                <div class="cs-popover-foot cs-tab-footer"><button type="button" class="cs-btn is-ghost is-small" data-close-saved>${esc(tr('codeStudio.closeSavedTabs', 'Close saved tabs'))}</button></div>`;
            picker.input = body.querySelector('input');
            picker.results = body.querySelector('.cs-tab-results');
            picker.closeSaved = body.querySelector('[data-close-saved]');
            picker.input.addEventListener('input', bind(() => {
                picker.index = 0;
                renderTabPicker();
            }));
            picker.closeSaved.addEventListener('click', bind(() => {
                closeTabPicker();
                closeSavedTabs();
            }));
            body.addEventListener('keydown', bind(event => onTabPickerKey(event, picker)));
        }, {
            label: tr('codeStudio.tabPicker', 'Switch tabs'), title: tr('codeStudio.openTabs', 'Open tabs'), className: 'cs-tab-picker', maxHeight: 510, placement: 'bottom-end',
            focus: 'input', sheet: true, onClose: () => { if (owner.tabPicker === picker) owner.tabPicker = null; }
        });
        if (!handle) return;
        picker.handle = handle;
        state.tabPicker = picker;
        renderTabPicker();
        handle.reposition();
    }

    function onTabPickerKey(event, picker) {
        if (event.isComposing) return;
        if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'e') {
            event.preventDefault();
            event.stopPropagation();
            closeTabPicker();
        } else if (event.target === picker.input && event.key === 'Enter') {
            event.preventDefault();
            picker.results.querySelector('.is-selected [data-pick]')?.click();
        } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            const options = Array.from(picker.results.querySelectorAll('[data-pick]'));
            if (!options.length) return;
            const current = event.target.closest('.cs-tab-row') || picker.results.querySelector('.is-selected');
            const index = options.indexOf(current && current.querySelector('[data-pick]'));
            picker.index = (index + options.length + (event.key === 'ArrowDown' ? 1 : -1)) % options.length;
            picker.results.querySelector('.is-selected')?.classList.remove('is-selected');
            const next = options[picker.index];
            next.closest('.cs-tab-row').classList.add('is-selected');
            next.scrollIntoView({ block: 'nearest' });
            if (event.target !== picker.input) next.focus();
        }
    }

    function renderTabPicker() {
        const picker = state.tabPicker;
        if (!picker) return;
        const { input, results, closeSaved } = picker;
        const terms = input.value.toLowerCase().split(/\s+/);
        const entries = [];
        const section = (label, items, closed) => {
            const rows = [];
            for (const item of items) {
                const name = closed ? baseName(item.path) : studioTabLabel(item);
                const folder = item.path ? codeStudioDesktopPath(parentPath(item.path)) : '';
                if (!terms.every(term => (item.path + ' ' + name).toLowerCase().includes(term))) continue;
                const index = entries.push({ item, closed }) - 1;
                const pin = !closed && isSourceTab(item) ? `<button type="button" class="cs-iconbtn is-small cs-pin-action" data-pin aria-pressed="${!!item.pinned}" title="${esc(pinTabLabel(item))}" aria-label="${esc(pinTabLabel(item) + ': ' + signName(name))}">${csIcon('tab-pin', 15)}</button>` : '';
                const mark = item.conflict || item.saveError ? csIcon('warning', 14) : item.modified ? `<span class="cs-tab-modified cs-dot" role="img" aria-label="${esc(tr('codeStudio.unsavedChanges', 'Unsaved changes'))}"></span>` : '';
                rows.push(`<div class="cs-tab-row" data-row="${index}">
                    <button type="button" data-pick aria-current="${item === activeTab()}" title="${esc(signName(item.path || name))}">
                        ${closed ? csIcon('tab-reopen', 16) : tabSign(item)}<span class="cs-tab-row-text"><strong>${fileNameHTML(name)}</strong>${folder ? `<small>${fileNameHTML(folder)}</small>` : ''}</span>${mark}
                    </button>${pin}
                </div>`);
            }
            return rows.length ? `<h4>${esc(label)}<span>${rows.length}</span></h4>${rows.join('')}` : '';
        };
        const top = results.scrollTop;
        results.innerHTML = section(tr('codeStudio.openTabs', 'Open tabs'), state.openTabs, false)
            + section(tr('codeStudio.recentlyClosed', 'Recently closed'), state.tabNavigation.closed, true)
            || `<p>${esc(tr('codeStudio.noResults', 'No results found'))}</p>`;
        results.scrollTop = top;
        closeSaved.disabled = !state.openTabs.some(canCloseSavedTab);
        picker.index = Math.min(picker.index, Math.max(0, entries.length - 1));
        results.querySelectorAll('[data-row]').forEach((row, index) => {
            const { item, closed } = entries[index];
            row.classList.toggle('is-selected', index === picker.index);
            row.querySelector('[data-pick]').addEventListener('click', bind(() => {
                closeTabPicker();
                if (closed) reopenClosedTab(item);
                else selectOpenTab(item);
            }));
            const pin = row.querySelector('[data-pin]');
            if (pin) pin.addEventListener('click', bind(() => {
                toggleTabPin(item);
                input.focus();
            }));
        });
        results.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' });
    }

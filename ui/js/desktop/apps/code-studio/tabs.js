    // Each workspace activation gets a fresh history. Only pins are part of the persisted tab session.
    function createTabNavigation() {
        return { back: [], forward: [], closed: [], replaying: false };
    }

    function tabLocation(tab) {
        const view = focusedEditorView(tab);
        const snapshot = tab.editorSnapshot;
        const range = (view?.state || snapshot?.state)?.selection.main;
        const text = view?.textarea;
        const [anchor, head] = range ? [range.anchor, range.head]
            : text ? [text.selectionStart, text.selectionEnd] : snapshot?.selection || [0, 0];
        return { tab, anchor, head, secondary: !!view && view === tab.secondaryView };
    }

    function pushTabLocation(stack, location) {
        const last = stack.at(-1);
        if (last && last.tab === location.tab && last.anchor === location.anchor && last.head === location.head) return;
        stack.push(location);
        if (stack.length > 100) stack.shift();
    }

    function rememberTabLocation() {
        const nav = state.tabNavigation;
        if (nav.replaying || !activeTab()) return;
        pushTabLocation(nav.back, tabLocation(activeTab()));
        nav.forward.length = 0;
        updateTabNavigation();
    }

    // Only the primary linked view maps the stored positions, even when the change originated in the other pane.
    function mapTabLocations(tab, changes) {
        const nav = state.tabNavigation;
        for (const stack of [nav.back, nav.forward]) {
            for (const location of stack) {
                if (location.tab !== tab) continue;
                location.anchor = changes.mapPos(Math.min(changes.length, location.anchor), 1);
                location.head = changes.mapPos(Math.min(changes.length, location.head), 1);
            }
        }
    }

    function restoreTabLocation(tab, location) {
        const view = (location.secondary && tab.secondaryView) || tab.view;
        if (!view) return;
        const length = view.state ? view.state.doc.length : view.textarea.value.length;
        const anchor = Math.min(location.anchor, length);
        const head = Math.min(location.head, length);
        if (view.state) {
            view.dispatch({ selection: { anchor, head }, scrollIntoView: true });
            view.focus();
        } else {
            view.textarea.focus();
            view.textarea.setSelectionRange(Math.min(anchor, head), Math.max(anchor, head), anchor > head ? 'backward' : 'forward');
        }
        renderStatus();
    }

    function selectOpenTab(tab) {
        const index = state.openTabs.indexOf(tab);
        if (index < 0) return;
        state.openRequest = null;
        // A visible split pane is already showing this document. Focus it without replacing the other pane.
        if (tab !== activeTab() && !tab.view) activateTab(index);
        const view = focusedEditorView(tab);
        if (view) (view.textarea || view).focus();
        else shellPart('[data-tab="' + index + '"]')?.focus();
    }

    function focusAfterTabClose() {
        if (activeTab()) selectOpenTab(activeTab());
        else shellPart('[data-tab-toggle]')?.focus();
    }

    function navigateTabHistory(direction) {
        const nav = state.tabNavigation;
        const from = direction < 0 ? nav.back : nav.forward;
        const to = direction < 0 ? nav.forward : nav.back;
        const current = activeTab() && tabLocation(activeTab());
        let location = from.pop();
        while (location && location.tab === current?.tab && location.head === current.head && location.anchor === current.anchor) {
            location = from.pop();
        }
        if (!location) return updateTabNavigation();
        if (current) pushTabLocation(to, current);
        nav.replaying = true;
        try {
            selectOpenTab(location.tab);
            restoreTabLocation(location.tab, location);
        } finally {
            nav.replaying = false;
            updateTabNavigation();
        }
    }

    function forgetTabLocations(tabs) {
        const nav = state.tabNavigation;
        nav.back = nav.back.filter(location => !tabs.includes(location.tab));
        nav.forward = nav.forward.filter(location => !tabs.includes(location.tab));
    }

    function rememberClosedTabs(tabs) {
        forgetTabLocations(tabs);
        const closed = state.tabNavigation.closed;
        // A bulk close should reopen the focused file first. Never retain a discarded buffer or a Git view.
        const current = activeTab();
        const ordered = tabs.filter(tab => tab !== current);
        if (tabs.includes(current)) ordered.push(current);
        for (const tab of ordered) {
            if (!isSourceTab(tab)) continue;
            const { anchor, head } = tabLocation(tab);
            closed.unshift({ path: tab.path, anchor, head });
            if (closed.length > MAX_PERSISTED_PATHS) closed.pop();
        }
    }

    function updateTabPaths(oldPath, newPath) {
        const remap = path => {
            if (path !== oldPath && !path.startsWith(oldPath + '/')) return path;
            return newPath ? newPath + path.slice(oldPath.length) : '';
        };
        state.recentFiles = normalizePersistedPaths(state.recentFiles.map(remap));
        const nav = state.tabNavigation;
        nav.closed = nav.closed.map(item => ({ ...item, path: remap(item.path) })).filter(item => item.path);
        renderTabPicker();
        updateTabNavigation();
        renderWindowMenus();
    }

    async function reopenClosedTab(entry = state.tabNavigation.closed[0]) {
        const target = state;
        const nav = target.tabNavigation;
        if (!entry || !nav.closed.includes(entry)) return;
        const path = entry.path;
        try {
            await openFile(path, true, tab => restoreTabLocation(tab, entry));
        } catch (error) {
            if (isLiveInstance(target) && target.tabNavigation === nav && nav.closed.includes(entry)) {
                runWithInstance(target, () => {
                    if (error.status === 404) updateTabPaths(path);
                    showOperationError(error);
                });
            }
        }
    }

    function toggleTabPin(tab = activeTab()) {
        if (!isSourceTab(tab) || !state.openTabs.includes(tab)) return;
        const current = activeTab();
        tab.pinned = !tab.pinned;
        state.openTabs.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned));
        state.activeTabIndex = state.openTabs.indexOf(current);
        renderTabs();
        saveState();
    }

    function canCloseSavedTab(tab) {
        return isSourceTab(tab) && !tab.pinned && !tabHasLocalState(tab);
    }

    function closeSavedTabs() {
        return closeTabs(canCloseSavedTab);
    }

    function pinTabLabel(tab) {
        return tab?.pinned ? tr('codeStudio.unpinTab', 'Unpin tab') : tr('codeStudio.pinTab', 'Pin tab');
    }

    function closeAllLabel() {
        return state.openTabs.some(tab => tab.pinned) ? tr('codeStudio.closeUnpinned', 'Close unpinned tabs') : tr('codeStudio.closeAll', 'Close all');
    }

    // Add just enough parent components to distinguish e.g. client/src/index.js and server/src/index.js.
    function tabContexts() {
        const groups = new Map();
        const labels = new Map();
        for (const tab of state.openTabs) {
            if (!isSourceTab(tab)) continue;
            const name = baseName(tab.path);
            if (!groups.has(name)) groups.set(name, []);
            groups.get(name).push(tab);
        }
        for (const group of groups.values()) {
            if (group.length < 2) continue;
            const dirs = group.map(tab => parentPath(tab.path).split('/').slice(2));
            const suffix = (parts, depth) => parts.slice(-depth).join('/') || '/';
            group.forEach((tab, index) => {
                const dir = dirs[index];
                let depth = 1;
                while (depth < dir.length && dirs.some((other, i) => i !== index && suffix(dir, depth) === suffix(other, depth))) depth++;
                labels.set(tab, suffix(dir, depth));
            });
        }
        return labels;
    }

    function tabBarMarkup() {
        const title = tr('codeStudio.tabPicker', 'Switch tabs');
        const back = tr('codeStudio.navigateBack', 'Go back');
        const forward = tr('codeStudio.navigateForward', 'Go forward');
        return `<div class="cs-tab-bar">
            <button type="button" class="cs-tab-tool" data-tab-back disabled title="${esc(back)} (Alt+←)" aria-label="${esc(back)}">${buttonIcon('tab-back', '←')}</button>
            <button type="button" class="cs-tab-tool" data-tab-forward disabled title="${esc(forward)} (Alt+→)" aria-label="${esc(forward)}">${buttonIcon('tab-forward', '→')}</button>
            <div class="code-studio-tabs" data-tabs role="tablist" aria-label="${esc(tr('codeStudio.openTabs', 'Open tabs'))}"></div>
            <button type="button" class="cs-tab-tool cs-tab-toggle" data-tab-toggle aria-expanded="false" aria-haspopup="dialog" title="${esc(title)} (Ctrl+Shift+E)" aria-label="${esc(title)}">
                ${buttonIcon('tab-list', '≡')}<span data-tab-count></span>
            </button>
        </div>
        <section class="cs-tab-picker" data-tab-picker role="dialog" aria-label="${esc(title)}" hidden></section>`;
    }

    function wireTabBar() {
        shellPart('[data-tab-back]').onclick = bind(() => navigateTabHistory(-1));
        shellPart('[data-tab-forward]').onclick = bind(() => navigateTabHistory(1));
        shellPart('[data-tab-toggle]').onclick = bind(toggleTabPicker);
        const tabs = shellPart('[data-tabs]');
        tabs.addEventListener('keydown', bind(event => {
            const target = event.target.closest('[data-tab]');
            if (!target || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            const index = Number(target.dataset.tab);
            const count = state.openTabs.length;
            const keys = { ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count, Home: 0, End: count - 1 };
            if (!Object.hasOwn(keys, event.key)) return;
            event.preventDefault();
            const next = keys[event.key];
            activateTab(next);
            tabs.querySelector('[data-tab="' + next + '"]')?.focus();
        }));
        const observer = new ResizeObserver(() => revealActiveTab(tabs));
        observer.observe(tabs);
        registerDisposer(() => observer.disconnect());
    }

    function revealActiveTab(tabs) {
        const selected = tabs.querySelector('.cs-tab.active');
        if (!selected || tabs.scrollWidth <= tabs.clientWidth) return;
        const edge = tabs.getBoundingClientRect();
        const rect = selected.getBoundingClientRect();
        if (rect.left < edge.left) tabs.scrollLeft -= edge.left - rect.left;
        else if (rect.right > edge.right) tabs.scrollLeft += rect.right - edge.right;
    }

    function updateTabNavigation() {
        const nav = state.tabNavigation;
        const bar = shellPart('.cs-tab-bar');
        if (!bar) return;
        bar.querySelector('[data-tab-back]').disabled = !nav.back.length;
        bar.querySelector('[data-tab-forward]').disabled = !nav.forward.length;
        bar.querySelector('[data-tab-count]').textContent = String(state.openTabs.length);
        bar.querySelector('[data-tab-toggle]').disabled = !state.openTabs.length && !nav.closed.length;
    }

    function closeTabPicker() {
        state.tabPicker?.close();
    }

    function toggleTabPicker() {
        if (state.tabPicker) return closeTabPicker();
        const panel = shellPart('[data-tab-picker]');
        const trigger = shellPart('[data-tab-toggle]');
        if (!panel || trigger.disabled) return;
        const owner = state;
        const search = tr('codeStudio.filterTabs', 'Filter by file name or path');
        panel.innerHTML = `<div class="cs-tab-filter">
            ${buttonIcon('search', '⌕')}
            <input type="text" autocomplete="off" spellcheck="false" aria-label="${esc(search)}" placeholder="${esc(search)}">
            <button type="button" class="cs-tab-tool" data-dismiss title="${esc(tr('desktop.close', 'Close'))}" aria-label="${esc(tr('desktop.close', 'Close'))}">${buttonIcon('x', '×')}</button>
        </div>
        <div class="cs-tab-results"></div>
        <div class="cs-tab-footer"><button type="button" data-close-saved>${esc(tr('codeStudio.closeSavedTabs', 'Close saved tabs'))}</button></div>`;
        const input = panel.querySelector('input');
        const results = panel.querySelector('.cs-tab-results');
        const closeSaved = panel.querySelector('[data-close-saved]');
        const releaseFocus = trapDialogFocus(panel);
        const outside = event => {
            if (!panel.contains(event.target) && !trigger.contains(event.target)) close();
        };
        function close() {
            if (owner.tabPicker?.close !== close) return;
            owner.tabPicker = null;
            unregister();
            document.removeEventListener('pointerdown', outside, true);
            document.removeEventListener('focusin', outside, true);
            panel.onkeydown = null;
            trigger.setAttribute('aria-expanded', 'false');
            releaseFocus();
            panel.hidden = true;
            panel.replaceChildren();
        }
        const unregister = registerDisposer(close);
        const picker = owner.tabPicker = { close, input, results, closeSaved, index: 0 };
        panel.hidden = false;
        trigger.setAttribute('aria-expanded', 'true');
        panel.querySelector('[data-dismiss]').onclick = close;
        closeSaved.onclick = bind(() => { close(); closeSavedTabs(); });
        input.oninput = bind(() => { picker.index = 0; renderTabPicker(); });
        panel.onkeydown = event => {
            event.stopPropagation();
            if (event.isComposing) return;
            if (event.key === 'Escape' || ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'e')) {
                event.preventDefault();
                close();
            } else if (event.target === input && event.key === 'Enter') {
                event.preventDefault();
                results.querySelector('.is-selected [data-pick]')?.click();
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                const options = results.querySelectorAll('[data-pick]');
                if (!options.length) return;
                const current = event.target.closest('.cs-tab-row') || results.querySelector('.is-selected');
                const index = [...options].indexOf(current?.querySelector('[data-pick]'));
                picker.index = (index + options.length + (event.key === 'ArrowDown' ? 1 : -1)) % options.length;
                results.querySelector('.is-selected')?.classList.remove('is-selected');
                const next = options[picker.index];
                next.closest('.cs-tab-row').classList.add('is-selected');
                next.scrollIntoView({ block: 'nearest' });
                if (event.target !== input) next.focus();
            }
        };
        document.addEventListener('pointerdown', outside, true);
        document.addEventListener('focusin', outside, true);
        renderTabPicker();
        input.focus();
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
                const haystack = (item.path + ' ' + name).toLowerCase();
                if (!terms.every(term => haystack.includes(term))) continue;
                const index = entries.push({ item, closed }) - 1;
                const pin = !closed && isSourceTab(item) ? `<button type="button" class="cs-tab-tool cs-pin-action" data-pin aria-pressed="${!!item.pinned}" title="${esc(pinTabLabel(item))}" aria-label="${esc(pinTabLabel(item) + ' · ' + name)}">${buttonIcon('tab-pin', '')}</button>` : '';
                const dirty = item.modified ? `<span class="cs-tab-modified" role="img" aria-label="${esc(tr('codeStudio.unsavedChanges', 'Unsaved changes'))}"></span>` : '';
                const icon = closed ? 'tab-reopen' : fileIconName(item.path);
                rows.push(`<div class="cs-tab-row" data-row="${index}">
                    <button type="button" data-pick aria-current="${item === activeTab()}" title="${esc(item.path)}">
                        ${buttonIcon(icon, '·')}<span class="cs-tab-row-text"><strong>${esc(name)}</strong><small>${esc(item.path)}</small></span>${dirty}
                    </button>${pin}
                </div>`);
            }
            return rows.length ? `<h4>${esc(label)}<span>${rows.length}</span></h4>${rows.join('')}` : '';
        };
        const html = section(tr('codeStudio.openTabs', 'Open tabs'), state.openTabs, false)
            + section(tr('codeStudio.recentlyClosed', 'Recently closed'), state.tabNavigation.closed, true);
        results.innerHTML = html || `<p>${esc(tr('codeStudio.noResults', 'No results found'))}</p>`;
        closeSaved.disabled = !state.openTabs.some(canCloseSavedTab);
        picker.index = Math.min(picker.index, Math.max(0, entries.length - 1));
        results.querySelectorAll('[data-row]').forEach((row, index) => {
            const { item, closed } = entries[index];
            row.classList.toggle('is-selected', index === picker.index);
            row.querySelector('[data-pick]').onclick = bind(() => {
                picker.close();
                if (closed) reopenClosedTab(item);
                else selectOpenTab(item);
            });
            const pin = row.querySelector('[data-pin]');
            if (pin) pin.onclick = bind(() => {
                toggleTabPin(item);
                input.focus();
            });
        });
        results.querySelector('.is-selected')?.scrollIntoView({ block: 'nearest' });
    }

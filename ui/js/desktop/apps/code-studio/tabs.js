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
        if (tab !== activeTab() && !tab.view && !tab.kindHandle) activateTab(index);
        const view = focusedEditorView(tab);
        if (tab.kindHandle) tab.kindHandle.focus();
        else if (view) (view.textarea || view).focus();
        else shellPart('[data-tab="' + index + '"]')?.focus();
    }

    function focusAfterTabClose() {
        if (activeTab()) selectOpenTab(activeTab());
        else focusEditor();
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

    // The strip: the tabs, the picker (only while not all tabs fit), the export button of the desktop, the eye, split and
    // "more".
    function tabBarMarkup() {
        const picker = tr('codeStudio.tabPicker', 'Switch tabs');
        const more = tr('codeStudio.moreActions', 'More');
        const split = tr('codeStudio.splitRight', 'Split Right');
        const eye = tr('codeStudio.previewToggle', 'Toggle HTML Preview');
        const button = (hook, icon, label, attributes = '') => `<button type="button" class="cs-iconbtn is-small" ${hook} title="${esc(label)}" aria-label="${esc(label)}"${attributes}>${csIcon(icon, 14)}</button>`;
        return `<div class="cs-tab-bar">
            <div class="cs-tabs" data-tabs role="tablist" aria-label="${esc(tr('codeStudio.openTabs', 'Open tabs'))}"></div>
            <button type="button" class="cs-tab-toggle cs-iconbtn is-small" data-tab-toggle aria-expanded="false" aria-haspopup="dialog" title="${esc(picker)} (${esc(shortcutText('Ctrl+Shift+E'))})" aria-label="${esc(picker)}" hidden>${csIcon('chevron-down', 12)}<span data-tab-count></span></button>
            <div class="cs-tab-tools">
                <span class="cs-tab-export" data-export-host></span>
                ${button('data-hp-eye', 'eye', `${eye} (${shortcutText('Ctrl+Shift+V')})`, ' aria-pressed="false"')}
                ${button('data-tab-split', 'split-right', `${split} (${shortcutText('Ctrl+\\')})`, ' aria-pressed="false"')}
                ${button('data-tab-more', 'more', more, ' aria-haspopup="menu"')}
            </div>
        </div>
        <section class="cs-tab-picker" data-tab-picker role="dialog" aria-label="${esc(picker)}" hidden></section>`;
    }

    function wireTabBar() {
        shellPart('[data-tab-toggle]').addEventListener('click', bind(toggleTabPicker));
        shellPart('[data-hp-eye]').addEventListener('click', bind(togglePreviewOfActiveTab));
        shellPart('[data-tab-split]').addEventListener('click', bind(() => runCommand('toggle-split')));
        const more = shellPart('[data-tab-more]');
        more.addEventListener('click', bind(() => openMenu(more, () => commandMenu(['navigate-back', 'navigate-forward', 'switch-tab', '-', 'pin-tab',
            'reopen-tab', '-', 'close-tab', 'close-others', 'close-saved', 'close-all', '-', 'split-right', 'split-down']), { label: more.title })));
        const tabs = shellPart('[data-tabs]');
        wireTabDrag(tabs);
        tabs.addEventListener('keydown', bind(event => {
            const target = event.target.closest('[data-tab]');
            if (!target || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
            const index = Number(target.dataset.tab);
            const count = state.openTabs.length;
            const keys = { ArrowLeft: (index + count - 1) % count, ArrowRight: (index + 1) % count, Home: 0, End: count - 1 };
            if (event.key === 'Delete') {
                event.preventDefault();
                closeTab(index);
                return;
            }
            if (!Object.hasOwn(keys, event.key)) return;
            event.preventDefault();
            const next = keys[event.key];
            activateTab(next);
            tabs.querySelector('[data-tab="' + next + '"]')?.focus();
        }));
        // The wheel scrolls the strip sideways, there is no other direction in it.
        tabs.addEventListener('wheel', event => {
            if (event.deltaX || event.ctrlKey || tabs.scrollWidth <= tabs.clientWidth) return;
            event.preventDefault();
            tabs.scrollLeft += event.deltaY;
        }, { passive: false });
        const observer = new ResizeObserver(bind(() => {
            syncTabOverflow(tabs);
            revealActiveTab(tabs);
        }));
        observer.observe(tabs);
        registerDisposer(() => observer.disconnect());
    }

    // The picker button appears when tabs are cut off. It takes room itself, so it only goes when they fit beside it.
    function syncTabOverflow(tabs) {
        const toggle = shellPart('[data-tab-toggle]');
        toggle.hidden = tabs.scrollWidth <= tabs.clientWidth && !state.tabPicker;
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
        const toggle = shellPart('[data-tab-toggle]');
        if (!toggle) return;
        setText(toggle.querySelector('[data-tab-count]'), String(state.openTabs.length));
        const split = shellPart('[data-tab-split]');
        const disabled = !state.splitMode && policyDisables('split-right');
        if (split.disabled !== disabled) split.disabled = disabled;
        setAttribute(split, 'aria-pressed', state.splitMode ? 'true' : 'false');
        renderWindowMenus();
    }

    function closeTabPicker() {
        state.tabPicker?.close();
    }

    function toggleTabPicker() {
        if (state.tabPicker) return closeTabPicker();
        const panel = shellPart('[data-tab-picker]');
        const trigger = shellPart('[data-tab-toggle]');
        if (!panel || (!state.openTabs.length && !state.tabNavigation.closed.length)) return;
        const owner = state;
        const search = tr('codeStudio.filterTabs', 'Filter by file name or path');
        panel.innerHTML = `<div class="cs-tab-filter">
            ${csIcon('search', 15)}
            <input type="text" autocomplete="off" spellcheck="false" aria-label="${esc(search)}" placeholder="${esc(search)}">
            <button type="button" class="cs-iconbtn is-small" data-dismiss title="${esc(tr('desktop.close', 'Close'))}" aria-label="${esc(tr('desktop.close', 'Close'))}">${csIcon('x', 15)}</button>
        </div>
        <div class="cs-tab-results"></div>
        <div class="cs-tab-footer"><button type="button" class="cs-btn is-ghost is-small" data-close-saved>${esc(tr('codeStudio.closeSavedTabs', 'Close saved tabs'))}</button></div>`;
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
                const pin = !closed && isSourceTab(item) ? `<button type="button" class="cs-iconbtn is-small cs-pin-action" data-pin aria-pressed="${!!item.pinned}" title="${esc(pinTabLabel(item))}" aria-label="${esc(pinTabLabel(item) + ' · ' + name)}">${csIcon('tab-pin', 15)}</button>` : '';
                const dirty = item.modified ? `<span class="cs-tab-modified cs-dot" role="img" aria-label="${esc(tr('codeStudio.unsavedChanges', 'Unsaved changes'))}"></span>` : '';
                const icon = closed ? csIcon('tab-reopen', 16) : tabSign(item);
                rows.push(`<div class="cs-tab-row" data-row="${index}">
                    <button type="button" data-pick aria-current="${item === activeTab()}" title="${esc(item.path)}">
                        ${icon}<span class="cs-tab-row-text"><strong>${esc(name)}</strong><small>${esc(item.path)}</small></span>${dirty}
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

    function tabSign(tab) {
        return isSourceTab(tab) ? fileBadge(tab.path) : csIcon(editorKindIcon(tab) || 'file', 14);
    }

    function renderTabs() {
        const tabs = shellPart('[data-tabs]');
        if (!tabs) return;
        const signature = JSON.stringify([state.activeTabIndex, state.readOnly, state.openTabs.map(tab => [tab.path, tab.kind, isSourceTab(tab) ? '' : studioTabLabel(tab), !!tab.modified, !!tab.pinned])]);
        if (tabs.dataset.signature === signature) return;
        tabs.dataset.signature = signature;
        const contexts = tabContexts();
        const close = tr('codeStudio.closeTab', 'Close tab');
        const unsaved = tr('codeStudio.unsavedChanges', 'Unsaved changes');
        const focused = document.activeElement && tabs.contains(document.activeElement);
        tabs.innerHTML = state.openTabs.map((tab, index) => {
            const active = index === state.activeTabIndex;
            const title = tab.path || studioTabLabel(tab);
            return `<div class="cs-tab${active ? ' active' : ''}${tab.modified ? ' modified' : ''}${tab.pinned ? ' pinned' : ''}" data-tab="${index}" draggable="true" role="tab" tabindex="${active ? 0 : -1}" aria-selected="${active}" title="${esc(title)}${tab.modified ? ' \u2022 ' + esc(unsaved) : ''}">
                ${tabSign(tab)}<span class="cs-tab-name">${esc(studioTabLabel(tab))}</span>
                ${contexts.has(tab) ? `<small class="cs-tab-context">${esc(contexts.get(tab))}</small>` : ''}
                <span class="cs-tab-end">${tab.pinned ? `<span class="cs-tab-pin" title="${esc(pinTabLabel(tab))}">${csIcon('tab-pin', 12)}</span>` : ''}${tab.modified ? '<span class="cs-tab-modified cs-dot"></span>' : ''}<span class="cs-tab-close" data-close="${index}" title="${esc(close)}">${csIcon('close', 12)}</span></span>
            </div>`;
        }).join('');
        if (focused) tabs.querySelector('[data-tab][tabindex="0"]')?.focus({ preventScroll: true });
        syncTabOverflow(tabs);
        revealActiveTab(tabs);
        updateTabNavigation();
        renderTabPicker();
        highlightActiveTreeRow();
        updateSuggestionStatus();
        renderAgentContext();
        previewAfterTabs();
        renderDeckState();
    }

    function wireTabDrag(tabs) {
        const tabOf = event => event.target.closest('[data-tab]');
        const clear = () => tabs.querySelectorAll('.drag-over-left, .drag-over-right').forEach(tab => tab.classList.remove('drag-over-left', 'drag-over-right'));
        tabs.addEventListener('click', bind(event => {
            const element = tabOf(event);
            if (!element) return;
            const tab = state.openTabs[Number(element.dataset.tab)];
            if (event.target.closest('[data-close]')) closeTab(Number(element.dataset.tab));
            else if (event.target.closest('.cs-tab-pin')) toggleTabPin(tab);
            else selectOpenTab(tab);
        }));
        tabs.addEventListener('mousedown', event => { if (event.button === 1) event.preventDefault(); }); // no autoscroll
        tabs.addEventListener('auxclick', bind(event => {
            const element = tabOf(event);
            if (event.button !== 1 || !element) return;
            event.preventDefault();
            closeTab(Number(element.dataset.tab));
        }));
        tabs.addEventListener('dblclick', bind(event => { if (event.target === tabs) runCommand('new-file'); }));
        tabs.addEventListener('contextmenu', bind(event => {
            event.preventDefault();
            event.stopPropagation();
            const element = tabOf(event);
            if (element) showTabContextMenu(Number(element.dataset.tab), event);
        }));
        tabs.addEventListener('dragstart', bind(event => {
            const element = tabOf(event);
            if (!element) return;
            event.dataTransfer.setData('text/plain', element.dataset.tab);
            event.dataTransfer.effectAllowed = 'move';
            element.classList.add('dragging');
        }));
        tabs.addEventListener('dragend', event => {
            clear();
            tabOf(event)?.classList.remove('dragging');
        });
        tabs.addEventListener('dragover', bind(event => {
            const element = tabOf(event);
            if (!element) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = 'move';
            const rect = element.getBoundingClientRect();
            clear();
            element.classList.add(event.clientX < rect.left + rect.width / 2 ? 'drag-over-left' : 'drag-over-right');
        }));
        tabs.addEventListener('dragleave', event => { if (!tabs.contains(event.relatedTarget)) clear(); });
        tabs.addEventListener('drop', bind(event => {
            const element = tabOf(event);
            clear();
            if (!element) return;
            event.preventDefault();
            const from = Number(event.dataTransfer.getData('text/plain') || NaN);
            const to = Number(element.dataset.tab);
            if (!Number.isInteger(from) || from === to) return;
            const rect = element.getBoundingClientRect();
            reorderTab(from, to, event.clientX < rect.left + rect.width / 2);
        }));
    }

    function showTabContextMenu(index, event) {
        const tab = state.openTabs[index];
        if (!tab) return;
        const items = [
            { id: 'pin-tab', label: pinTabLabel(tab), icon: 'pin', hidden: !isSourceTab(tab), action: bind(() => toggleTabPin(tab)) },
            { id: 'close', label: tr('codeStudio.closeTab', 'Close tab'), icon: 'x', action: bind(() => closeTab(state.openTabs.indexOf(tab))) },
            { id: 'close-others', label: tr('codeStudio.closeOthers', 'Close others'), icon: 'close-others', disabled: !state.openTabs.some(other => other !== tab && !other.pinned), action: bind(() => closeOtherTabs(state.openTabs.indexOf(tab))) },
            { id: 'close-saved', label: tr('codeStudio.closeSavedTabs', 'Close saved tabs'), icon: 'close-saved', disabled: !state.openTabs.some(canCloseSavedTab), action: bind(closeSavedTabs) },
            { id: 'close-all', label: closeAllLabel(), icon: 'close-all', disabled: !state.openTabs.some(item => !item.pinned), action: bind(closeAllTabs) },
            { id: 'reopen-tab', label: tr('codeStudio.reopenTab', 'Reopen closed tab'), icon: 'tab-reopen', shortcut: 'Alt+Shift+T', disabled: !state.tabNavigation.closed.length, action: bind(() => reopenClosedTab()) },
            { separator: true },
            { id: 'save', label: tr('codeStudio.save', 'Save'), icon: 'save', shortcut: 'Ctrl+S', hidden: !isSourceTab(tab), disabled: !tab.modified, action: bind(() => { activateTab(index); saveCurrentFile(); }) },
            { id: 'copy-path', label: tr('codeStudio.copyPath', 'Copy path'), icon: 'copy-path', hidden: !isSourceTab(tab), action: bind(() => copyTextToClipboard(tab.path)) },
            { separator: true },
            { id: 'open-to-side', label: tr('codeStudio.openToSide', 'Open to the Side'), icon: 'split-right', hidden: !isSourceTab(tab), action: bind(() => openToSide(tab.path)) },
            { id: 'split-right', label: tr('codeStudio.splitRight', 'Split Right'), icon: 'split-right', hidden: !isSourceTab(tab), checked: state.splitMode === 'right', action: bind(() => { activateTab(index); splitEditor('right'); }) },
            { id: 'split-down', label: tr('codeStudio.splitDown', 'Split Down'), icon: 'split-down', hidden: !isSourceTab(tab), checked: state.splitMode === 'down', action: bind(() => { activateTab(index); splitEditor('down'); }) }
        ];
        showStudioContextMenu(event, items);
    }

    function closeOtherTabs(index) {
        const keep = state.openTabs[Number.isInteger(index) ? index : state.activeTabIndex];
        if (!keep) return false;
        return closeTabs(tab => tab !== keep && !tab.pinned);
    }

    function closeAllTabs() {
        return closeTabs(tab => !tab.pinned);
    }

    function reorderTab(fromIndex, toIndex, insertBefore) {
        if (fromIndex < 0 || fromIndex >= state.openTabs.length) return;
        const tab = state.openTabs.splice(fromIndex, 1)[0];
        let newIndex = toIndex;
        if (fromIndex < toIndex) newIndex--;
        if (!insertBefore) newIndex++;
        const boundary = state.openTabs.filter(item => item.pinned).length;
        newIndex = tab.pinned ? Math.max(0, Math.min(boundary, newIndex)) : Math.max(boundary, Math.min(state.openTabs.length, newIndex));
        state.openTabs.splice(newIndex, 0, tab);
        if (state.activeTabIndex === fromIndex) {
            state.activeTabIndex = newIndex;
        } else if (fromIndex < state.activeTabIndex && newIndex >= state.activeTabIndex) {
            state.activeTabIndex--;
        } else if (fromIndex > state.activeTabIndex && newIndex <= state.activeTabIndex) {
            state.activeTabIndex++;
        }
        renderTabs();
        saveState();
    }

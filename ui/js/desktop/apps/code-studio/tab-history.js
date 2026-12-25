    // Where the user was: back and forward between places in open tabs, the files that were closed last, and pinned tabs.
    // The strip itself is in tabs.js.

    const CLOSED_TABS_KEPT = 20;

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
        const added = ordered.filter(isSourceTab).map(tab => {
            const { anchor, head } = tabLocation(tab);
            return { path: tab.path, anchor, head, inline: inlineOfClosedTab(tab) };
        }).reverse();
        closed.unshift(...added);
        closed.length = Math.min(closed.length, CLOSED_TABS_KEPT);
        return added;
    }

    function updateTabPaths(oldPath, newPath) {
        const remap = path => {
            if (path !== oldPath && !path.startsWith(oldPath + '/')) return path;
            return newPath ? newPath + path.slice(oldPath.length) : '';
        };
        renameRecentFiles(oldPath, newPath);
        moveBesideTabs(remap);
        const nav = state.tabNavigation;
        nav.closed = nav.closed.map(item => ({ ...item, path: remap(item.path) })).filter(item => item.path);
        renderTabPicker();
        updateTabNavigation();
        renderWindowMenus();
    }

    // The file opens at the place where it was left. Without a file openFile says so and forgets the entry.
    async function reopenClosedTab(entry = state.tabNavigation.closed[0]) {
        if (!entry || !state.tabNavigation.closed.includes(entry)) return;
        await openFile(entry.path, true, tab => {
            restoreTabLocation(tab, entry);
            restoreInlineEdit(tab, entry.inline);
        });
    }

    function toggleTabPin(tab = activeTab()) {
        if (!isSourceTab(tab) || !state.openTabs.includes(tab)) return;
        const current = activeTab();
        tab.pinned = !tab.pinned;
        if (tab.pinned) tab.preview = false;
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

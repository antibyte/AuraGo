    // The tabs of files that are moved, replaced or deleted, in every window that shows the workspace. What somebody typed
    // stays on screen whatever happens to its file: only a text that is on disk goes with its tab, or one the user has given
    // up in the question before. Called through follow of mutatePath(), so no save runs in between.
    //
    //   const unsaved = await unsavedTexts(target, entries)      for the question: { tabs, names, windows }
    //   makeRoomForTabs(moved)                                   two tabs of one window cannot show the same file
    //   filesHaveGone(workspaceId, [entry], given)               the tabs of deleted files

    // The unsaved text of these files and folders. tabs: in this window. windows: how many others have some, also in another
    // tab of the browser. names: the files that are unsaved there.
    async function unsavedTexts(target, entries) {
        const { workspaceId } = target;
        const concerned = path => entries.some(entry => FILE_MOVES.isWithin(path, entry.path));
        const unsavedIn = instance => instance.openTabs.filter(tab => isSourceTab(tab) && tab.modified && concerned(tab.path));
        const drafts = (await listDrafts()).filter(draft => draft.kind === 'file' && draft.workspace === workspaceId && draft.page !== draftPage() && concerned(draft.path));
        const shown = drafts.length ? await shownDrafts(drafts.map(draft => draft.key)) : new Set();
        const pages = drafts.filter(draft => shown.has(draft.key));
        const others = windowsOnWorkspace(workspaceId).filter(instance => instance !== target && unsavedIn(instance).length);
        return {
            tabs: unsavedIn(target), windows: others.length + new Set(pages.map(draft => draft.page)).size,
            names: Array.from(new Set([...others.flatMap(unsavedIn), ...pages].map(item => item.path)))
        };
    }

    // For one file that something else takes the place of.
    function unsavedSentence({ tabs, windows }) {
        if (!tabs.length && !windows) return '';
        const where = tabs.length ? tr('codeStudio.takenUnsaved', 'It is open and has changes that are not saved.')
            : windows === 1 ? tr('codeStudio.takenUnsavedWindow', 'It is open in the other window and has changes there that are not saved.')
                : tr('codeStudio.takenUnsavedWindows', 'It is open in {{count}} other windows and has changes there that are not saved.', { count: formatNumber(windows) });
        return where + ' ' + tr('codeStudio.takenUnsavedStays', 'That text stays in its tab.');
    }

    // moved: { tab, path }, the tabs of this window that get another path. A tab that has this path already shows the file
    // that was there before. Without unsaved text one of the two goes, with unsaved text in both the old one gets a free name.
    function makeRoomForTabs(moved) {
        moved.forEach(({ tab, path }) => {
            const old = state.openTabs.find(other => other !== tab && isSourceTab(other) && other.path === path && !moved.some(item => item.tab === other));
            if (!old) return;
            if (!old.modified) {
                takeTabsOut([old]);
            } else if (!tab.modified) {
                takeTabsOut([tab]);
                lookAgainAfterMove(old);
            } else {
                keepUnderFreeName(old);
            }
        });
    }

    function lookAgainAfterMove(tab) {
        const target = state;
        Promise.resolve(tab.pathMutation).then(() => reloadCleanTabFromDisk(target, tab));
    }

    function keepUnderFreeName(tab) {
        const name = baseName(tab.path);
        const folder = parentPath(tab.path);
        const taken = { has: other => nameIsTaken(folder, other) || state.openTabs.some(item => item.path === joinPath(folder, other)) };
        const free = FILE_MOVES.freeName(name, taken, false);
        tab.path = joinPath(folder, free);
        tab.sha = ''; // There must be no such file yet.
        tab.saved = null;
        tab.conflict = tab.saveError = tab.sent = tab.unconfirmed = null;
        updateTabModified(tab);
        showNotice({
            tone: 'warning', stays: true, text: tr('codeStudio.textKeptAs', 'Your unsaved text of {{name}} is in {{copy}} now', { name, copy: free }),
            detail: tr('codeStudio.textKeptHint', 'It is not saved yet.'), actions: [{ id: 'show', label: tr('codeStudio.show', 'Show'), run: () => { if (state.openTabs.includes(tab)) activateTab(state.openTabs.indexOf(tab)); } }]
        });
    }

    // given: Map of tab to the text the user gave up when he was asked about the deletion.
    function filesHaveGone(workspaceId, entries, given, asked) {
        entries.forEach(entry => breakpointPathMoved(workspaceId, entry.path));
        windowsOnWorkspace(workspaceId).forEach(instance => runWithInstance(instance, () => {
            const tabs = state.openTabs.filter(tab => !isVirtualTab(tab) && entries.some(entry => FILE_MOVES.isWithin(tab.path, entry.path)));
            const kept = tabs.filter(tab => textWouldBeLost(tab, given));
            closeTabsOf(entries, kept);
            kept.forEach(tab => setTabConflict(tab, { kind: 'deleted', sha: '', kept: true }));
            if (instance !== asked) sayTabsGone(tabs.filter(tab => !kept.includes(tab)).map(tab => tab.path));
        }));
    }

    // Takes tabs out of the strip; the one in front stays there or the next one takes its place.
    function takeTabsOut(tabs) {
        const front = activeTab();
        const index = state.activeTabIndex;
        if ([state.splitPrimaryTab, state.splitSecondaryTab].some(tab => tab && tabs.includes(tab))) resetSplitState();
        forgetTabLocations(tabs);
        tabs.forEach(tab => {
            destroyTabView(tab, true);
            dropDraft(tab);
        });
        state.openTabs = state.openTabs.filter(tab => !tabs.includes(tab));
        state.activeTabIndex = state.openTabs.includes(front) ? state.openTabs.indexOf(front) : Math.min(index, state.openTabs.length - 1);
        renderTabs();
        renderBreadcrumbs();
        renderEditor();
        renderStatus();
    }

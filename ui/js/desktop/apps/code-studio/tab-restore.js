    // The tabs of last time. The strip has all of them at once, but only the files on screen are read; every other one when its
    // tab is opened for the first time. Until then the tab has the problem 'unread': it has no text, so nothing saves it,
    // searches in it or sends it anywhere.

    const START_EXAMPLES = ['hello.go', 'hello.py', 'hello.c', 'hello.js', 'hello.ts'];
    const GONE_NAMES_SHOWN = 5;

    function newUnreadTab(path) {
        return Object.assign(newFileTab(path, ''), { problem: { kind: 'unread' } });
    }

    function tabIsUnread(tab) { return !!tab && !!tab.problem && tab.problem.kind === 'unread'; }

    // What keeps a tab from showing its file. A tab that was not read yet has no trouble, and neither has one with a view.
    function tabProblem(tab) { return tabIsUnread(tab) || tabView(tab) ? null : tab.problem || null; }

    // The last step before a workspace appears: reads the files on screen. applyWorkspaceSession() has made the tabs.
    async function restoreTabs() {
        const target = state;
        if (!target) return;
        const navigation = target.tabNavigation;
        const here = () => isLiveInstance(target) && target.tabNavigation === navigation;
        if (target.firstVisit && !target.openTabs.length && !target.launchPaths.length && !workspaceIsRemote(target)) {
            const examples = START_EXAMPLES.map(name => WORKSPACE_ROOT + '/' + name).filter(path => target.files.some(file => file.path === path && file.type !== 'directory'));
            target.openTabs = examples.map(newUnreadTab);
            target.activeTabIndex = examples.length ? 0 : -1;
        }
        if (target.firstVisit) target.saveWaits = true; // The next one is no first visit, even when nothing is opened now.
        restoreSplitTabs();
        target.tabsKnown = true;
        target.tabsGone = [];
        const gone = [];
        // Unsaved text of last time comes first: it is there also when the file is gone or cannot be read now.
        const drafts = await draftsFor(target, 'file', target.openTabs.map(tab => tab.path));
        if (!here()) return;
        const back = runWithInstance(target, () => state.openTabs.filter(tab => tabIsUnread(tab) && drafts.has(tab.path)));
        runWithInstance(target, () => back.forEach(tab => takeDraft(tab, drafts.get(tab.path))));
        const compared = back.map(tab => ({ tab, done: reloadCleanTabFromDisk(target, tab) }));
        await Promise.all(compared.filter(({ tab }) => runWithInstance(target, () => tabIsShown(tab))).map(({ done }) => done));
        if (!here()) return;
        let shown = runWithInstance(target, () => state.openTabs.filter(tab => tabIsUnread(tab) && tabIsShown(tab)));
        // A file that does not exist any more loses its tab, and the next one takes its place. Every other trouble stays visible.
        while (shown.length) {
            const reads = await Promise.all(shown.map(tab => readTabFile(target, tab.path)));
            if (!here()) return;
            runWithInstance(target, () => {
                const lost = shown.filter((tab, index) => reads[index] && reads[index].gone);
                shown.forEach((tab, index) => { if (reads[index] && tabIsUnread(tab) && !lost.includes(tab)) takeReadResult(tab, reads[index]); });
                gone.push(...lost.map(tab => tab.path));
                dropTabs(lost);
                shown = lost.length ? state.openTabs.filter(tab => tabIsUnread(tab) && tabIsShown(tab)) : [];
            });
        }
        runWithInstance(target, () => {
            const asked = state.openRequest; // A file chosen in the tree meanwhile still comes to the front.
            activateTab(state.activeTabIndex, state.openTabs.length > 0, false);
            state.openRequest = asked;
            state.openTabs.filter(tabIsShown).forEach(tab => emit('file-open', { tab, path: tab.path, restored: true }));
            sayTabsGone(gone);
        });
    }

    // Takes tabs out of the strip whose files do not exist. They are not "recently closed" either.
    function dropTabs(tabs) {
        if (!tabs.length) return;
        const current = activeTab();
        const index = state.activeTabIndex;
        forgetTabLocations(tabs);
        tabs.forEach(tab => destroyTabView(tab, true));
        state.openTabs = state.openTabs.filter(tab => !tabs.includes(tab));
        state.activeTabIndex = state.openTabs.includes(current) ? state.openTabs.indexOf(current) : Math.min(index, state.openTabs.length - 1);
        if (state.splitMode && [state.splitPrimaryTab, state.splitSecondaryTab].some(tab => tabs.includes(tab))) resetSplitState();
        changeRecentFiles(list => list.filter(entry => !tabs.some(tab => tab.path === entry.path)));
    }

    // One message for all of them, also when some are noticed a moment later.
    function sayTabsGone(found) {
        if (!found.length) return;
        const paths = state.tabsGone = [...(state.tabsGone || []), ...found];
        const names = paths.slice(0, GONE_NAMES_SHOWN).map(codeStudioDesktopPath).join(', ') + (paths.length > GONE_NAMES_SHOWN ? ', \u2026' : '');
        flashStatus(paths.length === 1 ? tr('codeStudio.tabGone', '{{name}} does not exist any more, its tab is closed.', { name: names })
            : tr('codeStudio.tabsGone', 'These files do not exist any more, their tabs are closed: {{names}}', { names }), 10000);
    }

    /* ---- Reading a tab when it is opened ---- */

    // Resolves when the tab shows its file or the reason why not. Everybody who asks gets the same answer.
    function readUnreadTab(target, tab) {
        if (!tab.reading) tab.reading = readTabNow(target, tab).finally(() => { tab.reading = null; });
        return tab.reading;
    }

    async function readTabNow(target, tab) {
        const here = sameWorkspace(target);
        let read, path, drafts;
        do {
            path = tab.path;
            [read, drafts] = await Promise.all([runWithInstance(target, () => readTabFile(target, path)), draftsFor(target, 'file', [path])]);
            if (tab.pathMutation) await new Promise(resolve => setTimeout(resolve, 80));
        } while (here() && (tab.pathMutation || tab.path !== path)); // It gets another name just now.
        if (!read || !here() || !target.openTabs.includes(tab) || !tabIsUnread(tab)) return;
        runWithInstance(target, () => {
            const focused = !!tab.waitPage && tab.waitPage === document.activeElement;
            if (drafts.has(path)) {
                takeDraft(tab, drafts.get(path));
                takeDiskState(tab, read);
                showReplacedTab(tab);
            } else {
                takeDiskState(tab, read);
            }
            if (focused && tab === activeTab()) focusEditor();
        });
    }

    // Stands in the place of the editor while the file is on its way. It takes the keyboard and hands it to the editor.
    function mountUnreadPage(host, tab) {
        const instance = state;
        const page = document.createElement('div');
        page.className = 'cs-unread-page';
        page.tabIndex = -1;
        page.setAttribute('role', 'group');
        page.setAttribute('aria-label', tr('codeStudio.openingFile', 'Opening {{name}}…', { name: baseName(tab.path) }));
        page.setAttribute('aria-busy', 'true');
        host.append(page);
        tab.waitPage = page;
        // A fast answer needs no word about it.
        const note = setTimeout(bind(() => {
            showOpening(true);
            renderStatus(tr('codeStudio.openingFile', 'Opening {{name}}…', { name: baseName(tab.path) }));
        }), OPEN_NOTE_DELAY_MS);
        readUnreadTab(instance, tab);
        return {
            page,
            focus: () => page.focus({ preventScroll: true }),
            destroy: () => {
                clearTimeout(note);
                page.remove();
                if (tab.waitPage === page) tab.waitPage = null;
            }
        };
    }

    // Looks for files that were deleted since last time. One listing per folder tells it, no file is read.
    async function dropGoneTabs() {
        const target = state;
        const ask = requestsOf(target);
        const listings = new Map();
        const list = folder => {
            if (!listings.has(folder)) listings.set(folder, ask(() => apiClient.files(folder)));
            return listings.get(folder);
        };
        const gone = [];
        for (const tab of target.openTabs.filter(tabIsUnread)) {
            const { path } = tab;
            if (await DOC.fileIsGone(path, WORKSPACE_ROOT, list) && tab.path === path) gone.push(tab);
            if (!ask.here()) return;
        }
        runWithInstance(target, () => {
            const lost = gone.filter(tab => state.openTabs.includes(tab) && tabIsUnread(tab) && !tabIsShown(tab));
            if (!lost.length) return;
            dropTabs(lost);
            renderTabs();
            saveState();
            sayTabsGone(lost.map(tab => tab.path));
        });
    }

    on('workspace', () => { dropGoneTabs().catch(err => reportExtensionError('looking for deleted files', err)); });

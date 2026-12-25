    // The files in the tabs: opening them, and what happens to them when their file gets another name or goes. What a tab holds
    // and how it is saved is in document-files.js, closing in closing.js, the tabs of last time come back in tab-restore.js,
    // unsaved text of last time from drafts.js. How a tab looks is in tabs.js, how its text is edited in editor.js.
    //
    //   openFile(path, persist, onReady, options)  opens a file for good, or brings its tab to the front
    //   openFilePreview(path, onReady)             opens it in the preview tab, which the next preview replaces
    //   keepTab(tab)                               turns the preview tab into a normal one
    // Both resolve with the tab, or with null when the file does not exist or something else was opened meanwhile.

    const OPEN_NOTE_DELAY_MS = 200;

    async function openFile(path, persist, onReady, options) {
        const target = state;
        if (!target) return null;
        const preview = !!(options && options.preview);
        const request = target.openRequest = Symbol();
        path = normalizeCodeStudioPath(path);
        if (path === WORKSPACE_ROOT) {
            await refreshFiles(WORKSPACE_ROOT);
            return null;
        }
        if (onReady && VIEWER.hasSource(path)) return openAsText(path, onReady); // A place in it is a place in its text.
        const existing = state.openTabs.findIndex(tab => tab.path === path && !isVirtualTab(tab));
        if (existing >= 0) {
            const tab = state.openTabs[existing];
            if (!preview) tab.preview = false;
            activateTab(existing);
            emit('file-open', { tab, path });
            await reloadCleanTabFromDisk(target, tab);
            if (isLiveInstance(target)) runWithInstance(target, () => {
                if (!tabProblem(tab) && target.openTabs.includes(tab)) rememberRecentFile(tab.path);
                if (typeof onReady === 'function' && activeTab() === tab && tab.path === path && !tab.problem) onReady(tab);
            });
            return tab;
        }
        // A fast answer needs no word about it.
        const note = setTimeout(bindInstance(target, () => {
            if (target.openRequest !== request) return;
            renderStatus(tr('codeStudio.openingFile', 'Opening {{name}}…', { name: baseName(path) }));
            showOpening(true);
        }), OPEN_NOTE_DELAY_MS);
        const [read, drafts] = await Promise.all([readTabFile(target, path), draftsFor(target, 'file', [path])]);
        clearTimeout(note);
        if (isLiveInstance(target) && target.openRequest === request) runWithInstance(target, () => showOpening(false));
        if (!read || !isLiveInstance(target) || target.openRequest !== request) return null;
        return runWithInstance(target, () => {
            const draft = drafts.get(path);
            if (!draft && (read.gone || (read.problem && read.problem.kind === 'no-file'))) {
                state.openRequest = null;
                const kind = !read.gone ? 'no-file' : knownPath(path) ? 'gone' : 'not-here';
                if (read.gone) updateTabPaths(path); // Neither "recently used" nor "recently closed" offers it again.
                flashStatus(readProblemLine({ path }, { kind }), 8000);
                return null;
            }
            const tab = draft ? tabFromDraft(path, read, draft) : tabFromRead(path, read);
            tab.preview = preview && !tab.modified;
            if (tab.preview) takePreviewPlace(tab);
            else state.openTabs.push(tab);
            state.tabNavigation.closed = state.tabNavigation.closed.filter(item => item.path !== path);
            if (!tabProblem(tab)) rememberRecentFile(path);
            activateTab(state.openTabs.indexOf(tab), persist !== false);
            emit('file-open', { tab, path });
            if (typeof onReady === 'function' && !tab.problem) onReady(tab);
            if (persist !== false) runAsyncStep(target, () => revealInTree(path));
            return tab;
        });
    }

    // Whether this window has seen the file. Nobody is told that a file was deleted that was never there.
    function knownPath(path) {
        const listed = [state.files, state.treeCache[parentPath(path)] || []].some(list => list.some(entry => entry.path === path));
        return listed || state.recentFiles.includes(path) || state.tabNavigation.closed.some(item => item.path === path);
    }

    // The line above the text that runs while a file is on its way. Another tab takes it away, see renderEditor.
    function showOpening(on) {
        const editor = shellPart('[data-editor]');
        if (editor) editor.toggleAttribute('data-opening', on);
    }

    function openFilePreview(path, onReady) {
        return openFile(path, true, onReady, { preview: true });
    }

    // The new tab takes the place of the old preview. One that is changed, pinned or shown in the other pane stays.
    function takePreviewPlace(tab) {
        const other = state.splitMode ? (state.splitFocus === 'secondary' ? state.splitPrimaryTab : state.splitSecondaryTab) : null;
        const old = state.openTabs.find(item => item.preview && item !== other && !item.pinned && !tabHasLocalState(item));
        if (!old) {
            const at = activeTab() ? state.activeTabIndex + 1 : state.openTabs.length;
            state.openTabs.splice(Math.max(at, state.openTabs.filter(item => item.pinned).length), 0, tab);
            return;
        }
        if (old === activeTab()) rememberTabLocation();
        forgetTabLocations([old]);
        destroyTabView(old, true);
        state.openTabs[state.openTabs.indexOf(old)] = tab;
        if (state.splitPrimaryTab === old) state.splitPrimaryTab = tab;
        if (state.splitSecondaryTab === old) state.splitSecondaryTab = tab;
        state.activeTabIndex = -1; // It is no place to come back to.
    }

    function keepTab(tab = activeTab()) {
        if (!tab || !tab.preview) return;
        tab.preview = false;
        renderTabs();
    }

    async function openPath(path, persist) {
        const target = state;
        if (!isLiveInstance(target)) return;
        path = normalizeCodeStudioPath(path);
        const request = target.pathRequest = Symbol();
        try {
            if (path === WORKSPACE_ROOT) return await refreshFiles(path);
            const parent = await runAsyncStep(target, () => apiClient.files(parentPath(path)));
            if (!parent || !isLiveInstance(target) || target.pathRequest !== request) return;
            const entry = (parent.files || []).find(file => file.path === path);
            if (entry && entry.type === 'directory') await runAsyncStep(target, () => refreshFiles(path));
            else await runAsyncStep(target, () => openFile(path, persist));
        } catch (err) {
            if (isLiveInstance(target) && target.pathRequest === request) runWithInstance(target, () => showOperationError(err));
        }
    }

    function activateTab(index, persist, track = true) {
        if (persist !== false && track && index !== state.activeTabIndex) rememberTabLocation();
        state.openRequest = null;
        state.activeTabIndex = index;
        renderTabs();
        renderBreadcrumbs();
        renderEditor();
        renderStatus();
        if (persist !== false) saveState();
    }

    /* ---- Saving on request ---- */

    async function saveCurrentFile() {
        const target = state;
        const tab = activeTab();
        if (!tab) return false;
        if (!canWrite(target)) {
            flashStatus(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'));
            return false;
        }
        keepTab(tab);
        // An explicit save runs the save actions of the editor settings first.
        const done = await saveForGood(target, tab);
        if (!done && tab.conflict && isLiveInstance(target)) runWithInstance(target, () => pointAtNotice(tab));
        return done;
    }

    async function saveAllFiles(options) {
        const target = state;
        if (!isLiveInstance(target)) return false;
        // The desktop's session save passes skipSaveActions and writes the buffers as they are.
        const quiet = !!options && options.skipSaveActions === true;
        const tabs = target.openTabs.filter(tab => tab.modified);
        const results = await Promise.all(tabs.map(tab => (quiet ? saveTab : saveForGood)(target, tab)));
        const left = tabs.filter((tab, index) => !results[index] && (tab.conflict || tab.saveError));
        if (left.length && !quiet && isLiveInstance(target)) runWithInstance(target, () => showUnsavedTabs(left));
        return results.every(Boolean);
    }

    // The one way to give a file or folder another name, or to delete it. In every window that shows the workspace, saves of
    // the files in it end first and later ones wait until it is over. replaces: a path whose file goes by this.
    // follow() brings the tabs up to date. It runs as soon as the server has done it, before a save that waits, and also
    // when the window has another workspace by then: the files have moved all the same. False when an earlier action on the
    // same file has not ended.
    async function mutatePath(target, file, operation, { follow = () => {}, replaces = '' } = {}) {
        if (!canWrite(target) || isVirtualTab(file)) return false;
        const { workspaceId } = target;
        const windows = windowsOnWorkspace(workspaceId);
        const tabs = windows.flatMap(instance => instance.openTabs.filter(tab => isSourceTab(tab) && (tab.path === replaces || FILE_MOVES.isWithin(tab.path, file.path))));
        if (tabs.some(tab => tab.pathMutation)) return false;
        const here = sameWorkspace(target);
        let end;
        const running = new Promise(resolve => { end = resolve; }); // Whoever has to wait for it can.
        tabs.forEach(tab => { tab.pathMutation = running; });
        windows.forEach(instance => { instance.openRequest = null; });
        try {
            await Promise.all(tabs.map(tab => tab.pendingSave));
            if (!canWrite(target)) return false;
            if (!here()) throw workspaceChangedError(false); // The user waits for this one; they have to know it was not done.
            try {
                await runAsyncStep(target, operation);
            } catch (err) {
                if (err.code === 'workspace_changed' && err.sent) follow();
                throw err;
            }
            follow();
            if (here()) runWithInstance(target, scheduleGitRefresh);
            return here();
        } finally {
            tabs.forEach(tab => { tab.pathMutation = null; });
            end();
        }
    }

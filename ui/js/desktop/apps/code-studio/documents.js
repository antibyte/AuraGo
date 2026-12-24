    // The files in the tabs: opening, restoring, closing and renaming them. What a tab holds and how it is saved is in
    // document-files.js, how it looks in tabs.js, how its text is edited in editor.js.
    //
    //   openFile(path, persist, onReady, options)  opens a file for good, or brings its tab to the front
    //   openFilePreview(path, onReady)             opens it in the preview tab, which the next preview replaces
    //   keepTab(tab)                               turns the preview tab into a normal one
    // Both resolve with the tab, or with null when the file does not exist or something else was opened meanwhile.

    const OPEN_NOTE_DELAY_MS = 200;

    async function restoreTabs() {
        const target = state;
        if (!target) return;
        const savedPaths = target.openTabs.map(tab => tab.path);
        const pinnedPaths = new Set(target.openTabs.filter(tab => tab.pinned).map(tab => tab.path));
        const navigation = target.tabNavigation;
        if (!savedPaths.length && !(target.context && target.context.path) && !workspaceIsRemote(target)) {
            for (const name of ['hello.go', 'hello.py', 'hello.c', 'hello.js', 'hello.ts']) {
                const path = WORKSPACE_ROOT + '/' + name;
                if (target.files.some(file => file.path === path && file.type !== 'directory')) savedPaths.push(path);
            }
        }
        const desiredPath = savedPaths[target.activeTabIndex] || savedPaths[0];
        state.openTabs = [];
        const reads = await Promise.all(savedPaths.map(path => readTabFile(target, path)));
        if (!isLiveInstance(target) || target.tabNavigation !== navigation) return;
        runWithInstance(target, () => {
            // Only a file that is really gone loses its tab. Every other trouble stays visible and can be tried again.
            const gone = savedPaths.filter((path, index) => reads[index] && reads[index].gone);
            const restored = savedPaths.map((path, index) => (!reads[index] || reads[index].gone || state.openTabs.some(tab => tab.path === path && isSourceTab(tab))
                ? null : tabFromRead(path, reads[index]))).filter(Boolean);
            const current = state.openTabs[state.activeTabIndex]; // Something was opened in the meantime.
            state.openTabs.unshift(...restored);
            if (current) state.activeTabIndex = state.openTabs.indexOf(current);
            for (const tab of restored) tab.pinned = pinnedPaths.has(tab.path);
            restoreSplitTabs(); // before the remembered tab lands in the focused pane
            const desired = current ? state.activeTabIndex : Math.max(0, state.openTabs.findIndex(tab => tab.path === desiredPath));
            activateTab(state.openTabs.length ? desired : -1, state.openTabs.length > 0, false);
            restored.forEach(tab => emit('file-open', { tab, path: tab.path, restored: true }));
            if (gone.length) {
                flashStatus(gone.length === 1 ? tr('codeStudio.tabGone', '{{name}} does not exist any more, its tab is closed.', { name: codeStudioDesktopPath(gone[0]) })
                    : tr('codeStudio.tabsGone', 'These files do not exist any more, their tabs are closed: {{names}}', { names: gone.map(codeStudioDesktopPath).join(', ') }), 10000);
            }
        });
    }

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
        const existing = state.openTabs.findIndex(tab => tab.path === path && !isVirtualTab(tab));
        if (existing >= 0) {
            const tab = state.openTabs[existing];
            if (!preview) tab.preview = false;
            activateTab(existing);
            emit('file-open', { tab, path });
            await reloadCleanTabFromDisk(target, tab);
            if (isLiveInstance(target) && typeof onReady === 'function') runWithInstance(target, () => {
                if (activeTab() === tab && tab.path === path) onReady(tab);
            });
            return tab;
        }
        // A fast answer needs no word about it.
        const note = setTimeout(bindInstance(target, () => {
            if (target.openRequest !== request) return;
            renderStatus(tr('codeStudio.openingFile', 'Opening {{name}}...', { name: baseName(path) }));
            showOpening(true);
        }), OPEN_NOTE_DELAY_MS);
        const read = await readTabFile(target, path);
        clearTimeout(note);
        if (isLiveInstance(target) && target.openRequest === request) runWithInstance(target, () => showOpening(false));
        if (!read || !isLiveInstance(target) || target.openRequest !== request) return null;
        return runWithInstance(target, () => {
            if (read.gone || (read.problem && read.problem.kind === 'no-file')) {
                state.openRequest = null;
                if (read.gone) updateTabPaths(path); // Neither "recently used" nor "recently closed" offers it again.
                flashStatus(readProblemLine({ path }, read.gone ? { kind: 'gone' } : read.problem), 8000);
                return null;
            }
            const tab = tabFromRead(path, read);
            tab.preview = preview;
            if (preview) takePreviewPlace(tab);
            else state.openTabs.push(tab);
            state.tabNavigation.closed = state.tabNavigation.closed.filter(item => item.path !== path);
            if (!tab.problem) state.recentFiles = [path, ...state.recentFiles.filter(item => item !== path)].slice(0, 20);
            activateTab(state.openTabs.indexOf(tab), persist !== false);
            emit('file-open', { tab, path });
            if (typeof onReady === 'function' && !tab.problem) onReady(tab);
            if (persist !== false) runAsyncStep(target, () => revealInTree(path));
            return tab;
        });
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

    /* ---- Closing: nothing goes away with unsaved text before the user has answered ---- */

    // Resolves true when the tabs may close: they have no unsaved text, it is saved now, or the user gives it up. A save that
    // fails closes nothing and shows the tab with the reason.
    async function mayCloseTabs(target, tabs, question) {
        await Promise.all(tabs.map(settleSave));
        let dirty = tabs.filter(tab => tab.modified && target.openTabs.includes(tab));
        if (!dirty.length || !isLiveInstance(target)) return isLiveInstance(target);
        if (editorSettings().autoSave === 'afterDelay' && canWrite(target)) {
            // With auto save on, the text would have been written a moment later anyway.
            await Promise.all(dirty.filter(tab => !tab.conflict && !tab.saveError).map(tab => saveTab(target, tab)));
            dirty = dirty.filter(tab => tab.modified && target.openTabs.includes(tab));
            if (!dirty.length || !isLiveInstance(target)) return isLiveInstance(target);
        }
        const choice = await runWithInstance(target, () => askUnsaved(dirty, question));
        if (choice === 'cancel' || !isLiveInstance(target)) return false;
        if (choice === 'discard') return true;
        await Promise.all(dirty.map(tab => runWithInstance(target, () => saveForGood(target, tab))));
        if (!isLiveInstance(target)) return false;
        const left = dirty.filter(tab => tab.modified && target.openTabs.includes(tab));
        if (left.length) runWithInstance(target, () => showUnsavedTabs(left));
        return !left.length;
    }

    // A save the user asked for. A deleted file is written again, which auto save never does.
    function saveForGood(target, tab) {
        if (tab.conflict && tab.conflict.kind === 'deleted') return overwriteConflictedTab(tab);
        return saveTabWithActions(target, tab);
    }

    // Brings the first of the tabs that could not be saved to the front, where its notice says why, and names them all.
    function showUnsavedTabs(tabs) {
        if (!tabs.includes(activeTab())) activateTab(state.openTabs.indexOf(tabs[0]));
        pointAtNotice(activeTab());
        flashStatus(tabs.length === 1 ? saveFailureLine(tabs[0])
            : tr('codeStudio.notSavedMany', 'Not saved: {{names}}', { names: tabs.map(tab => baseName(tab.path)).join(', ') }), 8000);
    }

    async function confirmWindowClose(instance) {
        if (!isLiveInstance(instance)) return true;
        const dirty = instance.openTabs.filter(tab => tab.modified);
        if (!dirty.length) return true;
        return runWithInstance(instance, () => mayCloseTabs(instance, instance.openTabs.filter(isSourceTab), {
            message: canWrite(instance) ? tr('codeStudio.unsavedWindowText', 'Code Studio is about to close. Without saving, your changes are lost.') : ''
        }));
    }

    async function closeTab(index, force) {
        const target = state;
        if (!isLiveInstance(target)) return false;
        const tab = target.openTabs[index];
        if (!tab) return false;
        if (tab.modified && !force) {
            if (!await mayCloseTabs(target, [tab])) return false;
            index = target.openTabs.indexOf(tab);
            if (index < 0) return false;
        }
        runWithInstance(target, () => {
            const wasActive = state.activeTabIndex === index;
            const restoreFocus = shellPart('[data-tabs]')?.contains(document.activeElement)
                || shellPart('[data-editor]')?.contains(document.activeElement);
            rememberClosedTabs([tab]);
            // Closing the secondary pane's tab closes the split; the primary pane's tab stays active.
            const splitKeep = closeSplitForTab(tab);
            destroyTabView(tab, true);
            state.openTabs.splice(index, 1);
            if (splitKeep) state.activeTabIndex = state.openTabs.indexOf(splitKeep);
            else if (wasActive) state.activeTabIndex = Math.min(index, state.openTabs.length - 1);
            else if (state.activeTabIndex > index) state.activeTabIndex -= 1;
            if (state.activeTabIndex >= state.openTabs.length) state.activeTabIndex = state.openTabs.length - 1;
            renderTabs();
            renderBreadcrumbs();
            renderEditor();
            renderStatus();
            saveState();
            if (restoreFocus) focusAfterTabClose();
        });
        return true;
    }

    async function closeTabs(predicate) {
        const target = state;
        if (!isLiveInstance(target)) return false;
        const victims = target.openTabs.filter(predicate);
        if (!victims.length) return false;
        if (victims.some(tab => tab.modified)) {
            if (!await mayCloseTabs(target, victims)) return false;
            if (victims.some(tab => !target.openTabs.includes(tab) || !predicate(tab))) return false;
        }
        runWithInstance(target, () => {
            const keep = activeTab();
            rememberClosedTabs(victims);
            victims.forEach(tab => destroyTabView(tab, true));
            state.openTabs = state.openTabs.filter(tab => !victims.includes(tab));
            const keepIndex = state.openTabs.indexOf(keep);
            state.activeTabIndex = keepIndex >= 0 ? keepIndex : Math.min(Math.max(state.activeTabIndex, 0), state.openTabs.length - 1);
            renderTabs();
            renderBreadcrumbs();
            renderEditor();
            renderStatus();
            saveState();
        });
        return true;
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

    async function mutatePath(target, file, operation) {
        if (!canWrite(target) || isVirtualTab(file)) return false;
        const tabs = target.openTabs.filter(tab => tab.path === file.path || tab.path.startsWith(file.path + '/'));
        if (tabs.some(tab => tab.pathMutation)) return false;
        const here = sameWorkspace(target);
        tabs.forEach(tab => { tab.pathMutation = true; });
        target.openRequest = null;
        try {
            await Promise.all(tabs.map(tab => tab.pendingSave));
            if (!canWrite(target)) return false;
            if (!here()) throw workspaceChangedError(false); // The user waits for this one; they have to know it was not done.
            await runAsyncStep(target, operation);
            if (here()) runWithInstance(target, scheduleGitRefresh);
            return here();
        } finally {
            tabs.forEach(tab => { tab.pathMutation = false; });
        }
    }

    async function openFileFromDialog() {
        const target = state;
        if (!isLiveInstance(target)) return;
        const ctx = target.context || {};
        if (typeof ctx.openFileDialog !== 'function') return;
        const result = await ctx.openFileDialog({
            title: tr('desktop.file_dialog_open', 'Open'),
            initialPath: codeStudioDesktopPath(target.currentPath),
            filters: [{
                label: tr('codeStudio.files', 'Files'),
                extensions: ['.c', '.h', '.go', '.js', '.mjs', '.cjs', '.ts', '.tsx', '.jsx', '.py', '.rs', '.json', '.html', '.css', '.md', '.txt', '.yaml', '.yml']
            }]
        });
        if (!result || result.canceled || !result.path || !isLiveInstance(target)) return;
        await runAsyncStep(target, () => openFile(desktopToCodeStudioPath(result.path)));
    }

    // The files in the tabs: opening, restoring, changing, saving, closing and renaming them. How a tab looks is in tabs.js, how
    // its text is edited in editor.js.

    async function confirmWindowClose(instance) {
        if (!isLiveInstance(instance)) return true;
        const dirty = instance.openTabs.filter(tab => tab.modified);
        if (!dirty.length) return true;
        return runWithInstance(instance, () => confirmValue(
            tr('codeStudio.unsavedWindowPrompt', '{{count}} files have unsaved changes. Close Code Studio anyway?', { count: dirty.length }),
            { confirmLabel: tr('codeStudio.discard', 'Discard'), confirmIcon: 'trash' }
        ));
    }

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
        const contents = await Promise.all(savedPaths.map(path => runAsyncStep(target, () => apiClient.file(path)).catch(err => {
            console.warn('Failed to restore Code Studio tab', path, err);
            return null;
        })));
        if (!isLiveInstance(target) || target.tabNavigation !== navigation) return;
        const restored = savedPaths.map((path, index) => contents[index] && !target.openTabs.some(tab => tab.path === path && isSourceTab(tab))
            ? newFileTab(path, contents[index].content) : null).filter(Boolean);
        const current = target.openTabs[target.activeTabIndex]; // Something was opened in the meantime.
        target.openTabs.unshift(...restored);
        if (current) target.activeTabIndex = target.openTabs.indexOf(current);
        runWithInstance(target, () => {
            for (const tab of restored) tab.pinned = pinnedPaths.has(tab.path);
            restoreSplitTabs(); // before the remembered tab lands in the focused pane
            const desired = current ? state.activeTabIndex : Math.max(0, state.openTabs.findIndex(tab => tab.path === desiredPath));
            activateTab(state.openTabs.length ? desired : -1, state.openTabs.length > 0, false);
            restored.forEach(tab => emit('file-open', { tab, path: tab.path, restored: true }));
        });
    }

    function newFileTab(path, content) {
        return { path, content: content || '', modified: false, language: languageForPath(path), view: null };
    }

    function tabHasLocalState(tab) {
        return !tab || isVirtualTab(tab) || tab.modified || !!tab.pathMutation || !!tab.pendingSave;
    }

    // An open tab goes stale when something else (the agent) writes its file. A tab without
    // local changes re-reads the file; the new text only lands while the buffer is still untouched.
    async function reloadCleanTabFromDisk(target, tab) {
        if (tabHasLocalState(tab)) return;
        const path = tab.path;
        let content;
        try {
            const result = await requestsOf(target)(() => apiClient.file(path));
            content = result && typeof result.content === 'string' ? result.content : '';
        } catch (_) {
            return;
        }
        if (!isLiveInstance(target) || !target.openTabs.includes(tab) || tab.path !== path || tabHasLocalState(tab)) return;
        runWithInstance(target, () => {
            if (content === editorValue(tab)) return;
            tab.content = content;
            tab.revision = (tab.revision || 0) + 1;
            // Drop the live views and both snapshots: createCodeMirrorEditor reuses a snapshot's state
            // and renderEditor would take a fresh snapshot of a live view, either brings the stale text back.
            destroyTabView(tab, true);
            if (activeTab() === tab) renderEditor();
            renderTabs();
            renderStatus();
            updateSuggestionStatus();
            scheduleDocumentCheck();
        });
    }

    async function openFile(path, persist, onReady) {
        const target = state;
        if (!target) return;
        const request = target.openRequest = Symbol();
        const ask = requestsOf(target);
        path = normalizeCodeStudioPath(path);
        if (path === WORKSPACE_ROOT) {
            await refreshFiles(WORKSPACE_ROOT);
            return;
        }
        const existing = state.openTabs.findIndex(tab => tab.path === path && !isVirtualTab(tab));
        if (existing >= 0) {
            const tab = state.openTabs[existing];
            activateTab(existing);
            emit('file-open', { tab, path });
            await reloadCleanTabFromDisk(target, tab);
            if (isLiveInstance(target) && typeof onReady === 'function') runWithInstance(target, () => {
                if (activeTab() === tab && tab.path === path) onReady(tab);
            });
            return;
        }
        renderStatus(tr('codeStudio.editorLoading', 'Loading editor...'));
        const result = await ask(() => apiClient.file(path)).catch(err => {
            if (err.code !== 'workspace_changed') throw err;
        });
        if (!result || !isLiveInstance(target) || target.openRequest !== request) return;
        runWithInstance(target, () => {
            const tab = newFileTab(path, result.content);
            state.openTabs.push(tab);
            state.tabNavigation.closed = state.tabNavigation.closed.filter(item => item.path !== path);
            state.recentFiles = [path, ...state.recentFiles.filter(item => item !== path)].slice(0, 20);
            activateTab(state.openTabs.length - 1, persist !== false);
            emit('file-open', { tab, path });
            if (typeof onReady === 'function') onReady(tab);
        });
        if (persist !== false) runAsyncStep(target, () => revealInTree(path));
    }

    async function openPath(path, persist) {
        const target = state;
        if (!isLiveInstance(target)) return;
        path = normalizeCodeStudioPath(path);
        const ask = requestsOf(target);
        const request = target.pathRequest = Symbol();
        try {
            if (path === WORKSPACE_ROOT) return await refreshFiles(path);
            const parent = await ask(() => apiClient.files(parentPath(path)));
            if (!isLiveInstance(target) || target.pathRequest !== request) return;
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

    async function closeTab(index, force) {
        const target = state;
        if (!isLiveInstance(target)) return false;
        const tab = target.openTabs[index];
        if (!tab) return false;
        if (tab.modified && !force) {
            const confirmed = await confirmValue(
                tr('codeStudio.unsavedClosePrompt', '{{name}} has unsaved changes. Close anyway?', { name: baseName(tab.path) }),
                { confirmLabel: tr('codeStudio.discard', 'Discard'), confirmIcon: 'trash' }
            );
            if (!confirmed || !isLiveInstance(target)) return false;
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
        const dirty = victims.filter(tab => tab.modified);
        if (dirty.length) {
            const confirmed = await confirmValue(
                tr('codeStudio.unsavedTabsPrompt', '{{count}} files have unsaved changes. Close them anyway?', { count: dirty.length }),
                { confirmLabel: tr('codeStudio.discard', 'Discard'), confirmIcon: 'trash' }
            );
            if (!confirmed || !isLiveInstance(target) || victims.some(tab => !target.openTabs.includes(tab) || !predicate(tab))) return false;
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

    function saveTab(target, tab) {
        if (!canWrite(target) || !tab || isVirtualTab(tab) || !target.openTabs.includes(tab) || tab.pathMutation) return Promise.resolve(false);
        const ask = requestsOf(target);
        const content = editorValue(tab);
        const path = tab.path;
        const pending = (tab.pendingSave || Promise.resolve()).then(async () => {
            if (!canWrite(target) || !target.openTabs.includes(tab) || tab.path !== path) return false;
            try {
                await ask(() => apiClient.writeFile(path, content));
            } catch (err) {
                // The tab stays dirty; in an SSH workspace a toast says why.
                if (isLiveInstance(target)) runWithInstance(target, () => { showOperationError(err); workspaceSaveFailed(tab, err); });
                return false;
            }
            if (!canWrite(target) || !target.openTabs.includes(tab) || tab.path !== path) return false;
            return runWithInstance(target, () => {
                scheduleGitRefresh();
                lspNotifyFilesChanged([{ path, type: 2 }]); // DidSave + didChangeWatchedFiles
                tab.modified = editorValue(tab) !== content;
                // Menu eligibility must see the acknowledged write, but never clear a newer queued save.
                if (tab.pendingSave === pending) tab.pendingSave = null;
                renderTabs();
                if (!tab.modified) flashStatus(tr('codeStudio.saved', 'Saved'));
                saveState();
                emit('file-save', { tab, path });
                return !tab.modified;
            });
        });
        tab.pendingSave = pending;
        pending.finally(() => { if (tab.pendingSave === pending) tab.pendingSave = null; });
        return pending;
    }

    function saveCurrentFile() {
        // An explicit save runs the save actions of the editor settings first.
        return saveTabWithActions(state, activeTab());
    }

    async function saveAllFiles(options) {
        const target = state;
        if (!isLiveInstance(target)) return false;
        // The desktop's session save passes skipSaveActions and writes the buffers as they are.
        const save = options && options.skipSaveActions === true ? saveTab : saveTabWithActions;
        const results = await Promise.all(target.openTabs.filter(tab => tab.modified).map(tab => save(target, tab)));
        return results.every(Boolean);
    }

    async function mutatePath(target, file, operation) {
        if (!canWrite(target) || isVirtualTab(file)) return false;
        const tabs = target.openTabs.filter(tab => tab.path === file.path || tab.path.startsWith(file.path + '/'));
        if (tabs.some(tab => tab.pathMutation)) return false;
        tabs.forEach(tab => { tab.pathMutation = true; });
        target.openRequest = null;
        try {
            await Promise.all(tabs.map(tab => tab.pendingSave));
            if (!canWrite(target)) return false;
            await operation();
            if (isLiveInstance(target)) runWithInstance(target, scheduleGitRefresh);
            return isLiveInstance(target);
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

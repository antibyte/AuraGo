    // Making, renaming, deleting and downloading files. The names are typed in the tree, see tree-edit.js. Moving files is in
    // file-moves.js, bringing files from the computer in file-uploads.js.

    const FILE_MOVES = window.CodeStudioFileMoveModel;

    // A window on a read-only desktop says why nothing happens.
    function mayChangeFiles() {
        if (canWrite()) return true;
        flashStatus(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'), 5000);
        return false;
    }

    // Why something did not work with files, in plain words where the reason is known.
    function fileErrorText(err) {
        const kind = DOC.saveErrorKind(err);
        if (['connection', 'offline', 'signed-out', 'locked', 'access', 'disk-full'].includes(kind)) return saveFailureReason({ saveError: kind });
        if (kind === 'denied') return tr('codeStudio.fileDenied', 'There is no permission for this.');
        return err && err.message || String(err);
    }

    // The server did it, but the window has changed to another workspace since.
    function sayDoneBefore(target, err, text) {
        if (err.code === 'workspace_changed' && err.sent && isLiveInstance(target)) runWithInstance(target, () => showNotice({ text }));
    }

    // All windows that show a workspace. A moved file has moved for them too.
    function windowsOnWorkspace(workspaceId) {
        return Array.from(instances.values()).filter(instance => isLiveInstance(instance) && instance.workspaceId === workspaceId);
    }

    // Is there something at the path below the folder, as far as the tree knows?
    function nameIsTaken(folder, name) {
        const path = joinPath(folder, name.trim());
        const listing = state.treeCache[parentPath(path)];
        return !!listing && listing.some(entry => entry.path === path);
    }

    const nameTakenError = path => new Error(tr('codeStudio.nameTaken', '{{name}} is already there.', { name: baseName(path) }));

    // The server puts a renamed file over another one without a word, and makes a folder twice without one. So the folder is
    // read before. A folder that does not exist yet holds nothing.
    async function throwWhenTaken(ask, path) {
        let listing;
        try {
            listing = await ask(() => apiClient.files(parentPath(path)));
        } catch (err) {
            if (err.code === 'workspace_changed' || !['missing', 'gone'].includes(DOC.readErrorKind(err))) throw err;
            return;
        }
        if ((listing.files || []).some(entry => entry.path === path)) throw nameTakenError(path);
    }

    // mutatePath() answers false when an earlier action on the same file has not ended.
    async function changePath(target, entry, request) {
        if (await mutatePath(target, entry, request)) return;
        if (!canWrite(target)) throw new Error(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'));
        throw new Error(tr('codeStudio.fileBusy', '{{name}} is being changed right now. Try again in a moment.', { name: entry.name }));
    }

    /* ---- New files and folders ---- */

    function createNewFile(folder) { return createInTree('file', folder); }
    function createNewFolder(folder) { return createInTree('directory', folder); }

    // The name can hold folders, as in "store/cache.go". Resolves with the path, or null when nothing was made.
    async function createInTree(type, folder) {
        const target = state;
        if (!mayChangeFiles()) return null;
        const ask = requestsOf(target);
        const directory = folder || targetDirectory();
        const made = await askTreeName({
            type, folder: directory, taken: name => nameIsTaken(directory, name),
            async save(name, edit) {
                const path = joinPath(directory, name);
                if (type === 'directory') await throwWhenTaken(ask, path);
                try {
                    await ask(() => (type === 'directory' ? apiClient.createDirectory(path) : apiClient.writeFile(path, '', true)));
                } catch (err) {
                    sayDoneBefore(target, err, tr('codeStudio.createdThenChanged', '{{name}} was made, then the workspace was changed.', { name: baseName(path) }));
                    throw type === 'file' && err.status === 409 ? nameTakenError(path) : err;
                }
                edit.saved = true;
                await runAsyncStep(target, () => {
                    scheduleGitRefresh();
                    lspNotifyFilesChanged([{ path, type: 1 }]);
                    const way = [];
                    for (let at = parentPath(path); TREE_MODEL.isInside(at, state.currentPath); at = parentPath(at)) way.push(at);
                    way.forEach(at => state.expandedDirs.add(at));
                    return reloadTreeFolders([directory, ...way]);
                });
                return { path };
            }
        });
        if (!made) return null;
        if (type === 'file' && ask.here()) await runAsyncStep(target, () => openFile(made.path));
        return made.path;
    }

    /* ---- Renaming ---- */

    async function renamePath(entry) {
        const target = state;
        const { workspaceId } = target;
        if (!mayChangeFiles()) return null;
        const ask = requestsOf(target);
        const folder = parentPath(entry.path);
        const renamed = await askTreeName({
            type: entry.type, path: entry.path, taken: name => nameIsTaken(folder, name),
            async save(name, edit) {
                const to = joinPath(folder, name);
                await throwWhenTaken(ask, to);
                try {
                    await changePath(target, entry, () => ask(() => apiClient.renamePath(entry.path, to)));
                } catch (err) {
                    if (err.code === 'workspace_changed' && err.sent) pathHasMoved(workspaceId, entry, to);
                    sayDoneBefore(target, err, tr('codeStudio.renamedThenChanged', '{{name}} was renamed, then the workspace was changed.', { name: entry.name }));
                    throw err;
                }
                edit.saved = true;
                pathHasMoved(workspaceId, entry, to);
                await runAsyncStep(target, () => reloadTreeFolders([folder, parentPath(to)]));
                return { path: to };
            }
        });
        return renamed && renamed.path;
    }

    // The entry lies at another path now: tabs, history, unfolded folders and language servers follow, in every window that
    // shows this workspace.
    function pathHasMoved(workspaceId, entry, to) {
        const from = entry.path;
        const moved = path => FILE_MOVES.movedPath(path, from, to);
        windowsOnWorkspace(workspaceId).forEach(instance => runWithInstance(instance, () => {
            updateTabPaths(from, to);
            const tabs = state.openTabs.filter(tab => !isVirtualTab(tab) && FILE_MOVES.isWithin(tab.path, from));
            tabs.forEach(tab => {
                tab.path = moved(tab.path);
                tab.language = languageForPath(tab.path);
            });
            moveTimeline(from, to);
            Object.keys(state.treeCache).filter(path => FILE_MOVES.isWithin(path, from)).forEach(path => {
                // The listings hold the old paths.
                state.treeCache[moved(path)] = state.treeCache[path].map(item => ({ ...item, path: moved(item.path) }));
                delete state.treeCache[path];
            });
            Array.from(state.expandedDirs).filter(path => FILE_MOVES.isWithin(path, from)).forEach(path => {
                state.expandedDirs.delete(path);
                state.expandedDirs.add(moved(path));
            });
            state.selectedDir = moved(state.selectedDir);
            if (tabs.length) fileTree().revealed = activeTab() ? activeTab().path : '';
            // Colours and language server belong to the path, so the editors are built again. Their text, their cursor and
            // what they can undo stay.
            if (tabs.some(tab => tab.view)) renderEditor();
            renderTabs();
            renderBreadcrumbs();
            renderStatus();
            lspNotifyFilesChanged([{ path: from, type: 3 }, { path: to, type: 1 }]);
            saveState();
        }));
    }

    /* ---- Deleting ---- */

    async function deletePaths(entries) {
        const target = state;
        if (!entries.length || !mayChangeFiles()) return;
        const { workspaceId } = target;
        const ask = requestsOf(target);
        const unsaved = target.openTabs.filter(tab => isSourceTab(tab) && tab.modified && entries.some(entry => FILE_MOVES.isWithin(tab.path, entry.path)));
        let outlook;
        try {
            outlook = await ask(() => removalOutlook(entries.map(entry => ({ path: entry.path, size: entry.size, folder: entry.type === 'directory' }))));
        } catch (_) {
            return; // The window shows another workspace, and with it other files.
        }
        const one = entries.length === 1 ? entries[0] : null;
        const answer = await runWithInstance(target, () => askChoice({
            title: !one ? tr('codeStudio.deleteManyTitle', 'Delete these {{count}} items?', { count: formatNumber(entries.length) })
                : one.type === 'directory' ? tr('codeStudio.deleteFolderTitle', 'Delete the folder {{name}} and everything in it?', { name: one.name })
                : tr('codeStudio.deleteFileTitle', 'Delete {{name}}?', { name: one.name }),
            message: [unsaved.length ? tr('codeStudio.deleteUnsaved', 'Changes that are not saved are lost: {{names}}.', { names: fileNames(unsaved) }) : '', outlook].filter(Boolean).join(' '),
            details: one ? [] : entries.map(entry => codeStudioDesktopPath(entry.path)),
            choices: [{ id: 'delete', kind: 'danger', icon: 'trash', label: tr('desktop.delete', 'Delete') }]
        }));
        if (answer !== 'delete' || !isLiveInstance(target)) return;
        if (!ask.here() || !canWrite(target)) {
            runWithInstance(target, () => showNotice({ text: tr('codeStudio.nothingDeleted', 'Nothing was deleted'), tone: 'warning',
                detail: canWrite(target) ? tr('codeStudio.workspaceChangedNotice', 'The workspace was changed in the meantime.') : tr('codeStudio.readOnlyReason', 'The desktop is read-only.') }));
            return;
        }
        const job = runWithInstance(target, () => startTreeJob((at, count) => (count === 1
            ? tr('codeStudio.deletingOne', 'Deleting {{name}}', { name: entries[0].name })
            : tr('codeStudio.deletingMany', 'Deleting {{at}} of {{count}}', { at: formatNumber(at), count: formatNumber(count) })), entries.length));
        if (!job) return;
        const shown = target.openTabs[target.activeTabIndex];
        const answers = [];
        const gone = [];
        const failed = [];
        for (const entry of entries) {
            if (job.stopped || !ask.here() || !canWrite(target)) break;
            try {
                await changePath(target, entry, () => ask(() => apiClient.deletePath(entry.path).then(result => { answers.push(result); })));
                gone.push(entry);
            } catch (err) {
                if (err.code === 'workspace_changed') {
                    if (err.sent) gone.push(entry);
                    break;
                }
                failed.push({ path: entry.path, error: err });
            }
            job.step();
        }
        job.end();
        if (!isLiveInstance(target)) return;
        runWithInstance(target, () => {
            const count = gone.length;
            const text = count === 1 ? tr('codeStudio.deletedOne', 'Deleted: {{name}}', { name: gone[0].name }) : tr('codeStudio.deletedMany', 'Deleted: {{count}} items', { count: formatNumber(count) });
            if (!ask.here()) {
                keepUndo(workspaceId, {
                    answers, restored: filesAreBack(null), text: count === entries.length ? text
                        : tr('codeStudio.deleteStopped', 'Deleting stopped after {{done}} of {{count}} because the workspace was changed.', { done: formatNumber(count), count: formatNumber(entries.length) })
                });
                return;
            }
            closeTabsOf(gone);
            const left = entries.length - count - failed.length;
            const detail = [
                failed.length ? tr('codeStudio.undoFailed', 'This did not work for {{names}}: {{error}}', { names: fileNames(failed), error: fileErrorText(failed[0].error) }) : '',
                left ? tr('codeStudio.leftAlone', 'Left alone: {{count}}.', { count: formatNumber(left) }) : ''
            ].filter(Boolean).join(' ');
            if (count) offerUndo({ text, detail, tone: failed.length ? 'warning' : '', answers, restored: filesAreBack(shown && gone.some(entry => FILE_MOVES.isWithin(shown.path, entry.path)) ? shown.path : null) });
            else if (detail) showNotice({ text: tr('codeStudio.nothingDeleted', 'Nothing was deleted'), detail, tone: 'danger', stays: true });
        });
        if (gone.length) await runAsyncStep(target, () => reloadTreeFolders(gone.map(entry => parentPath(entry.path))));
    }

    // Called with the paths that an undo has brought back. shown: the file that was open in front, which opens again.
    function filesAreBack(shown) {
        return paths => {
            const target = state;
            reloadTreeFolders(Array.from(new Set(paths.map(parentPath)))).then(() => {
                if (shown && paths.includes(shown) && isLiveInstance(target)) runWithInstance(target, () => openFile(shown));
            });
        };
    }

    // The tabs of deleted files go with everything that remembers them.
    function closeTabsOf(entries) {
        const removed = state.openTabs.filter(tab => !isVirtualTab(tab) && entries.some(entry => FILE_MOVES.isWithin(tab.path, entry.path)));
        forgetTabLocations(removed);
        entries.forEach(entry => {
            updateTabPaths(entry.path);
            if (entry.type === 'directory') forgetTreeFolder(state, entry.path);
        });
        lspNotifyFilesChanged(entries.map(entry => ({ path: entry.path, type: 3 })));
        if (removed.length) {
            const keep = activeTab();
            removed.forEach(tab => destroyTabView(tab, true));
            state.openTabs = state.openTabs.filter(tab => !removed.includes(tab));
            if (state.openTabs.includes(keep)) state.activeTabIndex = state.openTabs.indexOf(keep);
            else state.activeTabIndex = Math.min(state.activeTabIndex, state.openTabs.length - 1);
            renderTabs();
            renderBreadcrumbs();
            renderEditor();
            renderStatus();
        }
        saveState();
    }

    /* ---- Downloading ---- */

    function downloadFile(entry) {
        if (!entry || entry.type !== 'file') return Promise.resolve();
        const target = state;
        const url = workspaceURL('/api/code-studio/download?path=' + encodeURIComponent(entry.path));
        const { exportDesktopFile } = target.context || {};
        if (typeof exportDesktopFile !== 'function') {
            window.location.href = url;
            return Promise.resolve();
        }
        return exportDesktopFile({ path: entry.path, name: entry.name || baseName(entry.path), url }).catch(err => {
            if (isLiveInstance(target)) runWithInstance(target, () => showNotice({ text: tr('codeStudio.downloadFailed', '{{name}} could not be downloaded', { name: entry.name || baseName(entry.path) }), detail: fileErrorText(err), tone: 'danger' }));
        });
    }

    async function downloadFiles(entries) {
        const target = state;
        const here = sameWorkspace(target);
        for (const entry of entries) {
            if (!here()) return;
            await runAsyncStep(target, () => downloadFile(entry));
            await new Promise(resolve => setTimeout(resolve, 300)); // Browsers drop downloads that start at the same moment.
        }
    }

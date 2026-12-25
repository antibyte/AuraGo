    // Making, renaming, deleting and downloading files. The names are typed in the tree, see tree-edit.js. Moving files is in
    // file-moves.js, bringing files from the computer in file-uploads.js.

    const FILE_MOVES = window.CodeStudioFileMoveModel;

    // A window on a read-only desktop says why nothing happens.
    function mayChangeFiles() {
        if (canWrite()) return true;
        flashStatus(tr('codeStudio.readOnlyReason', 'The desktop is read-only.'), 5000);
        return false;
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

    // The answer of the server for the name field: what is there stays, and the message names it.
    function nameError(err, path) {
        return err.code === 'file_exists' ? new Error(tr('codeStudio.nameTaken', '{{name}} is already there.', { name: baseName(path) })) : err;
    }

    // mutatePath() answers false when an earlier action on the same file has not ended.
    async function changePath(target, entry, request, options) {
        if (await mutatePath(target, entry, request, options)) return;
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
                try {
                    await (type === 'directory' ? SURELY.makeFolder(ask, path) : SURELY.write(ask, path, '', { createOnly: true }));
                } catch (err) {
                    sayDoneBefore(target, err, tr('codeStudio.createdThenChanged', '{{name}} was made, then the workspace was changed.', { name: baseName(path) }));
                    throw nameError(err, path);
                }
                edit.saved = true;
                await runAsyncStep(target, () => {
                    for (let at = parentPath(path); TREE_MODEL.isInside(at, state.currentPath); at = parentPath(at)) state.expandedDirs.add(at);
                    filesChangedOnDisk([path]);
                    return treeIsRead();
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
                try {
                    await changePath(target, entry, () => SURELY.move(ask, entry.path, to), { follow: () => {
                        pathHasMoved(workspaceId, entry, to);
                        filesChangedOnDisk([to], { gone: [entry.path], followed: [to], workspaceId });
                    } });
                } catch (err) {
                    sayDoneBefore(target, err, tr('codeStudio.renamedThenChanged', '{{name}} was renamed, then the workspace was changed.', { name: entry.name }));
                    throw nameError(err, to);
                }
                edit.saved = true;
                await runAsyncStep(target, treeIsRead);
                return { path: to };
            }
        });
        return renamed && renamed.path;
    }

    // The entry lies at another path now: tabs, history and unfolded folders follow, in every window that shows this workspace.
    // The caller tells everybody else once for the whole action, with filesChangedOnDisk().
    function pathHasMoved(workspaceId, entry, to) {
        const from = entry.path;
        const moved = path => FILE_MOVES.movedPath(path, from, to);
        codeTaskPathMoved(workspaceId, from, to);
        clipboardPathMoved(workspaceId, from, to);
        windowsOnWorkspace(workspaceId).forEach(instance => runWithInstance(instance, () => {
            updateTabPaths(from, to);
            const inside = state.openTabs.filter(tab => !isVirtualTab(tab) && FILE_MOVES.isWithin(tab.path, from));
            makeRoomForTabs(inside.map(tab => ({ tab, path: moved(tab.path) })));
            const tabs = inside.filter(tab => state.openTabs.includes(tab));
            tabs.forEach(tab => {
                tab.path = moved(tab.path);
                tab.language = languageForPath(tab.path);
                followDraft(tab);
            });
            const compared = diffsFollowFile(from, to);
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
            if (tabs.some(tab => tab.view) || compared) renderEditor();
            diffsLookAgain(path => FILE_MOVES.isWithin(path, to)); // Another file may have been there before, and its tab has a free name now.
            renderTabs();
            renderBreadcrumbs();
            renderStatus();
            saveState();
        }));
    }

    /* ---- Deleting ---- */

    async function deletePaths(entries) {
        const target = state;
        if (!entries.length || !mayChangeFiles()) return;
        const { workspaceId } = target;
        const ask = requestsOf(target);
        let outlook, unsaved;
        try {
            outlook = await ask(() => removalOutlook(entries.map(entry => ({ path: entry.path, size: entry.size, folder: entry.type === 'directory' }))));
            unsaved = await ask(() => unsavedTexts(target, entries));
        } catch (_) {
            return; // The window shows another workspace, and with it other files.
        }
        const one = entries.length === 1 ? entries[0] : null;
        // What is named here goes. Text of other windows stays there, and so does what is typed after the question.
        const given = new Map(unsaved.tabs.map(tab => [tab, tab.text]));
        const answer = await runWithInstance(target, () => askChoice({
            title: !one ? tr('codeStudio.deleteManyTitle', 'Delete these {{count}} items?', { count: formatNumber(entries.length) })
                : one.type === 'directory' ? tr('codeStudio.deleteFolderTitle', 'Delete the folder {{name}} and everything in it?', { name: one.name })
                : tr('codeStudio.deleteFileTitle', 'Delete {{name}}?', { name: one.name }),
            message: [
                outlook,
                unsaved.tabs.length ? tr('codeStudio.deleteUnsaved', 'Changes that are not saved do not come back: {{names}}.', { names: fileNames(unsaved.tabs) }) : '',
                !unsaved.windows ? '' : unsaved.windows === 1 ? tr('codeStudio.deleteUnsavedWindow', 'The other window has unsaved text of {{names}}. It stays there in its tab.', { names: fileNames(unsaved.names) })
                    : tr('codeStudio.deleteUnsavedWindows', '{{count}} other windows have unsaved text of {{names}}. It stays there in its tab.', { count: formatNumber(unsaved.windows), names: fileNames(unsaved.names) })
            ].filter(Boolean).join(' '),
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
                await changePath(target, entry, async () => {
                    try {
                        answers.push(await SURELY.remove(ask, entry));
                    } catch (err) {
                        if (err.sent && err.answer) answers.push(err.answer);
                        throw err;
                    }
                }, { follow: () => filesHaveGone(workspaceId, [entry], given, target) });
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
        filesChangedOnDisk([], { gone: gone.map(entry => entry.path), workspaceId });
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
            const left = entries.length - count - failed.length;
            const detail = [
                failed.length ? tr('codeStudio.undoFailed', 'This did not work for {{names}}: {{error}}', { names: fileNames(failed), error: errorText(failed[0].error) }) : '',
                left ? tr('codeStudio.leftAlone', 'Left alone: {{count}}.', { count: formatNumber(left) }) : '',
                // The answer that would have named all of them got lost.
                answers.some(answer => answer && answer.partly) ? tr('codeStudio.deletePartly', 'Undo only knows the files that the tree had shown.') : ''
            ].filter(Boolean).join(' ');
            if (count) offerUndo({ text, detail, tone: failed.length ? 'warning' : '', answers, restored: filesAreBack(shown && gone.some(entry => FILE_MOVES.isWithin(shown.path, entry.path)) ? shown.path : null) });
            else if (detail) showNotice({ text: tr('codeStudio.nothingDeleted', 'Nothing was deleted'), detail, tone: 'danger', stays: true });
        });
        await runAsyncStep(target, treeIsRead);
    }

    // Called with the paths that an undo has brought back. shown: the file that was open in front, which opens again.
    function filesAreBack(shown) {
        return paths => {
            const target = state;
            const here = sameWorkspace(target);
            if (shown && paths.includes(shown)) treeIsRead().then(() => { if (here()) runWithInstance(target, () => openFile(shown)); });
        };
    }

    // The tabs of deleted files go with everything that remembers them, except those in kept. The page beside a text stays with it.
    function closeTabsOf(entries, kept) {
        const removed = state.openTabs.filter(tab => (!isVirtualTab(tab) || isBesideTab(tab)) && !kept.some(item => item === tab || item.path === tab.path)
            && entries.some(entry => FILE_MOVES.isWithin(tab.path, entry.path)));
        forgetTabLocations(removed);
        entries.forEach(entry => {
            updateTabPaths(entry.path);
            if (entry.type === 'directory') forgetTreeFolder(state, entry.path);
        });
        if (removed.length) takeTabsOut(removed);
        diffsLookAgain(path => entries.some(entry => FILE_MOVES.isWithin(path, entry.path)));
        saveState();
    }

    /* ---- Downloading ---- */

    // A folder comes as a ZIP that the server makes while it is sent. git: with the .git folders in it.
    function downloadFile(entry, { git = false } = {}) {
        if (!entry) return Promise.resolve();
        const target = state;
        const folder = entry.type === 'directory';
        const name = (entry.name || baseName(entry.path)) + (folder ? '.zip' : '');
        const url = workspaceURL('/api/code-studio/download?path=' + encodeURIComponent(entry.path) + (folder && git ? '&git=1' : ''));
        if (folder) flashStatus(tr('codeStudio.zipStarts', 'The browser is downloading {{name}}.', { name }), 6000);
        const { exportDesktopFile } = target.context || {};
        if (typeof exportDesktopFile !== 'function') {
            window.location.href = url;
            return Promise.resolve();
        }
        return exportDesktopFile({ path: entry.path, name, url }).catch(err => {
            if (isLiveInstance(target)) runWithInstance(target, () => showNotice({ text: tr('codeStudio.downloadFailed', '{{name}} could not be downloaded', { name }), detail: errorText(err), tone: 'danger' }));
        });
    }

    async function downloadEntries(entries, options) {
        const target = state;
        const here = sameWorkspace(target);
        for (const entry of entries) {
            if (!here()) return;
            await runAsyncStep(target, () => downloadFile(entry, options));
            await new Promise(resolve => setTimeout(resolve, 300)); // Browsers drop downloads that start at the same moment.
        }
    }

    // Is there a repository in the folder, or is it one? As far as the tree, the Git view and the list of files know.
    function folderHasGit(path) {
        const known = [...state.gitReview.found.list.map(repository => repository.path), ...projectIndex().repositories];
        return fileTree().withGit.has(path) || known.some(repository => FILE_MOVES.isWithin(GIT_MODEL.workspacePath(repository, ''), path));
    }

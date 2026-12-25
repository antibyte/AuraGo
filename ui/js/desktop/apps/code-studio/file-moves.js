    // Moving files and folders into another folder. Names that are taken there are in file-arrivals.js, the rules in
    // file-move-model.js.

    async function movePaths(entries, folder) {
        const target = state;
        if (!mayChangeFiles()) return;
        const { entries: moving, reason } = FILE_MOVES.movable(entries, folder);
        if (!moving.length) {
            flashStatus(reason === 'inside' ? tr('codeStudio.moveInside', 'A folder cannot be moved into itself.') : tr('codeStudio.moveSame', 'It is in this folder already.'), 5000);
            return;
        }
        const { workspaceId } = target;
        const ask = requestsOf(target);
        const nothing = reason => { if (isLiveInstance(target)) runWithInstance(target, () => showNotice({ text: tr('codeStudio.nothingMoved', 'Nothing was moved'), detail: typeof reason === 'string' ? reason : errorText(reason), tone: 'danger' })); };
        const job = startTreeJob((at, count) => (count === 1
            ? tr('codeStudio.movingOne', 'Moving {{name}}', { name: moving[0].name })
            : tr('codeStudio.movingMany', 'Moving {{at}} of {{count}}', { at: formatNumber(at), count: formatNumber(count) })), moving.length);
        if (!job) return;
        const done = [];
        const failed = [];
        const lost = [];
        const skipped = await bringIntoFolders(target, job, moving.map(item => ({ ...item, folder })), {
            async send({ item, to, replaces }) {
                const path = joinPath(folder, to);
                const move = { from: item.path, to: path, name: item.name, type: item.type, path: item.path, replaced: '' };
                const arrived = ({ kept = [], not_kept } = {}) => {
                    done.push(move);
                    if (kept.length) move.replaced = kept[0].id;
                    lost.push({ not_kept });
                    if (replaces) dropReplacedTabs(workspaceId, item.path, path);
                    pathHasMoved(workspaceId, item, path);
                    if (replaces) filesWereReplaced(workspaceId, [path]);
                };
                try {
                    let answer;
                    await changePath(target, item, async () => { answer = await ask(() => apiClient.renamePath(item.path, path, !!replaces)); });
                    arrived(answer);
                } catch (err) {
                    if (err.code === 'workspace_changed' && err.sent) arrived(err.answer);
                    throw err;
                }
            },
            failed({ item }, error) { failed.push({ path: item.path, error }); }
        });
        job.end();
        if (!isLiveInstance(target)) return;
        const folders = Array.from(new Set([folder, ...done.map(move => parentPath(move.from))]));
        const undo = { count: done.length, items: done.slice().reverse(), answers: lost, bringBack: bringMovedBack, restored: () => { reloadTreeFolders(folders); } };
        const count = done.length;
        const text = count === 1 ? tr('codeStudio.movedOne', 'Moved: {{name}}', { name: done[0].name }) : tr('codeStudio.movedMany', 'Moved: {{count}} items', { count: formatNumber(count) });
        if (!ask.here()) {
            if (!count) nothing(tr('codeStudio.workspaceChangedNotice', 'The workspace was changed in the meantime.'));
            else runWithInstance(target, () => keepUndo(workspaceId, { ...undo, text: count === moving.length - skipped ? text
                : tr('codeStudio.moveStopped', 'Moving stopped after {{done}} of {{count}} because the workspace was changed.', { done: formatNumber(count), count: formatNumber(moving.length - skipped) }) }));
            return;
        }
        await runAsyncStep(target, () => {
            if (folder !== state.currentPath) state.expandedDirs.add(folder);
            return reloadTreeFolders(folders);
        });
        if (!ask.here()) return;
        runWithInstance(target, () => {
            const left = moving.length - skipped - count - failed.length;
            const detail = [
                failed.length ? tr('codeStudio.undoFailed', 'This did not work for {{names}}: {{error}}', { names: fileNames(failed), error: errorText(failed[0].error) }) : '',
                left ? tr('codeStudio.leftAlone', 'Left alone: {{count}}.', { count: formatNumber(left) }) : ''
            ].filter(Boolean).join(' ');
            if (!count) {
                if (failed.length) nothing(detail); // Otherwise the user wanted none of it.
                return;
            }
            showTreeRow(done[0].to);
            offerUndo({ ...undo, text, detail, tone: failed.length ? 'warning' : '' });
        });
    }

    // Two tabs cannot show the same file. When the moved one is open, the tab of the one it replaced goes.
    function dropReplacedTabs(workspaceId, from, to) {
        windowsOnWorkspace(workspaceId).forEach(instance => {
            if (instance.openTabs.some(tab => tab.path === from)) runWithInstance(instance, () => closeTabsOf([{ path: to, type: 'file' }]));
        });
    }

    // The way back: the file returns to its old place, and what it had replaced to its own. A place that is taken by now stays.
    async function bringMovedBack(ask, items) {
        const target = state;
        const { workspaceId } = target;
        const result = { restored: [], changed: [], failed: [], left: [] };
        for (const [index, item] of items.entries()) {
            let isBack = false;
            try {
                await changePath(target, { path: item.to, name: item.name, type: item.type }, () => ask(() => apiClient.renamePath(item.to, item.from)));
                pathHasMoved(workspaceId, { path: item.to, type: item.type }, item.from);
                result.restored.push({ path: item.from });
                isBack = true;
                if (item.replaced) {
                    await ask(() => apiClient.restoreVersion({ id: item.replaced, sha: '' }));
                    filesWereReplaced(workspaceId, [item.to]);
                }
            } catch (error) {
                if (error.code === 'workspace_changed') {
                    result.left = items.slice(index + (isBack ? 1 : 0));
                    break;
                }
                result.failed.push({ path: isBack ? item.to : item.from, error }); // Once it is back, only what it had replaced can fail.
            }
        }
        return result;
    }

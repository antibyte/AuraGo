    // Bringing files from the computer into the workspace: chosen in the file dialog or dropped on the tree, also whole folders.

    const UPLOADS_AT_ONCE = 3;

    async function uploadFile(folder) {
        const target = state;
        if (!mayChangeFiles()) return;
        const directory = folder || targetDirectory();
        const here = sameWorkspace(target);
        const files = await pickFilesOfComputer();
        if (files.length) await takeArrivals(target, here, { files: files.map(file => ({ file, path: file.name })), folders: [], unread: [] }, directory);
    }

    // Has to be called while the drop event runs, see droppedFiles().
    async function uploadDropped(transfer, folder) {
        const target = state;
        const here = sameWorkspace(target);
        await takeArrivals(target, here, await droppedFiles(transfer), folder);
    }

    async function takeArrivals(target, here, found, folder) {
        if (!isLiveInstance(target)) return;
        if (here()) await runAsyncStep(target, () => bringFiles(found, folder));
        else runWithInstance(target, () => nothingUploaded(tr('codeStudio.workspaceChangedNotice', 'The workspace was changed in the meantime.')));
    }

    function nothingUploaded(detail) {
        showNotice({ text: tr('codeStudio.nothingUploaded', 'Nothing was uploaded'), detail, tone: 'danger', stays: true });
    }

    function pickFilesOfComputer() {
        const dialogs = window.AuraDesktopFileDialogs;
        if (dialogs && typeof dialogs.pickFiles === 'function') return dialogs.pickFiles({ multiple: true, app: 'code-studio', initialPath: 'Documents' });
        return new Promise(resolve => {
            const input = document.createElement('input');
            input.type = 'file';
            input.multiple = true;
            input.addEventListener('change', () => resolve(Array.from(input.files || [])), { once: true });
            input.addEventListener('cancel', () => resolve([]), { once: true });
            input.click();
        });
    }

    // found: { files: [{ file, path }], folders, unread }, see droppedFiles(). The paths are below directory.
    async function bringFiles(found, directory) {
        const target = state;
        if (!mayChangeFiles()) return;
        const { workspaceId } = target;
        const ask = requestsOf(target);
        let waiting = found.files.map(({ file, path }) => {
            const above = FILE_MOVES.parentOf(path);
            return {
                name: baseName(path), folder: above ? joinPath(directory, above) : directory, type: 'file', file, size: file.size,
                modified: file.lastModified ? new Date(file.lastModified).toISOString() : ''
            };
        });
        const total = waiting.length;
        const job = startTreeJob((at, count) => (count === 1
            ? tr('codeStudio.uploadingOne', 'Uploading {{name}}', { name: baseName((found.files[0] || { path: found.folders[0] || '' }).path) })
            : tr('codeStudio.uploadingMany', 'Uploading {{at}} of {{count}}', { at: formatNumber(at), count: formatNumber(count) })), Math.max(1, total), { stops: true });
        if (!job) return;
        const result = { done: [], answers: [], failed: found.unread.map(({ path }) => ({ path, error: new Error(tr('codeStudio.uploadUnread', 'The browser could not read it.')) })), folders: [] };
        const send = async ({ item, to, replaces }) => {
            const path = joinPath(item.folder, to);
            try {
                const version = replaces ? await replacedVersion(ask, replaces) : '';
                const answer = await ask(() => sendFile(item, to, !replaces, job.signal));
                result.done.push(path);
                if (replaces) result.answers.push(await replacedAnswer(ask, path, version, answer.sha));
            } catch (err) {
                if (err.code === 'workspace_changed') {
                    if (err.sent && !result.done.includes(path)) result.done.push(path);
                    return;
                }
                if (job.stopped) return;
                // Somebody was faster with this name. Then the question comes after all.
                if (err.code === 'file_exists' && !replaces) {
                    waiting.push(item);
                    return;
                }
                result.failed.push({ path, error: err.code === 'file_too_large' ? new Error(tr('codeStudio.uploadTooLarge', 'It is too large. Up to {{limit}} are possible.', { limit: formatBytes(err.body && err.body.limit) })) : err });
            }
            job.step();
        };
        let gaveUp = false;
        const going = () => ask.here() && canWrite(target) && !job.stopped;
        let refused = null;
        try {
            for (let round = 0; round < 5 && waiting.length && going(); round += 1) {
                const steps = await planArrivals(target, ask, waiting, directory, job);
                if (!steps) {
                    gaveUp = true;
                    break;
                }
                waiting = [];
                await treeInParallel(steps, going, send, UPLOADS_AT_ONCE);
            }
            for (const path of found.folders) {
                if (!going() || gaveUp) break;
                await ask(() => apiClient.createDirectory(joinPath(directory, path)));
                result.folders.push(path);
            }
        } catch (err) {
            if (err.code !== 'workspace_changed') refused = err;
        }
        job.end();
        if (isLiveInstance(target)) await runAsyncStep(target, () => showArrivals({ ...result, total, directory, workspaceId, refused, stopped: job.stopped }));
    }

    function sendFile(item, name, createOnly, signal) {
        const body = new FormData();
        body.append('path', item.folder);
        if (createOnly) body.append('create_only', 'true');
        body.append('file', item.file, name);
        return api('/api/code-studio/upload', { method: 'POST', body, signal });
    }

    // What goes where, after the questions about names that are taken. null when the user gave up.
    async function planArrivals(target, ask, items, directory, job) {
        const listings = new Map();
        // A folder that its parent does not list is new and needs no request.
        const listing = async folder => {
            if (listings.has(folder)) return listings.get(folder);
            const above = folder === directory ? null : await listing(parentPath(folder));
            const there = !above || above.some(entry => entry.path === folder && entry.type === 'directory');
            const entries = there ? (await ask(() => apiClient.files(folder))).files || [] : [];
            listings.set(folder, entries);
            return entries;
        };
        const groups = new Map();
        items.forEach(item => groups.set(item.folder, [...(groups.get(item.folder) || []), item]));
        const plans = [];
        for (const [folder, group] of groups) {
            const present = await listing(folder);
            plans.push({ group, present, conflicts: takenNames(group, present) });
        }
        const conflicts = plans.flatMap(plan => plan.conflicts);
        if (conflicts.length) {
            job.asks(true);
            const answered = await askAboutTakenNames(target, conflicts);
            job.asks(false);
            if (!answered) return null;
        }
        return plans.flatMap(plan => FILE_MOVES.arrivalSteps(plan.group, plan.present, new Map(plan.conflicts.map(({ item, answer }) => [item.name, answer]))));
    }

    // Shows what has arrived and says what has not.
    async function showArrivals({ done, answers, failed, folders, total, directory, workspaceId, refused, stopped }) {
        const target = state;
        const count = done.length;
        const text = count === 1 ? tr('codeStudio.uploadedOne', 'Uploaded: {{name}}', { name: baseName(done[0]) }) : tr('codeStudio.uploadedMany', 'Uploaded: {{count}} files', { count: formatNumber(count) });
        const restored = paths => {
            reloadTreeFolders(Array.from(new Set(paths.map(parentPath))));
            filesWereReplaced(workspaceId, paths);
        };
        if (target.workspaceId !== workspaceId) {
            if (count) keepUndo(workspaceId, { answers, restored, text: count === total ? text : tr('codeStudio.uploadStopped', 'Uploading stopped after {{done}} of {{count}} because the workspace was changed.', { done: formatNumber(count), count: formatNumber(total) }) });
            else nothingUploaded(tr('codeStudio.workspaceChangedNotice', 'The workspace was changed in the meantime.'));
            return;
        }
        if (count || folders.length) {
            scheduleGitRefresh();
            lspNotifyFilesChanged(done.map(path => ({ path, type: 1 })));
            if (directory !== state.currentPath) state.expandedDirs.add(directory);
            filesWereReplaced(workspaceId, done);
            const here = sameWorkspace(target);
            await reloadTreeFolders(Array.from(new Set([directory, ...done.map(parentPath)])));
            if (!here()) return;
        }
        runWithInstance(target, () => {
            const replaced = answers.flatMap(answer => (answer.kept || []).map(item => item.path));
            const detail = [
                replaced.length ? tr('codeStudio.uploadReplaced', 'Undo brings back what was replaced: {{names}}.', { names: fileNames(replaced) }) : '',
                failed.length ? tr('codeStudio.undoFailed', 'This did not work for {{names}}: {{error}}', { names: fileNames(failed), error: fileErrorText(failed[0].error) }) : '',
                refused ? fileErrorText(refused) : '',
                stopped ? tr('codeStudio.uploadLeft', 'Stopped after {{done}} of {{count}}.', { done: formatNumber(count), count: formatNumber(total) }) : ''
            ].filter(Boolean).join(' ');
            const first = done[0] || (folders.length ? joinPath(directory, folders[0].split('/')[0]) : '');
            if (first) showTreeRow(FILE_MOVES.isWithin(first, directory) ? joinPath(directory, first.slice(directory.length + 1).split('/')[0]) : first);
            if (!count && !folders.length) {
                if (detail) nothingUploaded(detail);
            } else if (answers.length) offerUndo({ text, detail, tone: failed.length ? 'warning' : '', answers, restored });
            else if (detail) showNotice({ text, detail, tone: 'warning', stays: !!failed.length });
            else flashStatus(count ? text : tr('codeStudio.uploadedFolders', 'The folders are there now.'), 4000);
        });
    }

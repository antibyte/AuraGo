    // Moving files and folders into another folder, and the question that every arrival asks when a name is taken already:
    // replace, keep both or skip. Both also serve the uploads in file-uploads.js. The rules are in file-move-model.js.

    // What arrives where something of the same name is: [{ item, old, answer }].
    function takenNames(items, present) {
        const there = new Map(present.map(entry => [entry.name, entry]));
        return items.filter(item => there.has(item.name)).map(item => ({ item, old: there.get(item.name), answer: '' }));
    }

    // Asks for one after the other, until an answer is meant for all of them. False when the user gave up: then nothing at
    // all happens. Only files can be replaced, so "replace all" still asks about folders.
    async function askAboutTakenNames(target, conflicts) {
        const ask = requestsOf(target);
        const files = conflicts.filter(({ item, old }) => FILE_MOVES.canReplace(item, old));
        const outlook = files.length ? await ask(() => removalOutlook(files.map(({ old }) => ({ path: old.path, size: old.size })))).catch(() => '') : '';
        let rule = '';
        for (const [index, conflict] of conflicts.entries()) {
            if (!ask.here()) return false;
            const replaceable = files.includes(conflict);
            if (!rule || (rule === 'replace' && !replaceable)) {
                const { id, all } = await runWithInstance(target, () => askTakenName(conflict, { outlook: replaceable ? outlook : '', replaceable, left: conflicts.length - index - 1 }));
                if (id === 'cancel') return false;
                conflict.answer = id;
                if (all) rule = id;
            } else {
                conflict.answer = rule;
            }
        }
        return true;
    }

    function askTakenName({ item, old }, { outlook, replaceable, left }) {
        const folder = parentPath(old.path);
        const vars = { name: old.name, folder: folder === WORKSPACE_ROOT ? projectName() : baseName(folder) };
        const facts = entry => [entry.type === 'directory' ? tr('codeStudio.folder', 'Folder') : Number.isFinite(entry.size) ? formatBytes(entry.size) : '',
            entry.modified ? gitRelativeDate(entry.modified) : ''].filter(Boolean).join(', ');
        const unsaved = replaceable && state.openTabs.some(tab => tab.path === old.path && tab.modified);
        const text = [
            !replaceable && item.type === 'directory' ? tr('codeStudio.takenFolder', 'Folders are not merged.') : '',
            unsaved ? tr('codeStudio.takenUnsaved', 'It is open and has changes that are not saved.') : '',
            outlook ? tr('codeStudio.takenOutlook', 'If you replace it: {{outlook}}', { outlook }) : ''
        ].filter(Boolean).join(' ');
        const button = (id, tone, label) => `<button type="button" class="cs-btn${tone}" data-choice="${id}"><span>${esc(label)}</span></button>`;
        return openStudioDialog({
            role: 'alertdialog', className: 'cs-ask cs-taken', cancelValue: { id: 'cancel' },
            markup: `<h2 class="cs-ask-title" data-dialog-title>${esc(tr('codeStudio.takenTitle', '{{name}} is already in {{folder}}', vars))}</h2>
                <dl class="cs-taken-facts"><div><dt>${esc(tr('codeStudio.takenOld', 'There now'))}</dt><dd>${esc(facts(old))}</dd></div><div><dt>${esc(tr('codeStudio.takenNew', 'New'))}</dt><dd>${esc(facts(item))}</dd></div></dl>
                ${text ? `<p data-dialog-text>${esc(text)}</p>` : ''}
                ${left ? `<label class="cs-taken-all"><input type="checkbox"><span>${esc(left === 1 ? tr('codeStudio.takenAllOne', 'Do the same with the other name that is taken') : tr('codeStudio.takenAll', 'Do the same with the other {{count}} names that are taken', { count: formatNumber(left) }))}</span></label>` : ''}
                <div class="cs-modal-actions">${replaceable ? button('replace', ' is-danger', tr('codeStudio.takenReplace', 'Replace')) : ''}${button('skip', '', tr('codeStudio.takenSkip', 'Skip'))}${button('keep', ' is-primary', tr('codeStudio.takenKeep', 'Keep both'))}${button('cancel', ' is-ghost', tr('desktop.cancel', 'Cancel'))}</div>`,
            wire(box, close) {
                const all = box.querySelector('input');
                box.querySelectorAll('[data-choice]').forEach(element => element.addEventListener('click', () => close({ id: element.dataset.choice, all: !!all && all.checked })));
                box.querySelector('[data-choice="keep"]').focus(); // Enter on a dialog nobody has read does no harm.
            }
        });
    }

    /* ---- What was replaced ---- */

    // The version of a file that is about to be replaced, as the history will know it. '' when it cannot take the file.
    async function replacedVersion(ask, old) {
        if (!window.CodeStudioUndoModel.canComeBack(old)) return '';
        try {
            return (await ask(() => apiClient.file(old.path))).sha || '';
        } catch (err) {
            if (err.code === 'workspace_changed') throw err;
            return '';
        }
    }

    // Afterwards, in the form of the server's "kept" and "not_kept". sha: what is in the file now.
    async function replacedAnswer(ask, path, version, sha) {
        try {
            const { versions } = version ? await ask(() => api('/api/code-studio/history?path=' + encodeURIComponent(path))) : {};
            const found = (versions || []).find(item => item.sha === version);
            if (found) return { kept: [{ path, id: found.id, sha }] };
        } catch (_) {
            // Then it cannot be brought back from here, and that is what the notice says.
        }
        return { not_kept: { count: 1, paths: [path] } };
    }

    // Another text lies at these paths. Tabs that show them read them again; unsaved text stays and the tab says what happened.
    function filesWereReplaced(workspaceId, paths) {
        windowsOnWorkspace(workspaceId).forEach(instance => {
            instance.openTabs.filter(tab => isSourceTab(tab) && paths.includes(tab.path)).forEach(tab => { reloadCleanTabFromDisk(instance, tab); });
        });
    }

    /* ---- Moving ---- */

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
        const nothing = reason => { if (isLiveInstance(target)) runWithInstance(target, () => showNotice({ text: tr('codeStudio.nothingMoved', 'Nothing was moved'), detail: typeof reason === 'string' ? reason : fileErrorText(reason), tone: 'danger' })); };
        let present;
        try {
            present = (await ask(() => apiClient.files(folder))).files || [];
        } catch (err) {
            nothing(err.code === 'workspace_changed' ? tr('codeStudio.workspaceChangedNotice', 'The workspace was changed in the meantime.') : err);
            return;
        }
        const conflicts = takenNames(moving, present);
        if (conflicts.length && !await askAboutTakenNames(target, conflicts)) {
            if (!ask.here()) nothing(tr('codeStudio.workspaceChangedNotice', 'The workspace was changed in the meantime.'));
            return;
        }
        const steps = FILE_MOVES.arrivalSteps(moving, present, new Map(conflicts.map(({ item, answer }) => [item.name, answer])));
        const job = steps.length && isLiveInstance(target) && runWithInstance(target, () => startTreeJob((at, count) => (count === 1
            ? tr('codeStudio.movingOne', 'Moving {{name}}', { name: steps[0].item.name })
            : tr('codeStudio.movingMany', 'Moving {{at}} of {{count}}', { at: formatNumber(at), count: formatNumber(count) })), steps.length));
        if (!job) return;
        const done = [];
        const failed = [];
        const lost = [];
        for (const { item, to, replaces } of steps) {
            if (job.stopped || !ask.here()) break;
            const path = joinPath(folder, to);
            const move = { from: item.path, to: path, name: item.name, type: item.type, path: item.path, replaced: '' };
            try {
                const version = replaces ? await replacedVersion(ask, replaces) : '';
                await changePath(target, item, () => ask(() => apiClient.renamePath(item.path, path)));
                done.push(move);
                if (replaces) {
                    const answer = await replacedAnswer(ask, path, version, '');
                    if (answer.kept) move.replaced = answer.kept[0].id;
                    else lost.push(answer);
                    dropReplacedTabs(workspaceId, item.path, path);
                }
                pathHasMoved(workspaceId, item, path);
                if (replaces) filesWereReplaced(workspaceId, [path]);
            } catch (err) {
                if (err.code === 'workspace_changed') {
                    if (err.sent) {
                        done.push(move);
                        pathHasMoved(workspaceId, item, path);
                    }
                    break;
                }
                failed.push({ path: item.path, error: err });
            }
            job.step();
        }
        job.end();
        if (!isLiveInstance(target)) return;
        const folders = Array.from(new Set([folder, ...done.map(move => parentPath(move.from))]));
        const undo = { count: done.length, items: done.slice().reverse(), answers: lost, bringBack: bringMovedBack, restored: () => { reloadTreeFolders(folders); } };
        const count = done.length;
        const text = count === 1 ? tr('codeStudio.movedOne', 'Moved: {{name}}', { name: done[0].name }) : tr('codeStudio.movedMany', 'Moved: {{count}} items', { count: formatNumber(count) });
        if (!ask.here()) {
            runWithInstance(target, () => keepUndo(workspaceId, { ...undo, text: count === steps.length ? text
                : tr('codeStudio.moveStopped', 'Moving stopped after {{done}} of {{count}} because the workspace was changed.', { done: formatNumber(count), count: formatNumber(steps.length) }) }));
            return;
        }
        await runAsyncStep(target, () => {
            if (folder !== state.currentPath) state.expandedDirs.add(folder);
            return reloadTreeFolders(folders);
        });
        if (!ask.here()) return;
        runWithInstance(target, () => {
            const left = steps.length - count - failed.length;
            const detail = [
                failed.length ? tr('codeStudio.undoFailed', 'This did not work for {{names}}: {{error}}', { names: fileNames(failed), error: fileErrorText(failed[0].error) }) : '',
                left ? tr('codeStudio.leftAlone', 'Left alone: {{count}}.', { count: formatNumber(left) }) : ''
            ].filter(Boolean).join(' ');
            if (!count) {
                nothing(detail);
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
            try {
                await throwWhenTaken(ask, item.from);
                await changePath(target, { path: item.to, name: item.name, type: item.type }, () => ask(() => apiClient.renamePath(item.to, item.from)));
                pathHasMoved(workspaceId, { path: item.to, type: item.type }, item.from);
                result.restored.push({ path: item.from });
                if (item.replaced) {
                    await ask(() => apiClient.restoreVersion({ id: item.replaced, sha: '' }));
                    filesWereReplaced(workspaceId, [item.to]);
                }
            } catch (error) {
                if (error.code === 'workspace_changed') {
                    result.left = items.slice(index + (result.restored.some(done => done.path === item.from) ? 1 : 0));
                    break;
                }
                result.failed.push({ path: item.from, error });
            }
        }
        return result;
    }

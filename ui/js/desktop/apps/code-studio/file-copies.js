    // Copies of files and folders: how one is made, what is said about it, and the way back. The server makes a copy as a
    // whole or not at all. transferEntries() in file-moves.js does the rest.

    const COPY_CHECK_FOLDERS = 400; // so many folders of a copy are compared with their original before undo takes it away

    const COPYING = {
        stops: true,
        words: {
            nothing: () => tr('codeStudio.nothingCopied', 'Nothing was copied'),
            doingOne: name => tr('codeStudio.copyingOne', 'Copying {{name}}', { name }),
            doingMany: (at, count) => tr('codeStudio.copyingMany', 'Copying {{at}} of {{count}}', { at, count }),
            stopped: (done, count) => tr('codeStudio.copyStopped', 'Copying stopped after {{done}} of {{count}} because the workspace was changed.', { done, count }),
            done(done, items) {
                const [first] = done;
                const vars = { folder: folderLabel(parentPath(first.path)), name: baseName(first.path), count: formatNumber(done.length) };
                if (items.every(item => item.beside)) {
                    return done.length === 1 ? tr('codeStudio.duplicatedOne', 'Duplicated as {{name}}', vars) : tr('codeStudio.duplicatedMany', 'Duplicated: {{count}} items', vars);
                }
                return done.length === 1 ? tr('codeStudio.copiedOneTo', 'Copied to {{folder}}: {{name}}', vars) : tr('codeStudio.copiedManyTo', 'Copied to {{folder}}: {{count}} items', vars);
            }
        },
        async send({ target, workspaceId, ask, job, item, path, replaces, done }) {
            // A save that is on its way belongs to the copy.
            await Promise.all(windowsOnWorkspace(workspaceId).flatMap(instance => instance.openTabs.filter(tab => tab.pendingSave && FILE_MOVES.isWithin(tab.path, item.path)).map(tab => tab.pendingSave)));
            const unsaved = target.openTabs.filter(tab => isSourceTab(tab) && tab.modified && FILE_MOVES.isWithin(tab.path, item.path)).map(tab => tab.path);
            const made = answer => {
                const { kept: [replaced = null] } = window.CodeStudioUndoModel.readKept(answer);
                done({ path, from: item.path, name: baseName(path), type: item.type, replaces, replaced, unsaved }, answer);
            };
            try {
                made(await SURELY.copy(ask, item.path, path, replaces, job.signal));
            } catch (err) {
                if (err.code === 'workspace_changed' && err.sent) made(err.answer);
                throw err;
            }
        },
        news: done => ({ paths: done.map(copy => copy.path) }),
        landed: done => done.forEach(copy => { copy.stamp = DOC.fileStamp((state.treeCache[parentPath(copy.path)] || []).find(entry => entry.path === copy.path)); }),
        bringBack: takeCopiesBack,
        warns: answers => answers.some(answer => ['skipped', 'changed'].some(what => answer[what] && answer[what].count) || (answer.left || []).length),
        // An answer with an error names the files that are missing, and why it does not count as a copy.
        detail(done, answers, failed) {
            const bodies = [...answers, ...failed.map(({ error }) => error.body || {})];
            const all = what => bodies.map(answer => answer[what]).filter(list => list && list.count)
                .reduce((sum, list) => ({ count: sum.count + list.count, paths: [...sum.paths, ...(list.paths || [])] }), { count: 0, paths: [] });
            const missing = all('missing');
            const skipped = all('skipped');
            const changed = all('changed');
            const left = bodies.flatMap(answer => answer.left || []);
            const unsaved = done.flatMap(copy => copy.unsaved);
            return [
                missing.count ? tr('codeStudio.copyMissing', 'Missing: {{names}}.', { names: countedNames(missing) }) : '',
                skipped.count ? tr('codeStudio.copySkipped', 'Left out, because it is no file, folder or link: {{names}}.', { names: countedNames(skipped) }) : '',
                changed.count ? tr('codeStudio.copyChanged', 'These files changed during the copy, so the copy can have the old or the new content: {{names}}.', { names: countedNames(changed) }) : '',
                unsaved.length ? tr('codeStudio.copyUnsaved', 'What you have not saved yet is not in the copy: {{names}}.', { names: fileNames(unsaved) }) : '',
                left.length ? tr('codeStudio.copyLeft', 'A hidden folder of the copy may still be there: {{names}}. Code Studio removes it the next time you use this workspace.', { names: countedNames({ count: left.length, paths: left }) }) : ''
            ].filter(Boolean).join(' ');
        }
    };

    // Undo: a copy goes when it is still what it was, and a file that had to make room for it returns.
    async function takeCopiesBack(ask, items) {
        const target = state;
        const { workspaceId } = target;
        const result = {
            restored: [], changed: [], failed: [], left: [],
            changedText: names => tr('codeStudio.undoCopyChanged', 'No longer the same as the original and left alone: {{names}}.', { names })
        };
        for (const [index, item] of items.entries()) {
            const { path } = item;
            let isBack = false;
            try {
                if (item.replaces) {
                    if (!item.replaced) continue; // The history did not take it, and that was said.
                    await SURELY.restore(ask, item.replaced);
                    result.restored.push({ path });
                    continue;
                }
                const { tabs, windows } = await unsavedTexts(target, [item]);
                if (tabs.length || windows || !await copyIsUntouched(ask, item)) {
                    result.changed.push({ path });
                    continue;
                }
                await changePath(target, item, () => SURELY.remove(ask, item), { follow: () => {
                    isBack = true;
                    filesHaveGone(workspaceId, [item], new Map(), target);
                    result.restored.push({ path, removed: true });
                } });
            } catch (error) {
                if (error.code === 'workspace_changed') {
                    result.left = items.slice(index + (isBack ? 1 : 0));
                    break;
                }
                if (error.code === 'history_file_changed') result.changed.push({ path });
                else result.failed.push({ path, error, item: isBack || error.lasts ? null : item });
            }
        }
        return result;
    }

    // item.stamp: size and time of the file as it was listed right after it was copied. A folder is compared with its original.
    async function copyIsUntouched(ask, item) {
        const list = async path => (await ask(() => apiClient.files(path))).files || [];
        const stampOf = async path => DOC.fileStamp((await list(parentPath(path))).find(entry => entry.path === path));
        if (item.type !== 'directory') {
            const now = await stampOf(item.path);
            return !!now && now === (item.stamp || await stampOf(item.from));
        }
        const waiting = [[item.path, item.from]];
        for (let looked = 0; waiting.length;) {
            const some = waiting.splice(0, 4);
            looked += some.length;
            if (looked > COPY_CHECK_FOLDERS) throw Object.assign(new Error(tr('codeStudio.copyTooLarge', 'The copy has too many folders to compare them all with the original. You can delete it in the file tree.')), { lasts: true });
            const pairs = await Promise.all(some.map(async ([own, from]) => FILE_MOVES.sameListing(...await Promise.all([list(own), list(from)]), DOC.fileStamp)));
            if (pairs.includes(null)) return false;
            waiting.push(...pairs.flat());
        }
        return true;
    }

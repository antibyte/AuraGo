    // Changes of files whose answer may get lost. A timeout or a broken connection says nothing about the file: the server can
    // have done it all the same, or still be at it. So the folder is read before anything is said, and the answer is made up
    // from what is there now. With it the tabs follow and the undo stays possible.
    //
    //   await SURELY.remove(ask, entry)                     each resolves like the request of apiClient, also when only the
    //   await SURELY.move(ask, from, to, replaces)          folder says that it was done, and throws a sentence that is true
    //   await SURELY.copy(ask, from, to, replaces, signal)  otherwise. ask: from requestsOf()
    //   await SURELY.makeFolder(ask, path)
    //   await SURELY.write(ask, path, content, options)     options: { createOnly, sha }, for a file that no tab shows
    //   await SURELY.upload(ask, path, size, replaces, send)
    //   await SURELY.restore(ask, item)                     item: { path, id, sha }, an entry of "kept"
    //   await keptSince(ask, files, at)                     what a lost answer would have named in "kept", from the local
    //                                                       history. files: from knownFile() before the request

    const LOST_PAUSES = [0, 700, 1500, 3000]; // It can still be at work.
    const KEPT_LOOKS = 4; // so many at a time

    // landed: resolves with what the lost answer would have said, or with null when nothing of it has happened.
    async function askSurely(ask, request, landed) {
        try {
            return await ask(request);
        } catch (err) {
            if (!PLACE.answerIsLost(err)) throw err;
            let looked = false;
            for (const pause of LOST_PAUSES) {
                if (pause) await new Promise(resolve => setTimeout(resolve, pause));
                try {
                    const answer = await landed();
                    if (answer) return answer;
                    looked = true;
                } catch (trouble) {
                    if (trouble.code === 'workspace_changed') throw trouble;
                    looked = false;
                }
            }
            throw Object.assign(new Error(looked ? tr('codeStudio.lostNothing', 'The answer got lost. Looking again shows that nothing has changed.')
                : tr('codeStudio.lostUnknown', 'The answer got lost, and nobody answers now. So it is not known whether it was done.')), { code: 'answer_lost', looked });
        }
    }

    // What the window of ask knows, whoever is the current one by now.
    const knownTo = (ask, read, what) => runWithInstance(ask.window, () => read(what));

    const SURELY = {
        remove(ask, { path, type }) {
            const at = runsNow();
            const { files, all } = knownTo(ask, knownFilesOf, { path, type });
            return askSurely(ask, () => apiClient.deletePath(path), async () => {
                if (await listedNow(ask, path)) return null;
                return { ...await keptSince(ask, files, at), partly: !all };
            });
        },
        move(ask, from, to, replaces) {
            const at = runsNow();
            const old = knownTo(ask, knownFile, to);
            return askSurely(ask, () => apiClient.renamePath(from, to, replaces), async () => {
                const [before, after] = await Promise.all([listedNow(ask, from), listedNow(ask, to)]);
                return before || !after ? null : replaces ? keptSince(ask, [old], at) : {};
            });
        },
        copy(ask, from, to, replaces, signal) {
            const at = runsNow();
            const old = knownTo(ask, knownFile, to);
            return askSurely(ask, () => apiClient.copyPath(from, to, replaces, signal), async () => {
                if (!await listedNow(ask, to)) return null;
                if (!replaces) return {}; // The server shows a copy only when all of it is there.
                const [one, other] = await Promise.all([from, to].map(path => ask(() => apiClient.file(path))));
                return one.sha === other.sha ? keptSince(ask, [old], at) : null;
            });
        },
        makeFolder: (ask, path) => askSurely(ask, () => apiClient.createDirectory(path), async () => (await listedNow(ask, path) ? {} : null)),
        write: (ask, path, content, { createOnly = false, sha } = {}) => askSurely(ask, () => apiClient.writeFile(path, content, createOnly, sha), async () => {
            const now = await fileNow(ask, path);
            return now && now.content === content ? { sha: now.sha } : null;
        }),
        upload(ask, path, size, replaces, send) {
            const at = runsNow();
            const old = knownTo(ask, knownFile, path);
            const stamp = DOC.fileStamp(knownTo(ask, knownEntry, path));
            return askSurely(ask, send, async () => {
                const entry = await listedNow(ask, path);
                if (!entry || entry.size !== size) return null;
                return !replaces ? {} : DOC.fileStamp(entry) === stamp ? null : keptSince(ask, [old], at);
            });
        },
        restore: (ask, item) => askSurely(ask, () => apiClient.restoreVersion(item), async () => {
            const [now, { versions = [] }] = await Promise.all([fileNow(ask, item.path), ask(() => apiClient.fileHistory(item.path))]);
            const version = versions.find(({ id }) => id === item.id);
            return now && version && version.sha === now.sha ? { sha: now.sha } : null;
        })
    };

    // Those that did not work, as [{ path, error }]. Of a file that nobody can look at now it is not said that nothing happened.
    const isUnsure = ({ error }) => !!error && error.code === 'answer_lost' && !error.looked;

    function failedFilesText(failed) {
        const unsure = failed.filter(isUnsure);
        const refused = failed.filter(item => !isUnsure(item));
        return [
            refused.length ? tr('codeStudio.undoFailed', 'This did not work for {{names}}: {{error}}', { names: fileNames(refused), error: refused[0].error ? errorText(refused[0].error) : '' }) : '',
            unsure.length ? tr('codeStudio.filesUnsure', 'The answer about {{names}} got lost, and nobody answers now. Look at the folder before you try again.', { names: fileNames(unsure) }) : ''
        ].filter(Boolean).join(' ');
    }

    // text: what is said when nothing was done, "Nothing was moved".
    function nothingDoneText(text, failed) { return failed.some(isUnsure) ? tr('codeStudio.filesNobodyKnows', 'It is not known whether this was done') : text; }

    const fileIsMissing = err => ['gone', 'missing'].includes(DOC.readErrorKind(err));

    // The entry of a folder that is read now, null when there is none. Without its folder there is no file either.
    async function listedNow(ask, path) {
        try {
            return ((await ask(() => apiClient.files(parentPath(path)))).files || []).find(entry => entry.path === path) || null;
        } catch (err) {
            if (fileIsMissing(err)) return null;
            throw err;
        }
    }

    async function fileNow(ask, path) {
        try {
            return await ask(() => apiClient.file(path));
        } catch (err) {
            if (fileIsMissing(err)) return null;
            throw err;
        }
    }

    function knownEntry(path) { return (state.treeCache[parentPath(path)] || []).find(entry => entry.path === path); }

    // A file as this window knows it.
    function knownFile(path) {
        const tab = state.openTabs.find(item => item.path === path && !isVirtualTab(item));
        const entry = knownEntry(path);
        return { path, sha: tab && tab.sha || '', size: entry && entry.type !== 'directory' ? entry.size : undefined };
    }

    // all: false when there can be more in a folder than the tree has shown.
    function knownFilesOf({ path, type }) {
        if (type !== 'directory') return { files: [knownFile(path)], all: true };
        const inside = [path, ...Object.keys(state.treeCache).filter(folder => TREE_MODEL.isInside(folder, path))];
        const entries = inside.flatMap(folder => state.treeCache[folder] || []);
        const tabs = state.openTabs.filter(tab => isSourceTab(tab) && FILE_MOVES.isWithin(tab.path, path)).map(tab => tab.path);
        const files = new Set([...entries.filter(entry => entry.type !== 'directory').map(entry => entry.path), ...tabs]);
        return { files: Array.from(files, knownFile), all: !!state.treeCache[path] && entries.every(entry => entry.type !== 'directory' || !!state.treeCache[entry.path]) };
    }

    // at: when it began, in the time of the server. A version counts when it was made since, or when it is the known content.
    // Everything else could be older than what was lost.
    async function keptSince(ask, files, at) {
        const kept = [];
        const lost = [];
        const waiting = files.slice(0, window.CodeStudioUndoModel.MAX_FILES);
        const look = async () => {
            for (let file = waiting.shift(); file; file = waiting.shift()) {
                const { path, sha, size } = file;
                try {
                    const { versions = [], enabled } = await ask(() => apiClient.fileHistory(path));
                    const [version] = versions;
                    const isIt = enabled !== false && version && (Date.parse(version.created_at) >= at - 2000 || (sha ? version.sha === sha : size !== undefined && version.size === size));
                    if (!isIt) throw new Error('not kept');
                    const now = await fileNow(ask, path);
                    kept.push({ path, id: version.id, sha: now ? now.sha || '' : '' });
                } catch (err) {
                    if (err.code === 'workspace_changed') throw err;
                    lost.push(path);
                }
            }
        };
        await Promise.all(Array.from({ length: KEPT_LOOKS }, look));
        lost.push(...files.slice(window.CodeStudioUndoModel.MAX_FILES).map(file => file.path));
        return { kept, not_kept: { count: lost.length, paths: lost, reasons: {} } };
    }

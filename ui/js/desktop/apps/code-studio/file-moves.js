    // Moving and copying files and folders into another folder. Names that are taken there are in file-arrivals.js, the rules
    // in file-move-model.js, the way back of a copy in file-copies.js.

    // Resolves with the number of those that were moved.
    async function movePaths(entries, folder) {
        if (!mayChangeFiles()) return 0;
        const { entries: moving, reason } = FILE_MOVES.movable(entries, folder);
        if (!moving.length) {
            flashStatus(reason === 'inside' ? tr('codeStudio.moveInside', 'A folder cannot be moved into itself.') : tr('codeStudio.moveSame', 'It is in this folder already.'), 5000);
            return 0;
        }
        return transferEntries(moving.map(item => ({ ...item, folder })), MOVING);
    }

    // What is in the folder already gets a copy beside it.
    async function copyPaths(entries, folder) {
        if (!mayChangeFiles()) return;
        const { entries: copying, reason } = FILE_MOVES.copyable(entries, folder);
        if (reason) {
            flashStatus(tr('codeStudio.copyInside', 'A folder cannot be copied into itself.'), 5000);
            return;
        }
        await transferEntries(copying.map(item => ({ ...item, folder })), COPYING);
    }

    async function duplicatePaths(entries) {
        if (mayChangeFiles()) await transferEntries(entries.map(item => ({ ...item, folder: parentPath(item.path), beside: true })), COPYING);
    }

    const folderLabel = folder => (folder === WORKSPACE_ROOT ? projectName() : baseName(folder));

    // items: entries of the tree, each with the folder it goes to. way: MOVING or COPYING.
    //   send(step)     does one of them: { target, workspaceId, ask, job, item, path, replaces, done(record, answer) }
    //   words          what is said
    //   news(done)     what the event files-changed says about the records
    //   landed(done)   once the tree shows them
    //   bringBack      for undo
    //   detail         more to say, from the answers and the errors
    // Resolves with the number of those that are done.
    async function transferEntries(items, way) {
        const target = state;
        const { workspaceId } = target;
        const ask = requestsOf(target);
        const { words } = way;
        const nothing = detail => { if (isLiveInstance(target)) runWithInstance(target, () => showNotice({ text: words.nothing(), detail, tone: 'danger' })); };
        const job = startTreeJob((at, count) => (count === 1 ? words.doingOne(items[0].name) : words.doingMany(formatNumber(at), formatNumber(count))), items.length, { stops: way.stops || items.length > 1 });
        if (!job) return 0;
        const done = [];
        const answers = [];
        const failed = [];
        const skipped = await bringIntoFolders(target, job, items, {
            send: ({ item, to, replaces }) => way.send({
                target, workspaceId, ask, job, item, path: joinPath(item.folder, to), replaces: !!replaces,
                done(record, answer) {
                    done.push(record);
                    answers.push(answer || {});
                }
            }),
            failed({ item }, error) { failed.push({ path: item.path, error }); }
        });
        job.end();
        if (isLiveInstance(target) && ask.here()) done.map(record => parentPath(record.path)).filter(folder => folder !== target.currentPath).forEach(folder => target.expandedDirs.add(folder));
        const { paths, ...news } = way.news(done);
        filesChangedOnDisk(paths, { ...news, workspaceId });
        const count = done.length;
        if (!isLiveInstance(target)) return count;
        const undo = { count, items: done.slice().reverse(), answers, bringBack: way.bringBack };
        if (!ask.here()) {
            const wanted = items.length - skipped;
            if (!count) nothing(tr('codeStudio.workspaceChangedNotice', 'The workspace was changed in the meantime.'));
            else runWithInstance(target, () => keepUndo(workspaceId, { ...undo, text: count === wanted ? words.done(done, items) : words.stopped(formatNumber(count), formatNumber(wanted)) }));
            return count;
        }
        // What was stopped in the middle is taken away again by the server. Whether it was in time shows the folder.
        if (job.stopped) await runAsyncStep(target, () => reloadTreeFolders(Array.from(new Set(items.map(item => item.folder)))));
        await runAsyncStep(target, treeIsRead);
        if (!ask.here()) return count;
        runWithInstance(target, () => {
            const left = items.length - skipped - count - failed.length;
            const detail = [
                failed.length ? tr('codeStudio.undoFailed', 'This did not work for {{names}}: {{error}}', { names: fileNames(failed), error: errorText(failed[0].error) }) : '',
                left && (count || job.stopped) ? tr('codeStudio.leftAlone', 'Left alone: {{count}}.', { count: formatNumber(left) }) : '',
                way.detail ? way.detail(done, answers, failed) : ''
            ].filter(Boolean).join(' ');
            if (!count) {
                if (failed.length) nothing(detail); // Otherwise the user wanted none of it.
                else if (job.stopped) flashStatus(words.nothing(), 4000);
                return;
            }
            if (way.landed) way.landed(done);
            landOnTreeRow(done[0].path);
            offerUndo({ ...undo, text: words.done(done, items), detail, tone: failed.length || (way.warns && way.warns(answers)) ? 'warning' : '' });
        });
        return count;
    }

    const MOVING = {
        words: {
            nothing: () => tr('codeStudio.nothingMoved', 'Nothing was moved'),
            doingOne: name => tr('codeStudio.movingOne', 'Moving {{name}}', { name }),
            doingMany: (at, count) => tr('codeStudio.movingMany', 'Moving {{at}} of {{count}}', { at, count }),
            stopped: (done, count) => tr('codeStudio.moveStopped', 'Moving stopped after {{done}} of {{count}} because the workspace was changed.', { done, count }),
            done(done) {
                const folder = folderLabel(parentPath(done[0].path));
                return done.length === 1 ? tr('codeStudio.movedOneTo', 'Moved to {{folder}}: {{name}}', { folder, name: baseName(done[0].path) })
                    : tr('codeStudio.movedManyTo', 'Moved to {{folder}}: {{count}} items', { folder, count: formatNumber(done.length) });
            }
        },
        async send({ target, workspaceId, ask, item, path, replaces, done }) {
            let answer = null;
            let moved = false;
            try {
                await changePath(target, item, async () => {
                    try {
                        answer = await SURELY.move(ask, item.path, path, replaces);
                    } catch (err) {
                        answer = err.answer;
                        throw err;
                    }
                }, { replaces: replaces ? path : '', follow: () => { moved = true; pathHasMoved(workspaceId, item, path); } });
            } finally {
                if (moved) {
                    const { kept = [], not_kept } = answer || {};
                    done({ from: item.path, path, name: item.name, type: item.type, replaces, replaced: kept.length ? kept[0].id : '' }, { not_kept });
                }
            }
        },
        news: done => ({ paths: done.map(move => move.path), gone: done.map(move => move.from), followed: done.filter(move => !move.replaces).map(move => move.path) }),
        bringBack: bringMovedBack
    };

    // The way back: the file returns to its old place, and what it had replaced to its own. A place that is taken by now stays.
    async function bringMovedBack(ask, items) {
        const target = state;
        const { workspaceId } = target;
        const result = { restored: [], changed: [], failed: [], left: [] };
        for (const [index, item] of items.entries()) {
            let isBack = false;
            try {
                const entry = { path: item.path, name: item.name, type: item.type };
                await changePath(target, entry, () => SURELY.move(ask, item.path, item.from), { follow: () => {
                    pathHasMoved(workspaceId, entry, item.from);
                    result.restored.push({ path: item.from, was: item.path });
                    isBack = true;
                } });
                if (item.replaced) {
                    await SURELY.restore(ask, { path: item.path, id: item.replaced, sha: '' });
                    result.restored.at(-1).again = true;
                }
            } catch (error) {
                if (error.code === 'workspace_changed') {
                    result.left = items.slice(index + (isBack ? 1 : 0));
                    break;
                }
                result.failed.push({ path: isBack ? item.path : item.from, error }); // Once it is back, only what it had replaced can fail.
            }
        }
        return result;
    }

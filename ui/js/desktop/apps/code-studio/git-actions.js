    // What the rows of the Git view do: stage, unstage, discard, resolve a conflict.

    // One request takes a limited number of paths. done gets the answers and the number of paths they are for, also when a
    // later request fails.
    async function gitPathRequests(paths, request, done = { answers: [], count: 0 }) {
        const ask = gitSteps();
        for (const part of GIT_MODEL.inChunks([...new Set(paths.filter(Boolean))])) {
            done.answers.push(await ask(() => request(part)));
            done.count += part.length;
        }
    }

    function stageGitPaths(paths) {
        if (!paths.length || gitNeedsSave(paths, () => stageGitPaths(paths))) return false;
        return moveGitPaths(true, paths);
    }

    // A staged rename changes both the source and the destination in the index.
    function unstageGitChanges(changes) {
        return moveGitPaths(false, changes.flatMap(change => (change.index === 'R' && change.original ? [change.path, change.original] : [change.path])));
    }

    // The rows change their list at once and Git follows, so nobody waits between two files. What is added meanwhile goes along
    // with the next request. The status read at the end decides: after an error everything stands where it was.
    function moveGitPaths(stage, paths) {
        const review = state.gitReview;
        if (!paths.length || gitLastingReason() || (gitBlockedReason() && !review.moving)) return false;
        const [from, to] = stage ? [review.numbers.changes, review.numbers.staged] : [review.numbers.staged, review.numbers.changes];
        paths.forEach(path => { if (from.has(path) && !to.has(path)) to.set(path, from.get(path)); });
        review.moves.push({ stage, paths });
        state.gitChanges = GIT_MODEL.moveChanges(state.gitChanges, [{ stage, paths }]);
        renderGitLists();
        renderGitCommit();
        refreshHeads();
        if (!review.moving) {
            review.moving = true;
            review.moving = sendGitMoves(state, review);
        }
        return review.moving;
    }

    async function sendGitMoves(target, review) {
        const ask = gitSteps();
        const request = async () => {
            try {
                while (review.moves.length) {
                    const { stage } = review.moves[0];
                    const other = review.moves.findIndex(move => move.stage !== stage);
                    const sent = review.moves.slice(0, other < 0 ? undefined : other);
                    await ask(() => gitPathRequests(sent.flatMap(move => move.paths), stage ? apiClient.gitStage : apiClient.gitUnstage));
                    review.moves.splice(0, sent.length);
                }
            } catch (err) {
                review.moves = [];
                throw err;
            }
        };
        let done = true;
        while (done && review.moves.length && gitOwnerLive(target, review)) {
            done = await runWithInstance(target, () => gitMutation(review.moves[0].stage ? tr('codeStudio.gitStaging', 'Staging') : tr('codeStudio.gitUnstaging', 'Unstaging'), request));
        }
        review.moving = null;
        if (gitOwnerLive(target, review)) runWithInstance(target, () => {
            if (review.moves.length) { // never sent
                review.moves = [];
                refreshGitStatus();
            }
            review.acted = Date.now();
        });
        return done;
    }

    /* ---- Discard ---- */

    function gitDiscardQuestion(changes) {
        const [first] = changes;
        const fresh = changes.filter(GIT_MODEL.isUntracked).length;
        if (changes.length === 1) {
            if (fresh) return first.path.endsWith('/') ? tr('codeStudio.gitDeleteNewFolderAsk', 'Delete the new folder {{name}} and everything in it?', { name: first.path })
                : tr('codeStudio.gitDeleteNewAsk', 'Delete the new file {{name}}?', { name: first.path });
            return first.worktree === 'D' ? tr('codeStudio.gitBringBackAsk', 'Bring back the deleted file {{name}}?', { name: first.path })
                : tr('codeStudio.gitDiscardAsk', 'Discard the changes in {{name}}?', { name: first.path });
        }
        const text = tr('codeStudio.gitDiscardManyAsk', 'Discard the changes in {{count}} files?', { count: changes.length });
        if (!fresh) return text;
        return text + ' ' + (fresh === 1 ? tr('codeStudio.gitDiscardNewOne', 'One of them is new and will be deleted.') : tr('codeStudio.gitDiscardNew', '{{count}} of them are new and will be deleted.', { count: fresh }));
    }

    async function discardGitChanges(changes) {
        if (state.gitReview.moving) return gitWhenFree(() => discardGitChanges(changes));
        const target = state;
        const review = target.gitReview;
        if (!changes.length || gitBlockedReason() || gitNeedsSave(changes.map(change => change.path), () => discardGitChanges(changes))) return false;
        const root = target.gitRepository;
        const place = gitPlace();
        const fresh = changes.filter(GIT_MODEL.isUntracked).length;
        // Bringing back a deleted file takes nothing away.
        const taken = changes.filter(change => change.worktree !== 'D');
        const question = gitDiscardQuestion(changes);
        const outlook = taken.length ? await runAsyncStep(target, () => removalOutlook(taken.map(change => ({ path: GIT_MODEL.workspacePath(root, change.path.replace(/\/$/, '')), folder: change.path.endsWith('/') })))) : '';
        if (!gitOwnerLive(target, review)) return false;
        const only = fresh === changes.length;
        const confirmed = await askForGit(place, () => confirmValue([question, outlook].filter(Boolean).join(' '), taken.length
            ? { confirmLabel: only ? tr('desktop.delete', 'Delete') : tr('codeStudio.discard', 'Discard'), confirmIcon: only ? 'trash' : 'discard' }
            : { confirmLabel: tr('codeStudio.gitBringBack', 'Bring back'), confirmIcon: 'check' }));
        if (!confirmed || !await gitChangesStay(place, changes, discardGitChanges)) return false;
        const { workspaceId } = target;
        const names = fileNames(changes);
        const finished = only ? tr('codeStudio.gitDeleted', 'Deleted: {{names}}', { names }) : tr('codeStudio.gitDiscarded', 'Discarded: {{names}}', { names });
        const sent = { answers: [], count: 0 };
        const file = change => GIT_MODEL.workspacePath(root, change.path.replace(/\/$/, ''));
        const begun = runsNow();
        const known = runWithInstance(target, () => new Map(taken.map(change => [change, knownFile(file(change))])));
        const some = count => tr('codeStudio.gitDiscardedSome', 'Discarded: {{done}} of {{count}} files', { done: count, count: changes.length });
        const discarded = list => {
            const paths = list.map(change => [file(change), GIT_MODEL.isUntracked(change)]);
            filesChangedOnDisk(paths.map(([path]) => path), { gone: paths.filter(([, fresh]) => fresh).map(([path]) => path), workspaceId });
        };
        const done = await runWithInstance(target, () => gitMutation(tr('codeStudio.gitDiscarding', 'Discarding'), () => gitPathRequests(changes.map(change => change.path), apiClient.gitDiscard, sent), ({ gone = changes } = {}) => {
            discarded(gone);
            if (!taken.length) flashStatus(tr('codeStudio.gitBroughtBack', 'Back again: {{names}}', { names }), 5000);
            else offerUndo({ text: gone.length < changes.length ? some(gone.length) : finished, answers: sent.answers });
        }, {
            again: () => discardGitChanges(changes.slice(sent.count)),
            // Those that are no longer in the list. What they had is in the local history.
            async landed() {
                const there = new Set(gitChangeGroups().changes.map(change => change.path));
                const gone = changes.filter(change => !there.has(change.path));
                if (gone.length <= sent.count) return null;
                const kept = new Set(sent.answers.flatMap(answer => (answer.kept || []).map(item => item.path)));
                const missing = gone.slice(sent.count).filter(change => known.has(change) && !change.path.endsWith('/') && !kept.has(file(change)));
                sent.answers.push(await keptSince(requestsOf(target), missing.map(change => known.get(change)), begun));
                return { gone };
            }
        }));
        // An error or another workspace in the middle: what was discarded until then can come back all the same.
        if (!done && sent.count && taken.length && isLiveInstance(target)) runWithInstance(target, () => {
            discarded(changes.slice(0, sent.count));
            keepUndo(workspaceId, {
                answers: sent.answers, text: sent.count < changes.length ? some(sent.count) : finished
            });
        });
        return done;
    }

    /* ---- Conflicts ---- */

    // Opens the file at the first mark of a conflict.
    function openGitConflict(change) {
        if (change.worktree === 'D' && GIT_MODEL.conflictKind(change) === 'both-deleted') return undefined;
        revealGitEditor();
        return openFile(GIT_MODEL.workspacePath(state.gitRepository, change.path), true, tab => {
            const [block] = CONFLICTS.conflictBlocks(String(editorValue(tab)).split('\n'));
            if (block) jumpToLine(block.start + 1, 1, false);
        });
    }

    // During a rebase Git swaps the names: "ours" is the branch the commits move to.
    function gitSideLabels() {
        if (state.gitReview.operation === 'rebase') return { ours: tr('codeStudio.gitTakeBase', 'Take the version of the new base'), theirs: tr('codeStudio.gitTakeCommit', 'Take the version of my commit') };
        return {
            ours: state.gitBranch ? tr('codeStudio.gitTakeOurs', 'Keep the version of {{branch}}', { branch: state.gitBranch }) : tr('codeStudio.gitTakeHere', 'Keep my version'),
            theirs: tr('codeStudio.gitTakeTheirs', 'Take the incoming version')
        };
    }

    function gitResolveItems(change) {
        const kind = GIT_MODEL.conflictKind(change);
        const sides = gitSideLabels();
        const reason = gitBlockedReason();
        const locked = { disabled: !!reason, reason };
        const has = { ours: kind === 'both' || kind === 'theirs-deleted', theirs: kind === 'both' || kind === 'ours-deleted' };
        return [
            kind !== 'both-deleted' && { label: tr('codeStudio.gitResolved', 'Mark as resolved'), hint: tr('codeStudio.gitResolvedHint', 'Takes the file as it is saved now'), icon: 'check', ...locked, run: () => resolveGitConflict(change, 'mark') },
            kind !== 'both-deleted' && { type: 'separator' },
            has.ours && { label: sides.ours, icon: 'ours', ...locked, run: () => resolveGitConflict(change, 'ours') },
            has.theirs && { label: sides.theirs, icon: 'theirs', ...locked, run: () => resolveGitConflict(change, 'theirs') },
            kind !== 'both' && { label: tr('codeStudio.gitResolveDelete', 'Delete the file'), icon: 'trash', danger: true, ...locked, run: () => resolveGitConflict(change, 'delete') }
        ].filter(Boolean);
    }

    async function resolveGitConflict(change, action) {
        const target = state;
        const review = target.gitReview;
        const { path } = change;
        const place = gitPlace();
        if (gitBlockedReason()) return false;
        if (action === 'mark') {
            // The server checks the saved file and refuses while it still holds conflict marks.
            if (gitNeedsSave([path], () => resolveGitConflict(change, action))) return false;
        } else {
            const sides = gitSideLabels();
            const label = action === 'delete' ? tr('codeStudio.gitResolveDelete', 'Delete the file') : sides[action];
            const outlook = await removalOutlook([{ path: GIT_MODEL.workspacePath(target.gitRepository, path) }]);
            if (!gitOwnerLive(target, review)) return false;
            const question = action === 'delete' ? tr('codeStudio.gitResolveDeleteAsk', 'Delete {{name}} and end the conflict?', { name: path })
                : tr('codeStudio.gitResolveSideAsk', 'Replace all of {{name}} with one version? Changes that are only in the other one get lost.', { name: path });
            const confirmed = await askForGit(place, () => confirmValue(`${question} ${outlook}`, { confirmLabel: label, confirmIcon: action === 'delete' ? 'trash' : action }));
            if (!confirmed || !await gitChangesStay(place, [change], () => resolveGitConflict(change, action))) return false;
        }
        const { workspaceId } = target;
        const file = GIT_MODEL.workspacePath(target.gitRepository, path);
        const begun = runsNow();
        const known = runWithInstance(target, () => knownFile(file));
        const text = tr('codeStudio.gitResolvedDone', 'Resolved: {{name}}', { name: baseName(path) });
        let answer = null;
        const done = await runWithInstance(target, () => gitMutation(tr('codeStudio.gitResolving', 'Resolving'), async () => { answer = await apiClient.gitResolve(path, action); }, () => {
            if (action === 'mark') {
                flashStatus(text, 4000);
                return;
            }
            // The old text is what an open tab still holds.
            const tab = state.openTabs.find(item => !isVirtualTab(item) && item.path === GIT_MODEL.workspacePath(state.gitRepository, path));
            if (tab && tabHasLocalState(tab)) flashStatus(tr('codeStudio.gitTabDiffers', 'The open tab still has your unsaved text.'), 6000);
            filesChangedOnDisk([file], { gone: action === 'delete' ? [file] : [] });
            offerUndo({ text, answers: [answer] });
        }, {
            again: () => resolveGitConflict(change, action),
            async landed() {
                if (gitChangeGroups().conflicts.some(item => item.path === path)) return null;
                answer = action === 'mark' ? {} : await keptSince(requestsOf(target), [known], begun);
                return answer;
            }
        }));
        if (!done && answer && action !== 'mark' && isLiveInstance(target)) runWithInstance(target, () => keepUndo(workspaceId, { text, answers: [answer] }));
        return done;
    }

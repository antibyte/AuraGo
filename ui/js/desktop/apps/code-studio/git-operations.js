    // A merge, a rebase, a cherry-pick or a revert that waits: seeing that it does, going on and giving up.

    // Resolves with { kind, message }, or with null when nothing was looked up. The names in the .git folder tell it. Looking
    // costs a request, so it is only done when there is a reason: the first time, a conflict, no branch, or one that is known.
    async function readGitOperation(target, result) {
        const review = target.gitReview;
        if (!result || result.is_repo === false || result.status_failed) return null;
        if (review.loaded && result.branch && !review.operation && !GIT_MODEL.changeGroups(result.changes).conflicts.length) return null;
        const folder = GIT_MODEL.workspacePath(target.gitRepository, '.git');
        const ask = gitSteps();
        try {
            const listing = await apiClient.files(folder);
            const kind = GIT_MODEL.runningOperation((listing.files || []).map(file => file.name));
            if (!kind || kind === 'rebase' || kind === review.operation) return { kind, message: '' };
            const prepared = await ask(() => apiClient.file(folder + '/MERGE_MSG')).catch(() => null);
            return { kind, message: GIT_MODEL.preparedMessage(prepared && prepared.content) };
        } catch (_) {
            // In a work tree .git is a file. Then Git has the last word when it commits.
            return { kind: '', message: '' };
        }
    }

    function takeGitOperation(operation) {
        const review = state.gitReview;
        const kind = operation ? operation.kind : '';
        const typed = (state.gitCommitMessage || '').trim();
        // The message Git prepared stands in the field while nobody wrote another one, and goes with the operation.
        if (kind && operation.message && !typed) state.gitCommitMessage = review.prepared = operation.message;
        else if (!kind && review.operation && typed === review.prepared) {
            state.gitCommitMessage = '';
            followCommitDraft();
        }
        review.operation = kind;
        review.loaded = true;
    }

    // The words for each kind of operation. The commands are those of Git.
    function gitOperationTexts(kind) {
        return {
            merge: { waits: tr('codeStudio.gitMergeWaits', 'A merge is not finished'), abort: tr('codeStudio.gitMergeAbort', 'Abort merge'), ask: tr('codeStudio.gitMergeAbortAsk', 'Abort the merge? Everything goes back to where it was before it. Conflicts you have resolved are lost.') },
            rebase: { waits: tr('codeStudio.gitRebaseWaits', 'A rebase is not finished'), abort: tr('codeStudio.gitRebaseAbort', 'Abort rebase'), ask: tr('codeStudio.gitRebaseAbortAsk', 'Abort the rebase? The branch goes back to where it was before it. Conflicts you have resolved are lost.') },
            'cherry-pick': { waits: tr('codeStudio.gitPickWaits', 'A cherry-pick is not finished'), abort: tr('codeStudio.gitPickAbort', 'Abort cherry-pick'), ask: tr('codeStudio.gitPickAbortAsk', 'Abort the cherry-pick? Everything goes back to where it was before it.') },
            revert: { waits: tr('codeStudio.gitRevertWaits', 'A revert is not finished'), abort: tr('codeStudio.gitRevertAbort', 'Abort revert'), ask: tr('codeStudio.gitRevertAbortAsk', 'Abort the revert? Everything goes back to where it was before it.') }
        }[kind];
    }

    function gitOperationNote() {
        const kind = state.gitReview.operation;
        const left = gitChangeGroups().conflicts.length;
        if (!kind && !state.gitBranch && state.gitLog.length) {
            return {
                id: 'detached', tone: 'info', text: tr('codeStudio.gitDetachedNote', 'No branch is checked out'), detail: tr('codeStudio.gitDetachedHint', 'New commits belong to no branch and are easily lost. Create one to keep them.'),
                actions: [{ id: 'branch', icon: 'branch-new', label: tr('codeStudio.gitCreateBranchShort', 'Create branch'), write: true, run: () => createGitBranch() }]
            };
        }
        if (!kind) return null;
        const texts = gitOperationTexts(kind);
        const detail = left === 1 ? tr('codeStudio.gitOneConflict', 'One file still has a conflict.') : left ? tr('codeStudio.gitManyConflicts', '{{count}} files still have conflicts.', { count: left })
            : tr('codeStudio.gitNoConflict', 'There are no conflicts left.');
        return { id: 'operation', icon: 'merge', tone: left ? 'warning' : 'info', text: texts.waits, detail, actions: [{ id: 'abort', icon: 'close', label: texts.abort, write: true, run: () => abortGitOperation() }] };
    }

    async function abortGitOperation() {
        const target = state;
        const review = target.gitReview;
        const kind = review.operation;
        if (!kind || gitBlockedReason()) return false;
        const texts = gitOperationTexts(kind);
        const confirmed = await confirmValue(texts.ask, { confirmLabel: texts.abort, confirmIcon: 'close' });
        if (!confirmed || !gitOwnerLive(target, review) || review.operation !== kind) return false;
        return runWithInstance(target, () => gitMutation(texts.abort, () => gitCommand([kind, '--abort']), null, { files: true }));
    }

    async function continueGitRebase() {
        if (gitNeedsSave(null, continueGitRebase)) return false;
        const target = state;
        const review = target.gitReview;
        let conflicts = false;
        // Git would open an editor for the message. "true" takes it as it is.
        const done = await gitMutation(tr('codeStudio.gitContinueRebase', 'Continue rebase'), async () => { conflicts = await gitOperationStep(['-c', 'core.editor=true', 'rebase', '--continue']); }, null, { files: true });
        if (done && conflicts && gitOwnerLive(target, review)) runWithInstance(target, () => showGitNote({ tone: 'warning', text: tr('codeStudio.gitNextConflict', 'The next commit has conflicts too') }));
        return done;
    }

    // Runs a command that may stop because of conflicts. That is no error: resolves with true, and the lists show the files.
    async function gitOperationStep(args) {
        try {
            await gitCommand(args);
            return false;
        } catch (err) {
            if (/^CONFLICT |could not apply|Automatic merge failed/m.test(String(err && err.message))) return true;
            throw err;
        }
    }

    // The state of source control: which repository is shown, what Git says about it, and the one way to change something.
    //
    // state.gitReview belongs to one repository of one workspace. Whoever waits for an answer keeps it and asks gitOwnerLive()
    // afterwards, so a late answer never lands in another repository. state.gitRepository is the path below the workspace
    // root, '' for the root itself; api.js adds it to every request.

    const GIT_MODEL = window.CodeStudioGitModel;
    const GIT_REPOSITORIES_AGE = 60000;  // the list is read again when the view is opened after that time
    const GIT_COUNTED_NEW_FILES = 10;    // for so many new files the lines are counted; each costs a request

    // found: the repositories of the workspace, shared by the reviews of all of them.
    function newGitReview(found) {
        return {
            tracking: null, remote: '', busy: '', syncing: '', error: '', missing: false, files: new Map(), filter: '', filterOpen: false,
            numbers: { staged: new Map(), changes: new Map() }, loaded: false, operation: '', prepared: '', note: null,
            read: 0, moves: [], moving: null, // paths on their way into or out of the index, see moveGitPaths()
            stashes: null, stashError: false, stashesOld: true, headFacts: null, headAsked: '', amend: null, // git-amend.js
            history: newGitHistory(), found: found || { list: [], loaded: 0, shots: new Map() }
        };
    }

    function gitOwnerLive(target, review) {
        return isLiveInstance(target) && target.gitReview === review;
    }

    // For an action of several requests: const ask = gitSteps(); await ask(() => apiClient.gitStash(...)). Each of them only
    // goes to the workspace and the repository the action began in; otherwise it ends with the error workspace_changed.
    function gitSteps() {
        const target = state;
        const review = target.gitReview;
        return async request => {
            if (!gitOwnerLive(target, review)) throw Object.assign(new Error('workspace_changed'), { code: 'workspace_changed' });
            return runWithInstance(target, request);
        };
    }

    // The window went to another workspace in the middle of an action.
    function showGitStopped(action, detail) {
        showNotice({ tone: 'warning', stays: true, text: tr('codeStudio.gitStopped', 'The workspace was changed before this was finished: {{action}}', { action }), detail });
    }

    function gitChangeGroups() { return GIT_MODEL.changeGroups(state.gitChanges); }

    // Why nothing can be changed now; '' when it can.
    function gitBlockedReason() {
        return gitLastingReason() || state.gitReview.syncing || state.gitReview.busy;
    }

    // The reason of a grey Git command: first what is missing at all, then its own.
    function gitWhy(own) {
        return () => (state.gitReview.missing ? tr('codeStudio.gitMissing', 'Git is not installed here')
            : state.gitIsRepo === false ? tr('codeStudio.gitNone', 'This folder has no repository yet') : own ? own() : '');
    }

    // Without the moment in which a change runs.
    function gitLastingReason() {
        const review = state.gitReview;
        if (!canWrite()) return tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        return review.error && state.gitIsRepo ? tr('codeStudio.gitOutdated', 'This list is not up to date. Try again first.') : '';
    }

    /* ---- Reading ---- */

    function scheduleGitRefresh() {
        const instance = state;
        clearTimeout(instance.gitRefreshTimer);
        instance.gitRefreshTimer = setTimeout(bindInstance(instance, () => {
            instance.gitRefreshTimer = null;
            refreshGitStatus();
        }), 200);
    }

    // owner: the review whose own change is running. Everybody else waits until it is done, which refreshes anyway.
    async function refreshGitStatus(owner) {
        const target = state;
        if (!isLiveInstance(target) || (target.gitReview.busy && target.gitReview !== owner)) return;
        const { workspaceId } = target;
        const request = target.gitRequest = Symbol();
        const current = () => isLiveInstance(target) && target.workspaceId === workspaceId && target.gitRequest === request;
        const available = workspaceHas('git', target);
        let result = null;
        let error = null;
        let operation = null;
        if (available) {
            try {
                if (!target.gitReview.found.loaded) await loadGitRepositories(target);
                if (!current()) return;
                result = await runAsyncStep(target, () => apiClient.gitStatus(target.gitRepository));
                if (current()) operation = await runAsyncStep(target, () => readGitOperation(target, result));
            } catch (err) {
                error = err;
            }
            if (current() && target.gitRepository && GIT_MODEL.errorCode(error) === 'git_not_repository') {
                // Its folder is gone: the list is read again, and another one shown.
                const before = target.gitRepository;
                await runAsyncStep(target, () => loadGitRepositories(target)).catch(() => {});
                if (current() && target.gitRepository !== before) {
                    runWithInstance(target, renderGitHistory);
                    return runAsyncStep(target, refreshGitStatus);
                }
            }
        }
        if (!current()) return;
        runWithInstance(target, () => {
            showGitStatus(result, error, operation);
            if (!state.gitIsRepo || state.gitReview.error) return;
            refreshGitDetails();
            refreshGitHistory();
            refreshGitReviews();
            state.openTabs.forEach(tab => { if (tab.blameOn && !tab.modified) refreshGitBlame(tab); });
        });
    }

    function showGitStatus(result, error, operation) {
        const review = state.gitReview;
        const code = GIT_MODEL.errorCode(error);
        review.read = Date.now();
        review.missing = code === 'git_not_installed';
        if (error || (result && result.status_failed)) {
            // What was known stays on screen, marked as old, and nothing can be done with it.
            review.error = error && !review.missing ? gitErrorMessage(error) : tr('codeStudio.gitFailedHint', 'Try again. If it stays like this, "git status" in the terminal shows the reason.');
        } else {
            review.error = '';
            state.gitIsRepo = result ? result.is_repo !== false : null;
            state.gitBranch = result && result.branch || '';
            state.gitChanges = GIT_MODEL.moveChanges(result && Array.isArray(result.changes) ? result.changes : [], review.moves);
            state.gitLog = result && Array.isArray(result.log) ? result.log : [];
            review.tracking = result && result.tracking || null;
            takeGitOperation(operation);
        }
        refreshGitMarkers();
        renderGitPanel();
        refreshHeads();
        renderStatus();
        emit('git-status', { isRepo: state.gitIsRepo, repository: state.gitRepository, branch: state.gitBranch, changes: state.gitChanges, tracking: review.tracking });
    }

    // What only the open view needs: numbers for each file, and the stashes.
    function refreshGitDetails() {
        if (!gitViewIsVisible() || !state.gitIsRepo) return;
        refreshGitNumbers();
        refreshGitStashes();
    }

    // The status names the files, the patches tell how many lines. The old numbers stay until the new ones are there.
    async function refreshGitNumbers() {
        const target = state;
        const review = target.gitReview;
        const request = review.numbersRequest = Symbol();
        const current = () => gitOwnerLive(target, review) && review.numbersRequest === request;
        const groups = gitChangeGroups();
        const read = async (list, staged) => {
            const tracked = list.filter(change => !GIT_MODEL.isUntracked(change));
            if (!tracked.length) return new Map();
            const patch = await runAsyncStep(target, () => apiClient.gitDiff('', staged, false, target.gitRepository));
            return GIT_MODEL.patchNumbers(patch.diff, patch.truncated);
        };
        try {
            const [staged, changes] = await Promise.all([read(groups.staged, true), read(groups.changes, false)]);
            if (!current()) return;
            const fresh = groups.changes.filter(change => GIT_MODEL.isUntracked(change) && !change.path.endsWith('/'));
            fresh.forEach(change => { if (review.numbers.changes.has(change.path)) changes.set(change.path, review.numbers.changes.get(change.path)); });
            review.numbers = { staged, changes };
            runWithInstance(target, renderGitLists);
            if (fresh.length > GIT_COUNTED_NEW_FILES) return;
            for (const change of fresh) {
                const patch = await runAsyncStep(target, () => apiClient.gitDiff(change.path, false, true, target.gitRepository));
                if (!current()) return;
                const [numbers] = GIT_MODEL.patchNumbers(patch.diff, patch.truncated).values();
                if (numbers) changes.set(change.path, { ...numbers, binary: numbers.binary || !!patch.binary });
            }
            if (fresh.length) runWithInstance(target, renderGitLists);
        } catch (_) {
            // Without numbers the list is as useful as before.
        }
    }

    /* ---- Several repositories ---- */

    async function loadGitRepositories(target) {
        const { found } = target.gitReview;
        try {
            const list = GIT_MODEL.normalizeRepositories(await apiClient.gitRepositories());
            if (!isLiveInstance(target) || target.gitReview.found !== found) return;
            found.list = list;
        } catch (err) {
            // Without the list the root is tried; its answer says what is wrong.
            if (GIT_MODEL.errorCode(err) === 'git_not_installed') throw err;
        }
        found.loaded = Date.now();
        runWithInstance(target, () => {
            const chosen = GIT_MODEL.chooseRepository(found.list, state.gitRepository, gitActivePath());
            if (chosen !== state.gitRepository) switchGitRepository(chosen);
        });
    }

    function gitActivePath() {
        const tab = activeTab();
        return tab && !isVirtualTab(tab) ? tab.path : '';
    }

    // Shows another repository. What is known of it stands there at once and is read again; the message that was typed for
    // the one before waits there.
    function switchGitRepository(path) {
        const { found } = state.gitReview;
        found.shots.set(state.gitRepository, {
            review: state.gitReview, isRepo: state.gitIsRepo, branch: state.gitBranch, changes: state.gitChanges, log: state.gitLog, message: state.gitCommitMessage || ''
        });
        const shot = found.shots.get(path);
        state.gitRepository = path;
        state.gitReview = shot ? shot.review : newGitReview(found);
        state.gitIsRepo = shot ? shot.isRepo : null;
        state.gitBranch = shot ? shot.branch : '';
        state.gitChanges = shot ? shot.changes : [];
        state.gitLog = shot ? shot.log : [];
        state.gitCommitMessage = shot ? shot.message : '';
        state.gitIdentityPrompt = false;
    }

    function selectGitRepository(path) {
        const review = state.gitReview;
        if (path === state.gitRepository || review.busy || review.syncing || review.moving || !review.found.list.some(item => item.path === path)) return false;
        switchGitRepository(path);
        refreshGitMarkers();
        renderGitPanel();
        renderGitHistory();
        refreshHeads();
        renderStatus();
        refreshGitStatus();
        return true;
    }

    // For the button of a notice that is still there after another repository was chosen.
    function withGitRepository(path, fn) {
        return state.gitRepository === path || selectGitRepository(path) ? fn() : undefined;
    }

    // The repository of a file: the one that Git commands for this file mean.
    function gitRepositoryFor(path) {
        const own = GIT_MODEL.repositoryOf(path, state.gitReview.found.list);
        return own ? own.path : state.gitRepository;
    }

    // The panel follows the active file. A file outside of all repositories changes nothing.
    function followGitRepository() {
        const path = gitActivePath();
        if (path && state.gitReview.found.list.length > 1) selectGitRepository(gitRepositoryFor(path));
    }

    on('file-open', followGitRepository);
    on('editor-focus', followGitRepository);

    /* ---- Changing ---- */

    // Runs one change after the other and brings everything up to date afterwards. Resolves with true when it worked.
    //   files: the change writes files, so tree and tabs are read again
    //   step: it is part of a longer action that has announced itself in review.syncing
    async function gitMutation(label, execute, success, { files, step } = {}) {
        const target = state;
        const review = target.gitReview;
        if (!canWrite(target) || review.busy || (review.syncing && !step)) return false;
        review.busy = label + '…';
        review.note = null;
        target.gitRequest = Symbol();
        clearTimeout(target.gitRefreshTimer);
        renderGitNotes();
        updateGitControls();
        try {
            const result = await execute();
            if (!gitOwnerLive(target, review)) return false;
            if (success) runWithInstance(target, () => success(result));
            return true;
        } catch (err) {
            if (gitOwnerLive(target, review)) runWithInstance(target, () => showGitError(err));
            else if (err.code === 'workspace_changed' && isLiveInstance(target)) runWithInstance(target, () => showGitStopped(label));
            return false;
        } finally {
            // Until the new index arrives, a second click could act on the previous list (for example, commit after unstaging
            // a file).
            if (gitOwnerLive(target, review)) {
                refreshOtherWindows(target, files);
                try {
                    review.stashesOld = review.historyOld = true;
                    if (files) runWithInstance(target, () => {
                        refreshGitWorkspaceView();
                        lspNotifyBranchSwitch();
                    });
                    await runAsyncStep(target, () => refreshGitStatus(review));
                } finally {
                    if (gitOwnerLive(target, review)) {
                        review.busy = '';
                        runWithInstance(target, () => {
                            updateGitControls();
                            followGitRepository();
                        });
                    }
                }
            }
        }
    }

    // The other windows on this workspace show the same repository.
    function refreshOtherWindows(target, files) {
        instances.forEach(instance => {
            if (instance === target || instance.workspaceId !== target.workspaceId) return;
            runWithInstance(instance, () => {
                if (files) refreshGitWorkspaceView();
                scheduleGitRefresh();
            });
        });
    }

    // Who stages file after file, or stages and commits, is faster than Git. The next step waits for the list instead of
    // being lost, and then goes by the new list.
    async function gitWhenFree(run) {
        const target = state;
        const review = target.gitReview;
        while (review.moving) await review.moving;
        return gitOwnerLive(target, review) ? runWithInstance(target, run) : false;
    }

    // Git works with the files on disk. True when open edits would be left out or overwritten; then a note offers to save
    // them and to go on with again(). paths: only these files count, without it all of the repository.
    function gitNeedsSave(paths, again) {
        const named = paths && new Set(paths.map(path => GIT_MODEL.workspacePath(state.gitRepository, path)));
        const dirty = state.openTabs.filter(tab => !isVirtualTab(tab) && tabHasLocalState(tab)
            && (named ? named.has(tab.path) : gitRepositoryFor(tab.path) === state.gitRepository));
        if (!dirty.length) return false;
        const target = state;
        const review = state.gitReview;
        showGitNote({
            tone: 'warning', text: tr('codeStudio.gitUnsaved', 'Not saved yet: {{names}}', { names: fileNames(dirty) }),
            detail: tr('codeStudio.gitUnsavedHint', 'Git only sees what is saved.'),
            actions: [{
                id: 'save', label: again ? tr('codeStudio.gitSaveAndGo', 'Save and continue') : tr('codeStudio.saveAll', 'Save All'),
                run: async () => { if (await saveAllFiles() && again && gitOwnerLive(target, review)) runWithInstance(target, again); }
            }]
        });
        return true;
    }

    // Files on disk are others now: the tree and the tabs without local edits are read again. reloadCleanTabFromDisk skips
    // pending saves, edits and virtual tabs.
    async function refreshGitWorkspaceView() {
        const target = state;
        target.openTabs.forEach(tab => { reloadCleanTabFromDisk(target, tab); });
        await runAsyncStep(target, () => refreshFiles(target.currentPath));
    }

    /* ---- Errors in plain words ---- */

    function gitErrorMessage(err) {
        switch (GIT_MODEL.errorCode(err)) {
        case 'git_target_changed': return tr('codeStudio.gitTargetChanged', 'The branch or stash changed. Check the refreshed list.');
        case 'git_diff_changed': return tr('codeStudio.gitDiffChanged', 'The diff changed. Review it again.');
        case 'git_dirty': return tr('codeStudio.gitDirty', 'Commit or stash your changes first.');
        case 'git_auth_failed': return tr('codeStudio.gitAuthFailed', 'Check the Git credentials in this workspace.');
        case 'git_diverged': return tr('codeStudio.gitDiverged', 'Fast-forward unavailable. Fetch and check both branches.');
        case 'git_sync_failed': return tr('codeStudio.gitSyncFailed', 'Check the remote and network in this workspace.');
        case 'git_locked': return tr('codeStudio.gitLocked', 'Another Git command is still running. Try again in a moment.');
        case 'git_timeout': return tr('codeStudio.gitTimeout', 'Git took too long to answer. Try again.');
        case 'git_permission_denied': return tr('codeStudio.gitNoPermission', 'Git may not write here. Check who owns the files.');
        case 'git_disk_full': return tr('codeStudio.gitDiskFull', 'The disk is full.');
        case 'git_sign_failed': return tr('codeStudio.gitSignFailed', 'The commit could not be signed. Check the signing key.');
        case 'git_conflict_markers': return tr('codeStudio.gitMarkersLeft', 'The file still contains conflict marks.');
        case 'git_stage_missing': return tr('codeStudio.gitSideMissing', 'This side does not have the file. Keep the other one or delete the file.');
        case 'git_not_conflicted': return tr('codeStudio.gitNotConflicted', 'This conflict is already resolved.');
        case 'git_head_changed': return tr('codeStudio.gitHeadChanged', 'The last commit is another one now. Nothing was changed.');
        case 'git_commit_published': return tr('codeStudio.gitPublishedRefused', 'This commit is already on a server. Make a new commit instead.');
        case 'git_operation_running': return tr('codeStudio.gitOperationFirst', 'Finish or abort what is running first.');
        case 'git_merge_commit': return tr('codeStudio.gitUndoMerge', 'A merge cannot be undone here');
        case 'git_detached_head': return tr('codeStudio.gitUndoDetached', 'Switch to a branch first');
        case 'git_workspace_subfolder': return tr('codeStudio.gitSubfolder', 'This folder is only a part of the repository. Open the whole repository to do this.');
        case 'git_invalid_ref':
        case 'git_ref_not_found': return tr('codeStudio.gitRefGone', 'This commit does not exist here.');
        case 'git_remote_name_invalid': return tr('codeStudio.gitRemoteNameInvalid', 'A remote cannot have this name. Use letters, numbers and dashes.');
        case 'git_remote_url_invalid': return tr('codeStudio.gitRemoteUrlInvalid', 'Use an address with https or ssh, or user@host:path.');
        case 'git_remote_url_password': return tr('codeStudio.gitRemoteUrlPassword', 'Leave the password or token out of the address. Sign in once in the terminal instead.');
        case 'git_remote_exists': return tr('codeStudio.gitRemoteExists', 'There is already a remote with this name.');
        case 'git_remote_not_found': return tr('codeStudio.gitRemoteGone', 'This remote does not exist any more.');
        case 'git_tag_name_invalid': return tr('codeStudio.gitTagNameInvalid', 'A tag cannot have this name. Use letters, numbers, dots and dashes.');
        case 'git_tag_exists': return tr('codeStudio.gitTagExists', 'There is already a tag with this name.');
        case 'git_tag_not_found': return tr('codeStudio.gitTagGone', 'This tag does not exist any more.');
        case 'git_remote_tag_exists': return tr('codeStudio.gitRemoteTagExists', 'The server already has another tag with this name.');
        default: return String(err && err.message || err || '').trim();
        }
    }

    // The state of source control: which repository is shown, what Git says about it, and the one way to change something.
    //
    // state.gitReview belongs to one repository of one workspace. Whoever waits for an answer keeps it and asks gitOwnerLive()
    // afterwards (see place.js), so a late answer never lands in another repository. state.gitRepository is the path below the workspace
    // root, '' for the root itself; api.js adds it to every request.
    //
    // review.shut: Git shows nothing of this repository: 'programs' has to be allowed first (git-programs.js), 'bare' has no files
    // of its own, those of 'elsewhere' lie in another folder. review.error says so in words. Nothing is listed then, because an
    // empty list would read as "no changes".

    const GIT_MODEL = window.CodeStudioGitModel;
    const GIT_REPOSITORIES_AGE = 60000;  // the list is read again when the view is opened after that time
    const GIT_LIST_REST = 5000;          // after a look that has failed
    const GIT_ACTED_STAYS = 14000;       // so long the view stays with what was done, as long as a notice with buttons
    const GIT_COUNTED_NEW_FILES = 10;    // for so many new files the lines are counted; each costs a request
    const GIT_SHUT = { git_bare_repository: 'bare', git_files_elsewhere: 'elsewhere' };

    // found: the repositories of the workspace, shared by the reviews of all of them.
    function newGitReview(found) {
        return {
            tracking: null, remote: '', busy: '', syncing: '', error: '', missing: false, shut: '', files: new Map(), filter: '', filterOpen: false,
            numbers: { staged: new Map(), changes: new Map() }, loaded: false, note: null,
            operation: '', running: null, course: null, courses: [], prepared: '', // git-operations.js
            read: 0, missed: false, // somebody wanted a look while a change was running
            moves: [], moving: null, // paths on their way into or out of the index, see moveGitPaths()
            questions: 0, acted: 0, aside: null, // what keeps the view here, see gitKeepsView()
            typedFor: '', laidMessage: '', // git-message.js
            stashes: null, stashError: false, stashesOld: true, headFacts: null, headAsked: '', amend: null, // git-amend.js
            programs: { list: [], id: '', count: 0, answer: '', changed: false, open: false }, // git-programs.js
            history: newGitHistory(), found: found || { list: [], loaded: 0, known: false, error: null, tried: 0, followed: '', shots: new Map() }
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
            : state.gitReview.shut ? state.gitReview.error : state.gitIsRepo === false ? gitNoneText() : own ? own() : '');
    }

    // No repository is shown. That there is none is only true when the list of them could be read.
    function gitNoneText() {
        return state.gitReview.found.error ? tr('codeStudio.gitListFailed', 'The repositories could not be looked up') : tr('codeStudio.gitNone', 'This folder has no repository yet');
    }

    // Without the moment in which a change runs.
    function gitLastingReason() {
        const review = state.gitReview;
        if (!canWrite()) return tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        return review.error && state.gitIsRepo ? tr('codeStudio.gitOutdated', 'This list is not up to date. Load it again first.') : '';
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

    function gitRefreshIsDue() { return !!state.gitRefreshTimer; }

    function dropGitRefresh(target) {
        clearTimeout(target.gitRefreshTimer);
        target.gitRefreshTimer = null;
    }

    on('files-changed', scheduleGitRefresh);

    // owner: the review whose own change is running, for the look at its end. Everybody else waits for that one, and a wish
    // that comes while it is being read gets another one: Git may have looked at that file already.
    async function refreshGitStatus(owner) {
        const target = state;
        if (!isLiveInstance(target)) return;
        if (target.gitReview.busy && target.gitReview !== owner) {
            target.gitReview.missed = true;
            return;
        }
        const { workspaceId } = target;
        dropGitRefresh(target); // Whoever wanted a look gets this one.
        const request = target.gitRequest = Symbol();
        const current = () => isLiveInstance(target) && target.workspaceId === workspaceId && target.gitRequest === request;
        const available = workspaceHas('git', target);
        let result = null;
        let error = null;
        let operation = null;
        if (available) {
            try {
                if (gitListIsDue(target.gitReview.found)) await loadGitRepositories(target);
                if (!current()) return;
                result = await runAsyncStep(target, () => apiClient.gitStatus(target.gitRepository));
                if (current()) operation = await runAsyncStep(target, () => readGitOperation(target, result));
            } catch (err) {
                error = err;
            }
            if (current() && target.gitRepository && GIT_MODEL.errorCode(error) === 'git_not_repository') {
                // Its folder is gone: the list is read again, and another one shown.
                const before = target.gitRepository;
                target.gitReview.found.known = false;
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
        });
    }

    function showGitStatus(result, error, operation) {
        const review = state.gitReview;
        const code = GIT_MODEL.errorCode(error);
        review.read = Date.now();
        review.missing = code === 'git_not_installed';
        const blocked = !!result && !!result.programs_blocked;
        if (GIT_SHUT[code] || (!error && result)) takeGitPrograms(result || {});
        // Without a list, because the settings have just changed, there is nothing to allow: then the look has failed.
        review.shut = GIT_SHUT[code] || (blocked && review.programs.count ? 'programs' : '');
        if (review.shut) {
            review.error = errorText(error || { code: 'git_programs_blocked' });
            review.tracking = null;
            Object.assign(state, { gitIsRepo: null, gitBranch: '', gitChanges: [], gitLog: [] });
            takeGitOperation(null);
        } else if (error || (result && result.status_failed)) {
            // What was known stays on screen, marked as old, and nothing can be done with it.
            review.error = error && !review.missing ? errorText(error) : blocked ? errorText({ code: 'git_programs_blocked' }) : tr('codeStudio.gitFailedHint', 'Try again. If it stays like this, "git status" in the terminal shows the reason.');
        } else {
            review.error = '';
            state.gitIsRepo = result ? result.is_repo !== false : null;
            state.gitBranch = result && result.branch || '';
            state.gitChanges = GIT_MODEL.moveChanges(result && Array.isArray(result.changes) ? result.changes : [], review.moves);
            state.gitLog = result && Array.isArray(result.log) ? result.log : [];
            review.tracking = result && result.tracking || null;
            takeGitOperation(operation);
            const { note } = review;
            if (review.busy && note) note.branch = state.gitBranch; // The change itself has switched.
            else if (note && note.branch !== state.gitBranch) review.note = null;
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

    // found.known: a list was read, and one of it was chosen. found.error: the last look has failed. What was known stays then,
    // the root is tried without a list, and every refresh looks again.
    async function loadGitRepositories(target) {
        const { found } = target.gitReview;
        found.tried = Date.now();
        const before = found.list;
        try {
            const list = GIT_MODEL.normalizeRepositories(await runWithInstance(target, () => apiClient.gitRepositories()));
            if (!isLiveInstance(target) || target.gitReview.found !== found) return;
            Object.assign(found, { list, loaded: Date.now(), error: null });
        } catch (err) {
            if (GIT_MODEL.errorCode(err) === 'git_not_installed') throw err;
            if (isLiveInstance(target) && target.gitReview.found === found) found.error = err;
            return;
        }
        runWithInstance(target, () => {
            // The file in front decides once, and again when its own repository is new. Else the view stays where it is.
            const late = found.known ? lateGitRepository(before) : null;
            const chosen = late ? late.path : GIT_MODEL.chooseRepository(found.list, state.gitRepository, found.known ? '' : gitActivePath());
            found.known = found.list.length > 0;
            if (chosen === state.gitRepository) return;
            switchGitRepository(chosen);
            renderGitHistory();
        });
    }

    function gitListIsDue(found) { return !found.loaded && Date.now() - found.tried > GIT_LIST_REST; }

    // Something can have made or removed a repository: a program that has ended, a new project, a listing that has another .git
    // than before (tree-folders.js). Nobody looks for them otherwise, and "no repository yet" would stay on screen.
    function lookForGitRepositories(instance = state) {
        const { found } = instance.gitReview;
        found.loaded = found.tried = 0;
        runWithInstance(instance, scheduleGitRefresh);
    }

    // For a program in a terminal as well, as far as its end is known. Runs of the workspace come into each of its windows.
    on('run-exit', () => lookForGitRepositories());

    // path: a folder that was read, there: whether it has a .git. Without a list there is nothing to compare: it is read anyway.
    function gitIsNews(instance, path, there) {
        const { found } = instance.gitReview;
        return found.loaded > 0 && there !== found.list.some(repository => GIT_MODEL.workspacePath(repository.path, '') === path);
    }

    function gitActivePath() {
        const tab = activeTab();
        return tab && !isVirtualTab(tab) ? tab.path : '';
    }

    // Shows another repository. What is known of it stands there at once and is read again; the message that was typed for
    // the one before waits there.
    function switchGitRepository(path) {
        const { found } = state.gitReview;
        cancelQuestions(state, state.gitReview);
        leaveCommitDraft();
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
        if (!state.gitCommitMessage) takeCommitDraft(state);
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
        if (state.gitRepository === path || selectGitRepository(path)) return fn();
        flashStatus(gitBlockedReason() || tr('codeStudio.placeRepository', 'Another repository is shown now.'), 5000);
        return undefined;
    }

    // The repository of a file: the one that Git commands for this file mean.
    function gitRepositoryFor(path) {
        const own = GIT_MODEL.repositoryOf(path, state.gitReview.found.list);
        return own ? own.path : state.gitRepository;
    }

    // The panel follows the file that the user opens or turns to, never the end of an action: what somebody has begun in a
    // repository, what waits there and what was done there a moment ago stays in sight. A file outside of all repositories
    // changes nothing, and neither does a click into the text that was in front already.
    function followGitRepository() {
        const path = gitActivePath();
        const { found } = state.gitReview;
        if (!path || path === found.followed || gitKeepsView()) return;
        found.followed = path;
        if (found.list.length > 1) selectGitRepository(gitRepositoryFor(path));
    }

    function gitKeepsView() {
        const { busy, syncing, moving, questions, aside, operation, course, amend, acted } = state.gitReview;
        return !!(busy || syncing || moving || questions || aside || operation || amend || state.gitIdentityPrompt || (course && course.rest.length)) || Date.now() - acted < GIT_ACTED_STAYS;
    }

    // The file of a new project is opened before anybody knows that there is a repository. -> that one, or null
    function lateGitRepository(before) {
        const path = gitActivePath();
        const { found } = state.gitReview;
        const own = path && path === found.followed && !gitKeepsView() ? GIT_MODEL.repositoryOf(path, found.list) : null;
        return own && !before.some(({ path: known }) => known === own.path) ? own : null;
    }

    on('file-open', followGitRepository);
    on('editor-focus', followGitRepository);

    /* ---- Changing ---- */

    // Runs one change after the other and brings everything up to date afterwards. Resolves with true when it worked.
    //   files: the change writes files, so tree and tabs are read again
    //   step: it is part of a longer action that has announced itself in review.syncing
    //   place: what the user has agreed to, from gitPlace(). The request names it too, and the server may refuse
    //   landed: what became of it when its answer was lost, see git-lost.js
    //   moved: its own words for that refusal, instead of tellGitMoved()
    //   again: the same action once more, for the message about what was in its way
    //   asIs: the same, but files with the marks of a conflict are taken as they are
    //   givesUp: it ends an operation that waits
    //   stashes: it puts the changes aside itself
    async function gitMutation(label, execute, success, { files, step, place = null, landed = null, ...ways } = {}) {
        const target = state;
        const { gitReview: review, workspaceId } = target;
        if (!canWrite(target) || review.busy || (review.syncing && !step)) return false;
        const before = placeOf(target, ['branch', 'commit']);
        review.busy = label + '…';
        review.note = null;
        target.gitRequest = Symbol();
        dropGitRefresh(target);
        renderGitNotes();
        updateGitControls();
        const live = () => gitOwnerLive(target, review);
        let read = false; // the state after the change
        let tell = null;  // what can only be said when that is known
        try {
            let result;
            try {
                result = await execute();
            } catch (err) {
                if (!live() || !LOST.isLost(err)) throw err;
                const found = err.looked || await lookAfterLostAnswer(target, review, landed && (() => landed(before)));
                if (!live()) throw workspaceChangedError(false);
                read = true;
                if (!found.answer) {
                    runWithInstance(target, () => showGitLost(label, err, { ...found, again: ways.again }));
                    return false;
                }
                result = found.answer;
            }
            if (!live()) return false;
            if (success) runWithInstance(target, () => success(result));
            return true;
        } catch (err) {
            const moved = ['git_branch_changed', 'git_head_changed'].includes(GIT_MODEL.errorCode(err));
            if (live() && moved) tell = () => (ways.moved || tellGitMoved)(place || { ...before, root: state.gitRepository }, ways.again, err);
            else if (live()) runWithInstance(target, () => showGitError(err, ways));
            else if (err.code === 'workspace_changed' && isLiveInstance(target)) runWithInstance(target, () => showGitStopped(label));
            return false;
        } finally {
            // The other windows on this workspace show the same repository, also when this one has left it meanwhile.
            if (files) filesChangedOnDisk(null, { head: true, workspaceId });
            else windowsOnWorkspace(workspaceId).filter(instance => instance !== target).forEach(instance => runWithInstance(instance, scheduleGitRefresh));
            // Until the new index arrives, a second click could act on the previous list (for example, commit after unstaging
            // a file).
            if (live()) {
                try {
                    review.stashesOld = review.historyOld = true;
                    review.missed = false;
                    if (!read) await runAsyncStep(target, () => refreshGitStatus(review));
                } finally {
                    if (live()) {
                        review.busy = '';
                        review.acted = Date.now();
                        runWithInstance(target, () => {
                            updateGitControls();
                            if (tell) tell();
                            if (review.missed) refreshGitStatus();
                        });
                    }
                }
            }
        }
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

    // A question about a repository belongs to what it names: the branch that is checked out, its last commit, the repository and
    // the workspace. When one of them is another one by the time of the answer, nothing happens and the user reads why.
    //
    //   const place = gitPlace();                          before anything is waited for. parts: what counts besides the
    //                                                      repository, 'branch' and 'commit' without it
    //   if (!await askForGit(place, () => confirmValue(…), { again })) return;
    //       The answer, or false when it is a no or counts no longer. again() asks the same anew, about what is there now.
    //       within: the question is a step of an action that has announced itself in review.syncing
    //   gitMutation(…, { place, again })                   the server looks once more, at the moment it begins. When it refuses,
    //                                                      the message is the same one: tellGitMoved()

    const GIT_ONLY_REPOSITORY = [];

    function gitPlace(parts = ['branch', 'commit']) {
        return { ...placeOf(state, ['repository', ...parts]), root: state.gitRepository };
    }

    async function askForGit(place, ask, { again, within = false } = {}) {
        const { window: target, repository: review } = place;
        const here = () => {
            if (stillAt(target, place)) return true;
            if (isLiveInstance(target)) runWithInstance(target, () => tellGitMoved(place, again));
            return false;
        };
        if (!here()) return false;
        const others = new Set(target.questions);
        review.questions += 1; // The view stays with it, see followGitRepository().
        let answer;
        try {
            const asked = runWithInstance(target, ask);
            target.questions.forEach(cancel => { if (!others.has(cancel)) cancel.about = review; });
            answer = await asked;
        } finally {
            review.questions -= 1;
        }
        if (!answer || answer === 'cancel' || !here()) return false;
        const reason = within ? '' : runWithInstance(target, gitBlockedReason);
        if (reason) runWithInstance(target, () => sayNothingChanged(reason, again));
        return reason ? false : answer;
    }

    // Files belong to the question as well. Reads the status once more and says whether each of them still has the change that
    // was named, for what cannot simply be done again. When it has not, nothing happens and the user reads why.
    async function gitChangesStay(place, changes, again) {
        const { window: target, repository: review } = place;
        let now;
        try {
            now = await requestsOf(target)(() => apiClient.gitStatus(target.gitRepository));
        } catch (err) {
            if (gitOwnerLive(target, review)) runWithInstance(target, () => sayNothingChanged(errorText(err), () => again(changes)));
            return false;
        }
        if (!gitOwnerLive(target, review)) return false;
        const look = change => [change.path, change.index, change.worktree].join('\n');
        const there = new Set((now.changes || []).map(change => look(GIT_MODEL.normalizeChange(change))));
        const still = changes.filter(change => there.has(look(change)));
        const moved = (now.branch || '') !== place.branch;
        if (!moved && still.length === changes.length) return true;
        runWithInstance(target, () => {
            showGitStatus(now, null, review.running);
            if (moved) tellGitMoved(place, null);
            else sayNothingChanged(tr('codeStudio.gitListMoved', 'The list of changes is another one now than at the time of the question.'), still.length ? () => again(still) : null);
        });
        return false;
    }

    // For a button that takes something back, or does it once more, and that may be pressed much later. place: where it was done.
    function whileGitStays(place, run) {
        return () => withGitRepository(place.root, () => (stillAt(state, place) ? run() : tellGitMoved(place, null)));
    }

    // What is checked out, by the name of the branch or the short number of the commit.
    function gitPlaceName({ branch, commit }) { return branch || (commit || '').slice(0, 7); }

    // err: how the server has refused it. The window has looked again since, but it can still show what it showed before.
    function tellGitMoved(place, again, err = null, title = '') {
        const now = placeNow(place.window);
        const names = { branch: gitPlaceName(now), asked: gitPlaceName(place) };
        const moved = PLACE.movedOn(place, now);
        const text = {
            window: '', workspace: tr('codeStudio.placeWorkspace', 'Another workspace is open now.'),
            repository: tr('codeStudio.placeRepository', 'Another repository is shown now.'),
            branch: names.branch ? tr('codeStudio.placeBranch', '{{branch}} is checked out now, and this was about {{asked}}.', names) : tr('codeStudio.placeNoBranch', 'This was about {{asked}}, which is no longer checked out.', names),
            commit: tr('codeStudio.placeCommit', 'There are other commits on {{branch}} now than at the time of the question.', names)
        }[moved] || (err ? errorText(err) : '');
        sayNothingChanged(text, again && moved !== 'workspace' ? () => withGitRepository(place.root, again) : null, title);
    }

    function sayNothingChanged(detail, again, title = '') {
        showNotice({
            tone: 'warning', stays: true, text: title || tr('codeStudio.nothingChanged', 'Nothing was changed'), detail,
            actions: again ? [{ id: 'ask-again', icon: 'refresh', label: tr('codeStudio.askAgain', 'Ask again'), run: again }] : []
        });
    }

    // Beginning a merge, a rebase, a cherry-pick or a revert, and what is said when it is over. Nothing begins before the page
    // has said in a sentence what will happen, and with which commits.
    //
    //   joinGitBranch(kind, ref, { name, hash })   'merge' or 'rebase' with a branch or a commit. name: how it is called here,
    //                                              hash: the commit that is meant, whatever ref stands for by now
    //   repeatGitCommits(kind, commits)            'cherry-pick' or 'revert' of commits as the history lists them, newest first
    //
    // The server does one commit in one request. Several of them, conflicts in the middle and going on: git-operations.js.

    const GIT_COMMITS_NAMED = 100; // so many commits stand in a question

    registerStudioCommands('git', [
        ['git-merge', () => tr('codeStudio.gitMergeCommand', 'Git: Merge a branch…'), { icon: 'merge', writes: true, why: gitWhy(gitStartReason), when: () => state.gitIsRepo === true && !gitStartReason(), run: () => showGitJoinMenu('merge') }],
        ['git-rebase', () => tr('codeStudio.gitRebaseCommand', 'Git: Rebase onto a branch…'), { icon: 'rebase', writes: true, why: gitWhy(gitStartReason), when: () => state.gitIsRepo === true && !gitStartReason(), run: () => showGitJoinMenu('rebase') }],
        ['git-cherry-pick', () => tr('codeStudio.gitPickCommand', 'Git: Cherry-pick the chosen commits'), {
            icon: 'cherry-pick', writes: true, why: gitWhy(gitChosenReason), when: () => state.gitIsRepo === true && !gitChosenReason(), run: () => repeatGitCommits('cherry-pick', gitChosenCommits())
        }],
        ['git-revert', () => tr('codeStudio.gitRevertCommand', 'Git: Revert the chosen commits'), {
            icon: 'revert', writes: true, why: gitWhy(gitChosenReason), when: () => state.gitIsRepo === true && !gitChosenReason(), run: () => repeatGitCommits('revert', gitChosenCommits())
        }]
    ]);

    // Why nothing can begin now, whatever is running for a moment; '' when it can.
    function gitStartReason() {
        const { operation, course } = state.gitReview;
        if (operation) return gitOperationTexts(operation).waits;
        // Those for another branch wait there.
        if (course && course.rest.length && course.branch === state.gitBranch) return tr('codeStudio.gitRestFirst', 'Some of the commits you chose are still to come.');
        return state.gitLog.length ? gitLastingReason() : tr('codeStudio.gitNoCommits', 'No commits yet');
    }

    function gitChosenReason() {
        return gitStartReason() || (gitChosenCommits().length ? '' : tr('codeStudio.gitChooseCommits', 'Choose commits in the history first.'));
    }

    // What is checked out, by its name.
    function gitHereName() { return state.gitBranch || (state.gitLog[0] ? state.gitLog[0].hash.slice(0, 7) : ''); }

    // Another program or a second click can be faster than the question. Resolves with false when nothing may begin.
    function gitMayBegin(again) {
        const reason = gitBlockedReason() || gitStartReason();
        if (reason) flashStatus(reason, 5000);
        return !reason && !gitNeedsSave(null, again);
    }

    /* ---- Merge and rebase ---- */

    // The branches that can be merged, or that the current one can be moved to.
    function gitJoinItems(kind, { local, remote }) {
        const reason = gitBlockedReason() || gitStartReason();
        const item = name => ({ label: name, disabled: !!reason, reason, run: () => joinGitBranch(kind, name) });
        const others = local.filter(name => name !== state.gitBranch);
        return [...others.map(item), others.length > 0 && remote.length > 0 && { type: 'separator' }, ...remote.map(item)].filter(Boolean);
    }

    const gitJoinWord = kind => (kind === 'merge' ? tr('codeStudio.gitMergeDo', 'Merge') : tr('codeStudio.gitRebase', 'Rebase'));

    function gitJoinLabel(kind) {
        return kind === 'merge' ? tr('codeStudio.gitMergeInto', 'Merge into {{branch}}', { branch: gitHereName() }) : tr('codeStudio.gitRebaseOnto', 'Rebase {{branch}} onto', { branch: gitHereName() });
    }

    async function showGitJoinMenu(kind) {
        const target = state;
        const review = target.gitReview;
        const anchor = gitBranchAnchor();
        let names;
        try {
            names = gitBranchNames(await requestsOf(target)(() => apiClient.gitBranch()));
        } catch (err) {
            if (gitOwnerLive(target, review)) runWithInstance(target, () => showGitError(err));
            return;
        }
        if (!gitOwnerLive(target, review)) return;
        runWithInstance(target, () => {
            const items = gitJoinItems(kind, names);
            const label = gitJoinLabel(kind);
            if (items.length) openMenu(anchor, [{ header: label }, ...items], { label, title: gitJoinWord(kind) });
            else flashStatus(tr('codeStudio.gitNoOtherBranch', 'There is no other branch.'), 5000);
        });
    }

    async function joinGitBranch(kind, ref, { name = ref, hash: wanted = '' } = {}) {
        const target = state;
        const review = target.gitReview;
        const again = () => joinGitBranch(kind, ref, { name, hash: wanted });
        if (!gitMayBegin(again)) return false;
        if (kind === 'rebase' && target.gitChanges.some(change => !GIT_MODEL.isUntracked(GIT_MODEL.normalizeChange(change)))) {
            showGitDirtyNote(again);
            return false;
        }
        // Of two questions only the one for the last click is asked.
        const asked = review.asking = Symbol();
        const live = () => gitOwnerLive(target, review) && review.asking === asked;
        const ask = requestsOf(target);
        const place = gitPlace(); // What is compared here is what the question is about.
        const head = place.commit;
        flashStatus(tr('codeStudio.gitComparing', 'Comparing with {{name}}…', { name }), 8000);
        let found = null;
        let page = null;
        try {
            ({ target: found } = await ask(() => apiClient.gitOperation(ref)));
            // Without the list the question names the number alone.
            if (live() && found.behind) page = await ask(() => apiClient.gitGraph({ limit: GIT_HISTORY_MOST })).catch(() => null);
        } catch (err) {
            if (live()) runWithInstance(target, () => {
                flashStatus('');
                showGitError(err);
            });
            return false;
        }
        if (!live()) return false;
        runWithInstance(target, () => flashStatus(''));
        const { ahead, behind, hash } = found;
        // The branch has moved on since the list was read, or its name means something else.
        if (wanted && hash !== wanted) return runWithInstance(target, () => joinGitBranch(kind, wanted, { name: wanted.slice(0, 7), hash: wanted }));
        const [from, to, count] = kind === 'rebase' && ahead ? [hash, head, ahead] : [head, hash, behind];
        const commits = page && OPERATION.commitsBetween(page.commits, from, to, count);
        if (!behind) {
            runWithInstance(target, () => showGitNothing(kind, name));
            return false;
        }
        const values = { name, branch: runWithInstance(target, gitHereName) };
        const forced = kind === 'rebase' && ahead > 0 && found.remote_contains;
        const text = kind === 'merge' ? [
            countedText('codeStudio.gitMergeBrings', ['1 commit of {{name}} comes into {{branch}}.', '', '{{count}} commits of {{name}} come into {{branch}}.'], behind, 0, values),
            ahead > 0 && tr('codeStudio.gitMergeJoins', 'A new commit joins the two.')
        ] : ahead > 0 ? [
            countedText('codeStudio.gitRebaseMakes', ['1 commit of {{branch}} is made anew on top of {{name}}.', '', '{{count}} commits of {{branch}} are made anew on top of {{name}}.'], ahead, 0, values),
            forced && tr('codeStudio.gitRebasePublished', 'Some of this is already on the server. There it stays as it was, so the next push is refused unless it is forced, and others get these commits twice.')
        ] : [countedText('codeStudio.gitRebaseForward', ['{{branch}} has no commits of its own and moves forward by 1 commit.', '', '{{branch}} has no commits of its own and moves forward by {{count}} commits.'], behind, 0, values)];
        const agreed = await askForGit(place, () => askGitCommits({
            title: kind === 'merge' ? tr('codeStudio.gitMergeTitle', 'Merge {{name}} into {{branch}}?', values) : tr('codeStudio.gitRebaseTitle', 'Rebase {{branch}} onto {{name}}?', values),
            text, commits, choice: { kind: forced ? 'danger' : 'primary', icon: kind, label: gitJoinWord(kind) }
        }), { again });
        if (!agreed || !live()) return false;
        return runWithInstance(target, () => runGitCourse(OPERATION.newCourse({ kind, name, branch: place.branch, head }), { action: 'start', ref, hash }, { place, again }));
    }

    // Resolves with true, or with false when the answer was no.
    async function askGitCommits({ title, text, commits, choice }) {
        const named = (commits || []).slice(0, GIT_COMMITS_NAMED).map(({ hash, subject }) => [hash.slice(0, 7), subject]);
        const more = commits ? commits.length - named.length : 0;
        if (more > 0) named.push(countedText('codeStudio.gitCommitsMore', ['and 1 more commit', '', 'and {{count}} more commits'], more));
        return await askChoice({ title, message: text.filter(Boolean).join(' '), details: named, choices: [{ id: 'go', ...choice }] }) === 'go';
    }

    /* ---- Cherry-pick and revert ---- */

    async function repeatGitCommits(kind, commits) {
        const target = state;
        const review = target.gitReview;
        const again = () => repeatGitCommits(kind, commits);
        if (!commits.length || !gitMayBegin(again)) return false;
        if (commits.length > OPERATION.MOST) {
            showNotice({ tone: 'warning', text: tr('codeStudio.gitTooManyCommits', 'At most {{count}} commits in one go', { count: formatNumber(OPERATION.MOST) }) });
            return false;
        }
        // Git puts the staged files into the new commit.
        if (gitChangeGroups().staged.length) {
            showGitDirtyNote(again);
            return false;
        }
        const asked = review.asking = Symbol();
        const live = () => gitOwnerLive(target, review) && review.asking === asked;
        const place = gitPlace();
        const one = commits.length === 1;
        const rest = [];
        for (const commit of OPERATION.chainOrder(kind, commits)) {
            const parent = (commit.parents || []).length > 1 ? await runWithInstance(target, () => askGitSide(kind, commit, place, again)) : 0;
            if (parent === null || !live()) return false;
            rest.push({ hash: commit.hash, subject: commit.subject, parent });
        }
        // The question about the sides of a merge has said it all when it is the only commit.
        if (!one || !rest[0].parent) {
            const count = commits.length;
            const values = { branch: runWithInstance(target, gitHereName) };
            const pick = kind === 'cherry-pick';
            const agreed = await askForGit(place, () => askGitCommits({
                title: pick ? countedText('codeStudio.gitPickTitle', ['Cherry-pick this commit?', '', 'Cherry-pick {{count}} commits?'], count) : countedText('codeStudio.gitRevertTitle', ['Revert this commit?', '', 'Revert {{count}} commits?'], count),
                text: [pick ? countedText('codeStudio.gitPickMakes', ['Its change is made once more, as a new commit on {{branch}}.', '', 'Their changes are made once more, as new commits on {{branch}}, in this order.'], count, 0, values)
                    : countedText('codeStudio.gitRevertMakes', ['A new commit on {{branch}} takes its change back. The commit itself stays in the history.', '', 'New commits on {{branch}} take their changes back, in this order. The commits themselves stay in the history.'], count, 0, values)],
                commits: rest, choice: { kind: 'primary', icon: kind, label: pick ? tr('codeStudio.gitPick', 'Cherry-pick') : tr('codeStudio.gitRevert', 'Revert') }
            }), { again });
            if (!agreed || !live()) return false;
        }
        // They are on their way: a second click on the button for the chosen ones must not mean them again.
        if (!one && target.gitHistoryList) target.gitHistoryList.clearSelection();
        return runWithInstance(target, () => runGitCourse(OPERATION.newCourse({ kind, branch: place.branch, head: place.commit, rest }), null, { place, again }));
    }

    // A merge commit differs from each of its parents. Which of these differences is meant: the number of the parent that stays
    // as it is, or null when the question was given up.
    async function askGitSide(kind, commit, place, again) {
        const target = state;
        const review = target.gitReview;
        const pick = kind === 'cherry-pick';
        const subjects = await Promise.all(commit.parents.map(hash => gitSubjectOf(target, hash)));
        if (!gitOwnerLive(target, review)) return null;
        const answer = await askForGit(place, () => {
            const names = commit.parents.map((hash, index) => gitCommitName({ hash, subject: subjects[index] }));
            const [here, ...brought] = names;
            return askChoice({
                title: pick ? tr('codeStudio.gitPickMergeTitle', 'Cherry-pick a merge?') : tr('codeStudio.gitRevertMergeTitle', 'Revert a merge?'),
                message: pick ? tr('codeStudio.gitPickSide', '"{{name}}" has joined two lines of commits. Which of them should a new commit on {{branch}} take over?', { name: gitCommitName(commit), branch: gitHereName() })
                    : tr('codeStudio.gitRevertSide', '"{{name}}" has joined two lines of commits. Which of them should a new commit on {{branch}} take back?', { name: gitCommitName(commit), branch: gitHereName() }),
                details: [tr('codeStudio.gitSideBrought', 'Merged in: {{name}}', { name: signNames(brought) }), tr('codeStudio.gitSideHere', 'There before: {{name}}', { name: here })],
                choices: [
                    { id: '1', kind: 'primary', icon: kind, label: tr('codeStudio.gitSideTakeBrought', 'What was merged in') },
                    // Of more than two lines only all but one can be taken together.
                    ...brought.map((name, index) => ({ id: String(index + 2), label: brought.length === 1 ? tr('codeStudio.gitSideTakeHere', 'What was there before') : tr('codeStudio.gitSideWithout', 'All but {{name}}', { name: name.slice(0, 7) }) }))
                ]
            });
        }, { again });
        return answer ? Number(answer) : null;
    }

    // '' when nobody knows it: then the hash has to do.
    async function gitSubjectOf(target, hash) {
        const { pages } = target.gitReview.history;
        const entry = pages && pages.at(pages.indexOf(hash));
        if (entry) return entry.commit.subject;
        const answer = await requestsOf(target)(() => apiClient.gitGraph({ q: hash, limit: 1 })).catch(() => null);
        const [commit] = answer && answer.commits || [];
        return commit && commit.hash === hash ? commit.subject : '';
    }

    /* ---- When it is over ---- */

    function showGitNothing(kind, name) {
        const values = { name, branch: gitHereName() };
        showNotice({
            tone: 'success', text: tr('codeStudio.gitNothingToDo', 'Nothing to do'),
            detail: kind === 'merge' ? tr('codeStudio.gitMergeNothing', '{{branch}} already has all commits of {{name}}.', values) : kind === 'rebase' ? tr('codeStudio.gitRebaseNothing', '{{branch}} already stands on {{name}}.', values)
                : kind === 'revert' ? tr('codeStudio.gitRevertNothing', 'These changes are not in {{branch}} any more.', values) : tr('codeStudio.gitPickNothing', '{{branch}} already has these changes.', values)
        });
    }

    // action: the step that has ended it, 'rest' when only the commits that were still to come are left out.
    function tellGitCourse(course, action) {
        const { kind, name, made, empty, left } = course;
        const texts = gitOperationTexts(kind);
        const given = action === 'abort' || action === 'rest';
        const joins = kind === 'merge' || kind === 'rebase';
        if (!given && !made && !left) {
            showGitNothing(kind, name);
            return;
        }
        const picked = () => (kind === 'revert' ? countedText('codeStudio.gitRevertDone', ['1 commit taken back', '', '{{count}} commits taken back'], made) : countedText('codeStudio.gitPickDone', ['1 commit taken over', '', '{{count}} commits taken over'], made));
        const omitted = countedText('codeStudio.gitCommitsLeft', ['1 commit left out', '', '{{count}} commits left out'], left);
        const text = action === 'abort' ? texts.aborted
            : kind === 'merge' ? (name ? tr('codeStudio.gitMergeDone', 'Merged: {{name}}', { name }) : tr('codeStudio.gitMergeFinished', 'Merge finished'))
            : kind === 'rebase' ? (name ? tr('codeStudio.gitRebaseDone', '{{branch}} stands on {{name}} now', { name, branch: gitHereName() }) : tr('codeStudio.gitRebaseFinished', 'Rebase finished'))
            : made ? picked() : action === 'rest' ? tr('codeStudio.gitRestLeft', 'The commits were left out') : omitted;
        const detail = joins ? '' : [
            action === 'abort' && made && `${picked()}.`, empty && countedText('codeStudio.gitCommitsEmpty', ['1 commit had nothing new.', '', '{{count}} commits had nothing new.'], empty), made && left && `${omitted}.`
        ].filter(Boolean).join(' ');
        const start = OPERATION.wayBack(course);
        const root = state.gitRepository;
        const back = start ? { id: 'way-back', icon: 'undo', label: tr('codeStudio.gitBackInTerminal', 'Undo in the terminal'), run: () => withGitRepository(root, () => prepareGitReset(start, course)) } : null;
        const notice = showNotice({ tone: 'success', text, detail, actions: back ? [back] : [] });
        if (back) state.gitBackNotice = { notice, head: course.head, branch: course.branch };
    }

    // The server has no route for a branch that goes back over several commits or a merge. The command stands in the terminal, and
    // Enter runs it. --keep refuses to touch files with changes of their own.
    async function prepareGitReset(start, { head, branch }) {
        if (state.gitBranch !== branch) {
            sayNothingChanged(tr('codeStudio.placeBranch', '{{branch}} is checked out now, and this was about {{asked}}.', { branch: gitHereName(), asked: branch || head.slice(0, 7) }));
            return;
        }
        if (!state.gitLog[0] || state.gitLog[0].hash !== head) {
            showNotice({ tone: 'warning', text: tr('codeStudio.gitBackTooLate', 'There are newer commits now, so this can no longer be undone in one step.') });
            return;
        }
        const target = state;
        const root = [workspaceIsRemote() ? activeWorkspace().root : WORKSPACE_ROOT, state.gitRepository].filter(Boolean).join('/');
        const there = await prepareInTerminal(`git -C ${shellQuotePath(root)} reset --keep ${start.slice(0, 12)}`);
        if (there && isLiveInstance(target)) runWithInstance(target, () => flashStatus(tr('codeStudio.gitBackReady', 'Enter takes it back. Files with open changes stay as they are.'), 12000));
    }

    // With the next commit the way back would lead too far.
    on('git-status', () => {
        const { gitBackNotice: back } = state;
        if (!back || (state.gitLog[0] && state.gitLog[0].hash === back.head && state.gitBranch === back.branch)) return;
        state.gitBackNotice = null;
        if (back.notice && back.notice.isConnected) hideNotice();
    });

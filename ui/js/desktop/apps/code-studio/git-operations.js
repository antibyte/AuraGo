    // A merge, a rebase, a cherry-pick or a revert that waits: seeing that it does, going on, leaving a commit out and giving
    // up. How one begins: git-operation-start.js.
    //
    //   review.operation   its kind, '' when nothing waits. 'am' and 'bisect' can only be ended in the terminal
    //   review.running     what the server says about it: OPERATION.operationState()
    //   review.course      what was begun in this window, with the commits that are still to come: OPERATION.newCourse()
    //   review.courses     others whose commits are still to come: for another branch, or behind something begun elsewhere

    const OPERATION = window.CodeStudioOperationModel;

    registerStudioCommands('git', [
        ['git-continue', () => tr('codeStudio.gitContinueCommand', 'Git: Continue'), { icon: 'continue', writes: true, why: gitWhy(gitContinueReason), when: () => state.gitIsRepo === true && !gitContinueReason(), run: () => continueGitOperation() }],
        ['git-skip', () => tr('codeStudio.gitSkipCommand', 'Git: Leave this commit out'), {
            icon: 'skipped', writes: true, why: gitWhy(() => tr('codeStudio.gitNoStep', 'No rebase, cherry-pick or revert is waiting.')), when: () => state.gitIsRepo === true && OPERATION.canSkip(state.gitReview.operation), run: () => skipGitCommit()
        }],
        ['git-abort', () => tr('codeStudio.gitAbortCommand', 'Git: Abort the merge, rebase, cherry-pick or revert'), {
            icon: 'close', writes: true, why: gitWhy(() => tr('codeStudio.gitNoOperation', 'No merge, rebase, cherry-pick or revert is waiting.')), when: () => state.gitIsRepo === true && gitOperationWaits(), run: () => abortGitOperation()
        }]
    ]);

    // Something that this page can bring to its end, or commits that are still to come.
    function gitOperationWaits() {
        const { operation, course } = state.gitReview;
        return OPERATION.endsHere(operation) || (!operation && !!course && course.rest.length > 0);
    }

    function gitContinueReason() {
        const { operation, course } = state.gitReview;
        if (!operation && course && course.rest.length && course.branch !== state.gitBranch) return gitRestElsewhere(course);
        if (!gitOperationWaits()) return tr('codeStudio.gitNoOperation', 'No merge, rebase, cherry-pick or revert is waiting.');
        return gitChangeGroups().conflicts.length ? tr('codeStudio.gitConflictsFirst', 'Resolve the conflicts first') : '';
    }

    /* ---- What waits ---- */

    // Looking costs a request, so it is only done when there is a reason: the first time, a conflict, no branch, or an operation
    // that is known. Without an answer the state stays the one that is known.
    async function readGitOperation(target, result) {
        const review = target.gitReview;
        if (!result || result.is_repo === false || result.status_failed || result.programs_blocked) return null;
        if (review.loaded && result.branch && !review.operation && !GIT_MODEL.changeGroups(result.changes).conflicts.length) return null;
        return runWithInstance(target, () => apiClient.gitOperation()).then(OPERATION.operationState, () => review.running);
    }

    function takeGitOperation(running) {
        const review = state.gitReview;
        review.operation = running ? running.kind : '';
        review.running = review.operation ? running : null;
        takeGitMessage(review.running);
        review.loaded = true;
        const { course } = review;
        if (review.busy) return;
        // The terminal has ended it, or has begun another one. The commits that are still to come stay on offer.
        if (course && !OPERATION.isOf(course, review.running, state.gitBranch)) course.waits = false;
        chooseGitCourse();
    }

    // The course that the view speaks of: the one that waits, else the one for this branch.
    function chooseGitCourse() {
        const review = state.gitReview;
        const open = [review.course, ...review.courses].filter(course => course && (course.waits || course.rest.length));
        review.course = open.find(course => course.waits) || open.find(course => course.branch === state.gitBranch) || open[0] || null;
        review.courses = open.filter(course => course !== review.course);
    }

    // The words for each kind of operation. The commands are those of Git.
    function gitOperationTexts(kind) {
        return {
            merge: {
                waits: tr('codeStudio.gitMergeWaits', 'A merge is not finished'), runs: tr('codeStudio.gitMerging', 'Merging'), abort: tr('codeStudio.gitMergeAbort', 'Abort merge'),
                ask: tr('codeStudio.gitMergeAbortQuestion', 'Abort the merge? The files go back to where they were before it.'), aborted: tr('codeStudio.gitMergeAborted', 'Merge aborted'), conflicts: tr('codeStudio.gitMergeConflicts', 'The merge has conflicts')
            },
            rebase: {
                waits: tr('codeStudio.gitRebaseWaits', 'A rebase is not finished'), runs: tr('codeStudio.gitRebasing', 'Rebasing'), abort: tr('codeStudio.gitRebaseAbort', 'Abort rebase'),
                ask: tr('codeStudio.gitRebaseAbortQuestion', 'Abort the rebase? The branch goes back to where it was before it.'), aborted: tr('codeStudio.gitRebaseAborted', 'Rebase aborted'), conflicts: tr('codeStudio.gitRebaseConflicts', 'The rebase has conflicts')
            },
            'cherry-pick': {
                waits: tr('codeStudio.gitPickWaits', 'A cherry-pick is not finished'), runs: tr('codeStudio.gitPicking', 'Cherry-picking'), abort: tr('codeStudio.gitPickAbort', 'Abort cherry-pick'),
                ask: tr('codeStudio.gitPickAbortQuestion', 'Abort the cherry-pick? The files go back to where they were before this commit.'), aborted: tr('codeStudio.gitPickAborted', 'Cherry-pick aborted'), conflicts: tr('codeStudio.gitPickConflicts', 'The cherry-pick has conflicts')
            },
            revert: {
                waits: tr('codeStudio.gitRevertWaits', 'A revert is not finished'), runs: tr('codeStudio.gitReverting', 'Reverting'), abort: tr('codeStudio.gitRevertAbort', 'Abort revert'),
                ask: tr('codeStudio.gitRevertAbortQuestion', 'Abort the revert? The files go back to where they were before this commit.'), aborted: tr('codeStudio.gitRevertAborted', 'Revert aborted'), conflicts: tr('codeStudio.gitRevertConflicts', 'The revert has conflicts')
            },
            am: { waits: tr('codeStudio.gitMailWaits', 'Patches from mails are being taken over (git am)') },
            bisect: { waits: tr('codeStudio.gitBisectWaits', 'Git is looking for the commit with an error (git bisect)') }
        }[kind];
    }

    // The banner above the lists.
    function gitOperationNote() {
        const { operation: kind, running, course } = state.gitReview;
        const giveUp = { id: 'abort', icon: 'close', write: true, run: () => abortGitOperation() };
        if (!kind) return course && course.rest.length ? gitCourseNote(course, giveUp) : gitDetachedNote();
        const own = OPERATION.isOf(course, running, state.gitBranch);
        const after = own && course.rest.length ? countedText('codeStudio.gitStepsFollow', ['After it 1 more commit follows.', '', 'After it {{count}} more commits follow.'], course.rest.length) : '';
        const texts = gitOperationTexts(kind);
        if (!OPERATION.endsHere(kind)) {
            return { id: 'operation', icon: 'merge', tone: 'info', text: texts.waits, detail: tr('codeStudio.gitEndInTerminal', 'It can only be ended in the terminal.'), actions: [gitTerminalAction()] };
        }
        const { conflicts } = gitChangeGroups();
        const first = firstGitConflict(conflicts);
        const left = conflicts.length;
        const detail = [
            left === 1 ? tr('codeStudio.gitOneConflict', 'One file still has a conflict.') : left ? tr('codeStudio.gitManyConflicts', '{{count}} files still have conflicts.', { count: formatNumber(left) })
                : tr('codeStudio.gitNoConflict', 'There are no conflicts left.'),
            running && running.steps > 1 && tr('codeStudio.gitStepOf', 'This is commit {{step}} of {{steps}}.', { step: formatNumber(running.step), steps: formatNumber(running.steps) }),
            after, gitMessageWaits()
        ].filter(Boolean).join(' ');
        // Leaving out the only commit is the same as giving up.
        const more = kind === 'rebase' || !own || !!after;
        return {
            id: 'operation', icon: 'merge', tone: left ? 'warning' : 'info', text: texts.waits, detail,
            actions: [
                first && { id: 'resolve', icon: 'conflict', label: tr('codeStudio.gitResolve', 'Resolve'), primary: true, run: () => openGitConflict(firstGitConflict()) },
                // The button below the message ends the others too, and that one is the coloured one.
                !left && { id: 'continue', icon: 'continue', label: tr('codeStudio.gitContinue', 'Continue'), write: true, primary: kind === 'rebase', run: () => continueGitOperation() },
                OPERATION.canSkip(kind) && more && { id: 'skip', icon: 'skipped', label: tr('codeStudio.gitSkip', 'Leave out'), write: true, run: () => skipGitCommit() },
                { ...giveUp, label: texts.abort }
            ].filter(Boolean)
        };
    }

    // Git waits for nothing, but some of the chosen commits have not been done yet: one was refused, or the terminal has ended
    // the one that waited. They go on where they were begun and nowhere else.
    function gitCourseNote(course, giveUp) {
        const count = course.rest.length;
        const elsewhere = course.branch !== state.gitBranch;
        return {
            id: 'operation', icon: course.kind, tone: 'info',
            text: course.kind === 'revert' ? countedText('codeStudio.gitRevertRest', ['1 commit is not taken back yet', '', '{{count}} commits are not taken back yet'], count)
                : countedText('codeStudio.gitPickRest', ['1 commit is not taken over yet', '', '{{count}} commits are not taken over yet'], count),
            detail: [elsewhere && gitRestElsewhere(course), tr('codeStudio.gitNextCommit', 'The next one is {{name}}.', { name: gitCommitName(course.rest[0]) })].filter(Boolean).join(' '),
            actions: [
                !elsewhere && { id: 'continue', icon: 'continue', label: tr('codeStudio.gitContinue', 'Continue'), write: true, primary: true, run: () => continueGitOperation() },
                elsewhere && course.branch && { id: 'switch', icon: 'branch', label: tr('codeStudio.gitSwitchTo', 'Switch to {{name}}', { name: course.branch }), write: true, primary: true, run: () => changeGitBranch(course.branch, 'switch') },
                { ...giveUp, label: tr('codeStudio.gitRestLeave', 'Leave them out') }
            ].filter(Boolean)
        };
    }

    function gitRestElsewhere({ branch }) {
        return branch ? tr('codeStudio.gitRestFor', 'The commits still to come are for {{branch}}.', { branch })
            : tr('codeStudio.gitRestForNone', 'The commits still to come were begun without a branch.');
    }

    function gitDetachedNote() {
        if (state.gitBranch || !state.gitLog.length) return null;
        return {
            id: 'detached', tone: 'info', text: tr('codeStudio.gitDetachedNote', 'No branch is checked out'), detail: tr('codeStudio.gitDetachedHint', 'New commits belong to no branch and are easily lost. Create one to keep them.'),
            actions: [{ id: 'branch', icon: 'branch-new', label: tr('codeStudio.gitCreateBranchShort', 'Create branch'), write: true, run: () => createGitBranch() }]
        };
    }

    function gitTerminalAction() {
        return { id: 'terminal', icon: 'terminal', label: tr('codeStudio.gitOpenTerminal', 'Open terminal'), write: true, run: addTerminalSession };
    }

    function gitCommitName({ hash, subject }) { return [hash.slice(0, 7), subject].filter(Boolean).join(' '); }

    // The first one that the editor can show; a file that both sides deleted has no text.
    function firstGitConflict(conflicts = gitChangeGroups().conflicts) {
        return conflicts.find(change => GIT_MODEL.conflictKind(change) !== 'both-deleted') || null;
    }

    /* ---- One step ---- */

    // step: { action, … } of the next request; without it the next commit of the course. Goes on with the commits that follow
    // until Git stops or all of them are done. Resolves with true when nothing was refused.
    //   place, again   for a course that begins now: what the user has agreed to, and the question once more
    async function runGitCourse(course, step, { place = null, again = null } = {}) {
        const target = state;
        const review = target.gitReview;
        if (gitBlockedReason()) return false;
        const ask = gitSteps();
        const known = review.running ? review.running.head : state.gitLog[0] && state.gitLog[0].hash;
        // Whoever goes on means the commit that is shown now. What was just agreed to keeps the one that the question was about.
        if (known && !place) OPERATION.atHead(course, known);
        if (review.course !== course) {
            if (review.course) review.courses.unshift(review.course);
            review.course = course;
        }
        let next = step || OPERATION.nextStep(course);
        const answers = [];
        const begun = () => course.made + course.empty + course.left > 0;
        const done = await gitMutation(gitCourseLabel(course, next), async () => {
            while (next) {
                if (gitOwnerLive(target, review)) runWithInstance(target, () => showGitProgress(gitCourseLabel(course, next)));
                const answer = await gitCourseStep(target, review, course, next, ask);
                answers.push(answer);
                OPERATION.noteStep(course, next, answer);
                next = answer.operation ? null : OPERATION.nextStep(course);
            }
        }, null, {
            files: true, givesUp: !!next && ['abort', 'skip'].includes(next.action), place,
            // The last step can have been refused for what only the user could change, so his own way is taken once more.
            again: () => (next.action === 'continue' ? continueGitOperation() : runGitCourse(course, next, { place, again })), asIs: () => continueGitOperation({ asIs: true }),
            // The banner has the way on for the commits that are still to come.
            moved: (asked, _again, err) => (begun() ? tellGitMoved(asked, null, err, tr('codeStudio.gitCourseStopped', 'The remaining commits were not taken')) : tellGitMoved(asked, again, err))
        });
        if (!gitOwnerLive(target, review)) return done;
        if (!done) {
            // Nothing has begun yet, so nothing waits either.
            if (!review.operation && !begun()) review.course = null;
            runWithInstance(target, () => {
                chooseGitCourse();
                renderGitNotes();
                if (!state.gitIdentityPrompt) return;
                review.identityThen = () => runGitCourse(course, next, { place, again });
                renderGitCommit();
                focusGitIdentity();
            });
        }
        // Also when a later commit was refused: what an earlier step has thrown away is in the local history.
        const { action = 'start' } = step || {};
        if (answers.length) runWithInstance(target, () => showGitKeptFiles(answers, action === 'abort' ? gitOperationTexts(course.kind).aborted : tr('codeStudio.gitSkipped', 'The commit was left out')));
        if (done) runWithInstance(target, () => showGitCourseEnd(course, answers.at(-1), action));
        return done;
    }

    // One request. Its answer can get lost while Git goes on to the end: then the repository tells what became of the step.
    async function gitCourseStep(target, review, course, step, ask) {
        const before = { head: course.head, running: review.running };
        try {
            return await ask(() => apiClient.gitOperate({ kind: course.kind, head: course.head, ...step, ...(step.action === 'start' && { branch: course.branch }) }));
        } catch (err) {
            if (!LOST.isLost(err) || !gitOwnerLive(target, review)) throw err;
            const looked = await lookAfterLostAnswer(target, review, () => OPERATION.answerAfterLoss(course, step, before, { running: state.gitReview.running, branch: state.gitBranch, log: state.gitLog }));
            if (looked.answer) return looked.answer;
            throw Object.assign(err, { looked });
        }
    }

    // While several commits are done: which of them it is.
    function gitCourseLabel({ kind, rest, total }, { action }) {
        const { runs } = gitOperationTexts(kind);
        return total > 1 ? `${runs} ${formatNumber(total - rest.length + (action === 'start' ? 1 : 0))}/${formatNumber(total)}` : runs;
    }

    function showGitProgress(label) {
        state.gitReview.busy = label + '…';
        updateGitControls();
    }

    function showGitCourseEnd(course, answer, action) {
        if (answer.operation) {
            // A rebase can also stop where it was told to; then the banner has it all.
            if (answer.result === 'stopped') showGitStopReason(answer);
            else leadToGitConflicts(gitOperationTexts(course.kind).conflicts);
            return;
        }
        chooseGitCourse();
        flashStatus(''); // It may still speak of the conflicts.
        renderGitNotes();
        tellGitCourse(course, action);
    }

    // Git waits although nothing is in conflict: a hook has refused the commit, or it could not be signed.
    function showGitStopReason(answer) {
        showView('git');
        if (answer.code) showGitError(Object.assign(new Error(answer.error || ''), { code: answer.code, printed: true, body: answer }));
    }

    // Into the conflict editor. The banner in the Git view leads to the others and goes on after the last one.
    function leadToGitConflicts(text) {
        const { conflicts } = gitChangeGroups();
        showView('git');
        const first = firstGitConflict(conflicts);
        if (first) openGitConflict(first);
        flashStatus(`${text}: ${fileNames(conflicts)}`, 8000);
        sayInStudio(`${text}. ${countedText('codeStudio.conflictFilesLeft', ['1 file still has conflicts', '', '{{count}} files still have conflicts'], conflicts.length)}`);
    }

    /* ---- Going on, leaving out, giving up ---- */

    // The course of what waits. One that was begun in the terminal has none yet.
    function gitCourseHere() {
        const { operation, course, running } = state.gitReview;
        if (course && (!operation || OPERATION.isOf(course, running, state.gitBranch))) return course;
        return OPERATION.newCourse({ kind: operation, branch: running ? running.branch : state.gitBranch, head: running ? running.head : '', started: false });
    }

    // asIs: also files that still have the marks of a conflict.
    async function continueGitOperation({ asIs = false } = {}) {
        const review = state.gitReview;
        const kind = review.operation;
        const reason = gitContinueReason();
        if (reason || gitBlockedReason()) {
            flashStatus(reason || gitBlockedReason(), 5000);
            return false;
        }
        if (gitNeedsSave(null, () => continueGitOperation({ asIs }))) return false;
        if (!kind) return runGitCourse(gitCourseHere());
        // A message of one's own needs a commit of its own.
        if (kind !== 'rebase' && OPERATION.ownMessage(state.gitCommitMessage, review.prepared)) return commitGitChanges({ asIs });
        return runGitCourse(gitCourseHere(), { action: 'continue', ...(asIs && { as_is: true }) });
    }

    // After the commit box has ended what waited, with another message than the one of Git. course: whose step that was.
    async function goOnAfterGitCommit(course) {
        if (state.gitReview.course !== course || !state.gitLog[0]) {
            chooseGitCourse();
            renderGitNotes();
            return;
        }
        OPERATION.noteStep(course, { action: 'continue' }, { result: 'done', operation: '', head: state.gitLog[0].hash });
        if (course.rest.length) await runGitCourse(course);
        else showGitCourseEnd(course, { operation: '' }, 'continue');
    }

    // What becomes of the files that were changed since the operation has begun, before it is thrown away.
    async function gitLossOutlook() {
        const { conflicts, staged, changes } = gitChangeGroups();
        const [first] = [...conflicts, ...changes, ...staged];
        if (!first) return '';
        return await historyKeeps(GIT_MODEL.workspacePath(state.gitRepository, first.path)) ? tr('codeStudio.gitChangesKept', 'What you have changed in the files since then goes into their local history.')
            : tr('codeStudio.gitChangesLost', 'What you have changed in the files since then is lost.');
    }

    // Resolves with true when the answer was yes and still counts. Another merge can begin at the same commit as the one before
    // it, and only its message tells them apart, so there is one more look before anything is thrown away.
    async function askGitStep(question, options) {
        const target = state;
        const review = target.gitReview;
        const { running } = review;
        const place = gitPlace();
        const outlook = await gitLossOutlook();
        if (!await askForGit(place, () => confirmValue([question, outlook].filter(Boolean).join(' '), options))) return false;
        let now;
        try {
            now = OPERATION.operationState(await requestsOf(target)(() => apiClient.gitOperation()));
        } catch (err) {
            if (gitOwnerLive(target, review)) runWithInstance(target, () => showGitError(err));
            return false;
        }
        if (!gitOwnerLive(target, review)) return false;
        if (OPERATION.sameOperation(running, now)) return true;
        runWithInstance(target, () => {
            refreshGitStatus();
            sayNothingChanged(now.kind ? tr('codeStudio.gitOtherOperation', 'By now something else waits here than what you were asked about.') : errorText({ code: 'git_operation_missing' }));
        });
        return false;
    }

    async function skipGitCommit() {
        const target = state;
        const review = target.gitReview;
        const kind = review.operation;
        if (!OPERATION.canSkip(kind) || gitBlockedReason()) return false;
        const question = kind === 'rebase' ? tr('codeStudio.gitSkipRebaseAsk', 'Leave this commit out? Its changes are not in the branch afterwards, and the rebase goes on with the next one.')
            : tr('codeStudio.gitSkipAsk', 'Leave this commit out? The files go back to where they were before it.');
        if (!await askGitStep(question, { confirmLabel: tr('codeStudio.gitSkip', 'Leave out'), confirmIcon: 'skipped' })) return false;
        return runWithInstance(target, () => runGitCourse(gitCourseHere(), { action: 'skip' }));
    }

    async function abortGitOperation() {
        const target = state;
        const review = target.gitReview;
        const kind = review.operation;
        const { course } = review;
        if (!gitOperationWaits() || gitBlockedReason()) return false;
        if (!kind) {
            // Nothing runs. The commits that were still to come are left out, nothing else changes.
            tellGitCourse(course, 'rest');
            course.rest = [];
            chooseGitCourse();
            renderGitNotes();
            return true;
        }
        const texts = gitOperationTexts(kind);
        const made = OPERATION.isOf(course, review.running, state.gitBranch) && course.made ? countedText('codeStudio.gitMadeStay', ['The commit that was made before it stays.', '', 'The {{count}} commits that were made before it stay.'], course.made) : '';
        if (!await askGitStep([texts.ask, made].filter(Boolean).join(' '), { confirmLabel: texts.abort, confirmIcon: 'close' })) return false;
        return runWithInstance(target, () => runGitCourse(gitCourseHere(), { action: 'abort' }));
    }

    // Fetch, pull, push and publish. Sync does all of it in one go: it fetches, takes in what is new and pushes what is ready.
    // It asks before the first push to a branch in this window, before publishing, and whenever both sides have moved on.

    registerStudioCommands('git', [
        ['git-sync', () => tr('codeStudio.gitSyncCommand', 'Git: Sync'), { icon: 'sync', writes: true, why: gitWhy(gitPushReason), when: () => ['sync', 'publish'].includes(gitSyncPlan().kind), run: () => synchronizeGit() }],
        ['git-fetch', () => tr('codeStudio.gitFetchCommand', 'Git: Fetch'), { icon: 'fetch', writes: true, why: gitWhy(gitPushReason), when: () => gitSyncPlan().kind !== 'none', run: () => synchronizeGit({ only: 'fetch' }) }],
        ['git-pull', () => tr('codeStudio.gitPullCommand', 'Git: Pull'), {
            icon: 'pull', writes: true, why: gitWhy(() => gitPushReason() || tr('codeStudio.gitNotPublished', 'This branch is not published yet.')),
            when: () => gitSyncPlan().kind === 'sync', run: () => synchronizeGit({ only: 'pull' })
        }],
        ['git-push', () => tr('codeStudio.gitPushCommand', 'Git: Push'), { icon: 'push', writes: true, why: gitWhy(gitPushReason), when: () => gitCanPush(), run: () => synchronizeGit({ only: 'push' }) }]
    ]);

    function gitSyncPlan() {
        return GIT_MODEL.syncPlan({
            tracking: state.gitIsRepo ? state.gitReview.tracking : null, branch: state.gitBranch, head: state.gitLog[0] && state.gitLog[0].hash, offline: networkIsOff(), preferred: state.gitReview.remote
        });
    }

    function gitCanPush() {
        const plan = gitSyncPlan();
        return ['sync', 'publish'].includes(plan.kind) && !plan.blocked;
    }

    function gitPushReason() {
        const plan = gitSyncPlan();
        if (plan.kind === 'none') return tr('codeStudio.gitNoRemote', 'This repository has no remote.');
        if (plan.blocked) return tr('codeStudio.gitOffline', 'The container has no network.');
        return gitCanPush() ? '' : tr('codeStudio.gitNoBranchToPush', 'No branch is checked out that could be pushed.');
    }

    // The button in the head of the view: what is known to wait, with numbers.
    function gitSyncAction() {
        const plan = gitSyncPlan();
        if (plan.kind === 'none') return null;
        const running = state.gitReview.syncing;
        const waiting = `${plan.ahead ? ' ↑' + plan.ahead : ''}${plan.behind ? ' ↓' + plan.behind : ''}`;
        const { kind, target, remote } = plan;
        const text = kind === 'publish' ? tr('codeStudio.gitPublishShort', 'Publish') : kind === 'fetch' ? tr('codeStudio.gitFetch', 'Fetch') : tr('codeStudio.gitSync', 'Sync');
        const title = kind === 'publish' ? (plan.gone ? tr('codeStudio.gitPublishAgain', '{{target}} is gone on the server. Push to create it again.', { target }) : tr('codeStudio.gitPublishTitle', 'Push this branch as {{target}} for the first time', { target }))
            : kind === 'fetch' ? tr('codeStudio.gitFetchTitle', 'Look for new commits on {{remote}}', { remote })
            : waiting ? tr('codeStudio.gitSyncTitle', 'Sync with {{target}}: {{ahead}} to push, {{behind}} to pull', { target, ahead: plan.ahead, behind: plan.behind })
            : tr('codeStudio.gitSyncEven', 'Sync with {{target}}', { target });
        const reason = plan.blocked ? gitPushReason() : gitLastingReason();
        return {
            id: 'git-sync', icon: 'sync', text: running || text, more: running ? '' : waiting.trim(), title: running || [title, plan.push && gitPushPreview(plan), reason].filter(Boolean).join('\n'),
            disabled: !running && !!reason, run: () => synchronizeGit()
        };
    }

    // With several remotes: which one the commands mean.
    function gitRemoteItems() {
        const remotes = state.gitReview.tracking && state.gitReview.tracking.remotes || [];
        if (remotes.length < 2) return [];
        const { remote } = gitSyncPlan();
        return [{
            label: tr('codeStudio.gitRemote', 'Remote repository'), icon: 'remote', hint: remote,
            items: remotes.map(name => ({ label: name, type: 'radio', checked: name === remote, run: () => {
                state.gitReview.remote = name;
                refreshHeads();
                renderGitCommit();
            } }))
        }];
    }

    function gitPushPreview(plan) {
        const tracking = state.gitReview.tracking || {};
        const commits = plan.kind === 'publish' ? state.gitLog : tracking.outgoing || [];
        const lines = [`${plan.remote} · ${plan.branch} → ${plan.target} · ${plan.head.slice(0, 8)}`];
        if (plan.kind === 'sync') lines.push(tr('codeStudio.gitSyncTitle', 'Sync with {{target}}: {{ahead}} to push, {{behind}} to pull', plan));
        for (const commit of commits.slice(0, 10)) lines.push(`${commit.hash.slice(0, 8)}  ${String(commit.message || '').slice(0, 120)}`);
        if (plan.ahead > commits.length || (plan.kind === 'publish' && commits.length >= 10)) lines.push('…');
        return lines.join('\n');
    }

    function gitPushIsConfirmed(plan, now = false) {
        const confirmed = state.gitPushes = state.gitPushes || new Set();
        const key = JSON.stringify([state.workspaceId, state.gitRepository, GIT_MODEL.syncDestination(plan)]);
        if (now) confirmed.add(key);
        return confirmed.has(key);
    }

    // Which branch goes where was confirmed once in this window. Publishing creates something on a server and always asks.
    // within: it is asked in the middle of a sync.
    async function confirmGitPush(plan, { within = false, again = null } = {}) {
        const target = state;
        if (plan.kind !== 'publish' && gitPushIsConfirmed(plan)) return true;
        const text = plan.kind === 'publish' ? tr('codeStudio.gitPublishAsk', 'Push the branch {{branch}} to {{target}}? It does not exist there yet.', { branch: plan.branch, target: plan.target })
            : tr('codeStudio.gitPushAsk', 'Push {{branch}} to {{target}}? This window remembers your approval for this branch and destination.', { branch: plan.branch, target: plan.target });
        const answer = await askForGit(gitPlace(), () => confirmValue(text, { detail: gitPushPreview(plan), confirmLabel: plan.kind === 'publish' ? tr('codeStudio.gitPublishShort', 'Publish') : tr('codeStudio.gitPush', 'Push'), confirmIcon: 'check' }), { within, again });
        if (answer) runWithInstance(target, () => gitPushIsConfirmed(plan, true));
        return answer;
    }

    // only: 'fetch', 'pull' or 'push' for one direction, without it both.
    async function synchronizeGit({ only = '' } = {}) {
        if (state.gitReview.moving) return gitWhenFree(() => synchronizeGit({ only }));
        const target = state;
        const review = target.gitReview;
        const start = gitSyncPlan();
        const live = () => gitOwnerLive(target, review);
        const ask = gitSteps();
        const inside = fn => runWithInstance(target, fn);
        if (gitBlockedReason() || start.kind === 'none') return false;
        if (start.blocked) {
            showGitNote({ tone: 'warning', text: gitPushReason(), detail: tr('codeStudio.gitOfflineHint', 'Allow network access for Code Studio in the settings of AuraGo.') });
            return false;
        }
        if (only === 'pull' && gitNeedsSave(null, () => synchronizeGit({ only }))) return false;
        const pushes = only !== 'fetch' && only !== 'pull';
        // Where both sides have new commits, the question about the merge names the push as well.
        const asked = pushes && start.push && !start.behind;
        const remotes = target.gitRemoteRevision;
        const unchanged = (plan, head) => {
            if (remotes === target.gitRemoteRevision && !plan.blocked && !review.error && plan.head === head
                && GIT_MODEL.syncDestination(plan) === GIT_MODEL.syncDestination(start)) return true;
            target.gitPushes?.clear();
            inside(() => showGitNote({
                tone: 'warning', text: tr('codeStudio.gitSyncStopped', 'Sync has stopped'),
                detail: tr('codeStudio.gitReviewAgain', 'The destination or commit changed. Review {{target}} before syncing again.', { target: plan.target || plan.branch || 'HEAD' }),
                actions: [{ id: 'sync', icon: 'sync', label: tr('codeStudio.gitSync', 'Sync'), write: true, run: again }]
            }));
            return false;
        };
        const again = () => synchronizeGit({ only });
        const place = gitPlace(['branch']);
        if (asked && (!await confirmGitPush(start, { again }) || !live())) return false;
        if (asked && !unchanged(inside(gitSyncPlan), start.head)) return false;
        const before = { ahead: start.ahead, behind: 0 };
        let finished = false;
        review.aside = null;
        // Every step is a change of its own: afterwards the status is fresh, and the next step goes by it.
        const step = async (label, execute, options) => {
            if (!live() || !canWrite(target)) return false;
            review.syncing = label + '…';
            return inside(() => gitMutation(label, execute, null, { ...options, step: true, again }));
        };
        // Between two steps the terminal can check out something else. What comes next was not meant for that.
        const branchStays = () => {
            if (stillAt(target, place)) return true;
            target.gitPushes?.clear();
            if (live()) inside(() => tellGitMoved(place, again, null, tr('codeStudio.gitSyncStopped', 'Sync has stopped')));
            return false;
        };
        const pushed = () => { const now = gitSyncPlan(); return now.kind === 'sync' && !now.push ? {} : null; };
        const request = (action, plan) => () => ask(() => apiClient.gitSync({ action, remote: plan.remote, branch: plan.branch, head: plan.head, upstream: plan.upstream }));
        try {
            // A push alone needs no fetch: the server says when it has something newer.
            if (only !== 'push' && !await step(tr('codeStudio.gitFetching', 'Fetching'), request('fetch', start))) return false;
            if (!branchStays()) return false;
            let plan = inside(gitSyncPlan);
            if (only !== 'fetch' && !unchanged(plan, start.head)) return false;
            if (only === 'fetch' || plan.kind === 'fetch') {
                inside(() => flashStatus(plan.behind ? tr('codeStudio.gitFetchedNew', 'New commits on {{target}}: {{count}}', { target: plan.target, count: plan.behind }) : tr('codeStudio.gitFetchedNothing', 'Nothing new'), 5000));
                finished = true;
                return true;
            }
            if (plan.behind && only !== 'push') {
                before.behind = plan.behind;
                if (inside(() => gitNeedsSave(null, () => synchronizeGit({ only })))) return false;
                const merging = !!plan.ahead;
                const taken = merging ? await mergeGitUpstream(target, plan, step, { pushes, again }) : await pullGitCommits(target, plan, step, request('pull', plan), again);
                if (!taken || !branchStays()) return false;
                plan = inside(gitSyncPlan);
                // Only the merge's returned tip is authorised. A fast-forward never authorises a subsequent push.
                if (!unchanged(plan, merging ? taken : plan.push ? '' : plan.head)) return false;
            }
            if (pushes && plan.push) {
                before.ahead = plan.ahead;
                if (!asked && (!await inside(() => confirmGitPush(plan, { within: true, again })) || !live())) return false;
                if (!unchanged(inside(gitSyncPlan), plan.head)) return false;
                if (!await step(tr('codeStudio.gitPushing', 'Pushing'), request(plan.kind === 'publish' && !plan.gone ? 'publish' : 'push', plan), { landed: pushed }) || !live()) return false;
            } else if (pushes) before.ahead = 0;
            inside(() => flashStatus(gitSyncResult(plan, before, pushes), 5000));
            finished = true;
            return true;
        } finally {
            review.syncing = '';
            const { aside } = review;
            review.aside = null;
            if (isLiveInstance(target)) inside(() => {
                if (!live() && !finished) showGitStopped(tr('codeStudio.gitSync', 'Sync'), !aside ? '' : aside.back ? tr('codeStudio.gitAsideBack', 'Your open changes are back there.')
                    : tr('codeStudio.gitAsideWaits', 'Your open changes are still put aside there, in the stash "{{name}}".', { name: GIT_SYNC_STASH }));
                updateGitControls();
                renderGitLists();
            });
        }
    }

    function gitSyncResult(plan, { ahead, behind }, pushes) {
        if (plan.kind === 'publish') return tr('codeStudio.gitPublished', 'Pushed to {{target}}', { target: plan.target });
        const parts = [behind && tr('codeStudio.gitPulledCount', '{{count}} pulled', { count: behind }), pushes && ahead && tr('codeStudio.gitPushedCount', '{{count}} pushed', { count: ahead })].filter(Boolean);
        return parts.length ? `${plan.target}: ${parts.join(', ')}` : tr('codeStudio.gitUpToDate', 'Up to date with {{target}}', { target: plan.target });
    }

    // Git takes new commits only into a clean folder. Open changes step aside for that moment and come back afterwards, whether
    // pulling worked or not, and also when the window has gone meanwhile.
    async function pullGitCommits(target, plan, step, pull, again) {
        const review = target.gitReview;
        const inside = fn => runWithInstance(target, fn);
        const pulling = tr('codeStudio.gitPulling', 'Pulling');
        const pulls = { files: true, landed: () => { const now = gitSyncPlan(); return now.kind === 'sync' && !now.behind ? {} : null; } };
        if (!target.gitChanges.length) return step(pulling, pull, pulls);
        if (gitChangeGroupsOf(target).conflicts.length) {
            inside(() => showGitNote({ tone: 'warning', text: tr('codeStudio.gitConflictsFirst', 'Resolve the conflicts first') }));
            return false;
        }
        const count = plan.behind === 1 ? tr('codeStudio.gitPullAsideOne', 'One new commit from {{target}}. Your open changes are put aside for a moment and come back after it.', { target: plan.target })
            : tr('codeStudio.gitPullAside', '{{count}} new commits from {{target}}. Your open changes are put aside for a moment and come back after them.', { count: plan.behind, target: plan.target });
        if (!await askForGit(inside(gitPlace), () => confirmValue(count, { confirmLabel: tr('codeStudio.gitPull', 'Pull'), confirmIcon: 'check' }), { within: true, again })) return false;
        let aside = null;
        const put = await step(tr('codeStudio.gitStashing', 'Putting changes aside'), async () => { aside = review.aside = await putChangesAside(); }, { files: true });
        const pulled = put && await step(pulling, pull, pulls);
        if (!aside) return pulled;
        const failure = review.note;
        if (gitOwnerLive(target, review)) await step(tr('codeStudio.gitUnstashing', 'Bringing changes back'), () => bringChangesBack(aside), { files: true });
        // The window has left before that, or it may not write any more.
        if (!aside.back && !aside.error) {
            await bringChangesBackLater(aside, target);
            filesChangedOnDisk(null, { head: true, workspaceId: aside.workspaceId });
        } else if (!aside.back) tellAsideStays(aside, target);
        if (!gitOwnerLive(target, review)) return false;
        if (!aside.back) {
            const fits = ['git_stash_conflict', 'git_would_overwrite'].includes(aside.error.code);
            inside(() => {
                setSectionOpen('git-stash', true);
                renderGitLists();
                showGitNote({
                    tone: 'warning', text: fits ? tr('codeStudio.gitAsideStays', 'Your changes do not fit the new commits') : tr('codeStudio.gitAsideLeft', 'Your changes are still put aside'),
                    detail: [!fits && errorText(aside.error), tr('codeStudio.gitAsideStaysHint', 'Nothing is lost: they are in the stash "{{name}}".', { name: GIT_SYNC_STASH })].filter(Boolean).join(' ')
                });
            });
        } else if (!pulled && failure) inside(() => showGitNote(failure));
        return pulled && aside.back;
    }

    // Both sides have commits of their own. A merge keeps all of them.
    async function mergeGitUpstream(target, plan, step, { pushes, again }) {
        const review = target.gitReview;
        const inside = fn => runWithInstance(target, fn);
        const ask = inside(gitSteps);
        if (target.gitChanges.length) {
            inside(() => showGitNote({
                tone: 'warning', text: tr('codeStudio.gitBothMoved', '{{branch}} and {{target}} both have new commits', { branch: plan.branch, target: plan.target }),
                detail: tr('codeStudio.gitBothMovedHint', 'Commit or stash your open changes, then they can be merged.'),
                actions: [{ id: 'stash', icon: 'stash', label: tr('codeStudio.gitStashPut', 'Stash changes'), write: true, run: () => saveGitStash() }]
            }));
            return false;
        }
        const values = { branch: plan.branch, target: plan.target, ahead: plan.ahead, behind: plan.behind };
        const place = inside(gitPlace);
        const agreed = await askForGit(place, () => confirmValue(pushes
            ? tr('codeStudio.gitMergePushAsk', '{{branch}} has new commits here ({{ahead}}) and on {{target}} ({{behind}}). Merge both and push the result?', values)
            : tr('codeStudio.gitMergeAsk', '{{branch}} has new commits here ({{ahead}}) and on {{target}} ({{behind}}). Merge both?', values),
        { detail: pushes ? gitPushPreview(plan) : '', confirmLabel: pushes ? tr('codeStudio.gitMergePush', 'Merge and push') : tr('codeStudio.gitMerge', 'Merge'), confirmIcon: 'check' }), { within: true, again });
        if (!agreed) return false;
        if (pushes) inside(() => gitPushIsConfirmed(plan, true));
        const course = OPERATION.newCourse({ kind: 'merge', name: plan.target, branch: plan.branch, head: plan.head });
        const request = { action: 'start', ref: plan.upstream };
        let answer = null;
        const merged = await step(tr('codeStudio.gitMerging', 'Merging'), async () => {
            answer = await gitCourseStep(target, review, course, request, ask);
            OPERATION.noteStep(course, request, answer);
            if (!answer.operation) return;
            if (review.course) review.courses.unshift(review.course);
            review.course = course;
        }, { files: true, place });
        if (!merged || !answer.operation) return merged && answer.head;
        if (gitOwnerLive(target, review)) inside(() => showGitCourseEnd(course, answer, 'start'));
        return false;
    }

    function gitChangeGroupsOf(target) { return runWithInstance(target, gitChangeGroups); }

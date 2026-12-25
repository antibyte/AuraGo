    // The branch menu: at the branch in the status bar and behind "Switch branch". Creates, switches, merges and deletes.

    registerStudioCommands('git', [
        ['git-switch-branch', () => tr('codeStudio.gitSwitchCommand', 'Git: Switch branch…'), { icon: 'branch-switch', why: gitWhy(), when: () => state.gitIsRepo === true, run: () => showGitBranchMenu(gitBranchAnchor()) }],
        ['git-new-branch', () => tr('codeStudio.gitCreateCommand', 'Git: Create branch…'), { icon: 'branch-new', writes: true, why: gitWhy(), when: () => state.gitIsRepo === true, run: () => createGitBranch() }]
    ]);

    // The menu opens at the branch in the status bar. Without one (focus mode) it opens at the head of the view.
    function gitBranchAnchor() {
        const status = shellPart('[data-status-branch]');
        return status && status.offsetParent ? status : shellPart('[data-view-action="git-more"]') || studioRoot();
    }

    async function showGitBranchMenu(anchor) {
        const target = state;
        const review = target.gitReview;
        if (!isLiveInstance(target)) return;
        let result;
        try {
            result = await apiClient.gitBranch();
        } catch (err) {
            if (gitOwnerLive(target, review)) runWithInstance(target, () => showGitError(err));
            return;
        }
        if (gitOwnerLive(target, review)) runWithInstance(target, () => openMenu(anchor, gitBranchItems(result), { label: tr('codeStudio.gitBranchMenu', 'Switch, create or delete branches') }));
    }

    // The names of an answer of /git/branch: those here, those that another work tree uses ("+" stands before them), and those of
    // the servers with the name of the server before them. "(" begins a detached HEAD, "->" stands in what is only another name.
    function gitBranchNames(result) {
        const all = (result && Array.isArray(result.branches) ? result.branches : []).map(name => String(name || '').trim());
        return {
            local: all.filter(name => name && !/^(remotes\/|\(|\+ )/.test(name)), elsewhere: all.filter(name => name.startsWith('+ ')).map(name => name.slice(2)),
            remote: all.filter(name => /^remotes\/[^/]+\/./.test(name) && !name.includes(' -> ') && !name.endsWith('/HEAD')).map(name => name.slice('remotes/'.length))
        };
    }

    function gitBranchItems(result) {
        const review = state.gitReview;
        const current = String(result && result.current || '');
        const names = gitBranchNames(result);
        const { local } = names;
        const reason = gitBlockedReason();
        const same = fn => bind(() => { if (review === state.gitReview) fn(); });
        const items = local.map((name, index) => ({
            id: 'git-branch-switch-' + index, label: name, type: 'radio', checked: name === current,
            disabled: !!reason && name !== current, reason, action: same(() => name !== current && changeGitBranch(name, 'switch'))
        }));
        if (items.length) items.push({ separator: true });
        items.push({ id: 'git-branch-create', label: tr('codeStudio.gitCreateBranch', 'Create new branch…'), icon: 'branch-new', disabled: !!reason, reason, action: same(() => createGitBranch()) });
        // A branch that only exists on the server: switching creates the local one that follows it.
        const taken = new Set(local);
        const remote = names.remote.filter(name => !taken.has(name.slice(name.indexOf('/') + 1)));
        if (remote.length) {
            items.push({
                id: 'git-branch-remote', label: tr('codeStudio.gitRemoteBranches', 'Get from the server'), icon: 'remote', disabled: !!reason, reason,
                items: remote.map(name => ({ label: name, run: same(() => changeGitBranch(name.slice(name.indexOf('/') + 1), 'switch')) }))
            });
        }
        ['merge', 'rebase'].forEach(kind => {
            const others = gitJoinItems(kind, names);
            const blocked = gitStartReason() || reason;
            if (others.length) items.push({ id: 'git-branch-' + kind, label: gitJoinLabel(kind), icon: kind, disabled: !!blocked, reason: blocked, items: others.map(item => ({ ...item, run: same(item.run || (() => {})) })) });
        });
        // The current branch is never offered for deletion.
        const removable = local.filter(name => name !== current);
        if (removable.length) {
            items.push({
                id: 'git-branch-delete', label: tr('codeStudio.gitDeleteBranchMenu', 'Delete branch'), icon: 'trash', disabled: !!reason, reason,
                items: removable.map(name => ({ label: name, danger: true, run: same(() => deleteGitBranch(name)) }))
            });
        }
        return items;
    }

    async function changeGitBranch(name, action) {
        if (!name || (action === 'switch' && gitNeedsSave(null, () => changeGitBranch(name, action)))) return false;
        const label = action === 'delete' ? tr('codeStudio.gitDeletingBranch', 'Deleting the branch') : action === 'create' ? tr('codeStudio.gitCreatingBranch', 'Creating the branch') : tr('codeStudio.gitSwitching', 'Switching');
        // Git keeps open changes when they fit the other branch. When they do not, they can be put aside.
        return gitMutation(label, () => apiClient.gitBranch(name, action), result => {
            flashStatus(action === 'delete' ? tr('codeStudio.gitBranchDeleted', 'Deleted branch {{name}}', { name })
                : tr('codeStudio.gitSwitchedBranch', 'Switched to {{name}}', { name: result && result.current || name }), 4000);
            if (action !== 'delete') state.gitReview.remote = '';
        }, {
            files: action !== 'delete', again: () => changeGitBranch(name, action),
            async landed() {
                if (action !== 'delete') return state.gitBranch === name ? { current: name } : null;
                return gitBranchNames(await apiClient.gitBranch()).local.includes(name) ? null : {};
            }
        });
    }

    // startPoint is for the history: a branch at an older commit.
    async function createGitBranch(startPoint) {
        const target = state;
        if (gitBlockedReason()) return;
        // Without a commit of its own it begins at what is checked out now.
        const answer = await askForGit(gitPlace(startPoint ? GIT_ONLY_REPOSITORY : undefined), () => promptValue(tr('codeStudio.gitNewBranchName', 'New branch name'), ''), { again: () => createGitBranch(startPoint) });
        const name = String(answer || '').trim().replace(/\s+/g, '-');
        if (!name) return;
        await runWithInstance(target, () => (startPoint && target.gitLog[0] && startPoint !== target.gitLog[0].hash ? branchFromGitCommit(name, startPoint) : changeGitBranch(name, 'create')));
    }

    // A branch begins at what is checked out. So the commit is checked out first; when the branch is refused after that, the way
    // goes back, so that nobody stands on no branch without having asked for it.
    async function branchFromGitCommit(name, startPoint) {
        const again = () => branchFromGitCommit(name, startPoint);
        if (gitNeedsSave(null, again)) return false;
        const ask = gitSteps();
        return gitMutation(tr('codeStudio.gitCreatingBranch', 'Creating the branch'), async () => {
            if (gitBranchNames(await apiClient.gitBranch()).local.includes(name)) throw Object.assign(new Error('git_branch_exists'), { code: 'git_branch_exists', status: 409 });
            const before = await ask(() => apiClient.gitCheckout(startPoint));
            try {
                await ask(() => apiClient.gitBranch(name, 'create'));
            } catch (err) {
                await ask(() => leaveGitCommit(before)).catch(() => {});
                throw err;
            }
        }, () => flashStatus(tr('codeStudio.gitSwitchedBranch', 'Switched to {{name}}', { name }), 4000), { files: true, again });
    }

    // Back to what was checked out before a commit was. before: the answer of the checkout.
    function leaveGitCommit({ previous, previous_branch }) {
        return previous_branch ? apiClient.gitBranch(previous_branch, 'switch') : apiClient.gitCheckout(previous);
    }

    async function deleteGitBranch(name) {
        const target = state;
        if (gitBlockedReason() || !name || name === target.gitBranch) return;
        const confirmed = await askForGit(gitPlace(GIT_ONLY_REPOSITORY), () => confirmValue(tr('codeStudio.gitDeleteBranchConfirm', 'Delete branch {{name}}? Git refuses to delete branches that are not merged.', { name })));
        if (!confirmed) return;
        await runWithInstance(target, () => changeGitBranch(name, 'delete'));
    }

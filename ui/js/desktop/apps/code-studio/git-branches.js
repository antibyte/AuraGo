    // The branch menu: at the branch in the status bar and behind "Switch branch". Creates, switches and deletes.

    registerStudioCommands('git', [
        ['git-switch-branch', () => tr('codeStudio.gitSwitchCommand', 'Git: Switch branch...'), { icon: 'branch-switch', why: gitWhy(), when: () => state.gitIsRepo === true, run: () => showGitBranchMenu(gitBranchAnchor()) }],
        ['git-new-branch', () => tr('codeStudio.gitCreateCommand', 'Git: Create branch...'), { icon: 'branch-new', writes: true, why: gitWhy(), when: () => state.gitIsRepo === true, run: () => createGitBranch() }]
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

    function gitBranchItems(result) {
        const review = state.gitReview;
        const current = String(result && result.current || '');
        const all = (result && Array.isArray(result.branches) ? result.branches : []).map(name => String(name || '').trim());
        // "+" stands before a branch that another work tree uses, "(" before a detached HEAD.
        const local = all.filter(name => name && !name.startsWith('remotes/') && !name.startsWith('(') && !name.startsWith('+ '));
        const reason = gitBlockedReason();
        const same = fn => bind(() => { if (review === state.gitReview) fn(); });
        const items = local.map((name, index) => ({
            id: 'git-branch-switch-' + index, label: name, type: 'radio', checked: name === current,
            disabled: !!reason && name !== current, reason, action: same(() => name !== current && changeGitBranch(name, 'switch'))
        }));
        if (items.length) items.push({ separator: true });
        items.push({ id: 'git-branch-create', label: tr('codeStudio.gitCreateBranch', 'Create new branch...'), icon: 'branch-new', disabled: !!reason, reason, action: same(() => createGitBranch()) });
        // A branch that only exists on the server: switching creates the local one that follows it.
        const taken = new Set(local);
        const remote = all.filter(name => name.startsWith('remotes/')).map(name => name.slice('remotes/'.length))
            .filter(name => name.includes('/') && !taken.has(name.slice(name.indexOf('/') + 1)));
        if (remote.length) {
            items.push({
                id: 'git-branch-remote', label: tr('codeStudio.gitRemoteBranches', 'Get from the server'), icon: 'remote', disabled: !!reason, reason,
                items: remote.map(name => ({ label: name, run: same(() => changeGitBranch(name.slice(name.indexOf('/') + 1), 'switch')) }))
            });
        }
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
        const target = state;
        const review = target.gitReview;
        if (!name || (action === 'switch' && gitNeedsSave(null, () => changeGitBranch(name, action)))) return false;
        const label = action === 'delete' ? tr('codeStudio.gitDeletingBranch', 'Deleting the branch') : action === 'create' ? tr('codeStudio.gitCreatingBranch', 'Creating the branch') : tr('codeStudio.gitSwitching', 'Switching');
        let refused = null;
        const done = await gitMutation(label, () => apiClient.gitBranch(name, action).catch(err => {
            // Git keeps open changes when they fit the other branch. When they do not, they can be put aside.
            if (action !== 'switch' || !/overwritten by (checkout|merge)/i.test(String(err.message))) throw err;
            refused = err;
        }), result => {
            if (refused) return;
            flashStatus(action === 'delete' ? tr('codeStudio.gitBranchDeleted', 'Deleted branch {{name}}', { name })
                : tr('codeStudio.gitSwitchedBranch', 'Switched to {{name}}', { name: result && result.current || name }), 4000);
            if (action !== 'delete') state.gitReview.remote = '';
        }, { files: action !== 'delete' });
        if (refused && gitOwnerLive(target, review)) {
            runWithInstance(target, () => showGitNote({
                tone: 'warning', text: tr('codeStudio.gitSwitchBlocked', 'Your open changes do not fit {{name}}', { name }), detail: tr('codeStudio.gitSwitchBlockedHint', 'Put them aside, then switch. You find them under Stashes.'),
                actions: [{ id: 'stash-switch', icon: 'stash', label: tr('codeStudio.gitStashSwitch', 'Stash and switch'), write: true, run: () => stashAndSwitch(name) }]
            }));
        }
        return done && !refused;
    }

    async function stashAndSwitch(name) {
        const target = state;
        const review = target.gitReview;
        if (!await saveGitStash() || !gitOwnerLive(target, review)) return;
        await runWithInstance(target, () => changeGitBranch(name, 'switch'));
    }

    // startPoint is for the history: a branch at an older commit.
    async function createGitBranch(startPoint) {
        const target = state;
        const review = target.gitReview;
        if (gitBlockedReason()) return;
        const name = String(await promptValue(tr('codeStudio.gitNewBranchName', 'New branch name'), '') || '').trim().replace(/\s+/g, '-');
        if (!name || !gitOwnerLive(target, review)) return;
        await runWithInstance(target, () => (startPoint
            ? gitMutation(tr('codeStudio.gitCreatingBranch', 'Creating the branch'), () => gitCommand(['switch', '-c', name, startPoint]), () => flashStatus(tr('codeStudio.gitSwitchedBranch', 'Switched to {{name}}', { name }), 4000), { files: true })
            : changeGitBranch(name, 'create')));
    }

    async function deleteGitBranch(name) {
        const target = state;
        const review = target.gitReview;
        if (gitBlockedReason() || !name || name === target.gitBranch) return;
        const confirmed = await confirmValue(tr('codeStudio.gitDeleteBranchConfirm', 'Delete branch {{name}}? Git refuses to delete branches that are not merged.', { name }));
        if (!confirmed || !gitOwnerLive(target, review)) return;
        await runWithInstance(target, () => changeGitBranch(name, 'delete'));
    }

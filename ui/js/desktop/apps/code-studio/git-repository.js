    // Each workspace activation gets its own request owner, even on a round trip
    // to the same host. Never let a late mutation refresh a different checkout.
    function newGitReview() {
        return {
            tracking: null, remote: '', busy: '', error: '', files: new Map(), filter: '',
            stashOpen: false, stashes: null, stashRequest: null, stashError: false,
            historyCount: 50, historyFilter: '', historyError: false
        };
    }

    function gitOwnerLive(target, review) {
        return isLiveInstance(target) && target.gitReview === review;
    }

    function updateGitControls() {
        const busy = state.gitReview.busy;
        const blocked = !canWrite() || !!busy;
        state.root.querySelectorAll('[data-git-commit], [data-git-write], [data-git-identity] input, [data-git-identity] button').forEach(button => {
            button.disabled = blocked || button.hasAttribute('data-git-blocked');
        });
        const progress = shellPart('[data-git-progress]');
        if (progress) {
            progress.hidden = !busy;
            progress.textContent = busy;
        }
        const refresh = shellPart('[data-git-refresh]');
        if (refresh) refresh.disabled = !!busy;
    }

    function gitErrorMessage(err) {
        const detail = String(err && err.message || err || '');
        switch (detail) {
        case 'git_target_changed': return tr('codeStudio.gitTargetChanged', 'The branch or stash changed. Check the refreshed list.');
        case 'git_diff_changed': return tr('codeStudio.gitDiffChanged', 'The diff changed. Review it again.');
        case 'git_dirty': return tr('codeStudio.gitDirty', 'Commit or stash your changes first.');
        case 'git_auth_failed': return tr('codeStudio.gitAuthFailed', 'Check the Git credentials in this workspace.');
        case 'git_diverged': return tr('codeStudio.gitDiverged', 'Fast-forward unavailable. Fetch and check both branches.');
        case 'git_sync_failed': return tr('codeStudio.gitSyncFailed', 'Check the remote and network in this workspace.');
        default: return detail;
        }
    }

    async function gitMutation(label, execute, success, reload = false) {
        const target = state;
        const review = target.gitReview;
        if (!canWrite(target) || review.busy) return false;
        review.busy = label + '…';
        target.gitRequest = Symbol();
        clearTimeout(target.gitRefreshTimer);
        updateGitControls();
        try {
            const result = await execute();
            if (!gitOwnerLive(target, review)) return false;
            runWithInstance(target, () => {
                if (success) success(result);
                else flashStatus(label + ' ✓', 3500);
            });
            return true;
        } catch (err) {
            if (gitOwnerLive(target, review)) runWithInstance(target, () => {
                if (err.status === 409 && err.message === 'git_identity_required') {
                    target.gitIdentityPrompt = true;
                    renderGitPanel();
                } else showGitError(err);
            });
            return false;
        } finally {
            // Until the new index arrives, a second click could act on the
            // previous list (for example, commit after unstaging a file).
            if (gitOwnerLive(target, review)) {
                try {
                    if (reload) runWithInstance(target, () => {
                        refreshGitWorkspaceView();
                        lspNotifyBranchSwitch();
                    });
                    await runAsyncStep(target, () => refreshGitStatus(review));
                } finally {
                    if (gitOwnerLive(target, review)) {
                        review.busy = '';
                        runWithInstance(target, updateGitControls);
                    }
                }
            }
        }
    }

    function gitNeedsSave(path) {
        const dirty = state.openTabs.some(tab => !isVirtualTab(tab) && tabHasLocalState(tab)
            && (!path || tab.path === WORKSPACE_ROOT + '/' + path));
        if (dirty) flashStatus(tr('codeStudio.gitSaveFirst', 'Save the open edits first.'), 5500);
        return dirty;
    }

    function gitSyncLabel(action) {
        switch (action) {
        case 'fetch': return tr('codeStudio.gitFetch', 'Fetch');
        case 'pull': return tr('codeStudio.gitPull', 'Pull');
        case 'publish': return tr('codeStudio.gitPublish', 'Publish branch');
        default: return tr('codeStudio.gitPush', 'Push');
        }
    }

    function gitRemoteName(tracking) {
        const remotes = tracking.remotes || [];
        if (remotes.includes(state.gitReview.remote)) return state.gitReview.remote;
        return remotes.find(name => (tracking.upstream || '').startsWith(name + '/'))
            || (remotes.includes('origin') ? 'origin' : remotes[0]);
    }

    function gitSyncHtml(groups) {
        const tracking = state.gitReview.tracking;
        if (!tracking) return '';
        const remote = gitRemoteName(tracking);
        if (!remote) return `<div class="cs-git-local">${esc(tr('codeStudio.gitLocal', 'Local repository · no remote'))}</div>`;
        const offline = !workspaceIsRemote() && state.containerInfo?.network === 'none';
        const upstream = tracking.upstream || '';
        const tracked = upstream.startsWith(remote + '/');
        const detached = !state.gitBranch || !state.gitLog[0]?.hash;
        const target = upstream || state.gitBranch && remote + '/' + state.gitBranch || remote;
        const stats = `↑${Number(tracking.ahead) || 0}  ↓${Number(tracking.behind) || 0}`;
        const action = (id, disabled, icon) => `<button type="button" class="cs-git-tool" data-git-sync="${id}" data-git-write${disabled || offline ? ' data-git-blocked' : ''}>${csIcon(icon, 13)}${esc(gitSyncLabel(id))}</button>`;
        const remotes = tracking.remotes.length > 1
            ? `<select data-git-remote aria-label="${esc(tr('codeStudio.gitRemote', 'Remote repository'))}">${tracking.remotes.map(name => `<option${name === remote ? ' selected' : ''}>${esc(name)}</option>`).join('')}</select>`
            : '';
        return `<div class="cs-git-sync">
            <div class="cs-git-upstream">${remotes}<span title="${esc(target)}">${esc(target)}</span>
                ${offline ? esc(tr('codeStudio.networkOff', 'Network off')) : tracking.gone ? esc(tr('codeStudio.gitGone', 'Upstream missing')) : upstream ? `<b>${stats}</b>` : ''}</div>
            <div class="cs-git-tools">${action('fetch', false, 'fetch')}
                ${upstream ? action('pull', !tracked || detached || tracking.gone || !!state.gitChanges.length, 'pull') : ''}
                ${action(upstream ? 'push' : 'publish', detached || (upstream && !tracked) || groups.conflicts.length, 'push')}</div>
        </div>`;
    }

    async function gitSynchronize(action) {
        const target = state;
        const review = target.gitReview;
        const tracking = review.tracking;
        if (!tracking || !canWrite() || review.busy) return;
        const remote = gitRemoteName(tracking);
        const branch = target.gitBranch;
        const head = target.gitLog[0]?.hash || '';
        const upstream = tracking.upstream || '';
        const label = gitSyncLabel(action);
        if (action === 'pull' && gitNeedsSave()) return;
        if (action === 'push' || action === 'publish') {
            const confirmed = await confirmValue(tr('codeStudio.gitPushConfirm', 'Push {{branch}} ({{hash}}) to {{target}}?', {
                branch, hash: head.slice(0, 8), target: upstream || remote + '/' + branch
            }), { confirmLabel: label, confirmIcon: 'upload' });
            if (!confirmed || !gitOwnerLive(target, review)) return;
        }
        return runWithInstance(target, () => gitMutation(label, () =>
            apiClient.gitSync({ action, remote, branch, head, upstream }), null, action === 'pull'));
    }

    function gitStashSectionHtml(groups) {
        const review = state.gitReview;
        const title = tr('codeStudio.gitStashes', 'Stashes');
        const save = tr('codeStudio.gitStashSave', 'Stash changes');
        const apply = tr('codeStudio.gitStashApply', 'Apply stash');
        const list = (review.stashes || []).map((entry, index) => {
            const detail = [entry.short, gitRelativeDate(entry.date)].filter(Boolean).join(' · ');
            return `<div class="cs-git-stash-row">
                <button type="button" class="cs-git-stash-item" data-git-stash-view="${index}" title="${esc(entry.message)}">
                    <span>${esc(entry.message)}</span><small>${esc(detail)}</small>
                </button>
                <button type="button" class="cs-git-tool" data-git-stash-apply="${index}" data-git-write${state.gitChanges.length ? ' data-git-blocked' : ''} title="${esc(apply)}">${esc(apply)}</button>
            </div>`;
        }).join('');
        const empty = review.stashError ? tr('codeStudio.gitReadFailed', 'Unable to load Git data. Refresh to try again.')
            : review.stashes ? tr('codeStudio.gitNoStashes', 'No stashes yet') : '…';
        const canSave = state.gitChanges.length && !groups.conflicts.length && state.gitLog.length;
        return `<div class="cs-git-section" data-git-section="stash">
            <button type="button" class="cs-git-history-toggle cs-section-head" data-git-stash-toggle aria-expanded="${review.stashOpen}">${csIcon('chevron-down', 12)}<span>${esc(title)}</span></button>
            ${review.stashOpen ? `<div class="cs-git-stashes">
                <button type="button" class="cs-git-tool" data-git-write data-git-stash-save${canSave ? '' : ' data-git-blocked'}>${csIcon('plus', 13)}${esc(save)}</button>
                ${list || `<div class="cs-git-empty">${esc(empty)}</div>`}
            </div>` : ''}
        </div>`;
    }

    async function refreshGitStashes() {
        const target = state;
        const review = target.gitReview;
        if (!gitViewIsVisible(target) || !review.stashOpen || !target.gitIsRepo) return;
        const request = review.stashRequest = Symbol();
        let data;
        try {
            data = await apiClient.gitStashes();
        } catch (_) {
            data = null;
        }
        if (!gitOwnerLive(target, review) || request !== review.stashRequest) return;
        review.stashes = data?.stashes || [];
        review.stashError = !data;
        runWithInstance(target, renderGitPanel);
    }

    async function changeGitStash(entry) {
        const target = state;
        const review = state.gitReview;
        if (!canWrite() || review.busy || gitNeedsSave()) return;
        const label = entry ? tr('codeStudio.gitStashApply', 'Apply stash') : tr('codeStudio.gitStashSave', 'Stash changes');
        const message = entry
            ? tr('codeStudio.gitStashApplyConfirm', 'Restore {{name}} and its staging? The stash will be kept.', { name: entry.message })
            : tr('codeStudio.gitStashConfirm', 'Stash all changes, including new files, and return to the last commit?');
        const confirmed = await confirmValue(message, { confirmLabel: label, confirmIcon: 'check' });
        if (!confirmed || !gitOwnerLive(target, review)) return;
        runWithInstance(target, () => {
            if (gitNeedsSave()) return;
            gitMutation(label, () => apiClient.gitStash(entry ? { action: 'apply', hash: entry.hash } : { action: 'save' }), null, true);
        });
    }

    function wireGitRepository(panel) {
        panel.querySelector('[data-git-remote]')?.addEventListener('change', bind(event => {
            state.gitReview.remote = event.target.value;
            renderGitPanel();
        }));
        panel.querySelectorAll('[data-git-sync]').forEach(button =>
            button.addEventListener('click', bind(() => gitSynchronize(button.dataset.gitSync))));
        panel.querySelector('[data-git-stash-toggle]')?.addEventListener('click', bind(() => {
            state.gitReview.stashOpen = !state.gitReview.stashOpen;
            renderGitPanel();
            refreshGitStashes();
        }));
        panel.querySelector('[data-git-stash-save]')?.addEventListener('click', bind(() => changeGitStash()));
        panel.querySelectorAll('[data-git-stash-view]').forEach(button =>
            button.addEventListener('click', bind(() => openGitStash(state.gitReview.stashes[button.dataset.gitStashView]))));
        panel.querySelectorAll('[data-git-stash-apply]').forEach(button =>
            button.addEventListener('click', bind(() => changeGitStash(state.gitReview.stashes[button.dataset.gitStashApply]))));
    }

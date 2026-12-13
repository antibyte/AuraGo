    // Source Control panel of Code Studio: staged and unstaged groups, commit, repository init
    // and the branch menu. History, the commit tab and the blame gutter live in git-history.js.

    function gitBranchIconMarkup(size) {
        const pixels = Number(size) || 14;
        return `<svg viewBox="0 0 16 16" width="${pixels}" height="${pixels}" fill="currentColor" aria-hidden="true" focusable="false"><path d="M11.75 2.5a.75.75 0 100 1.5.75.75 0 000-1.5zm-2.25.75a2.25 2.25 0 113 2.122V6.5a2 2 0 01-2 2H7.5v1.128a2.251 2.251 0 11-1.5 0V5.372a2.25 2.25 0 111.5 0v1.878h3a.5.5 0 00.5-.5v-1.128A2.251 2.251 0 019.5 3.25zM4.25 3.5a.75.75 0 100 1.5.75.75 0 000-1.5zM4.25 12a.75.75 0 100 1.5.75.75 0 000-1.5z"/></svg>`;
    }

    function gitChangeIsStaged(change) {
        return change.staged === true || change.staged === 'true';
    }

    // One status entry with the porcelain index (X) and worktree (Y) characters. Entries
    // without them (older servers, test fixtures) are derived from status and staged.
    function normalizeGitChange(raw) {
        const change = raw || {};
        const status = String(change.status || '');
        let index = typeof change.index === 'string' && change.index.length === 1 ? change.index : '';
        let worktree = typeof change.worktree === 'string' && change.worktree.length === 1 ? change.worktree : '';
        if (!index || !worktree) {
            if (status === '??') {
                index = '?';
                worktree = '?';
            } else if (gitChangeIsStaged(change)) {
                index = status.charAt(0) || 'M';
                worktree = ' ';
            } else {
                index = ' ';
                worktree = status.charAt(0) || 'M';
            }
        }
        const conflict = ['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU'].includes(index + worktree);
        return { path: String(change.path || ''), original: change.original_path || '', status, index, worktree, conflict };
    }

    // A file that is staged and changed again in the work tree is listed in both groups.
    function gitChangeGroups() {
        const staged = [];
        const changes = [];
        const conflicts = [];
        (state.gitChanges || []).forEach(raw => {
            const change = normalizeGitChange(raw);
            if (!change.path) return;
            if (change.conflict) {
                conflicts.push(change);
                return;
            }
            if (change.index !== ' ' && change.index !== '?') staged.push(change);
            if (change.worktree !== ' ') changes.push(change);
        });
        return { staged, changes, conflicts };
    }

    function gitChangeUntracked(change) {
        return change.index === '?' && change.worktree === '?';
    }

    function gitStatusCode(change, staged) {
        if (gitChangeUntracked(change)) return 'U';
        return staged ? change.index : change.worktree;
    }

    function gitStatusClass(code) {
        if (code === 'U' || code === '??') return 'untracked';
        if (code === 'M') return 'modified';
        if (code === 'A') return 'added';
        if (code === 'D') return 'deleted';
        return 'renamed';
    }

    function gitRowButton(attribute, value, label, glyph) {
        const valueHtml = value === null ? '' : `="${esc(value)}"`;
        return `<button type="button" class="cs-git-row-action" ${attribute}${valueHtml} data-git-write title="${esc(label)}" aria-label="${esc(label)}">${esc(glyph)}</button>`;
    }

    function gitChangeRowHtml(change, staged) {
        const code = change.conflict ? '!' : gitStatusCode(change, staged);
        const trimmed = change.path.replace(/\/+$/, '');
        const slash = trimmed.lastIndexOf('/');
        const name = trimmed.slice(slash + 1) + (trimmed.length < change.path.length ? '/' : '');
        const dir = change.original && staged ? '← ' + change.original : slash > 0 ? trimmed.slice(0, slash) : '';
        const open = tr('desktop.file_dialog_open', 'Open');
        const actions = change.conflict
            ? gitRowButton('data-git-resolve', change.path, tr('codeStudio.gitResolve', 'Mark as resolved'), '✓')
            : staged
            ? gitRowButton('data-git-unstage', change.path, tr('codeStudio.gitUnstage', 'Unstage Changes'), '−')
            : gitRowButton('data-git-discard', change.path, tr('codeStudio.discardChanges', 'Discard Changes'), '↶')
                + gitRowButton('data-git-stage', change.path, tr('codeStudio.gitStage', 'Stage Changes'), '+');
        return `<div class="cs-git-change-row${change.conflict ? ' is-conflict' : ''}">
                <button type="button" class="cs-git-change" data-git-file="${esc(change.path)}" data-git-staged="${staged ? 'true' : 'false'}" title="${esc(change.path)}">
                    <span class="cs-git-status ${change.conflict ? 'conflict' : gitStatusClass(code)}">${esc(code)}</span>
                    <span class="cs-git-filename">${esc(name)}</span>
                    ${dir ? `<span class="cs-git-dir">${esc(dir)}</span>` : ''}
                </button>
                <span class="cs-git-row-actions">
                    ${code !== 'D' && change.worktree !== 'D' && !change.path.endsWith('/') ? `<button type="button" class="cs-git-row-action" data-git-open="${esc(change.path)}" title="${esc(open)}" aria-label="${esc(open)}">↗</button>` : ''}
                    ${actions}</span>
            </div>`;
    }

    function gitGroupHtml(kind, title, changes, staged) {
        const bulk = kind === 'conflicts' ? '' : staged
            ? gitRowButton('data-git-unstage-all', null, tr('codeStudio.gitUnstageAll', 'Unstage All Changes'), '−')
            : gitRowButton('data-git-stage-all', null, tr('codeStudio.gitStageAll', 'Stage All Changes'), '+');
        const visible = gitMatchingFiles(changes);
        const rows = visible.length
            ? visible.map(change => gitChangeRowHtml(change, staged)).join('')
            : `<div class="cs-git-empty">${esc(changes.length ? tr('codeStudio.noResults', 'No results found') : tr('codeStudio.noChanges', 'No changes'))}</div>`;
        return `<div class="cs-git-section" data-git-section="${kind}">
                <div class="cs-git-section-head"><span class="cs-git-section-title">${esc(title)}</span><span class="cs-git-count">${visible.length === changes.length ? changes.length : visible.length + '/' + changes.length}</span>${visible.length && bulk && !state.gitReview.filter ? `<span class="cs-git-section-actions">${bulk}</span>` : ''}</div>
                <div class="cs-git-changes">${rows}</div>
            </div>`;
    }

    function renderGitPanel() {
        const panel = shellPart('[data-git-panel]');
        if (!panel) return;
        if (!state.gitVisible) {
            panel.hidden = true;
            return;
        }
        panel.hidden = false;
        // A refresh re-renders the panel: the commit message keeps focus and caret, the list its scroll position.
        const focused = document.activeElement;
        const restore = gitPanelFocus(panel, focused);
        const scrollTop = panel.scrollTop;
        const head = `<div class="cs-git-head">
            <strong>${esc(tr('codeStudio.gitPanel', 'Source Control'))}</strong>
            <button type="button" class="cs-icon-button" data-git-refresh title="${esc(tr('codeStudio.refresh', 'Refresh'))}">${iconMarkup('refresh', 'R', 'cs-icon-button-icon', 14)}</button>
            <button type="button" class="cs-icon-button" data-git-close title="${esc(tr('codeStudio.closeTab', 'Close'))}">${iconMarkup('x', 'X', 'cs-icon-button-icon', 14)}</button>
        </div><div class="cs-git-progress" data-git-progress role="status" hidden></div>`;
        if (workspaceIsRemote() && !workspaceHas('git')) {
            // Plan C: the host reported no git; there is nothing to initialise either.
            panel.innerHTML = `${head}
                <div class="cs-git-init cs-ws-git-missing" data-ws-git-missing>
                    <p><strong>${esc(tr('codeStudio.workspaceGitMissing', 'Git is not installed on {{host}}', { host: workspaceHostLabel() }))}</strong></p>
                    <button type="button" class="cs-button" data-ws-git-reconnect>${esc(tr('codeStudio.workspaceReconnect', 'Reconnect'))}</button>
                </div>`;
            wireGitPanel(panel);
            const reconnect = panel.querySelector('[data-ws-git-reconnect]');
            if (reconnect) reconnect.addEventListener('click', bind(() => workspaceReconnect()));
            updatePolicyControls();
            return;
        }
        if (state.gitReview.error || state.gitIsRepo === null) {
            panel.innerHTML = head + `<div class="cs-git-empty" role="status">${esc(state.gitReview.error || '…')}</div>`;
        } else if (state.gitIsRepo === false) {
            panel.innerHTML = `${head}
                <div class="cs-git-init">
                    <p>${esc(tr('codeStudio.noRepo', 'No git repository'))}</p>
                    <button type="button" class="cs-button primary" data-git-init data-git-write>${esc(tr('codeStudio.gitInitRepo', 'Initialize Repository'))}</button>
                </div>`;
        } else {
            const groups = gitChangeGroups();
            const filter = tr('codeStudio.filterTabs', 'Filter by file name or path');
            const conflicts = groups.conflicts.length ? gitGroupHtml('conflicts', tr('codeStudio.gitConflicts', 'Merge conflicts'), groups.conflicts, false) : '';
            const branchHtml = state.gitIsRepo === true
                ? `<button type="button" class="cs-git-branch" data-git-branch title="${esc(tr('codeStudio.gitBranchMenu', 'Switch, create or delete branches'))}">${gitBranchIconMarkup(14)}<span>${esc(state.gitBranch || tr('codeStudio.gitDetached', 'Detached HEAD'))}</span></button>`
                : '';
            const identityHtml = state.gitIdentityPrompt ? `<form class="cs-git-identity" data-git-identity>
                    <p>${esc(tr('codeStudio.gitIdentityHint', 'Git needs your name and email for this repository.'))}</p>
                    <input name="name" value="${esc(state.gitIdentityName || '')}" placeholder="${esc(tr('codeStudio.identityName', 'Your name'))}" autocomplete="name" maxlength="200" required>
                    <input name="email" type="email" value="${esc(state.gitIdentityEmail || '')}" placeholder="${esc(tr('codeStudio.identityEmail', 'Your email'))}" autocomplete="email" maxlength="200" required>
                    <button type="submit" class="cs-button">${esc(tr('codeStudio.saveIdentity', 'Save identity'))}</button>
                </form>` : '';
            panel.innerHTML = `${head}
                ${branchHtml}
                ${gitSyncHtml(groups)}
                <div class="cs-git-commit-area">
                    <textarea class="cs-git-commit-msg" data-git-commit-msg placeholder="${esc(tr('codeStudio.commitMessage', 'Commit message...'))}" rows="3">${esc(state.gitCommitMessage || '')}</textarea>
                    <div class="cs-git-commit-actions">
                        <button type="button" class="cs-button primary" data-git-commit aria-keyshortcuts="Control+Enter Meta+Enter"${conflicts || (!groups.staged.length && !groups.changes.length) ? ' data-git-blocked' : ''}>${esc(tr('codeStudio.commit', 'Commit'))}${groups.staged.length ? ' · ' + groups.staged.length : ''}</button>
                        <kbd>Ctrl ↵</kbd>
                    </div>
                    ${identityHtml}
                </div>
                ${state.gitChanges.length || state.gitReview.filter ? `<input class="cs-git-filter" data-git-filter type="search" value="${esc(state.gitReview.filter)}" placeholder="${esc(filter)}" aria-label="${esc(filter)}">` : ''}
                ${conflicts}
                ${groups.staged.length ? gitGroupHtml('staged', tr('codeStudio.gitStagedChanges', 'Staged Changes'), groups.staged, true) : ''}
                ${gitGroupHtml('changes', tr('codeStudio.changes', 'Changes'), groups.changes, false)}
                ${gitStashSectionHtml(groups)}
                ${state.gitIsRepo === true ? gitHistorySectionHtml() : ''}`;
        }
        wireGitPanel(panel);
        panel.scrollTop = scrollTop;
        updatePolicyControls();
        restore();
    }

    function wireGitPanel(panel) {
        const onClick = (selector, handler) => {
            const element = panel.querySelector(selector);
            if (element) element.addEventListener('click', bind(handler));
        };
        onClick('[data-git-close]', toggleGitPanel);
        onClick('[data-git-refresh]', refreshGitStatus);
        onClick('[data-git-init]', initGitRepository);
        onClick('[data-git-commit]', commitGitChanges);
        onClick('[data-git-stage-all]', () => stageGitPaths(gitChangeGroups().changes.map(change => change.path)));
        onClick('[data-git-unstage-all]', () => unstageGitPaths(gitChangeGroups().staged.map(change => change.path)));
        wireGitFilter(panel, '[data-git-filter]', 'filter');
        wireGitRepository(panel);
        const branch = panel.querySelector('[data-git-branch]');
        if (branch) branch.addEventListener('click', bind(() => {
            const rect = branch.getBoundingClientRect();
            showGitBranchMenu(rect.left, rect.bottom + 2);
        }));
        const messageBox = panel.querySelector('[data-git-commit-msg]');
        if (messageBox) messageBox.addEventListener('input', bind(() => {
            state.gitCommitMessage = messageBox.value;
        }));
        messageBox?.addEventListener('keydown', bind(event => {
            if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || event.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            panel.querySelector('[data-git-commit]')?.click();
        }));
        const identityForm = panel.querySelector('[data-git-identity]');
        identityForm?.addEventListener('input', bind(() => {
            state.gitIdentityName = identityForm.elements.namedItem('name').value;
            state.gitIdentityEmail = identityForm.elements.namedItem('email').value;
        }));
        if (identityForm) identityForm.addEventListener('submit', bind(event => {
            event.preventDefault();
            saveGitIdentity(new FormData(event.currentTarget));
        }));
        panel.querySelectorAll('[data-git-file]').forEach(btn => {
            btn.addEventListener('click', bind(() => openGitDiff(btn.dataset.gitFile, btn.dataset.gitStaged === 'true')));
        });
        panel.querySelectorAll('[data-git-open]').forEach(btn => {
            btn.addEventListener('click', bind(() => openGitSource(btn.dataset.gitOpen)));
        });
        panel.querySelectorAll('[data-git-resolve]').forEach(btn => {
            btn.addEventListener('click', bind(() => resolveGitConflict(btn.dataset.gitResolve)));
        });
        panel.querySelectorAll('[data-git-stage]').forEach(btn => {
            btn.addEventListener('click', bind(() => stageGitPaths([btn.dataset.gitStage])));
        });
        panel.querySelectorAll('[data-git-unstage]').forEach(btn => {
            btn.addEventListener('click', bind(() => unstageGitPaths([btn.dataset.gitUnstage])));
        });
        panel.querySelectorAll('[data-git-discard]').forEach(btn => {
            btn.addEventListener('click', bind(() => discardGitChange(btn.dataset.gitDiscard)));
        });
        wireGitHistorySection(panel);
    }

    function toggleGitPanel() {
        state.gitVisible = !state.gitVisible;
        const root = ensureShellRoot();
        if (root) root.dataset.git = state.gitVisible ? 'visible' : 'hidden';
        if (state.gitVisible && state.agentVisible && root.clientWidth <= 840) toggleAgentPanel();
        renderGitPanel();
        if (state.gitVisible) refreshGitStatus();
        renderActivityBar();
        renderWindowMenus();
        scheduleTerminalFit();
    }

    function scheduleGitRefresh() {
        const instance = state;
        clearTimeout(instance.gitRefreshTimer);
        instance.gitRefreshTimer = setTimeout(bindInstance(instance, () => {
            instance.gitRefreshTimer = null;
            refreshGitStatus();
        }), 200);
    }

    async function refreshGitStatus(owner) {
        const target = state;
        if (!isLiveInstance(target) || (target.gitReview.busy && target.gitReview !== owner)) return;
        const request = target.gitRequest = Symbol();
        const available = workspaceHas('git', target);
        let result;
        try {
            if (available) result = await apiClient.gitStatus();
        } catch (_) {
            result = null;
        }
        if (!isLiveInstance(target) || target.gitRequest !== request) return;
        runWithInstance(target, () => {
            const review = target.gitReview;
            const failed = available && (!result || result.status_failed);
            review.error = failed ? tr('codeStudio.gitReadFailed', 'Unable to load Git data. Refresh to try again.') : '';
            state.gitIsRepo = failed || !result ? null : result.is_repo !== false;
            state.gitBranch = result?.branch || '';
            state.gitChanges = !failed && Array.isArray(result?.changes) ? result.changes : [];
            state.gitLog = Array.isArray(result?.log) ? result.log : [];
            review.tracking = result?.tracking || null;
            refreshGitMarkers();
            renderGitPanel();
            renderActivityBar();
            renderStatus();
            if (!state.gitIsRepo) return;
            refreshGitHistory();
            refreshGitStashes();
            refreshGitReviews();
            state.openTabs.forEach(tab => {
                if (tab.blameOn && !tab.modified) refreshGitBlame(tab);
            });
        });
    }

    async function commitGitChanges() {
        const target = state;
        const review = target.gitReview;
        if (!canWrite(target) || review.busy || !target.gitIsRepo) return;
        const msgInput = shellPart('[data-git-commit-msg]');
        const draft = msgInput ? msgInput.value : state.gitCommitMessage || '';
        const message = draft.trim();
        state.gitCommitMessage = draft;
        if (!message) {
            msgInput?.focus();
            flashStatus(tr('codeStudio.commitMessage', 'Commit message...'));
            return;
        }
        const groups = gitChangeGroups();
        if (groups.conflicts.length || !groups.staged.length && !groups.changes.length) return;
        const addAll = !groups.staged.length;
        const label = tr('codeStudio.commit', 'Commit');
        if (addAll) {
            if (gitNeedsSave()) return;
            const confirmed = await confirmValue(tr('codeStudio.gitStageAllAndCommit', 'Stage all changes and commit?'), { confirmLabel: label, confirmIcon: 'check-square' });
            if (!confirmed || !gitOwnerLive(target, review) || target.gitCommitMessage !== draft) return;
        }
        return runWithInstance(target, () => gitMutation(label, () => apiClient.gitCommit(message, { addAll }), result => {
            flashStatus(tr('codeStudio.committed', 'Committed') + ' · ' + (result.hash || '').slice(0, 7), 4000);
            if (state.gitCommitMessage === draft) {
                state.gitCommitMessage = '';
                const box = shellPart('[data-git-commit-msg]');
                if (box) box.value = '';
            }
            state.gitIdentityPrompt = false;
        }));
    }

    // git_identity_required leaves the draft intact while the local identity is saved.
    function saveGitIdentity(formData) {
        const name = String(formData.get('name') || '').trim();
        const email = String(formData.get('email') || '').trim();
        if (!name || !email) {
            flashStatus(tr('codeStudio.gitIdentityHint', 'Git needs your name and email for this repository.'));
            return;
        }
        const label = tr('codeStudio.saveIdentity', 'Save identity');
        return gitMutation(label, () => apiClient.gitIdentity(name, email), () => {
            state.gitIdentityPrompt = false;
            flashStatus(label + ' ✓');
            renderGitPanel();
        });
    }

    function runGitPathAction(action, paths) {
        const list = [...new Set((paths || []).filter(Boolean))];
        if (!list.length) return false;
        const discard = action === 'discard';
        const stage = action === 'stage';
        const label = stage ? tr('codeStudio.gitStage', 'Stage changes') : discard ? tr('codeStudio.discardChanges', 'Discard changes') : tr('codeStudio.gitUnstage', 'Unstage changes');
        const request = stage ? apiClient.gitStage : discard ? apiClient.gitDiscard : apiClient.gitUnstage;
        return gitMutation(label, () => request(list), () => {
            if (discard) {
                const untracked = new Set(gitChangeGroups().changes.filter(gitChangeUntracked).map(change => change.path));
                lspNotifyFilesChanged(list.map(path => ({ path, type: untracked.has(path) ? 3 : 2 })));
                refreshGitWorkspaceView();
            }
            flashStatus(label + ' ✓', 3000);
        });
    }

    function stageGitPaths(paths) {
        return runGitPathAction('stage', paths);
    }

    function unstageGitPaths(paths) {
        // A staged rename changes both the source and destination in the index.
        const files = state.gitReview.files;
        return runGitPathAction('unstage', paths.flatMap(path => {
            const change = files.get(WORKSPACE_ROOT + '/' + path);
            return change?.index === 'R' && change.original ? [path, change.original] : [path];
        }));
    }

    async function resolveGitConflict(path) {
        const target = state;
        const review = target.gitReview;
        if (!canWrite() || gitNeedsSave(path)) return;
        const confirmed = await confirmValue(tr('codeStudio.gitResolveConfirm', 'Stage the saved resolution of {{path}}?', { path }),
            { confirmLabel: tr('codeStudio.gitResolve', 'Mark as resolved'), confirmIcon: 'check-square' });
        if (!confirmed || !gitOwnerLive(target, review)) return;
        runWithInstance(target, () => {
            if (!gitNeedsSave(path) && review.files.get(WORKSPACE_ROOT + '/' + path)?.conflict) stageGitPaths([path]);
        });
    }

    async function discardGitChange(path) {
        const target = state;
        const review = target.gitReview;
        if (!canWrite() || !path || gitNeedsSave(path)) return;
        const change = gitChangeGroups().changes.find(item => item.path === path);
        if (!change) return;
        const message = gitChangeUntracked(change)
            ? tr('codeStudio.gitDiscardUntrackedConfirm', 'The untracked file {{name}} will be deleted. This cannot be undone.', { name: path })
            : tr('codeStudio.gitDiscardConfirm', 'Discard the changes in {{name}}? This cannot be undone.', { name: path });
        const confirmed = await confirmValue(message, { confirmLabel: tr('codeStudio.discard', 'Discard'), confirmIcon: 'x' });
        if (!confirmed || !gitOwnerLive(target, review)) return;
        return runWithInstance(target, () => !gitNeedsSave(path) && runGitPathAction('discard', [path]));
    }

    function initGitRepository() {
        return gitMutation(tr('codeStudio.gitInitRepo', 'Initialize repository'), apiClient.gitInit, () =>
            flashStatus(tr('codeStudio.gitInitialized', 'Initialized an empty Git repository'), 4000));
    }

    function showGitError(err) {
        const message = gitErrorMessage(err).trim();
        if (!message) return;
        appendOutput(message, 'git');
        setActivePanel('output');
        flashStatus(message.split('\n')[0], 8000);
    }

    // reloadCleanTabFromDisk skips pending saves, edits and virtual tabs.
    async function refreshGitWorkspaceView() {
        const target = state;
        const review = target.gitReview;
        const request = review.treeRequest = Symbol();
        const current = () => gitOwnerLive(target, review) && review.treeRequest === request;
        target.openTabs.forEach(tab => { reloadCleanTabFromDisk(target, tab); });
        await runAsyncStep(target, () => refreshFiles(target.currentPath));
        for (const dir of [...target.expandedDirs]) {
            if (!current()) return;
            if (dir === target.currentPath) continue;
            try {
                const result = await runAsyncStep(target, () => apiClient.files(dir));
                if (!current()) return;
                target.treeCache[dir] = sortTreeEntries(result.files || []);
            } catch (_) {
                if (!current()) return;
                delete target.treeCache[dir];
                target.expandedDirs.delete(dir);
            }
        }
        if (current()) runWithInstance(target, renderSidebar);
    }

    async function showGitBranchMenu(x, y) {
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
        if (!gitOwnerLive(target, review)) return;
        runWithInstance(target, () => {
            const current = String(result && result.current || '');
            const local = (result && Array.isArray(result.branches) ? result.branches : [])
                .map(name => String(name || '').trim())
                .filter(name => name && !name.startsWith('remotes/') && !name.startsWith('(') && !name.startsWith('+ '));
            const writable = canWrite() && !review.busy;
            const items = local.map((name, index) => ({
                id: 'git-branch-switch-' + index, label: name, icon: 'network', checked: name === current,
                disabled: !writable || name === current, action: bind(() => review === state.gitReview && changeGitBranch(name, 'switch'))
            }));
            if (items.length) items.push({ separator: true });
            items.push({ id: 'git-branch-create', label: tr('codeStudio.gitCreateBranch', 'Create new branch...'), icon: 'file-plus', disabled: !writable, action: bind(() => review === state.gitReview && createGitBranch()) });
            // The current branch is never offered for deletion.
            const removable = local.filter(name => name !== current);
            if (removable.length) items.push({ separator: true });
            removable.forEach((name, index) => items.push({
                id: 'git-branch-delete-' + index, label: tr('codeStudio.gitDeleteBranch', 'Delete branch {{name}}', { name }), icon: 'trash',
                disabled: !writable, action: bind(() => review === state.gitReview && deleteGitBranch(name))
            }));
            showStudioContextMenu(x, y, items);
        });
    }

    function changeGitBranch(name, action) {
        if (!name || (action === 'switch' && gitNeedsSave())) return false;
        return gitMutation(name, () => apiClient.gitBranch(name, action), result => {
            const message = action === 'delete'
                ? tr('codeStudio.gitBranchDeleted', 'Deleted branch {{name}}', { name })
                : tr('codeStudio.gitSwitchedBranch', 'Switched to {{name}}', { name: result && result.current || name });
            flashStatus(message, 4000);
            state.gitReview.remote = '';
        }, action !== 'delete');
    }

    async function createGitBranch() {
        const target = state;
        const review = target.gitReview;
        if (!canWrite(target)) return;
        const name = String(await promptValue(tr('codeStudio.gitNewBranchName', 'New branch name'), '') || '').trim();
        if (!name || !gitOwnerLive(target, review)) return;
        await runWithInstance(target, () => changeGitBranch(name, 'create'));
    }

    async function deleteGitBranch(name) {
        const target = state;
        const review = target.gitReview;
        if (!canWrite(target) || !name || name === target.gitBranch) return;
        const confirmed = await confirmValue(tr('codeStudio.gitDeleteBranchConfirm', 'Delete branch {{name}}? Git refuses to delete branches that are not merged.', { name }));
        if (!confirmed || !gitOwnerLive(target, review)) return;
        await runWithInstance(target, () => changeGitBranch(name, 'delete'));
    }

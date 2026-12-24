    // Stashes: changes put aside. Saving needs no question, the notice brings the changes back; deleting one can be undone too.

    registerStudioCommands('git', [
        ['git-stash', () => tr('codeStudio.gitStashCommand', 'Git: Stash changes'), { icon: 'stash', writes: true, why: gitWhy(gitStashReason), when: () => gitCanStash(), run: () => saveGitStash() }],
        ['git-stash-named', () => tr('codeStudio.gitStashNamedCommand', 'Git: Stash changes with a name...'), { icon: 'stash', writes: true, why: gitWhy(gitStashReason), when: () => gitCanStash(), run: () => nameGitStash() }]
    ]);

    function gitCanStash() {
        return state.gitIsRepo === true && state.gitChanges.length > 0 && state.gitLog.length > 0 && !gitChangeGroups().conflicts.length;
    }

    function gitStashReason() {
        return gitChangeGroups().conflicts.length ? tr('codeStudio.gitConflictsFirst', 'Resolve the conflicts first') : tr('codeStudio.gitNothingToStash', 'There are no changes to put aside.');
    }

    function buildGitStashes(host) {
        const title = tr('codeStudio.gitStashes', 'Stashes');
        const { element, body } = gitSection(host, 'stash', title, [['stash-save', 'plus', () => saveGitStash()]], { closed: true });
        body.setAttribute('role', 'grid');
        body.setAttribute('aria-label', title);
        const empty = document.createElement('div');
        empty.className = 'cs-git-empty';
        empty.dataset.gitStashEmpty = '';
        body.after(empty);
        const list = createRowList(body, {
            scroller: host, create: createGitStashRow, update: updateGitStashRow, activate: item => openGitStash(item.entry), leave: step => leaveGitList('stash', step),
            emptied: () => leaveGitList('stash', -1), menu: (event, item) => openMenu(event, gitStashItems(item.entry)),
            key: (event, item) => {
                if (event.key !== 'Delete' || event.ctrlKey || event.shiftKey || event.altKey) return false;
                deleteGitStash(item.entry);
                return true;
            }
        });
        list.element = element;
        state.gitLists.stash = list;
    }

    // The list is read when it is open, and once to know how many there are.
    async function refreshGitStashes() {
        const target = state;
        const review = target.gitReview;
        if (!gitViewIsVisible(target) || !target.gitIsRepo || (review.stashes && !review.stashesOld)) return;
        const request = review.stashRequest = Symbol();
        review.stashesOld = false;
        const data = await apiClient.gitStashes().catch(() => null);
        if (!gitOwnerLive(target, review) || request !== review.stashRequest) return;
        review.stashes = data && data.stashes || review.stashes || [];
        review.stashError = !data;
        runWithInstance(target, renderGitStashes);
    }

    function renderGitStashes() {
        const list = state.gitLists && state.gitLists.stash;
        if (!list) return;
        const { stashes, stashError } = state.gitReview;
        const count = stashes ? stashes.length : 0;
        // Without changes and without stashes there is nothing here to do.
        list.element.hidden = !state.gitLog.length || (!count && !stashError && !state.gitChanges.length);
        const badge = list.element.querySelector('.cs-count');
        setText(badge, String(count));
        badge.hidden = !count;
        const save = list.element.querySelector('[data-git-stash-save]');
        setGitTitle(save, tr('codeStudio.gitStashPut', 'Stash changes'));
        setAttribute(save, 'data-git-blocked', gitCanStash() ? null : gitStashReason());
        const empty = list.element.querySelector('[data-git-stash-empty]');
        const body = list.element.querySelector('[data-git-rows]');
        empty.hidden = body.hidden || !!count;
        setText(empty, stashError ? tr('codeStudio.gitStashFailed', 'The stashes could not be read.') : tr('codeStudio.gitNoStashes', 'No stashes yet'));
        list.set((stashes || []).map(entry => ({ key: entry.hash, entry })));
        updateGitControls();
    }

    function createGitStashRow() {
        const row = document.createElement('div');
        row.className = 'cs-row cs-git-row';
        row.setAttribute('role', 'row');
        row.innerHTML = `<span class="cs-git-file" role="gridcell"><span class="cs-git-badge">${csIcon('stash', 14)}</span><span class="cs-git-name"></span></span><span class="cs-git-date" role="gridcell"></span><span class="cs-git-row-actions" role="gridcell"></span>`;
        const host = row.querySelector('.cs-git-row-actions');
        [['stash-apply', 'stash-apply', tr('codeStudio.gitStashApply', 'Apply stash'), entry => applyGitStash(entry)], ['stash-drop', 'trash', tr('codeStudio.gitStashDrop', 'Delete stash'), entry => deleteGitStash(entry)]].forEach(([id, icon, title, run]) => {
            const button = studioButton('cs-iconbtn is-small', () => run(row.csEntry));
            button.tabIndex = -1;
            button.dataset.gitWrite = '';
            button.setAttribute('data-git-' + id, '');
            button.innerHTML = csIcon(icon, 14);
            setGitTitle(button, title);
            host.append(button);
        });
        return row;
    }

    function updateGitStashRow(row, { entry }) {
        row.csEntry = entry;
        row.classList.toggle('is-active', gitRowIsOpen(tab => tab.kind === 'diff' && tab.stashHash === entry.hash));
        setAttribute(row, 'data-git-stash-view', entry.hash);
        setAttribute(row, 'title', `${entry.message}\n${gitAbsoluteDate(entry.date)}`);
        setText(row.querySelector('.cs-git-name'), GIT_MODEL.stashName(entry.message));
        setText(row.querySelector('.cs-git-date'), gitRelativeDate(entry.date));
        setAttribute(row.querySelector('[data-git-stash-apply]'), 'data-git-blocked', state.gitChanges.length ? tr('codeStudio.gitStashNeedsClean', 'Commit or stash your open changes first.') : null);
    }

    function gitStashItems(entry) {
        const reason = gitBlockedReason();
        const blocked = reason || (state.gitChanges.length ? tr('codeStudio.gitStashNeedsClean', 'Commit or stash your open changes first.') : '');
        return [
            { label: tr('codeStudio.gitShowChanges', 'Show changes'), icon: 'diff', run: () => openGitStash(entry) },
            { type: 'separator' },
            { label: tr('codeStudio.gitStashPop', 'Apply and delete stash'), icon: 'stash-apply', disabled: !!blocked, reason: blocked, run: () => applyGitStash(entry, true) },
            { label: tr('codeStudio.gitStashApply', 'Apply stash'), icon: 'stash-apply', disabled: !!blocked, reason: blocked, run: () => applyGitStash(entry) },
            { type: 'separator' },
            { label: tr('codeStudio.gitStashDrop', 'Delete stash'), icon: 'trash', danger: true, disabled: !!reason, reason, run: () => deleteGitStash(entry) }
        ];
    }

    async function nameGitStash() {
        const target = state;
        const review = target.gitReview;
        const name = String(await promptValue(tr('codeStudio.gitStashName', 'Name of the stash'), '') || '').trim();
        if (name && gitOwnerLive(target, review)) await runWithInstance(target, () => saveGitStash(name));
    }

    async function newestGitStash() {
        const data = await apiClient.gitStashes();
        return data && data.stashes && data.stashes[0] || null;
    }

    // Puts the open changes aside. Resolves with their stash, with null when Git had nothing to put aside, as with changes
    // inside a submodule: the newest stash is then an older one that nobody may apply or drop. undefined: put aside, but the
    // list could not be read.
    async function putGitAside(message) {
        const ask = gitSteps();
        const before = await ask(newestGitStash);
        await ask(() => apiClient.gitStash({ action: 'save', message }));
        const stash = await ask(newestGitStash).catch(err => {
            if (err && err.code === 'workspace_changed') throw err;
            return undefined;
        });
        return stash && before && stash.hash === before.hash ? null : stash;
    }

    async function saveGitStash(name = '') {
        if (state.gitReview.moving) return gitWhenFree(() => saveGitStash(name));
        const target = state;
        const review = target.gitReview;
        if (gitBlockedReason() || !gitCanStash() || gitNeedsSave(null, () => saveGitStash(name))) return false;
        const files = state.gitChanges.length;
        const root = state.gitRepository;
        let saved = null;
        const done = await gitMutation(tr('codeStudio.gitStashing', 'Putting changes aside'), async () => {
            saved = await putGitAside(name);
        }, null, { files: true });
        if (!done || !gitOwnerLive(target, review)) return done;
        if (saved === null) {
            runWithInstance(target, () => showNotice({
                tone: 'warning', text: tr('codeStudio.gitStashNothing', 'Git had nothing to put aside'), detail: tr('codeStudio.gitStashNothingHint', 'Changes inside a submodule stay there. Commit or stash them in the submodule.')
            }));
            return false;
        }
        runWithInstance(target, () => showNotice({
            tone: 'success', text: files === 1 ? tr('codeStudio.gitStashedOne', 'Put aside: the changes of one file') : tr('codeStudio.gitStashed', 'Put aside: the changes of {{count}} files', { count: files }),
            actions: saved ? [{ id: 'undo', icon: 'undo', label: tr('codeStudio.undo', 'Undo'), run: () => withGitRepository(root, () => applyGitStash(saved, true)) }] : []
        }));
        return done;
    }

    // drop: the stash is deleted once its changes are back.
    async function applyGitStash(entry, drop) {
        const target = state;
        const review = target.gitReview;
        const root = target.gitRepository;
        if (gitBlockedReason() || gitNeedsSave(null, () => applyGitStash(entry, drop))) return false;
        if (state.gitChanges.length) {
            showGitNote({ tone: 'warning', text: tr('codeStudio.gitStashNeedsClean', 'Commit or stash your open changes first.') });
            return false;
        }
        const ask = gitSteps();
        const done = await gitMutation(tr('codeStudio.gitUnstashing', 'Bringing changes back'), async () => {
            await ask(() => apiClient.gitStash({ action: 'apply', hash: entry.hash }));
            if (drop) await ask(() => dropGitStash(entry));
        }, null, { files: true });
        if (!done || !gitOwnerLive(target, review)) return done;
        runWithInstance(target, () => showNotice({
            tone: 'success', text: tr('codeStudio.gitStashApplied', 'The changes are back'), detail: drop ? '' : tr('codeStudio.gitStashKept', 'The stash is still in the list.'),
            actions: drop ? [] : [{ id: 'drop', icon: 'trash', label: tr('codeStudio.gitStashDrop', 'Delete stash'), run: () => withGitRepository(root, () => deleteGitStash(entry)) }]
        }));
        return done;
    }

    // Git numbers stashes, and another program may have added one: the number is only used after its hash was checked, and only
    // in the repository it was read from.
    async function dropGitStash(entry) {
        const ask = gitSteps();
        const data = await apiClient.gitStashes();
        const index = (data && data.stashes || []).findIndex(item => item.hash === entry.hash);
        if (index < 0) throw Object.assign(new Error('git_target_changed'), { code: 'git_target_changed' });
        await ask(() => gitCommand(['stash', 'drop', `stash@{${index}}`]));
    }

    async function deleteGitStash(entry) {
        const target = state;
        const review = target.gitReview;
        const root = target.gitRepository;
        if (gitBlockedReason()) return false;
        const done = await gitMutation(tr('codeStudio.gitStashDrop', 'Delete stash'), () => dropGitStash(entry));
        if (!done || !gitOwnerLive(target, review)) return done;
        // Git keeps the commit of a deleted stash for a while, so it can be put on the list again.
        runWithInstance(target, () => showNotice({
            text: tr('codeStudio.gitStashDropped', 'Stash deleted: {{name}}', { name: GIT_MODEL.stashName(entry.message) }),
            actions: [{ id: 'undo', icon: 'undo', label: tr('codeStudio.undo', 'Undo'), run: () => withGitRepository(root, () => gitMutation(tr('codeStudio.undo', 'Undo'), () => gitCommand(['stash', 'store', '-m', entry.message, entry.hash]))) }]
        }));
        return done;
    }

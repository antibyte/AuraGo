    // The commits of the repository: a view of the bottom dock. It loads page by page while scrolling, searches on the server and
    // can be limited to one file. A click opens the commit in a tab (git-commit-tab.js).

    const GIT_HISTORY_PAGE = 200;
    const GIT_HISTORY_MOST = 500;   // the most the server gives at once
    const GIT_HISTORY_REST = 250;   // milliseconds without a key before typing searches
    const GIT_REFS_SHOWN = 3;

    // path: relative to the repository, '' for all files.
    function newGitHistory() {
        return { commits: [], more: false, next: 0, path: '', query: '', searchOpen: false, error: '', loaded: '', loading: false, request: null };
    }

    registerView({
        id: 'git-history', dock: 'bottom', order: 40, icon: 'git-history',
        title: () => tr('codeStudio.gitHistory', 'History'),
        mount(host) {
            buildGitHistory(host);
            renderGitHistory();
            refreshGitHistory();
            return {
                update() {
                    renderGitHistory();
                    refreshGitHistory();
                },
                focus: focusGitHistory,
                actions: () => (state.gitIsRepo ? [
                    { id: 'history-search', icon: 'search', title: tr('codeStudio.gitSearchHistory', 'Search subject, author or hash'), active: gitHistorySearchShown(), run: toggleGitHistorySearch }
                ] : []),
                dispose() {
                    state.gitHistoryList.dispose();
                    state.gitHistoryList = null;
                }
            };
        }
    });

    registerStudioCommands('git', [
        ['git-history', () => tr('codeStudio.gitHistoryCommand', 'Git: History'), { icon: 'git-history', why: gitWhy(), when: () => state.gitIsRepo === true, run: () => showView('git-history', { focus: true }) }]
    ]);

    function buildGitHistory(host) {
        const search = tr('codeStudio.gitSearchHistory', 'Search subject, author or hash');
        host.classList.add('cs-git-history');
        host.innerHTML = `<div class="cs-git-history-bar" data-git-history-bar hidden>
                <div class="cs-field" data-git-history-search>${csIcon('search', 13)}<input type="search" data-git-history-filter placeholder="${esc(search)}" aria-label="${esc(search)}" autocomplete="off" spellcheck="false"></div>
                <span class="cs-chip" data-git-history-file hidden></span></div>
            <div class="cs-git-history-scroll cs-scroll" data-git-history-scroll><div class="cs-git-history-list" role="grid" aria-label="${esc(tr('codeStudio.gitHistory', 'History'))}" data-git-history></div>
                <div data-git-history-note hidden></div></div>`;
        const input = host.querySelector('input');
        input.addEventListener('input', bind(() => {
            const target = state;
            clearTimeout(target.gitHistoryTimer);
            target.gitHistoryTimer = setTimeout(bindInstance(target, () => searchGitHistory(input.value)), GIT_HISTORY_REST);
        }));
        input.addEventListener('keydown', bind(event => {
            if (event.isComposing) return;
            if (event.key === 'Escape') {
                event.preventDefault();
                event.stopPropagation();
                toggleGitHistorySearch(false);
            } else if (event.key === 'Enter') {
                clearTimeout(state.gitHistoryTimer);
                searchGitHistory(input.value);
            } else if (event.key === 'ArrowDown') {
                event.preventDefault();
                state.gitHistoryList.focus(0);
            }
        }));
        state.gitHistoryList = createRowList(host.querySelector('[data-git-history]'), {
            scroller: host.querySelector('[data-git-history-scroll]'), create: createGitCommitRow, update: updateGitCommitRow,
            activate: item => {
                openGitCommit(item.commit.hash, { path: state.gitReview.history.path, preview: true });
                if (viewIsVisible('git-history')) state.gitHistoryList.focus(state.gitHistoryList.active);
            },
            menu: (event, item) => openMenu(event, gitCommitMenu(item.commit)), end: loadMoreGitHistory,
            leave: step => { if (step < 0 && !host.querySelector('[data-git-history-bar]').hidden) input.focus(); },
            key: event => {
                if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') toggleGitHistorySearch(true);
                else if (event.key === 'Escape') {
                    if (gitHistorySearchShown()) toggleGitHistorySearch(false);
                    else focusEditor();
                } else return false;
                return true;
            }
        });
        host.addEventListener('dblclick', bind(event => { if (event.target.closest('[data-git-commit-hash]')) keepGitCommit(); }));
    }

    function focusGitHistory() {
        const list = state.gitHistoryList;
        if (list.items.length) list.focus(list.active);
        else {
            const button = shellPart('[data-git-history-note] button');
            const host = button || viewHost('git-history');
            if (!button) host.tabIndex = -1;
            host.focus({ preventScroll: true });
        }
    }

    /* ---- Searching and limiting to a file ---- */

    function gitHistorySearchShown() { return state.gitReview.history.searchOpen || !!state.gitReview.history.query; }

    function toggleGitHistorySearch(open) {
        const { history } = state.gitReview;
        history.searchOpen = typeof open === 'boolean' ? open : !gitHistorySearchShown();
        if (!history.searchOpen && history.query) searchGitHistory('');
        renderGitHistory();
        refreshHeads();
        if (history.searchOpen) shellPart('[data-git-history-filter]').focus();
        else focusGitHistory();
    }

    function searchGitHistory(text) {
        const { history } = state.gitReview;
        const query = text.trim();
        if (query === history.query) return;
        history.query = query;
        loadGitHistory();
    }

    // Command "Git: File History" and the menus of files. path is the full one of the workspace.
    function showGitFileHistory(path) {
        const tab = activeTab();
        const file = typeof path === 'string' ? path : tab && !isVirtualTab(tab) ? tab.path : '';
        if (!file) return;
        const repository = gitRepositoryFor(file);
        if (repository !== state.gitRepository) selectGitRepository(repository);
        limitGitHistory(file.slice(GIT_MODEL.workspacePath(state.gitRepository, '').length + 1));
        showView('git-history', { focus: true });
    }

    function limitGitHistory(path) {
        const { history } = state.gitReview;
        if (path === history.path) return;
        Object.assign(history, { path, query: '', searchOpen: false, commits: [], loaded: '' });
        renderGitHistory();
        loadGitHistory();
    }

    /* ---- Loading ---- */

    // What the list was read for. The same answer to this means that nothing new can be in it.
    function gitHistoryState() {
        const { tracking } = state.gitReview;
        return JSON.stringify([state.gitBranch, state.gitLog[0] && state.gitLog[0].hash, tracking && [tracking.upstream, tracking.ahead, tracking.behind]]);
    }

    function refreshGitHistory() {
        if (!state.gitHistoryList || !viewIsVisible('git-history')) return;
        if (state.gitIsRepo !== true) {
            renderGitHistory();
            return;
        }
        const { history } = state.gitReview;
        if (history.loaded !== gitHistoryState() || state.gitReview.historyOld) loadGitHistory();
    }

    // Reads the list from the start again, as far as it was read before, so nothing moves under the pointer.
    async function loadGitHistory() {
        const target = state;
        const review = target.gitReview;
        const { history } = review;
        const now = gitHistoryState();
        review.historyOld = false;
        await readGitHistory(target, history, 0, Math.min(GIT_HISTORY_MOST, Math.max(GIT_HISTORY_PAGE, history.commits.length)), answer => {
            history.commits = answer.commits || [];
            history.loaded = now;
        });
    }

    function loadMoreGitHistory() {
        const { history } = state.gitReview;
        if (!history.more || history.loading) return;
        readGitHistory(state, history, history.next, GIT_HISTORY_PAGE, answer => {
            const known = new Set(history.commits.map(commit => commit.hash));
            history.commits = [...history.commits, ...(answer.commits || []).filter(commit => !known.has(commit.hash))];
        });
    }

    async function readGitHistory(target, history, skip, limit, take) {
        const request = history.request = Symbol();
        const { query, path } = history;
        const empty = !history.commits.length;
        history.loading = true;
        if (empty) renderGitHistory();
        let answer = null;
        let error = '';
        try {
            answer = await apiClient.gitGraph({ limit, skip, scope: path ? 'head' : 'all', ...(query && { q: query }), ...(path && { path }) });
        } catch (err) {
            // Beyond the last commit there is nothing more, and that is no error.
            error = GIT_MODEL.errorCode(err) === 'git_graph_end' ? '' : runWithInstance(target, () => gitErrorMessage(err));
        }
        if (!isLiveInstance(target) || target.gitReview.history !== history || history.request !== request) return;
        runWithInstance(target, () => {
            history.loading = false;
            history.error = error;
            history.more = !!answer && !!answer.more;
            history.next = answer && answer.next_skip || 0;
            if (answer) take(answer);
            renderGitHistory();
        });
    }

    /* ---- Drawing ---- */

    function renderGitHistory() {
        const list = state.gitHistoryList;
        const host = viewHost('git-history');
        if (!list || !host) return;
        const { history } = state.gitReview;
        const repo = state.gitIsRepo === true;
        const search = gitHistorySearchShown();
        host.querySelector('[data-git-history-bar]').hidden = !repo || (!search && !history.path);
        host.querySelector('[data-git-history-search]').hidden = !search;
        const input = host.querySelector('[data-git-history-filter]');
        if (input !== document.activeElement && input.value !== history.query) input.value = history.query;
        renderGitHistoryFile(host.querySelector('[data-git-history-file]'), history.path);
        list.set(repo ? history.commits.map(commit => ({ key: commit.hash, commit })) : []);
        renderGitHistoryNote(host.querySelector('[data-git-history-note]'), repo, history);
    }

    function renderGitHistoryFile(chip, path) {
        const all = tr('codeStudio.gitHistoryShowAll', 'Show all commits');
        chip.hidden = !path;
        if (chip.dataset.path === path) return;
        chip.dataset.path = path;
        chip.title = path;
        chip.innerHTML = path ? `${csIcon('file', 13)}<span class="cs-row-label">${esc(baseName(path))}</span><button type="button" class="cs-iconbtn is-small" data-git-history-clear title="${esc(all)}" aria-label="${esc(all)}">${csIcon('close', 12)}</button>` : '';
        const clear = chip.querySelector('button');
        if (clear) clear.addEventListener('click', bind(() => {
            limitGitHistory('');
            focusGitHistory();
        }));
    }

    function renderGitHistoryNote(note, repo, history) {
        const retry = tr('codeStudio.tryAgain', 'Try again');
        const text = !repo ? state.gitIsRepo === false ? tr('codeStudio.gitNone', 'This folder has no repository yet') : ''
            : history.error ? history.error : history.commits.length || history.loading ? ''
            : history.query ? tr('codeStudio.searchNothing', 'Nothing found for "{{query}}"', { query: history.query })
            : history.path ? tr('codeStudio.gitNoFileCommits', 'No commit has changed this file yet') : tr('codeStudio.gitNoCommits', 'No commits yet');
        const html = text ? `<div class="cs-empty"><div class="cs-empty-hint">${esc(text)}</div>${repo && history.error ? `<div class="cs-empty-actions"><button type="button" class="cs-btn">${csIcon('refresh', 14)}<span>${esc(retry)}</span></button></div>` : ''}</div>`
            : repo && history.loading && !history.commits.length ? '<div class="cs-git-waiting" role="status"><span class="cs-loader" aria-hidden="true"></span></div>' : '';
        note.hidden = !html;
        if (note.csHtml === html) return;
        note.csHtml = html;
        note.innerHTML = html;
        const button = note.querySelector('button');
        if (button) button.addEventListener('click', bind(loadGitHistory));
    }

    function createGitCommitRow() {
        const row = document.createElement('div');
        row.className = 'cs-row cs-git-commit-line';
        row.setAttribute('role', 'row');
        row.innerHTML = '<span class="cs-git-subject" role="gridcell"><span class="cs-git-refs"></span><span class="cs-git-subject-text"></span></span><span class="cs-git-author" role="gridcell"></span><span class="cs-git-date" role="gridcell"></span><span class="cs-git-hash" role="gridcell"></span>';
        return row;
    }

    function updateGitCommitRow(row, { commit }) {
        row.classList.toggle('is-active', gitRowIsOpen(tab => tab.kind === 'commit' && tab.hash === commit.hash));
        setAttribute(row, 'data-git-commit-hash', commit.hash);
        setAttribute(row, 'title', `${commit.subject}\n${commit.author}, ${gitAbsoluteDate(commit.date)}`);
        const refs = commit.refs || [];
        const html = refs.slice(0, GIT_REFS_SHOWN).map(ref => `<span class="cs-git-ref" data-git-ref="${esc(ref.type)}"${ref.current ? ' data-git-current' : ''} title="${esc(ref.name)}">${ref.type === 'tag' ? csIcon('tag', 11) : ''}<span>${esc(ref.type === 'head' ? 'HEAD' : ref.name)}</span></span>`).join('')
            + (refs.length > GIT_REFS_SHOWN ? `<span class="cs-git-ref" title="${esc(refs.slice(GIT_REFS_SHOWN).map(ref => ref.name).join('\n'))}"><span>+${refs.length - GIT_REFS_SHOWN}</span></span>` : '');
        const host = row.querySelector('.cs-git-refs');
        if (host.csHtml !== html) {
            host.csHtml = html;
            host.innerHTML = html;
        }
        setText(row.querySelector('.cs-git-subject-text'), commit.subject || '');
        setText(row.querySelector('.cs-git-author'), commit.author || '');
        setText(row.querySelector('.cs-git-date'), gitRelativeDate(commit.date));
        setText(row.querySelector('.cs-git-hash'), String(commit.hash).slice(0, 7));
    }

    function gitCommitMenu(commit) {
        const reason = gitBlockedReason();
        return [
            { label: tr('codeStudio.gitShowCommit', 'Show commit'), icon: 'commit', run: () => openGitCommit(commit.hash) },
            { type: 'separator' },
            { label: tr('codeStudio.gitBranchHere', 'Create a branch here...'), icon: 'branch-new', disabled: !!reason, reason, run: () => createGitBranch(commit.hash) },
            { type: 'separator' },
            { label: tr('codeStudio.gitCopyHash', 'Copy hash'), icon: 'hash', run: () => copyTextToClipboard(commit.hash) },
            { label: tr('codeStudio.gitCopySubject', 'Copy message'), icon: 'copy', run: () => copyTextToClipboard(commit.subject) }
        ];
    }

    /* ---- Dates ---- */

    function gitRelativeDate(value) {
        const stamp = Date.parse(value || '');
        if (!Number.isFinite(stamp)) return '';
        const seconds = Math.round((stamp - Date.now()) / 1000);
        const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
        try {
            const format = new Intl.RelativeTimeFormat(window.SYSTEM_LANG || document.documentElement.lang || undefined, { numeric: 'auto' });
            for (const [unit, size] of units) {
                if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
            }
            return format.format(0, 'second');
        } catch (_) {
            return new Date(stamp).toLocaleDateString();
        }
    }

    function gitAbsoluteDate(value) {
        const stamp = Date.parse(value || '');
        return Number.isFinite(stamp) ? new Date(stamp).toLocaleString(window.SYSTEM_LANG || undefined) : String(value || '');
    }

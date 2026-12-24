    // The bar above the history: text, author, branch and file. While something is set the bar stays in sight, and Escape takes
    // everything away at once. The server looks for text and authors in the whole history, not only in what was read.
    //
    //   filter: { query, author, branch, path }   branch: '' all, GIT_HERE the one that is checked out, else its name
    //
    // The server has no filter for another branch. Its commits are found here, by walking down from its label.

    const GIT_HISTORY_REST = 250; // milliseconds without a key before typing searches
    const GIT_HERE = 'HEAD';

    function newGitHistoryFilter() { return { query: '', author: '', branch: '', path: '' }; }

    function gitHistoryFiltered(filter) { return !!(filter.query || filter.author || filter.branch || filter.path); }

    // With gaps between the commits there are no lines.
    function gitHistoryIsPlain(filter) { return !!(filter.query || filter.author || filter.path); }

    function gitHistoryNamedBranch({ branch, path }) { return branch && branch !== GIT_HERE && !path ? branch : ''; }

    function gitHistoryNeedsMembers(filter) { return gitHistoryIsPlain(filter) && !!gitHistoryNamedBranch(filter); }

    // The server follows the history of a file on the current branch only.
    function gitHistoryQuery({ query, author, branch, path }) {
        return { scope: path || branch === GIT_HERE ? 'head' : 'all', ...(query && { q: query }), ...(author && { author }), ...(path && { path }) };
    }

    // The commits of a branch, for a search that only means this one.
    async function readGitBranchMembers(branch, ask, live) {
        const members = new Set();
        let frontier = null;
        let answer = { more: true, next_skip: 0 };
        try {
            while (answer.more && !(frontier && !frontier.length && members.size)) {
                const { next_skip: skip } = answer;
                answer = await ask(() => apiClient.gitGraph({ scope: 'all', skip, limit: GIT_HISTORY_MOST }));
                if (!live()) return members;
                const { kept, frontier: left } = GIT_GRAPH.keepBranch(answer.commits, branch, frontier);
                kept.forEach(commit => members.add(commit.hash));
                frontier = left;
            }
        } catch (err) {
            if (GIT_MODEL.errorCode(err) !== 'git_graph_end') throw err;
        }
        return members;
    }

    // What is looked for, in one line.
    function gitHistoryFilterText({ query, author, branch, path }) {
        return [query && `"${query}"`, author, branch === GIT_HERE ? state.gitBranch || GIT_HERE : branch, path].filter(Boolean).join(' · ');
    }

    /* ---- The bar ---- */

    function gitHistoryBarShown() {
        const { history } = state.gitReview;
        return state.gitIsRepo === true && (history.barOpen || gitHistoryFiltered(history.filter));
    }

    function gitHistoryBarMarkup() {
        const search = tr('codeStudio.gitSearchMessage', 'Search message or hash');
        const empty = tr('desktop.gallery_search_clear', 'Clear search');
        const clear = tr('codeStudio.gitHistoryClear', 'Clear the filter (Esc)');
        const choice = (name, icon) => `<button type="button" class="cs-btn is-small cs-git-choice" data-git-history-${name} aria-haspopup="menu">${csIcon(icon, 13)}<span></span>${csIcon('chevron-down', 11)}</button>`;
        return `<div class="cs-git-history-bar" role="search" aria-label="${esc(tr('codeStudio.gitHistoryFilter', 'Search and filter'))}" data-git-history-bar hidden>
                <div class="cs-field" data-git-history-search>${csIcon('search', 13)}<input type="search" data-git-history-filter placeholder="${esc(search)}" aria-label="${esc(search)}" autocomplete="off" spellcheck="false" maxlength="200">
                    <button type="button" class="cs-iconbtn is-small" data-git-history-empty title="${esc(empty)}" aria-label="${esc(empty)}" hidden>${csIcon('close', 12)}</button></div>
                ${choice('author', 'user')}${choice('branch', 'branch-switch')}
                <span class="cs-chip" data-git-history-file hidden></span>
                <button type="button" class="cs-iconbtn is-small cs-git-history-clear" data-git-history-clear title="${esc(clear)}" aria-label="${esc(clear)}">${csIcon('close', 13)}</button></div>`;
    }

    function wireGitHistoryBar(host) {
        const bar = host.querySelector('[data-git-history-bar]');
        const input = bar.querySelector('input');
        const search = bind(() => {
            clearTimeout(state.gitHistoryTimer);
            setGitHistoryFilter({ query: input.value.trim() });
        });
        input.addEventListener('input', bind(() => {
            clearTimeout(state.gitHistoryTimer);
            state.gitHistoryTimer = setTimeout(search, GIT_HISTORY_REST);
            bar.querySelector('[data-git-history-empty]').hidden = !input.value;
        }));
        bar.addEventListener('keydown', bind(event => {
            if (event.isComposing) return;
            const inside = event.target === input;
            if (event.key === 'Escape') clearGitHistoryFilter();
            else if (inside && event.key === 'Enter') search();
            else if (inside && event.key === 'ArrowDown' && state.gitHistoryList.items.length) state.gitHistoryList.focus(0);
            else return;
            event.preventDefault();
            event.stopPropagation();
        }));
        bar.querySelector('[data-git-history-empty]').addEventListener('click', bind(() => {
            input.value = '';
            search();
            input.focus();
        }));
        bar.querySelector('[data-git-history-clear]').addEventListener('click', bind(clearGitHistoryFilter));
        const author = bar.querySelector('[data-git-history-author]');
        author.addEventListener('click', bind(() => openMenu(author, gitHistoryAuthorItems, { label: author.title })));
        const branch = bar.querySelector('[data-git-history-branch]');
        branch.addEventListener('click', bind(() => openGitHistoryBranchMenu(branch)));
    }

    function renderGitHistoryBar() {
        const bar = shellPart('[data-git-history-bar]');
        if (!bar) return;
        const { filter } = state.gitReview.history;
        bar.hidden = !gitHistoryBarShown();
        const input = bar.querySelector('input');
        if (input !== document.activeElement && input.value !== filter.query) input.value = filter.query;
        bar.querySelector('[data-git-history-empty]').hidden = !input.value;
        const showChoice = (name, label, value, set, reason) => {
            const button = bar.querySelector(`[data-git-history-${name}]`);
            setText(button.querySelector('span'), value);
            button.classList.toggle('is-set', set);
            button.disabled = !!reason;
            setAttribute(button, 'title', reason || (set ? `${label}: ${value}` : label));
            setAttribute(button, 'aria-label', `${label}: ${value}`);
        };
        showChoice('author', tr('codeStudio.gitHistoryAuthor', 'Author'), filter.author || tr('codeStudio.gitHistoryAnyAuthor', 'All authors'), !!filter.author);
        const { path } = filter;
        const here = path || filter.branch === GIT_HERE;
        showChoice('branch', tr('codeStudio.gitHistoryBranch', 'Branch'), here ? state.gitBranch || GIT_HERE : filter.branch || tr('codeStudio.gitHistoryAllBranches', 'All branches'), !!filter.branch && !path,
            path ? tr('codeStudio.gitHistoryPathBranch', 'The history of a file is that of the current branch') : '');
        const chip = bar.querySelector('[data-git-history-file]');
        chip.hidden = !path;
        if (chip.dataset.path === path) return;
        chip.dataset.path = path;
        chip.title = path;
        const all = tr('codeStudio.gitHistoryAllFiles', 'All files');
        chip.innerHTML = path ? `${csIcon('file', 13)}<span class="cs-row-label">${fileNameHTML(baseName(path))}</span><button type="button" class="cs-iconbtn is-small" title="${esc(all)}" aria-label="${esc(all)}">${csIcon('close', 12)}</button>` : '';
        if (path) chip.querySelector('button').addEventListener('click', bind(() => {
            setGitHistoryFilter({ path: '' });
            focusGitHistory();
        }));
    }

    // The search button in the head of the dock and Ctrl+F. Closing the bar also takes its filter away.
    function toggleGitHistoryBar(open = !gitHistoryBarShown()) {
        if (!open) {
            clearGitHistoryFilter();
            return;
        }
        state.gitReview.history.barOpen = true;
        renderGitHistoryBar();
        refreshHeads();
        const input = shellPart('[data-git-history-filter]');
        if (!input) return;
        input.focus();
        input.select();
    }

    function clearGitHistoryFilter() {
        clearTimeout(state.gitHistoryTimer);
        const { history } = state.gitReview;
        const input = shellPart('[data-git-history-filter]');
        history.barOpen = false;
        if (input) input.value = '';
        setGitHistoryFilter(newGitHistoryFilter());
        renderGitHistoryBar();
        refreshHeads();
        if (viewIsVisible('git-history')) focusGitHistory();
    }

    // The new list begins at its top. The commit that was chosen in the old one is looked for in it.
    function setGitHistoryFilter(change) {
        const { history } = state.gitReview;
        const next = { ...history.filter, ...change };
        if (JSON.stringify(next) === JSON.stringify(history.filter)) return;
        const back = !gitHistoryFiltered(next);
        history.filter = next;
        if (change.path) history.barOpen = false;
        const scroller = shellPart('[data-git-history-scroll]');
        if (scroller) scroller.scrollTop = 0;
        loadGitHistory({ clear: true });
        refreshHeads();
        if (back && history.detailsOpen && history.selected) showGitCommitInHistory(history.selected, { focus: false });
    }

    /* ---- Its menus ---- */

    // Who wrote the commits that were read, the busiest first. Everybody else can be typed.
    function gitHistoryAuthorItems() {
        const { history } = state.gitReview;
        const { author } = history.filter;
        const names = Array.from(history.authors).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([name]) => name);
        if (author && !names.includes(author)) names.unshift(author);
        return [
            { label: tr('codeStudio.gitHistoryAnyAuthor', 'All authors'), type: 'radio', checked: !author, run: () => setGitHistoryFilter({ author: '' }) },
            { type: 'separator' },
            ...names.map(name => ({ label: name, type: 'radio', checked: name === author, run: () => setGitHistoryFilter({ author: name }) })),
            names.length > 0 && { type: 'separator' },
            { label: tr('codeStudio.gitHistoryOtherAuthor', 'Another name or address…'), icon: 'edit', run: askGitHistoryAuthor }
        ].filter(Boolean);
    }

    async function askGitHistoryAuthor() {
        const target = state;
        const review = target.gitReview;
        const name = String(await promptValue(tr('codeStudio.gitHistoryAuthorAsk', 'Name or e-mail address of the author'), review.history.filter.author) || '').trim().slice(0, 200);
        if (name && gitOwnerLive(target, review)) runWithInstance(target, () => setGitHistoryFilter({ author: name }));
    }

    // Counts the authors of the commits that arrive, each page once.
    function noteGitAuthors(commits) {
        const { authors } = state.gitReview.history;
        commits.forEach(({ author }) => { if (author && (authors.has(author) || authors.size < 500)) authors.set(author, (authors.get(author) || 0) + 1); });
    }

    async function openGitHistoryBranchMenu(button) {
        const target = state;
        const review = target.gitReview;
        let result;
        try {
            result = await requestsOf(target)(() => apiClient.gitBranch());
        } catch (err) {
            if (gitOwnerLive(target, review)) runWithInstance(target, () => flashStatus(gitErrorMessage(err), 5000));
            return;
        }
        if (gitOwnerLive(target, review) && button.isConnected) runWithInstance(target, () => openMenu(button, gitHistoryBranchItems(result.branches || []), { label: tr('codeStudio.gitHistoryBranch', 'Branch') }));
    }

    function gitHistoryBranchItems(branches) {
        const { branch } = state.gitReview.history.filter;
        const names = branches.map(name => String(name || '').trim().replace(/^\+ /, '')).filter(name => name && !name.startsWith('(') && !name.includes(' -> '));
        const local = names.filter(name => !name.startsWith('remotes/'));
        const remote = names.filter(name => name.startsWith('remotes/') && !name.endsWith('/HEAD')).map(name => name.slice('remotes/'.length));
        const radio = (label, value) => ({ label, type: 'radio', checked: branch === value, run: () => setGitHistoryFilter({ branch: value }) });
        const here = state.gitBranch ? tr('codeStudio.gitHistoryHere', 'Only {{branch}}, the current one', { branch: state.gitBranch }) : tr('codeStudio.gitHistoryHead', 'Only what is checked out');
        return [
            radio(tr('codeStudio.gitHistoryAllBranches', 'All branches'), ''), radio(here, GIT_HERE),
            { type: 'separator' },
            ...local.filter(name => name !== state.gitBranch).map(name => radio(name, name)),
            remote.length > 0 && { label: tr('codeStudio.gitHistoryServers', 'On the server'), icon: 'remote', items: remote.map(name => radio(name, name)) }
        ].filter(Boolean);
    }

    /* ---- One file ---- */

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

    // For a commit in the timeline of a file.
    function gitTimelineItems(commit, path) {
        return [
            { label: tr('codeStudio.gitCommitAsTab', 'All changes in a tab'), icon: 'diff', run: () => openGitCommit(commit.hash, { path: commit.path || path, repository: gitRepositoryFor(path) }) },
            { label: tr('codeStudio.gitFileHistoryShort', 'File history'), icon: 'git-history', run: () => showGitFileHistory(path) },
            { type: 'separator' }, { label: tr('codeStudio.gitCopyHash', 'Copy hash'), icon: 'hash', run: () => copyTextToClipboard(commit.hash) }
        ];
    }

    // Only this file: what was looked for before does not hold any more.
    function limitGitHistory(path) {
        setGitHistoryFilter({ ...newGitHistoryFilter(), path });
    }

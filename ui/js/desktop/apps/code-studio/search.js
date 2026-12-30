    // Search in files: a view of the left dock. The form is built once and keeps what was typed while results come and go. This
    // part asks the server; the list is in search-results.js, replacing in replace.js, the rules in search-model.js.
    //
    // What a search was made with stands in state.searchQuery and state.searchOptions, what the form shows now only in the
    // form. Replacing and searching again use the former.

    const SEARCH_LIMIT = 2000;     // the most the server lists
    const SEARCH_REST = 250;       // milliseconds without a key before typing searches
    const SEARCH_QUERIES_KEPT = 20;
    const SEARCH_SWITCHES = ['case', 'whole', 'regex'];

    registerView({
        id: 'search', dock: 'left', order: 20, icon: 'search', shortcut: 'Ctrl+Shift+F',
        title: () => tr('codeStudio.search', 'Search'),
        mount(host) {
            buildSearchView(host);
            renderSearchPanel();
            return {
                update: renderSearchResults,
                focus: focusSearch,
                actions: () => [
                    {
                        id: 'collapse', icon: searchAllCollapsed() ? 'expand-all' : 'collapse-all', disabled: !state.searchResults.length, run: toggleSearchGroups,
                        title: searchAllCollapsed() ? tr('codeStudio.searchExpandAll', 'Show the results of all files') : tr('codeStudio.searchCollapseAll', 'Show only the files')
                    },
                    { id: 'clear', icon: 'clear', title: tr('codeStudio.searchClear', 'Clear search'), disabled: !state.searchPerformed, run: clearSearch }
                ],
                dispose() {
                    state.searchList.dispose();
                    state.searchList = null;
                }
            };
        }
    });

    registerStudioCommands('edit', [
        ['search-replace', () => tr('codeStudio.replaceFiles', 'Replace in Files'), { icon: 'replace-all', shortcut: 'Ctrl+Shift+H', run: () => openProjectReplace() }],
        ['search-next', () => tr('codeStudio.searchNext', 'Next search result'), { icon: 'change-next', shortcut: 'Ctrl+F3', repeats: true, why: () => tr('codeStudio.noSearchResults', 'Search in the files first'), when: () => state.searchResults.length > 0, run: () => stepSearchResult(1) }],
        ['search-previous', () => tr('codeStudio.searchPrevious', 'Previous search result'), { icon: 'change-previous', shortcut: 'Ctrl+Shift+F3', repeats: true, why: () => tr('codeStudio.noSearchResults', 'Search in the files first'), when: () => state.searchResults.length > 0, run: () => stepSearchResult(-1) }]
    ]);

    /* ---- Form ---- */

    function buildSearchView(host) {
        const replaceLabel = tr('codeStudio.findToggleReplace', 'Toggle replace');
        const query = tr('codeStudio.searchFiles', 'Search in Files');
        const include = tr('codeStudio.searchInclude', 'Only in, for example *.go');
        const exclude = tr('codeStudio.searchExclude', 'Not in, for example vendor/');
        const limits = tr('codeStudio.searchFilter', 'Limit to files');
        const labels = { case: tr('codeStudio.findCase', 'Match case'), whole: tr('codeStudio.findWholeWord', 'Match whole word'), regex: tr('codeStudio.findRegex', 'Use regular expression') };
        const icons = { case: 'case', whole: 'whole-word', regex: 'regex' };
        const field = (name, label) => `<input name="${name}" placeholder="${esc(label)}" aria-label="${esc(label)}" autocomplete="off" autocapitalize="off" spellcheck="false">`;
        host.classList.add('cs-search');
        host.dataset.search = '';
        host.innerHTML = `<div class="cs-search-head">
                <button type="button" class="cs-search-replace-toggle cs-iconbtn is-small" data-search-replace-toggle title="${esc(replaceLabel)}" aria-label="${esc(replaceLabel)}">${csIcon('chevron-right', 12)}</button>
                <form class="cs-search-form" data-search-form role="search">
                    <div class="cs-field cs-search-query">${field('q', query)}${SEARCH_SWITCHES.map(name =>
                        `<label class="cs-iconbtn is-small cs-search-option" title="${esc(labels[name])}"><input type="checkbox" name="${name}" aria-label="${esc(labels[name])}">${csIcon(icons[name], 14)}</label>`).join('')}</div>
                    ${projectReplaceRowMarkup()}
                    <div class="cs-search-limits" data-search-limits hidden><div class="cs-field">${field('include', include)}</div><div class="cs-field">${field('exclude', exclude)}</div></div>
                    <button type="submit" hidden></button>
                </form>
            </div>
            <div class="cs-search-scope" data-search-scope hidden></div>
            <div class="cs-search-bar"><span class="cs-search-summary" data-search-summary role="status"></span>
                <button type="button" class="cs-iconbtn is-small" data-search-limits-toggle title="${esc(limits)}" aria-label="${esc(limits)}">${csIcon('more', 14)}</button></div>
            <div class="cs-search-results cs-scroll" data-search-results></div>`;
        const form = host.querySelector('[data-search-form]');
        form.elements.q.inputMode = 'search';
        form.elements.q.enterKeyHint = 'search';
        form.addEventListener('submit', bind(event => {
            event.preventDefault();
            runSearch();
        }));
        form.addEventListener('input', bind(event => {
            if (event.target.name === 'replace') projectReplaceTyped(event.target.value);
            else if (event.target.type !== 'checkbox') searchAfterRest();
        }));
        // A switch acts at once.
        form.addEventListener('change', bind(event => { if (event.target.type === 'checkbox' && form.elements.q.value.trim()) runSearch(); }));
        form.addEventListener('keydown', bind(event => onSearchFormKey(event, form)));
        host.querySelector('[data-search-limits-toggle]').addEventListener('click', bind(() => toggleSearchLimits()));
        wireProjectReplaceControls(host);
        state.searchList = createSearchList(host.querySelector('[data-search-results]'));
    }

    function searchForm() { return shellPart('[data-search-form]'); }

    // Brings the form in line with the state: after building it, and when the window shows another workspace.
    function renderSearchPanel() {
        const form = searchForm();
        if (!form) return;
        const options = state.searchOptions || {};
        form.elements.q.value = state.searchQuery || '';
        SEARCH_SWITCHES.forEach(name => { form.elements[name].checked = !!options[name]; });
        form.elements.include.value = options.include || '';
        form.elements.exclude.value = options.exclude || '';
        form.elements.replace.value = state.searchReplaceText || '';
        renderProjectReplaceRow();
        renderSearchLimits();
        renderSearchResults();
    }

    function focusSearch() {
        const form = searchForm();
        if (!form) return;
        form.elements.q.focus();
        form.elements.q.select();
    }

    function onSearchFormKey(event, form) {
        const input = event.target;
        if (event.isComposing) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            focusEditor();
        } else if (event.key === 'Enter' && input.type === 'checkbox') {
            event.preventDefault();
            input.click();
        } else if (event.key === 'ArrowDown' && state.searchRecall === undefined && input.type !== 'checkbox') {
            if (state.searchList.focus(state.searchList.active)) event.preventDefault();
        } else if (input === form.elements.q && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
            event.preventDefault();
            recallSearch(event.key === 'ArrowUp' ? 1 : -1, input);
        }
    }

    // Up and Down in the field walk through the last searches. Down after the newest one leaves them again.
    function recallSearch(step, input) {
        const queries = (state.searchQueries || []).filter(query => query !== state.searchQuery || state.searchRecall !== undefined);
        const next = (state.searchRecall === undefined ? -1 : state.searchRecall) + step;
        if (next >= queries.length) return;
        state.searchRecall = next < 0 ? undefined : next;
        input.value = next < 0 ? '' : queries[next];
        searchAfterRest(true);
    }

    function toggleSearchLimits(open = !state.searchLimitsOpen) {
        state.searchLimitsOpen = open;
        renderSearchLimits();
        const form = searchForm();
        form.elements[open ? 'include' : 'q'].focus();
    }

    function renderSearchLimits() {
        const form = searchForm();
        const toggle = shellPart('[data-search-limits-toggle]');
        const used = !!(form.elements.include.value.trim() || form.elements.exclude.value.trim());
        // Limits that apply are never out of sight without a sign.
        form.querySelector('[data-search-limits]').hidden = !state.searchLimitsOpen;
        setAttribute(toggle, 'aria-expanded', state.searchLimitsOpen ? 'true' : 'false');
        toggle.classList.toggle('is-active', used);
        renderSearchScope();
    }

    /* ---- Which folder ---- */

    // The folder that was chosen for searching, else the one the tree is limited to. A choice holds until the tree shows
    // another folder.
    function searchScope() {
        const chosen = state.searchFolder;
        const folder = chosen && chosen.tree === state.currentPath ? chosen.path : state.currentPath;
        return normalizeCodeStudioPath(folder || WORKSPACE_ROOT);
    }

    function setSearchScope(path) {
        state.searchFolder = { tree: state.currentPath, path };
        renderSearchScope();
        if (state.searchQuery) runSearch();
    }

    // For the context menu of a folder in the tree.
    function searchInFolder(path) {
        showView('search', { focus: true });
        setSearchScope(normalizeCodeStudioPath(path));
    }

    function renderSearchScope() {
        const bar = shellPart('[data-search-scope]');
        const path = searchScope();
        const label = tr('codeStudio.searchEverywhere', 'Search all files');
        bar.hidden = path === WORKSPACE_ROOT;
        if (bar.dataset.path === path) return;
        bar.dataset.path = path;
        bar.innerHTML = bar.hidden ? '' : `<span class="cs-chip" title="${esc(signName(searchResultLabel(path)))}">${csIcon('folder', 13)}<span class="cs-row-label">${signHTML(searchResultLabel(path))}</span>
            <button type="button" class="cs-iconbtn is-small" data-search-everywhere title="${esc(label)}" aria-label="${esc(label)}">${csIcon('close', 12)}</button></span>`;
        if (!bar.hidden) bar.querySelector('button').addEventListener('click', bind(() => {
            setSearchScope(WORKSPACE_ROOT);
            focusSearch();
        }));
    }

    function searchResultLabel(path) {
        const value = String(path || '');
        return value.startsWith(WORKSPACE_ROOT + '/') ? value.slice(WORKSPACE_ROOT.length + 1) : value;
    }

    /* ---- Searching ---- */

    function searchFormOptions(form) {
        return {
            case: form.elements.case.checked, whole: form.elements.whole.checked, regex: form.elements.regex.checked,
            include: form.elements.include.value.trim(), exclude: form.elements.exclude.value.trim(), scope: searchScope()
        };
    }

    function searchAfterRest(recalled) {
        const target = state;
        if (recalled !== true) state.searchRecall = undefined;
        clearTimeout(target.searchTimer);
        target.searchTimer = setTimeout(bindInstance(target, () => {
            const form = searchForm();
            if (!form) return;
            const query = form.elements.q.value;
            if (!query.trim()) resetSearchResults();
            else if (window.CodeStudioSearchModel.worthSearching(query, { regex: form.elements.regex.checked })) runSearch({ typed: true });
        }), SEARCH_REST);
    }

    // Starts the search the form describes. typed: it came from typing, so it is not remembered as one of the last searches.
    function runSearch({ typed } = {}) {
        const form = searchForm();
        const query = form ? form.elements.q.value.trim() : '';
        if (!query) return undefined;
        if (!typed) {
            state.searchRecall = undefined;
            state.searchQueries = [query, ...(state.searchQueries || []).filter(item => item !== query)].slice(0, SEARCH_QUERIES_KEPT);
        }
        const options = searchFormOptions(form);
        const same = query === state.searchQuery && JSON.stringify(options) === JSON.stringify(state.searchOptions);
        if (!same) {
            state.searchDismissed = new Set();
            state.searchCollapsed = new Set();
        }
        return searchFiles(query, options, { same });
    }

    // The last search once more with what it was made with, not with what the form shows now.
    function rerunProjectSearch() {
        return state.searchQuery ? searchFiles(state.searchQuery, state.searchOptions, { same: true, quiet: true }) : undefined;
    }

    // same: the list is only brought up to date and keeps its place. quiet: nobody asked for it, so a failure changes nothing.
    async function searchFiles(query, options, { same, quiet }) {
        const target = state;
        if (!isLiveInstance(target)) return;
        const model = window.CodeStudioSearchModel;
        const request = target.searchRequest = Symbol();
        const current = () => isLiveInstance(target) && target.searchRequest === request;
        clearTimeout(target.searchTimer);
        clearTimeout(target.searchRefresh);
        if (target.searchAbort) target.searchAbort.abort();
        const abort = target.searchAbort = new AbortController();
        const plan = model.searchRequests(options);
        // The old list stays until the new one is there. Only a search that takes long says so.
        const slow = setTimeout(() => { if (current()) runWithInstance(target, () => {
            renderSearchSummary(tr('codeStudio.searchRunning', 'Searching…'));
            renderSearchNote();
        }); }, SEARCH_REST);
        let answers = [];
        let error = null;
        try {
            answers = await Promise.all(plan.requests.map(part => apiClient.search({
                q: query, allow_partial: 'true', case: String(!!options.case), whole: String(!!options.whole), regex: String(!!options.regex), limit: String(SEARCH_LIMIT), ...part
            }, abort.signal)));
        } catch (err) {
            error = err;
        }
        clearTimeout(slow);
        if (!current() || (error && quiet)) return;
        runWithInstance(target, () => {
            state.searchAbort = null;
            state.searchQuery = query;
            state.searchOptions = options;
            state.searchPerformed = true;
            state.searchError = error;
            const found = model.mergeResults(answers.map(answer => answer.results || [])).filter(result => plan.keeps(result.path));
            // Open files are listed from their buffers (replace.js), the others as the server found them.
            const listed = overlayOpenTabResults(found, plan.covers)
                .map(result => ({ ...result, hits: searchHits(result) })).filter(result => result.hits > 0);
            state.searchOversized = answers.some(answer => answer.oversized);
            state.searchUnreadable = !error && answers.some(answer => answer.unreadable);
            state.searchLimited = !!error || state.searchOversized || plan.partial || answers.some(answer => answer.truncated) || listed.length > SEARCH_LIMIT;
            state.searchResults = listed.filter(result => !searchResultDismissed(result)).slice(0, SEARCH_LIMIT).map(result => {
                if (result.preview_truncated || result.hits > REPLACE_LINE_LIMIT) state.searchLimited = true;
                return { ...result, hits: Math.min(result.hits, REPLACE_LINE_LIMIT) };
            });
            if (!same) shellPart('[data-search-results]').scrollTop = 0;
            renderSearchResults();
            refreshHeads();
        });
    }

    function resetSearchResults() {
        if (state.searchAbort) state.searchAbort.abort();
        clearTimeout(state.searchTimer);
        state.searchRequest = state.searchAbort = state.searchError = null;
        state.searchResults = [];
        state.searchPerformed = state.searchLimited = state.searchOversized = state.searchUnreadable = false;
        state.searchDismissed = null;
        state.searchQuery = '';
        renderSearchResults();
        refreshHeads();
    }

    function clearSearch() {
        searchForm().elements.q.value = '';
        resetSearchResults();
        focusSearch();
    }

    /* ---- Opening ---- */

    // The shortcut always leads into the field and takes a selected word along; from the field it closes the dock again.
    function toggleSearch() {
        const form = searchForm();
        if (viewIsVisible('search') && form && form.elements.q === document.activeElement) hideDock('left');
        else openSearchView();
    }

    function openSearchView() {
        const selected = selectedSearchText();
        showView('search', { focus: true });
        if (!selected) return;
        searchForm().elements.q.value = selected;
        focusSearch();
        runSearch();
    }

    function selectedSearchText() {
        const view = activeTab() && focusedEditorView(activeTab());
        if (!view || !view.state || !view.state.doc || !view.dom.contains(document.activeElement)) return '';
        const { from, to } = view.state.selection.main;
        const text = to - from <= 200 ? view.state.sliceDoc(from, to) : '';
        return text.includes('\n') ? '' : text.trim();
    }

    // Opens the file with the hit selected. length 0 only puts the cursor there.
    async function openSearchResult(path, line, column = 1, length = 0) {
        if (!isLiveInstance(state)) return;
        const previous = activeTab();
        await openFile(path, true, opened => {
            // Switching files already recorded the departure. A jump inside this file still needs one.
            jumpToLine(line, column, previous === opened);
            const view = length ? focusedEditorView(opened) : null;
            if (!view || !view.state || !view.state.doc) return;
            const { from } = view.state.selection.main;
            const end = Math.min(from + length, view.state.doc.lineAt(from).to);
            view.dispatch({ selection: { anchor: from, head: end } });
        });
    }

    // Saving makes the list old. It is brought up to date once the files rest.
    function refreshSearchSoon() {
        const target = state;
        clearTimeout(target.searchRefresh);
        if (state.searchPerformed && viewIsVisible('search')) target.searchRefresh = setTimeout(bindInstance(target, () => { if (!state.projectReplaceBusy) rerunProjectSearch(); }), 800);
    }

    on('file-save', refreshSearchSoon);
    on('files-changed', refreshSearchSoon);

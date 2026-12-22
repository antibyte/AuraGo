    // Search in files: a view of the left dock. The form keeps what was typed while results come and go; the replace row
    // and its results are in replace.js.

    registerView({
        id: 'search', dock: 'left', order: 20, icon: 'search', shortcut: 'Ctrl+Shift+F',
        title: () => tr('codeStudio.search', 'Search'),
        mount(host) {
            host.classList.add('cs-search');
            host.dataset.search = '';
            renderSearchPanel();
            return {
                update: renderSearchResults,
                focus: focusSearch,
                actions: () => [
                    { id: 'filter', icon: 'filter', title: tr('codeStudio.searchFilter', 'Limit to files'), active: !!state.searchFilterOpen, run: toggleSearchFilter },
                    { id: 'clear', icon: 'clear', title: tr('codeStudio.clearPanel', 'Clear'), disabled: !state.searchPerformed, run: clearSearch }
                ]
            };
        }
    });

    function searchResultLabel(path) {
        const value = String(path || '');
        return value.startsWith(WORKSPACE_ROOT + '/') ? value.slice(WORKSPACE_ROOT.length + 1) : value;
    }

    function focusSearch() {
        const input = shellPart('[data-search] input[name="q"]');
        if (!input) return;
        input.focus();
        input.select();
    }

    function toggleSearchFilter() {
        state.searchFilterOpen = !state.searchFilterOpen;
        renderSearchPanel();
        refreshHeads();
        const input = shellPart(state.searchFilterOpen ? '[data-search] input[name="include"]' : '[data-search] input[name="q"]');
        if (input) input.focus();
    }

    function clearSearch() {
        state.searchResults = [];
        state.searchPerformed = state.searchTruncated = false;
        state.searchQuery = '';
        state.searchRequest = null;
        renderSearchPanel();
        refreshHeads();
        focusSearch();
    }

    // Draws the form. Results have their own function, so typing in the replace field keeps its caret.
    function renderSearchPanel() {
        const panel = viewHost('search');
        if (!panel) return;
        const options = state.searchOptions || {};
        const replaceOpen = !!state.searchReplaceOpen;
        const toggleLabel = tr('codeStudio.findToggleReplace', 'Toggle replace');
        const search = tr('codeStudio.searchFiles', 'Search in Files');
        const include = tr('codeStudio.searchInclude', 'Only in, for example *.go');
        const exclude = tr('codeStudio.searchExclude', 'Not in, for example vendor/');
        const option = (name, icon, label) => `<label class="cs-iconbtn is-small cs-search-option" title="${esc(label)}"><input type="checkbox" name="${name}" aria-label="${esc(label)}"${options[name] ? ' checked' : ''}>${csIcon(icon, 14)}</label>`;
        panel.innerHTML = `<div class="cs-search-head" data-replace-open="${replaceOpen ? 'true' : 'false'}">
            <button type="button" class="cs-search-replace-toggle cs-iconbtn is-small" data-search-replace-toggle aria-expanded="${replaceOpen ? 'true' : 'false'}" title="${esc(toggleLabel)}" aria-label="${esc(toggleLabel)}">${csIcon('chevron-right', 12)}</button>
            <form class="cs-search-form" data-search-form>
                <div class="cs-field"><input name="q" value="${esc(state.searchQuery || '')}" placeholder="${esc(search)}" aria-label="${esc(search)}" autocomplete="off" spellcheck="false" inputmode="search" enterkeyhint="search">
                    ${option('case', 'case', tr('codeStudio.findCase', 'Match case'))}${option('whole', 'whole-word', tr('codeStudio.findWholeWord', 'Whole word'))}${option('regex', 'regex', tr('codeStudio.findRegex', 'Regular expression'))}</div>
                <div class="cs-search-filter"${state.searchFilterOpen ? '' : ' hidden'}>
                    <input class="cs-field" name="include" value="${esc(options.include || '')}" placeholder="${esc(include)}" aria-label="${esc(include)}" autocomplete="off" spellcheck="false">
                    <input class="cs-field" name="exclude" value="${esc(options.exclude || '')}" placeholder="${esc(exclude)}" aria-label="${esc(exclude)}" autocomplete="off" spellcheck="false">
                </div>
                <button type="submit" hidden></button>
            </form>${replaceOpen ? projectReplaceRowMarkup() : ''}
        </div><div class="cs-search-results cs-scroll" data-search-results></div>`;
        const form = panel.querySelector('[data-search-form]');
        form.addEventListener('submit', bind(event => {
            event.preventDefault();
            runSearch(new FormData(form));
        }));
        form.elements.q.addEventListener('input', bind(event => { state.searchDraft = event.target.value; }));
        // A switch acts at once when there are results it changes.
        form.addEventListener('change', bind(event => { if (event.target.type === 'checkbox' && state.searchPerformed) runSearch(new FormData(form)); }));
        form.addEventListener('keydown', bind(event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            focusEditor();
        }));
        wireProjectReplaceControls(panel);
        renderSearchResults();
    }

    function searchMatchHtml(preview) {
        const text = String(preview || '').trim();
        const options = state.searchOptions || {};
        const query = state.searchQuery || '';
        if (!query || options.regex) return esc(text);
        const at = options.case ? text.indexOf(query) : text.toLowerCase().indexOf(query.toLowerCase());
        return at < 0 ? esc(text) : `${esc(text.slice(0, at))}<mark>${esc(text.slice(at, at + query.length))}</mark>${esc(text.slice(at + query.length))}`;
    }

    // One group for each file, in the order the server found them.
    function searchResultsMarkup() {
        const groups = new Map();
        state.searchResults.forEach(result => {
            if (!groups.has(result.path)) groups.set(result.path, []);
            groups.get(result.path).push(result);
        });
        return Array.from(groups, ([path, results]) => {
            const label = searchResultLabel(path);
            const folder = label.includes('/') ? label.slice(0, label.lastIndexOf('/')) : '';
            return `<div class="cs-search-file" title="${esc(label)}">${fileBadge(path)}<strong>${esc(baseName(path))}</strong><span class="cs-row-label">${esc(folder)}</span><span class="cs-count">${results.length}</span></div>
                ${results.map(result => `<button type="button" class="cs-search-result cs-row" data-search-path="${esc(path)}" data-search-line="${esc(result.line)}" title="${esc(label)}:${esc(result.line)}">
                    <em class="cs-search-line">${esc(result.line)}</em><code class="cs-row-label">${searchMatchHtml(result.preview)}</code>
                </button>`).join('')}`;
        }).join('');
    }

    function renderSearchResults() {
        const panel = viewHost('search');
        const box = panel && panel.querySelector('[data-search-results]');
        if (!box) return;
        let results;
        if (!state.searchPerformed) {
            results = `<div class="cs-empty">${csIcon('search', 28)}<div class="cs-empty-hint">${esc(tr('codeStudio.searchPrompt', 'Enter a search term and press Enter'))}</div></div>`;
        } else if (!state.searchResults.length) {
            results = `<div class="cs-empty">${csIcon('search', 28)}<div class="cs-empty-hint">${esc(tr('codeStudio.noResults', 'No results found'))}</div></div>`;
        } else {
            results = `<div class="cs-search-summary">${esc(tr('codeStudio.resultsCount', '{{count}} results', { count: state.searchResults.length }))}${state.searchTruncated ? ' · ' + esc(tr('codeStudio.resultsTruncated', 'Showing the first 200 results.')) : ''}</div>`
                + (state.searchReplaceOpen ? projectReplaceResultsMarkup() : searchResultsMarkup());
        }
        const top = box.scrollTop;
        box.innerHTML = results;
        box.scrollTop = top;
        box.querySelectorAll('[data-search-path]').forEach(btn => {
            btn.addEventListener('click', bind(() => openSearchResult(btn.dataset.searchPath, Number(btn.dataset.searchLine || 1))));
        });
        if (state.searchReplaceOpen) wireProjectReplaceResults(box);
        updateProjectReplaceControls();
    }

    // The shortcut always leads into the field; from there it closes the dock again.
    function toggleSearch() {
        const input = shellPart('[data-search] input[name="q"]');
        if (viewIsVisible('search') && input && input === document.activeElement) hideDock('left');
        else showView('search', { focus: true });
    }

    async function runSearch(formData) {
        const target = state;
        if (!isLiveInstance(target)) return;
        const query = String(formData.get('q') || '').trim();
        if (!query) return;
        const request = target.searchRequest = Symbol();
        state.searchQuery = query;
        state.searchOptions = {
            case: !!formData.get('case'),
            whole: !!formData.get('whole'),
            regex: !!formData.get('regex'),
            include: String(formData.get('include') || ''),
            exclude: String(formData.get('exclude') || '')
        };
        renderStatus(tr('codeStudio.search', 'Search') + '...');
        const currentPath = target.currentPath || WORKSPACE_ROOT;
        try {
            const result = await apiClient.search({
                q: query,
                path: currentPath,
                case: state.searchOptions.case ? 'true' : 'false',
                whole: state.searchOptions.whole ? 'true' : 'false',
                regex: state.searchOptions.regex ? 'true' : 'false',
                include: state.searchOptions.include,
                exclude: state.searchOptions.exclude
            });
            if (!isLiveInstance(target) || target.searchRequest !== request) return;
            runWithInstance(target, () => {
                // Open files are listed from their buffers (replace.js); the others as the server found them.
                state.searchResults = overlayOpenTabResults(result.results || []);
                state.searchTruncated = !!result.truncated || state.searchResults.length > 200;
                state.searchPerformed = true;
                renderSearchResults();
                refreshHeads();
                flashStatus(tr('codeStudio.resultsCount', '{{count}} results', { count: state.searchResults.length }));
            });
        } catch (err) {
            if (isLiveInstance(target) && target.searchRequest === request) {
                runWithInstance(target, () => {
                    state.searchResults = [];
                    state.searchTruncated = false;
                    state.searchPerformed = true;
                    renderSearchResults();
                    showOperationError(err);
                });
            }
        }
    }

    async function openSearchResult(path, line, column = 1) {
        if (!isLiveInstance(state)) return;
        const previous = activeTab();
        await openFile(path, true, opened => {
            // Switching files already recorded the departure. A jump inside this file still needs one.
            jumpToLine(line, column, previous === opened);
        });
    }

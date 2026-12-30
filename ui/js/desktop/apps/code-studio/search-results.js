    // The results of a search: one group for each file, a row for each line, or for each hit while the replace row is open.
    // The list belongs to search.js; replacing from a row to replace.js.

    const SEARCH_CODE_CHAR = 7.2;  // width of a character of the code in a row, 12 px mono
    const SEARCH_ROW_SPACE = 74;   // padding, line number and gaps beside the code

    /* ---- Rows ---- */

    function createSearchList(host) {
        const instance = state;
        host.innerHTML = '<div class="cs-search-list" role="treegrid"></div><div class="cs-search-note" data-search-note hidden></div>';
        const rows = host.querySelector('.cs-search-list');
        rows.setAttribute('aria-label', tr('codeStudio.searchResults', 'Search results'));
        const list = createRowList(rows, {
            scroller: host,
            sticky: item => item.kind === 'file',
            create: createSearchRow,
            update: updateSearchRow,
            activate: item => (item.kind === 'file' ? toggleSearchGroup(item.path) : openSearchRow(item)),
            menu: (event, item) => openMenu(event, () => searchRowMenu(item)),
            key: onSearchRowKey,
            leave: step => { if (step < 0) focusSearch(); },
            emptied: focusSearch
        });
        // The cut of the lines follows the width of the panel. It is measured when that changes, never while rows are written:
        // the browser would have to lay out the page again for every row.
        const width = new ResizeObserver(entries => {
            if (!isLiveInstance(instance)) return;
            const next = searchRoomFor(entries[entries.length - 1].contentRect.width);
            if (next === instance.searchRoom) return;
            instance.searchRoom = next;
            runWithInstance(instance, () => list.refresh());
        });
        instance.searchRoom = searchRoomFor(host.clientWidth);
        width.observe(host);
        registerDisposer(() => width.disconnect());
        return list;
    }

    // So many characters of the code fit into a row.
    function searchRoomFor(width) { return Math.max(12, Math.floor((width - SEARCH_ROW_SPACE) / SEARCH_CODE_CHAR)); }

    // Recheck whole words on complete lines: grep's locale may split a Unicode word.
    // Keep partial previews and server-only regular expressions visible.
    function searchHits(result) {
        const options = state.searchOptions || {};
        const pattern = buildReplaceRegExp(state.searchQuery, options);
        const hits = window.CodeStudioSearchModel.hitRanges(result.preview, pattern, REPLACE_LINE_LIMIT + 1);
        if (hits.length || !options.whole || result.preview_truncated) return Math.max(1, hits.length);
        if (options.regex && !buildReplaceRegExp(state.searchQuery, { ...options, whole: false })?.test(result.preview)) return 1;
        return 0;
    }

    // Everything the list shows, as flat rows with keys that survive an update. all: also what is folded.
    function searchRows(all) {
        const collapsed = !all && state.searchCollapsed || new Set();
        const job = state.searchReplaceOpen ? projectReplaceJob() : null;
        const groups = state.searchReplaceOpen ? projectReplaceGroups(job).map(group => ({ path: group.path, count: group.count, lines: group.rows }))
            : window.CodeStudioSearchModel.groupByFile(state.searchResults).map(group => ({ path: group.path, count: group.items.reduce((sum, item) => sum + item.hits, 0), lines: group.items }));
        return groups.flatMap(group => {
            const label = searchResultLabel(group.path);
            const head = { key: group.path, kind: 'file', path: group.path, label, count: group.count, open: !collapsed.has(group.path) };
            if (!head.open) return [head];
            return [head, ...group.lines.flatMap(line => {
                const row = { key: `${group.path}:${line.line}`, kind: 'line', path: group.path, label, line: line.line, preview: line.preview };
                if (!state.searchReplaceOpen) return [row];
                if (!line.matches) return [{ ...row, kind: 'replace', nomatch: !!job }];
                return Array.from({ length: line.matches }, (_, occurrence) => ({
                    ...row, key: `${row.key}:${occurrence}`, kind: 'replace', occurrence, parts: line.segments
                }));
            })];
        });
    }

    function createSearchRow(item) {
        const row = document.createElement('div');
        row.setAttribute('role', 'row');
        row.className = item.kind === 'file' ? 'cs-row cs-search-file' : item.kind === 'replace' ? 'cs-row cs-replace-match' : 'cs-row cs-search-result';
        row.innerHTML = item.kind === 'file'
            ? `<span class="cs-search-main" role="gridcell"><span class="cs-search-fold">${csIcon('chevron-down', 12)}</span>${fileBadge(item.path)}<strong></strong><span class="cs-row-label"></span></span><span class="cs-count"></span>`
            : '<span class="cs-search-main" role="gridcell"><em class="cs-search-line"></em><code class="cs-row-label"></code></span>';
        const actions = document.createElement('span');
        actions.className = 'cs-search-actions';
        actions.setAttribute('role', 'gridcell');
        const action = (icon, title, run) => {
            const button = studioButton('cs-iconbtn is-small', event => run(searchRowOf(event.currentTarget)));
            button.innerHTML = csIcon(icon, 14);
            button.title = title;
            button.setAttribute('aria-label', title);
            button.tabIndex = -1;
            actions.append(button);
            return button;
        };
        if (item.kind === 'file') {
            const button = action('replace-all', tr('codeStudio.replaceInThisFile', 'Replace in this file'), row => projectReplaceFile(row.path));
            button.dataset.replaceFileAction = '';
            button.dataset.replacePath = item.path;
        }
        if (item.kind === 'replace' && item.parts) {
            const button = action('replace', tr('codeStudio.replaceOne', 'Replace'), row => projectReplaceMatch(row.path, row.line, row.occurrence));
            button.dataset.replaceOne = '';
            button.dataset.replacePath = item.path;
        }
        action('close', tr('codeStudio.searchDismiss', 'Take out of the list'), dismissSearchRow).dataset.searchDismiss = '';
        row.append(actions);
        return row;
    }

    function searchRowOf(element) {
        const key = element.closest('[data-row]').dataset.key;
        return state.searchList.items.find(item => item.key === key);
    }

    function updateSearchRow(row, item) {
        setAttribute(row, 'title', item.kind === 'file' ? item.label : `${item.label}:${item.line}\n${String(item.preview).trim().slice(0, 300)}`);
        row.classList.toggle('is-active', item.key === state.searchAt);
        setAttribute(row, 'aria-level', item.kind === 'file' ? 1 : 2);
        const button = row.querySelector('[data-replace-file-action], [data-replace-one]');
        if (button) {
            const reason = item.kind === 'file' && state.searchTruncated ? projectReplaceHint() : projectReplaceReason();
            button.disabled = !!reason || (item.kind === 'file' && !item.count);
            setAttribute(button, 'title', button.getAttribute('aria-label') + (reason ? '\n' + reason : ''));
        }
        if (item.kind === 'file') {
            // The row of a file stays the same one while the replace row folds out and in.
            button.hidden = !state.searchReplaceOpen;
            setAttribute(row, 'data-replace-file', state.searchReplaceOpen ? item.path : null);
            setAttribute(row, 'aria-expanded', String(item.open));
            const folder = item.label.includes('/') ? item.label.slice(0, item.label.lastIndexOf('/')) : '';
            drawFileName(row.querySelector('strong'), baseName(item.path));
            setText(row.querySelector('.cs-row-label'), folder);
            setText(row.querySelector('.cs-count'), String(item.count));
            button.dataset.replaceCount = item.count;
            return;
        }
        row.dataset.searchPath = item.path;
        row.dataset.searchLine = item.line;
        setText(row.querySelector('.cs-search-line'), String(item.line));
        if (button) {
            button.dataset.replaceLine = item.line;
            button.dataset.replaceOccurrence = item.occurrence;
        }
        const html = item.kind === 'replace' ? replaceRowHtml(item) : searchLineHtml(item.preview);
        const code = row.querySelector('code');
        // Writing the same line again would drop a selection in it.
        if (code.csHtml === html) return;
        code.csHtml = html;
        code.innerHTML = html;
    }

    function searchLineHtml(preview) {
        const model = window.CodeStudioSearchModel;
        const ranges = model.hitRanges(preview, buildReplaceRegExp(state.searchQuery, state.searchOptions || {}));
        return model.snippet(preview, ranges, state.searchRoom).map(part => (part.hit ? `<mark>${markedHTML(part.text)}</mark>` : markedHTML(part.text))).join('');
    }

    function replaceRowHtml(item) {
        if (!item.parts) return markedHTML(String(item.preview || '').trim()) + (item.nomatch ? `<span class="cs-replace-nomatch">${esc(tr('codeStudio.replaceNoMatchLine', 'no match'))}</span>` : '');
        const { before, old, next, after } = replaceMatchPreview(item.parts, item.occurrence);
        const lead = window.CodeStudioSearchModel.shortLead(before, old.length + next.length, after.length, state.searchRoom);
        return `${markedHTML(lead)}<del class="cs-replace-old">${markedHTML(old)}</del><ins class="cs-replace-new">${markedHTML(next)}</ins>${markedHTML(after.slice(0, 200))}`;
    }

    /* ---- The view around the rows ---- */

    function renderSearchResults() {
        const list = state.searchList;
        if (!list || !searchForm()) return;
        renderSearchScope();
        list.set(state.searchPerformed && !state.searchError ? searchRows() : []);
        renderSearchSummary();
        renderSearchNote();
        updateProjectReplaceControls();
    }

    function renderSearchSummary(running) {
        const element = shellPart('[data-search-summary]');
        const count = state.searchResults.reduce((sum, result) => sum + result.hits, 0);
        const files = new Set(state.searchResults.map(result => result.path)).size;
        let text = '';
        if (running) text = running;
        else if (state.searchPerformed && count) {
            text = count === 1 ? tr('codeStudio.searchCountOne', '1 result') : files === 1 ? tr('codeStudio.searchCountFile', '{{count}} results in 1 file', { count: formatNumber(count) })
                : tr('codeStudio.searchCount', '{{count}} results in {{files}} files', { count: formatNumber(count), files: formatNumber(files) });
            if (state.searchLimited) text = tr('codeStudio.searchLimit', 'Incomplete search · Results shown: {{count}}', { count: formatNumber(count) });
            if (state.searchOversized) text += ' · ' + tr('codeStudio.searchSizeLimit', 'Some results were skipped due to the size limit');
            if (state.searchUnreadable) text += ' · ' + tr('codeStudio.searchReadableOnly', 'Only readable files were searched');
        }
        setText(element, text);
        element.title = text;
    }

    // What stands there instead of results: what to do, that nothing was found, or what went wrong.
    function renderSearchNote() {
        const note = shellPart('[data-search-note]');
        const options = state.searchOptions || {};
        const button = (id, label) => `<button type="button" class="cs-btn is-small" data-search-step="${id}">${esc(label)}</button>`;
        const page = (icon, title, hint, actions = '') => emptyPage(icon, title, hint, { actions, role: state.searchError ? 'alert' : '' });
        const readHelp = () => tr('codeStudio.searchReadHelp', 'The workspace account cannot read some files or folders. Choose a readable folder or ask the administrator to check read access.');
        let html = '';
        if (state.searchError) {
            const pattern = state.searchError.status === 400 && options.regex;
            const missingReadScope = state.searchError.status === 403 && GIT_MODEL.errorCode(state.searchError) === 'desktop_scope_required';
            html = GIT_MODEL.errorCode(state.searchError) === 'permission_denied'
                ? page('error', tr('codeStudio.searchFailed', 'The search did not work'), readHelp())
                : pattern ? page('regex', tr('codeStudio.searchPatternInvalid', 'This expression is not valid'), '', button('plain', tr('codeStudio.searchPlain', 'Search as plain text')))
                : missingReadScope ? page('error', tr('codeStudio.searchPermissionRequired', 'Search needs the desktop:read permission'), tr('codeStudio.searchPermissionHelp', 'Ask an AuraGo administrator to grant desktop:read access to this session or token. Retry the search after access changes.'))
                : page('error', tr('codeStudio.searchFailed', 'The search did not work'), errorText(state.searchError), button('retry', tr('codeStudio.previewRetry', 'Try again')));
        } else if (!state.searchPerformed) {
            html = state.searchAbort ? '' : page('search', '', tr('codeStudio.searchStart', 'Type what you are looking for'));
        } else if (!state.searchResults.length && (state.searchDismissed?.size || state.searchLimited || state.searchUnreadable)) {
            const hidden = state.searchDismissed?.size;
            const limited = state.searchLimited && tr('codeStudio.symbolsPartial', 'Partial results. Narrow the search.');
            const title = hidden ? tr('codeStudio.searchHidden', 'Matches have been hidden')
                : limited || tr('codeStudio.searchNoReadableHit', 'No matches in readable files');
            const help = [hidden && limited, state.searchOversized && tr('codeStudio.searchSizeLimit', 'Some results were skipped due to the size limit'), state.searchUnreadable && readHelp()].filter(Boolean).join(' ');
            html = page('search', title, help, hidden ? button('restore', tr('codeStudio.refresh', 'Refresh')) : '');
        } else if (!state.searchResults.length) {
            const limited = options.include || options.exclude || options.case || options.whole || (options.scope && options.scope !== WORKSPACE_ROOT);
            html = page('search', '', tr('codeStudio.searchNothing', 'Nothing found for "{{query}}"', { query: state.searchQuery }), limited ? button('widen', tr('codeStudio.searchWiden', 'Search without limits')) : '');
        }
        note.hidden = !html;
        if (note.csHtml === html) return;
        note.csHtml = html;
        note.innerHTML = html;
        note.querySelectorAll('[data-search-step]').forEach(element => element.addEventListener('click', bind(() => {
            const form = searchForm();
            if (element.dataset.searchStep === 'restore') state.searchDismissed.clear();
            if (element.dataset.searchStep === 'plain') form.elements.regex.checked = false;
            if (element.dataset.searchStep === 'widen') {
                form.elements.include.value = form.elements.exclude.value = '';
                form.elements.case.checked = form.elements.whole.checked = false;
                state.searchFolder = { tree: state.currentPath, path: WORKSPACE_ROOT };
                renderSearchLimits();
            }
            form.elements.q.focus();
            runSearch();
        })));
    }

    /* ---- Groups ---- */

    function searchPaths() { return Array.from(new Set(state.searchResults.map(result => result.path))); }

    function searchAllCollapsed() {
        const paths = searchPaths();
        return !!state.searchCollapsed && paths.length > 0 && paths.every(path => state.searchCollapsed.has(path));
    }

    function toggleSearchGroup(path, open = state.searchCollapsed && state.searchCollapsed.has(path)) {
        const collapsed = state.searchCollapsed = state.searchCollapsed || new Set();
        if (open) collapsed.delete(path);
        else collapsed.add(path);
        renderSearchResults();
        refreshHeads();
    }

    function toggleSearchGroups() {
        state.searchCollapsed = new Set(searchAllCollapsed() ? [] : searchPaths());
        renderSearchResults();
        refreshHeads();
    }

    // Like in a tree: Left folds a file or goes up to it, Right unfolds it. Space shows a hit and stays in the list.
    function onSearchRowKey(event, item, index) {
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
        if (event.key === 'Escape') {
            focusSearch();
            return true;
        }
        if (event.key === ' ') {
            if (item.kind === 'file') toggleSearchGroup(item.path);
            else openSearchRow(item).then(bind(() => state.searchList.focus(index)));
            return true;
        }
        if (event.key === 'Delete') {
            dismissSearchRow(item);
            return true;
        }
        if (event.key === 'ArrowLeft') {
            if (item.kind === 'file') {
                if (item.open) toggleSearchGroup(item.path, false);
            } else {
                state.searchList.focus(state.searchList.items.findIndex(row => row.key === item.path));
            }
            return true;
        }
        if (event.key === 'ArrowRight' && item.kind === 'file' && !item.open) {
            toggleSearchGroup(item.path, true);
            return true;
        }
        return false;
    }

    function searchRowMenu(item) {
        const file = item.kind === 'file';
        const reason = file && state.searchTruncated ? projectReplaceHint() : projectReplaceReason();
        return [
            !file && { label: tr('codeStudio.searchOpenResult', 'Open'), icon: 'file', run: () => openSearchRow(item) },
            state.searchReplaceOpen && (file || item.parts) && {
                label: file ? tr('codeStudio.replaceInThisFile', 'Replace in this file') : tr('codeStudio.replaceOne', 'Replace'), icon: file ? 'replace-all' : 'replace', disabled: !!reason, reason,
                run: () => (file ? projectReplaceFile(item.path) : projectReplaceMatch(item.path, item.line, item.occurrence))
            },
            { label: tr('codeStudio.copyPath', 'Copy path'), icon: 'copy-path', run: () => copyTextToClipboard(item.label) },
            !file && { label: tr('codeStudio.searchCopyLine', 'Copy line'), icon: 'copy', run: () => copyTextToClipboard(String(item.preview).trim()) },
            { type: 'separator' },
            { label: tr('codeStudio.searchDismiss', 'Take out of the list'), icon: 'close', run: () => dismissSearchRow(item) }
        ].filter(Boolean);
    }

    /* ---- Taking hits out of the list: they are not replaced either ---- */

    const searchDismissKey = result => `${result.path}\n${String(result.preview || '').trim()}`;

    function searchResultDismissed(result) {
        return !!state.searchDismissed && (state.searchDismissed.has(result.path) || state.searchDismissed.has(searchDismissKey(result)));
    }

    function dismissSearchRow(item) {
        state.searchDismissed = state.searchDismissed || new Set();
        state.searchDismissed.add(item.kind === 'file' ? item.path : searchDismissKey(item));
        state.searchResults = state.searchResults.filter(result => !searchResultDismissed(result));
        renderSearchResults();
        refreshHeads();
    }

    /* ---- Opening ---- */

    function openSearchRow(item) {
        state.searchAt = item.key;
        state.searchList.refresh();
        const model = window.CodeStudioSearchModel;
        const ranges = model.hitRanges(item.preview, buildReplaceRegExp(state.searchQuery, state.searchOptions || {}));
        const [from, to] = ranges[item.occurrence || 0] || [0, 0];
        return openSearchResult(item.path, item.line, from + 1, to - from);
    }

    // Ctrl+F3 goes from hit to hit, also while another view is open. F3 stays with the open file.
    function stepSearchResult(step) {
        const rows = searchRows(true);
        const hits = rows.filter(row => row.kind !== 'file');
        if (!hits.length) return undefined;
        const at = hits.findIndex(row => row.key === state.searchAt);
        const next = hits[at < 0 ? (step > 0 ? 0 : hits.length - 1) : (at + step + hits.length) % hits.length];
        if (state.searchCollapsed) state.searchCollapsed.delete(next.path);
        const opened = openSearchRow(next);
        renderSearchResults();
        if (viewIsVisible('search')) state.searchList.reveal(next.key);
        return opened;
    }

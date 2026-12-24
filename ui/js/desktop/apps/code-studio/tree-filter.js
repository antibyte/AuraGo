    // The filter of the file tree. Typing in the tree opens it: files and folders whose name contains the text stay, with the
    // folders on the way to them, also in folders that were never opened. With a slash the path counts, as in "store/get".

    const TREE_FILTER_DELAY = 70;

    function treeFilterMarkup() {
        const label = tr('codeStudio.filterFiles', 'Filter files');
        const close = tr('codeStudio.filterEnd', 'End the filter');
        return `<div class="cs-tree-filter" data-tree-filter hidden><div class="cs-field">${csIcon('filter', 14)}<input type="text" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="go" placeholder="${esc(label)}" aria-label="${esc(label)}">
            <span class="cs-count" role="status" hidden></span><button type="button" class="cs-iconbtn is-small" title="${esc(close)} (${esc(shortcutText('Escape'))})" aria-label="${esc(close)}">${csIcon('close', 12)}</button></div></div>`;
    }

    function treeFilterBar() {
        const host = viewHost('files');
        return host && host.querySelector('[data-tree-filter]');
    }

    function wireTreeFilter(bar) {
        const input = bar.querySelector('input');
        bar.querySelector('button').addEventListener('click', bind(() => {
            setTreeFilter('');
            focusTree();
        }));
        input.addEventListener('input', bind(() => {
            clearTimeout(state.treeFilterTimer);
            state.treeFilterTimer = setTimeout(bind(() => applyTreeFilter(input.value)), TREE_FILTER_DELAY);
        }));
        input.addEventListener('keydown', bind(event => {
            if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || !['Escape', 'Enter', 'ArrowDown'].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            clearTimeout(state.treeFilterTimer);
            if (event.key === 'Escape') {
                setTreeFilter('');
                focusTree();
                return;
            }
            applyTreeFilter(input.value);
            const { rows, list } = state.treeView;
            const hit = rows.findIndex(row => row.parts && row.parts[row.parts.length - 1].hit && (event.key === 'ArrowDown' || row.type === 'file'));
            if (hit < 0) return;
            list.focus(hit);
            if (event.key === 'Enter') activateTreeItem(rows[hit], event);
        }));
    }

    // text: typed in the tree while the keyboard was on a row. It goes on in the field.
    function openTreeFilter(text = '') {
        const tree = fileTree();
        const bar = treeFilterBar();
        if (!bar || !state.treeCache[state.currentPath]) return;
        cancelTreeEdit();
        tree.filtering = true;
        const input = bar.querySelector('input');
        input.value = tree.query + text;
        applyTreeFilter(input.value);
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
        // The names of folders that were never opened come from the list of the project.
        const target = state;
        const here = sameWorkspace(target);
        refreshProjectIndex().then(() => { if (here() && tree.filtering) runWithInstance(target, renderTree); });
    }

    function applyTreeFilter(text) {
        const tree = fileTree();
        const query = text.trim();
        if (tree.query === query && tree.filtering) {
            renderTree();
            return;
        }
        tree.query = query;
        tree.toggled.clear();
        if (state.treeView) state.treeView.scroller.scrollTop = 0;
        renderTree();
    }

    // '' ends the filter. The row the keyboard was on stays in sight.
    function setTreeFilter(text) {
        const tree = fileTree();
        clearTimeout(state.treeFilterTimer);
        const bar = treeFilterBar();
        if (bar) bar.querySelector('input').value = text;
        const { treeView } = state;
        const last = treeView && tree.query ? treeView.rows[treeView.list.active] : null;
        tree.filtering = !!text;
        applyTreeFilter(text);
        if (text || !last || !last.path) return;
        if (!showTreeRow(last.path)) runAsyncStep(state, () => revealInTree(last.path));
    }

    function renderTreeFilter() {
        const bar = treeFilterBar();
        if (!bar) return;
        const tree = fileTree();
        bar.hidden = !tree.filtering;
        const input = bar.querySelector('input');
        if (!tree.filtering && input.value) input.value = '';
        const count = bar.querySelector('.cs-count');
        count.hidden = !tree.query || !tree.hits;
        if (count.hidden) return;
        const { files, folders, more } = tree.hits;
        const found = files + folders;
        setText(count, formatNumber(found) + (more ? '+' : projectIndex().loading ? ' …' : ''));
        setAttribute(count, 'title', filterIsComplete() ? null : tr('codeStudio.filterPartial', 'Not all folders have been read yet.'));
    }

    function filterIsComplete() {
        const index = projectIndex();
        return !!index.files && !index.partial && !index.loading;
    }

    // Nothing has that name. Perhaps it stands in a file.
    function searchForFilter() {
        const { query } = fileTree();
        const folder = state.currentPath;
        setTreeFilter('');
        searchInFolder(folder);
        searchForm().elements.q.value = query;
        runSearch();
    }

    registerStudioCommands('file', [
        ['filter-files', () => tr('codeStudio.filterFiles', 'Filter files'), {
            icon: 'filter', words: ['filter files', 'find file in tree', 'dateien filtern', 'baum filtern', 'datei im baum suchen'], run: () => {
                showView('files');
                openTreeFilter();
            }
        }]
    ]);

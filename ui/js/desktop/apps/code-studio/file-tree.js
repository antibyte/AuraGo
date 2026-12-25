    // The file tree: which rows it shows now, the mouse, the keyboard and the selection. Its folders are read in tree-folders.js,
    // a row is drawn in file-tree-rows.js, new names are typed in tree-edit.js, files are dragged in tree-drag.js.
    //
    // state.treeView is there while the view is: { rows, list, view, tree, scroller, host }. view holds what all rows of one
    // drawing have in common.

    function mountTree(scroller) {
        scroller.innerHTML = `<div class="cs-tree-rows" role="tree" aria-multiselectable="true" aria-label="${esc(tr('codeStudio.files', 'Files'))}"></div><div class="cs-tree-message" data-tree-message></div>`;
        const host = scroller.firstElementChild;
        const list = createRowList(host, { scroller, select: true, create: createTreeRow, update: drawTreeRow, activate: activateTreeItem, key: treeKey, menu: showTreeMenu });
        state.treeView = {
            rows: [], list, tree: fileTree(), scroller, host,
            view: { open: new Map(), active: null, guide: null, fileStates: new Map(), folderStates: new Map(), menuKey: '', many: null, canDrag: false }
        };
        // The highlighted file counts as chosen, also when it was opened somewhere else: Ctrl and Shift go on from there. While the
        // clicked file is still being read, the one before it stays highlighted and does not count.
        host.addEventListener('click', bind(event => {
            const item = treeItemAt(event.target);
            if (!item || event.target.closest('button, input')) return;
            const { treeView } = state;
            const { active } = treeView.view;
            const adds = event.ctrlKey || event.metaKey || event.shiftKey;
            const leaving = treeView.opening && active && treeView.opening.from === active.path;
            if (adds && active && !leaving && treeView.clicked !== active.path) {
                const row = Array.from(host.children).find(child => child.dataset.filePath === active.path);
                treeView.clicked = active.path;
                list.clearSelection();
                if (row && item.path !== active.path) row.dispatchEvent(new MouseEvent('click', { bubbles: true, ctrlKey: true }));
            }
            if (!adds && item.type === 'file') treeView.clicked = item.path;
        }), true);
        host.addEventListener('click', bind(event => {
            const button = event.target.closest('[data-file-action]');
            if (button) runTreeAction(button);
            else drawTreeRows(); // The list has changed what is chosen.
        }));
        host.addEventListener('dblclick', bind(event => {
            const item = treeItemAt(event.target);
            if (item && item.type === 'file' && !event.target.closest('button, input')) openFile(item.path);
        }));
        scroller.addEventListener('contextmenu', bind(event => {
            if (event.defaultPrevented || event.target.closest('input')) return;
            event.preventDefault();
            event.stopPropagation();
            showTreeMenu(event, null);
        }));
        // A click beside the rows means the whole workspace, for example for the next new file.
        scroller.addEventListener('click', bind(event => {
            if (event.target.closest('.cs-row, button')) return;
            state.selectedDir = state.currentPath;
            list.clearSelection();
            drawTreeRows();
        }));
        wireTreeDrag(scroller, host);
        // A tablet that got a mouse: other buttons, so other rows.
        const onHover = bind(() => {
            list.set([]);
            renderTree();
        });
        TREE_HOVER.addEventListener('change', onHover);
        return () => {
            list.dispose();
            TREE_HOVER.removeEventListener('change', onHover);
            clearTimeout(state.treeChainTimer);
            state.treeView = null;
        };
    }

    function treeItemAt(element) {
        const row = element.closest && element.closest('[data-row]');
        const { treeView } = state;
        return row && treeView.host.contains(row) ? treeView.rows.find(item => item.key === row.dataset.key) || null : null;
    }

    // Draws the tree again. The list keeps scroll position, focus and selection.
    function renderTree() {
        const { treeView } = state;
        if (!treeView) return;
        const tree = fileTree();
        if (treeView.tree !== tree) {
            // Another workspace can have files of the same names.
            treeView.tree = tree;
            treeView.list.clearSelection();
            treeView.scroller.scrollTop = 0;
        }
        const common = { root: state.currentPath, listings: state.treeCache, failed: tree.failed };
        if (tree.query) {
            tree.hits = TREE_MODEL.filterRows({ ...common, finder: treeFinder(), query: tree.query, toggled: tree.toggled });
            findOnInTree();
            treeView.rows = tree.hits.rows;
        } else {
            tree.hits = tree.finder = null;
            treeView.rows = TREE_MODEL.buildRows({ ...common, expanded: state.expandedDirs, looking: tree.looking, draft: tree.edit && tree.edit.folder && !tree.edit.saved ? tree.edit : null });
        }
        drawTreeRows();
        renderTreeMessage();
        renderTreeFilter();
        followActiveFile();
        scheduleTreeChains();
    }

    // The same rows again, for tabs, Git and selection that have changed.
    function drawTreeRows() {
        const { treeView } = state;
        if (!treeView) return;
        const { view, rows, list } = treeView;
        const active = activeTab();
        view.drawing = {}; // Tells the rows that something may have changed.
        view.active = isSourceTab(active) ? active : null;
        view.open = new Map(state.openTabs.filter(isSourceTab).map(tab => [tab.path, tab]));
        view.guide = view.active ? TREE_MODEL.activeGuide(rows, view.active.path) : null;
        view.fileStates = new Map(Array.from(state.gitReview.files, ([path, change]) => [path, gitTreeKind(change)]));
        view.folderStates = TREE_MODEL.folderStates(view.fileStates);
        view.canDrag = canWrite() && TREE_HOVER.matches;
        // The keys of the chosen rows when there are several.
        const first = rows.find(row => list.selection(row).length > 1);
        view.many = first ? new Set(list.selection(first).map(row => row.key)) : null;
        list.set(rows);
    }

    // What stands below the rows: nothing read yet, nothing there, nothing found, or why nothing can be shown.
    function renderTreeMessage() {
        const { treeView, treeError, currentPath } = state;
        const box = treeView.scroller.querySelector('[data-tree-message]');
        const { tree } = treeView;
        const listing = state.treeCache[currentPath];
        const kind = treeError ? 'error' : !listing ? 'loading' : tree.query ? (tree.hits.rows.length || !tree.finder.atEnd() ? '' : 'none') : treeView.rows.length ? '' : 'empty';
        const complete = kind === 'none' && filterIsComplete();
        const signature = [kind, treeError, !!listing, canWrite(), complete].join('\n');
        if (box.csDrawn === signature) return;
        box.csDrawn = signature;
        const button = (id, icon, label) => `<button type="button" class="cs-btn" data-tree-do="${id}">${csIcon(icon, 14)}<span>${esc(label)}</span></button>`;
        const page = (icon, role, title, hint, actions) => emptyPage(icon, title, hint, { actions, role });
        if (kind === 'loading') {
            box.innerHTML = `<div class="cs-tree-loading" role="status" aria-label="${esc(tr('codeStudio.loadingFiles', 'Reading the files…'))}">${'<i class="cs-skeleton"></i>'.repeat(7)}</div>`;
        } else if (kind === 'error') {
            box.innerHTML = page('error', 'alert', listing ? '' : tr('codeStudio.filesFailed', 'The files could not be read'),
                listing ? tr('codeStudio.filesOld', 'The files could not be read again, so this list may be old. {{error}}', { error: treeError }) : treeError,
                button('retry', 'refresh', tr('codeStudio.previewRetry', 'Try again')));
        } else if (kind === 'none') {
            box.innerHTML = page('filter', 'status', tr('codeStudio.filterNone', 'No file is called that'), complete ? '' : tr('codeStudio.filterPartial', 'Not all folders have been read yet.'),
                button('search', 'search', tr('codeStudio.searchContents', 'Search in the files')));
        } else if (kind === 'empty') {
            box.innerHTML = canWrite()
                ? page('folder', '', tr('codeStudio.emptyFolder', 'Empty folder'), tr('codeStudio.emptyFolderHint', 'Make a file, or drag files here.'),
                    button('new-file', 'file-plus', tr('codeStudio.newFile', 'New File')) + button('upload', 'upload', tr('codeStudio.upload', 'Upload')))
                : page('folder', '', tr('codeStudio.emptyFolder', 'Empty folder'), tr('codeStudio.readOnlyReason', 'The desktop is read-only.'), '');
        } else {
            box.replaceChildren();
        }
        const actions = { retry: () => refreshFiles(state.currentPath), search: searchForFilter, upload: uploadFile, 'new-file': createNewFile };
        box.querySelectorAll('[data-tree-do]').forEach(element => element.addEventListener('click', bind(() => { actions[element.dataset.treeDo](); })));
    }

    /* ---- Finding rows ---- */

    // Brings the row of a path into sight and makes it the one the keyboard starts from. False when it has none.
    function showTreeRow(path) {
        const row = state.treeView && TREE_MODEL.rowOfPath(state.treeView.rows, path);
        if (row) state.treeView.list.reveal(row.key);
        return !!row;
    }

    function focusTreeRow(path) {
        const { treeView } = state;
        const row = treeView && TREE_MODEL.rowOfPath(treeView.rows, path);
        if (row) treeView.list.focus(treeView.rows.indexOf(row));
        return !!row;
    }

    // Where the keyboard is after something arrived: on it, unless it is busy elsewhere.
    function landOnTreeRow(path) {
        const { treeView } = state;
        const { activeElement } = document;
        return treeView && (activeElement === document.body || treeView.host.contains(activeElement)) ? focusTreeRow(path) : showTreeRow(path);
    }

    // The element of a path. In a long tree it exists only after its row was brought into sight.
    function treeRow(_tree, path) {
        if (!showTreeRow(path)) return null;
        const { key } = TREE_MODEL.rowOfPath(state.treeView.rows, path);
        return Array.from(state.treeView.host.children).find(row => row.dataset.key === key) || null;
    }

    function focusTree() {
        const { treeView } = state;
        if (!treeView) return;
        if (treeView.rows.length) treeView.list.focus(treeView.list.active);
        else treeView.scroller.querySelector('button')?.focus();
    }

    // The row of the open file follows the tabs. Folders on the way to it are unfolded once: who folds them again wants that.
    function highlightActiveTreeRow() {
        if (!state.treeView) return;
        renderTimeline();
        drawTreeRows();
        followActiveFile();
    }

    function followActiveFile() {
        const { view, tree } = state.treeView;
        const path = view.active ? view.active.path : '';
        if (path === tree.revealed || !viewIsVisible('files')) return;
        tree.revealed = path;
        if (!path || tree.edit || tree.query) return;
        if (!showTreeRow(path)) runAsyncStep(state, () => revealInTree(path));
    }

    // The folder in which something new belongs: that of the row the keyboard is on, else the one used last.
    function targetDirectory() {
        const { treeView } = state;
        const row = treeView && treeView.host.contains(document.activeElement) ? treeView.rows[treeView.list.active] : null;
        if (row) return row.type === 'file' ? parentPath(row.path) : row.path;
        const current = normalizeCodeStudioPath(state.currentPath);
        const selected = normalizeCodeStudioPath(state.selectedDir || current);
        return TREE_MODEL.isInside(selected, current) && (state.expandedDirs.has(selected) || state.treeCache[selected]) ? selected : current;
    }

    // What an action on this row is about: all chosen rows when it is one of them. Of a folder and what is in it only the folder.
    function treeTargets(item) {
        const chosen = state.treeView.list.selection(item).filter(row => !row.note && !row.draft);
        return FILE_MOVES.topmost(chosen.map(row => row.entry));
    }

    /* ---- Pressing ---- */

    function activateTreeItem(item, event) {
        if (item.draft) return;
        if (item.note) {
            if (item.note !== 'error') return;
            openTreeFolder(item.path);
            return;
        }
        // The second click of a double click: a folder has folded or unfolded with the first one, a file is opened by dblclick.
        if (event.detail > 1) return;
        if (item.type === 'directory') {
            state.selectedDir = item.path;
            toggleTreeFolder(item.path);
            return;
        }
        state.selectedDir = parentPath(item.path);
        if (event.type === 'keydown') openFile(item.path).then(bind(tab => { if (tab && activeTab() === tab) focusEditor(); }));
        else {
            const { treeView } = state;
            const opening = treeView.opening = { from: treeView.view.active ? treeView.view.active.path : '' };
            openFilePreview(item.path).finally(() => { if (treeView.opening === opening) treeView.opening = null; });
        }
    }

    function runTreeAction(button) {
        const item = treeItemAt(button);
        const action = button.dataset.fileAction;
        if (!item) return;
        if (policyDisables(action)) {
            flashStatus(unavailableReason(action), 5000);
            return;
        }
        if (action === 'menu') showTreeMenu(button, item);
        else if (action === 'rename') renamePath(item.entry);
        else if (action === 'delete') deletePaths([item.entry]);
        else if (action === 'download') downloadFile(item.entry);
    }

    // Answers true for the keys it takes. Up, Down, Home, End, Enter, Ctrl+A and Shift with the arrows belong to the list.
    function treeKey(event, item, index) {
        const { tree, rows, list, view } = state.treeView;
        const { key } = event;
        const command = event.ctrlKey || event.metaKey;
        if (key === 'ArrowDown' && event.shiftKey && event.altKey && !command) { // As a line in the editor.
            if (item.entry) duplicatePaths(treeTargets(item));
            return true;
        }
        if (event.shiftKey || view.many || command) queueMicrotask(bind(drawTreeRows)); // The list may choose other rows now.
        if (command) return !event.altKey && !event.shiftKey && treeCommandKey(key, item);
        if (event.altKey) return false;
        if (key === 'Escape') {
            if (giveUpCut()) return true;
            if (view.many) list.clearSelection();
            else if (tree.query) setTreeFilter('');
            else return false;
            drawTreeRows();
            return true;
        }
        if (key.length === 1 && /[\p{L}\p{N}._-]/u.test(key)) {
            openTreeFilter(key);
            return true;
        }
        if (item.note || item.draft) {
            if (key !== 'ArrowLeft') return key === 'ArrowRight';
        } else if (key === ' ') {
            if (item.type === 'file') openFilePreview(item.path);
            else toggleTreeFolder(item.path);
            return true;
        } else if (key === 'F2') {
            renamePath(item.entry);
            return true;
        } else if (key === 'Delete') {
            deletePaths(treeTargets(item));
            return true;
        } else if (key === 'ArrowRight') {
            if (event.shiftKey || item.type === 'file') return false; // On to the buttons of the row.
            if (!item.expanded) toggleTreeFolder(item.path);
            else if (rows[index + 1] && rows[index + 1].depth > item.depth) list.focus(index + 1);
            return true;
        } else if (key !== 'ArrowLeft') {
            return false;
        } else if (item.expanded) {
            toggleTreeFolder(item.path);
            return true;
        }
        const above = TREE_MODEL.parentRow(rows, item);
        if (above) list.focus(rows.indexOf(above));
        return true;
    }

    function treeCommandKey(key, item) {
        switch (key.toLowerCase()) {
            case 'x': if (item.entry) takeIntoClipboard(treeTargets(item), true); return true;
            case 'c': if (item.entry) takeIntoClipboard(treeTargets(item), false); return true;
            case 'v': pasteTreeFiles(item.type === 'file' ? parentPath(item.path) : item.path); return true;
            case 'z': if (lastRemoval()) undoRemoval(); return true;
            case 'enter': if (item.type === 'file') openToSide(item.path); return true;
            case 'backspace': if (item.entry) deletePaths(treeTargets(item)); return true;
            default: return false;
        }
    }

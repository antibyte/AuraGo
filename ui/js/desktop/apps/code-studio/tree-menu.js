    // The menu of the file tree: on a row with the right button, the menu key or the "..." a finger can press, and beside the
    // rows for the folder the whole tree shows. For several chosen rows it holds what works for all of them.

    function showTreeMenu(anchor, item) {
        const { treeView } = state;
        if (item && !item.entry) return;
        const { list, rows } = treeView;
        // Folders in one row: the name under the pointer is meant.
        const part = item && anchor.target && anchor.target.closest('[data-tree-part]');
        const named = part && part.dataset.treePart !== item.path ? { path: part.dataset.treePart, name: baseName(part.dataset.treePart), type: 'directory' } : null;
        const targets = !item ? [] : named ? [named] : treeTargets(item);
        if (item) {
            if (targets.length < 2 && TREE_HOVER.matches) list.clearSelection(); // With a finger the menu adds to the choice.
            if (anchor.target) list.focus(rows.indexOf(item)); // The menu gives the keyboard back to it.
        }
        const items = !item ? treeFolderMenu(null) : targets.length > 1 ? treeManyMenu(item, targets) : targets[0].type === 'directory' ? treeFolderMenu(targets[0]) : treeFileMenu(targets[0], item);
        const title = targets.length ? fileNames(targets, 2) : projectName();
        const menu = openMenu(anchor, items.map(usableMenuItem), { label: title, title, onClose: () => markMenuRow('') });
        markMenuRow(menu && item ? item.key : '');
    }

    // The row the menu is about, while the keyboard is in the menu.
    function markMenuRow(key) {
        if (!state.treeView || state.treeView.view.menuKey === key) return;
        state.treeView.view.menuKey = key;
        drawTreeRows();
    }

    // A read-only desktop locks what writes and says why.
    function usableMenuItem(item) {
        const entry = Object.assign({}, item, item.shortcut && { shortcut: shortcutText(item.shortcut) });
        return item.id && policyDisables(item.id) ? Object.assign(entry, { disabled: true, reason: unavailableReason(item.id) }) : entry;
    }

    const treeMenuItem = (id, label, icon, run, more) => ({ id, label, icon, action: bind(run), ...more });
    const TREE_MENU_LINE = { separator: true };

    function treeNewItems(folder) {
        return [
            treeMenuItem('new-file', tr('codeStudio.newFile', 'New File'), 'file-plus', () => createNewFile(folder)),
            treeMenuItem('new-folder', tr('codeStudio.newFolder', 'New Folder'), 'folder-plus', () => createNewFolder(folder)),
            treeMenuItem('upload', tr('codeStudio.uploadHere', 'Upload files here'), 'upload', () => uploadFile(folder)),
            ...treePasteItems(folder)
        ];
    }

    // Files as they are, folders as ZIP. With what Git has only where there is a repository.
    function treeDownloadItems(targets) {
        const one = targets.length === 1;
        const folders = targets.filter(entry => entry.type === 'directory');
        const load = git => () => downloadEntries(targets, { git });
        const items = [treeMenuItem('download', one && folders.length ? tr('codeStudio.downloadZip', 'Download as ZIP') : tr('codeStudio.download', 'Download'), 'download', load(false))];
        if (folders.some(entry => folderHasGit(entry.path))) items.push(treeMenuItem('download-git', one ? tr('codeStudio.downloadZipGit', 'Download as ZIP with Git history') : tr('codeStudio.downloadGit', 'Download with Git history'), 'download', load(true)));
        return items;
    }

    function treePathItems(targets) {
        const join = change => targets.map(entry => change(entry.path)).join('\n');
        return [
            treeMenuItem('copy-path', tr('codeStudio.copyPath', 'Copy path'), 'copy-path', () => copyTextToClipboard(join(path => path))),
            treeMenuItem('copy-relative', tr('codeStudio.copyRelativePath', 'Copy relative path'), 'copy', () => copyTextToClipboard(join(codeStudioDesktopPath)))
        ];
    }

    function treeFileMenu(file, item) {
        const items = [
            treeMenuItem('open', tr('desktop.file_dialog_open', 'Open'), 'file', () => openFile(file.path)),
            treeMenuItem('open-to-side', tr('codeStudio.openToSide', 'Open to the Side'), 'split-right', () => openToSide(file.path), { shortcut: 'Ctrl+Enter' }),
            treeMenuItem('compare-with', tr('codeStudio.diffCompareWith', 'Compare with…'), 'compare', () => chooseFileToCompare(file.path))
        ];
        if (VIEWER.besideOf(file.path)) items.push(treeMenuItem('view-beside', tr('codeStudio.previewOpenMenu', 'Open Preview'), 'preview', () => openBeside(file.path)));
        else if (isPreviewablePath(file.path)) {
            items.push(treeMenuItem('preview-open', tr('codeStudio.previewOpenMenu', 'Open Preview'), 'preview', () => openPreview(file.path)));
            items.push(treeMenuItem('preview-browser-tab', tr('codeStudio.previewOpenTabMenu', 'Open in Browser Tab'), 'external', () => openPreviewInBrowserTab(file.path)));
        }
        if (state.gitIsRepo) items.push(TREE_MENU_LINE, ...gitTreeActions(file.path));
        items.push(TREE_MENU_LINE, ...treeNewItems(parentPath(file.path)), TREE_MENU_LINE);
        items.push(...treeClipboardItems([file]), ...treeChoiceItems(item), TREE_MENU_LINE);
        items.push(treeMenuItem('rename', tr('codeStudio.rename', 'Rename'), 'rename', () => renamePath(file), { shortcut: 'F2' }));
        items.push(...treeDownloadItems([file]), ...treePathItems([file]), TREE_MENU_LINE);
        items.push(treeMenuItem('delete', tr('desktop.delete', 'Delete'), 'trash', () => deletePaths([file]), { shortcut: 'Delete', tone: 'danger' }));
        return items;
    }

    // folder: null for the one the whole tree shows.
    function treeFolderMenu(folder) {
        const path = folder ? folder.path : state.currentPath;
        const items = treeNewItems(path);
        items.push(TREE_MENU_LINE, treeMenuItem('search-in-folder', tr('codeStudio.searchInFolder', 'Search in this folder'), 'search', () => searchInFolder(path)));
        if (!folder) {
            if (state.currentPath !== WORKSPACE_ROOT) items.push(treeMenuItem('show-all', tr('codeStudio.showAllFiles', 'Show all files'), 'files', () => showWholeTree()));
            items.push(...treeDownloadItems([{ path, name: path === WORKSPACE_ROOT ? 'workspace' : baseName(path), type: 'directory' }]));
            items.push(TREE_MENU_LINE, ...commandMenu(['filter-files', 'refresh', 'collapse-all']));
            return items;
        }
        items.push(treeMenuItem('open-folder', tr('codeStudio.showOnlyFolder', 'Show only this folder'), 'folder-only', () => showOnlyFolder(path)));
        const row = TREE_MODEL.rowOfPath(state.treeView.rows, path);
        items.push(TREE_MENU_LINE, ...treeClipboardItems([folder]));
        if (row && row.path === path) items.push(...treeChoiceItems(row));
        items.push(TREE_MENU_LINE, treeMenuItem('rename', tr('codeStudio.rename', 'Rename'), 'rename', () => renamePath(folder), { shortcut: 'F2' }));
        items.push(...treeDownloadItems([folder]), ...treePathItems([folder]), TREE_MENU_LINE);
        items.push(treeMenuItem('delete', tr('desktop.delete', 'Delete'), 'trash', () => deletePaths([folder]), { shortcut: 'Delete', tone: 'danger' }));
        return items;
    }

    function treeManyMenu(item, targets) {
        const files = targets.filter(entry => entry.type === 'file');
        const count = formatNumber(targets.length);
        return [
            { header: tr('codeStudio.chosenCount', '{{count}} chosen', { count }) },
            treeMenuItem('open', tr('desktop.file_dialog_open', 'Open'), 'file', () => openTreeFiles(files), { hidden: !files.length }),
            treeMenuItem('compare', tr('codeStudio.diffCompareTwo', 'Compare the two files'), 'compare', () => compareFiles(files[0].path, files[1].path), { hidden: files.length !== 2 || targets.length !== 2 }),
            TREE_MENU_LINE,
            ...treeClipboardItems(targets),
            ...treeChoiceItems(item),
            TREE_MENU_LINE,
            ...treeDownloadItems(targets),
            ...treePathItems(targets),
            TREE_MENU_LINE,
            treeMenuItem('delete', tr('desktop.delete', 'Delete'), 'trash', () => deletePaths(targets), { shortcut: 'Delete', tone: 'danger' })
        ];
    }

    async function openTreeFiles(files) {
        const target = state;
        const here = sameWorkspace(target);
        for (const file of files) {
            if (!here()) return;
            await runAsyncStep(target, () => openFile(file.path));
        }
    }

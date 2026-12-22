    // Explorer tree: loading folders, the rows, the full keyboard path, drag and drop and the row menu.

    async function refreshFiles(path) {
        const target = state;
        if (!target) return;
        const request = target.treeRequest = Symbol();
        const nextPath = normalizeCodeStudioPath(path || WORKSPACE_ROOT);
        if (state.currentPath !== nextPath) state.selectedDir = nextPath;
        state.currentPath = nextPath;
        try {
            const result = await apiClient.files(nextPath);
            if (!isLiveInstance(target) || target.treeRequest !== request) return;
            runWithInstance(target, () => {
                state.files = sortTreeEntries(result.files || []);
                state.treeCache[nextPath] = state.files.slice();
                renderSidebar();
                renderStatus();
            });
        } catch (err) {
            if (isLiveInstance(target) && target.treeRequest === request) {
                runWithInstance(target, () => renderSidebar(err.message || String(err)));
            }
        }
    }

    function sortTreeEntries(entries) {
        return (Array.isArray(entries) ? entries.slice() : []).sort((a, b) => {
            if (a.type === b.type) return String(a.name || '').localeCompare(String(b.name || ''));
            return a.type === 'directory' ? -1 : 1;
        });
    }

    function targetDirectory() {
        const current = normalizeCodeStudioPath(state.currentPath);
        const selected = normalizeCodeStudioPath(state.selectedDir || current);
        if (selected === current) return current;
        if (!selected.startsWith(current + '/')) return current;
        if (state.expandedDirs.has(selected) || state.treeCache[selected]) return selected;
        return current;
    }

    async function reloadTreeDirectory(dir) {
        const target = state;
        if (!isLiveInstance(target)) return;
        const path = normalizeCodeStudioPath(dir);
        if (path === target.currentPath) {
            await refreshFiles(path);
            return;
        }
        try {
            const result = await apiClient.files(path);
            if (!isLiveInstance(target)) return;
            runWithInstance(target, () => {
                state.treeCache[path] = sortTreeEntries(result.files || []);
                renderSidebar();
            });
        } catch (err) {
            if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
        }
    }

    async function revealInTree(path) {
        const target = state;
        if (!isLiveInstance(target)) return;
        const filePath = normalizeCodeStudioPath(path);
        const root = target.currentPath;
        if (filePath === root || !filePath.startsWith(root + '/')) return;
        const relative = filePath.slice(root.length + 1).split('/');
        relative.pop();
        let dir = root;
        let changed = false;
        for (const part of relative) {
            dir += '/' + part;
            if (!target.expandedDirs.has(dir)) {
                target.expandedDirs.add(dir);
                changed = true;
            }
            if (!target.treeCache[dir]) {
                try {
                    const result = await apiClient.files(dir);
                    if (!isLiveInstance(target) || target.currentPath !== root) return;
                    runWithInstance(target, () => { state.treeCache[dir] = sortTreeEntries(result.files || []); });
                    changed = true;
                } catch (_) {
                    return;
                }
            }
        }
        if (!isLiveInstance(target)) return;
        if (changed) runWithInstance(target, renderSidebar);
        else runWithInstance(target, highlightActiveTreeRow);
    }

    function cssEscape(value) {
        if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(String(value));
        return String(value).replace(/["\\]/g, '\\$&');
    }

    function treeItemRow(file, depth) {
        const isDir = file.type === 'directory';
        const isExpanded = isDir && state.expandedDirs.has(file.path);
        const active = activeTab();
        const isActive = !isDir && !!active && active.path === file.path;
        const isSelected = isDir && state.selectedDir === file.path && file.path !== state.currentPath;
        const isOpen = !isDir && state.openTabs.some(tab => tab.path === file.path);
        const isModified = !isDir && state.openTabs.some(tab => tab.path === file.path && tab.modified);
        const indent = depth * 14;
        const icon = isDir
            ? (isExpanded ? iconMarkup('folder-open', 'D', 'cs-file-papirus-icon', 16) : iconMarkup('folder', 'D', 'cs-file-papirus-icon', 16))
            : iconMarkup(fileIconName(file.name), fileIcon(file.name), 'cs-file-papirus-icon', 16);
        const chevron = isDir
            ? `<span class="cs-tree-chevron${isExpanded ? ' expanded' : ''}">\u203a</span>`
            : '<span class="cs-tree-chevron-spacer"></span>';
        const childrenHtml = isDir && isExpanded ? treeChildrenHtml(file.path, depth + 1) : '';
        const classes = ['cs-tree-item', isDir ? 'is-dir' : 'is-file', isActive ? 'active' : '', isSelected ? 'selected' : '', isOpen ? 'is-open' : '', isModified ? 'is-modified' : ''].filter(Boolean).join(' ');
        const expandedAttr = isDir ? ` aria-expanded="${isExpanded ? 'true' : 'false'}"` : '';
        return `<div class="${classes}" role="treeitem" tabindex="0"${expandedAttr} aria-selected="${isActive || isSelected ? 'true' : 'false'}" data-file-path="${esc(file.path)}" data-type="${esc(file.type)}" data-depth="${depth}" title="${esc(file.path)}" style="padding-left:${6 + indent}px">
            ${chevron}
            <span class="cs-file-icon">${icon}</span>
            <span class="cs-file-name">${esc(file.name)}</span>
            ${isDir ? '' : gitTreeMarker(file.path)}
            <span class="cs-file-actions">
                <span role="button" tabindex="0" class="cs-file-action" data-file-action="rename" title="${esc(tr('codeStudio.rename', 'Rename'))}">${iconMarkup('edit', 'E', 'cs-file-action-icon', 14)}</span>
                ${!isDir ? `<span role="button" tabindex="0" class="cs-file-action" data-file-action="download" title="${esc(tr('codeStudio.download', 'Download'))}">${iconMarkup('download', 'D', 'cs-file-action-icon', 14)}</span>` : ''}
                <span role="button" tabindex="0" class="cs-file-action danger" data-file-action="delete" title="${esc(tr('desktop.delete', 'Delete'))}">${iconMarkup('trash', 'X', 'cs-file-action-icon', 14)}</span>
            </span>
        </div>${childrenHtml}`;
    }

    function treeChildrenHtml(dirPath, depth) {
        const children = state.treeCache[dirPath];
        if (!children) return '<div class="cs-tree-children" data-dir-path="' + esc(dirPath) + '"></div>';
        if (!children.length) {
            return '<div class="cs-tree-children" data-dir-path="' + esc(dirPath) + '"><div class="cs-tree-empty" style="padding-left:' + (24 + depth * 14) + 'px">' + esc(tr('codeStudio.emptyFolder', 'Empty folder')) + '</div></div>';
        }
        return '<div class="cs-tree-children" data-dir-path="' + esc(dirPath) + '">' +
            children.map(file => treeItemRow(file, depth)).join('') + '</div>';
    }

    async function expandDirectory(dirPath) {
        const target = state;
        if (!isLiveInstance(target)) return;
        if (state.expandedDirs.has(dirPath)) {
            state.expandedDirs.delete(dirPath);
            renderSidebar();
            return;
        }
        state.expandedDirs.add(dirPath);
        if (!state.treeCache[dirPath]) {
            renderSidebar();
            try {
                const result = await apiClient.files(dirPath);
                if (!isLiveInstance(target)) return;
                runWithInstance(target, () => {
                    state.treeCache[dirPath] = sortTreeEntries(result.files || []);
                    renderSidebar();
                });
            } catch (err) {
                if (isLiveInstance(target)) {
                    runWithInstance(target, () => {
                        state.expandedDirs.delete(dirPath);
                        renderSidebar();
                        showOperationError(err);
                    });
                }
            }
        } else {
            renderSidebar();
        }
    }

    function collapseAllDirectories() {
        state.expandedDirs.clear();
        state.selectedDir = state.currentPath;
        renderSidebar();
    }

    function activateTreeRow(row) {
        const filePath = row.dataset.filePath;
        if (row.dataset.type === 'directory') {
            state.selectedDir = filePath;
            expandDirectory(filePath);
        } else {
            state.selectedDir = codeStudioParentPath(filePath);
            openFile(filePath);
        }
    }

    function visibleTreeRows() {
        const root = studioRoot();
        return root ? Array.from(root.querySelectorAll('.cs-tree-item')) : [];
    }

    function treeParentRow(row, rows) {
        const depth = Number(row.dataset.depth || 0);
        if (depth <= 0) return null;
        for (let i = rows.indexOf(row) - 1; i >= 0; i--) {
            if (Number(rows[i].dataset.depth || 0) < depth) return rows[i];
        }
        return null;
    }

    function treeRowKeydown(event, row) {
        const filePath = row.dataset.filePath;
        const isDir = row.dataset.type === 'directory';
        const rows = visibleTreeRows();
        const index = rows.indexOf(row);
        const focusRow = target => { if (target) target.focus(); };
        switch (event.key) {
            case 'Enter':
            case ' ':
                event.preventDefault();
                activateTreeRow(row);
                break;
            case 'ArrowDown':
                event.preventDefault();
                focusRow(rows[index + 1]);
                break;
            case 'ArrowUp':
                event.preventDefault();
                focusRow(rows[index - 1]);
                break;
            case 'ArrowRight':
                event.preventDefault();
                if (isDir && !state.expandedDirs.has(filePath)) {
                    state.selectedDir = filePath;
                    expandDirectory(filePath);
                } else {
                    focusRow(rows[index + 1]);
                }
                break;
            case 'ArrowLeft':
                event.preventDefault();
                if (isDir && state.expandedDirs.has(filePath)) expandDirectory(filePath);
                else focusRow(treeParentRow(row, rows));
                break;
            case 'Home':
                event.preventDefault();
                focusRow(rows[0]);
                break;
            case 'End':
                event.preventDefault();
                focusRow(rows[rows.length - 1]);
                break;
            case 'F2': {
                event.preventDefault();
                const file = findFileInTree(filePath);
                if (file) renamePath(file);
                break;
            }
            case 'Delete': {
                event.preventDefault();
                const file = findFileInTree(filePath);
                if (file) deletePath(file);
                break;
            }
            default:
                break;
        }
    }

    function wireSidebarTreeEvents(sidebar) {
        sidebar.querySelectorAll('.cs-tree-item').forEach(row => {
            row.addEventListener('click', bind(event => {
                if (event.target.closest('[data-file-action]')) return;
                activateTreeRow(row);
            }));
            row.addEventListener('dblclick', bind(event => {
                if (event.target.closest('[data-file-action]')) return;
                if (row.dataset.type === 'directory') refreshFiles(row.dataset.filePath);
            }));
            row.addEventListener('keydown', bind(event => treeRowKeydown(event, row)));
            row.addEventListener('contextmenu', bind(event => {
                event.preventDefault();
                event.stopPropagation();
                const file = findFileInTree(row.dataset.filePath);
                if (!file) return;
                if (file.type === 'directory') state.selectedDir = file.path;
                showTreeContextMenu(file, event.clientX, event.clientY);
            }));
        });
        sidebar.querySelectorAll('[data-file-action]').forEach(btn => {
            btn.addEventListener('click', bind(event => {
                event.stopPropagation();
                const filePath = btn.closest('[data-file-path]').dataset.filePath;
                const file = findFileInTree(filePath);
                if (!file) return;
                const action = btn.dataset.fileAction;
                if (action === 'rename') renamePath(file);
                if (action === 'delete') deletePath(file);
                if (action === 'download') downloadFile(file);
            }));
            btn.addEventListener('keydown', bind(event => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                event.stopPropagation();
                btn.click();
            }));
        });
        const tree = sidebar.querySelector('[data-file-tree]');
        if (tree) {
            tree.addEventListener('contextmenu', bind(event => {
                if (event.target.closest('.cs-tree-item')) return;
                event.preventDefault();
                event.stopPropagation();
                state.selectedDir = state.currentPath;
                showTreeContextMenu(null, event.clientX, event.clientY);
            }));
        }
    }

    function showTreeContextMenu(file, x, y) {
        const isDir = !file || file.type === 'directory';
        const dirPath = !file ? state.currentPath : (isDir ? file.path : codeStudioParentPath(file.path));
        const items = [];
        if (file && !isDir) items.push({ id: 'open', label: tr('desktop.file_dialog_open', 'Open'), icon: 'file', action: bind(() => openFile(file.path)) });
        if (file && !isDir) items.push({ id: 'open-to-side', label: tr('codeStudio.openToSide', 'Open to the Side'), icon: 'columns', action: bind(() => openToSide(file.path)) }); // IDE package 1A
        if (file && !isDir && state.gitIsRepo) items.push(...gitTreeActions(file.path));
        if (file && !isDir && isPreviewablePath(file.path)) { // Plan B
            items.push({ id: 'preview-open', label: tr('codeStudio.previewOpenMenu', 'Open Preview'), icon: 'columns', action: bind(() => openPreview(file.path)) });
            items.push({ id: 'preview-browser-tab', label: tr('codeStudio.previewOpenTabMenu', 'Open in Browser Tab'), icon: 'layout', action: bind(() => openPreviewInBrowserTab(file.path)) });
        }
        if (file && isDir) items.push({ id: 'open-folder', label: tr('desktop.file_dialog_open', 'Open'), icon: 'folder-open', action: bind(() => refreshFiles(file.path)) });
        items.push({ id: 'new-file', label: tr('codeStudio.newFile', 'New File'), icon: 'file-plus', action: bind(() => {
            state.selectedDir = dirPath;
            if (file && isDir) state.expandedDirs.add(dirPath);
            createNewFile();
        }) });
        items.push({ id: 'new-folder', label: tr('codeStudio.newFolder', 'New Folder'), icon: 'folder-plus', action: bind(() => {
            state.selectedDir = dirPath;
            if (file && isDir) state.expandedDirs.add(dirPath);
            createNewFolder();
        }) });
        if (file) {
            items.push({ separator: true });
            items.push({ id: 'rename', label: tr('codeStudio.rename', 'Rename'), icon: 'edit', shortcut: 'F2', action: bind(() => renamePath(file)) });
            if (!isDir) items.push({ id: 'download', label: tr('codeStudio.download', 'Download'), icon: 'download', action: bind(() => downloadFile(file)) });
            items.push({ id: 'copy-path', label: tr('codeStudio.copyPath', 'Copy path'), icon: 'copy', action: bind(() => copyTextToClipboard(file.path)) });
            items.push({ separator: true });
            items.push({ id: 'delete', label: tr('desktop.delete', 'Delete'), icon: 'trash', shortcut: 'Del', action: bind(() => deletePath(file)) });
        } else {
            items.push({ separator: true });
            items.push({ id: 'refresh', label: tr('codeStudio.refresh', 'Refresh'), icon: 'refresh', action: bind(() => refreshFiles(state.currentPath)) });
        }
        showStudioContextMenu(x, y, items);
    }

    function highlightActiveTreeRow() {
        const root = studioRoot();
        if (!root) return;
        const active = activeTab();
        root.querySelectorAll('.cs-tree-item').forEach(row => {
            const isFile = row.dataset.type !== 'directory';
            const path = row.dataset.filePath;
            const isActive = isFile && !!active && path === active.path;
            row.classList.toggle('active', isActive);
            row.classList.toggle('is-open', isFile && state.openTabs.some(tab => tab.path === path));
            row.classList.toggle('is-modified', isFile && state.openTabs.some(tab => tab.path === path && tab.modified));
            if (isFile) row.setAttribute('aria-selected', isActive ? 'true' : 'false');
        });
    }

    function findFileInTree(path) {
        for (const files of Object.values(state.treeCache)) {
            const found = files.find(f => f.path === path);
            if (found) return found;
        }
        const found = state.files.find(f => f.path === path);
        if (found) return found;
        const name = path.split('/').filter(Boolean).pop() || '';
        return { path, name, type: 'file', size: 0 };
    }

    function wireSidebarDragDrop(sidebar) {
        sidebar.ondragover = bind(event => {
            event.preventDefault();
            if (canWrite()) sidebar.classList.add('dragover');
        });
        sidebar.ondragleave = bind(() => sidebar.classList.remove('dragover'));
        sidebar.ondrop = bind(async event => {
            const target = state;
            if (!canWrite(target)) return;
            event.preventDefault();
            sidebar.classList.remove('dragover');
            const files = Array.from(event.dataTransfer && event.dataTransfer.files ? event.dataTransfer.files : []);
            const dropRow = event.target.closest && event.target.closest('.cs-tree-item[data-type="directory"]');
            const uploadDir = dropRow ? dropRow.dataset.filePath : targetDirectory();
            try {
                for (const file of files) {
                    if (!canWrite(target)) return;
                    await apiClient.uploadFile(uploadDir, file);
                    if (isLiveInstance(target)) runWithInstance(target, scheduleGitRefresh);
                    if (!canWrite(target)) return;
                }
                if (files.length) await runAsyncStep(target, () => reloadTreeDirectory(uploadDir));
            } catch (err) {
                if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
            }
        });
    }

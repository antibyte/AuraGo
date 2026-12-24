    // Explorer tree: loading folders, the rows, the full keyboard path, drag and drop and the row menu.

    async function refreshFiles(path) {
        const target = state;
        if (!target) return;
        const request = target.treeRequest = Symbol();
        const ask = requestsOf(target);
        const nextPath = normalizeCodeStudioPath(path || WORKSPACE_ROOT);
        if (state.currentPath !== nextPath) state.selectedDir = nextPath;
        state.currentPath = nextPath;
        try {
            const result = await ask(() => apiClient.files(nextPath));
            if (!isLiveInstance(target) || target.treeRequest !== request) return;
            runWithInstance(target, () => {
                state.files = sortTreeEntries(result.files || []);
                state.treeCache[nextPath] = state.files.slice();
                state.treeError = '';
                state.filesLoaded = true;
                filesChanged();
            });
        } catch (err) {
            if (isLiveInstance(target) && target.treeRequest === request) {
                runWithInstance(target, () => {
                    state.treeError = err.message || String(err);
                    filesChanged();
                });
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
        const ask = requestsOf(target);
        const path = normalizeCodeStudioPath(dir);
        if (path === target.currentPath) {
            await refreshFiles(path);
            return;
        }
        try {
            const result = await ask(() => apiClient.files(path));
            if (!isLiveInstance(target)) return;
            runWithInstance(target, () => {
                state.treeCache[path] = sortTreeEntries(result.files || []);
                renderTree();
            });
        } catch (err) {
            if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
        }
    }

    async function revealInTree(path) {
        const target = state;
        if (!isLiveInstance(target)) return;
        const ask = requestsOf(target);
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
                    const result = await ask(() => apiClient.files(dir));
                    if (!isLiveInstance(target) || target.currentPath !== root) return;
                    runWithInstance(target, () => { state.treeCache[dir] = sortTreeEntries(result.files || []); });
                    changed = true;
                } catch (_) {
                    return;
                }
            }
        }
        if (!isLiveInstance(target)) return;
        if (changed) runWithInstance(target, renderTree);
        else runWithInstance(target, highlightActiveTreeRow);
    }

    function cssEscape(value) {
        if (window.CSS && typeof window.CSS.escape === 'function') return window.CSS.escape(String(value));
        return String(value).replace(/["\\]/g, '\\$&');
    }

    // Draws the tree again and keeps the focused row and the scroll position.
    function renderTree() {
        const host = viewHost('files');
        const tree = host && host.querySelector('[data-file-tree]');
        if (!tree) return;
        renderTreeScope();
        const active = document.activeElement;
        const row = active && tree.contains(active) ? active.closest('[data-file-path]') : null;
        const focused = row ? row.dataset.filePath : '';
        const top = tree.scrollTop;
        if (state.treeError) {
            tree.innerHTML = `<div class="cs-empty" role="alert">${csIcon('warning', 28)}<div class="cs-empty-hint">${esc(state.treeError)}</div>
                <div class="cs-empty-actions"><button type="button" class="cs-btn" data-tree-retry>${esc(tr('codeStudio.previewRetry', 'Try again'))}</button></div></div>`;
            tree.querySelector('[data-tree-retry]').addEventListener('click', bind(() => refreshFiles(state.currentPath)));
            return;
        }
        if (state.files.length) tree.innerHTML = state.files.map(file => treeItemRow(file, 0)).join('');
        else if (!state.filesLoaded) tree.replaceChildren();
        else tree.innerHTML = `<div class="cs-empty"><div class="cs-empty-hint">${esc(tr('codeStudio.emptyFolder', 'Empty folder'))}</div></div>`;
        keepOneTreeStop(tree);
        tree.scrollTop = top;
        if (focused) treeRow(tree, focused)?.focus({ preventScroll: true });
        updateFileActionPolicy(tree);
    }

    function treeRow(tree, path) {
        return tree.querySelector(`.cs-tree-item[data-file-path="${cssEscape(path)}"]`);
    }

    // One row of the tree is in the tab order: the open file, else the selected folder, else the first row.
    function keepOneTreeStop(tree) {
        const stop = tree.querySelector('.cs-tree-item.active') || tree.querySelector('.cs-tree-item.selected') || tree.querySelector('.cs-tree-item');
        tree.querySelectorAll('.cs-tree-item[tabindex="0"]').forEach(row => { if (row !== stop) row.tabIndex = -1; });
        if (stop) stop.tabIndex = 0;
    }

    function focusTree() {
        const host = viewHost('files');
        const stop = host && host.querySelector('.cs-tree-item[tabindex="0"]');
        if (stop) stop.focus();
    }

    // Read-only takes the writing actions out of the rows.
    function updateFileActionPolicy(host) {
        host.querySelectorAll('[data-file-action]').forEach(control => {
            setAttribute(control, 'aria-disabled', policyDisables(control.dataset.fileAction) ? 'true' : null);
        });
    }

    function treeItemRow(file, depth) {
        const isDir = file.type === 'directory';
        const isExpanded = isDir && state.expandedDirs.has(file.path);
        const active = activeTab();
        const isActive = !isDir && !!active && active.path === file.path;
        const isSelected = isDir && state.selectedDir === file.path && file.path !== state.currentPath;
        const isOpen = !isDir && state.openTabs.some(tab => tab.path === file.path);
        const isModified = !isDir && state.openTabs.some(tab => tab.path === file.path && tab.modified);
        const childrenHtml = isDir && isExpanded ? treeChildrenHtml(file.path, depth + 1) : '';
        const classes = ['cs-tree-item', 'cs-row', isDir ? 'is-dir' : 'is-file', isActive ? 'active' : '', isSelected ? 'selected' : '', isOpen ? 'is-open' : '', isModified ? 'is-modified' : ''].filter(Boolean).join(' ');
        const expandedAttr = isDir ? ` aria-expanded="${isExpanded ? 'true' : 'false'}"` : '';
        const action = (id, icon, label) => `<span role="button" tabindex="-1" class="cs-file-action cs-iconbtn is-small" data-file-action="${id}" title="${esc(label)}" aria-label="${esc(label)}">${csIcon(icon, 13)}</span>`;
        return `<div class="${classes}" role="treeitem" tabindex="-1"${expandedAttr} aria-level="${depth + 1}" aria-selected="${isActive || isSelected ? 'true' : 'false'}"${isDir ? '' : gitTreeState(file.path)} data-file-path="${esc(file.path)}" data-type="${esc(file.type)}" data-depth="${depth}" title="${esc(file.path)}" style="--cs-depth:${depth}">
            ${isDir ? `<span class="cs-tree-twisty">${csIcon('chevron-right', 12)}</span>` : `<span class="cs-tree-twisty"></span>${fileBadge(file.path)}`}
            <span class="cs-file-name cs-row-label">${esc(file.name)}</span>
            ${isDir ? '' : gitTreeMarker(file.path)}
            <span class="cs-file-actions">${action('rename', 'rename', tr('codeStudio.rename', 'Rename'))}${isDir ? '' : action('download', 'download', tr('codeStudio.download', 'Download'))}${action('delete', 'trash', tr('desktop.delete', 'Delete'))}</span>
        </div>${childrenHtml}`;
    }

    function treeChildrenHtml(dirPath, depth) {
        const children = state.treeCache[dirPath];
        const open = `<div class="cs-tree-children" role="group" data-dir-path="${esc(dirPath)}" style="--cs-depth:${depth}">`;
        if (!children) return open + '</div>';
        if (!children.length) return `${open}<div class="cs-tree-empty">${esc(tr('codeStudio.emptyFolder', 'Empty folder'))}</div></div>`;
        return open + children.map(file => treeItemRow(file, depth)).join('') + '</div>';
    }

    async function expandDirectory(dirPath) {
        const target = state;
        if (!isLiveInstance(target)) return;
        if (state.expandedDirs.has(dirPath)) {
            state.expandedDirs.delete(dirPath);
            renderTree();
            return;
        }
        state.expandedDirs.add(dirPath);
        if (!state.treeCache[dirPath]) {
            renderTree();
            try {
                const result = await requestsOf(target)(() => apiClient.files(dirPath));
                if (!isLiveInstance(target)) return;
                runWithInstance(target, () => {
                    state.treeCache[dirPath] = sortTreeEntries(result.files || []);
                    renderTree();
                });
            } catch (err) {
                if (isLiveInstance(target)) {
                    runWithInstance(target, () => {
                        state.expandedDirs.delete(dirPath);
                        renderTree();
                        showOperationError(err);
                    });
                }
            }
        } else {
            renderTree();
        }
    }

    function collapseAllDirectories() {
        state.expandedDirs.clear();
        state.selectedDir = state.currentPath;
        renderTree();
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
        const host = viewHost('files');
        return host ? Array.from(host.querySelectorAll('.cs-tree-item')) : [];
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
        const focusRow = target => {
            if (!target) return;
            rows.forEach(item => { item.tabIndex = item === target ? 0 : -1; });
            target.focus();
        };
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
                } else if (isDir) {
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

    // The listeners sit on the tree, so a new drawing of the rows needs none.
    function wireTree(tree) {
        const rowOf = event => event.target.closest('.cs-tree-item');
        const actionOf = event => event.target.closest('[data-file-action]');
        const runAction = (row, action) => {
            const file = row && findFileInTree(row.dataset.filePath);
            if (!file || policyDisables(action)) return;
            if (action === 'rename') renamePath(file);
            else if (action === 'delete') deletePath(file);
            else if (action === 'download') downloadFile(file);
        };
        tree.addEventListener('click', bind(event => {
            const row = rowOf(event);
            const action = actionOf(event);
            if (action) runAction(row, action.dataset.fileAction);
            else if (row) activateTreeRow(row);
        }));
        tree.addEventListener('keydown', bind(event => {
            const row = rowOf(event);
            const action = actionOf(event);
            if (action && (event.key === 'Enter' || event.key === ' ')) {
                event.preventDefault();
                runAction(row, action.dataset.fileAction);
            } else if (row && !action && !event.ctrlKey && !event.metaKey && !event.altKey) treeRowKeydown(event, row);
        }));
        tree.addEventListener('contextmenu', bind(event => {
            const row = rowOf(event);
            const file = row && findFileInTree(row.dataset.filePath);
            event.preventDefault();
            event.stopPropagation();
            if (!file) state.selectedDir = state.currentPath;
            else if (file.type === 'directory') state.selectedDir = file.path;
            showTreeContextMenu(file, event);
        }));
        wireTreeDrop(tree);
    }

    function showTreeContextMenu(file, event) {
        const isDir = !file || file.type === 'directory';
        const dirPath = !file ? state.currentPath : (isDir ? file.path : codeStudioParentPath(file.path));
        const items = [];
        if (file && !isDir) items.push({ id: 'open', label: tr('desktop.file_dialog_open', 'Open'), icon: 'file', action: bind(() => openFile(file.path)) });
        if (file && !isDir) items.push({ id: 'open-to-side', label: tr('codeStudio.openToSide', 'Open to the Side'), icon: 'split-right', action: bind(() => openToSide(file.path)) });
        if (file && !isDir && state.gitIsRepo) items.push(...gitTreeActions(file.path));
        if (file && !isDir && isPreviewablePath(file.path)) {
            items.push({ id: 'preview-open', label: tr('codeStudio.previewOpenMenu', 'Open Preview'), icon: 'preview', action: bind(() => openPreview(file.path)) });
            items.push({ id: 'preview-browser-tab', label: tr('codeStudio.previewOpenTabMenu', 'Open in Browser Tab'), icon: 'external', action: bind(() => openPreviewInBrowserTab(file.path)) });
        }
        if (file && isDir) items.push({ id: 'open-folder', label: tr('codeStudio.showOnlyFolder', 'Show only this folder'), icon: 'folder-only', action: bind(() => refreshFiles(file.path)) });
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
            items.push({ id: 'rename', label: tr('codeStudio.rename', 'Rename'), icon: 'rename', shortcut: 'F2', action: bind(() => renamePath(file)) });
            if (!isDir) items.push({ id: 'download', label: tr('codeStudio.download', 'Download'), icon: 'download', action: bind(() => downloadFile(file)) });
            items.push({ id: 'copy-path', label: tr('codeStudio.copyPath', 'Copy path'), icon: 'copy-path', action: bind(() => copyTextToClipboard(file.path)) });
            items.push({ separator: true });
            items.push({ id: 'delete', label: tr('desktop.delete', 'Delete'), icon: 'trash', shortcut: 'Delete', tone: 'danger', action: bind(() => deletePath(file)) });
        } else {
            items.push({ separator: true });
            items.push({ id: 'refresh', label: tr('codeStudio.refresh', 'Refresh'), icon: 'refresh', action: bind(() => refreshFiles(state.currentPath)) });
        }
        showStudioContextMenu(event, items);
    }

    // The rows of open files follow the tabs without a new drawing of the tree.
    function highlightActiveTreeRow() {
        const host = viewHost('files');
        const tree = host && host.querySelector('[data-file-tree]');
        if (!tree) return;
        const active = activeTab();
        const open = new Map(state.openTabs.filter(isSourceTab).map(tab => [tab.path, tab]));
        tree.querySelectorAll('.cs-tree-item.is-file').forEach(row => {
            const tab = open.get(row.dataset.filePath);
            const isActive = !!tab && tab === active;
            row.classList.toggle('active', isActive);
            row.classList.toggle('is-open', !!tab);
            row.classList.toggle('is-modified', !!tab && !!tab.modified);
            setAttribute(row, 'aria-selected', isActive ? 'true' : 'false');
        });
        keepOneTreeStop(tree);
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

    // Files from the computer land in the folder under the pointer, else in the selected one.
    function wireTreeDrop(tree) {
        const folderOf = event => event.target.closest && event.target.closest('.cs-tree-item[data-type="directory"]');
        const mark = row => tree.querySelectorAll('.is-drop').forEach(item => { if (item !== row) item.classList.remove('is-drop'); });
        const leave = () => {
            tree.classList.remove('is-drop');
            mark(null);
        };
        tree.addEventListener('dragover', bind(event => {
            event.preventDefault();
            if (!canWrite()) return;
            const row = folderOf(event);
            mark(row);
            if (row) row.classList.add('is-drop');
            tree.classList.toggle('is-drop', !row);
        }));
        tree.addEventListener('dragleave', event => { if (!tree.contains(event.relatedTarget)) leave(); });
        tree.addEventListener('drop', bind(async event => {
            const target = state;
            leave();
            if (!canWrite(target)) return;
            event.preventDefault();
            const files = Array.from(event.dataTransfer && event.dataTransfer.files ? event.dataTransfer.files : []);
            const row = folderOf(event);
            const uploadDir = row ? row.dataset.filePath : targetDirectory();
            const ask = requestsOf(target);
            try {
                for (const file of files) {
                    if (!canWrite(target)) return;
                    await ask(() => apiClient.uploadFile(uploadDir, file));
                    if (isLiveInstance(target)) runWithInstance(target, scheduleGitRefresh);
                }
                if (files.length && canWrite(target)) await runAsyncStep(target, () => reloadTreeDirectory(uploadDir));
            } catch (err) {
                if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
            }
        }));
    }

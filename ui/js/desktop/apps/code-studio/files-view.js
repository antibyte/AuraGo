    // Explorer view: head with path and tools, the sidebar around the tree, the activity bar, and the file actions
    // (new file and folder, rename, delete, upload, download) those tools and the tree menu call.

    function renderSidebar(errorMessage) {
        const sidebar = shellPart('[data-sidebar]');
        if (!sidebar) return;
        if (!errorMessage && state.sidebarView === 'outline') {
            renderOutline();
            return;
        }
        const focused = document.activeElement && sidebar.contains(document.activeElement)
            ? (document.activeElement.closest('[data-file-path]') || {}).dataset
            : null;
        const focusedPath = focused ? focused.filePath : '';
        const switcherFocused = !!document.activeElement && sidebar.contains(document.activeElement) && document.activeElement.matches('[data-ws-switcher]');
        const refocusSwitcher = () => { if (switcherFocused) { const button = sidebar.querySelector('[data-ws-switcher]'); if (button) button.focus(); } };
        if (errorMessage) {
            sidebar.innerHTML = `${sidebarHeadMarkup()}
                <div class="code-studio-error compact">${esc(errorMessage)}</div>
                <div class="cs-sidebar-resize" data-sidebar-resize></div>`;
            wireSidebarHead(sidebar);
            wireSidebarResize();
            refocusSwitcher();
            return;
        }
        const rows = state.files.length
            ? state.files.map(file => treeItemRow(file, 0)).join('')
            : `<div class="cs-tree-empty">${esc(tr('codeStudio.emptyFolder', 'Empty folder'))}</div>`;
        sidebar.innerHTML = `${sidebarHeadMarkup()}<div class="cs-file-tree" data-file-tree role="tree" aria-label="${esc(tr('codeStudio.explorer', 'Explorer'))}">${rows}</div>
        <div class="cs-sidebar-resize" data-sidebar-resize></div>`;
        wireSidebarHead(sidebar);
        wireSidebarTreeEvents(sidebar);
        wireSidebarDragDrop(sidebar);
        wireSidebarResize();
        refocusSwitcher();
        if (focusedPath) {
            const row = sidebar.querySelector(`.cs-tree-item[data-file-path="${cssEscape(focusedPath)}"]`);
            if (row) row.focus();
        }
    }

    function sidebarHeadMarkup() {
        const segments = codeStudioDesktopPath(state.currentPath).split('/').filter(Boolean);
        let buildPath = WORKSPACE_ROOT;
        // Plan C: in an SSH workspace the root crumb shows the remote folder name; the switcher sits on top.
        const rootTitle = workspaceIsRemote() ? workspaceHostLabel() + ':' + activeWorkspace().root : WORKSPACE_ROOT;
        const crumbs = [`<button type="button" class="cs-sidebar-crumb${segments.length ? '' : ' current'}" data-sidebar-nav="${esc(WORKSPACE_ROOT)}" title="${esc(rootTitle)}">${iconMarkup('home', 'W', 'cs-sidebar-crumb-icon', 13)}<span>${esc(workspaceRootCrumbLabel())}</span></button>`];
        segments.forEach((segment, index) => {
            buildPath += '/' + segment;
            crumbs.push('<span class="cs-sidebar-crumb-sep">\u203a</span>');
            crumbs.push(index === segments.length - 1
                ? `<span class="cs-sidebar-crumb current" title="${esc(buildPath)}">${esc(segment)}</span>`
                : `<button type="button" class="cs-sidebar-crumb" data-sidebar-nav="${esc(buildPath)}" title="${esc(buildPath)}">${esc(segment)}</button>`);
        });
        return `<div class="cs-sidebar-head">${workspaceSwitcherMarkup()}
            <div class="cs-sidebar-title">
                <strong>${esc(tr('codeStudio.explorer', 'Explorer'))}</strong>
                <span class="cs-sidebar-tools">
                    <button type="button" class="cs-sidebar-tool" data-sidebar-tool="new-file" title="${esc(tr('codeStudio.newFile', 'New File'))}">${iconMarkup('file-plus', '+', 'cs-sidebar-tool-icon', 14)}</button>
                    <button type="button" class="cs-sidebar-tool" data-sidebar-tool="new-folder" title="${esc(tr('codeStudio.newFolder', 'New Folder'))}">${iconMarkup('folder-plus', '+', 'cs-sidebar-tool-icon', 14)}</button>
                    <button type="button" class="cs-sidebar-tool" data-sidebar-tool="collapse" title="${esc(tr('codeStudio.collapseAll', 'Collapse all'))}">${iconMarkup('chevron-up', '^', 'cs-sidebar-tool-icon', 14)}</button>
                    <button type="button" class="cs-sidebar-tool" data-sidebar-tool="refresh" title="${esc(tr('codeStudio.refresh', 'Refresh'))}">${iconMarkup('refresh', 'R', 'cs-sidebar-tool-icon', 14)}</button>
                </span>
            </div>
            <div class="cs-sidebar-path" data-sidebar-path>${crumbs.join('')}</div>
        </div>`;
    }

    function wireSidebarHead(sidebar) {
        updatePolicyControls();
        wireWorkspaceSwitcher(sidebar); // Plan C
        sidebar.querySelectorAll('[data-sidebar-nav]').forEach(btn => {
            btn.addEventListener('click', bind(() => refreshFiles(btn.dataset.sidebarNav)));
        });
        sidebar.querySelectorAll('[data-sidebar-tool]').forEach(btn => {
            btn.addEventListener('click', bind(() => {
                const tool = btn.dataset.sidebarTool;
                if (tool === 'new-file') createNewFile();
                else if (tool === 'new-folder') createNewFolder();
                else if (tool === 'collapse') collapseAllDirectories();
                else if (tool === 'refresh') refreshFiles(state.currentPath);
            }));
        });
    }

    function renderActivityBar() {
        const bar = shellPart('[data-activity-bar]');
        if (!bar) return;
        bar.querySelectorAll('.cs-activity-btn').forEach(btn => {
            const activity = btn.dataset.activity;
            const existingBadge = btn.querySelector('.cs-activity-badge');
            if (existingBadge) existingBadge.remove();
            if (activity === 'explorer') {
                btn.classList.toggle('active', state.sidebarVisible);
            } else if (activity === 'search') {
                btn.classList.toggle('active', state.searchVisible);
            } else if (activity === 'git') {
                btn.classList.toggle('active', state.gitVisible);
                if (state.gitChanges && state.gitChanges.length > 0) {
                    const badge = document.createElement('span');
                    badge.className = 'cs-activity-badge';
                    badge.textContent = state.gitChanges.length;
                    btn.appendChild(badge);
                }
            } else if (activity === 'agent') {
                btn.classList.toggle('active', state.agentVisible);
            } else if (activity === 'terminal') {
                btn.classList.toggle('active', state.panelVisible);
            } else if (activity === 'outline') {
                btn.classList.toggle('active', state.sidebarView === 'outline' && state.sidebarVisible);
            }
            btn.setAttribute('aria-pressed', btn.classList.contains('active') ? 'true' : 'false');
            if (!btn._wired) {
                btn._wired = true;
                btn.addEventListener('click', bind(() => {
                    const act = btn.dataset.activity;
                    if (act === 'explorer') {
                        // Leaving the outline brings the file tree back into the sidebar.
                        if (state.sidebarView === 'outline') {
                            state.sidebarView = 'explorer';
                            saveState();
                            renderSidebar();
                        }
                        toggleSidebar();
                    } else if (act === 'outline') {
                        toggleOutline();
                    } else if (act === 'search') toggleSearch();
                    else if (act === 'git') toggleGitPanel();
                    else if (act === 'agent') toggleAgentPanel();
                    else if (act === 'terminal') toggleTerminal();
                    else if (act === 'settings') openEditorSettings(); // IDE package 1A
                }));
            }
        });
    }

    function wireSidebarResize() {
        const handle = shellPart('[data-sidebar-resize]');
        if (!handle) return;
        let startX = 0;
        let startWidth = 0;
        const onPointerDown = bind(event => {
            event.preventDefault();
            event.stopPropagation();
            const root = studioRoot();
            if (!root) return;
            startWidth = parseInt(root.style.getPropertyValue('--cs-sidebar-width')) || state.sidebarWidth || 280;
            startX = event.clientX;
            handle.classList.add('dragging');
            handle.setPointerCapture(event.pointerId);
            handle.addEventListener('pointermove', onPointerMove);
            handle.addEventListener('pointerup', onPointerUp);
            handle.addEventListener('pointercancel', onPointerUp);
        });
        const onPointerMove = bind(event => {
            const delta = event.clientX - startX;
            const newWidth = Math.max(180, Math.min(500, startWidth + delta));
            const root = studioRoot();
            if (root) root.style.setProperty('--cs-sidebar-width', newWidth + 'px');
            state.sidebarWidth = newWidth;
        });
        const onPointerUp = bind(event => {
            handle.classList.remove('dragging');
            handle.releasePointerCapture(event.pointerId);
            handle.removeEventListener('pointermove', onPointerMove);
            handle.removeEventListener('pointerup', onPointerUp);
            handle.removeEventListener('pointercancel', onPointerUp);
            saveState();
        });
        handle.addEventListener('pointerdown', onPointerDown);
    }

    async function createNewFile() {
        const target = state;
        if (!canWrite(target)) return;
        const directory = runWithInstance(target, targetDirectory);
        const name = await promptValue(tr('codeStudio.newFile', 'New File'), 'main.go');
        if (!name) return;
        if (!canWrite(target)) return;
        const path = joinPath(directory, name);
        try {
            await apiClient.writeFile(path, '', true);
            if (isLiveInstance(target)) runWithInstance(target, scheduleGitRefresh);
            if (!canWrite(target)) return;
            runWithInstance(target, () => { if (directory !== state.currentPath) state.expandedDirs.add(directory); });
            await runAsyncStep(target, () => reloadTreeDirectory(directory));
            if (!canWrite(target)) return;
            await runAsyncStep(target, () => openFile(path));
        } catch (err) {
            if (isLiveInstance(target)) runWithInstance(target, () => {
                showOperationError(err.status === 409
                    ? new Error(tr('desktop.fm.paste_exists', undefined, { name })) : err);
            });
        }
    }

    async function createNewFolder() {
        const target = state;
        if (!canWrite(target)) return;
        const directory = runWithInstance(target, targetDirectory);
        const name = await promptValue(tr('codeStudio.newFolder', 'New Folder'), 'src');
        if (!name) return;
        if (!canWrite(target)) return;
        try {
            await apiClient.createDirectory(joinPath(directory, name));
            if (isLiveInstance(target)) runWithInstance(target, scheduleGitRefresh);
            if (!canWrite(target)) return;
            runWithInstance(target, () => { if (directory !== state.currentPath) state.expandedDirs.add(directory); });
            await runAsyncStep(target, () => reloadTreeDirectory(directory));
            if (!canWrite(target)) return;
            runWithInstance(target, () => flashStatus(tr('codeStudio.newFolder', 'New Folder') + ': ' + name));
        } catch (err) {
            if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
        }
    }

    async function renamePath(file) {
        const target = state;
        if (!canWrite(target)) return;
        const name = await promptValue(tr('codeStudio.rename', 'Rename'), file.name);
        if (!name || name === file.name) return;
        if (!canWrite(target)) return;
        const newPath = joinPath(parentPath(file.path), name);
        try {
            if (!await mutatePath(target, file, () => apiClient.renamePath(file.path, newPath))) return;
        } catch (err) {
            if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
            return;
        }
        if (!canWrite(target)) return;
        runWithInstance(target, () => {
            updateTabPaths(file.path, newPath);
            state.openTabs.forEach(tab => {
                if (isVirtualTab(tab)) return;
                if (tab.path === file.path) tab.path = newPath;
                else if (file.type === 'directory' && tab.path.startsWith(file.path + '/')) {
                    tab.path = newPath + tab.path.slice(file.path.length);
                }
            });
            if (file.type === 'directory') {
                Object.keys(state.treeCache).forEach(key => {
                    if (key === file.path || key.startsWith(file.path + '/')) delete state.treeCache[key];
                });
                Array.from(state.expandedDirs).forEach(dir => {
                    if (dir === file.path || dir.startsWith(file.path + '/')) {
                        state.expandedDirs.delete(dir);
                        state.expandedDirs.add(newPath + dir.slice(file.path.length));
                    }
                });
                if (state.selectedDir === file.path) state.selectedDir = newPath;
            }
        });
        await runAsyncStep(target, () => reloadTreeDirectory(parentPath(file.path)));
        if (!canWrite(target)) return;
        runWithInstance(target, () => {
            renderTabs();
            renderBreadcrumbs();
            renderStatus();
            saveState();
        });
    }

    async function deletePath(file) {
        const target = state;
        if (!canWrite(target)) return;
        const confirmed = await confirmValue(tr('codeStudio.deleteConfirm', 'Are you sure you want to delete {{name}}?', { name: file.name }));
        if (!confirmed) return;
        if (!canWrite(target)) return;
        try {
            if (!await mutatePath(target, file, () => apiClient.deletePath(file.path))) return;
        } catch (err) {
            if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
            return;
        }
        if (!canWrite(target)) return;
        runWithInstance(target, () => {
            const removedTabs = state.openTabs.filter(tab => tab.path === file.path || tab.path.startsWith(file.path + '/'));
            forgetTabLocations(removedTabs);
            updateTabPaths(file.path);
            const keep = activeTab();
            removedTabs.forEach(tab => destroyTabView(tab, true));
            state.openTabs = state.openTabs.filter(tab => !removedTabs.includes(tab));
            if (state.openTabs.includes(keep)) state.activeTabIndex = state.openTabs.indexOf(keep);
            if (state.activeTabIndex >= state.openTabs.length) state.activeTabIndex = state.openTabs.length - 1;
            Object.keys(state.treeCache).forEach(key => {
                if (key === file.path || key.startsWith(file.path + '/')) delete state.treeCache[key];
            });
            Array.from(state.expandedDirs).forEach(dir => {
                if (dir === file.path || dir.startsWith(file.path + '/')) state.expandedDirs.delete(dir);
            });
            if (state.selectedDir === file.path || state.selectedDir.startsWith(file.path + '/')) state.selectedDir = parentPath(file.path);
        });
        await runAsyncStep(target, () => reloadTreeDirectory(parentPath(file.path)));
        if (!canWrite(target)) return;
        runWithInstance(target, () => {
            renderTabs();
            renderBreadcrumbs();
            renderEditor();
            renderStatus();
            saveState();
        });
    }

    function downloadFile(file) {
        if (!file || file.type !== 'file') return;
        const target = state;
        const ctx = target && target.context || {};
        if (typeof ctx.exportDesktopFile === 'function') {
            ctx.exportDesktopFile({
                path: file.path,
                name: file.name || baseName(file.path),
                url: workspaceURL('/api/code-studio/download?path=' + encodeURIComponent(file.path))
            }).catch(err => {
                if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
            });
            return;
        }
        window.location.href = workspaceURL('/api/code-studio/download?path=' + encodeURIComponent(file.path));
    }

    async function uploadFile() {
        const target = state;
        if (!canWrite(target)) return;
        const ctx = target.context || {};
        const directory = runWithInstance(target, targetDirectory);
        if (typeof ctx.importFilesFromHost === 'function') {
            const result = await ctx.importFilesFromHost({
                path: directory,
                multiple: true,
                uploadURL: workspaceURL('/api/code-studio/upload')
            });
            if (result && !result.canceled && isLiveInstance(target)) {
                runWithInstance(target, scheduleGitRefresh);
                await runAsyncStep(target, () => reloadTreeDirectory(directory));
            }
            return;
        }
        const dialogs = window.AuraDesktopFileDialogs;
        const upload = bind(async (files) => {
            const target = state;
            if (!canWrite(target)) return;
            if (!files.length) return;
            try {
                for (const file of files) {
                    if (!canWrite(target)) return;
                    await apiClient.uploadFile(directory, file);
                    if (isLiveInstance(target)) runWithInstance(target, scheduleGitRefresh);
                    if (!canWrite(target)) return;
                }
                await runAsyncStep(target, () => reloadTreeDirectory(directory));
            } catch (err) {
                if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
            }
        });
        if (dialogs && typeof dialogs.pickFiles === 'function') {
            const picked = await dialogs.pickFiles({ multiple: true, app: 'code-studio', initialPath: 'Documents' });
            if (picked && picked.length) await upload(picked);
            return;
        }
        const input = document.createElement('input');
        input.type = 'file';
        input.multiple = true;
        input.addEventListener('change', () => upload(Array.from(input.files || [])), { once: true });
        input.click();
    }

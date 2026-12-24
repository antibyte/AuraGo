    // Files view: the tree with its scope, the outline below it, and the file actions (new file and folder, rename, delete,
    // upload, download) that the head, the menus and the tree call. The tree itself is drawn in file-tree.js.

    registerView({
        id: 'files', dock: 'left', order: 10, icon: 'files',
        title: () => tr('codeStudio.files', 'Files'),
        heading: () => projectName(),
        mount(host) {
            host.classList.add('cs-files');
            host.innerHTML = `<div class="cs-tree-scope" data-tree-scope hidden></div>
                <div class="cs-tree cs-scroll" data-file-tree role="tree" aria-label="${esc(tr('codeStudio.files', 'Files'))}"></div>
                <section class="cs-section cs-outline-section" data-outline-section>
                    <button type="button" class="cs-section-head" data-section="outline">${csIcon('chevron-down', 12)}<span>${esc(tr('codeStudio.outline', 'Outline'))}</span></button>
                    <div class="cs-section-body cs-outline cs-scroll" data-outline role="tree" aria-label="${esc(tr('codeStudio.outline', 'Outline'))}"></div>
                </section>`;
            wireTree(host.querySelector('[data-file-tree]'));
            wireOutline(host.querySelector('[data-outline-section]'));
            const update = () => {
                renderTree();
                renderOutline();
            };
            update();
            return { update, focus: focusTree, actions: filesActions };
        }
    });

    function filesActions() {
        const add = tr('codeStudio.newMenu', 'New');
        const more = tr('codeStudio.moreActions', 'More');
        return [
            { id: 'new', icon: 'plus', title: titleWithReason(add, 'new-file'), disabled: !canWrite(), run: button => openMenu(button, () => commandMenu(['new-file', 'new-folder', '-', 'upload']), { label: add }) },
            { id: 'more', icon: 'more', title: more, run: button => openMenu(button, () => commandMenu(['open-file-dialog', 'reveal-file', '-', 'refresh', 'collapse-all', '-', 'knowledge']), { label: more }) }
        ];
    }

    // The scope: the tree can show one folder alone. The chip above it names the folder and leads back.
    function renderTreeScope() {
        const bar = viewHost('files') && viewHost('files').querySelector('[data-tree-scope]');
        if (!bar) return;
        const scoped = state.currentPath !== WORKSPACE_ROOT;
        bar.hidden = !scoped;
        if (!scoped) {
            bar.replaceChildren();
            return;
        }
        const label = tr('codeStudio.showAllFiles', 'Show all files');
        bar.innerHTML = `<span class="cs-chip" title="${esc(state.currentPath)}">${csIcon('folder', 13)}<span class="cs-row-label">${esc(codeStudioDesktopPath(state.currentPath))}</span>
            <button type="button" class="cs-iconbtn is-small" data-sidebar-nav="${esc(WORKSPACE_ROOT)}" title="${esc(label)}" aria-label="${esc(label)}">${csIcon('close', 12)}</button></span>`;
        bar.querySelector('button').addEventListener('click', bind(() => {
            refreshFiles(WORKSPACE_ROOT);
            focusTree();
        }));
    }

    function filesChanged() {
        projectFilesChanged();
        renderTreeScope();
        renderTree();
        refreshHeads();
    }

    async function createNewFile() {
        const target = state;
        if (!canWrite(target)) return;
        const ask = requestsOf(target);
        const directory = runWithInstance(target, targetDirectory);
        const name = await promptValue(tr('codeStudio.newFile', 'New File'), 'main.go');
        if (!name) return;
        if (!canWrite(target)) return;
        const path = joinPath(directory, name);
        try {
            await ask(() => apiClient.writeFile(path, '', true));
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
        const ask = requestsOf(target);
        const directory = runWithInstance(target, targetDirectory);
        const name = await promptValue(tr('codeStudio.newFolder', 'New Folder'), 'src');
        if (!name) return;
        if (!canWrite(target)) return;
        try {
            await ask(() => apiClient.createDirectory(joinPath(directory, name)));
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
        const ask = requestsOf(target);
        const name = await promptValue(tr('codeStudio.rename', 'Rename'), file.name);
        if (!name || name === file.name) return;
        if (!canWrite(target)) return;
        const newPath = joinPath(parentPath(file.path), name);
        try {
            if (!await mutatePath(target, file, () => ask(() => apiClient.renamePath(file.path, newPath)))) return;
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
        const ask = requestsOf(target);
        const confirmed = await confirmValue(tr('codeStudio.deleteConfirm', 'Are you sure you want to delete {{name}}?', { name: file.name }));
        if (!confirmed) return;
        if (!canWrite(target)) return;
        try {
            if (!await mutatePath(target, file, () => ask(() => apiClient.deletePath(file.path)))) return;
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
        const ask = requestsOf(target);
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
                    await ask(() => apiClient.uploadFile(directory, file));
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

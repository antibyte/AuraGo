    // The files view: its head, the folder shown alone, the filter, the tree, and the outline and the timeline of the open file
    // below it. What the parts do is in file-tree.js, tree-filter.js, tree-job.js, outline.js and timeline.js.

    registerView({
        id: 'files', dock: 'left', order: 10, icon: 'files',
        title: () => tr('codeStudio.files', 'Files'),
        heading: () => projectName(),
        mount(host) {
            host.classList.add('cs-files');
            host.innerHTML = `<div class="cs-tree-scope" data-tree-scope hidden></div>
                ${treeFilterMarkup()}
                <div class="cs-tree cs-scroll" data-file-tree></div>
                <div class="cs-tree-job" data-tree-job hidden></div>
                ${filesSectionMarkup('outline', tr('codeStudio.outline', 'Outline'))}
                ${filesSectionMarkup('timeline', tr('codeStudio.timeline', 'Timeline'))}`;
            wireTreeFilter(host.querySelector('[data-tree-filter]'));
            const parts = [
                mountTree(host.querySelector('[data-file-tree]')),
                mountOutline(host.querySelector('[data-files-section="outline"]')),
                mountTimeline(host.querySelector('[data-files-section="timeline"]'))
            ];
            const update = () => {
                renderTreeScope();
                renderTree();
                renderTreeJob();
                renderOutline();
                renderTimeline();
            };
            update();
            return { update, focus: focusTree, actions: filesActions, dispose: bind(() => parts.forEach(dispose => dispose())) };
        }
    });

    function filesActions() {
        const add = tr('codeStudio.newMenu', 'New');
        const more = tr('codeStudio.moreActions', 'More');
        return [
            { id: 'new', icon: 'plus', title: titleWithReason(add, 'new-file'), disabled: !canWrite(), run: button => openMenu(button, () => commandMenu(['new-file', 'new-folder', '-', 'upload']), { label: add }) },
            { id: 'more', icon: 'more', title: more, run: button => openMenu(button, () => commandMenu(['filter-files', 'reveal-file', 'open-file-dialog', '-', 'refresh', 'collapse-all', '-', 'knowledge']), { label: more }) }
        ];
    }

    // The tree can show one folder alone. The chip above it names the folder and leads back.
    function renderTreeScope() {
        const host = viewHost('files');
        const bar = host && host.querySelector('[data-tree-scope]');
        if (!bar) return;
        const scope = state.currentPath === WORKSPACE_ROOT ? '' : state.currentPath;
        bar.hidden = !scope;
        if (bar.dataset.path === scope) return;
        bar.dataset.path = scope;
        if (!scope) {
            bar.replaceChildren();
            return;
        }
        const label = tr('codeStudio.showAllFiles', 'Show all files');
        bar.innerHTML = `<span class="cs-chip" title="${esc(signName(scope))}">${csIcon('folder', 13)}<span class="cs-row-label">${fileNameHTML(codeStudioDesktopPath(scope))}</span>
            <button type="button" class="cs-iconbtn is-small" data-sidebar-nav="${esc(WORKSPACE_ROOT)}" title="${esc(label)}" aria-label="${esc(label)}">${csIcon('close', 12)}</button></span>`;
        bar.querySelector('button').addEventListener('click', bind(showWholeTree));
    }

    async function showOnlyFolder(path) {
        const target = state;
        if (fileTree().query) setTreeFilter('');
        const known = !!target.treeCache[path];
        const reading = refreshFiles(path);
        const start = () => { if (target.treeView && !(target.treeView.rows.length && target.treeView.list.focus(0))) focusTree(); };
        if (known) start();
        await reading;
        if (!known && isLiveInstance(target) && target.currentPath === path && document.activeElement === document.body) runWithInstance(target, start);
    }

    // The folder that was shown alone stays unfolded and keeps the keyboard.
    async function showWholeTree() {
        const target = state;
        const scope = target.currentPath;
        const same = sameWorkspace(target);
        if (scope === WORKSPACE_ROOT) return;
        target.expandedDirs.add(scope);
        await refreshFiles(WORKSPACE_ROOT);
        if (!same()) return;
        await runAsyncStep(target, () => revealInTree(scope));
        if (same() && target.currentPath === WORKSPACE_ROOT) runWithInstance(target, () => { if (!focusTreeRow(scope)) focusTree(); });
    }

    // The desktop became read-only, or writable again.
    function updateFileActionPolicy() {
        if (!state.treeView) return;
        if (!canWrite()) cancelTreeEdit();
        renderTree();
    }

    // Something about the files is known now that was not before.
    function filesChanged() {
        projectFilesChanged();
        renderTreeScope();
        renderTree();
        refreshHeads();
    }

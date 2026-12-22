    // The path of the active file above the editor. A folder in it opens in the files view.

    function renderBreadcrumbs() {
        const bar = shellPart('[data-breadcrumbs]');
        if (!bar) return;
        const tab = activeTab();
        const path = isSourceTab(tab) ? tab.path : '';
        if (bar.dataset.path !== path) {
            bar.dataset.path = path;
            const parts = codeStudioDesktopPath(path).split('/').filter(Boolean);
            const separator = `<span class="cs-crumb-sep" aria-hidden="true">${csIcon('chevron-right', 10)}</span>`;
            bar.innerHTML = path ? parts.map((part, index) => index === parts.length - 1
                ? `<span class="cs-crumb is-current" aria-current="location">${esc(part)}</span>`
                : `<button type="button" class="cs-crumb" data-bc-path="${esc(WORKSPACE_ROOT + '/' + parts.slice(0, index + 1).join('/'))}">${esc(part)}</button>`).join(separator) : '';
            bar.hidden = !path;
            bar.querySelectorAll('[data-bc-path]').forEach(button => button.addEventListener('click', bind(() => revealFolder(button.dataset.bcPath))));
        }
        renderOutline();
        previewAfterTabChange();
    }

    // Shows a folder in the tree: opens the files view, unfolds the way to it and puts the keyboard on its row.
    async function revealFolder(path) {
        const target = state;
        showView('files');
        if (path !== state.currentPath && !path.startsWith(state.currentPath + '/')) await refreshFiles(WORKSPACE_ROOT);
        await runAsyncStep(target, () => revealInTree(path + '/-'));
        if (!isLiveInstance(target)) return;
        runWithInstance(target, () => {
            state.selectedDir = path;
            renderTree();
            const tree = viewHost('files') && viewHost('files').querySelector('[data-file-tree]');
            const row = tree && treeRow(tree, path);
            if (!row) return;
            row.scrollIntoView({ block: 'nearest' });
            row.focus({ preventScroll: true });
        });
    }

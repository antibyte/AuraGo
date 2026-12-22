    // Breadcrumb bar above the editor: the folders of the active file, each one opens in the Explorer.

    function renderBreadcrumbs() {
        renderBreadcrumbsBase();
        previewAfterBreadcrumbs(); // Plan B: eye button, follow mode and dirty hint
    }

    function renderBreadcrumbsBase() {
        const bar = shellPart('[data-breadcrumbs]');
        if (!bar) return;
        const tab = activeTab();
        if (!tab || tab.kind === 'commit') {
            bar.innerHTML = '';
            return;
        }
        const relPath = tab.path.replace(WORKSPACE_ROOT + '/', '').replace(WORKSPACE_ROOT, '');
        if (!relPath) {
            bar.innerHTML = `<span class="cs-breadcrumb-item current">${esc(tr('codeStudio.workspaceRoot', 'Workspace'))}</span>`;
            return;
        }
        const parts = relPath.split('/').filter(Boolean);
        const items = [];
        items.push(`<button type="button" class="cs-breadcrumb-item" data-bc-path="${esc(WORKSPACE_ROOT)}">${esc(tr('codeStudio.workspaceRoot', 'Workspace'))}</button>`);
        let buildPath = WORKSPACE_ROOT;
        parts.forEach((part, i) => {
            buildPath += '/' + part;
            const isLast = i === parts.length - 1;
            items.push(`<span class="cs-breadcrumb-sep">\u203a</span>`);
            if (isLast) {
                items.push(`<span class="cs-breadcrumb-item current">${esc(part)}</span>`);
            } else {
                items.push(`<button type="button" class="cs-breadcrumb-item" data-bc-path="${esc(buildPath)}">${esc(part)}</button>`);
            }
        });
        bar.innerHTML = items.join('');
        bar.querySelectorAll('[data-bc-path]').forEach(btn => {
            btn.addEventListener('click', bind(() => {
                const path = btn.dataset.bcPath;
                if (path === WORKSPACE_ROOT) refreshFiles(WORKSPACE_ROOT);
                else refreshFiles(path);
            }));
        });
    }

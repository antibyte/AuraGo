    // The page of the editor area while no tab is open. renderEditor() calls renderEmptyEditor(host) for it.

    // Without an open tab: what to do next, and the files of last time.
    function renderEmptyEditor(editor) {
        const actions = ['command-palette', 'new-file', 'open-file-dialog', 'workspace-connect'].filter(commandAvailable);
        const recent = state.recentFiles.slice(0, 6);
        const row = (attribute, sign, label, detail, keys) => `<button type="button" class="cs-row" ${attribute}>${sign}<span class="cs-row-label">${esc(label)}</span>${detail ? `<span class="cs-empty-path">${esc(detail)}</span>` : ''}${keys ? `<kbd class="cs-kbd">${esc(shortcutText(keys))}</kbd>` : ''}</button>`;
        editor.innerHTML = `<div class="cs-editor-empty"><div class="cs-editor-empty-card">
            <h2 class="cs-empty-title">${esc(tr('codeStudio.welcome', 'Welcome to Code Studio'))}</h2>
            <div class="cs-editor-empty-list">${actions.map(id => {
                const command = commandTable.get(id);
                return row(`data-command="${esc(id)}"`, csIcon(command.icon, 15), commandLabel(id), '', command.shortcut);
            }).join('')}</div>
            ${recent.length ? `<h3>${esc(tr('codeStudio.recentFiles', 'Recent files'))}</h3><div class="cs-editor-empty-list">${recent.map(path =>
                row(`data-recent="${esc(path)}"`, fileBadge(path), baseName(path), codeStudioDesktopPath(parentPath(path)), '')).join('')}</div>` : ''}
        </div></div>`;
        editor.querySelectorAll('[data-command]').forEach(button => button.addEventListener('click', bind(() => runCommand(button.dataset.command))));
        editor.querySelectorAll('[data-recent]').forEach(button => button.addEventListener('click', bind(() => openFile(button.dataset.recent).catch(bind(showOperationError)))));
    }

    // What the file tree shows and offers for changed files. The paths are those of the active repository.

    function gitTreeKind(change) {
        const code = GIT_MODEL.statusCode(change, change.worktree === ' ');
        return { code, kind: GIT_MODEL.statusKind(code) };
    }

    function gitTreeMarker(path) {
        const change = state.gitReview.files.get(path);
        if (!change) return '';
        const { code, kind } = gitTreeKind(change);
        return `<span class="cs-git-status cs-git-marker" data-git-kind="${kind}" data-git-marker>${esc(code)}</span>`;
    }

    // The attribute that colours the name of a changed file in the tree.
    function gitTreeState(path) {
        const change = state.gitReview.files.get(path);
        return change ? ` data-git-kind="${gitTreeKind(change).kind}"` : '';
    }

    function refreshGitMarkers() {
        const { files } = state.gitReview;
        files.clear();
        state.gitChanges.forEach(raw => {
            const change = GIT_MODEL.normalizeChange(raw);
            if (change.path) files.set(GIT_MODEL.workspacePath(state.gitRepository, change.path), change);
        });
        const host = viewHost('files');
        if (!host) return;
        host.querySelectorAll('.cs-tree-item.is-file').forEach(row => {
            const change = files.get(row.dataset.filePath);
            const before = row.querySelector('[data-git-marker]');
            const next = change ? gitTreeKind(change) : null;
            setAttribute(row, 'data-git-kind', next && next.kind);
            if (before && next && before.textContent === next.code && before.dataset.gitKind === next.kind) return;
            if (before) before.remove();
            if (next) row.querySelector('.cs-file-name').insertAdjacentHTML('afterend', gitTreeMarker(row.dataset.filePath));
        });
    }

    // Items for the context menu of a file.
    function gitTreeActions(path) {
        const change = state.gitReview.files.get(path);
        const items = [];
        if (change && !change.conflict) {
            const both = change.worktree !== ' ' && ![' ', '?'].includes(change.index);
            for (const staged of [false, true]) {
                if (staged ? [' ', '?'].includes(change.index) : change.worktree === ' ') continue;
                const label = tr('codeStudio.gitShowChanges', 'Show changes');
                items.push({ id: 'git-diff-' + staged, label: both ? `${label} (${staged ? tr('codeStudio.gitStagedTitle', 'Staged') : tr('codeStudio.gitUnstagedTitle', 'Not staged')})` : label, icon: 'diff', action: bind(() => openGitDiff(change.path, staged)) });
            }
        }
        items.push({ id: 'git-file-history', label: tr('codeStudio.gitFileHistoryShort', 'File history'), icon: 'git-history', action: bind(() => showGitFileHistory(path)) });
        return items;
    }

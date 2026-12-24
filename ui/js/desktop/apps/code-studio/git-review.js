    // The diff is a virtual tab. Its only write operation changes the Git
    // index, using a server-issued revision and a one-based hunk number.
    function openGitSource(path, line) {
        if (!path) return;
        revealGitEditor();
        return openFile(WORKSPACE_ROOT + '/' + path, true, line ? () => jumpToLine(line, 1) : undefined);
    }

    // A dock that lies above the editor makes room for what was opened from it.
    function revealGitEditor() {
        closeDockOverlays();
    }

    // Below 640 pixels the list and the diff do not fit side by side. The button leads back to the list.
    function gitBackButton() {
        return `<button type="button" class="cs-git-back cs-iconbtn is-small" data-git-back title="${esc(tr('codeStudio.gitPanel', 'Source Control'))}" aria-label="${esc(tr('codeStudio.gitPanel', 'Source Control'))}">${csIcon('back', 14)}</button>`;
    }

    registerEditorKind('diff', {
        title: tab => baseName(tab.path) + ' · ' + tr('codeStudio.gitDiff', 'Git Diff'),
        icon: () => 'diff',
        mount(host, tab) {
            renderGitDiffTab(host, tab);
            return { focus: () => { const view = host.querySelector('.cs-diff-content'); if (view) { view.tabIndex = -1; view.focus({ preventScroll: true }); } } };
        }
    });

    function gitTreeKind(change) {
        const code = change.conflict ? '!' : gitStatusCode(change, change.worktree === ' ');
        return { code, kind: change.conflict ? 'conflict' : gitStatusClass(code) };
    }

    function gitTreeMarker(path) {
        const change = state.gitReview.files.get(path);
        if (!change) return '';
        const { code, kind } = gitTreeKind(change);
        return `<span class="cs-git-status cs-git-marker ${kind}" data-git-marker>${esc(code)}</span>`;
    }

    // The attribute that colours the name of a changed file in the tree.
    function gitTreeState(path) {
        const change = state.gitReview.files.get(path);
        return change ? ` data-git-kind="${gitTreeKind(change).kind}"` : '';
    }

    function refreshGitMarkers() {
        const files = state.gitReview.files;
        files.clear();
        state.gitChanges.forEach(raw => files.set(WORKSPACE_ROOT + '/' + raw.path, normalizeGitChange(raw)));
        const host = viewHost('files');
        if (!host) return;
        host.querySelectorAll('.cs-tree-item.is-file').forEach(row => {
            const change = files.get(row.dataset.filePath);
            const before = row.querySelector('[data-git-marker]');
            const next = change ? gitTreeKind(change) : null;
            setAttribute(row, 'data-git-kind', next && next.kind);
            if (before && next && before.textContent === next.code && before.classList.contains(next.kind)) return;
            if (before) before.remove();
            if (next) row.querySelector('.cs-file-name').insertAdjacentHTML('afterend', gitTreeMarker(row.dataset.filePath));
        });
    }

    function gitTreeActions(path) {
        const change = state.gitReview.files.get(path);
        const items = [];
        if (change) {
            for (const staged of [false, true]) {
                if (staged ? change.conflict || [' ', '?'].includes(change.index) : change.worktree === ' ') continue;
                const label = staged ? tr('codeStudio.diffIndex', 'Index') : tr('codeStudio.diffWorktree', 'Working tree');
                items.push({ id: 'git-diff-' + staged, label: tr('codeStudio.gitDiff', 'Git Diff') + ' · ' + label,
                    icon: 'diff', action: bind(() => openGitDiff(change.path, staged)) });
            }
        }
        items.push({ id: 'git-file-history', label: tr('codeStudio.gitFileHistory', 'Git: File History'), icon: 'git-history',
            action: bind(() => showGitFileHistory(path)) });
        return items;
    }

    function gitMatchingFiles(changes) {
        const query = state.gitReview.filter.trim().toLowerCase();
        if (!query) return changes;
        return changes.filter(change => [change.path, change.original].some(path => path.toLowerCase().includes(query)));
    }

    function gitPanelFocus(panel, focused) {
        const selector = panel.contains(focused) && ['[data-git-commit-msg]', '[data-git-filter]', '[data-git-history-filter]',
            '[data-git-identity] [name=name]', '[data-git-identity] [name=email]', '[data-git-remote]'].find(key => focused.matches(key));
        const start = selector && focused.selectionStart;
        const end = selector && focused.selectionEnd;
        const positions = Array.from(panel.querySelectorAll('[data-git-section]')).map(section =>
            [section.dataset.gitSection, section.querySelector('.cs-git-changes, .cs-git-history-list')?.scrollTop]);
        return () => {
            positions.forEach(([kind, top]) => {
                const list = panel.querySelector(`[data-git-section="${kind}"] :is(.cs-git-changes, .cs-git-history-list)`);
                if (list && top) list.scrollTop = top;
            });
            const next = selector && panel.querySelector(selector);
            if (!next) return;
            next.focus({ preventScroll: true });
            if (typeof start === 'number') next.setSelectionRange(start, end);
        };
    }

    function wireGitFilter(panel, selector, key) {
        const input = panel.querySelector(selector);
        if (!input) return;
        input.addEventListener('input', bind(event => {
            state.gitReview[key] = input.value;
            if (!event.isComposing) renderGitPanel();
        }));
    }

    function openGitDiff(filePath, staged = false) {
        return openGitReview(filePath, staged, null);
    }

    function openGitStash(entry) {
        return openGitReview('', false, entry);
    }

    function openGitReview(filePath, staged, stash) {
        revealGitEditor();
        const target = state;
        const stashHash = stash?.hash || '';
        let tab = target.openTabs.find(item => item.kind === 'diff' && item.gitPath === filePath && item.stashHash === stashHash);
        if (!tab) {
            tab = { kind: 'diff', gitPath: filePath, stashHash, path: stash ? 'stash ' + stash.short : WORKSPACE_ROOT + '/' + filePath, modified: false };
            target.openTabs.push(tab);
        }
        tab.staged = staged;
        tab.content = '';
        tab.error = '';
        tab.patch = null;
        tab.loading = true;
        activateTab(target.openTabs.indexOf(tab));
        return loadGitReview(tab);
    }

    async function loadGitReview(tab) {
        const target = state;
        const review = target.gitReview;
        const request = tab.diffRequest = Symbol();
        const change = review.files.get(tab.path);
        let patch;
        let error = '';
        try {
            patch = await requestsOf(target)(() => (tab.stashHash ? apiClient.gitStashDiff(tab.stashHash)
                : apiClient.gitDiff(tab.gitPath, tab.staged, !tab.staged && change && gitChangeUntracked(change))));
        } catch (err) {
            error = runWithInstance(target, () => gitErrorMessage(err));
        }
        if (!gitOwnerLive(target, review) || !target.openTabs.includes(tab) || tab.diffRequest !== request) return;
        runWithInstance(target, () => {
            const changed = tab.loading || tab.error !== error || tab.content !== (patch?.diff || '')
                || tab.patch?.revision !== patch?.revision || tab.patch?.truncated !== patch?.truncated || tab.patch?.binary !== patch?.binary;
            tab.content = patch?.diff || '';
            tab.error = error;
            tab.patch = patch;
            tab.loading = false;
            tab.stale = false;
            if (changed && activeTab() === tab) renderEditor();
        });
    }

    function refreshGitReviews() {
        state.openTabs.forEach(tab => {
            if (tab.kind !== 'diff' || tab.stashHash || tab.loading) return;
            if (tab === activeTab()) loadGitReview(tab);
            else tab.stale = true;
        });
    }

    function gitPatchStats(text) {
        let added = 0, removed = 0, hunks = 0, body = false;
        for (const line of text.split('\n')) {
            if (line.startsWith('diff --')) body = false;
            else if (line.startsWith('@@ ')) { body = true; hunks++; }
            else if (body && line.startsWith('+')) added++;
            else if (body && line.startsWith('-')) removed++;
        }
        return { added, removed, hunks };
    }

    function gitDiffStatsHtml(stats) {
        return `<span class="cs-diff-stats" dir="ltr"><b>+${stats.added}</b> <b>−${stats.removed}</b></span>`;
    }

    // Keep patch bytes out of attributes. Count the two line-number columns
    // independently, including additions beginning with "++" and removals with "--".
    function diffLinesHtml(text, tab) {
        const lines = String(text || '').split('\n');
        if (lines.length > 12000) return `<pre class="cs-diff-plain">${esc(text)}</pre>`;
        let oldLine = 0, newLine = 0, hunk = 0, file = 0, inHunk = false;
        const selectable = tab?.patch?.revision && !tab.patch.truncated && tab.patch.hunks > 0;
        const label = tab?.staged ? tr('codeStudio.gitUnstageHunk', 'Unstage hunk') : tr('codeStudio.gitStageHunk', 'Stage hunk');
        const open = tr('desktop.file_dialog_open', 'Open');
        return lines.map(line => {
            if (line.startsWith('diff --')) {
                inHunk = false;
                return `<span class="cs-diff-line cs-diff-file" data-diff-file="${file++}">${esc(line)}</span>`;
            }
            const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
            if (header) {
                inHunk = true;
                hunk++;
                oldLine = Number(header[1]);
                newLine = Number(header[2]);
                const action = selectable && hunk <= tab.patch.hunks
                    ? `<button type="button" class="cs-git-tool" data-git-write data-git-hunk="${hunk}">${csIcon(tab.staged ? 'unstage' : 'stage', 13)}${esc(label)}</button>` : '';
                const jump = tab?.gitPath && !tab.staged && newLine
                    ? `<button type="button" class="cs-git-tool" data-diff-line="${newLine}" title="${esc(open)}">${csIcon('goto-line', 13)}${newLine}</button>` : '';
                return `<div class="cs-diff-line context" data-diff-hunk="${hunk}" tabindex="-1">${action}${jump}<span>${esc(line)}</span></div>`;
            }
            const normal = inHunk && ['+', '-', ' '].includes(line.charAt(0));
            const style = !normal ? 'meta' : line[0] === '+' ? 'added' : line[0] === '-' ? 'removed' : '';
            const left = normal && style !== 'added' ? oldLine++ : '';
            const right = normal && style !== 'removed' ? newLine++ : '';
            const gutter = normal ? `<i aria-hidden="true">${left}</i><i aria-hidden="true">${right}</i>` : '';
            return `<span class="cs-diff-line ${style}">${gutter}${esc(line)}</span>`;
        }).join('');
    }

    function gitJumpHunk(view, direction) {
        const hunks = Array.from(view.querySelectorAll('[data-diff-hunk]'));
        if (!hunks.length) return;
        const current = hunks.findIndex(element => element.classList.contains('is-current'));
        const next = current < 0 && direction < 0 ? hunks.length - 1 : (current + direction + hunks.length) % hunks.length;
        hunks.forEach((element, index) => element.classList.toggle('is-current', index === next));
        hunks[next].focus({ preventScroll: true });
        hunks[next].scrollIntoView({ block: 'center', inline: 'nearest' });
        view.querySelector('[data-diff-position]').textContent = (next + 1) + '/' + hunks.length;
    }

    function renderGitDiffTab(editor, tab) {
        const stats = gitPatchStats(tab.content);
        const title = tab.stashHash ? tab.path : baseName(tab.path);
        const source = tab.stashHash ? '' : `<select data-diff-source aria-label="${esc(tr('codeStudio.gitDiff', 'Git Diff'))}"><option value="worktree"${tab.staged ? '' : ' selected'}>${esc(tr('codeStudio.diffWorktree', 'Working tree'))}</option><option value="index"${tab.staged ? ' selected' : ''}>${esc(tr('codeStudio.diffIndex', 'Index'))}</option></select>`;
        const navigation = stats.hunks && tab.content.split('\n').length <= 12000 ? `<div class="cs-diff-nav">
            <button type="button" class="cs-iconbtn is-small" data-diff-step="-1" aria-label="${esc(tr('codeStudio.findPrevious', 'Previous match'))}">${csIcon('change-previous', 14)}</button>
            <span data-diff-position>${stats.hunks}</span>
            <button type="button" class="cs-iconbtn is-small" data-diff-step="1" aria-label="${esc(tr('codeStudio.findNext', 'Next match'))}">${csIcon('change-next', 14)}</button></div>` : '';
        const notice = tab.loading ? '…' : tab.error || (tab.patch?.binary ? tr('codeStudio.gitBinary', 'Binary file') : '');
        const clipped = tab.patch?.truncated ? `<div class="cs-git-truncated">${esc(tr('codeStudio.gitDiffTruncated', 'The diff is too large and was cut off.'))}</div>` : '';
        const content = notice ? esc(notice) : tab.content ? diffLinesHtml(tab.content, tab) : clipped ? '' : esc(tr('codeStudio.noChanges', 'No changes'));
        editor.innerHTML = `<div class="cs-diff-view">
            <div class="cs-diff-view-head">
                <span class="cs-diff-view-title" title="${esc(tab.gitPath || title)}">${gitBackButton()}<strong>${esc(title)}</strong>${gitDiffStatsHtml(stats)}</span>
                <span class="cs-diff-view-spacer"></span>${navigation}${source}
                <button type="button" class="cs-iconbtn is-small" data-diff-close title="${esc(tr('desktop.close', 'Close'))}" aria-label="${esc(tr('desktop.close', 'Close'))}">${csIcon('close', 14)}</button>
            </div>
            <div class="cs-diff-content" dir="ltr">${content}${clipped}</div>
        </div>`;
        editor.querySelector('[data-diff-close]').addEventListener('click', bind(() => closeTab(state.openTabs.indexOf(tab))));
        editor.querySelector('[data-git-back]').addEventListener('click', bind(() => showView('git', { focus: true })));
        editor.querySelector('[data-diff-source]')?.addEventListener('change', bind(event => openGitDiff(tab.gitPath, event.target.value === 'index')));
        const view = editor.querySelector('.cs-diff-view');
        view.addEventListener('click', bind(event => {
            const button = event.target.closest('button');
            if (!button || button.disabled) return;
            if (button.dataset.diffStep) gitJumpHunk(view, Number(button.dataset.diffStep));
            if (button.dataset.diffLine) openGitSource(tab.gitPath, Number(button.dataset.diffLine));
            if (button.dataset.gitHunk && tab.patch?.revision) {
                const body = { path: tab.gitPath, staged: tab.staged, revision: tab.patch.revision, hunk: Number(button.dataset.gitHunk) };
                gitMutation(button.textContent, () => apiClient.gitHunk(body));
            }
        }));
        updateGitControls();
        if (tab.stale) loadGitReview(tab);
    }

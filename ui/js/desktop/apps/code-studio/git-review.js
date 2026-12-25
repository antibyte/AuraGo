    // Tabs with the changes of a file or of a stash. Their only write operation moves a hunk into or out of the index, with the
    // revision the server gave out and the number of the hunk, counted from one. A tab belongs to the repository it was opened
    // from and stays with it when another one is chosen.

    const DIFF_LINES = 12000; // longer patches are shown without marks and buttons

    // path is relative to the repository.
    function openGitSource(path, line, repository = state.gitRepository) {
        if (!path) return undefined;
        revealGitEditor();
        return openFile(GIT_MODEL.workspacePath(repository, path), true, line ? () => jumpToLine(line, 1) : undefined);
    }

    // A dock that lies above the editor makes room for what was opened from it.
    function revealGitEditor() { closeDockOverlays(); }

    // Below 640 pixels the list and the tab do not fit side by side. The button leads back to the list.
    function gitBackButton() {
        const label = tr('codeStudio.gitPanel', 'Source control');
        return `<button type="button" class="cs-git-back cs-iconbtn is-small" data-git-back title="${esc(label)}" aria-label="${esc(label)}">${csIcon('back', 14)}</button>`;
    }

    registerEditorKind('diff', {
        title: tab => (gitTabShowsVersions(tab) || tabComparesHistory(tab) ? tab.title : tab.stashHash ? GIT_MODEL.stashName(tab.path) : tr('codeStudio.gitDiffTab', '{{name}} (changes)', { name: baseName(tab.path) })),
        icon: tab => (tab.stashHash ? 'stash' : 'diff'),
        mount: (host, tab) => (tabComparesHistory(tab) ? mountConflictCompare(host, tab) : gitTabShowsVersions(tab) ? mountGitVersionDiff(host, tab) : mountGitPatch(host, tab, renderGitDiffTab))
    });

    // Both kinds of tabs draw into their host again when something changed. The place in the patch stays.
    function mountGitPatch(host, tab, render) {
        const place = () => host.querySelector('.cs-diff-view');
        tab.redraw = () => {
            const view = place();
            const top = view ? view.scrollTop : tab.scrollTop || 0;
            const inside = view && view.contains(document.activeElement);
            const hunk = inside && document.activeElement.closest('[data-diff-hunk]');
            render(host, tab);
            const next = place();
            next.scrollTop = top;
            if (!inside) return;
            // The hunk that was staged is gone, the one after it has its number now.
            const hunks = next.querySelectorAll('[data-diff-hunk]');
            const target = hunk && hunks[Math.min(hunks.length - 1, Number(hunk.dataset.diffHunk) - 1)];
            if (target) target.focus({ preventScroll: true });
            else focusGitPatch(host);
        };
        tab.redraw();
        return {
            focus: () => focusGitPatch(host),
            dispose() {
                tab.scrollTop = place() ? place().scrollTop : 0;
                tab.redraw = null;
            }
        };
    }

    function focusGitPatch(host) {
        const view = host.querySelector('.cs-diff-content');
        if (!view) return;
        view.tabIndex = -1;
        view.focus({ preventScroll: true });
    }

    function openGitDiff(path, staged = false, options) {
        const change = state.gitReview.files.get(GIT_MODEL.workspacePath(state.gitRepository, path));
        return openGitReview({ gitPath: path, staged, untracked: !staged && !!change && GIT_MODEL.isUntracked(change), path: GIT_MODEL.workspacePath(state.gitRepository, path), stashHash: '' }, options);
    }

    function openGitStash(entry) {
        return openGitReview({ gitPath: '', staged: false, untracked: false, path: entry.message, stashHash: entry.hash });
    }

    // preview: the tab gives way to the next file that is only looked at, until a double click keeps it.
    function openGitReview(fields, { preview = false } = {}) {
        revealGitEditor();
        const target = state;
        const repository = target.gitRepository;
        const diffs = target.openTabs.filter(item => item.kind === 'diff' && !gitTabShowsVersions(item));
        let tab = diffs.find(item => item.path === fields.path && item.stashHash === fields.stashHash && item.repository === repository);
        if (tab) {
            if (!preview) tab.preview = false;
        } else {
            tab = preview && diffs.find(item => item.preview && !item.pinned);
            if (!tab) {
                tab = { kind: 'diff', modified: false };
                target.openTabs.push(tab);
            }
            tab.preview = preview;
        }
        const same = tab.path === fields.path && tab.staged === fields.staged && tab.patch;
        Object.assign(tab, fields, { repository });
        if (!same) Object.assign(tab, { content: '', error: '', patch: null, loading: true, scrollTop: 0 });
        activateTab(target.openTabs.indexOf(tab));
        refreshGitRows();
        return loadGitReview(tab);
    }

    function keepGitReview() {
        const tab = activeTab();
        if (!tab || tab.kind !== 'diff' || !tab.preview) return;
        tab.preview = false;
        renderTabs();
    }

    async function loadGitReview(tab) {
        const target = state;
        const request = tab.diffRequest = Symbol();
        const change = tab.repository === target.gitRepository && target.gitReview.files.get(tab.path);
        if (change) tab.untracked = !tab.staged && GIT_MODEL.isUntracked(change);
        let patch = null;
        let error = '';
        try {
            patch = await requestsOf(target)(() => (tab.stashHash ? apiClient.gitStashDiff(tab.stashHash, tab.repository)
                : apiClient.gitDiff(tab.gitPath, tab.staged, tab.untracked, tab.repository)));
        } catch (err) {
            error = runWithInstance(target, () => errorText(err));
        }
        if (!isLiveInstance(target) || !target.openTabs.includes(tab) || tab.diffRequest !== request) return;
        runWithInstance(target, () => {
            const old = tab.patch || {};
            const next = patch || {};
            const changed = tab.loading || tab.error !== error || tab.content !== (next.diff || '') || ['revision', 'truncated', 'binary'].some(name => old[name] !== next[name]);
            Object.assign(tab, { content: next.diff || '', error, patch, loading: false, stale: false });
            if (changed && tab.redraw) tab.redraw();
        });
    }

    function refreshGitReviews() {
        state.openTabs.forEach(tab => {
            if (tab.kind !== 'diff' || tab.stashHash || tab.loading || gitTabShowsVersions(tab)) return;
            if (tab.redraw) loadGitReview(tab);
            else tab.stale = true;
        });
    }

    /* ---- Drawing a patch ---- */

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
        const numbers = (stats.added ? `<b>+${stats.added}</b>` : '') + (stats.removed ? `<i>−${stats.removed}</i>` : '');
        return numbers && `<span class="cs-diff-stats cs-git-numbers" dir="ltr">${numbers}</span>`;
    }

    // Keep patch bytes out of attributes. Count the two columns of line numbers independently, including additions that begin
    // with "++" and removals with "--".
    function diffLinesHtml(text, tab) {
        const lines = String(text || '').split('\n');
        if (lines.length > DIFF_LINES) return `<pre class="cs-diff-plain">${esc(text)}</pre>`;
        let oldLine = 0, newLine = 0, hunk = 0, file = 0, inHunk = false;
        const selectable = tab?.patch?.revision && !tab.patch.truncated && tab.patch.hunks > 0;
        const label = tab?.staged ? tr('codeStudio.gitUnstageHunk', 'Unstage hunk') : tr('codeStudio.gitStageHunk', 'Stage hunk');
        const open = tr('codeStudio.gitOpenLine', 'Open the file at this line');
        const words = { new: tr('codeStudio.gitStateNew', 'new'), deleted: tr('codeStudio.gitStateDeleted', 'deleted') };
        return lines.map((line, index) => {
            if (line.startsWith('diff --')) {
                inHunk = false;
                // The head of the tab already names the only file of this patch.
                if (tab?.gitPath) return '';
                const word = words[(/^(new|deleted) file mode/.exec(lines[index + 1]) || [])[1]];
                return `<span class="cs-diff-line cs-diff-file" data-diff-file="${file++}">${esc(GIT_MODEL.patchFile(line))}${word ? `<em>${esc(word)}</em>` : ''}</span>`;
            }
            // The line above and the title say all of this in words. A changed mode and a binary file are news.
            if (!inHunk && /^(index |--- |\+\+\+ |new file|deleted file|similarity|dissimilarity|rename |copy |$)/.test(line)) return '';
            const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
            if (header) {
                inHunk = true;
                hunk++;
                oldLine = Number(header[1]);
                newLine = Number(header[2]);
                const action = selectable && hunk <= tab.patch.hunks
                    ? `<button type="button" class="cs-btn is-small" data-git-write data-git-hunk="${hunk}">${csIcon(tab.staged ? 'unstage' : 'stage', 13)}${esc(label)}</button>` : '';
                const jump = tab?.gitPath && !tab.staged && newLine
                    ? `<button type="button" class="cs-btn is-small is-ghost" data-diff-line="${newLine}" title="${esc(open)}">${csIcon('goto-line', 13)}${newLine}</button>` : '';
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

    // Head of both kinds of tabs. title: what is shown, facts: HTML behind it, tools: HTML at the end.
    function gitPatchHead(title, tooltip, facts, tools) {
        const close = tr('desktop.close', 'Close');
        return `<div class="cs-diff-view-head">
                <span class="cs-diff-view-title" title="${esc(tooltip)}">${gitBackButton()}<strong>${esc(title)}</strong>${facts}</span>
                <span class="cs-diff-view-spacer"></span>${tools}
                <button type="button" class="cs-iconbtn is-small" data-diff-close title="${esc(close)}" aria-label="${esc(close)}">${csIcon('close', 14)}</button>
            </div>`;
    }

    function wireGitPatchHead(host, tab) {
        host.querySelector('[data-diff-close]').addEventListener('click', bind(() => closeTab(state.openTabs.indexOf(tab))));
        host.querySelector('[data-git-back]').addEventListener('click', bind(() => showView('git', { focus: true })));
    }

    function renderGitDiffTab(host, tab) {
        const stats = gitPatchStats(tab.content || '');
        const title = tab.stashHash ? GIT_MODEL.stashName(tab.path) : baseName(tab.path);
        const folder = tab.stashHash ? '' : GIT_MODEL.splitPath(tab.gitPath).folder;
        const source = tab.stashHash ? '' : `<select class="cs-field" data-diff-source aria-label="${esc(tr('codeStudio.gitDiffWhich', 'Which changes'))}"><option value="worktree"${tab.staged ? '' : ' selected'}>${esc(tr('codeStudio.gitUnstagedTitle', 'Not staged'))}</option><option value="index"${tab.staged ? ' selected' : ''}>${esc(tr('codeStudio.gitStagedTitle', 'Staged'))}</option></select>`;
        const step = (direction, icon, label) => `<button type="button" class="cs-iconbtn is-small" data-diff-step="${direction}" title="${esc(label)}" aria-label="${esc(label)}">${csIcon(icon, 14)}</button>`;
        const navigation = stats.hunks && tab.content.split('\n').length <= DIFF_LINES ? `<div class="cs-diff-nav">${step(-1, 'change-previous', tr('codeStudio.gitPreviousChange', 'Previous change'))}
            <span data-diff-position>${stats.hunks}</span>${step(1, 'change-next', tr('codeStudio.gitNextChange', 'Next change'))}</div>` : '';
        const waiting = tab.loading ? `<span class="cs-git-waiting" role="status"><span class="cs-loader" aria-hidden="true"></span></span>` : '';
        const notice = tab.error || (tab.patch?.binary ? tr('codeStudio.gitBinary', 'Binary file') : '');
        const clipped = tab.patch?.truncated ? `<div class="cs-git-truncated">${esc(tr('codeStudio.gitDiffTruncated', 'The diff is too large and was cut off.'))}</div>` : '';
        const quiet = text => emptyPage('git', '', text);
        const content = waiting || (tab.error ? emptyPage('error', '', tab.error, { role: 'alert' }) : notice ? quiet(notice) : tab.content ? diffLinesHtml(tab.content, tab) : clipped ? '' : quiet(tr('codeStudio.noChanges', 'No changes')));
        host.innerHTML = `<div class="cs-diff-view">${gitPatchHead(title, tab.stashHash ? tab.path : searchResultLabel(tab.path), (folder ? `<span class="cs-git-folder">${esc(folder)}</span>` : '') + gitDiffStatsHtml(stats), navigation + source)}
            <div class="cs-diff-content" dir="ltr">${content}${clipped}</div></div>`;
        wireGitPatchHead(host, tab);
        const choice = host.querySelector('[data-diff-source]');
        if (choice) choice.addEventListener('change', bind(() => {
            Object.assign(tab, { staged: choice.value === 'index', loading: true, content: '', patch: null });
            loadGitReview(tab);
        }));
        const view = host.querySelector('.cs-diff-view');
        view.addEventListener('click', bind(event => {
            const button = event.target.closest('button');
            if (!button || button.disabled) return;
            if (button.dataset.diffStep) gitJumpHunk(view, Number(button.dataset.diffStep));
            if (button.dataset.diffLine) openGitSource(tab.gitPath, Number(button.dataset.diffLine), tab.repository);
            if (button.dataset.gitHunk && tab.patch?.revision) {
                button.closest('[data-diff-hunk]').focus({ preventScroll: true });
                tab.preview = false;
                const body = { path: tab.gitPath, staged: tab.staged, revision: tab.patch.revision, hunk: Number(button.dataset.gitHunk) };
                gitMutation(tab.staged ? tr('codeStudio.gitUnstaging', 'Unstaging') : tr('codeStudio.gitStaging', 'Staging'), () => apiClient.gitHunk(body, tab.repository));
            }
        }));
        updateGitControls();
        if (tab.stale) loadGitReview(tab);
    }

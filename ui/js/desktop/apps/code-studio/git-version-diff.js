    // The change of one file in a commit as text, for tabs of the kind "diff" that name two versions (openGitCommitFile). It
    // stands in for the diff editor and goes with it: the call that opens the tab stays the same.

    function gitTabShowsVersions(tab) { return !!tab.commitHash; }

    function mountGitVersionDiff(host, tab) {
        const mounted = mountGitPatch(host, tab, renderGitVersionDiff);
        if (tab.versionKey !== tab.key) loadGitVersionDiff(tab);
        return mounted;
    }

    // The part of a patch that belongs to one file. An empty text when it is not in it.
    function gitPatchOfFile(diff, path) {
        const lines = String(diff || '').split('\n');
        const heads = lines.reduce((found, line, index) => (line.startsWith('diff --') ? [...found, index] : found), []);
        const at = heads.findIndex(index => GIT_MODEL.patchFile(lines[index]) === path);
        return at < 0 ? '' : lines.slice(heads[at], heads[at + 1]).join('\n').replace(/\n$/, '');
    }

    async function loadGitVersionDiff(tab) {
        const target = state;
        const { key, commitHash, gitPath, repository } = tab;
        const known = target.gitRepository === repository && target.gitReview.history.commits.get(commitHash);
        Object.assign(tab, { versionKey: key, versionText: '', versionError: '', versionCut: false, loading: true, scrollTop: 0 });
        const live = () => isLiveInstance(target) && target.openTabs.includes(tab) && tab.key === key;
        let commit = known && known.commit;
        if (tab.redraw) tab.redraw();
        try {
            if (!commit) commit = await requestsOf(target)(() => apiClient.gitShow(commitHash, repository));
            if (!live()) return;
            tab.versionText = gitPatchOfFile(commit.diff, gitPath);
            tab.versionCut = !!commit.truncated && !tab.versionText;
        } catch (err) {
            if (!live()) return;
            tab.versionError = runWithInstance(target, () => gitErrorMessage(err)) || String(err);
            tab.versionKey = ''; // Opening it again tries again.
        }
        tab.loading = false;
        if (tab.redraw) runWithInstance(target, tab.redraw);
    }

    function renderGitVersionDiff(host, tab) {
        const { folder } = GIT_MODEL.splitPath(tab.gitPath);
        const short = tab.commitHash.slice(0, 7);
        const stats = gitPatchStats(tab.versionText || '');
        const quiet = (text, alert) => `<div class="cs-empty"${alert ? ' role="alert"' : ''}><div class="cs-empty-hint">${esc(text)}</div></div>`;
        const content = tab.loading ? '<span class="cs-git-waiting" role="status"><span class="cs-loader" aria-hidden="true"></span></span>'
            : tab.versionError ? quiet(tab.versionError, true)
            : tab.versionCut ? quiet(tr('codeStudio.gitVersionCut', 'This commit is too large to show the change of this file.'))
            : /^Binary files /m.test(tab.versionText) ? quiet(tr('codeStudio.gitBinary', 'Binary file'))
            : stats.hunks ? diffLinesHtml(tab.versionText, { gitPath: tab.gitPath, staged: true }) : quiet(tr('codeStudio.gitVersionSame', 'The text is the same. Only the name or the mode changed.'));
        const facts = (folder ? `<span class="cs-git-folder">${esc(folder)}</span>` : '') + gitDiffStatsHtml(stats)
            + `<button type="button" class="cs-btn is-small is-ghost cs-git-details-hash" data-version-commit title="${esc(tr('codeStudio.gitShowDetails', 'Show details'))}">${csIcon('commit', 13)}${esc(short)}</button>`;
        const step = (direction, icon, label) => `<button type="button" class="cs-iconbtn is-small" data-diff-step="${direction}" title="${esc(label)}" aria-label="${esc(label)}">${csIcon(icon, 14)}</button>`;
        const steps = stats.hunks > 1 ? `<div class="cs-diff-nav">${step(-1, 'change-previous', tr('codeStudio.gitPreviousChange', 'Previous change'))}<span data-diff-position>${stats.hunks}</span>${step(1, 'change-next', tr('codeStudio.gitNextChange', 'Next change'))}</div>` : '';
        host.innerHTML = `<div class="cs-diff-view">${gitPatchHead(baseName(tab.gitPath), `${searchResultLabel(tab.path)}\n${tab.commitHash}`, facts, steps)}<div class="cs-diff-content" dir="ltr">${content}</div></div>`;
        wireGitPatchHead(host, tab);
        const view = host.querySelector('.cs-diff-view');
        view.querySelectorAll('[data-diff-step]').forEach(button => button.addEventListener('click', () => gitJumpHunk(view, Number(button.dataset.diffStep))));
        view.querySelector('[data-version-commit]').addEventListener('click', bind(() => {
            if (state.gitRepository !== tab.repository && !selectGitRepository(tab.repository)) return;
            showView('git-history');
            selectGitCommit(tab.commitHash);
            showGitCommitInHistory(tab.commitHash, { focus: true });
        }));
    }

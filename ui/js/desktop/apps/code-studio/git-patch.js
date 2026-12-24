    // Patches as Git writes them, for what is more than one file: a stash, and a commit (git-commit-tab.js). The versions of one
    // file are compared in diff-editor.js. A tab belongs to the repository it was opened from and stays with it when another
    // one is chosen.

    const PATCH_LINES = 12000; // longer patches are shown without marks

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
        const label = tr('codeStudio.gitPanel', 'Source Control');
        return `<button type="button" class="cs-git-back cs-iconbtn is-small" data-git-back title="${esc(label)}" aria-label="${esc(label)}">${csIcon('back', 14)}</button>`;
    }

    registerEditorKind('stash', { title: tab => GIT_MODEL.stashName(tab.path), icon: () => 'stash', mount: (host, tab) => mountGitPatch(host, tab, renderGitStash) });

    // Both kinds of tabs draw into their host again when something changed. The place in the patch stays.
    function mountGitPatch(host, tab, render) {
        const place = () => host.querySelector('.cs-diff-view');
        tab.redraw = () => {
            const view = place();
            const top = view ? view.scrollTop : tab.scrollTop || 0;
            const inside = view && view.contains(document.activeElement);
            render(host, tab);
            place().scrollTop = top;
            if (inside) focusGitPatch(host);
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

    async function openGitStash(entry) {
        const target = state;
        const repository = target.gitRepository;
        const tab = openEditorKind('stash', { key: [repository, entry.hash].join('\n'), path: entry.message, stashHash: entry.hash, repository });
        revealGitEditor();
        refreshGitRows();
        if (!tab || (tab.content && !tab.error)) return; // What a stash holds never changes.
        const request = tab.stashRequest = Symbol();
        Object.assign(tab, { error: '', loading: true });
        if (tab.redraw) tab.redraw();
        const answer = {};
        try {
            const { diff = '', truncated = false, binary = false } = await requestsOf(target)(() => apiClient.gitStashDiff(entry.hash, repository)) || {};
            Object.assign(answer, { content: diff, truncated, binary });
        } catch (err) {
            answer.error = runWithInstance(target, () => errorText(err));
        }
        if (!isLiveInstance(target) || !target.openTabs.includes(tab) || tab.stashRequest !== request) return;
        Object.assign(tab, answer, { loading: false });
        if (tab.redraw) runWithInstance(target, tab.redraw);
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
    function diffLinesHtml(text) {
        const lines = String(text || '').split('\n');
        if (lines.length > PATCH_LINES) return `<pre class="cs-diff-plain">${esc(text)}</pre>`;
        let oldLine = 0, newLine = 0, file = 0, inHunk = false;
        const words = { new: tr('codeStudio.gitStateNew', 'new'), deleted: tr('codeStudio.gitStateDeleted', 'deleted') };
        return lines.map((line, index) => {
            if (line.startsWith('diff --')) {
                inHunk = false;
                const word = words[(/^(new|deleted) file mode/.exec(lines[index + 1]) || [])[1]];
                return `<span class="cs-diff-line cs-diff-file" data-diff-file="${file++}">${esc(GIT_MODEL.patchFile(line))}${word ? `<em>${esc(word)}</em>` : ''}</span>`;
            }
            // The line above and the title say all of this in words. A changed mode and a binary file are news.
            if (!inHunk && /^(index |--- |\+\+\+ |new file|deleted file|similarity|dissimilarity|rename |copy |$)/.test(line)) return '';
            const header = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
            if (header) {
                inHunk = true;
                oldLine = Number(header[1]);
                newLine = Number(header[2]);
                return `<div class="cs-diff-line context"><span>${esc(line)}</span></div>`;
            }
            const normal = inHunk && ['+', '-', ' '].includes(line.charAt(0));
            const style = !normal ? 'meta' : line[0] === '+' ? 'added' : line[0] === '-' ? 'removed' : '';
            const left = normal && style !== 'added' ? oldLine++ : '';
            const right = normal && style !== 'removed' ? newLine++ : '';
            const gutter = normal ? `<i aria-hidden="true">${left}</i><i aria-hidden="true">${right}</i>` : '';
            return `<span class="cs-diff-line ${style}">${gutter}${esc(line)}</span>`;
        }).join('');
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

    function renderGitStash(host, tab) {
        const text = tab.content || '';
        const quiet = message => emptyPage('git', '', message);
        const content = tab.loading ? '<span class="cs-git-waiting" role="status"><span class="cs-loader" aria-hidden="true"></span></span>'
            : tab.error ? emptyPage('error', '', tab.error, { role: 'alert' }) : text ? diffLinesHtml(text) : tab.binary ? quiet(tr('codeStudio.gitBinary', 'Binary file')) : quiet(tr('codeStudio.noChanges', 'No changes'));
        const cut = tab.truncated ? `<div class="cs-git-truncated">${esc(tr('codeStudio.gitDiffTruncated', 'The diff is too large and was cut off.'))}</div>` : '';
        host.innerHTML = `<div class="cs-diff-view">${gitPatchHead(GIT_MODEL.stashName(tab.path), tab.path, gitDiffStatsHtml(gitPatchStats(text)), '')}<div class="cs-diff-content" dir="ltr">${content}${cut}</div></div>`;
        wireGitPatchHead(host, tab);
    }

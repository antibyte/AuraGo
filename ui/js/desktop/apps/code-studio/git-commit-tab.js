    // The tab of a commit: who, when, why, the changed files and the patch below them (git-patch.js).

    const COMMIT_FILES = 12; // more are shown on request

    registerEditorKind('commit', {
        title: tab => tr('codeStudio.gitCommitTab', 'Commit {{hash}}', { hash: tab.short || String(tab.hash || '').slice(0, 7) }),
        icon: () => 'commit',
        mount: (host, tab) => mountPatchTab(host, tab, gitCommitPart)
    });

    // path: the file whose changes are looked for. preview: the next commit that is only looked at takes the same tab.
    async function openGitCommit(hash, { path = '', preview = false, repository = state.gitRepository } = {}) {
        const target = state;
        const id = String(hash || '').trim();
        if (!isLiveInstance(target) || !/^[0-9a-fA-F]{4,64}$/.test(id) || /^0+$/.test(id)) return;
        revealGitEditor();
        const commits = target.openTabs.filter(item => item.kind === 'commit');
        let tab = commits.find(item => item.hash === id && item.repository === repository);
        if (tab) {
            if (!preview) tab.preview = false;
        } else {
            tab = preview && commits.find(item => item.preview && !item.pinned);
            if (!tab) {
                tab = { kind: 'commit', content: '', modified: false };
                target.openTabs.push(tab);
            }
            Object.assign(tab, { hash: id, short: id.slice(0, 7), path: 'commit ' + id.slice(0, 7), repository, preview, commit: null, error: '', allFiles: false });
        }
        tab.reveal = path;
        activateTab(target.openTabs.indexOf(tab));
        refreshGitRows();
        if (tab.commit) {
            revealGitCommitFile(tab);
            return;
        }
        tab.error = '';
        const request = tab.commitRequest = Symbol();
        try {
            const known = target.gitRepository === repository && target.gitReview.history.commits.get(id);
            const result = known && known.commit || await apiClient.gitShow(id, repository);
            if (tab.commitRequest === request) Object.assign(tab, { commit: result, short: result.short || tab.short });
        } catch (err) {
            if (tab.commitRequest === request) tab.error = runWithInstance(target, () => errorText(err));
        }
        if (!isLiveInstance(target) || !target.openTabs.includes(tab) || tab.commitRequest !== request) return;
        runWithInstance(target, () => {
            if (!tab.redraw) return;
            tab.redraw();
            revealGitCommitFile(tab);
        });
    }

    function keepGitCommit() {
        const tab = activeTab();
        if (!tab || tab.kind !== 'commit' || !tab.preview) return;
        tab.preview = false;
        renderTabs();
    }

    // One changed file needs no scrolling, and its commit message stays in sight.
    function revealGitCommitFile(tab) {
        const { reveal, patchView, patchRead } = tab;
        if (!reveal || !tab.commit) return;
        tab.reveal = '';
        const at = patchView && patchRead ? patchRead.patch.files.findIndex(file => file.path === reveal) : -1;
        if (at >= 0 && patchRead.patch.files.length > 1) patchView.showFile(at);
    }

    function gitCommitPart(tab) {
        const { commit } = tab;
        const copy = tr('codeStudio.gitCopyHash', 'Copy hash');
        const part = {
            key: tab.hash, label: tr('codeStudio.gitCommitTab', 'Commit {{hash}}', { hash: tab.short }),
            title: `<button type="button" class="cs-btn is-small is-ghost cs-git-details-hash" data-commit-copy title="${esc(`${copy}\n${tab.hash}`)}" aria-label="${esc(`${copy} ${tab.short}`)}"${commit ? '' : ' disabled'}>${csIcon('commit', 13)}${esc(tab.short)}${csIcon('copy', 12)}</button>`
        };
        if (tab.error) return { ...part, page: emptyPage('error', '', tab.error, { role: 'alert' }) };
        if (!commit) return { ...part, waiting: tr('codeStudio.gitLoadingCommit', 'Loading commit…') };
        const files = Array.isArray(commit.files) ? commit.files : [];
        const above = drawGitCommitAbout(commit, files);
        const compare = (path, reveal = null) => openGitCommitFile({ parents: gitCommitParents(tab), hash: commit.hash }, files.find(file => file.path === path) || { path }, { preview: true, reveal, repository: tab.repository });
        return {
            ...part, above, text: commit.diff, truncated: commit.truncated,
            page: files.length ? '' : emptyPage('commit', '', tr('codeStudio.gitDetailsNoFiles', 'This commit changes no file.')),
            acts: [{ id: 'compare', icon: 'diff', title: tr('codeStudio.patchCompare', 'Show in the comparison') }],
            act: (id, file, { line } = {}) => compare(file.path, id === 'skip' ? { line, side: 'b' } : null),
            ready: view => listGitCommitFiles(tab, above, files, view, compare)
        };
    }

    // The answer of the server does not name them, the list of the history does.
    function gitCommitParents({ commit, repository }) {
        if (commit.parents) return commit.parents;
        const { history } = state.gitReview;
        const at = repository === state.gitRepository && history.pages ? history.pages.indexOf(commit.hash) : -1;
        return at < 0 ? [commit.hash + '^'] : history.pages.at(at).commit.parents || [];
    }

    function drawGitCommitAbout({ subject, body, author, email, date }, files) {
        const about = diffElement('cs-git-commit-about');
        about.innerHTML = `<h3 class="cs-git-details-subject" dir="auto">${markedHTML(subject || '')}</h3>
            ${body ? `<div class="cs-git-details-body" dir="auto">${markedHTML(GIT_GRAPH.flowMessage(body))}</div>` : ''}
            <div class="cs-git-commit-facts"><span title="${esc(signName(email || ''))}">${csIcon('user', 13)}<bdi>${signHTML(author || '')}</bdi></span><span>${csIcon('clock', 13)}${esc(gitAbsoluteDate(date))} <small>${esc(gitRelativeDate(date))}</small></span></div>
            ${files.length ? `<div class="cs-git-commit-files-head">${esc(files.length === 1 ? tr('codeStudio.gitDetailsOneFile', '1 file changed') : tr('codeStudio.gitDetailsManyFiles', '{{count}} files changed', { count: formatNumber(files.length) }))}</div>
            <div class="cs-git-commit-files" role="grid" aria-label="${esc(tr('codeStudio.gitDetailsFiles', 'Changed files'))}"></div><button type="button" class="cs-btn is-small is-ghost cs-git-commit-more" hidden></button>` : ''}`;
        return about;
    }

    // A file goes to its lines below. One whose lines are not here any more, because all of them were too many, opens as a
    // comparison.
    function listGitCommitFiles(tab, about, files, view, compare) {
        if (!files.length) return;
        const patch = tab.commit.diff ? tab.patchRead.patch.files : [];
        const places = new Map(patch.map((file, index) => [file.path, { file, index }]));
        const list = createRowList(about.querySelector('.cs-git-commit-files'), {
            scroller: view.scroller, create: createGitCommitFileRow, update: drawGitCommitFileRow,
            activate({ file }) {
                const place = places.get(file.path);
                if (place) view.showFile(place.index);
                else compare(file.path);
            }
        });
        const more = about.querySelector('.cs-git-commit-more');
        const draw = () => {
            // Two more fit as well as the button for them.
            const some = tab.allFiles || files.length <= COMMIT_FILES + 2 ? files : files.slice(0, COMMIT_FILES);
            list.set(some.map(file => {
                const { file: found } = places.get(file.path) || {};
                return { key: file.path, file, numbers: found && !found.cut ? found : undefined };
            }));
            more.hidden = some === files;
            setText(more, tr('codeStudio.patchAllFiles', 'Show all {{count}} files', { count: formatNumber(files.length) }));
        };
        more.addEventListener('click', bind(() => {
            tab.allFiles = true;
            draw();
            list.focus(COMMIT_FILES);
        }));
        draw();
    }

    // The tab of a commit: who, when, why, the changed files and the patch below them.

    registerEditorKind('commit', {
        title: tab => tr('codeStudio.gitCommitTab', 'Commit {{hash}}', { hash: tab.short || String(tab.hash || '').slice(0, 7) }),
        icon: () => 'commit',
        mount: (host, tab) => mountGitPatch(host, tab, renderGitCommitTab)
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
            Object.assign(tab, { hash: id, short: id.slice(0, 7), path: 'commit ' + id.slice(0, 7), repository, preview, commit: null, error: '', scrollTop: 0 });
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
            const result = await apiClient.gitShow(id, repository);
            if (tab.commitRequest === request) Object.assign(tab, { commit: result, short: result.short || tab.short });
        } catch (err) {
            if (tab.commitRequest === request) tab.error = runWithInstance(target, () => gitErrorMessage(err)) || String(err);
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

    function revealGitCommitFile(tab) {
        if (!tab.reveal || !tab.commit) return;
        const index = (tab.commit.files || []).findIndex(file => file.path === tab.reveal);
        const section = index >= 0 && shellPart(`[data-git-commit-view="${tab.hash}"] [data-diff-file="${index}"]`);
        tab.reveal = '';
        // One changed file needs no scrolling, and its commit message stays in sight.
        if (section && tab.commit.files.length > 1) section.scrollIntoView({ block: 'start', inline: 'nearest' });
    }

    function gitCommitFilesHtml(files, numbers) {
        const rows = files.map((file, index) => {
            const path = String(file.path || '');
            const { name, folder } = GIT_MODEL.splitPath(path);
            const count = numbers.get(path);
            const code = String(file.status || '').charAt(0);
            const lines = !count ? '' : count.binary ? esc(tr('codeStudio.gitBinaryShort', 'binary')) : (count.added ? `<b>+${count.added}</b>` : '') + (count.removed ? `<i>−${count.removed}</i>` : '');
            return `<button type="button" class="cs-row cs-git-row" data-commit-jump="${index}" data-git-kind="${GIT_MODEL.statusKind(code)}" title="${esc(path)}"><span class="cs-git-file"><span class="cs-git-badge">${fileBadge(name)}</span><span class="cs-git-name">${fileNameHTML(name)}</span><span class="cs-git-folder">${esc(folder)}</span></span>
                <span class="cs-git-numbers">${lines}</span><span class="cs-git-status">${esc(code === 'M' && count ? '' : code)}</span></button>`;
        }).join('');
        return `<div class="cs-git-commit-files"><div class="cs-git-commit-files-head">${esc(tr('codeStudio.gitChangedFiles', 'Changed files ({{count}})', { count: files.length }))}</div>${rows}</div>`;
    }

    function renderGitCommitTab(host, tab) {
        const { commit } = tab;
        const short = commit && commit.short || tab.short;
        let body;
        if (!commit) {
            body = `<div class="cs-diff-content">${tab.error ? `<div class="cs-empty" role="alert"><div class="cs-empty-hint">${esc(tab.error)}</div></div>`
                : `<span class="cs-git-waiting" role="status"><span class="cs-loader" aria-hidden="true"></span><span>${esc(tr('codeStudio.gitLoadingCommit', 'Loading commit...'))}</span></span>`}</div>`;
        } else {
            const files = Array.isArray(commit.files) ? commit.files : [];
            const copy = tr('codeStudio.gitCopyHash', 'Copy hash');
            body = `<div class="cs-git-commit-meta">
                    <div class="cs-git-commit-subject">${esc(commit.subject || '')}</div>${commit.body ? `<pre class="cs-git-commit-body">${esc(commit.body)}</pre>` : ''}
                    <div class="cs-git-commit-facts"><span title="${esc(commit.email || '')}">${csIcon('user', 13)}${esc(commit.author || '')}</span><span title="${esc(gitAbsoluteDate(commit.date))}">${esc(gitRelativeDate(commit.date))}</span>
                        <button type="button" class="cs-btn is-small is-ghost cs-git-hash" data-commit-copy title="${esc(copy)}\n${esc(commit.hash || '')}" aria-label="${esc(copy)}">${esc(short)}${csIcon('copy', 13)}</button></div>
                    ${gitCommitFilesHtml(files, GIT_MODEL.patchNumbers(commit.diff, commit.truncated))}
                </div>
                <div class="cs-diff-content" dir="ltr">${commit.diff ? diffLinesHtml(commit.diff) : `<div class="cs-empty"><div class="cs-empty-hint">${esc(tr('codeStudio.noChanges', 'No changes'))}</div></div>`}${commit.truncated ? `<div class="cs-git-truncated">${esc(tr('codeStudio.gitDiffTruncated', 'The diff is too large and was cut off.'))}</div>` : ''}</div>`;
        }
        host.innerHTML = `<div class="cs-diff-view" data-git-commit-view="${esc(tab.hash)}">${gitPatchHead(short, tab.hash, commit ? gitDiffStatsHtml(gitPatchStats(commit.diff || '')) : '', '')}${body}</div>`;
        wireGitPatchHead(host, tab);
        const copy = host.querySelector('[data-commit-copy]');
        if (copy) copy.addEventListener('click', bind(() => copyTextToClipboard(commit.hash)));
        host.querySelectorAll('[data-commit-jump]').forEach(button => {
            const section = host.querySelector(`[data-diff-file="${button.dataset.commitJump}"]`);
            button.disabled = !section;
            if (section) button.addEventListener('click', () => section.scrollIntoView({ block: 'start', inline: 'nearest' }));
        });
    }

    // Git history list, read-only commit tab and blame gutter of Code Studio. The Source Control
    // panel itself is in git.js; both fragments share the studio IIFE opened by core.js.

    let gitBlameMarkerType = null;
    let gitBlameMarkerBase = null;

    function gitRelativeDate(value) {
        const stamp = Date.parse(value || '');
        if (!Number.isFinite(stamp)) return '';
        const seconds = Math.round((stamp - Date.now()) / 1000);
        const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
        try {
            const format = new Intl.RelativeTimeFormat(window.SYSTEM_LANG || document.documentElement.lang || undefined, { numeric: 'auto' });
            for (const [unit, size] of units) {
                if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
            }
            return format.format(seconds, 'second');
        } catch (_) {
            return new Date(stamp).toLocaleDateString();
        }
    }

    function gitAbsoluteDate(value) {
        const stamp = Date.parse(value || '');
        return Number.isFinite(stamp) ? new Date(stamp).toLocaleString() : String(value || '');
    }

    function gitHistorySectionHtml() {
        const open = state.gitHistoryOpen !== false;
        const showAll = tr('codeStudio.gitHistoryShowAll', 'Show all commits');
        const filter = state.gitHistoryPath
            ? `<div class="cs-git-history-filter"><span title="${esc(state.gitHistoryPath)}">${esc(tr('codeStudio.gitHistoryFor', 'History of {{name}}', { name: baseName(state.gitHistoryPath) }))}</span><button type="button" class="cs-iconbtn is-small" data-git-history-clear title="${esc(showAll)}" aria-label="${esc(showAll)}">${csIcon('close', 12)}</button></div>`
            : '';
        const review = state.gitReview;
        const search = tr('codeStudio.gitSearchHistory', 'Search subject, author or hash');
        const query = review.historyFilter.toLowerCase().trim();
        const entries = (state.gitHistory || []).filter(entry => !query ||
            [entry.message, entry.author, entry.hash].some(value => String(value || '').toLowerCase().includes(query))).map(entry => {
            const hash = String(entry.hash || '');
            const meta = [entry.author || '', gitRelativeDate(entry.date)].filter(Boolean).join(' · ');
            return `<button type="button" class="cs-git-history-entry" data-git-commit-hash="${esc(hash)}" title="${esc(entry.message || '')}">
                    <span class="cs-git-hash">${esc(entry.short || hash.slice(0, 7))}</span>
                    <span class="cs-git-history-subject">${esc(entry.message || '')}</span>
                    <span class="cs-git-history-meta">${esc(meta)}</span>
                </button>`;
        }).join('');
        const empty = review.historyError ? tr('codeStudio.gitReadFailed', 'Unable to load Git data. Refresh to try again.')
            : query ? tr('codeStudio.noResults', 'No results found') : tr('codeStudio.gitNoCommits', 'No commits yet');
        const list = entries || `<div class="cs-git-empty">${esc(empty)}</div>`;
        const more = state.gitHistory.length === review.historyCount && review.historyCount < 100
            ? `<button type="button" class="cs-git-tool" data-git-more>${esc(tr('codeStudio.gitMore', 'Load older commits'))}</button>` : '';
        const input = state.gitHistory.length || query ? `<input class="cs-git-filter" data-git-history-filter type="search" value="${esc(review.historyFilter)}" placeholder="${esc(search)}" aria-label="${esc(search)}">` : '';
        return `<div class="cs-git-section" data-git-section="history">
                <button type="button" class="cs-git-history-toggle cs-section-head" data-git-history-toggle aria-expanded="${open ? 'true' : 'false'}">${csIcon('chevron-down', 12)}<span>${esc(tr('codeStudio.gitHistory', 'History'))}</span></button>
                ${open ? filter + input + `<div class="cs-git-history-list">${list}${more}</div>` : ''}
            </div>`;
    }

    function wireGitHistorySection(panel) {
        wireGitFilter(panel, '[data-git-history-filter]', 'historyFilter');
        panel.querySelector('[data-git-more]')?.addEventListener('click', bind(() => {
            state.gitReview.historyCount = 100;
            refreshGitHistory();
        }));
        const toggle = panel.querySelector('[data-git-history-toggle]');
        if (toggle) toggle.addEventListener('click', bind(() => {
            state.gitHistoryOpen = state.gitHistoryOpen === false;
            renderGitPanel();
            if (state.gitHistoryOpen) refreshGitHistory();
        }));
        const clear = panel.querySelector('[data-git-history-clear]');
        if (clear) clear.addEventListener('click', bind(() => {
            state.gitHistoryPath = '';
            state.gitReview.historyFilter = '';
            renderGitPanel();
            refreshGitHistory();
        }));
        panel.querySelectorAll('[data-git-commit-hash]').forEach(btn => {
            btn.addEventListener('click', bind(() => openGitCommit(btn.dataset.gitCommitHash)));
        });
    }

    async function refreshGitHistory() {
        const target = state;
        if (!isLiveInstance(target) || !gitViewIsVisible(target) || target.gitHistoryOpen === false || target.gitIsRepo !== true) return;
        const request = target.gitHistoryRequest = Symbol();
        try {
            const result = await apiClient.gitLog(target.gitHistoryPath, target.gitReview.historyCount);
            if (!isLiveInstance(target) || target.gitHistoryRequest !== request) return;
            runWithInstance(target, () => {
                state.gitHistory = Array.isArray(result.log) ? result.log : [];
                state.gitReview.historyError = false;
                renderGitPanel();
            });
        } catch (_) {
            if (!isLiveInstance(target) || target.gitHistoryRequest !== request) return;
            runWithInstance(target, () => {
                state.gitHistory = [];
                state.gitReview.historyError = true;
                renderGitPanel();
            });
        }
    }

    // Command "Git: File History": the History list shows the commits of the active file.
    function showGitFileHistory(path) {
        const tab = activeTab();
        if (typeof path !== 'string' && (!tab || isVirtualTab(tab))) return;
        state.gitHistoryPath = typeof path === 'string' ? path : tab.path;
        state.gitReview.historyFilter = '';
        state.gitHistory = [];
        state.gitHistoryOpen = true;
        showView('git');
        renderGitPanel();
        refreshGitHistory();
    }

    async function openGitCommit(hash) {
        const target = state;
        const id = String(hash || '').trim();
        if (!isLiveInstance(target) || !/^[0-9a-fA-F]{4,40}$/.test(id) || /^0+$/.test(id)) return;
        revealGitEditor();
        let tab = target.openTabs.find(item => item.kind === 'commit' && item.hash === id);
        if (!tab) {
            tab = { kind: 'commit', hash: id, short: id.slice(0, 7), path: 'commit ' + id.slice(0, 7), content: '', modified: false, commit: null, loading: true, error: '' };
            target.openTabs.push(tab);
        }
        activateTab(target.openTabs.indexOf(tab));
        if (tab.commit) return;
        tab.loading = true;
        const request = tab.commitRequest = Symbol();
        try {
            const result = await apiClient.gitShow(id);
            if (!isLiveInstance(target) || !target.openTabs.includes(tab) || tab.commitRequest !== request) return;
            runWithInstance(target, () => {
                tab.commit = result;
                tab.loading = false;
                tab.short = result.short || tab.short;
                if (activeTab() === tab) renderEditor();
            });
        } catch (err) {
            if (!isLiveInstance(target) || !target.openTabs.includes(tab) || tab.commitRequest !== request) return;
            runWithInstance(target, () => {
                tab.loading = false;
                tab.error = err.message || String(err);
                if (activeTab() === tab) renderEditor();
            });
        }
    }

    registerEditorKind('commit', {
        title: tab => tr('codeStudio.gitCommitTab', 'Commit {{hash}}', { hash: tab.short || String(tab.hash || '').slice(0, 7) }),
        icon: () => 'commit',
        mount(host, tab) {
            renderGitCommitTab(host, tab);
            return { focus: () => { const view = host.querySelector('.cs-diff-content'); if (view) { view.tabIndex = -1; view.focus({ preventScroll: true }); } } };
        }
    });

    function renderGitCommitTab(editor, tab) {
        const commit = tab.commit;
        const short = commit && commit.short || tab.short || String(tab.hash || '').slice(0, 7);
        let body;
        if (!commit) {
            body = `<div class="cs-diff-content">${esc(tab.loading ? tr('codeStudio.gitLoadingCommit', 'Loading commit...') : tab.error || '')}</div>`;
        } else {
            const files = Array.isArray(commit.files) ? commit.files : [];
            const filesHtml = files.map((file, index) => `<button type="button" class="cs-git-commit-file" data-commit-jump="${index}" title="${esc(file.path || '')}"><span class="cs-git-status ${gitStatusClass(String(file.status || ''))}">${esc(file.status || '')}</span><span class="cs-git-filename">${esc(file.path || '')}</span></button>`).join('');
            body = `<div class="cs-git-commit-meta">
                    <div class="cs-git-commit-subject">${esc(commit.subject || '')}</div>
                    ${commit.body ? `<pre class="cs-git-commit-body">${esc(commit.body)}</pre>` : ''}
                    <div class="cs-git-commit-facts">
                        <button type="button" class="cs-git-hash cs-git-tool" data-commit-copy title="${esc(tr('desktop.copy', 'Copy'))}">${esc(commit.hash || '')}${csIcon('copy', 13)}</button>
                        ${gitDiffStatsHtml(gitPatchStats(commit.diff || ''))}
                        <span>${esc(commit.author || '')}${commit.email ? ' &lt;' + esc(commit.email) + '&gt;' : ''}</span>
                        <span title="${esc(commit.date || '')}">${esc(gitAbsoluteDate(commit.date))}</span>
                    </div>
                    <div class="cs-git-commit-files">
                        <div class="cs-git-commit-files-head">${esc(tr('codeStudio.gitChangedFiles', 'Changed files ({{count}})', { count: files.length }))}</div>
                        ${filesHtml}
                    </div>
                </div>
                <div class="cs-diff-content">${commit.diff ? diffLinesHtml(commit.diff) : esc(tr('codeStudio.noChanges', 'No changes'))}${commit.truncated ? `<div class="cs-git-truncated">${esc(tr('codeStudio.gitDiffTruncated', 'The diff is too large and was cut off.'))}</div>` : ''}</div>`;
        }
        editor.innerHTML = `<div class="cs-diff-view" data-git-commit-view>
            <div class="cs-diff-view-head">
                <span class="cs-diff-view-title">${gitBackButton()}<strong>${esc(short)}</strong><span class="cs-diff-badge">${esc(tr('codeStudio.commit', 'Commit'))} · ${esc(tr('codeStudio.readOnly', 'Read-only'))}</span></span>
                <span class="cs-diff-view-spacer"></span>
                <button type="button" class="cs-iconbtn is-small" data-diff-close title="${esc(tr('desktop.close', 'Close'))}" aria-label="${esc(tr('desktop.close', 'Close'))}">${csIcon('close', 14)}</button>
            </div>
            ${body}
        </div>`;
        editor.querySelector('[data-diff-close]').addEventListener('click', bind(() => closeTab(state.openTabs.indexOf(tab))));
        editor.querySelector('[data-git-back]').addEventListener('click', bind(() => showView('git', { focus: true })));
        editor.querySelector('[data-commit-copy]')?.addEventListener('click', bind(() => copyTextToClipboard(commit.hash)));
        editor.querySelectorAll('[data-commit-jump]').forEach(button => {
            const section = editor.querySelector(`[data-diff-file="${button.dataset.commitJump}"]`);
            button.disabled = !section;
            if (section) button.addEventListener('click', () => section.scrollIntoView({ block: 'start', inline: 'nearest' }));
        });
    }

    function gitBlameUncommitted(entry) {
        return !entry || /^0+$/.test(String(entry.hash || ''));
    }

    // GutterMarker comes from the dynamically imported CodeMirror bundle, so the subclass is built on first use.
    function gitBlameMarkerClass(cm) {
        if (gitBlameMarkerType && gitBlameMarkerBase === cm.GutterMarker) return gitBlameMarkerType;
        gitBlameMarkerBase = cm.GutterMarker;
        gitBlameMarkerType = class GitBlameMarker extends cm.GutterMarker {
            constructor(entry, first) {
                super();
                this.entry = entry;
                this.first = first;
            }

            eq(other) {
                return other.entry === this.entry && other.first === this.first;
            }

            toDOM() {
                const element = document.createElement('div');
                const entry = this.entry;
                element.className = 'cs-blame-entry' + (this.first ? ' first' : '');
                const uncommitted = gitBlameUncommitted(entry);
                if (uncommitted) element.classList.add('uncommitted');
                element.title = uncommitted ? tr('codeStudio.gitNotCommitted', 'Not committed yet') : String(entry.summary || '');
                if (this.first) {
                    element.textContent = uncommitted
                        ? tr('codeStudio.gitNotCommitted', 'Not committed yet')
                        : [entry.author || '', gitRelativeDate(entry.date), entry.short || String(entry.hash || '').slice(0, 7)].filter(Boolean).join(' · ');
                }
                return element;
            }
        };
        return gitBlameMarkerType;
    }

    // Content of the per-view blame compartment: a gutter that shows author, relative date and
    // short hash on the first line of each run of lines from one commit; a click opens the commit.
    function gitBlameExtensions(cm, tab) {
        if (!cm || typeof cm.gutter !== 'function' || typeof cm.GutterMarker !== 'function') return [];
        if (!tab || !tab.blameOn || !Array.isArray(tab.blameLines)) return [];
        const Marker = gitBlameMarkerClass(cm);
        const byLine = [];
        tab.blameLines.forEach(entry => {
            if (entry && entry.line > 0) byLine[entry.line] = entry;
        });
        const markers = [];
        const markerAt = number => {
            const entry = byLine[number];
            if (!entry) return null;
            if (!markers[number]) {
                const previous = byLine[number - 1];
                markers[number] = new Marker(entry, !previous || previous.hash !== entry.hash);
            }
            return markers[number];
        };
        const instance = state;
        return [cm.gutter({
            class: 'cs-blame-gutter',
            lineMarker: (view, line) => markerAt(view.state.doc.lineAt(line.from).number),
            lineMarkerChange: update => update.docChanged,
            domEventHandlers: {
                click: bindInstance(instance, (view, line) => {
                    const entry = byLine[view.state.doc.lineAt(line.from).number];
                    if (!entry || gitBlameUncommitted(entry)) return false;
                    openGitCommit(entry.hash);
                    return true;
                })
            }
        })];
    }

    function applyGitBlame(tab) {
        const cm = state.cmModule;
        if (!cm || !tab) return;
        (tab.views || []).forEach(view => {
            if (!view || !view.csBlame) return;
            try { view.dispatch({ effects: view.csBlame.reconfigure(gitBlameExtensions(cm, tab)) }); } catch (_) {}
        });
    }

    // Command "Git: Toggle Blame" for the active editor.
    function toggleGitBlame() {
        const tab = activeTab();
        if (!tab || isVirtualTab(tab)) return undefined;
        tab.blameOn = !tab.blameOn;
        // A modified buffer no longer matches the blamed lines: the gutter stays empty until the post-save refresh.
        if (tab.blameOn) return tab.modified ? undefined : refreshGitBlame(tab);
        tab.blameRequest = null;
        tab.blameLines = null;
        applyGitBlame(tab);
        return undefined;
    }

    async function refreshGitBlame(tab) {
        const target = state;
        if (!isLiveInstance(target) || !tab || !tab.blameOn || isVirtualTab(tab)) return;
        const path = tab.path;
        const request = tab.blameRequest = Symbol();
        try {
            const result = await apiClient.gitBlame(path);
            if (!isLiveInstance(target) || !target.openTabs.includes(tab) || tab.blameRequest !== request || tab.path !== path || !tab.blameOn) return;
            runWithInstance(target, () => {
                tab.blameLines = Array.isArray(result.lines) ? result.lines : [];
                applyGitBlame(tab);
            });
        } catch (err) {
            if (!isLiveInstance(target) || tab.blameRequest !== request) return;
            runWithInstance(target, () => {
                tab.blameOn = false;
                tab.blameLines = null;
                applyGitBlame(tab);
                showGitError(err);
            });
        }
    }

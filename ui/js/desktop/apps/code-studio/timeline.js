    // The timeline below the tree: the versions of the file in front, whatever made them. The commits come from Git, everything
    // that was saved, by a person or by Aura, from the local history (timeline-versions.js). Where that keeps none, the section
    // says why, and shows what this window has seen. Nothing is read while the section is folded.

    const TIMELINE_MODEL = window.CodeStudioTimelineModel;
    const TIMELINE_PAGE = 30;
    const TIMELINE_MOST = 200;
    const TIMELINE_CLOCK_MS = 30000;

    // What the window knows about the files of its workspace.
    function fileTimeline() {
        const { workspaceId } = state;
        if (!state.timelineStore || state.timelineStore.workspaceId !== workspaceId) {
            state.timelineStore = { workspaceId, saves: new Map(), versions: newVersionList(), git: { key: '', commits: [], next: 0, more: false, loading: false, error: '' } };
        }
        return state.timelineStore;
    }

    function noteTimeline(path, kind, text = '') {
        const { saves } = fileTimeline();
        saves.set(path, TIMELINE_MODEL.addSave(saves.get(path) || [], { time: Date.now(), kind, text }));
        versionsChanged(path);
    }

    // The file of the tab in front: its text, its view, the page beside it or two of its versions.
    function timelinePath() {
        const tab = activeTab();
        const path = tab && (isSourceTab(tab) || isBesideTab(tab) || tab.kind === 'diff') ? String(tab.path || '') : '';
        return path.startsWith(WORKSPACE_ROOT + '/') ? path : '';
    }

    function showTimeline() {
        setSectionOpen('timeline', true);
        showView('files');
        renderTimeline();
        const { list } = state.timeline;
        if (list.active) list.focus();
        else filesSection('timeline').querySelector('[data-section]').focus();
    }

    function moveTimeline(from, to) {
        const store = fileTimeline();
        store.saves = TIMELINE_MODEL.movedSaves(store.saves, from, to);
    }

    on('file-save', ({ path }) => noteTimeline(path, 'save'));
    on('agent-turn', ({ phase, message }) => { state.timelineTask = phase === 'start' ? TIMELINE_MODEL.shortTask(message) : ''; });
    on('git-status', () => renderTimeline());

    // Aura has written the file. When this window has asked for it, the row says what for.
    function noteAuraChange(path) {
        noteTimeline(path, 'aura', state.timelineTask || '');
    }

    /* ---- Reading ---- */

    // What the commits are read for, '' for a file that has none: outside of Git, new, or before the first commit.
    function timelineKey(path) {
        const change = state.gitReview.files.get(path);
        const head = state.gitLog[0] && state.gitLog[0].hash;
        if (state.gitIsRepo !== true || !head || (change && ['untracked', 'added'].includes(gitTreeKind(change).kind))) return '';
        return JSON.stringify([path, state.gitRepository, head]);
    }

    async function readTimeline(path, key, skip = 0) {
        const target = state;
        const { git } = fileTimeline();
        const ask = requestsOf(target);
        const repository = gitRepositoryFor(path);
        // The same file after a commit: the rows stay until the new ones are there.
        const same = git.path === path;
        Object.assign(git, { key, path, loading: true, error: '' }, !same && { commits: [], more: false });
        renderTimeline();
        let answer = null;
        let failure = null;
        try {
            const file = path.slice(GIT_MODEL.workspacePath(repository, '').length + 1);
            answer = await ask(() => gitApi('/api/code-studio/git/graph', { limit: TIMELINE_PAGE, skip, scope: 'head', path: file }, undefined, repository));
        } catch (err) {
            if (err.code === 'workspace_changed') return;
            if (GIT_MODEL.errorCode(err) !== 'git_graph_end') failure = err;
        }
        if (git.key !== key || !ask.here()) return;
        runWithInstance(target, () => {
            const error = failure ? errorText(failure) : '';
            const commits = answer && answer.commits || [];
            const known = new Set(skip ? git.commits.map(commit => commit.hash) : []);
            Object.assign(git, {
                loading: false, error, next: answer && answer.next_skip || 0, more: !!answer && !!answer.more && git.commits.length < TIMELINE_MOST,
                commits: error ? git.commits : [...(skip ? git.commits : []), ...commits.filter(commit => !known.has(commit.hash))]
            });
            renderTimeline();
        });
    }

    /* ---- Drawing ---- */

    function mountTimeline(section) {
        const scroller = section.querySelector('[data-section-body]');
        scroller.classList.add('cs-timeline');
        scroller.innerHTML = `<div class="cs-timeline-rows" role="list" aria-label="${esc(tr('codeStudio.timeline', 'Timeline'))}"></div>
            <div class="cs-files-note" role="status" hidden><span></span><button type="button" class="cs-btn is-small"></button></div>`;
        scroller.querySelector('.cs-files-note button').addEventListener('click', bind(() => {
            const { git, versions } = fileTimeline();
            if (versions.list && !versions.enabled && !git.error) {
                showSetting('localHistory');
                return;
            }
            if (git.error) git.key = '';
            versionsChanged();
        }));
        const list = createRowList(scroller.firstElementChild, {
            scroller,
            create() {
                const row = document.createElement('div');
                row.className = 'cs-timeline-item cs-row';
                row.setAttribute('role', 'listitem');
                row.innerHTML = '<span class="cs-timeline-dot" aria-hidden="true"></span><span class="cs-row-label"></span><span class="cs-row-end"></span>';
                const back = studioButton('cs-iconbtn is-small', () => {
                    const item = list.items.find(entry => entry.key === row.dataset.key);
                    if (item && item.version) restoreFileVersion(timelinePath(), item.version);
                });
                back.dataset.restore = '';
                back.title = tr('codeStudio.historyRestore', 'Restore this version');
                back.setAttribute('aria-label', back.title);
                back.innerHTML = csIcon('file-restore', 13);
                row.append(back);
                return row;
            },
            update: drawTimelineRow,
            activate: openTimelineRow,
            menu: (event, item) => {
                if (item.commit) openMenu(event, gitTimelineItems(item.commit, fileTimeline().git.path));
                else if (item.version || item.menu) openMenu(event, [...(item.menu ? [...item.menu(), { type: 'separator' }] : []), ...(item.version ? versionMenuItems(timelinePath(), item) : [])]);
            },
            key: (event, item) => event.key === ' ' && (openTimelineRow(item), true),
            leave: direction => leaveFilesSection(section, direction),
            end: bind(() => {
                const { git } = fileTimeline();
                if (git.more && !git.loading && git.path === timelinePath()) readTimeline(git.path, git.key, git.next);
            })
        });
        state.timeline = { list, scroller, path: '' };
        const clock = setInterval(bind(() => { if (sectionIsOpen('timeline') && viewIsVisible('files') && !document.hidden) list.refresh(); }), TIMELINE_CLOCK_MS);
        wireFilesSection(section, 'timeline', renderTimeline);
        return () => {
            clearInterval(clock);
            list.dispose();
            state.timeline = null;
        };
    }

    function timelineText({ kind, text, count, time }) {
        switch (kind) {
            case 'commit': return text;
            case 'aura': return text ? tr('codeStudio.timelineAura', 'Aura: {{task}}', { task: text }) : tr('codeStudio.timelineAuraWrote', 'Changed by Aura');
            case 'baseline': return tr('codeStudio.timelineBaseline', 'Before the first change');
            case 'restore': return Number.isFinite(Date.parse(text)) ? tr('codeStudio.timelineRestored', 'Restored: {{time}}', { time: gitAbsoluteDate(text) }) : tr('codeStudio.timelineRestoredPlain', 'Restored');
            case 'checkpoint': return tr('codeStudio.timelineCheckpoint', 'Changes by Aura undone');
            default: return count > 1 ? tr('codeStudio.timelineSaves', 'Saved, {{count}} times', { count: formatNumber(count) }) : tr('codeStudio.saved', 'Saved');
        }
    }

    function drawTimelineRow(row, item) {
        const { kind, commit, version, time, now } = item;
        row.dataset.kind = kind;
        const text = timelineText(item);
        const date = new Date(time).toISOString();
        setText(row.querySelector('.cs-row-label'), text);
        setText(row.querySelector('.cs-row-end'), gitRelativeDate(date, { numeric: 'auto', style: 'short' }));
        setAttribute(row, 'title', [text, commit && commit.author, version && formatBytes(version.size), gitAbsoluteDate(date), now && tr('codeStudio.historyIsNow', 'The file is this version.')].filter(Boolean).join('\n'));
        row.classList.toggle('is-still', !commit && !version && !item.open);
        row.classList.toggle('is-now', !!now);
        setAttribute(row, 'aria-current', now ? 'true' : null);
        row.lastElementChild.hidden = !version || !!now || !canWrite();
        row.classList.toggle('can-restore', !row.lastElementChild.hidden);
    }

    function openTimelineRow(item) {
        const path = timelinePath();
        if (item.open) item.open();
        else if (item.version) openTimelineVersion(path, item);
        if (!item.commit) return;
        const { commit, before } = item;
        const repository = gitRepositoryFor(path);
        const file = commit.path || path.slice(GIT_MODEL.workspacePath(repository, '').length + 1);
        // A commit of a repository that is not the one of the panel opens with all its changes, that needs no list beside it.
        if (repository !== state.gitRepository) openGitCommit(commit.hash, { path: file, preview: true, repository });
        else openGitCommitFile(commit, { path: file, old_path: before && before.path || file }, { preview: true });
    }

    function renderTimeline() {
        const section = filesSection('timeline');
        const { timeline } = state;
        if (!section || !timeline) return;
        const path = timelinePath();
        const { saves, git, versions } = fileTimeline();
        section.hidden = !path;
        if (section.hidden || !drawFilesSection(section, 'timeline')) return;
        if (versions.path !== path || versions.stale) readFileVersions(path);
        const key = timelineKey(path);
        if (key && git.key !== key) {
            readTimeline(path, key);
            return;
        }
        if (timeline.path !== path) timeline.scroller.scrollTop = 0;
        timeline.path = path;
        const kept = !!versions.list && versions.enabled && !versions.skipped;
        const tab = textTabOf(path);
        const rows = TIMELINE_MODEL.timelineRows(saves.get(path) || [], key ? git.commits : [], kept || (versions.list && versions.list.length) ? versions.list : null, tab && tab.sha, checkpointRows(path));
        timeline.list.set(rows);
        const waiting = versions.loading && !versions.list || (key && git.loading);
        const failed = [versions.error && tr('codeStudio.timelineVersionsFailed', 'The saved versions could not be read. {{error}}', { error: versions.error }),
            key && git.error && tr('codeStudio.timelineFailed', 'The commits could not be read. {{error}}', { error: git.error })].filter(Boolean).join(' ');
        const why = !versions.list || kept ? '' : keptReasonText(versions.enabled ? versions.skipped : 'off');
        const text = failed || why || (rows.length ? '' : waiting ? tr('codeStudio.timelineReading', 'Reading the versions\u2026') : tr('codeStudio.timelineEmpty', 'From now on, every save is kept here.'));
        const note = timeline.scroller.querySelector('.cs-files-note');
        const button = note.lastElementChild;
        note.hidden = !text;
        setText(note.firstElementChild, text);
        button.hidden = !failed && versions.enabled;
        setText(button, failed ? tr('codeStudio.previewRetry', 'Try again') : tr('desktop.app_settings', 'Settings'));
    }

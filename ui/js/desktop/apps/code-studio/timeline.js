    // The timeline below the tree: the commits of the active file, what was saved in this window and what Aura has written. It
    // is not there for a file without any of them. Commits are only read while the section is open.

    const TIMELINE_MODEL = window.CodeStudioTimelineModel;
    const TIMELINE_PAGE = 30;
    const TIMELINE_MOST = 200;
    const TIMELINE_CLOCK_MS = 30000;

    // What the window knows about the files of its workspace.
    function fileTimeline() {
        const { workspaceId } = state;
        if (!state.timelineStore || state.timelineStore.workspaceId !== workspaceId) {
            state.timelineStore = { workspaceId, saves: new Map(), git: { key: '', commits: [], next: 0, more: false, loading: false, error: '' } };
        }
        return state.timelineStore;
    }

    function noteTimeline(path, kind, text = '') {
        const { saves } = fileTimeline();
        saves.set(path, TIMELINE_MODEL.addSave(saves.get(path) || [], { time: Date.now(), kind, text }));
        const tab = activeTab();
        if (isSourceTab(tab) && tab.path === path) renderTimeline();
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
            const error = failure ? fileErrorText(failure) : '';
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
            <div class="cs-files-note" role="status" hidden><span></span><button type="button" class="cs-btn is-small">${esc(tr('codeStudio.previewRetry', 'Try again'))}</button></div>`;
        scroller.querySelector('.cs-files-note button').addEventListener('click', bind(() => {
            fileTimeline().git.key = '';
            renderTimeline();
        }));
        const list = createRowList(scroller.firstElementChild, {
            scroller,
            create() {
                const row = document.createElement('div');
                row.className = 'cs-timeline-item cs-row';
                row.setAttribute('role', 'listitem');
                row.innerHTML = '<span class="cs-timeline-dot" aria-hidden="true"></span><span class="cs-row-label"></span><span class="cs-row-end"></span>';
                return row;
            },
            update: drawTimelineRow,
            activate: openTimelineRow,
            menu: (event, { commit }) => { if (commit) openMenu(event, gitTimelineItems(commit, fileTimeline().git.path)); },
            key: (event, item) => event.key === ' ' && (openTimelineRow(item), true),
            leave: direction => leaveFilesSection(section, direction),
            end: bind(() => {
                const { git } = fileTimeline();
                const tab = activeTab();
                if (git.more && !git.loading && isSourceTab(tab) && git.path === tab.path) readTimeline(git.path, git.key, git.next);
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

    function drawTimelineRow(row, item) {
        const { kind, commit, count, time } = item;
        row.dataset.kind = kind;
        const text = kind === 'commit' ? item.text : kind === 'aura' ? (item.text ? tr('codeStudio.timelineAura', 'Aura: {{task}}', { task: item.text }) : tr('codeStudio.timelineAuraWrote', 'Changed by Aura'))
            : count > 1 ? tr('codeStudio.timelineSaves', 'Saved, {{count}} times', { count: formatNumber(count) }) : tr('codeStudio.saved', 'Saved');
        const date = new Date(time).toISOString();
        setText(row.querySelector('.cs-row-label'), text);
        setText(row.querySelector('.cs-row-end'), gitRelativeDate(date));
        setAttribute(row, 'title', [text, commit && commit.author, gitAbsoluteDate(date)].filter(Boolean).join('\n'));
        row.classList.toggle('is-still', kind !== 'commit');
    }

    function openTimelineRow({ commit }) {
        if (!commit) return;
        const { path } = fileTimeline().git;
        openGitCommit(commit.hash, { path: commit.path || path, preview: true, repository: gitRepositoryFor(path) });
    }

    function renderTimeline() {
        const section = filesSection('timeline');
        const { timeline } = state;
        if (!section || !timeline) return;
        const tab = activeTab();
        const path = isSourceTab(tab) ? tab.path : '';
        const { saves, git } = fileTimeline();
        const own = path && saves.get(path) || [];
        const key = path ? timelineKey(path) : '';
        const read = !!key && git.key === key;
        // Tracked, but no commit has it: the only thing that is known after reading.
        section.hidden = !own.length && (!key || (read && !git.loading && !git.error && !git.commits.length));
        if (section.hidden || !drawFilesSection(section, 'timeline')) return;
        if (key && !read) {
            readTimeline(path, key);
            return;
        }
        if (timeline.path !== path) timeline.scroller.scrollTop = 0;
        timeline.path = path;
        const rows = TIMELINE_MODEL.timelineRows(own, key ? git.commits : []);
        timeline.list.set(rows);
        const note = timeline.scroller.querySelector('.cs-files-note');
        const text = !key ? '' : git.error ? tr('codeStudio.timelineFailed', 'The commits could not be read. {{error}}', { error: git.error })
            : git.loading && !rows.length ? tr('codeStudio.timelineLoading', 'Reading the commits...') : '';
        note.hidden = !text;
        setText(note.firstElementChild, text);
        note.lastElementChild.hidden = !git.error;
    }

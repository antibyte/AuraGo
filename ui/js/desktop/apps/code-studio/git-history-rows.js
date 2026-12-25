    // One row of the history: the piece of the graph, the labels, the subject, who and when. And what can be done with a commit.

    const GIT_HISTORY_NARROW = 620;   // pixels; below it a row only has the graph, the subject and the date, as in the style sheet
    const GIT_GRAPH_GAP = 14;         // pixels from the graph to the text
    const GIT_GRAPH_REST = 400;       // milliseconds without scrolling before the graph gives room back
    const gitDateFormats = new Map(); // building one takes longer than drawing a row

    /* ---- The size of the graph ---- */

    // height of a row, pitch of the lanes, first: the middle of the left one, limit: so many are drawn, labels: so many of them.
    // Returns whether something is different from before.
    function measureGitGraph() {
        const host = viewHost('git-history');
        if (!host || !host.clientWidth) return false;
        const row = host.querySelector('[data-git-history] > [data-row]');
        const narrow = host.clientWidth < GIT_HISTORY_NARROW;
        const look = {
            height: row ? row.offsetHeight : parseFloat(getComputedStyle(host).getPropertyValue('--cs-row')) + 4 || 28,
            pitch: narrow ? 12 : 16, first: narrow ? 8 : 10, limit: narrow ? 4 : 12, labels: narrow ? 1 : 3, lanes: editorSettings().gitGraph !== false
        };
        const changed = JSON.stringify(look) !== JSON.stringify(state.gitGraphLook);
        if (!changed) return false;
        state.gitGraphLook = look;
        state.gitGraphLanes = 0;
        return true;
    }

    // The column is as wide as the rows in sight need. It grows at once, but gives room back only when scrolling has come to
    // rest, so the subjects do not dance.
    function fitGitGraph() {
        const look = state.gitGraphLook;
        const { history } = state.gitReview;
        const scroller = shellPart('[data-git-history-scroll]');
        if (!look || !scroller) return;
        const from = Math.floor(scroller.scrollTop / look.height);
        const to = Math.ceil((scroller.scrollTop + scroller.clientHeight) / look.height);
        let lanes = 0;
        if (look.lanes && history.pages && !gitHistoryIsPlain(history.filter)) {
            const above = gitPendingShown() ? 1 : 0;
            lanes = above;
            for (let index = Math.max(0, from - above); index < to - above; index++) {
                const entry = history.pages.at(index);
                if (entry && entry.row) lanes = Math.max(lanes, entry.row.width, gitPendingLane(index));
            }
            lanes = Math.min(lanes, look.limit + 1);
        }
        clearTimeout(state.gitGraphTimer);
        if (lanes === state.gitGraphLanes) return;
        const target = state;
        if (lanes > (target.gitGraphLanes || 0)) setGitGraphLanes(lanes);
        else target.gitGraphTimer = setTimeout(bindInstance(target, () => setGitGraphLanes(lanes)), GIT_GRAPH_REST);
    }

    function setGitGraphLanes(lanes) {
        state.gitGraphLanes = lanes;
        const rows = shellPart('[data-git-history]');
        if (!rows) return;
        shellPart('[data-git-graph]').style.width = gitGraphWidth() + 'px';
        Array.from(rows.children).forEach(indentGitRow);
    }

    function gitGraphWidth() {
        const { gitGraphLook: look, gitGraphLanes: lanes } = state;
        return look && lanes ? look.first + (lanes - 1) * look.pitch + 12 : 0;
    }

    // On every row and not as a variable of the list: that would restyle all that is in the rows as well.
    function indentGitRow(row) {
        const width = gitGraphWidth();
        row.style.paddingLeft = width ? width + GIT_GRAPH_GAP + 'px' : '';
    }

    // How many lanes the line from the open changes needs in this row.
    function gitPendingLane(index) {
        const { line } = state.gitReview.history;
        return line && gitPendingShown() && index <= line.end ? line.lane + 1 : 0;
    }

    /* ---- Drawing ---- */

    function createGitCommitRow() {
        const row = document.createElement('div');
        row.className = 'cs-row cs-git-commit-line';
        row.setAttribute('role', 'row');
        row.innerHTML = '<span class="cs-git-subject" role="gridcell"><span class="cs-git-refs"></span><span class="cs-git-subject-text" dir="auto"></span></span>'
            + '<span class="cs-git-author" role="gridcell" dir="auto"></span><span class="cs-git-date" role="gridcell"></span><span class="cs-git-hash" role="gridcell"></span>';
        [row.csRefs, row.csSubject] = row.firstChild.children;
        [, row.csAuthor, row.csDate, row.csHash] = row.children;
        return row;
    }

    // The same element shows one commit after the other while the list is scrolled, so everything is set for every kind of row.
    function updateGitCommitRow(row, item) {
        const { history } = state.gitReview;
        const { commit, pending, waiting } = item;
        const { hash = '', subject = '', author = '', date = '', refs } = commit || {};
        row.csItem = item;
        indentGitRow(row);
        row.classList.toggle('is-active', !!hash && ((history.detailsOpen && history.selected === hash) || gitRowIsOpen(tab => tab.kind === 'commit' && tab.hash === hash)));
        row.classList.toggle('is-pending', !!pending);
        setAttribute(row, 'data-git-commit-hash', hash || null);
        setAttribute(row, 'data-git-waiting', waiting ? '' : null);
        setAttribute(row, 'aria-current', hash && hash === history.head ? 'true' : null);
        setAttribute(row, 'aria-label', waiting ? tr('codeStudio.gitHistoryReading', 'Reading the commits…') : null);
        if (row.title) row.title = gitCommitRowTitle(item);
        drawGitHtml(row.csRefs, gitLabelsHtml(refs, item.row ? item.row.color : '', state.gitGraphLook ? state.gitGraphLook.labels : 3));
        row.csSubject.classList.toggle('cs-skeleton', !!waiting);
        drawGitText(row.csSubject, pending ? gitPendingText() : subject, history.filter.query);
        drawGitText(row.csAuthor, author, history.filter.author);
        setText(row.csDate, date && gitListDate(date));
        setText(row.csHash, hash.slice(0, 7));
    }

    function gitPendingText() {
        const { operation } = state.gitReview;
        const count = state.gitChanges.length;
        if (operation) return gitOperationTexts(operation).waits;
        return count === 1 ? tr('codeStudio.gitPendingOne', '1 file changed, not committed') : tr('codeStudio.gitPendingMany', '{{count}} files changed, not committed', { count: formatNumber(count) });
    }

    function gitCommitRowTitle({ commit, pending }) {
        if (pending) return `${gitPendingText()}\n${tr('codeStudio.gitPendingHint', 'Opens source control')}`;
        if (!commit) return '';
        const { hash, subject, author, date } = commit;
        return `${subject}\n${author}, ${gitAbsoluteDate(date)}${hash === state.gitReview.history.head ? '\n' + tr('codeStudio.gitCurrentCommit', 'The current commit') : ''}`;
    }

    // Only the row below the pointer has a tooltip: the desktop looks at every element again whose title changes.
    function wireGitCommitTitles(rows) {
        let named = null;
        rows.addEventListener('pointerover', bind(event => {
            const row = event.target.closest('[data-row]');
            if (row === named) return;
            if (named) named.removeAttribute('title');
            named = row;
            if (row && row.csItem) row.title = gitCommitRowTitle(row.csItem);
        }));
    }

    function drawGitText(host, text, wanted) {
        if (wanted) drawGitHtml(host, gitMarkedHtml(text, wanted));
        else {
            host.csHtml = null;
            setText(host, text);
        }
    }

    function drawGitHtml(host, html) {
        if (host.csHtml === html) return;
        host.csHtml = html;
        host.innerHTML = html;
    }

    // The graph is one drawing behind the texts of all rows that exist now: a path for each colour, the commits on top.
    function gitGraphMarkup() {
        const colors = [7, 6, 5, 4, 3, 2, 1, 0]; // the lane on the left is drawn last
        const paths = kind => colors.map(color => `<path class="${kind}" data-lane="${color}"/>`).join('');
        return `<svg class="cs-git-graph" data-git-graph aria-hidden="true">${paths('is-line')}<path class="is-pending"/>${paths('is-commit')}<path class="is-current"/></svg>`;
    }

    function drawGitGraph(from, to) {
        const svg = shellPart('[data-git-graph]');
        const look = state.gitGraphLook;
        const { history } = state.gitReview;
        const { pages } = history;
        if (!svg) return;
        const shown = !!look && look.lanes && !!pages && !gitHistoryIsPlain(history.filter) && to > from;
        svg.style.display = shown ? '' : 'none';
        if (!shown) return;
        const { height, pitch, first, limit } = look;
        const above = gitPendingShown() ? 1 : 0;
        const drawing = GIT_GRAPH.graphPaths({
            from, to, above, limit, height, line: above ? history.line : null, head: history.head, x: lane => first + lane * pitch,
            at: index => { const entry = pages.at(index); return entry && entry.row; }
        });
        svg.style.top = from * height + 'px';
        svg.style.height = (to - from) * height + 'px';
        const put = (path, d) => setAttribute(path, 'd', d || null);
        svg.querySelectorAll('.is-line').forEach(path => put(path, drawing.lines[path.dataset.lane]));
        svg.querySelectorAll('.is-commit').forEach(path => put(path, drawing.dots[path.dataset.lane]));
        ['pending', 'current'].forEach(kind => {
            const path = svg.querySelector('.is-' + kind);
            setAttribute(path, 'data-lane', String(drawing[kind].color));
            put(path, drawing[kind].d);
        });
    }

    function gitRemoteNames() {
        const { tracking } = state.gitReview;
        return tracking && tracking.remotes || [];
    }

    // The labels of a commit as chips in the colour of its lane, or without one ('') in a list without lanes. The rest of them is a number that names them in its tooltip.
    function gitLabelsHtml(refs, color, most) {
        if (!refs || !refs.length) return '';
        const labels = GIT_GRAPH.refLabels(refs, gitRemoteNames());
        const chips = labels.slice(0, most).map(label => {
            const { kind, name, current, remotes } = label;
            const icon = kind === 'tag' ? csIcon('tag', 11) : kind === 'remote' ? csIcon('remote', 11) : '';
            return `<span class="cs-git-ref" data-git-ref="${kind}" data-lane="${color}"${current ? ' data-git-current' : ''} title="${esc(gitLabelText(label))}">${icon}<span dir="auto">${esc(name)}</span>${remotes.length ? csIcon('remote', 11) : ''}</span>`;
        });
        const rest = labels.slice(most);
        if (rest.length) chips.push(`<span class="cs-git-ref is-rest" title="${esc(rest.map(gitLabelText).join('\n'))}"><span>+${rest.length}</span></span>`);
        return chips.join('');
    }

    function gitLabelText({ kind, name, current, remotes }) {
        if (kind === 'head') return tr('codeStudio.gitDetachedNote', 'No branch is checked out');
        if (kind === 'tag') return tr('codeStudio.gitLabelTag', 'Tag {{name}}', { name });
        if (kind === 'remote') return tr('codeStudio.gitLabelRemote', '{{name}} on the server', { name });
        const text = current ? tr('codeStudio.gitLabelCurrent', 'Current branch {{name}}', { name }) : tr('codeStudio.gitLabelBranch', 'Branch {{name}}', { name });
        return remotes.length ? `${text}, ${tr('codeStudio.gitLabelAlso', 'also on {{remotes}}', { remotes: remotes.join(', ') })}` : text;
    }

    // The text with every place marked that the filter looks for. Text of commits is never markup.
    function gitMarkedHtml(text, wanted) {
        const low = text.toLowerCase();
        const find = wanted.toLowerCase();
        // A few letters are longer in lower case. Then the places would not fit.
        if (!find || low.length !== text.length) return esc(text);
        let html = '';
        let from = 0;
        for (let at = low.indexOf(find); at >= 0; at = low.indexOf(find, from)) {
            html += `${esc(text.slice(from, at))}<mark>${esc(text.slice(at, at + find.length))}</mark>`;
            from = at + find.length;
        }
        return html + esc(text.slice(from));
    }

    /* ---- What can be done with a commit ---- */

    function gitPendingMenu() {
        return [
            { label: tr('codeStudio.gitOpenPanel', 'Open source control'), icon: 'git', run: () => showView('git', { focus: true }) },
            ...gitMenu(['git-stash'])
        ];
    }

    // For several chosen commits: the context menu and the button in the head of the dock.
    function gitManyCommitsMenu() {
        const commits = gitChosenCommits();
        return [
            ...gitRepeatItems(commits),
            { type: 'separator' },
            { label: tr('codeStudio.gitCopyHashes', 'Copy hashes'), icon: 'hash', run: () => copyTextToClipboard(commits.map(commit => commit.hash).join('\n')) },
            { label: tr('codeStudio.gitChooseNone', 'Choose none'), icon: 'close', run: () => { state.gitHistoryList.clearSelection(); focusGitHistory(); } }
        ];
    }

    function gitRepeatItems(commits) {
        const reason = gitBlockedReason() || gitStartReason();
        const locked = { disabled: !!reason, reason };
        const head = state.gitLog[0] && state.gitLog[0].hash;
        const many = commits.length > 1;
        const count = formatNumber(commits.length);
        return [
            // What was done last would only be done twice.
            (many || commits[0].hash !== head) && {
                label: many ? tr('codeStudio.gitPickMany', 'Cherry-pick {{count}} commits…', { count }) : tr('codeStudio.gitPickOne', 'Cherry-pick this commit…'), icon: 'cherry-pick', ...locked, run: () => repeatGitCommits('cherry-pick', commits)
            },
            { label: many ? tr('codeStudio.gitRevertMany', 'Revert {{count}} commits…', { count }) : tr('codeStudio.gitRevertOne', 'Revert this commit…'), icon: 'revert', ...locked, run: () => repeatGitCommits('revert', commits) }
        ].filter(Boolean);
    }

    // The branch of a commit when it has one, else the commit itself. A tag can have the name of a branch, so it is only shown.
    function gitJoinCommitItems(commit, labels) {
        const reason = gitBlockedReason() || gitStartReason();
        const here = gitHereName();
        const label = labels.find(({ kind, current }) => kind === 'branch' && !current) || labels.find(({ kind }) => kind === 'remote');
        const name = label ? label.name : commit.hash.slice(0, 7);
        const item = (kind, text) => ({ label: text, icon: kind, disabled: !!reason, reason, run: () => joinGitBranch(kind, label ? name : commit.hash, { name, hash: commit.hash }) });
        return [
            item('merge', tr('codeStudio.gitMergeThis', 'Merge {{name}} into {{branch}}…', { name, branch: here })), item('rebase', tr('codeStudio.gitRebaseThis', 'Rebase {{branch}} onto {{name}}…', { name, branch: here }))
        ];
    }

    // Also behind the button "more" of the details.
    function gitCommitMenu(commit, { details = false } = {}) {
        const reason = gitBlockedReason();
        const locked = { disabled: !!reason, reason };
        const { hash } = commit;
        const labels = GIT_GRAPH.refLabels(commit.refs, gitRemoteNames());
        const tags = labels.filter(label => label.kind === 'tag').map(label => label.name);
        const current = !!state.gitLog[0] && state.gitLog[0].hash === hash;
        const mine = editorSettings().gitCommitOpen === 'tab';
        return [
            !details && !mine && { label: tr('codeStudio.gitShowDetails', 'Show details'), icon: 'info', run: () => selectGitCommit(hash) },
            { label: tr('codeStudio.gitCommitAsTab', 'All changes in a tab'), icon: 'diff', run: () => openGitCommit(hash) },
            { type: 'separator' },
            ...labels.filter(label => label.kind === 'branch' && !label.current).slice(0, 6).map(({ name }) => ({
                label: tr('codeStudio.gitSwitchTo', 'Switch to {{name}}', { name }), icon: 'branch-switch', ...locked, run: () => changeGitBranch(name, 'switch')
            })),
            !current && { label: tr('codeStudio.gitCheckout', 'Check out this commit'), icon: 'check', ...locked, run: () => checkoutGitCommit(commit) },
            { label: tr('codeStudio.gitBranchHere', 'Create a branch here…'), icon: 'branch-new', ...locked, run: () => createGitBranch(hash) },
            { label: tr('codeStudio.gitTagHere', 'Create a tag here…'), icon: 'tag', ...locked, run: () => createGitTag(commit) },
            ...tags.slice(0, 6).map(name => ({ label: tr('codeStudio.gitLabelTag', 'Tag {{name}}', { name }), icon: 'tag', items: gitTagItems(name) })),
            { type: 'separator' },
            ...gitRepeatItems([commit]),
            ...(current ? gitMenu(['git-amend', 'git-undo-commit']) : gitJoinCommitItems(commit, labels)),
            !details && gitChooseItem(hash),
            { type: 'separator' },
            { label: tr('codeStudio.gitCopyHash', 'Copy hash'), icon: 'hash', run: () => copyTextToClipboard(hash) },
            { label: tr('codeStudio.gitCopySubject', 'Copy message'), icon: 'copy', run: () => copyTextToClipboard(commit.body ? `${commit.subject}\n\n${commit.body}` : commit.subject) },
            { type: 'separator' },
            { label: tr('codeStudio.gitOnlyAuthor', 'Only commits by {{name}}', { name: commit.author }), icon: 'user', run: () => setGitHistoryFilter({ author: commit.author }) }
        ].filter(Boolean);
    }

    // The other way to choose several: one after the other, without Ctrl or Shift.
    function gitChooseItem(hash) {
        const list = state.gitHistoryList;
        const at = list ? list.items.indexOf(hash) : -1;
        if (at < 0) return null;
        const item = list.items.at(at);
        return list.isChosen(item) ? { label: tr('codeStudio.gitUnchoose', 'Take out of the selection'), icon: 'close', run: () => list.toggle(item) }
            : { label: tr('codeStudio.gitChoose', 'Add to the selection'), icon: 'check', run: () => list.toggle(item) };
    }

    // An older version of all files. No branch is checked out then, and the way back is offered at once.
    async function checkoutGitCommit(commit) {
        const again = () => checkoutGitCommit(commit);
        if (gitBlockedReason() || gitNeedsSave(null, again)) return false;
        const target = state;
        const review = target.gitReview;
        const { root, branch: from, commit: head } = gitPlace();
        let before = null;
        const done = await gitMutation(tr('codeStudio.gitSwitching', 'Switching'), async () => { before = await apiClient.gitCheckout(commit.hash); }, null, {
            files: true, again, landed: () => {
                const last = state.gitLog[0] ? state.gitLog[0].hash : '';
                if (state.gitBranch || last === head && !from || !last.startsWith(commit.hash)) return null;
                return before = { previous: head, previous_branch: from };
            }
        });
        if (!done || !gitOwnerLive(target, review)) return done;
        const { previous, previous_branch: branch } = before;
        const back = { label: tr('codeStudio.gitBackTo', 'Back to {{name}}', { name: branch || String(previous || '').slice(0, 7) }), icon: 'branch-switch' };
        runWithInstance(target, () => showNotice({
            tone: 'success', text: tr('codeStudio.gitCheckedOut', 'The files are those of {{hash}} now', { hash: commit.hash.slice(0, 7) }), detail: tr('codeStudio.gitDetachedNote', 'No branch is checked out'),
            actions: branch ? [{ id: 'back', ...back, run: () => withGitRepository(root, () => changeGitBranch(branch, 'switch')) }] : previous && previous !== commit.hash ? [{ id: 'back', ...back, run: () => withGitRepository(root, () => checkoutGitCommit({ hash: previous })) }] : []
        }));
        return true;
    }

    /* ---- Dates ---- */

    function gitDateFormat(kind, options) {
        const language = window.SYSTEM_LANG || document.documentElement.lang || undefined;
        const key = `${kind} ${language}`;
        if (!gitDateFormats.has(key)) gitDateFormats.set(key, new Intl[options.numeric ? 'RelativeTimeFormat' : 'DateTimeFormat'](language, options));
        return gitDateFormats.get(key);
    }

    function gitRelativeDate(value, options = { numeric: 'auto' }) {
        const stamp = Date.parse(value || '');
        if (!Number.isFinite(stamp)) return '';
        const seconds = Math.round((stamp - Date.now()) / 1000);
        const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
        try {
            const format = gitDateFormat('ago' + (options.style || ''), options);
            for (const [unit, size] of units) {
                if (Math.abs(seconds) >= size) return format.format(Math.round(seconds / size), unit);
            }
            return format.format(0, 'second');
        } catch (_) {
            return new Date(stamp).toLocaleDateString();
        }
    }

    // For the narrow column: a few hours ago, yesterday, then the day, and the year when it is another one.
    function gitListDate(value) {
        const stamp = Date.parse(value || '');
        if (!Number.isFinite(stamp)) return '';
        const now = new Date();
        const then = new Date(stamp);
        const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
        try {
            if (then >= today && then <= now) return gitRelativeDate(value, { numeric: 'auto', style: 'short' });
            if (then >= yesterday && then < today) return gitDateFormat('ago', { numeric: 'auto' }).format(-1, 'day');
            const year = then.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' };
            return gitDateFormat('day' + (year.year || ''), { day: 'numeric', month: 'short', ...year }).format(then);
        } catch (_) {
            return then.toLocaleDateString();
        }
    }

    function gitAbsoluteDate(value) {
        const stamp = Date.parse(value || '');
        if (!Number.isFinite(stamp)) return String(value || '');
        try {
            return gitDateFormat('full', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(stamp));
        } catch (_) {
            return new Date(stamp).toLocaleString();
        }
    }

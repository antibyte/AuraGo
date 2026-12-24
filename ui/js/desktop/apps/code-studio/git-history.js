    // The commits of the repository: a view of the bottom dock with the graph, the filters above it and the chosen commit beside
    // it. This part builds the view and reads the list. The rest:
    //   git-graph-model.js     lanes, labels            git-history-pages.js    rows that come and go
    //   git-history-rows.js    drawing a row, its menu  git-history-filter.js   text, author, branch, file
    //   git-history-details.js the chosen commit        git-version-diff.js     the change of one file in a commit
    //
    // Only the pages around the visible rows are kept. Every answer of the server names the revision of all branches and tags;
    // when it is another one, the list is read again behind the scenes and takes the place of the old one without moving.

    const GIT_GRAPH = window.CodeStudioGitGraphModel;
    const GIT_HISTORY_PAGE = 200;
    const GIT_HISTORY_MOST = 500;    // the most the server gives at once
    const GIT_HISTORY_AHEAD = 400;   // so many rows around the visible ones are read before anybody gets there
    const GIT_HISTORY_KEPT = 4000;   // so many above and below them stay, about 4 MB
    const GIT_HISTORY_LOOK = 10000;  // milliseconds between two looks at what others changed, while the view is open
    const GIT_PENDING = 'pending';   // the key of the row with the open changes

    function newGitHistory() {
        return {
            pages: null, revision: '', head: '', branch: '', line: null, limited: false, shallow: null, // what was read
            loaded: '', looked: 0, loading: false, error: '', request: null, looking: '', authors: new Map(),
            filter: newGitHistoryFilter(), barOpen: false,
            selected: '', detailsOpen: false, commits: new Map() // git-history-details.js
        };
    }

    registerView({
        id: 'git-history', dock: 'bottom', order: 40, icon: 'git-history',
        title: () => tr('codeStudio.gitHistory', 'History'),
        mount(host) {
            const stop = buildGitHistory(host);
            renderGitHistory();
            refreshGitHistory();
            return {
                update() {
                    renderGitHistory();
                    refreshGitHistory();
                },
                focus: focusGitHistory,
                actions: gitHistoryActions,
                dispose() {
                    stop();
                    [state.gitHistoryList, state.gitCommitFiles].forEach(list => list.dispose());
                    state.gitHistoryList = state.gitCommitFiles = null;
                }
            };
        }
    });

    function gitHistoryActions() {
        const { history } = state.gitReview;
        if (state.gitIsRepo !== true || !history.head) return [];
        return [
            { id: 'history-head', icon: 'reveal', title: tr('codeStudio.gitHistoryToHead', 'Go to the current commit'), run: () => showGitCommitInHistory(state.gitReview.history.head) },
            { id: 'history-search', icon: 'search', title: tr('codeStudio.gitHistoryFilter', 'Search and filter'), active: gitHistoryBarShown(), run: () => toggleGitHistoryBar() }
        ];
    }

    registerStudioCommands('git', [
        ['git-history', () => tr('codeStudio.gitHistoryCommand', 'Git: History'), { icon: 'git-history', why: gitWhy(), when: () => state.gitIsRepo === true, run: () => showView('git-history', { focus: true }) }],
        ['git-history-search', () => tr('codeStudio.gitHistorySearchCommand', 'Git: Search commits…'), {
            icon: 'search', why: gitWhy(), when: () => state.gitIsRepo === true, run: () => { showView('git-history'); toggleGitHistoryBar(true); }
        }],
        ['git-history-head', () => tr('codeStudio.gitHistoryHeadCommand', 'Git: Go to the current commit'), {
            icon: 'reveal', why: gitWhy(() => tr('codeStudio.gitNoCommits', 'No commits yet')), when: () => state.gitIsRepo === true && state.gitLog.length > 0,
            run: () => { showView('git-history', { focus: true }); return showGitCommitInHistory(state.gitLog[0].hash); }
        }]
    ]);

    function buildGitHistory(host) {
        host.classList.add('cs-git-history');
        host.innerHTML = `${gitHistoryBarMarkup()}
            <div class="cs-git-history-body" data-git-history-body>
                <div class="cs-git-history-scroll cs-scroll" data-git-history-scroll>${gitGraphMarkup()}<div class="cs-git-history-list" role="grid" aria-label="${esc(tr('codeStudio.gitHistory', 'History'))}" data-git-history></div>
                    <div data-git-history-note hidden></div></div>
                ${gitCommitDetailsMarkup()}
            </div>`;
        wireGitHistoryBar(host);
        const rows = host.querySelector('[data-git-history]');
        const scroller = host.querySelector('[data-git-history-scroll]');
        // Once in a frame. A short list does not draw itself while it is scrolled.
        let fitting = 0;
        scroller.addEventListener('scroll', bind(() => {
            if (!fitting) fitting = requestAnimationFrame(bind(() => {
                fitting = 0;
                fitGitGraph();
            }));
        }), { passive: true });
        state.gitHistoryList = createRowList(rows, {
            scroller, reuse: true, create: createGitCommitRow, update: updateGitCommitRow, activate: openGitHistoryRow, drawn: gitHistoryDrawn,
            menu: (event, item) => { if (!item.waiting) openMenu(event, item.pending ? gitPendingMenu() : gitCommitMenu(item.commit)); },
            leave: step => { if (step < 0 && gitHistoryBarShown()) shellPart('[data-git-history-filter]').focus(); },
            key: event => {
                if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'f') toggleGitHistoryBar(true);
                else if (event.key === 'Escape') leaveGitHistory();
                else if (event.key === 'ArrowRight' && !event.altKey && state.gitReview.history.detailsOpen) focusGitCommitDetails();
                else return false;
                return true;
            }
        });
        // The details follow the row the keyboard is on, once it rests there.
        rows.addEventListener('focusin', bind(event => {
            const row = event.target.closest('[data-git-commit-hash]');
            if (row && state.gitReview.history.detailsOpen) followGitCommit(row.dataset.gitCommitHash);
        }));
        host.addEventListener('dblclick', bind(event => { if (event.target.closest('[data-git-commit-hash]')) keepGitCommit(); }));
        wireGitCommitTitles(rows);
        wireGitCommitDetails(host);
        // What the parts did not take: from the view itself and from the sash.
        host.addEventListener('keydown', bind(event => {
            if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing) return;
            event.preventDefault();
            leaveGitHistory();
        }));

        const look = bind(() => { if (Date.now() - state.gitReview.history.looked > GIT_STATUS_AGE) lookForGitCommits(); });
        host.addEventListener('pointerenter', look);
        host.addEventListener('focusin', event => { if (!host.contains(event.relatedTarget)) look(); });
        const clock = setInterval(bind(() => { if (!document.hidden && document.hasFocus()) lookForGitCommits(); }), GIT_HISTORY_LOOK);
        const sizes = new ResizeObserver(bind(() => {
            if (state.gitReview.history.detailsOpen) setGitDetailsWidth(host);
            if (measureGitGraph()) state.gitHistoryList.refresh();
        }));
        sizes.observe(host);
        return () => {
            clearInterval(clock);
            sizes.disconnect();
            clearTimeout(state.gitHistoryTimer);
            clearTimeout(state.gitGraphTimer);
            clearTimeout(state.gitFollowTimer);
        };
    }

    on('settings', () => {
        if (!state.gitHistoryList) return;
        measureGitGraph();
        renderGitHistory();
    });
    // A command that has ended may have been one of Git.
    on('run-exit', () => lookForGitCommits());

    function focusGitHistory() {
        const list = state.gitHistoryList;
        state.gitReview.history.focusWaits = !list.items.length;
        if (list.items.length) list.focus(list.active);
        else {
            const button = shellPart('[data-git-history-note] button:not(:disabled)');
            const host = button || viewHost('git-history');
            if (!button) host.tabIndex = -1;
            host.focus({ preventScroll: true });
        }
    }

    // Escape goes back one step: out of the filter, out of the details, into the code.
    function leaveGitHistory() {
        if (gitHistoryBarShown()) clearGitHistoryFilter();
        else if (state.gitReview.history.detailsOpen) closeGitCommitDetails();
        else focusEditor();
    }

    function openGitHistoryRow(item, event) {
        if (item.waiting) return;
        if (item.pending) {
            showView('git', { focus: true });
            return;
        }
        const { history } = state.gitReview;
        if (editorSettings().gitCommitOpen === 'tab') {
            openGitCommit(item.commit.hash, { path: history.filter.path, preview: true });
            if (viewIsVisible('git-history')) state.gitHistoryList.focus(state.gitHistoryList.active);
            return;
        }
        const again = history.detailsOpen && history.selected === item.commit.hash;
        selectGitCommit(item.commit.hash);
        // Enter on a commit that is already shown goes on into it.
        if (again && event && event.type === 'keydown') focusGitCommitDetails();
    }

    /* ---- What was read, and what is missing ---- */

    // The answer to the same state is the same list.
    function gitHistoryState() {
        const { tracking } = state.gitReview;
        return JSON.stringify([state.gitBranch, state.gitLog[0] && state.gitLog[0].hash, tracking && [tracking.upstream, tracking.ahead, tracking.behind]]);
    }

    function refreshGitHistory() {
        if (!state.gitHistoryList || !viewIsVisible('git-history')) return;
        renderGitHistory();
        if (state.gitIsRepo !== true) return;
        const { history } = state.gitReview;
        if (history.loaded !== gitHistoryState() || state.gitReview.historyOld) loadGitHistory();
        else if (Date.now() - history.looked > GIT_STATUS_AGE) lookForGitCommits();
    }

    // Somebody else can commit, fetch or tag at any time: in the terminal, in another window, Aura. One small request tells.
    async function lookForGitCommits() {
        const target = state;
        const review = target.gitReview;
        const { history } = review;
        if (!target.gitHistoryList || !viewIsVisible('git-history') || target.gitIsRepo !== true || !history.pages || history.loading || review.busy || review.syncing) return;
        history.looked = Date.now();
        const answer = await requestsOf(target)(() => apiClient.gitGraph({ limit: 1 })).catch(() => null);
        if (!answer || !gitOwnerLive(target, review) || history.loading || answer.revision === history.revision) return;
        runWithInstance(target, () => {
            review.historyOld = true;
            refreshGitStatus();
        });
    }

    // Reads the list from its beginning, as far as it is needed. clear: it is another list now, the old rows go at once.
    // Without it they stay until everything is there, and the row at the top edge stays where it is.
    async function loadGitHistory({ clear = false } = {}) {
        const target = state;
        const review = target.gitReview;
        const { history } = review;
        const ask = requestsOf(target);
        const request = history.request = Symbol();
        const live = () => gitOwnerLive(target, review) && history.request === request;
        const { filter } = history;
        if (clear) Object.assign(history, { pages: null, revision: '', line: null });
        const old = history.pages;
        const wanted = old && target.gitHistoryList ? Math.min(old.length, (history.sight || 0) + GIT_HISTORY_AHEAD) : 0;
        const now = gitHistoryState();
        Object.assign(history, { loading: true, loaded: now, error: '', looked: Date.now() });
        review.historyOld = false;
        if (!old) renderGitHistory();
        let pages = null;
        let first = null;
        let limited = false;
        let error = '';
        try {
            for (let turn = 0; !pages || (pages.more && pages.length < wanted); turn += 1) {
                const asked = wanted > GIT_HISTORY_PAGE || pages ? GIT_HISTORY_MOST : GIT_HISTORY_PAGE;
                const answer = await ask(() => apiClient.gitGraph({ ...gitHistoryQuery(filter), skip: pages ? pages.next : 0, limit: asked }));
                if (!live()) return;
                // It changed while it was read: from the beginning again. Not without end, the next look finds the rest.
                if (pages && answer.revision !== first.revision && turn < 60) {
                    pages = null;
                    continue;
                }
                if (!pages) {
                    // The same as before: nothing has to be drawn again.
                    if (old && answer.revision === history.revision) break;
                    first = answer;
                    const members = gitHistoryNeedsMembers(filter) ? await readGitBranchMembers(filter.branch, ask, live) : null;
                    if (!live()) return;
                    const plain = gitHistoryIsPlain(filter);
                    const named = gitHistoryNamedBranch(filter);
                    pages = window.CodeStudioHistoryPages.createHistoryPages({ seed: named ? '' : answer.default_hash, plain, branch: plain ? '' : named, members });
                }
                if (!old) runWithInstance(target, () => noteGitAuthors(answer.commits));
                pages.append(answer, asked);
                pages.release(wanted - GIT_HISTORY_MOST, pages.length, GIT_HISTORY_MOST, [history.selected]);
            }
        } catch (err) {
            if (!live()) return;
            if (GIT_MODEL.errorCode(err) === 'git_graph_end' && pages) limited = true;
            else error = runWithInstance(target, () => gitErrorMessage(err)) || tr('codeStudio.gitFailed', 'Git could not be read');
        }
        runWithInstance(target, () => {
            Object.assign(history, { loading: false, error, failed: !!error });
            if (error) history.loaded = '';
            if (pages && !error) {
                Object.assign(history, { pages, limited, shallow: null, revision: first.revision, head: first.head, branch: first.branch, refsTruncated: !!first.refs_truncated });
                history.line = gitHistoryIsPlain(filter) ? null : GIT_GRAPH.pendingLine(gitHistoryTopRows(pages), first.head);
                noteGitHead(first, filter);
            }
            renderGitHistory();
            refreshHeads();
            lookForShallowCopy();
        });
    }

    // The lanes of the first rows, down to where a line from the open changes may lead.
    function gitHistoryTopRows(pages) {
        const rows = [];
        for (let index = 0; index < Math.min(pages.length, GIT_HISTORY_MOST); index++) {
            const entry = pages.at(index);
            if (!entry || !entry.row) break;
            rows.push(entry.row);
        }
        return rows;
    }

    // One page more: the next one, or one that was let go and is seen again.
    async function readGitHistoryPage(gap) {
        const target = state;
        const review = target.gitReview;
        const { history } = review;
        const { pages } = history;
        const request = history.request = Symbol();
        history.loading = true;
        if (!gap) renderGitHistoryNote();
        const skip = gap ? gap.skip : pages.next;
        const asked = gap ? gap.asked : GIT_HISTORY_MOST;
        let answer = null;
        let failure = null;
        try {
            answer = await requestsOf(target)(() => apiClient.gitGraph({ ...gitHistoryQuery(history.filter), skip, limit: asked }));
        } catch (err) {
            failure = err;
        }
        if (!gitOwnerLive(target, review) || history.request !== request) return;
        runWithInstance(target, () => {
            history.loading = false;
            if (failure) {
                if (GIT_MODEL.errorCode(failure) === 'git_graph_end') history.limited = true;
                else history.error = gitErrorMessage(failure) || tr('codeStudio.gitFailed', 'Git could not be read');
            } else if (answer.revision !== history.revision || (gap && !pages.fill(gap, answer))) {
                review.historyOld = true;
                refreshGitStatus(); // It leads back to loadGitHistory().
                if (state.gitReview.historyOld) loadGitHistory();
                return;
            } else if (!gap) {
                pages.append(answer, asked);
                noteGitAuthors(answer.commits);
            }
            renderGitHistory();
            lookForShallowCopy();
        });
    }

    // After every change of the visible rows: what lies far away is let go, what is missing or will soon be needed is read.
    function gitHistoryDrawn(from, to) {
        const { history } = state.gitReview;
        const { pages } = history;
        drawGitGraph(from, to);
        fitGitGraph();
        if (!pages) return;
        const above = gitPendingShown() ? 1 : 0;
        const [first, end] = [Math.max(0, from - above), Math.max(0, to - above)];
        history.sight = end;
        const list = state.gitHistoryList;
        const active = list && list.items.length ? list.items.at(list.active) : null;
        pages.release(first, end, GIT_HISTORY_KEPT, [history.selected, history.looking, active && active.key]);
        if (history.loading || history.error) return;
        const gap = pages.missing(first, end) || pages.missing(first - GIT_HISTORY_AHEAD, end + GIT_HISTORY_AHEAD);
        if (gap) readGitHistoryPage(gap);
        else if (pages.more && !history.limited && pages.length - end < GIT_HISTORY_AHEAD) readGitHistoryPage();
    }

    function retryGitHistory() {
        const { history } = state.gitReview;
        history.error = '';
        if (!history.pages || history.failed) return loadGitHistory();
        return renderGitHistory(); // Drawing asks for what is missing.
    }

    // Scrolls to a commit, however far down it is. below: a commit that stands above it. False when the list does not have it.
    async function showGitCommitInHistory(hash, { focus = true, below = '' } = {}) {
        const target = state;
        const review = target.gitReview;
        const { history } = review;
        const wish = history.looking = hash;
        const live = () => gitOwnerLive(target, review) && history.looking === wish;
        // The view may just have been opened.
        for (let turn = 0; live() && (!history.pages || history.loading) && turn < 400; turn++) await new Promise(done => setTimeout(done, 25));
        // Its page can be one of those that were let go. They are looked through from above, each of them once.
        let from = history.pages ? Math.max(0, history.pages.indexOf(below)) : 0;
        while (live() && history.pages && history.pages.indexOf(hash) < 0 && !history.error) {
            const { pages } = history;
            const gap = pages.missing(from, pages.length);
            if (gap) from = gap.start + gap.count;
            else if (!pages.more || history.limited) break;
            await runWithInstance(target, () => readGitHistoryPage(gap));
            while (live() && history.loading) await new Promise(done => setTimeout(done, 25));
            if (history.pages !== pages) from = 0;
        }
        if (!live()) return false;
        history.looking = '';
        return runWithInstance(target, () => {
            const list = state.gitHistoryList;
            const found = list ? list.items.indexOf(hash) : -1;
            if (found < 0) return false;
            if (focus) list.focus(found);
            else list.reveal(hash);
            return true;
        });
    }

    /* ---- Drawing ---- */

    // The open changes stand above the newest commit, as long as the list is the whole one.
    function gitPendingShown() {
        const { history } = state.gitReview;
        return !!history.pages && !!history.head && !gitHistoryFiltered(history.filter) && (state.gitChanges.length > 0 || !!state.gitReview.operation);
    }

    // What the list shows, in the form of row-list.js. A row that was let go only says that it waits.
    function gitHistoryRows({ pages }) {
        const above = gitPendingShown() ? 1 : 0;
        const waiting = /^waiting (\d+)$/;
        return {
            length: above + pages.length,
            at(index) {
                if (index < above) return { key: GIT_PENDING, pending: true };
                const entry = pages.at(index - above);
                return entry ? { key: entry.hash, commit: entry.commit, row: entry.row } : { key: 'waiting ' + index, waiting: true };
            },
            indexOf(key) {
                if (key === GIT_PENDING) return above - 1;
                const place = waiting.exec(key);
                const at = place ? -1 : pages.indexOf(key);
                return place ? Math.min(Number(place[1]), above + pages.length - 1) : at < 0 ? -1 : at + above;
            }
        };
    }

    function renderGitHistory() {
        const list = state.gitHistoryList;
        const host = viewHost('git-history');
        if (!list || !host) return;
        const { history } = state.gitReview;
        const shown = state.gitIsRepo === true && !!history.pages;
        if (!state.gitGraphLook) measureGitGraph();
        renderGitHistoryBar();
        list.set(shown ? gitHistoryRows(history) : [], { keep: true });
        // The rows the keyboard was sent to are here now.
        if (history.focusWaits && list.items.length) {
            history.focusWaits = false;
            if (document.activeElement === host) list.focus(list.active);
        }
        renderGitHistoryNote();
        renderGitCommitDetails();
    }

    // Below the rows: that there is nothing, that something failed, or where the list ends.
    function renderGitHistoryNote() {
        const note = shellPart('[data-git-history-note]');
        if (!note) return;
        const part = gitHistoryNote();
        const look = JSON.stringify(part);
        note.csPart = part;
        note.hidden = !part;
        if (note.csLook === look) return;
        note.csLook = look;
        note.className = part ? 'cs-git-history-note is-' + part.kind : '';
        if (!part) {
            note.replaceChildren();
            return;
        }
        const text = [part.title && `<div class="cs-empty-title">${esc(part.title)}</div>`, part.text && `<div class="cs-empty-hint">${esc(part.text)}</div>`].filter(Boolean).join('');
        const { action } = part;
        const button = action ? `<div class="cs-empty-actions"><button type="button" class="cs-btn${part.kind === 'page' ? '' : ' is-small'}"${action.write ? ' data-git-write' : ''}>${csIcon(action.icon, 14)}<span>${esc(action.label)}</span></button></div>` : '';
        note.innerHTML = part.waiting ? `<div class="cs-git-waiting" role="status"><span class="cs-loader" aria-hidden="true"></span><span>${esc(part.waiting)}</span></div>`
            : `<div class="cs-empty"${part.failed ? ' role="alert"' : ''}>${part.failed ? csIcon('warning', part.kind === 'page' ? 24 : 15) : ''}<div>${text}</div>${button}</div>`;
        if (action) note.querySelector('button').addEventListener('click', bind(() => note.csPart.action.run()));
        updateGitControls();
    }

    // { kind: 'page' (nothing else is there) | 'strip' (stays in sight) | 'end' (after the last row), ... } or null
    function gitHistoryNote() {
        const { history } = state.gitReview;
        const { pages, filter } = history;
        const again = { icon: 'refresh', label: tr('codeStudio.tryAgain', 'Try again'), run: retryGitHistory };
        if (state.gitIsRepo !== true) {
            if (state.gitReview.missing) return { kind: 'page', title: tr('codeStudio.gitMissing', 'Git is not installed here'), text: tr('codeStudio.gitHistoryMissing', 'With Git, every commit of this project is listed here.') };
            if (state.gitReview.error) return { kind: 'page', failed: true, title: tr('codeStudio.gitFailed', 'Git could not be read'), text: state.gitReview.error, action: { ...again, run: refreshGitView } };
            if (state.gitIsRepo === null) return { kind: 'page', waiting: tr('codeStudio.gitReading', 'Reading the repository...') };
            return {
                kind: 'page', title: tr('codeStudio.gitNone', 'This folder has no repository yet'), text: tr('codeStudio.gitNoneHint', 'With Git you can go back to every version you commit.'),
                action: { icon: 'plus', label: tr('codeStudio.gitCreate', 'Create repository'), write: true, run: initGitRepository }
            };
        }
        if (history.error) return { kind: pages && pages.length ? 'strip' : 'page', failed: true, title: tr('codeStudio.gitHistoryFailed', 'The commits could not be read'), text: history.error, action: again };
        if (!pages || (!pages.length && (history.loading || pages.more))) {
            return { kind: 'page', waiting: gitHistoryFiltered(filter) ? tr('codeStudio.gitHistorySearching', 'Looking through the commits…') : tr('codeStudio.gitHistoryReading', 'Reading the commits…') };
        }
        if (!pages.length) return gitHistoryEmptyNote(history);
        if (history.limited) {
            return {
                kind: 'end', text: tr('codeStudio.gitHistoryLimit', 'This list ends here, after {{count}} commits. The search also finds older ones.', { count: formatNumber(pages.length) }),
                action: gitHistoryFiltered(filter) ? null : { icon: 'search', label: tr('codeStudio.gitHistorySearch', 'Search'), run: () => toggleGitHistoryBar(true) }
            };
        }
        if (pages.more) return { kind: 'end', waiting: tr('codeStudio.gitHistoryReading', 'Reading the commits…') };
        return history.shallow ? gitShallowNote() : null;
    }

    function gitHistoryEmptyNote({ filter }) {
        if (!gitHistoryFiltered(filter)) return { kind: 'page', title: tr('codeStudio.gitNoCommits', 'No commits yet'), text: tr('codeStudio.gitNoCommitsHint', 'Your first commit will be the first line here.') };
        const clear = { icon: 'close', label: tr('codeStudio.gitHistoryShowAll', 'Show all commits'), run: clearGitHistoryFilter };
        if (filter.path && !filter.query && !filter.author) return { kind: 'page', title: tr('codeStudio.gitNoFileCommits', 'No commit has changed this file yet'), text: filter.path, action: clear };
        return { kind: 'page', title: tr('codeStudio.gitHistoryNothing', 'No commit fits'), text: gitHistoryFilterText(filter), action: clear };
    }

    // A copy can be made without the older commits. Git lists its last ones as if they were the first of the project, so it has
    // to be asked, once, when the end of the list is known.
    async function lookForShallowCopy() {
        const target = state;
        const review = target.gitReview;
        const { history } = review;
        const { pages } = history;
        if (!pages || !pages.length || pages.more || history.limited || history.error || history.shallow !== null) return;
        history.shallow = false;
        const answer = await requestsOf(target)(() => gitCommand(['rev-parse', '--is-shallow-repository'])).catch(() => null);
        if (!answer || !gitOwnerLive(target, review) || history.pages !== pages || String(answer.output).trim() !== 'true') return;
        history.shallow = true;
        runWithInstance(target, renderGitHistoryNote);
    }

    // The older commits can be fetched.
    function gitShallowNote() {
        return {
            kind: 'end', text: tr('codeStudio.gitShallow', 'This copy only has the newest commits. The older ones are on the server.'),
            action: { icon: 'fetch', label: tr('codeStudio.gitUnshallow', 'Get all commits'), write: true, run: fetchWholeGitHistory }
        };
    }

    function fetchWholeGitHistory() {
        if (gitBlockedReason()) return false;
        if (gitPushReason() && gitSyncPlan().blocked) {
            showGitNote({ tone: 'warning', text: gitPushReason(), detail: tr('codeStudio.gitOfflineHint', 'Allow network access for Code Studio in the settings of AuraGo.') });
            return false;
        }
        return gitMutation(tr('codeStudio.gitUnshallowing', 'Getting all commits'), () => gitCommand(['fetch', '--unshallow']), () => { state.gitReview.history.revision = ''; });
    }

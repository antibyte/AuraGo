    // What the user hears about a run nobody was looking at. This tab of the browser remembers the runs it has started until
    // their end was seen or told, so nothing is said twice, also not after a reload:
    //   while the page is there    a notification of the desktop, when the run took a while and Code Studio is not in front
    //   after a reload, or when    one message in the window for everything that has ended meanwhile
    //   the workspace comes back
    // A run that was stopped by hand is no news. A program that stops at the debugger is some as well: only file and line, never a
    // value or the text of an error. For the other parts:
    //   setRunNotice(kind, fn)     fn(run) => { title, message, state } for the notification of runs of this kind, such as "12 passed",
    //                              or a promise of it. state: 'done', 'failed' or 'ended' where the exit code does not say it all
    //   runIsNews(id)              it has failed and nobody has looked at it: the red dot in the deck
    //   lookedAtRun()              the run on the screen is seen now
    //   previewWish(run)           'ask', 'open' or 'never': what its entry says about the page of the program

    const RUN_NEWS_KEY = 'aurago.codeStudio.runNews';
    const RUN_NEWS_LEAST_MS = 10 * 1000;
    const RUN_NEWS_STAYS_MS = 10 * 1000;
    const RUN_NEWS_WAITS_MS = 24 * 60 * 60 * 1000;   // while nobody sees the page
    const RUN_NEWS_NONE = ['stop_incomplete', 'container_stopped', 'clone_stopped'];
    const runNotices = new Map();
    const runNewsKept = sealedValue('page', RUN_NEWS_KEY); // The names of the runs are locked.

    function setRunNotice(kind, fn) { runNotices.set(kind, fn); }

    // { workspace: { run: { name, window, opened } } }
    function runNews() { return runNewsKept.get() || {}; }

    function changeRunNews(change) {
        const all = runNews();
        const mine = { ...(all[state.workspaceId] || {}) };
        change(mine);
        const { [state.workspaceId]: _before, ...others } = all;
        runNewsKept.set(Object.keys(mine).length ? { ...others, [state.workspaceId]: mine } : others);
    }

    function myRunNews() { return runNews()[state.workspaceId] || {}; }

    // Several windows can show the workspace. The one that started the run speaks, after a reload the first one.
    function speaksForRun(news) {
        const windows = windowsOnWorkspace(state.workspaceId);
        return state === (windows.find(instance => instance.windowId === news.window) || windows[0]);
    }

    function studioIsSeen() { return !document.hidden && (typeof state.context.isActive === 'function' ? !!state.context.isActive() : windowIsActive()); }

    // Whether its end tells the user something. Stopping it was their own wish.
    function runEndIsNews(run) {
        if (run.exit_code === 130 || RUN_NEWS_NONE.includes(run.reason_code)) return false;
        return run.state !== 'stopped' || !!run.reason_code;
    }

    function runEndText(run) {
        const view = viewOfRun(run);
        return [runText(view.word), runText(view.detail)].filter(Boolean).map(part => part.replace(/[\p{L}\p{N})]$/u, '$&.')).join(' ');
    }

    /* ---- The end of a run ---- */

    on('run-start', ({ run }) => {
        if (!run || !runIsOurs(run.id) || Object.hasOwn(myRunNews(), run.id)) return;
        const windows = windowsOnWorkspace(state.workspaceId);
        const starter = windows.find(instance => windowIsActive(instance)) || windows[0];
        if (!RUNS.isActive(run) || !starter || runIsQuiet(run)) return;
        changeRunNews(mine => { mine[run.id] = { name: runName(run), window: starter.windowId }; });
    });

    on('run-exit', ({ run }) => {
        if (!run) return;
        if (runEndIsNews(run) && ['failed', 'lost'].includes(viewOfRun(run).state) && !runIsSeen(run.id)) unseenRuns().add(run.id);
        const news = myRunNews()[run.id];
        if (news && speaksForRun(news)) {
            // Every window hears of the end, so the note goes only after the last one has asked whose it is.
            const instance = state;
            queueMicrotask(() => runWithInstance(instance, () => changeRunNews(mine => { delete mine[run.id]; })));
            if (runEndIsNews(run) && !studioIsSeen() && RUNS.lasted(run, runsNow()) >= RUN_NEWS_LEAST_MS) notifyRunEnd(run);
        }
        renderDeckState();
    });

    async function notifyRunEnd(run) {
        const instance = state;
        if (typeof instance.context.notify !== 'function') return;
        const own = runNotices.has(run.kind) ? await callExtension(`notice of "${run.kind}" runs`, runNotices.get(run.kind), null, run) : null;
        if (isLiveInstance(instance)) runWithInstance(instance, () => showRunEnd(run, own));
    }

    function showRunEnd(run, own) {
        const how = own && own.state || viewOfRun(run).state;
        const name = runName(run);
        const title = own ? own.title : how === 'done' ? tr('codeStudio.runNoticeDone', '{{name}} is finished', { name })
            : how === 'failed' ? tr('codeStudio.runNoticeFailed', '{{name}} has failed', { name }) : tr('codeStudio.runNoticeEnded', '{{name}} is no longer running', { name });
        raiseStudioNotice({ type: how === 'done' ? 'success' : how === 'failed' ? 'error' : 'warning', title, message: own ? own.message : runEndText(run), show: () => bringRunToFront(run.id) });
    }

    // A notification of the desktop that waits for somebody to come back. A click anywhere on it is show(). -> close()
    function raiseStudioNotice({ type, title, message, show: act }) {
        const { context } = state;
        if (typeof context.notify !== 'function') return () => {};
        const hidden = document.hidden;
        const show = bindInstance(state, act);
        const toast = context.notify({
            appId: 'code-studio', type, title, message, duration: hidden ? RUN_NEWS_WAITS_MS : RUN_NEWS_STAYS_MS, action: { label: tr('codeStudio.runLook', 'Show'), run: show }
        });
        if (!toast || !toast.isConnected) return () => {};
        const close = () => { const button = toast.querySelector('.vd-toast-close'); if (button) button.click(); };
        toast.addEventListener('click', event => {
            if (event.target.closest('button')) return;
            show();
            close();
        });
        if (!hidden) return close;
        // It has waited for somebody to come back. Now it goes as any other.
        const back = () => {
            if (document.hidden) return;
            document.removeEventListener('visibilitychange', back);
            const go = () => { if (toast.matches(':hover, :focus-within')) setTimeout(go, 1000); else close(); };
            setTimeout(go, RUN_NEWS_STAYS_MS);
        };
        document.addEventListener('visibilitychange', back);
        return close;
    }

    /* ---- A program that stops at the debugger ---- */

    // Said when it is known where, and not for a step: whoever steps is looking at it. A stop that was seen is not said later.
    on('debug-state', ({ program, change, quiet }) => {
        if (!program || quiet || !['focus', 'resume', 'end'].includes(change)) return;
        const { debugStopSaid: said } = state;
        const stop = change === 'focus' && program.stopped && program.stopped.frame ? `${program.id} ${program.stops}` : '';
        if (stop && said && said.stop === stop) return;
        if (said && said.program === program.id) {
            said.close(); // It has gone on, and nobody has to look any more.
            state.debugStopSaid = null;
        }
        if (!stop) return;
        const seen = program.stopped.reason === 'step' || studioIsSeen();
        const close = seen ? () => {} : raiseStudioNotice({
            type: program.stopped.reason === 'exception' ? 'error' : 'info', title: debugPausedWords(debugPlace(program.stopped.frame)), message: '', show: () => bringStopToFront(program.id)
        });
        state.debugStopSaid = { stop, program: program.id, close };
    });

    function bringStopToFront(id) {
        if (typeof state.context.focusWindow === 'function') state.context.focusWindow(state.windowId);
        chooseDebugProgram(id);
        const { stopped } = debugProgram() || {};
        if (stopped && stopped.frame) revealFrame(stopped.frame, { focus: true });
    }

    function bringRunToFront(id) {
        if (typeof state.context.focusWindow === 'function') state.context.focusWindow(state.windowId);
        showRun(id);
    }

    /* ---- Coming back ---- */

    // The list was read for the first time since the page or the workspace was opened. What it says about our runs happened
    // while nobody was here.
    function sayWhatEndedMeanwhile() {
        if (!runBook().read || state.runNewsRead === state.workspaceVisit) return;
        state.runNewsRead = state.workspaceVisit;
        const mine = Object.entries(myRunNews()).filter(([, news]) => speaksForRun(news));
        const over = mine.filter(([id]) => !RUNS.isActive(findRun(id)));
        if (!over.length) return;
        changeRunNews(all => over.forEach(([id]) => { delete all[id]; }));
        const ends = over.map(([id, news]) => ({ id, name: news.name, run: findRun(id) })).filter(({ run }) => !run || runEndIsNews(run));
        if (!ends.length) return;
        const bad = ends.filter(({ run }) => run && ['failed', 'lost'].includes(viewOfRun(run).state));
        bad.forEach(({ id }) => unseenRuns().add(id));
        const line = ({ name, run }) => `${name}: ${run ? runEndText(run) : tr('codeStudio.runEndForgotten', 'It is no longer running. How it ended is not known any more.')}`;
        const first = bad[0] || ends.find(({ run }) => run);
        showNotice({
            text: ends.length === 1 ? tr('codeStudio.runAwayOne', 'While you were away, {{name}} ended', { name: ends[0].name }) : tr('codeStudio.runAwayMany', 'While you were away, {{count}} programs ended', { count: formatNumber(ends.length) }),
            detail: ends.length === 1 ? line(ends[0]).slice(ends[0].name.length + 2) : ends.slice(0, 4).map(line).join('\n'), tone: bad.length ? 'danger' : ends.some(({ run }) => !run) ? 'warning' : 'success', stays: bad.length > 0,
            actions: first ? [{ id: 'show-run', label: tr('codeStudio.runLook', 'Show'), run: () => showRun(first.id) }] : []
        });
        renderDeckState();
    }

    /* ---- What nobody has looked at ---- */

    function unseenRuns() { return state.runsUnseen || (state.runsUnseen = new Set()); }

    function runIsNews(id) { return unseenRuns().has(id); }

    function runIsSeen(id) {
        const run = shownRun();
        return !!run && run.id === id && viewIsVisible('terminal') && studioIsSeen();
    }

    function lookedAtRun() {
        const run = unseenRuns().size ? shownRun() : null;
        if (run && !RUNS.isActive(run) && runIsSeen(run.id) && unseenRuns().delete(run.id)) renderDeckState();
    }

    ['focusin', 'pointerdown', 'visibilitychange'].forEach(name => document.addEventListener(name, () => {
        instances.forEach(instance => { if (instance.booted && instance.runsUnseen && instance.runsUnseen.size) runWithInstance(instance, lookedAtRun); });
    }, true));

    /* ---- The page of a program ---- */

    function previewWish(run) {
        const entry = entryOfRun(run);
        return entry && entry.kind === 'own' ? entry.preview : 'ask';
    }

    // Once for each start: a program that opens its port again, after a change for instance, has its page open already.
    function openWishedPreviews() {
        Object.entries(myRunNews()).forEach(([id, news]) => {
            const run = news.opened ? null : findRun(id);
            const port = RUNS.isActive(run) && speaksForRun(news) ? portsOfRun(id)[0] : 0;
            if (!port || previewWish(run) !== 'open') return;
            changeRunNews(mine => { mine[id] = { ...news, opened: true }; });
            openPort(port, { target: 'preview' });
        });
    }

    on('ports', openWishedPreviews);
    on('projects', openWishedPreviews);
    on('runs', () => {
        const known = new Set(studioRuns().map(run => run.id));
        unseenRuns().forEach(id => { if (!known.has(id)) unseenRuns().delete(id); });
        sayWhatEndedMeanwhile();
        openWishedPreviews();
    });

    /* ---- Leaving a workspace ---- */

    // Called before the window turns to another workspace.
    function rememberRunsLeft() {
        const count = activeRuns().length;
        state.runsLeft = count ? { count, name: workspaceDisplayLabel() } : null;
    }

    on('workspace', () => {
        const left = state.runsLeft;
        state.runsLeft = null;
        unseenRuns().clear();
        if (left) flashStatus(countedText('codeStudio.runsGoOn', ['1 program goes on in “{{name}}”', '', '{{count}} programs go on in “{{name}}”'], left.count, 0, { name: left.name }), 8000);
    });

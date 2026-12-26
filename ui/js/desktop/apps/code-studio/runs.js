    // The programs AuraGo runs in a workspace: servers, scripts, tests, installations and clones. They belong to the workspace
    // and not to a window, so there is one list for all windows, and closing one ends nothing. This is the only part that
    // talks to /api/code-studio/runs; the output comes through run-stream.js. For the other parts:
    //   studioRuns()            the runs of the workspace as the server describes them, the newest first
    //   findRun(id), activeRuns()
    //   startRun(spec, { first })   { name, kind, command | argv, dir, env, entry, cols, rows } => the run. dir: from the
    //                           workspace on, '' for the root. A refusal is an error with a code for codeText('run', err).
    //                           first(run) is called before anybody else hears of the run. When the answer got lost, the list of
    //                           the server says whether it runs: twins(runs) gets those the browser has started a second time,
    //                           and the error has the code run_unknown while nobody can say
    //   stopRun(id)             asks for the end and resolves at once, with run.stopping
    //   runEnded(id)            resolves with the run once it is over, or once it could not be stopped (RUNS.isActive(run))
    //   forgetRun(id)           takes an ended run off the list, in every window
    //   refreshRuns()           resolves with the list; it never rejects, runsTrouble() has the error
    //   runsTrouble()           why the list may be old, else null
    //   runIsOurs(id)           it was started in this tab of the browser
    //   viewOfRun(run)          what to say about it, see runView() in run-model.js
    //   event 'runs'            the list has changed. { runs }
    //   event 'run-start'       { run }, a run that was not there before
    //   event 'run-exit'        { run }. Both also come from programs in a shell, then with { session, command } and no run
    // The list is read when a workspace opens, when the desktop says that something happened, when the page comes back to the
    // front and after everything that was done here. While nothing happens nothing is asked.

    const RUNS_PATH = '/api/code-studio/runs';
    const RUNS_RETRY_MS = [5000, 15000, 30000];  // while the server does not answer and something may be running
    const RUNS_STOP_LOOK_MS = 3000;              // a stop whose end nobody has told
    const RUNS_LOST_LOOKS_MS = [150, 900, 2500];  // after a start or a stop whose answer never came
    const RUNS_OURS_KEY = 'aurago.codeStudio.ourRuns';
    const RUNS_OURS_MAX = 64;
    const runBooks = new Map();                  // The id of the workspace and its runs
    let runClock = 0;                            // How far the clock of the server is ahead

    function runBook(id = state.workspaceId) {
        if (!runBooks.has(id)) runBooks.set(id, { runs: [], read: false, trouble: null, loading: null, again: false, retry: 0, tries: 0, ends: [], lostStarts: [], forgotten: new Set(), readAt: 0 });
        return runBooks.get(id);
    }

    function studioRuns() { return runBook().runs; }

    function findRun(id) { return studioRuns().find(run => run.id === id) || null; }

    function activeRuns() { return studioRuns().filter(RUNS.isActive); }

    function runsTrouble() { return runBook().trouble; }

    // The runs carry the time of the server. Its answers say what time it is there, to the second.
    function noteServerTime(date) {
        const ahead = Date.parse(date || '') + 500 - Date.now();
        if (Number.isFinite(ahead)) runClock = Math.abs(ahead) < 2000 ? 0 : ahead;
    }

    function runsNow() { return Date.now() + runClock; }

    function viewOfRun(run) {
        const memoryMB = !workspaceIsRemote() && state.containerInfo && state.containerInfo.resources ? Number(state.containerInfo.resources.MemoryMB) || 0 : 0;
        const view = RUNS.runView(run, runsNow(), { memoryMB, say: code => (Object.hasOwn(ERROR_TEXTS, code) ? errorText({ code }) : '') });
        if (!RUNS.isActive(run) || !runsTrouble()) return view;
        const text = tr('codeStudio.runNotKnown', 'Whether it is still running is not known at the moment.');
        return { ...view, state: 'unknown', tone: 'warning', icon: 'warning', word: { text }, detail: { text: errorText(runsTrouble()) }, actions: ['reconnect'] };
    }

    /* ---- The list ---- */

    // While a request is on its way another one waits behind it: the first may have passed the change already.
    function refreshRuns() {
        const instance = state;
        const id = instance.workspaceId;
        const book = runBook();
        clearTimeout(book.retry);
        if (book.loading) {
            book.again = true;
            return book.loading;
        }
        const load = async () => {
            do {
                book.again = false;
                const asked = new Set(book.runs.map(run => run.id));
                const ask = requestsOf(instance);
                const answer = await ask(() => api(RUNS_PATH)).catch(err => err);
                if (answer && answer.code === 'workspace_changed') break;
                book.readAt = Date.now();
                if (answer instanceof Error) runsAreUnknown(id, book, answer);
                else takeRuns(id, book, Array.isArray(answer.runs) ? answer.runs : [], asked);
            } while (book.again && isLiveInstance(instance) && instance.workspaceId === id);
            const missed = book.again || !book.read;
            book.loading = null;
            // The window that was asking has gone. Another one may still show the workspace.
            const other = missed && !book.trouble && windowsOnWorkspace(id).find(window => window !== instance && window.booted);
            if (other) runWithInstance(other, () => { refreshRuns(); });
            return book.runs;
        };
        book.loading = load();
        return book.loading;
    }

    function runsAreUnknown(id, book, err) {
        const known = book.trouble && errorText(book.trouble) === errorText(err);
        book.trouble = err;
        if (!known) tellRuns(id, [], []);
        if (err.status === 401 || !book.runs.some(RUNS.isActive)) return;
        const wait = RUNS_RETRY_MS[Math.min(book.tries, RUNS_RETRY_MS.length - 1)];
        book.tries += 1;
        book.retry = setTimeout(() => { if (!document.hidden) lookForRuns(id); }, wait);
    }

    // asked: the runs that were known when the question was sent. One that has started since is not in the answer, and not lost. One
    // that was taken off the list since may still be in it, and does not come back.
    function takeRuns(id, book, answered, asked) {
        const list = answered.filter(run => !book.forgotten.has(run.id));
        const before = new Map(book.runs.map(run => [run.id, run]));
        const listed = new Set(list.map(run => run.id));
        // The list lives in the memory of AuraGo. When it knows none of the runs of before, AuraGo has started anew, and what
        // was running then has ended with it. What is on the screens here is all there is left of them.
        const restarted = asked.size > 0 && !list.some(run => before.has(run.id));
        const fresh = book.runs.filter(run => !listed.has(run.id) && !asked.has(run.id));
        const lost = book.runs.filter(run => !listed.has(run.id) && asked.has(run.id) && (RUNS.isActive(run) || run.gone || restarted))
            .map(run => (RUNS.isActive(run) ? { ...run, state: 'lost', reason_code: restarted ? 'server_shutdown' : 'exit_unknown', stopping: false, gone: true } : { ...run, gone: true }));
        // An answer that was on its way when a run ended is older than what its stream has said since.
        const runs = fresh.concat(list.map(run => (before.has(run.id) && !RUNS.isActive(before.get(run.id)) && RUNS.isActive(run) ? before.get(run.id) : run)), lost);
        const first = !book.read;
        Object.assign(book, { read: true, trouble: null, tries: 0 });
        const starts = book.lostStarts.splice(0).map(start => ({ ...start, found: LOST.ownStart(list, start.sent) }));
        starts.forEach(({ found }) => { if (found) rememberOurRun(found.run.id); });
        changeRuns(id, book, runs, first);
        starts.forEach(({ found, tell }) => tell(found && found.run));
        runStreamsReturn(id);
    }

    // One run as the server has just described it, in an answer or through its stream.
    function takeRun(id, run) {
        const book = runBook(id);
        const known = book.runs.some(other => other.id === run.id);
        if (book.loading) book.again = true;
        changeRuns(id, book, known ? book.runs.map(other => (other.id === run.id ? run : other)) : [run, ...book.runs]);
    }

    function changeRuns(id, book, list, first = false) {
        const runs = list.map(nameCloneRun);
        const before = new Map(book.runs.map(run => [run.id, run]));
        book.runs = runs;
        const started = first ? [] : runs.filter(run => !before.has(run.id));
        const ended = runs.filter(run => !RUNS.isActive(run) && (before.has(run.id) ? RUNS.isActive(before.get(run.id)) : !first));
        tellRuns(id, started, ended);
        const settled = run => !run || !RUNS.isActive(run) || (RUNS.isIncomplete(run) && !run.stopping);
        book.ends = book.ends.filter(end => {
            const run = runs.find(other => other.id === end.id);
            if (!settled(run)) return true;
            end.done(run || null);
            return false;
        });
    }

    function tellRuns(id, started, ended) {
        windowsOnWorkspace(id).forEach(instance => runWithInstance(instance, () => {
            emit('runs', { runs: studioRuns() });
            started.forEach(run => emit('run-start', { run }));
            ended.forEach(run => emit('run-exit', { run }));
        }));
    }

    /* ---- Starting and ending ---- */

    // request: with it the server can tell a start that was sent twice from a second one.
    async function startRun({ dir = '', ...spec }, { first, twins } = {}) {
        const instance = state;
        const id = instance.workspaceId;
        const ask = requestsOf(instance);
        const request = LOST.requestId(crypto.getRandomValues(new Uint8Array(16)));
        const sent = { ...spec, cwd: projectPath(dir), request };
        const known = new Set(studioRuns().map(run => run.id));
        const sentAt = runsNow();
        let others = [];
        const run = await ask(() => api(RUNS_PATH, { method: 'POST', body: JSON.stringify(sent) })).catch(async err => {
            // It runs, although the window has turned to another workspace meanwhile.
            if (err.sent && err.answer && err.answer.id) takeRun(id, err.answer);
            if (!LOST.isLost(err)) throw err;
            const found = await findLostStart(ask, { ...sent, known, sentAt });
            if (!found) throw err;
            others = found.twins;
            return found.run;
        });
        rememberOurRun(run.id);
        if (first) runWithInstance(instance, () => first(run));
        [...others, run].forEach(one => takeRun(id, one));
        if (others.length && twins) runWithInstance(instance, () => twins(run, others));
        return run;
    }

    // null: AuraGo has answered, and it does not run. A request can still be on its way when the connection breaks, so the list
    // is asked more than once.
    async function findLostStart(ask, sent) {
        let answered = false;
        for (const wait of RUNS_LOST_LOOKS_MS) {
            await new Promise(resolve => setTimeout(resolve, wait));
            const answer = await ask(() => api(RUNS_PATH)).catch(err => {
                if (err.code === 'workspace_changed') throw err;
                return null;
            });
            answered = !!answer;
            const found = answer && LOST.ownStart(answer.runs || [], sent);
            if (found) return found;
        }
        if (answered) return null;
        throw Object.assign(new Error('Nobody knows whether it runs'), { code: 'run_unknown', sent });
    }

    // For a start that ended with run_unknown: tell(run) once the list has been read again, with null when it does not run.
    function awaitLostStart(err, tell) {
        runBook().lostStarts.push({ sent: err.sent, tell: bind(tell) });
        lookForRuns(state.workspaceId);
    }

    // done(run): whether the list says that it has been carried out. Then the lost answer is of no interest any more.
    async function lookAfterLost(ask, instance, runId, done) {
        for (const wait of RUNS_LOST_LOOKS_MS) {
            await new Promise(resolve => setTimeout(resolve, wait));
            await ask(refreshRuns);
            if (runWithInstance(instance, runsTrouble)) continue;
            return done(runWithInstance(instance, () => findRun(runId)));
        }
        return false;
    }

    async function stopRun(runId) {
        const instance = state;
        const id = instance.workspaceId;
        const ask = requestsOf(instance);
        const send = () => ask(() => api(`${RUNS_PATH}/${encodeURIComponent(runId)}/stop`, { method: 'POST' }));
        const run = await send().catch(async err => {
            if (err.status === 404) lookForRuns(id); // It is off the list, so there is nothing left to stop.
            if (!LOST.isLost(err)) throw err;
            if (await lookAfterLost(ask, instance, runId, found => !found || found.stopping || !RUNS.isActive(found))) return runWithInstance(instance, () => findRun(runId));
            return send(); // It does no harm to ask for an end twice.
        });
        if (run) takeRun(id, run);
        return run;
    }

    function runEnded(runId) {
        const id = state.workspaceId;
        const book = runBook();
        const run = findRun(runId);
        if (!run || !RUNS.isActive(run) || (RUNS.isIncomplete(run) && !run.stopping)) return Promise.resolve(run);
        return new Promise(done => {
            const end = { id: runId, done };
            book.ends.push(end);
            const look = () => {
                if (!book.ends.includes(end)) return;
                if (!windowsOnWorkspace(id).length) {
                    book.ends.splice(book.ends.indexOf(end), 1);
                    done(null);
                    return;
                }
                lookForRuns(id);
                setTimeout(look, RUNS_STOP_LOOK_MS);
            };
            setTimeout(look, RUNS_STOP_LOOK_MS);
        });
    }

    async function forgetRun(runId) {
        const instance = state;
        const id = instance.workspaceId;
        const run = findRun(runId);
        if (!run) return;
        if (!run.gone) {
            const ask = requestsOf(instance);
            const send = () => ask(() => api(`${RUNS_PATH}/${encodeURIComponent(runId)}`, { method: 'DELETE' })).catch(err => { if (err.status !== 404) throw err; });
            await send().catch(async err => {
                if (!LOST.isLost(err)) throw err;
                if (!await lookAfterLost(ask, instance, runId, found => !found || found.gone)) await send();
            });
        }
        const book = runBook(id);
        if (book.loading) book.again = true;
        book.forgotten.add(runId);
        changeRuns(id, book, book.runs.filter(other => other.id !== runId));
    }

    /* ---- What this tab has started ---- */

    function ourRuns() {
        try {
            const ids = JSON.parse(sessionStorage.getItem(RUNS_OURS_KEY) || '[]');
            return Array.isArray(ids) ? ids : [];
        } catch (_) {
            return [];
        }
    }

    function runIsOurs(id) { return ourRuns().includes(id); }

    function rememberOurRun(id) {
        try { sessionStorage.setItem(RUNS_OURS_KEY, JSON.stringify([...ourRuns().filter(other => other !== id), id].slice(-RUNS_OURS_MAX))); } catch (_) { /* Then a notice may be missing after a reload. */ }
    }

    /* ---- When to look ---- */

    function lookForRuns(id) {
        const instance = windowsOnWorkspace(id).find(window => window.booted);
        if (instance) runWithInstance(instance, () => { refreshRuns(); });
    }

    function lookForAllRuns(least = 0) {
        const shown = new Set(Array.from(instances.values()).filter(instance => instance.booted).map(instance => instance.workspaceId));
        shown.forEach(id => { if (Date.now() - runBook(id).readAt >= least) lookForRuns(id); });
    }

    // Nobody shows the workspace any more. What has started there goes on, and is read again when somebody comes back.
    function forgetUnusedRuns() {
        runBooks.forEach((book, id) => {
            if (windowsOnWorkspace(id).length) return;
            clearTimeout(book.retry);
            runBooks.delete(id);
        });
    }

    document.addEventListener('aurago:code-studio-run', event => lookForRuns(String(event.detail && event.detail.workspace || WS_MODEL.LOCAL_ID)));
    // The connection of the desktop has come back or the rules have changed: events may be missing.
    document.addEventListener('aurago:desktop-policy', () => lookForAllRuns());
    document.addEventListener('visibilitychange', () => { if (!document.hidden) lookForAllRuns(1000); });
    window.addEventListener('online', () => lookForAllRuns());

    on('workspace', () => {
        forgetUnusedRuns();
        emit('runs', { runs: studioRuns() }); // what other windows know already
        refreshRuns();
    });

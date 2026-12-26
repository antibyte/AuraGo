    // Starting tests, whoever asks for it: a command, a row, the line above a test or a file that was saved.
    //   testRequests(scope)     what a scope means: [{ owner, scope, name }], one for each tool that has to run
    //   A start always takes the same way: the tests wait from the click on, everything is saved, the last run of the same project
    //   ends, the new one starts. Several tools run one after the other. A second wish takes the place of the first one.

    const TEST_SAVE_MS = 400;
    const TEST_LOOK_ROUNDS = 3;            // A search that began before the change says nothing about it.
    const TEST_NO_CODE = /\.(?:md|markdown|txt|rst|adoc|log|png|jpe?g|gif|svg|webp|ico|pdf)$/i;

    /* ---- What a scope means ---- */

    function testRequests(scope) {
        const { owners, model } = testBook();
        const { project = null, owner = '', files = null, tests = null, failed = false, all = false } = scope || {};
        let mine = owners.filter(one => (owner ? one.key === owner : !project || one.dir === project.dir));
        if (files) {
            return mine.map(one => ({ owner: one, scope: { files: files.filter(file => testOwnerOf(file) === one).map(file => (one.dir ? file.slice(one.dir.length + 1) : file)) } }))
                .filter(request => request.scope.files.length).map(namedTestRequest);
        }
        if (tests) return mine.slice(0, 1).map(one => namedTestRequest({ owner: one, scope: { tests, failed } }));
        if (failed) {
            return mine.map(one => ({ owner: one, scope: { tests: model.failed(one.key).map(model.testOf), failed: true } })).filter(request => request.scope.tests.length).map(namedTestRequest);
        }
        if (!owner && !project && !all) {
            const active = activeProject();
            const own = active ? mine.filter(one => one.dir === active.dir) : [];
            if (own.length) mine = own;
        }
        return mine.map(one => namedTestRequest({ owner: one, scope: null }));
    }

    // The name stands in the results, in the bar and in the list of the server.
    function namedTestRequest(request) {
        const { owner, scope } = request;
        let name = tr('codeStudio.testsAllName', 'All tests');
        if (scope && scope.failed) name = tr('codeStudio.testsFailedName', 'Failed tests');
        else if (scope && scope.files) name = scope.files.length === 1 ? baseName(scope.files[0]) : tr('codeStudio.testsFilesName', 'Tests in {{count}} files', { count: formatNumber(scope.files.length) });
        else if (scope) name = scope.tests.length === 1 ? scope.tests[0].name : tr('codeStudio.testsSomeName', '{{count}} tests', { count: formatNumber(scope.tests.length) });
        const label = testBook().owners.length > 1 ? testOwnerLabel(owner) : '';
        return { ...request, name: [shownName(name, 90), label].filter(Boolean).join(' · ') };
    }

    // The project, and the tool when the project has several.
    function testOwnerLabel(owner) {
        const { owners } = testBook();
        const project = shownName(PROJECTS.projectLabel(owner.project, studioProjects()));
        const others = owners.filter(other => other.dir === owner.dir);
        return RUNS.cleanLabel(others.length > 1 || owner.whole ? `${project} (${owner.runner.label})` : project, 60);
    }

    // The innermost test the caret is in, in a test file outside of any test the whole file. null in any other file.
    function testAtCursor() {
        const tab = activeTab();
        const owner = isSourceTab(tab) ? testOwnerOf(tab.path) : null;
        const doc = owner && tabDoc(tab);
        if (!doc) return null;
        const path = codeStudioDesktopPath(tab.path);
        const file = owner.dir ? path.slice(owner.dir.length + 1) : path;
        const texts = doc.toString().split('\n');
        const tests = TEST_SCAN.testsInLines(owner.runner, texts.map((text, at) => ({ file, line: at + 1, text })));
        const view = focusedEditorView(tab);
        const line = view && view.state && view.state.doc ? view.state.doc.lineAt(view.state.selection.main.head).number : 1;
        const found = TEST_SCAN.testAtLine(tests, texts, line);
        return found ? { owner: owner.key, tests: [found] } : { files: [path] };
    }

    /* ---- Why not ---- */

    function testsReason() {
        const book = testBook();
        if (!canWrite()) return tr('codeStudio.readOnlyReason', 'The desktop is read-only.');
        if (book.owners.length) return '';
        return (book.isKnown || book.error) && !book.seeks ? tr('codeStudio.testsNone', 'No tests found yet.') : tr('codeStudio.testsLooking', 'Looking for tests…');
    }

    function testCommandReason(id) {
        const reason = testsReason();
        if (reason || id === 'tests-all' || id === 'tests-on-save') return reason;
        const book = testBook();
        if (id === 'tests-failed') return book.model.failed().length || book.lastScope !== undefined ? '' : tr('codeStudio.testsNoneFailed', 'No test has failed.');
        const tab = activeTab();
        const owner = isSourceTab(tab) ? testOwnerOf(tab.path) : null;
        if (!owner) return tr('codeStudio.testsNotInFile', 'There are no tests in this file.');
        return owner.whole ? tr('codeStudio.testsWhole', 'This tool reports no single tests.') : '';
    }

    /* ---- Starting ---- */

    async function runTests(scope, { reveal = true, reason = '' } = {}) {
        const instance = state;
        const book = testBook();
        const isSave = reason === 'save';
        if (!await testsAreReadFor(scope)) return null;
        return runWithInstance(instance, () => startTests(book, scope, { reveal, isSave }));
    }

    // Resolves with false when the window has turned to another workspace meanwhile.
    async function testsAreReadFor(scope) {
        const instance = state;
        const book = testBook();
        for (let round = 0; round < TEST_LOOK_ROUNDS && runWithInstance(instance, () => testsAreUnread(book, scope)); round += 1) {
            await runWithInstance(instance, () => book.seeks || book.loading || findTests());
            if (!isLiveInstance(instance) || instance.workspaceId !== book.id) return false;
        }
        return true;
    }

    // Nothing was read yet, or what is asked for is newer than the list: a project that was made a moment ago.
    function testsAreUnread(book, scope) {
        if (!canWrite()) return false;
        if (!book.isKnown && !book.error || book.seeks) return true;
        const isByPlace = !scope || !scope.failed && !scope.tests;
        return isByPlace && !!(book.loading || book.isStale) && !testRequests(scope).length;
    }

    function startTests(book, scope, { reveal, isSave }) {
        const why = testsReason();
        let requests = why ? [] : testRequests(scope);
        // Without a failure "Failed tests again" does what was done last.
        if (!why && !requests.length && scope && scope.failed) requests = testRequests(book.lastScope || null);
        if (!requests.length) {
            if (!isSave) flashStatus(why || tr('codeStudio.testsNotInFile', 'There are no tests in this file.'), 4000);
            return Promise.resolve(null);
        }
        const key = JSON.stringify(requests.map(({ owner, scope: some }) => [owner.key, some && (some.files || some.tests.map(test => test.id))]));
        if (book.wish && book.wish.key === key && !book.wish.hasStarted) return book.wish.started;
        if (!isSave) {
            if (!scope || !scope.failed) book.lastScope = scope || null;
            requests.forEach(({ owner, scope: some, name }) => { if (!some || !some.failed) book.scopes.set(owner.key, { scope: some, name }); });
        }
        return wishForTests(book, requests, { key, reveal, isSave });
    }

    function wishForTests(book, requests, { key, reveal, isSave }) {
        const wish = book.wish = { key, isSave, hasStarted: false, records: [] };
        wish.started = new Promise(done => { carryOutTestWish(book, wish, requests, { reveal, isSave }, done).then(() => done(null)); });
        return wish.started;
    }

    // first(run) is called for the first run that starts. Nothing is thrown.
    async function carryOutTestWish(book, wish, requests, { reveal, isSave }, first) {
        const instance = state;
        const ask = requestsOf(instance);
        const isWanted = () => ask.here() && book.wish === wish;
        // They wait from now on, so the click is seen at once.
        const records = wish.records = requests.map(({ owner, scope, name }) => newTestRecord(book, owner, scope, { name, isSave }));
        if (!isSave) book.turn += 1;    // What was chosen belongs to the results before.
        records.forEach(record => { record.turn = book.turn; });
        showTests(book.id);
        // Behind the click: with thousands of tests the one is as much work as the other.
        if (reveal) runWithInstance(instance, () => setTimeout(bind(() => showView('test-results'))));
        try {
            if (!isSave && !await saveForRun(instance, saveAllFiles) || !isWanted()) return;
            const texts = openTestTexts(book.id);
            records.forEach(record => { record.texts = texts; });
            await runWithInstance(instance, testsAreRead);
            for (const [at, record] of records.entries()) {
                if (!isWanted()) return;
                const { owner, scope } = requests[at];
                if (!await runWithInstance(instance, () => endTestsOf(owner, ask, { isSave, again: () => wishForTests(book, requests, { key: wish.key, reveal, isSave: false }) })) || !isWanted()) return;
                const run = await runWithInstance(instance, () => startTestRun(book, record, owner, scope, ask));
                if (!run) return;
                wish.hasStarted = true;
                first(run);
                if (at === records.length - 1) return;
                const ended = await ask(() => runEnded(run.id));
                if (!ended || ended.state !== 'exited') return;    // Whoever stops the first one means all of them.
            }
        } catch (err) {
            if (err.code !== 'workspace_changed') reportExtensionError('starting tests', err);
        } finally {
            records.filter(record => !record.id && !record.isOver).forEach(record => {
                record.isOver = true;
                book.model.cancel(record);
            });
            if (book.wish === wish) book.wish = null;
            showTests(book.id);
        }
    }

    // Two runs of a project would write into the same files and take each other's ports.
    async function endTestsOf(owner, ask, { isSave, again }) {
        const instance = state;
        const mine = studioRuns().filter(run => run.kind === 'test' && codeStudioDesktopPath(run.cwd) === owner.dir);
        // See holdForRest() in run-control.js.
        const holds = run => {
            if (!RUNS.isActive(run) && (!RUNS.mayGoOn(run) || runRestsSeen().has(run.id))) return false;
            if (isSave) return true;
            const { word, detail } = viewOfRun(run);
            const anyway = { id: 'tests-anyway', icon: 'run', label: runActionText('anyway'), run: () => { runRestsSeen().add(run.id); again(); } };
            sayTestsNotStarted([runText(word), runText(detail)].filter(Boolean).join(' '), RUNS.isActive(run) ? [] : [anyway]);
            return true;
        };
        const rest = mine.find(run => !RUNS.isActive(run) && RUNS.mayGoOn(run) && !runRestsSeen().has(run.id));
        if (rest && holds(rest)) return false;
        for (const run of mine.filter(RUNS.isActive)) {
            try {
                if (!run.stopping) await ask(() => stopRun(run.id));
            } catch (err) {
                if (err.code === 'workspace_changed') return false;
                if (err.status !== 404) {
                    runWithInstance(instance, () => sayTestsNotStarted(codeText('run', err)));
                    return false;
                }
            }
            const ended = await ask(() => runEnded(run.id));
            if (ended && runWithInstance(instance, () => holds(ended))) return false;
        }
        return true;
    }

    async function startTestRun(book, record, owner, scope, ask) {
        const instance = state;
        // The tests may have changed with the files that were just saved.
        const now = book.owners.find(other => other.key === owner.key);
        const known = scope ? book.model.known(owner.key) : [];
        const command = now && TESTS.testCommand(now.runner, now.project, scope && { ...scope, known });
        if (!command) {
            sayTestsNotStarted(tr('codeStudio.testsCannotOne', '{{tool}} cannot run just these tests.', { tool: owner.runner.label }));
            return null;
        }
        try {
            return await ask(() => startRun({ name: record.name, kind: 'test', command: command.command, dir: now.dir, env: command.env, entry: command.entry }, {
                first: run => followTestRun(book, record, run, command.context)
            }));
        } catch (err) {
            if (err.code !== 'workspace_changed' && !record.isSave) {
                runWithInstance(instance, () => (err.code === 'run_unknown' ? sayRunUnknown({ name: record.name }, err) : sayTestsNotStarted(codeText('run', err))));
            }
            return null;
        }
    }

    function sayTestsNotStarted(detail, actions = []) {
        showNotice({ text: tr('codeStudio.testsNotStarted', 'The tests were not started'), detail, tone: 'danger', actions, stays: actions.length > 0 });
    }

    // What waits for its turn does not start any more.
    async function stopTests() {
        const book = testBook();
        book.wish = null;
        const active = activeRuns().filter(run => run.kind === 'test' && !run.stopping);
        await Promise.all(active.map(stopStudioRun));
    }

    /* ---- With every save ---- */

    function testsRunOnSave(instance = state) { return !!instance.testsOnSave[instance.workspaceId]; }

    function toggleTestsOnSave() {
        const isOn = !testsRunOnSave();
        windowsOnWorkspace(state.workspaceId).forEach(instance => runWithInstance(instance, () => {
            if (isOn) state.testsOnSave[state.workspaceId] = true;
            else delete state.testsOnSave[state.workspaceId];
            saveState();
            refreshHeads();
        }));
        flashStatus(isOn ? tr('codeStudio.testsOnSaveOn', 'Tests run with every save from now on') : tr('codeStudio.testsOnSaveOff', 'Tests no longer run with every save'), 4000);
    }

    function testsAfterSave(path) {
        const book = testBook();
        if (!testsRunOnSave() || !canWrite() || TEST_NO_CODE.test(path)) return;
        book.savedFiles.add(codeStudioDesktopPath(path));
        clearTimeout(book.saves);
        book.saves = setTimeout(bind(runSavedTests), TEST_SAVE_MS);
    }

    function runSavedTests() {
        const book = testBook();
        // Tests somebody has asked for go on to their end, and what was saved meanwhile is tested behind them.
        const isBusy = book.wish && !book.wish.isSave || [...book.runs.values()].some(record => !record.isOver && !record.isSave && !record.isQuiet);
        if (isBusy || !book.savedFiles.size || !testsRunOnSave()) return;
        const files = [...book.savedFiles];
        book.savedFiles.clear();
        const project = PROJECTS.projectOf(files[files.length - 1], book.owners.map(owner => owner.project));
        const owner = project && book.owners.find(one => one.dir === project.dir);
        if (owner) runTests(scopeAfterSave(book, owner, files[files.length - 1]), { reveal: false, reason: 'save' });
    }

    // For Go the package of the file. Otherwise what was asked for last, or the file itself when it has tests.
    function scopeAfterSave(book, owner, path) {
        const folder = path.slice(0, path.lastIndexOf('/') + 1);
        const own = [...book.files].filter(([, one]) => one === owner).map(([file]) => file);
        const near = owner.runner.id === 'go' ? own.filter(file => file.startsWith(folder) && !file.slice(folder.length).includes('/')) : [];
        if (near.length) return { files: near };
        const last = book.scopes.get(owner.key);
        if (last) return { owner: owner.key, ...(last.scope && last.scope.files ? { files: last.scope.files.map(file => joinNames(owner.dir, file)) } : last.scope) };
        return own.includes(path) ? { files: [path] } : { owner: owner.key };
    }

    on('file-save', ({ path }) => testsAfterSave(path));

    registerStudioCommands('run', [
        ['tests-cursor', () => tr('codeStudio.testsCursor', 'Run test at cursor'), {
            writes: true, why: () => testCommandReason('tests-cursor'), when: () => !testCommandReason('tests-cursor'), icon: 'test', shortcut: 'F4', run: () => runTests(testAtCursor())
        }],
        ['tests-file', () => tr('codeStudio.testsFile', 'Run tests of this file'), {
            writes: true, why: () => testCommandReason('tests-file'), when: () => !testCommandReason('tests-file'), icon: 'run-file', run: () => runTests({ files: [codeStudioDesktopPath(activeTab().path)] })
        }],
        ['tests-all', () => tr('codeStudio.testsAll', 'Run all tests'), {
            writes: true, why: () => testCommandReason('tests-all'), when: () => !testCommandReason('tests-all'), icon: 'run-all', run: () => runTests(null)
        }],
        ['tests-failed', () => tr('codeStudio.testsFailed', 'Run failed tests again'), {
            writes: true, why: () => testCommandReason('tests-failed'), when: () => !testCommandReason('tests-failed'), icon: 'run-failed', shortcut: 'Shift+F4', run: () => runTests({ failed: true })
        }],
        ['tests-on-save', () => tr('codeStudio.testsOnSave', 'Run tests on save'), {
            writes: true, why: () => testCommandReason('tests-on-save'), when: () => !testCommandReason('tests-on-save'), icon: 'save', checked: () => testsRunOnSave(), run: () => toggleTestsOnSave()
        }]
    ]);

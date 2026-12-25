    // Following the runs of tests: their output becomes results in the book of the workspace, see tests-find.js. tests-start.js
    // starts them. For the other parts:
    //   lastTestRecords()    the last run of each tool, the newest first: what test-model.js calls a run, with
    //                        { id, name, text, dropped, phase, hasGap, isSave, isReplay, ended }, dropped: so many
    //                        letters of the beginning are no longer in text
    //   testRunOf(record)    what the server says about it, or null
    //   testsAreRunning()    somebody has asked for tests, and they have not come to their end
    //   repeatTests(record)  the same tests again
    //   testOutputIsRead(record)   resolves with true when everything the run has written is in the results
    //   testRunNote(record)  why its results are not the whole truth: { text, tone }, or null
    // One window reads for all that show the workspace. When it goes, another one reads on from the same byte. After a reload the
    // last run of everything is read once more, and what ran after it: the server keeps the output for an hour.

    const TEST_TEXT_MAX = 512 * 1024;
    const TEST_BACKLOG_MAX = 64 * 1024 * 1024;   // A program that writes faster than the page reads has to wait for it.
    const TEST_REPLAYS = 6;
    const TEST_KEEP = 3;                         // ended runs of a tool beside the last one of everything
    const TEST_STREAM_WAIT_MS = 2000;            // for a connection that another view needed more
    const TEST_PROBLEMS = 'tests';               // the source of what does not compile, in the list of problems

    function newTestRecord(book, owner, scope, more = {}) {
        const { isReplay = false, order } = more;
        const record = book.model.begin(owner.key, scope, { isQuiet: isReplay, ...(order ? { order } : {}) });
        return Object.assign(record, { id: '', name: '', text: '', dropped: 0, phase: '', hasGap: false, isUnread: false, isSave: false, isReplay: false, isSoft: !!more.isSave, ended: null, texts: null, stream: null, reader: null, isResting: false, problems: [], done: null }, more);
    }

    function lastTestRecords() { return [...testBook().last.values()].sort((a, b) => (a.order === b.order ? 0 : a.order < b.order ? 1 : -1)); }

    function testRunOf(record) { return findRun(record.id) || record.ended; }

    function testsAreRunning() {
        const book = testBook();
        return !!book.wish || [...book.runs.values()].some(record => !record.isOver && !record.isQuiet);
    }

    /* ---- Reading a run ---- */

    // Called before anybody else hears of the run, so that nobody takes it for one that has to be found.
    function followTestRun(book, record, run, context) {
        const begun = Date.parse(run.started_at || '');
        Object.assign(record, { id: run.id, context, order: Number.isFinite(begun) ? begun : Date.now() });
        record.end = new Promise(done => { record.done = done; });
        record.decoder = new TextDecoder();
        record.reader = TEST_EVENTS.createTestFeed(TEST_EVENTS.createTestParser(context.format, context), result => takeTestResult(book, record, result));
        book.runs.set(run.id, record);
        const last = book.last.get(record.key);
        if (!last || last.order <= record.order) book.last.set(record.key, record);
        openTestStream(book, record, run, 0);
        // The first results can be far away. Then the line above the list says what is going on.
        if (RUNS.isActive(run)) setTimeout(() => { if (!record.isOver) showTests(book.id); }, Math.max(0, RUN_QUIET_MS + 100 - (RUNS.lasted(run, runsNow()) || 0)));
        return record;
    }

    function openTestStream(book, record, run, from) {
        const instance = state;
        const isMine = stream => record.stream === stream && !record.ended;
        const stream = record.stream = openRunStream(run, {
            from,
            onBytes: bytes => {
                if (!isMine(stream)) return;
                record.reader.push(record.decoder.decode(bytes, { stream: true }));
                if (record.reader.waiting() < TEST_BACKLOG_MAX) return;
                record.isResting = true;
                stream.park();
            },
            onGap: () => {
                if (!isMine(stream)) return;
                record.decoder = new TextDecoder();
                record.hasGap = true;
                record.reader.gap();
            },
            onExit: ended => { if (isMine(stream)) endTestRecord(record, ended); },
            onPhase: phase => {
                record.phase = phase;
                if (phase === 'gone' && isMine(stream)) endTestRecord(record, { ...run, ...findRun(run.id) }, true);
                // Eight connections are all there are. Somebody has taken this one.
                if (phase === 'parked' && !record.isResting) setTimeout(bindInstance(instance, () => { if (isMine(stream) && !record.isResting) stream.again(); }), TEST_STREAM_WAIT_MS);
                showTests(book.id);
            }
        });
    }

    // isUnread: its output did not come to the end here, so nothing is known about the rest.
    function endTestRecord(record, run, isUnread = false) {
        if (record.ended) return;
        record.ended = isUnread ? { ...run, state: 'lost' } : run;
        record.isUnread = isUnread;
        record.reader.push(record.decoder.decode());
        record.reader.end({ state: run.state, exit_code: run.exit_code });
    }

    function takeTestResult(book, record, { events, text, isAtEnd }) {
        events.forEach(event => book.model.apply(record, event));
        if (text) keepTestText(record, text);
        if (record.isResting && record.reader.waiting() < TEST_BACKLOG_MAX / 8) {
            record.isResting = false;
            record.stream.again();
        }
        if (isAtEnd) finishTestRecord(book, record);
        showTests(book.id);
    }

    // The end says the most, so the beginning goes when it gets too long.
    function keepTestText(record, text) {
        record.text += text;
        if (record.text.length <= 2 * TEST_TEXT_MAX) return;
        const whole = record.text.length;
        record.text = record.text.slice(-TEST_TEXT_MAX);
        record.text = record.text.slice(record.text.indexOf('\n') + 1);
        record.dropped += whole - record.text.length;
    }

    function finishTestRecord(book, record) {
        const { ended } = record;
        const owner = book.owners.find(one => one.key === record.key);
        const isWhole = !!owner && owner.whole;
        // A signal has ended a tool that names no tests: that says nothing about them.
        const isComplete = ended.state === 'exited' && !(isWhole && ended.exit_code >= 126);
        if (isWhole && !record.isSave) book.problems.set(record.key, parseDiagnosticOutput(record.text, TEST_PROBLEMS, projectPath(owner.dir)).filter(problem => problem.file));
        else if (isWhole && ended.exit_code === 0) book.problems.delete(record.key);
        book.model.finish(record, { isComplete, exitCode: Number.isInteger(ended.exit_code) && ended.state !== 'stopped' ? ended.exit_code : null });
        record.stream.close();
        Object.assign(record, { reader: null, decoder: null });
        record.done();
        const [instance] = windowsOnWorkspace(book.id);
        if (!instance) return;
        runWithInstance(instance, () => {
            forgetOldTestRuns(book, record);
            if (book.savedFiles.size) runSavedTests();
        });
    }

    // The server keeps the last ended runs of a workspace. Tests with every save would push everything else out.
    function forgetOldTestRuns(book, record) {
        const ofOwner = [...book.runs.values()].filter(other => other.key === record.key && other.isOver && other !== book.last.get(record.key)).sort((a, b) => b.order - a.order);
        const isAll = other => !other.scope;
        const newestWhole = [...ofOwner, book.last.get(record.key)].filter(other => other && isAll(other)).sort((a, b) => b.order - a.order)[0];
        const covered = other => newestWhole && other.order < newestWhole.order;
        const kept = ofOwner.filter(other => other !== newestWhole && !covered(other)).slice(0, TEST_KEEP);
        ofOwner.filter(other => other !== newestWhole && !kept.includes(other)).forEach(other => {
            book.runs.delete(other.id);
            forgetRun(other.id).catch(() => { /* Then the server drops it when it needs the place. */ });
        });
        ofOwner.forEach(other => { if (other !== newestWhole) Object.assign(other, { text: '', texts: null }); });
    }

    /* ---- Runs that are there already ---- */

    function testOwnerOfRun(book, run) {
        const dir = codeStudioDesktopPath(run.cwd);
        const key = TESTS.testEntryKey(run.entry);
        return key ? book.owners.find(owner => owner.dir === dir && 'test:' + owner.runner.id === key) || null : null;
    }

    function isWholeTestRun(owner, run) {
        const command = TESTS.testCommand(owner.runner, owner.project, null);
        return !!command && command.command === run.command;
    }

    // Called whenever the list of runs or the tests have changed, in one window of the workspace.
    function followTestRuns() {
        const book = testBook();
        if (!book.isKnown || windowsOnWorkspace(book.id)[0] !== state) return;
        book.runs.forEach(record => {
            if (record.isOver || record.ended) return;
            const run = findRun(record.id);
            if (record.stream.closed && run) openTestStream(book, record, run, record.stream.model.offset);    // Its window has gone.
            else if (!run || !RUNS.isActive(run) && ['refused', 'gone'].includes(record.phase)) endTestRecord(record, run || { id: record.id, state: 'lost' }, true);
        });
        const found = studioRuns().filter(run => run.kind === 'test' && !book.runs.has(run.id) && !book.seen.has(run.id)).map(run => ({ run, owner: testOwnerOfRun(book, run) })).filter(({ owner }) => owner);
        book.owners.forEach(owner => {
            const own = found.filter(one => one.owner === owner).map(({ run }) => run).sort((a, b) => (Date.parse(a.started_at) || 0) - (Date.parse(b.started_at) || 0));
            const last = book.last.get(owner.key);
            const wholeAt = own.map(run => isWholeTestRun(owner, run)).lastIndexOf(true);
            own.forEach((run, at) => {
                book.seen.add(run.id);
                const isOld = at < wholeAt || last && !last.scope && (Date.parse(run.started_at) || 0) < last.order;
                if (RUNS.isActive(run) || !isOld && (at === wholeAt || at >= own.length - TEST_REPLAYS)) replayTestRun(book, owner, run);
            });
        });
        readNextReplay(book);
        if (testsAreRunning()) showTests(book.id);    // A stop has begun, or has not worked.
    }

    function replayTestRun(book, owner, run) {
        const isWhole = isWholeTestRun(owner, run);
        const read = () => {
            const isReplay = !RUNS.isActive(run);
            const record = newTestRecord(book, owner, isWhole ? null : { tests: [] }, { name: shownName(run.name, 120), isReplay, order: Date.parse(run.started_at || '') || 1 });
            followTestRun(book, record, run, TESTS.testContextOf(run, owner.project));
            return record.end;
        };
        // What still runs comes first, the old ones one after the other.
        if (RUNS.isActive(run)) read();
        else book.replays.push(read);
    }

    function readNextReplay(book) {
        if (book.reading || !book.replays.length) return;
        const [instance] = windowsOnWorkspace(book.id);
        if (!instance) return;
        book.reading = runWithInstance(instance, book.replays.shift()).then(() => {
            book.reading = null;
            showTests(book.id);
            readNextReplay(book);
        });
    }

    function testsAreFound() { followTestRuns(); }

    // The end of a run is known before its last words are read. A run that goes on is not waited for: what has ended in it has
    // said everything. false: the output did not come, so nobody should build on it.
    async function testOutputIsRead(record) {
        const instance = state;
        const here = sameWorkspace(instance);
        if (RUNS.isActive(findRun(record.id))) return true;
        const slow = setTimeout(bind(() => flashStatus(tr('codeStudio.runOutputReading', 'The output is still being read…'), 4000)), RUN_WAIT_SAID_MS);
        for (let left = RUN_OUTPUT_WAIT_MS; left > 0 && here() && !record.isOver; left -= 40) await new Promise(resolve => setTimeout(resolve, 40));
        clearTimeout(slow);
        return here() && record.isOver && !record.isUnread;
    }

    /* ---- What has to be said about a run ---- */

    // Incomplete first: nobody should take the results for all there is.
    function testRunNote(record) {
        const run = testRunOf(record);
        const word = text => tr('codeStudio.testsIncomplete', 'Incomplete: {{reason}}', { reason: text });
        const why = () => {
            const { word: what, detail } = viewOfRun(run);
            return [runText(what), runText(detail)].filter(Boolean).map(part => part.replace(/[\p{L}\p{N})]$/u, '$&.')).join(' ');
        };
        if (!record.isOver) {
            const { model } = record.stream || {};
            const isAway = model && ['waiting', 'asking'].includes(model.phase) && model.attempt > 0;
            if (isAway) return { text: tr('codeStudio.testsOffline', 'Waiting for the connection. The tests go on without it.'), tone: 'warning' };
            if (run && run.reason_code && !run.stopping) return { text: why(), tone: 'warning' };    // It could not be stopped.
            const refused = model ? runStreamText(record.stream) : '';
            return refused ? { text: refused, tone: 'warning' } : record.hasGap ? { text: word(tr('codeStudio.testsPartMissing', 'A part of the output is missing.')), tone: 'warning' } : null;
        }
        if (record.isComplete) return null;
        if (record.hasGap) return { text: word(tr('codeStudio.testsPartMissing', 'A part of the output is missing.')), tone: 'warning' };
        if (run && (run.state === 'stopped' || run.exit_code === 130) && !run.reason_code) return { text: word(tr('codeStudio.testsWereStopped', 'The run was stopped.')), tone: 'warning' };
        if (run && run.reason_code) return { text: word(why()), tone: 'warning' };
        if (record.isUnread) return { text: word(tr('codeStudio.testsUnread', 'The output could not be read to its end.')), tone: 'warning' };
        return { text: word(tr('codeStudio.testsBrokenOff', 'The run did not come to its end.')), tone: 'warning' };
    }

    // The tool could not run just what was asked for.
    function testAskedText(record) {
        switch (record.context && record.scope ? record.context.asked : '') {
            case 'name': return tr('codeStudio.testsAskedName', 'Other tests of the same name ran as well.');
            case 'around': return tr('codeStudio.testsAskedAround', 'The test around it ran as a whole.');
            case 'file': return tr('codeStudio.testsAskedFile', 'The whole file ran.');
            case 'files': return tr('codeStudio.testsAskedFiles', 'Files with a similar path ran as well.');
            case 'package': return tr('codeStudio.testsAskedPackage', 'The whole package ran.');
            case 'all': return tr('codeStudio.testsAskedAll', 'All tests ran.');
            default: return '';
        }
    }

    /* ---- Again ---- */

    function repeatTests(record) {
        const { model } = testBook();
        const { key, scope } = record;
        // After a reload nobody knows what was asked for, only what it has said.
        const said = () => model.known(key).filter(test => { const node = model.test(key, test.id); return node.result && node.result.run === record; });
        if (!scope || scope.tests && !scope.tests.length && !said().length) return runTests({ owner: key });
        const owner = testBook().owners.find(one => one.key === key);
        if (scope.files) return runTests({ owner: key, files: scope.files.map(file => joinNames(owner ? owner.dir : '', file)) });
        return runTests({ owner: key, tests: scope.tests.length ? scope.tests : said() });
    }

    /* ---- What does not compile ---- */

    // It goes to the other problems until a run has looked at the same place again. A test that fails is no problem of the source.
    // What does not compile while somebody types is no news, but it does not take away either what was said before.
    function showTestProblems() {
        const book = testBook();
        const said = book.owners.flatMap(owner => {
            const notices = book.model.notices(owner.key).filter(notice => !TEST_NOTICES.isSoft(notice));
            return [...(book.problems.get(owner.key) || []), ...notices.filter(({ code, path, line }) => ['build_failed', 'collection_error'].includes(code) && path && line)
                .map(({ path, line, text }) => ({ file: projectPath('', path), line, column: 1, severity: 'error', message: text, source: TEST_PROBLEMS }))];
        });
        const signature = JSON.stringify(said);
        if ((state.testProblems || '[]') === signature) return;
        state.testProblems = signature;
        setProblems([...(state.problems || []).filter(problem => problem.source !== TEST_PROBLEMS), ...said]);
    }

    // Their results have a view of their own, so they have no row among the programs.
    setRunPlace('test', {
        has: run => !!TESTS.testEntryKey(run.entry),
        isQuiet: run => !!(testBook().runs.get(run.id) || {}).isSave,
        show(run, options) {
            const record = testBook().runs.get(run.id);
            showTestResult(record ? testRunKey(record) : '', options);
        }
    });
    const TEST_NOTICE_WAIT_MS = 5000;    // for the last words of the output, which come after the end
    setRunNotice('test', async run => {
        const instance = state;
        const record = testBook().runs.get(run.id);
        if (record && !record.isOver) await Promise.race([record.end, new Promise(resolve => setTimeout(resolve, TEST_NOTICE_WAIT_MS))]);
        return runWithInstance(instance, () => {
            if (!record || !record.isOver) return { title: runName(run), message: runEndText(run) };
            const how = { failed: 'failed', passed: 'done', skipped: 'done' }[testRunState(record)] || 'ended';
            return { title: runName(run), message: testTallyText(record), state: how };
        });
    });
    on('tests', showTestProblems);
    on('runs', followTestRuns);
    on('workspace', (_detail, instance) => {
        instance.testProblems = '[]';
        if (instance.testStreamsWatched) return;
        instance.testStreamsWatched = true;
        // The window goes, and with it its connections.
        registerDisposer(() => setTimeout(() => testBooks.forEach(book => {
            const [other] = windowsOnWorkspace(book.id);
            if (other) runWithInstance(other, followTestRuns);
        })));
    });

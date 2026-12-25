    // What there is to say about the tests of the workspace, in the status bar, on the start page and above the tree:
    //   testSummary()        { passed, failed, skipped, running, total, at } of the last results, or null
    //   testStartRow()       the row "All tests" of the start page, as drawStartList() takes it, or null without tests
    //   testStatus()         what the status bar says, or null while there is nothing to say
    //   testSumParts()       the line below the buttons, testHints() what the user has to know about the list
    //   testTroubleText()    what went wrong beside the tests of the last runs: "3 passed, not everything compiled"
    // Green is only what every tool has said so about.

    function testSummary() {
        const { model } = testBook();
        const { passed, failed, skipped, running, waiting, errors, total } = model.counts();
        if (!total && !errors) return null;
        const ends = lastTestRecords().map(record => Date.parse((testRunOf(record) || {}).ended_at || '')).filter(Number.isFinite);
        return { passed, failed, skipped, running: running + waiting, total, at: ends.length ? Math.max(...ends) : 0 };
    }

    // How it stands where no tool names single tests: a state, else ''.
    function wholeTestState() {
        const { model, owners } = testBook();
        if (!owners.length || !owners.every(owner => owner.whole) || model.counts().total) return '';
        const states = model.roots().map(model.stateOf);
        return ['running', 'waiting', 'failed', 'none', 'unknown'].find(name => states.includes(name)) || 'passed';
    }

    // The numbers of what runs now, of all tools together.
    function runningTally() {
        const { model, runs, wish } = testBook();
        const records = new Set([...runs.values()].filter(record => !record.isOver && !record.isQuiet));
        if (wish) wish.records.forEach(record => records.add(record));
        const all = { done: 0, total: 0, passed: 0, failed: 0, skipped: 0, none: 0 };
        records.forEach(record => Object.entries(model.tally(record)).forEach(([name, count]) => { all[name] += count; }));
        return all;
    }

    function allTestTroubles() { return testBook().owners.flatMap(owner => testBook().model.notices(owner.key)).filter(({ code }) => TEST_NOTICES.TROUBLE.includes(code)); }

    // Of several the one that says most about what is missing. "Did not run" is only said when no test has.
    function testTroubleText() {
        const { passed, failed, skipped } = testBook().model.counts();
        const codes = new Set(allTestTroubles().map(({ code }) => code));
        const has = code => codes.has(code);
        if (codes.size && !(passed + failed + skipped)) return tr('codeStudio.testsBroken', 'Tests did not run');
        const trouble = has('build_failed') ? tr('codeStudio.testsRestNotBuilt', 'not everything compiled') : has('collection_error') ? tr('codeStudio.testsRestNotLoaded', 'not everything was loaded')
            : has('output_missing') ? tr('codeStudio.testsRestNotRead', 'output is missing') : has('sum_differs') ? tr('codeStudio.testsRestNotListed', 'failures are missing') : tr('codeStudio.testsRunFailed', 'the run failed');
        return [...testCountParts({ passed, failed, skipped }).map(({ text }) => text), trouble].join(', ');
    }

    function testStatus() {
        const book = testBook();
        const counts = book.model.counts();
        const show = () => showTestResult('', { focus: true });
        const number = countedText('codeStudio.testsCount', ['1 test', '{{count}} tests', '{{count}} tests'], counts.total);
        if (testsAreRunning()) {
            const { done, total, failed } = runningTally();
            const text = total ? tr('codeStudio.testsProgress', 'Tests running: {{done}} of {{count}}', { done: formatNumber(done), count: formatNumber(total) }) : tr('codeStudio.testsRunning', 'Tests running');
            return { busy: true, text, short: total ? `${formatNumber(done)}/${formatNumber(total)}` : '', tone: failed ? 'danger' : '', title: tr('codeStudio.testsResults', 'Test results'), run: show };
        }
        const whole = wholeTestState();
        if (whole === 'passed') return { icon: 'check', tone: 'success', text: tr('codeStudio.testsPassedPlain', 'Tests passed'), short: '', title: '', run: show };
        if (whole === 'failed' && !allTestTroubles().length) return { icon: 'error', tone: 'danger', text: tr('codeStudio.testsFailedPlain', 'Tests failed'), short: '', title: '', run: show };
        const bad = counts.failed + counts.errors;
        const isIncomplete = lastTestRecords().some(record => record.isOver && !record.isComplete);
        if (!counts.total && !bad && !isIncomplete) return null;
        const title = testCountParts(counts).map(({ text }) => text).join(' · ');
        if (counts.failed) {
            const text = tr('codeStudio.testsFailedOf', '{{failed}} of {{count}} failed', { failed: formatNumber(counts.failed), count: formatNumber(counts.total - counts.unknown) });
            return { icon: 'error', tone: 'danger', text, short: formatNumber(counts.failed), title, run: show };
        }
        if (bad) return { icon: 'error', tone: 'danger', text: testTroubleText(), short: '', title, run: show };
        const passed = () => tr('codeStudio.testsPassedOf', '{{passed}} of {{count}} passed', { passed: formatNumber(counts.passed), count: formatNumber(counts.total) });
        // What does not compile while somebody types is no failure, but no reason for green either.
        if (allTestTroubles().length) return { icon: 'warning', tone: 'warning', text: testTroubleText(), short: '', title, run: show };
        if (isIncomplete || counts.none) return { icon: 'warning', tone: 'warning', text: isIncomplete || !counts.passed ? tr('codeStudio.testsIncompleteShort', 'Tests incomplete') : passed(), short: '', title, run: show };
        if (!counts.passed) return { icon: 'test', tone: '', text: number, short: formatNumber(counts.total), title, run: () => showView('tests', { focus: true }) };
        if (counts.unknown) return { icon: 'test', tone: '', text: passed(), short: formatNumber(counts.passed), title, run: show };
        return { icon: 'check', tone: 'success', text: number, short: formatNumber(counts.total), title, run: show };
    }

    function testStartRow() {
        const book = testBook();
        if (!book.owners.length) return null;
        const summary = testSummary();
        const counts = book.model.counts();
        const ago = summary && summary.at ? shortTimeAgo(summary.at) : '';
        const status = testStatus();
        const result = counts.failed ? countedText('codeStudio.testsFailedCount', ['1 failed', '{{count}} failed', '{{count}} failed'], counts.failed)
            : status && status.tone && status.tone !== 'success' ? status.text
                : counts.passed ? countedText('codeStudio.testsGreen', ['1 green', '{{count}} green', '{{count}} green'], counts.passed) : '';
        const number = countedText('codeStudio.testsCount', ['1 test', '{{count}} tests', '{{count}} tests'], counts.total);
        const whole = wholeTestState();
        const said = ['passed', 'failed', 'none'].includes(whole) ? testStateText(whole) : result;
        return {
            key: 'tests', icon: 'test', tone: counts.failed || counts.errors || whole === 'failed' ? 'danger' : null, name: tr('codeStudio.testsAllName', 'All tests'),
            detail: testsAreRunning() ? tr('codeStudio.testsRunning', 'Tests running') : said ? [said, ago].filter(Boolean).join(', ') : counts.total ? number : '',
            title: commandTitle('tests-all'), reason: testCommandReason('tests-all') || (workspaceIsLost() ? startOfflineText() : ''), run: () => runTests({ all: true })
        };
    }

    // Before the first result: what the tool has written last, or why it says nothing yet. null as long as that takes no time.
    function waitingTestWords() {
        for (const record of testBook().runs.values()) {
            const words = record.isOver || record.isQuiet ? null : quietRunWords(testRunOf(record));
            const last = words ? RUNS.cleanLabel(record.text.slice(-2000).trimEnd().split('\n').pop(), 200) : '';
            if (words) return last ? { text: last, title: last } : words;
        }
        return null;
    }

    // [{ text, tone, title, isCut }] of the line below the buttons. isCut: it stays one line, whatever it says. The time only when the last run was one of everything.
    function testSumParts() {
        const { model } = testBook();
        if (testsAreRunning()) {
            const { done, total, failed } = runningTally();
            const wait = done ? null : waitingTestWords();
            return [
                wait ? { ...wait, isCut: true } : { text: total ? tr('codeStudio.testsDone', '{{done}} of {{count}}', { done: formatNumber(done), count: formatNumber(total) }) : tr('codeStudio.testsStarting', 'Starting…') },
                ...testCountParts({ failed })
            ];
        }
        const whole = wholeTestState();
        const parts = whole ? [{ text: testStateText(whole), tone: TEST_SIGNS[whole][1] }] : testCountParts(model.counts());
        const records = lastTestRecords();
        const took = records.length && records.every(record => !record.scope && record.isComplete && testRunOf(record)) ? records.reduce((sum, record) => sum + (RUNS.lasted(testRunOf(record), runsNow()) || 0), 0) : 0;
        return took ? [...parts, { text: runText(RUNS.duration(took)) }] : parts;
    }

    // What the user has to know about the list, the most important first.
    function testHints() {
        const { model, owners, isCut, error, isKnown, reading, replays } = testBook();
        const several = owners.length > 1;
        const lines = lastTestRecords().filter(record => !record.isSoft).flatMap(record => {
            const note = testRunNote(record);
            const owner = owners.find(one => one.key === record.key);
            return note ? [{ ...note, text: several && owner ? `${testOwnerLabel(owner)}: ${note.text}` : note.text }] : [];
        });
        lastTestRecords().filter(record => record.isOver && model.notices(record.key).some(notice => notice.run === record && notice.code === 'no_tests')).forEach(() => {
            lines.push({ text: tr('codeStudio.testsNoneRan', 'The tool found no tests to run.'), tone: 'warning' });
        });
        if (error && isKnown) lines.push({ text: tr('codeStudio.tasksOld', 'Not up to date: {{reason}}', { reason: errorText(error) }), tone: 'danger' });
        if (isCut) lines.push({ text: tr('codeStudio.testsCut', 'There were too many places to read all of them. Some tests can be missing.'), tone: 'muted' });
        if (reading || replays.length) lines.push({ text: tr('codeStudio.testsReplaying', 'The last results are being read…'), tone: 'muted' });
        return lines;
    }

    registerStatusItem({ id: 'tests', side: 'left', order: 35, render: () => testStatus() });

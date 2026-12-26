    // What a test looks like and what can be done with it, for the tree, the results and the text.
    //   drawTestSign(element, state)   the sign of a state, with its name for those who do not see it
    //   testStateText(state)           "Passed", "No result"
    //   testTimeText(result)           "12 ms", "from the cache", '' when nobody knows
    //   testRunsText(result)           "2 of 3 runs failed", '' for a test that ran once
    //   testCountParts(sums)           [{ text, tone }] of the numbers that are not 0: "12 passed", "1 failed"
    //   testNodeName(node)             its name as one line
    //   openTest(node, options)        the line that failed, else the test itself. { keep, side } as for files
    //   runTestNode(node)              it and what is in it
    //   fixTestNode(node), canFixTests()
    //   testNodeMenu(node)             the entries of the menu for all of this

    const TEST_SIGNS = {
        passed: ['success', 'success'], failed: ['error', 'danger'], skipped: ['skipped', 'muted'], waiting: ['clock', 'muted'], none: ['help', 'warning'], unknown: ['pending', 'muted'], running: ['', 'info'],
        soft: ['error', 'muted']    // does not compile while somebody is typing
    };

    function testStateText(name) {
        switch (name) {
            case 'passed': return tr('codeStudio.testPassed', 'Passed');
            case 'failed': case 'soft': return tr('codeStudio.testFailed', 'Failed');
            case 'skipped': return tr('codeStudio.testSkipped', 'Skipped');
            case 'running': return tr('codeStudio.testRunning', 'Running');
            case 'waiting': return tr('codeStudio.testWaiting', 'Waiting');
            case 'none': return tr('codeStudio.testNoResult', 'No result');
            default: return tr('codeStudio.testNeverRan', 'Not run yet');
        }
    }

    function drawTestSign(element, name, size = 14) {
        if (element.dataset.state === name) return;
        element.dataset.state = name;
        const [icon, tone] = TEST_SIGNS[name];
        element.innerHTML = icon ? csIcon(icon, size) : '<span class="cs-loader"></span>';
        setAttribute(element, 'data-cs-tone', tone);
        setAttribute(element, 'role', 'img');
        setAttribute(element, 'aria-label', testStateText(name));
    }

    function testTimeText(result) {
        if (!result || !['passed', 'failed'].includes(result.state)) return '';
        if (result.cached) return tr('codeStudio.testCached', 'from the cache');
        const { ms } = result;
        if (typeof ms !== 'number' || !Number.isFinite(ms)) return '';
        if (ms >= 1000) return runText(RUNS.duration(ms));
        return tr('codeStudio.testMs', '{{count}} ms', { count: ms > 0 && ms < 1 ? '< 1' : formatNumber(Math.round(ms)) });
    }

    // For a test that ran several times in one run: go test -count, or two of the same name that the tool does not tell apart.
    function testRunsText(result) {
        if (!result || !(result.count > 1)) return '';
        const count = formatNumber(result.count);
        return result.bad ? tr('codeStudio.testRunsFailed', '{{failed}} of {{count}} runs failed', { failed: formatNumber(result.bad), count }) : tr('codeStudio.testRunsPassed', 'ran {{count}} times', { count });
    }

    function testCountParts({ passed = 0, failed = 0, errors = 0, skipped = 0, none = 0, unknown = 0 }, { all = true } = {}) {
        const part = (count, tone, key, one, many) => (count ? [{ tone, text: countedText(key, [one, many, many], count) }] : []);
        return [
            ...part(passed, 'success', 'codeStudio.testsPassed', '1 passed', '{{count}} passed'),
            ...part(failed, 'danger', 'codeStudio.testsFailedCount', '1 failed', '{{count}} failed'),
            ...part(errors, 'danger', 'codeStudio.testsErrors', '1 error', '{{count}} errors'),
            ...part(skipped, 'muted', 'codeStudio.testsSkipped', '1 skipped', '{{count}} skipped'),
            ...part(none, 'warning', 'codeStudio.testsNoResult', '1 without a result', '{{count}} without a result'),
            ...(all ? part(unknown, 'muted', 'codeStudio.testsNeverRan', '1 not run yet', '{{count}} not run yet') : [])
        ];
    }

    function testTallyText(record) {
        const parts = testCountParts({ ...testBook().model.tally(record), errors: testTroubles(record).length }).map(({ text }) => text);
        return parts.length ? parts.join(' · ') : runEndText(testRunOf(record) || {});
    }

    function testNodeName(node, max = 400) {
        if (node.kind === 'project') return testOwnerLabel(node.owner);
        return shownName(node.name, max) || tr('codeStudio.testNoName', 'without a name');
    }

    // "Store › TestPut › empty": the groups and the test, without the project and the file.
    function testNodeWay(node) {
        const way = [];
        for (let at = node; at && ['test', 'group'].includes(at.kind); at = at.parent) way.unshift(testNodeName(at, 200));
        return way.length ? way.join(' › ') : testNodeName(node);
    }

    function testNodeFile(node) { return node.kind === 'project' || !node.file ? '' : testFilePath(node.owner, node.file); }

    /* ---- Where it stands ---- */

    // { path, line }, path '' when nobody knows. A file outside of the workspace has none.
    function testPlace(node, { failed = true } = {}) {
        const failure = failed && node.result && node.result.state === 'failed' ? node.result.failure : null;
        const places = failure ? [failure, ...(failure.also || [])] : [];
        const place = places.find(({ path, line }) => path && line);
        if (place) return { path: projectPath('', place.path), line: place.line, isFailure: true };
        return { path: testNodeFile(node), line: node.kind === 'file' ? 1 : node.line || 1, isFailure: false };
    }

    function testPlaceLabel({ path, line }) { return path ? `${searchResultLabel(path)}:${line}` : ''; }

    async function openTest(node, options = {}) {
        const place = testPlace(node, options);
        if (!place.path) flashStatus(tr('codeStudio.testNoPlace', 'Where this test stands is not known.'), 4000);
        else await openTestPlace(place, { ...options, node });
    }

    // The text can have moved since the run: then the mark at the line, or the name of the test, is where it is now.
    async function openTestPlace({ path, line, isFailure = true }, { keep = false, side = false, node = null } = {}) {
        const target = state;
        const previous = activeTab();
        const show = tab => {
            jumpToLine(testLineNow(tab, line, isFailure ? null : node), 1, previous === tab);
            const view = focusedEditorView(tab);
            if (!view || !view.state || !view.state.doc) return;
            // The first word of the line, not the blanks before it.
            const { from, text } = view.state.doc.lineAt(view.state.selection.main.head);
            view.dispatch({ selection: { anchor: from + Math.max(0, text.search(/\S/)) } });
        };
        try {
            if (side) {
                await openToSide(path);
                const tab = isLiveInstance(target) && runWithInstance(target, activeTab);
                if (tab && tab.path === path) runWithInstance(target, () => show(tab));
            } else await (keep ? openFile(path, true, show) : openFilePreview(path, show));
        } catch (err) {
            if (isLiveInstance(target)) runWithInstance(target, () => showOperationError(err));
        }
    }

    /* ---- What can be done with it ---- */

    // null: it runs only together with others.
    function testNodeScope(node) {
        const { owner, kind } = node;
        const { can } = owner.runner;
        if (kind === 'project') return { owner: owner.key };
        if (kind === 'file') return can.file && node.file ? { files: [joinNames(owner.dir, node.file)] } : null;
        return can.one && node.test ? { owner: owner.key, tests: [testBook().model.testOf(node)] } : null;
    }

    function canRunTestNode(node) { return canWrite() && !!testNodeScope(node); }

    function runTestNode(node) {
        const scope = testNodeScope(node);
        if (scope) runTests(scope);
    }

    function canFixTests() { return aiState('agent').available; }

    function failureText(result) {
        const { failure } = result;
        if (!failure) return '';
        const compared = failure.labels ? testComparedSides(failure).map(({ label, text }) => `${label}: ${text}`) : [];
        const also = (failure.also || []).map(({ message, file, line }) => [message, file && `${file}${line ? ':' + line : ''}`].filter(Boolean).join('\n'));
        return [testRunsText(result), failure.message, ...compared.filter(line => !failure.message.includes(line)), failure.stack, ...also].filter(Boolean).join('\n');
    }

    // Aura gets everything the test has written, never a part of it that happens to be here already.
    async function fixTestNode(node) {
        const { result, owner } = node;
        const instance = state;
        const { model } = testBook();
        if (!result || result.state !== 'failed') return false;
        if (!await testOutputIsRead(result.run) || !isLiveInstance(instance)) {
            if (isLiveInstance(instance)) runWithInstance(instance, () => flashStatus(tr('codeStudio.runOutputNotHere', 'The output could not be read completely, so Aura was not asked.'), 6000));
            return false;
        }
        return runWithInstance(instance, () => {
            const now = node.result && node.result.state === 'failed' ? node.result : result;
            const { path, line } = testPlace({ ...node, result: now });
            const own = model.outputOf(node).text;
            return fixTest({ name: testNodeWay(node), path, line: path ? line : 0, message: failureText(now), output: own || (owner.runner.can.output ? '' : now.run.text) });
        });
    }

    function testNodeMenu(node) {
        const { result, kind } = node;
        const failed = !!result && result.state === 'failed';
        const place = testPlace(node, { failed: false });
        const isTest = kind === 'test' || kind === 'group';
        return [
            { label: tr('codeStudio.testRun', 'Run'), icon: 'run', disabled: !canRunTestNode(node), reason: canWrite() ? tr('codeStudio.testsWhole', 'This tool reports no single tests.') : testsReason(), run: () => runTestNode(node) },
            { label: tr('codeStudio.debugStart', 'Debug'), icon: 'debug-start', disabled: !!whyNotDebugTestNode(node), reason: whyNotDebugTestNode(node), run: () => debugTestNode(node) },
            ...(isTest && result ? [{ label: tr('codeStudio.testShowResult', 'Show the result'), icon: 'output', run: () => showTestResult(node.key, { focus: true }) }] : []),
            ...(kind === 'project' && lastTestRecords().some(record => record.key === node.owner.key) ? [{ label: tr('codeStudio.testShowOutput', 'Show the output'), icon: 'output', run: () => showTestResult(testRunKey({ key: node.owner.key }), { focus: true }) }] : []),
            ...(failed && canFixTests() ? [{ label: fixText(), icon: 'ai-fix', run: () => { fixTestNode(node); } }] : []),
            ...(place.path ? [
                { type: 'separator' },
                ...(failed ? [{ label: tr('codeStudio.testToFailure', 'To the line that failed'), icon: 'error', run: () => openTest(node, { keep: true }) }] : []),
                { label: kind === 'file' ? tr('codeStudio.gitOpenFile', 'Open file') : tr('codeStudio.testToTest', 'To the test'), icon: 'file', run: () => openTest(node, { keep: true, failed: false }) },
                { label: tr('codeStudio.openToSide', 'Open to the Side'), icon: 'split-right', run: () => openTest(node, { side: true }) }
            ] : []),
            { type: 'separator' },
            ...(place.path ? [{ label: tr('codeStudio.copyPath', 'Copy path'), icon: 'copy-path', run: () => copyTextToClipboard(kind === 'file' ? searchResultLabel(place.path) : testPlaceLabel(place)) }] : []),
            { label: tr('codeStudio.testCopyName', 'Copy the name'), icon: 'copy', run: () => copyTextToClipboard(kind === 'file' ? testNodeName(node) : testNodeWay(node)) },
            ...(failed && failureText(result) ? [{ label: tr('codeStudio.testCopyMessage', 'Copy the message'), icon: 'copy', run: () => copyTextToClipboard(failureText(result)) }] : [])
        ];
    }

    /* ---- Two values ---- */

    // The sides as they stand on the screen: [{ id, label, text }].
    function testComparedSides({ labels, expected, actual }) {
        const text = value => (value === undefined || value === null ? '' : String(value));
        if (labels[0] === 'left') return [{ id: 'actual', label: tr('codeStudio.testLeft', 'Left'), text: text(actual) }, { id: 'expected', label: tr('codeStudio.testRight', 'Right'), text: text(expected) }];
        return [{ id: 'expected', label: tr('codeStudio.testExpected', 'Expected'), text: text(expected) }, { id: 'actual', label: tr('codeStudio.testActual', 'Actual'), text: text(actual) }];
    }

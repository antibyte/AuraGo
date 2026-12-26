    // Tests in the debugger: above a test in the text, in the rows of the tests and at the cursor. The debugger starts the very
    // tests that a run of them would, see testParts() in test-runners.js. The results stay those of the last run: a test that
    // somebody has stopped and looked at for minutes says nothing about them. How it ended stands in the output.
    //   debugTest(scope, options)     scope as for runTests(), of one tool. options as for debugEntry(). A test that has failed
    //                                 stops once at the line of its failure
    //   debugTestNode(node)           a row of the tests; whyNotDebugTestNode(node) is '' when that is possible
    //   debugTestWishOfKey(key)       the wish of an earlier start, null when its tests are not there any more
    //   debugTestsText(program)       how its tests ended, { tone, text }, or null when it has none or nobody knows

    function debugTestWish(owner, scope, name) {
        const { files = null, tests = null } = scope || {};
        return {
            key: 'tests:' + JSON.stringify([owner.key, files, tests && tests.map(({ id }) => id)]), label: name, isTest: true, isOne: !!tests && tests.length === 1 && !tests[0].group,
            read: (instance, ask) => readDebugTests(owner.key, scope, name, instance, ask)
        };
    }

    function debugTestWishOfKey(key) {
        const { owners, model } = testBook();
        try {
            const [ownerKey, files, ids] = JSON.parse(key.slice('tests:'.length));
            const owner = owners.find(other => other.key === ownerKey);
            const nodes = ids && ids.map(id => model.test(ownerKey, id));
            if (!owner || nodes && !nodes.every(node => node && node.test)) return null;
            const request = namedTestRequest({ owner, scope: files ? { files } : nodes ? { tests: nodes.map(model.testOf) } : null });
            return debugTestWish(owner, request.scope, request.name);
        } catch (_) {
            return null; // damaged in the browser
        }
    }

    async function debugTest(scope, options = {}) {
        const instance = state;
        const locked = debugLocked();
        if (locked) {
            flashStatus(locked, 4000);
            return null;
        }
        const isKnown = await onceOnTheWay('debug:tests', () => testsAreReadFor(scope));
        if (!isKnown || !isLiveInstance(instance)) return null;
        return runWithInstance(instance, () => {
            const [request] = scope ? testRequests(scope) : [];
            if (!request) {
                flashStatus(testsReason() || tr('codeStudio.testsNotInFile', 'There are no tests in this file.'), 4000);
                return null;
            }
            const { owner, scope: some, name } = request;
            return beginDebug({ ...debugTestWish(owner, some, name), stopAt: options.stopAtStart ? null : debugFailureOf(owner, some), ...options });
        });
    }

    // Where the only test of a scope has failed. The text may have moved since.
    function debugFailureOf(owner, scope) {
        const tests = scope && scope.tests || [];
        const node = tests.length === 1 ? testBook().model.test(owner.key, tests[0].id) : null;
        const { path, line, isFailure } = node ? testPlace(node) : {};
        if (!isFailure || !path || RUN_FOREIGN_CODE.test(path)) return null;
        const tab = state.openTabs.find(other => other.path === path && !isVirtualTab(other));
        return { path, line: tab ? testLineNow(tab, line, null) : line };
    }

    async function readDebugTests(key, scope, name, instance, ask) {
        const within = fn => runWithInstance(instance, fn);
        const book = within(() => testBook());
        if (!await saveForRun(instance, saveAllFiles) || !stillMayRun(instance, ask)) return null;
        await within(testsAreRead);
        const owner = book.owners.find(other => other.key === key);
        if (!owner) {
            within(() => flashStatus(tr('codeStudio.debugTestsGone', 'These tests are not there any more, so nothing was started.'), 6000));
            return null;
        }
        const { dir, project, runner } = owner;
        const settings = runner.id === 'pytest' ? await debugPytestSettings(ask, project) : null;
        const plan = within(() => debugTestsPlan(owner, scope, name, settings));
        const needs = { python: 'python', node: 'node' }[plan.adapter] || '';
        const [file] = scope && scope.files || [];
        const first = scope && scope.tests ? scope.tests[0] : book.model.known(key, file && [file]).filter(test => !test.group).sort((a, b) => a.line - b.line)[0];
        return { plan, project, needs: needs && TOOLS_MODEL.lacksPackages(project, needs) ? needs : '', test: { owner, first }, about: { kind: 'tests', label: name, dir, ways: [] } };
    }

    /* ---- Rows, the text and the cursor ---- */

    function whyNotDebugTestNode(node) {
        const locked = debugLocked();
        const scope = testNodeScope(node);
        if (locked || !scope) return locked || tr('codeStudio.testsWhole', 'This tool reports no single tests.');
        const [request] = testRequests(scope);
        if (!request) return testsReason() || tr('codeStudio.testsNotInFile', 'There are no tests in this file.');
        const { reason, ways } = debugTestsPlan(node.owner, request.scope);
        return reason && !ways.includes('packages') ? runText(reason) : ''; // Of several packages one can be chosen.
    }

    function debugTestNode(node) { return debugTest(testNodeScope(node)); }

    function whyNotDebugTestHere() {
        const tab = activeTab();
        const owner = isSourceTab(tab) ? testOwnerOf(tab.path) : null;
        if (debugLocked() || !owner) return debugLocked() || tr('codeStudio.testsNotInFile', 'There are no tests in this file.');
        if (owner.runner.id === 'rust') return tr('codeStudio.debugNoLanguage', 'There is no debugger for {{language}} here.', { language: 'Rust' });
        return debugsSingleTests(owner) ? '' : tr('codeStudio.testsWhole', 'This tool reports no single tests.');
    }

    registerStudioCommands('debug', [
        ['debug-test', () => tr('codeStudio.debugTestHere', 'Debug the test at the cursor'), { icon: 'debug-start', writes: true, why: () => whyNotDebugTestHere(), when: () => !whyNotDebugTestHere(), run: () => debugTest(testAtCursor()) }]
    ]);

    // Beside "Test: …" in the same row.
    registerLensProvider('debug', {
        order: 21,
        provide(tab) {
            const owner = isSourceTab(tab) && !tab.problem ? testOwnerOf(tab.path) : null;
            if (!owner || !debugsSingleTests(owner)) return [];
            const locked = debugLocked();
            return testsInTab(tab).map(test => {
                const title = test.group ? tr('codeStudio.debugLensGroup', 'Debug these tests') : tr('codeStudio.debugLensTest', 'Debug this test');
                return { line: test.line, items: [{ text: tr('codeStudio.debugStart', 'Debug'), icon: 'debug-start', title: [title, locked].filter(Boolean).join('\n'), run: locked ? null : () => debugTest({ owner: owner.key, tests: [test] }) }] };
            });
        }
    });

    /* ---- Its end ---- */

    // js-debug never tells how a program of Node has ended, and every other code has its own sentence: then it is null.
    function debugTestsText(program) {
        const { wish = null, tests = false } = debugWishes.get(program) || {};
        if (!tests || !program.end || program.end.kind !== 'exit' || ![0, 1].includes(program.exitCode)) return null;
        if (program.exitCode) return { tone: 'danger', text: wish.isOne ? tr('codeStudio.debugTestFailed', 'Test failed') : tr('codeStudio.debugTestsFailed', 'Not all tests passed') };
        return { tone: '', text: wish.isOne ? tr('codeStudio.debugTestPassed', 'Test passed') : tr('codeStudio.debugTestsPassed', 'Tests passed') };
    }

    on('debug-state', ({ program, change }) => {
        // The console shows the program that is chosen. Another one says it on its own card.
        const said = change === 'end' && program && program === debugProgram() ? debugTestsText(program) : null;
        if (said) debugLog(said);
    });

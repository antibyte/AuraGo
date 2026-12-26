    // The view "test-results" in the bottom dock. Left the last run of each tool with everything that failed in it, right what the
    // chosen one says, drawn by tests-page.js. For the other parts:
    //   showTestResult(key, { focus })   opens it with this one: the key of a node or a notice of the model, or testRunKey(). As it
    //                                    was without a key. The keyboard stays where it is, unless focus says so
    //   testRunKey(record)               stands for the run itself, with its whole output
    // Until somebody chooses something it follows the tests: the output while they run, then the first one of them that failed, else
    // the run that ended last.

    function testRunKey({ key }) { return `${key}\nrun`; }

    function showTestResult(key = '', { focus = false } = {}) {
        const choice = testChoice();
        if (key) Object.assign(choice, { result: key, turn: testBook().turn, page: 'page' });
        if (viewIsVisible('test-results')) renderTestResults();
        showView('test-results', { focus });
        if (key && state.testResults) state.testResults.list.reveal(key);
    }

    // The last run of each tool, or the one that is about to start.
    function shownTestRecords() {
        const { wish, last, model } = testBook();
        const records = new Map(last);
        if (wish) wish.records.filter(record => !record.isOver || record.id).forEach(record => records.set(record.key, record));
        return model.roots().map(root => records.get(root.key)).filter(Boolean);
    }

    // What went wrong in this run outside of the tests.
    function testTroubles(record) { return testBook().model.notices(record.key).filter(notice => notice.run === record && TEST_NOTICES.TROUBLE.includes(notice.code)); }

    function testResultItems() {
        const { model } = testBook();
        const { result } = testChoice();
        // of: the run it belongs to.
        const items = shownTestRecords().flatMap(record => [
            { key: testRunKey(record), kind: 'run', record },
            ...model.notices(record.key).filter(notice => TEST_NOTICES.TROUBLE.includes(notice.code)).map(notice => ({ key: notice.key, kind: 'notice', notice, record: notice.run })),
            ...model.failed(record.key).map(node => ({ key: node.key, kind: 'test', node }))
        ].map(item => ({ ...item, of: record })));
        // A test that was chosen stays, also when it has not failed.
        const chosen = result && !items.some(item => item.key === result) ? model.node(result) : null;
        return chosen && ['test', 'group'].includes(chosen.kind) ? [...items, { key: result, kind: 'test', node: chosen }] : items;
    }

    function chosenTestResult(items) {
        const choice = testChoice();
        const { turn } = testBook();
        if (choice.turn !== turn) Object.assign(choice, { turn, result: choice.keeps || '', page: choice.keeps ? 'page' : 'list', keeps: '' });
        const running = items.find(item => item.kind === 'run' && !item.record.isOver && !item.record.isQuiet && !item.record.isSave);
        const outcome = some => some.find(item => item.kind !== 'run' && !(item.notice && TEST_NOTICES.isSoft(item.notice)))
            || some.reduce((newest, item) => (!newest || item.of.order > newest.of.order ? item : newest), null);
        return items.find(item => item.key === choice.result) || running || outcome(items.filter(item => item.of && item.of.turn === turn)) || outcome(items.filter(item => item.of)) || items[0] || null;
    }

    registerView({
        id: 'test-results', dock: 'bottom', order: 35, icon: 'test',
        title: () => tr('codeStudio.testsShow', 'Tests'),
        badge() {
            const { failed, errors, total } = testBook().model.counts();
            return failed + errors || total ? formatNumber(failed + errors || total) : '';
        },
        mount: mountTestResults
    });

    function mountTestResults(host) {
        host.classList.add('cs-results');
        host.innerHTML = `<div class="cs-results-box">
                <div class="cs-results-side cs-scroll"><div class="cs-search-list cs-results-list" role="grid" aria-label="${esc(tr('codeStudio.testsResults', 'Test results'))}"></div></div>
                <div class="cs-result" role="region" aria-label="${esc(tr('codeStudio.testResult', 'Result'))}"></div>
            </div>
            <div class="cs-empty" data-results-empty tabindex="-1" hidden></div>`;
        const rows = host.querySelector('.cs-results-list');
        const list = createRowList(rows, {
            scroller: host.querySelector('.cs-results-side'), reuse: true, inFlow: 60, kind: () => 'result',
            create: createResultRow, update: updateResultRow,
            activate: (item, event) => {
                chooseResult(item.key, 'page');
                if (event.type === 'keydown') openResultPlace(item, { keep: true });
            },
            menu: (event, item) => openMenu(event, () => resultRowMenu(item))
        });
        state.testResults = { host, list, page: createTestPage(host.querySelector('.cs-result')) };
        // The arrow keys are enough to go through the failures.
        rows.addEventListener('focusin', bind(event => {
            const row = event.target.closest('[data-row]');
            if (row && row === event.target && row.dataset.key !== state.testResults.shown) chooseResult(row.dataset.key);
        }));
        rows.addEventListener('dblclick', bind(event => {
            const row = event.target.closest('[data-row]');
            const item = row && list.items.find(one => one.key === row.dataset.key);
            if (item) openResultPlace(item, { keep: true });
        }));
        renderTestResults();
        return {
            update: renderTestResults,
            focus() {
                const { shown } = state.testResults;
                if (!list.items.length) (host.querySelector('[data-results-empty] button') || host.querySelector('[data-results-empty]')).focus({ preventScroll: true });
                else if (host.dataset.page === 'page' && !host.querySelector('.cs-results-side').offsetWidth) state.testResults.page.focus();
                else list.focus(Math.max(0, list.items.findIndex(item => item.key === shown)));
            },
            actions: testResultActions,
            dispose() {
                state.testResults.page.dispose();
                list.dispose();
                state.testResults = null;
            }
        };
    }

    // The same three as in the left view, for who has only this one open.
    function testResultActions() {
        const isRunning = testsAreRunning();
        const hasFailed = testBook().model.failed().length > 0;
        const reasons = { all: testCommandReason('tests-all'), failed: hasFailed ? testsReason() : tr('codeStudio.testsNoneFailed', 'No test has failed.') };
        return [
            { id: 'all', icon: 'run-all', disabled: !!reasons.all, title: [commandLabel('tests-all'), reasons.all].filter(Boolean).join('\n'), run: () => runTests({ all: true }) },
            { id: 'failed', icon: 'run-failed', disabled: !!reasons.failed, title: [`${commandLabel('tests-failed')} (${shortcutText('Shift+F4')})`, reasons.failed].filter(Boolean).join('\n'), run: () => runTests({ failed: true }) },
            { id: 'stop', icon: 'stop', disabled: !isRunning, title: isRunning ? tr('codeStudio.testsStop', 'Stop the tests') : tr('codeStudio.nothingRuns', 'Nothing is running'), run: stopTests }
        ];
    }

    function chooseResult(key, page = testChoice().page) {
        Object.assign(testChoice(), { result: key, turn: testBook().turn, page });
        renderTestResults();
    }

    function openResultPlace({ node, notice }, options) {
        if (node) return openTest(node, options);
        return notice && notice.path ? openTestPlace({ path: projectPath('', notice.path), line: notice.line || 1 }, options) : null;
    }

    /* ---- Rows ---- */

    function createResultRow() {
        const row = document.createElement('div');
        row.setAttribute('role', 'row');
        row.innerHTML = '<span class="cs-search-main" role="gridcell"><span class="cs-test-sign"></span><span class="cs-test-name"></span><span class="cs-row-label"></span></span><span class="cs-test-end" role="gridcell"></span>';
        return row;
    }

    // How a run stands as one of the states of a test. Green only when everything has said so.
    function testRunState(record) {
        const { model } = testBook();
        const root = model.root(record.key);
        if (!record.isOver) return record.id ? 'running' : 'waiting';
        if (root && root.owner.whole) return root.result && root.result.run === record ? root.result.state : 'none';
        const { failed, passed, none } = model.tally(record);
        const hasTrouble = testTroubles(record).length > 0;
        if (hasTrouble && !failed && testTroubles(record).every(TEST_NOTICES.isSoft)) return 'soft';
        return failed || hasTrouble ? 'failed' : !record.isComplete || none ? 'none' : passed ? 'passed' : 'skipped';
    }

    function updateResultRow(row, item) {
        const { kind, node, notice, record } = item;
        const { model } = testBook();
        const [main, end] = row.children;
        const [sign, name, detail] = main.children;
        const className = `cs-row cs-result-row is-${kind}`;
        if (row.className !== className) row.className = className;
        setAttribute(row, 'aria-selected', String(!!state.testResults && item.key === state.testResults.shown));
        if (kind === 'run') {
            const run = testRunOf(record);
            const took = run && !RUNS.isActive(run) ? RUNS.lasted(run, runsNow()) : NaN;
            drawTestSign(sign, testRunState(record));
            setText(name, record.name);
            setText(detail, '');
            setText(end, Number.isFinite(took) ? runText(RUNS.duration(took)) : '');
        } else if (kind === 'notice') {
            drawTestSign(sign, TEST_NOTICES.isSoft(notice) ? 'soft' : 'failed');
            setText(name, testNoticeText(notice));
            setText(detail, testNoticePlace(notice));
            setText(end, '');
        } else {
            drawTestSign(sign, model.stateOf(node));
            setText(name, testNodeName(node));
            // Two tests of this name can stand in two files. Then the file of the failure is the one to look at.
            const { failure, count } = node.result || {};
            if (count > 1 && failure && failure.path) setText(detail, baseName(failure.path));
            else setText(detail, node.parent && node.parent.kind !== 'project' ? node.parent.kind === 'file' ? baseName(node.parent.name) : testNodeName(node.parent) : '');
            setText(end, testTimeText(node.result));
        }
        setAttribute(row, 'title', kind === 'test' ? testNodeWay(node) : kind === 'notice' ? [testNoticePlace(notice), notice.text].filter(Boolean).join('\n').slice(0, 2000) : record.name);
    }

    function resultRowMenu({ kind, node, notice, record }) {
        if (kind === 'test') return testNodeMenu(node);
        if (kind === 'notice') return testRowMenu({ notice });
        return [
            { label: tr('codeStudio.testAgain', 'Run again'), icon: 'restart', disabled: !!testsReason(), reason: testsReason(), run: () => { repeatTests(record); } },
            { type: 'separator' },
            { label: tr('codeStudio.testCopyOutput', 'Copy the output'), icon: 'copy', disabled: !record.text, run: () => copyTextToClipboard(record.text) }
        ];
    }

    /* ---- What went wrong outside of the tests ---- */

    function testNoticeTitle({ code, tool, text }) {
        switch (code) {
            case 'output_missing': return tr('codeStudio.testOutputMissing', 'Failed, and a part of the output is missing');
            case 'sum_differs': return tr('codeStudio.testSumDiffers', 'Failures are missing from the list');
            case 'build_failed': return tr('codeStudio.testBuildFailed', 'The tests could not be compiled');
            case 'collection_error': return tr('codeStudio.testFileFailed', 'The file could not be loaded');
            case 'tool_missing': return tool ? tr('codeStudio.testToolMissing', '{{tool}} is not there', { tool: Object.hasOwn(TOOLS_MODEL.TOOLS, tool) ? TOOLS_MODEL.TOOLS[tool] : RUNS.cleanLabel(tool, 40) }) : tr('codeStudio.testNoTool', 'The tool for the tests is not there');
            default: return text ? tr('codeStudio.testRunError', 'An error outside of the tests') : tr('codeStudio.testRunRed', 'The run failed, but no test did');
        }
    }

    // What does not fit between the end of the tool and the list, '' when the tool has told itself what is wrong.
    function testDoubtText({ code, text, more, run }) {
        const said = tr('codeStudio.testEndedWith', 'The tool ended with code {{code}}.', { code: run.exitCode });
        switch (code) {
            case 'output_missing': return [said, tr('codeStudio.testOutputMissingText', 'What failed is in the part of the output that is no longer there. Run the tests again to see it.')].join(' ');
            case 'sum_differs': return tr('codeStudio.testSumDiffersText', 'The tool counts {{counted}} failures, the list shows {{listed}}. The output says more.', { counted: formatNumber(more.counted), listed: formatNumber(more.listed) });
            case 'run_error': return text ? '' : [said, tr('codeStudio.testRunRedText', 'No test in the list has failed. The output says more.')].join(' ');
            default: return '';
        }
    }

    // One line for a row: what the tool says, or what kind of trouble it is.
    function testNoticeText(notice) { return RUNS.cleanLabel(String(notice.text || '').split('\n').find(line => line.trim()) || '', 300) || testNoticeTitle(notice); }

    function testNoticePlace({ path, line }) { return path ? `${baseName(path)}${line ? ':' + line : ''}` : ''; }

    /* ---- Drawing ---- */

    function renderTestResults() {
        const view = state && state.testResults;
        if (!view || !viewIsVisible('test-results')) return;
        const { host, list, page } = view;
        const items = testResultItems();
        const chosen = chosenTestResult(items);
        const choice = testChoice();
        view.shown = chosen ? chosen.key : '';
        host.querySelector('.cs-results-box').hidden = !chosen;
        setAttribute(host, 'data-page', choice.page);
        list.set(items, { keep: true });
        renderNoResults(host.querySelector('[data-results-empty]'), !!chosen);
        if (chosen) page.show(chosen);
    }

    function renderNoResults(empty, isFull) {
        const reason = testsReason();
        const why = isFull ? '' : reason || 'none';
        empty.hidden = !why;
        if (empty.dataset.shown === why) return;
        empty.dataset.shown = why;
        if (!why) empty.replaceChildren();
        else if (reason) empty.innerHTML = emptyPageParts('test', '', reason);
        else {
            empty.innerHTML = emptyPageParts('test', '', tr('codeStudio.testsNoResults', 'Here you see what the tests say once they have run.'));
            const actions = document.createElement('div');
            const button = studioButton('cs-btn is-small', () => runTests({ all: true }));
            actions.className = 'cs-empty-actions';
            button.textContent = tr('codeStudio.testsAll', 'Run all tests');
            actions.append(button);
            empty.append(actions);
        }
    }

    registerStudioCommands('view', [
        ['tests-results', () => tr('codeStudio.testsResults', 'Test results'), {
            icon: 'output', words: ['test output', 'testausgabe', 'failed tests', 'fehlgeschlagene tests'], checked: () => viewIsVisible('test-results'), run: () => toggleView('test-results')
        }]
    ]);
    on('tests', renderTestResults);

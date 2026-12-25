    // The view "tests" in the left dock: what can be started, how it stands, and the tests by project and file. The rows are
    // drawn by tests-rows.js. For the rest of the window:
    //   testSummary()    { passed, failed, skipped, running, total, at } of the last results of the workspace, or null
    //   testStartRow()   the row "All tests" of the start page, as drawStartList() takes it, or null without tests
    //   testStatus()     what the status bar says, or null while there is nothing to say
    // The flask in the rail is always there. A sign that comes and goes with the project would move the others under the pointer,
    // and an empty view can say how tests are found.

    const TESTS_OPEN_MOST = 40;       // So many tests are shown at once, with more the files are closed at first.
    const TESTS_WAYS_MOST = 100;      // so many failures open the files they are in
    const TESTS_CLICK_MS = 500;

    // What the user has chosen here. It lasts as long as the window shows the workspace. open: what was opened or closed, by the
    // key of the node; byHand: only by the user. While something is filtered, rows are folded for themselves.
    function testChoice() {
        if (!state.testChoice || state.testChoice.id !== state.workspaceId) {
            state.testChoice = { id: state.workspaceId, query: '', failed: false, open: new Map(), byHand: new Set(), foldedHits: new Set(), hasAll: null, seen: new Set(), at: '', result: '', turn: 0, page: 'list', keeps: '' };
        }
        return state.testChoice;
    }

    function testsAreFiltered() { return !!testChoice().query.trim() || testChoice().failed; }

    function testIsOpen(node) {
        const { open, foldedHits, hasAll } = testChoice();
        if (testsAreFiltered()) return !foldedHits.has(node.key);
        if (open.has(node.key)) return open.get(node.key);
        return node.kind === 'project' || node.kind === 'group' || node.kind === 'file' && !!hasAll;
    }

    function foldTest(node, isOpen) {
        const { open, byHand, foldedHits } = testChoice();
        if (testsAreFiltered()) foldedHits[isOpen ? 'delete' : 'add'](node.key);
        else {
            open.set(node.key, isOpen);
            byHand.add(node.key);
        }
        renderTests();
    }

    // When a run is over, the ways to what has failed are opened. Not while it runs: the rows would move with every failure.
    function openFailedTests() {
        const { model, isKnown } = testBook();
        const choice = testChoice();
        if (choice.hasAll === null && isKnown) choice.hasAll = model.counts().total <= TESTS_OPEN_MOST;
        lastTestRecords().filter(record => record.isOver && !choice.seen.has(record)).forEach(record => {
            choice.seen.add(record);
            const failed = model.failed(record.key).filter(node => node.result && node.result.run === record);
            if (failed.length > TESTS_WAYS_MOST) return;
            failed.forEach(node => {
                for (let at = node.parent; at; at = at.parent) if (!choice.byHand.has(at.key)) choice.open.set(at.key, true);
            });
        });
    }

    /* ---- What there is to say ---- */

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
        if (whole === 'failed' && !lastTestRecords().some(record => testTroubles(record).length)) return { icon: 'error', tone: 'danger', text: tr('codeStudio.testsFailedPlain', 'Tests failed'), short: '', title: '', run: show };
        const bad = counts.failed + counts.errors;
        const isIncomplete = lastTestRecords().some(record => record.isOver && !record.isComplete);
        if (!counts.total && !bad && !isIncomplete) return null;
        const title = testCountParts(counts).map(({ text }) => text).join(' · ');
        if (counts.failed) {
            const text = tr('codeStudio.testsFailedOf', '{{failed}} of {{count}} failed', { failed: formatNumber(counts.failed), count: formatNumber(counts.total - counts.unknown) });
            return { icon: 'error', tone: 'danger', text, short: formatNumber(counts.failed), title, run: show };
        }
        if (bad) return { icon: 'error', tone: 'danger', text: tr('codeStudio.testsBroken', 'Tests did not run'), short: '', title, run: show };
        const passed = () => tr('codeStudio.testsPassedOf', '{{passed}} of {{count}} passed', { passed: formatNumber(counts.passed), count: formatNumber(counts.total) });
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

    // [{ text, tone }] of the line below the buttons. The time only when the last run was one of everything.
    function testSumParts() {
        const { model } = testBook();
        if (testsAreRunning()) {
            const { done, total, failed } = runningTally();
            return [
                { text: total ? tr('codeStudio.testsDone', '{{done}} of {{count}}', { done: formatNumber(done), count: formatNumber(total) }) : tr('codeStudio.testsStarting', 'Starting…') },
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

    /* ---- The view ---- */

    registerView({
        id: 'tests', dock: 'left', order: 50, icon: 'test',
        title: () => tr('codeStudio.testsShow', 'Tests'),
        badge: () => { const { failed, errors } = testBook().model.counts(); return failed + errors ? formatNumber(failed + errors) : ''; },
        mount: mountTests
    });

    function mountTests(host) {
        const filter = tr('codeStudio.testsFilter', 'Filter tests');
        const clear = tr('codeStudio.clearFilter', 'Clear the filter');
        host.classList.add('cs-tests');
        host.innerHTML = `<div class="cs-tests-bar">
                <div class="cs-tests-buttons" role="toolbar" aria-label="${esc(tr('codeStudio.testsRunBar', 'Run tests'))}">
                    <button type="button" class="cs-btn is-small" data-tests-run="all">${csIcon('run-all', 14)}<span>${esc(tr('codeStudio.testsRunAll', 'Run all'))}</span></button>
                    <button type="button" class="cs-iconbtn is-small" data-tests-run="failed">${csIcon('run-failed', 14)}</button>
                    <button type="button" class="cs-iconbtn is-small" data-tests-run="stop">${csIcon('stop', 14)}</button>
                </div>
                <div class="cs-tests-progress" role="progressbar" aria-label="${esc(tr('codeStudio.testsShow', 'Tests'))}" aria-valuemin="0"><i data-cs-tone="success"></i><i data-cs-tone="danger"></i><i data-cs-tone="muted"></i></div>
                <div class="cs-tests-sum" role="status"></div>
                <div class="cs-tests-hints" hidden></div>
                <div class="cs-tests-find">
                    <div class="cs-field">${csIcon('filter', 14)}<input type="text" data-tests-filter placeholder="${esc(filter)}" aria-label="${esc(filter)}" spellcheck="false" autocomplete="off" autocapitalize="off" enterkeyhint="search"><button type="button" class="cs-iconbtn is-small" data-tests-clear title="${esc(clear)}" aria-label="${esc(clear)}" hidden>${csIcon('close', 12)}</button></div>
                    <div class="cs-seg" role="group" aria-label="${esc(tr('codeStudio.testsWhich', 'Which tests are shown'))}"><button type="button" data-tests-failed="">${esc(tr('codeStudio.testsFilterAll', 'All'))}</button><button type="button" data-tests-failed="1">${esc(tr('codeStudio.testsFilterFailed', 'Failed'))}</button></div>
                </div>
            </div>
            <div class="cs-tests-scroll cs-scroll"><div class="cs-search-list cs-tests-list" role="treegrid" aria-label="${esc(tr('codeStudio.testsShow', 'Tests'))}"></div></div>
            <div class="cs-empty" data-tests-empty tabindex="-1" hidden></div>`;
        const input = host.querySelector('[data-tests-filter]');
        const rows = host.querySelector('.cs-tests-list');
        input.addEventListener('input', bind(() => filterTests({ query: input.value })));
        input.addEventListener('keydown', bind(onTestFilterKey));
        host.querySelector('[data-tests-clear]').addEventListener('click', bind(() => {
            filterTests({ query: '' });
            input.focus();
        }));
        host.querySelectorAll('[data-tests-failed]').forEach(button => button.addEventListener('click', bind(() => filterTests({ failed: !!button.dataset.testsFailed }))));
        host.querySelectorAll('[data-tests-run]').forEach(button => button.addEventListener('click', bind(() => pressTestButton(button))));
        const bar = host.querySelector('.cs-tests-buttons');
        bar.addEventListener('keydown', bind(event => moveInToolbar(event, bar, 'button')));
        state.testsView = {
            host, input, drawn: '', empty: '',
            list: createRowList(rows, {
                scroller: host.querySelector('.cs-tests-scroll'), reuse: true, inFlow: 60, kind: () => 'test',
                create: createTestRow, update: updateTestRow, activate: activateTestRow, key: onTestRowKey,
                menu: (event, item) => openMenu(event, () => testRowMenu(item)),
                leave: step => { if (step < 0) input.focus(); }
            })
        };
        rows.addEventListener('pointerover', bind(explainTestRow));
        rows.addEventListener('dblclick', bind(event => { if (event.target.closest('.cs-test') && !event.target.closest('button, .cs-search-fold')) keepTab(); }));
        testsAreLookedAt();
        renderTests();
        return {
            update() {
                testsAreLookedAt();
                renderTests();
            },
            focus: focusTests,
            actions: testActions,
            dispose() {
                state.testsView.list.dispose();
                state.testsView = null;
            }
        };
    }

    function focusTests() {
        const { host, list } = state.testsView;
        const empty = host.querySelector('[data-tests-empty]');
        if (list.items.length) list.focus(list.active);
        else (empty.querySelector('button') || empty).focus({ preventScroll: true });
    }

    function testActions() {
        const { loading, owners } = testBook();
        const isOn = testsRunOnSave();
        return [
            { id: 'on-save', icon: 'watch', active: isOn, disabled: !!testCommandReason('tests-on-save'), title: commandTitle('tests-on-save'), run: toggleTestsOnSave },
            { id: 'fold', icon: 'collapse-all', disabled: !owners.length, title: tr('codeStudio.collapseAll', 'Collapse all'), run: foldAllTests },
            { id: 'refresh', icon: loading ? 'loading' : 'refresh', disabled: !!loading, title: tr('codeStudio.testsAgain', 'Look for tests again'), run: () => { findTests(); } }
        ];
    }

    function foldAllTests() {
        const { open, byHand, foldedHits } = testChoice();
        const { model } = testBook();
        const fold = node => {
            if (!node.children.length) return;
            if (testsAreFiltered()) foldedHits.add(node.key);
            else if (node.kind !== 'project') {
                open.set(node.key, node.kind === 'group'); // An open file shows its groups open again.
                byHand.add(node.key);
            }
        };
        model.roots().forEach(root => root.children.forEach(fold));
        renderTests();
    }

    function filterTests(change) {
        const choice = testChoice();
        Object.assign(choice, change, { foldedHits: new Set() });
        state.testsView.host.querySelector('.cs-tests-scroll').scrollTop = 0;
        renderTests();
    }

    function onTestFilterKey(event) {
        const { list, input } = state.testsView;
        if (event.isComposing || event.ctrlKey || event.metaKey || event.altKey || !['Escape', 'Enter', 'ArrowDown'].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        const first = list.items.find(item => item.kind === 'test');
        if (event.key === 'ArrowDown') list.focus(0);
        else if (event.key === 'Enter') { if (first) chooseTest(first.node, { keep: true }); }
        else if (input.value) filterTests({ query: '' });
        else focusEditor();
    }

    // The second click of a double click starts nothing once more. Another button counts at once: to stop is never too early.
    function pressTestButton(button) {
        const view = state.testsView;
        if (button.getAttribute('aria-disabled') === 'true') {
            flashStatus(button.dataset.reason, 4000);
            return;
        }
        const now = performance.now();
        if (view.pressed && view.pressed.button === button && now - view.pressed.at < TESTS_CLICK_MS) return;
        view.pressed = { button, at: now };
        if (button.dataset.testsRun === 'stop') stopTests();
        else runTests(button.dataset.testsRun === 'failed' ? { failed: true } : { all: true });
    }

    /* ---- Rows ---- */

    function createTestRow() {
        const row = document.createElement('div');
        row.setAttribute('role', 'row');
        row.innerHTML = `<span class="cs-search-main" role="gridcell"><span class="cs-search-fold">${csIcon('chevron-down', 12)}</span><span class="cs-test-sign"></span><span class="cs-test-name"></span><span class="cs-row-label"></span></span><span class="cs-test-end" role="gridcell"></span><span class="cs-search-actions" role="gridcell"></span>`;
        const run = studioButton('cs-iconbtn is-small', event => {
            event.stopPropagation();
            const item = testRowItem(row);
            if (item) runTestNode(item.node);
        });
        run.innerHTML = csIcon('run', 12);
        run.tabIndex = -1;
        row.lastChild.append(run);
        row.querySelector('.cs-search-fold').addEventListener('click', bind(event => {
            const item = testRowItem(row);
            if (!item || item.open === null) return;
            event.stopPropagation();
            foldTest(item.node, !item.open);
        }));
        return row;
    }

    function testRowItem(row) { return state.testsView && row ? state.testsView.list.items.find(item => item.key === row.dataset.key) || null : null; }

    function updateTestRow(row, item) {
        const { node, kind, depth, open, notice } = item;
        const { model } = testBook();
        const [main, end, actions] = row.children;
        const [fold, sign, name, detail] = main.children;
        const isCase = kind === 'test' || kind === 'group';
        const className = `cs-row cs-test${kind === 'notice' ? ' is-notice' : ''}${item.key === testChoice().at ? ' is-active' : ''}`;
        if (row.className !== className) row.className = className;
        row.style.setProperty('--cs-depth', depth);
        setAttribute(row, 'aria-level', depth + 1);
        setAttribute(row, 'aria-expanded', open === null ? null : String(open));
        fold.style.visibility = open === null ? 'hidden' : '';
        row.title = '';    // It is written when the pointer comes.
        if (kind === 'notice') {
            drawTestSign(sign, notice.run.isSoft ? 'soft' : 'failed');
            drawTaskPieces(name, [['#text', testNoticeText(notice)]]);
            setText(detail, testNoticePlace(notice));
            setText(end, '');
            actions.hidden = true;
            return;
        }
        const stands = model.stateOf(node);
        drawTestSign(sign, stands);
        const words = testChoice().query.trim().toLowerCase().split(/\s+/).filter(Boolean);
        const text = kind === 'file' ? baseName(testNodeName(node)) : testNodeName(node);
        drawTaskPieces(name, words.length ? TODO_MODEL.markWords(text, words, value => value.toLowerCase()).map(part => [part.hit ? 'MARK' : '#text', part.text]) : [['#text', text]]);
        const folder = kind === 'file' && node.name.includes('/') ? node.name.slice(0, node.name.lastIndexOf('/')) : '';
        setText(detail, folder || (kind === 'project' && node.owner.whole ? tr('codeStudio.testsWhole', 'This tool reports no single tests.') : ''));
        const { sums } = node;
        const failed = sums.failed + sums.errors;
        const count = sums.passed + sums.failed + sums.skipped + sums.running + sums.waiting + sums.none + sums.unknown;
        const isLeaf = isCase && !node.children.length || kind === 'project' && node.owner.whole;
        setText(end, isLeaf ? testTimeText(node.result) : failed ? `${formatNumber(failed)}/${formatNumber(Math.max(count, failed))}` : count ? formatNumber(count) : '');
        setAttribute(end, 'data-cs-tone', !isLeaf && failed ? 'danger' : null);
        end.classList.toggle('is-old', isLeaf && !!node.live);
        actions.hidden = !canRunTestNode(node);
        const label = tr('codeStudio.testRunNamed', 'Run: {{name}}', { name: text });
        setAttribute(actions.firstChild, 'aria-label', label);
        setAttribute(actions.firstChild, 'title', label);
    }

    function explainTestRow(event) {
        const row = event.target.closest('.cs-test');
        const item = row && testRowItem(row);
        if (!item || event.target.closest('button')) return;
        const { node, notice } = item;
        if (notice) {
            setAttribute(row, 'title', [testNoticePlace(notice), notice.text].filter(Boolean).join('\n').slice(0, 2000));
            return;
        }
        const { result } = node;
        const failure = result && result.state === 'failed' && result.failure;
        const time = testTimeText(result);
        const isLeaf = node.kind === 'test' && !node.children.length;
        const lines = [
            node.kind === 'file' ? testNodeFile(node).slice(WORKSPACE_ROOT.length + 1) : testNodeWay(node),
            isLeaf ? [testStateText(testBook().model.stateOf(node)), time || (result && ['passed', 'failed'].includes(result.state) ? tr('codeStudio.testNoTime', 'Time unknown') : '')].filter(Boolean).join(', ') : testCountParts(node.sums).map(({ text }) => text).join(' · '),
            result && result.reason, failure && failure.message
        ];
        setAttribute(row, 'title', lines.filter(Boolean).join('\n').slice(0, 2000));
    }

    // A click on a file or a project folds it. A test shows its place, one that has failed its result as well.
    function activateTestRow(item, event) {
        const keep = event.type === 'keydown';
        if (item.kind === 'notice') chooseTestNotice(item.notice, { keep });
        else if (item.kind === 'file' || item.kind === 'project' && item.open !== null) foldTest(item.node, !item.open);
        else chooseTest(item.node, { keep });
    }

    async function chooseTest(node, options) {
        markTestRow(node.key);
        const { result, kind } = node;
        const hasFailed = !!result && result.state === 'failed' && !!result.failure;
        if (kind === 'project') showTestResult(testRunKey({ key: node.owner.key }));
        else if (hasFailed || viewIsVisible('test-results') && result) showTestResult(node.key);
        if (kind !== 'project') await openTest(node, options);
    }

    async function chooseTestNotice(notice, options) {
        markTestRow(notice.key);
        showTestResult(notice.key);
        if (notice.path) await openTestPlace({ path: projectPath('', notice.path), line: notice.line || 1 }, options);
    }

    function markTestRow(key) {
        testChoice().at = key;
        if (state.testsView) state.testsView.list.refresh();
    }

    // Like in a tree: Left folds or goes to what it is in, Right unfolds. Space shows a test and stays in the list.
    function onTestRowKey(event, item, index) {
        const { list, input } = state.testsView;
        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
        if (event.key === 'Escape') {
            input.focus();
            return true;
        }
        if (event.key === ' ') {
            if (item.kind === 'file' || item.kind === 'project') foldTest(item.node, !item.open);
            else {
                const back = bind(() => { if (state.testsView) list.focus(list.items.findIndex(row => row.key === item.key)); });
                (item.notice ? chooseTestNotice(item.notice, {}) : chooseTest(item.node, {})).then(back);
            }
            return true;
        }
        if (event.key === 'ArrowLeft') {
            if (item.open) foldTest(item.node, false);
            else {
                const above = list.items.findLastIndex((row, at) => at < index && row.depth < item.depth);
                if (above >= 0) list.focus(above);
            }
            return true;
        }
        if (event.key === 'ArrowRight' && item.open === false) {
            foldTest(item.node, true);
            return true;
        }
        return false;
    }

    function testRowMenu({ node, notice, open }) {
        if (notice) {
            return [
                { label: tr('codeStudio.testShowResult', 'Show the result'), icon: 'output', run: () => showTestResult(notice.key, { focus: true }) },
                ...(notice.path ? [{ label: tr('codeStudio.openPlace', 'Open the place'), icon: 'file', run: () => chooseTestNotice(notice, { keep: true }) }] : []),
                { label: tr('codeStudio.testCopyMessage', 'Copy the message'), icon: 'copy', run: () => copyTextToClipboard(notice.text) }
            ];
        }
        const fold = open === null ? [] : [{ type: 'separator' }, { label: open ? tr('codeStudio.collapse', 'Collapse') : tr('codeStudio.expand', 'Expand'), run: () => foldTest(node, !open) }];
        return [...testNodeMenu(node), ...fold];
    }

    /* ---- Drawing ---- */

    function renderTests() {
        const view = state && state.testsView;
        if (!view || !viewIsVisible('tests')) return; // It catches up when it is shown.
        const book = testBook();
        const { host, input, list } = view;
        const choice = testChoice();
        const inside = host.contains(document.activeElement);
        openFailedTests();
        const rows = book.model.rows({ filter: choice.query, failed: choice.failed, isOpen: testIsOpen });
        const hasTests = book.owners.length > 0;
        if (input.value !== choice.query) input.value = choice.query;
        host.querySelector('[data-tests-clear]').hidden = !choice.query;
        host.querySelector('.cs-tests-bar').hidden = !hasTests;
        host.querySelectorAll('[data-tests-failed]').forEach(button => setAttribute(button, 'aria-pressed', String(!!button.dataset.testsFailed === choice.failed)));
        if (hasTests) {
            renderTestButtons(host);
            renderTestSum(host);
        }
        host.querySelector('.cs-tests-scroll').hidden = !rows.length;
        list.set(rows, { keep: true });
        renderNoTests(host.querySelector('[data-tests-empty]'), book, rows.length);
        if (inside && (!host.contains(document.activeElement) || document.activeElement.closest('[hidden]'))) focusTests();
    }

    function renderTestButtons(host) {
        const isRunning = testsAreRunning();
        const nothing = tr('codeStudio.nothingRuns', 'Nothing is running');
        const reasons = { all: testCommandReason('tests-all'), failed: testBook().model.failed().length ? testsReason() : tr('codeStudio.testsNoneFailed', 'No test has failed.'), stop: isRunning ? '' : nothing };
        const titles = { all: tr('codeStudio.testsAll', 'Run all tests'), failed: `${commandLabel('tests-failed')} (${shortcutText('Shift+F4')})`, stop: tr('codeStudio.testsStop', 'Stop the tests') };
        host.querySelectorAll('[data-tests-run]').forEach(button => {
            const id = button.dataset.testsRun;
            setAttribute(button, 'aria-disabled', reasons[id] ? 'true' : null);
            setAttribute(button, 'data-reason', reasons[id] || null);
            setAttribute(button, 'title', [titles[id], reasons[id]].filter(Boolean).join('\n'));
            setAttribute(button, 'aria-label', titles[id]);
        });
    }

    function renderTestSum(host) {
        const { model } = testBook();
        const isRunning = testsAreRunning();
        const counts = isRunning ? runningTally() : model.counts();
        const bar = host.querySelector('.cs-tests-progress');
        const total = Math.max(1, counts.total);
        const shares = [counts.passed, counts.failed + (counts.errors || 0), counts.skipped + counts.none];
        shares.forEach((share, at) => { bar.children[at].style.width = Math.min(100, share / total * 100).toFixed(2) + '%'; });
        setAttribute(bar, 'aria-valuemax', counts.total);
        setAttribute(bar, 'aria-valuenow', shares.reduce((sum, share) => sum + share, 0));
        const sum = host.querySelector('.cs-tests-sum');
        setAttribute(sum, 'aria-live', isRunning ? 'off' : 'polite'); // Every number read aloud would never end.
        drawTestParts(sum, testSumParts());
        const hints = testHints();
        const box = host.querySelector('.cs-tests-hints');
        box.hidden = !hints.length;
        syncChildren(box, hints.map((hint, at) => ({ key: String(at), ...hint })), () => document.createElement('p'), (line, { text, tone }) => {
            setText(line, text);
            setAttribute(line, 'data-cs-tone', tone);
        });
    }

    // "12 passed · 1 failed", each part with its colour.
    function drawTestParts(element, parts) {
        syncChildren(element, parts.map((part, at) => ({ key: String(at), ...part })), () => document.createElement('span'), (span, { text, tone }) => {
            setText(span, text);
            setAttribute(span, 'data-cs-tone', tone || 'muted');
        });
    }

    const TEST_EXAMPLES = { go: 'name_test.go', node: 'name.test.ts', python: 'test_name.py', rust: 'tests/name.rs' };

    function renderNoTests(empty, { isKnown, loading, seeks, error, owners }, shown) {
        const kinds = studioProjects().flatMap(project => project.kinds).filter(kind => Object.hasOwn(TEST_EXAMPLES, kind));
        const examples = [...new Set(kinds)].map(kind => TEST_EXAMPLES[kind]).join(', ');
        const why = shown ? '' : !isKnown && !error || (loading || seeks) && !owners.length ? 'reading' : !isKnown ? 'failed ' + errorText(error) : !owners.length ? 'none ' + examples : testChoice().query.trim() ? 'filter' : testChoice().failed ? 'all-good' : 'empty';
        empty.hidden = !why;
        if (empty.dataset.shown === why) return;
        empty.dataset.shown = why;
        const action = (label, run) => {
            const actions = document.createElement('div');
            const button = studioButton('cs-btn is-small', run);
            actions.className = 'cs-empty-actions';
            button.textContent = label;
            actions.append(button);
            empty.append(actions);
        };
        const again = () => action(tr('codeStudio.testsAgain', 'Look for tests again'), () => { findTests(); });
        const none = tr('codeStudio.testsNone', 'No tests found yet.');
        setAttribute(empty, 'role', why.startsWith('failed') ? 'alert' : null);
        if (why === 'reading') {
            empty.innerHTML = `<span class="cs-loader" aria-hidden="true"></span><div class="cs-empty-hint" role="status">${esc(tr('codeStudio.testsLooking', 'Looking for tests…'))}</div>`;
        } else if (why === 'filter') {
            empty.innerHTML = emptyPageParts('filter', '', tr('codeStudio.testsFiltered', 'No test matches the filter.'));
            action(tr('codeStudio.clearFilter', 'Clear the filter'), () => {
                filterTests({ query: '' });
                focusTests();
            });
        } else if (why === 'all-good') {
            empty.innerHTML = emptyPageParts('success', '', tr('codeStudio.testsNoneFailed', 'No test has failed.'));
            action(tr('codeStudio.testsShowAll', 'Show all tests'), () => {
                filterTests({ failed: false });
                focusTests();
            });
        } else if (why.startsWith('failed')) {
            empty.innerHTML = emptyPageParts('error', tr('codeStudio.testsNotRead', 'The tests could not be read'), errorText(error));
            action(tr('codeStudio.tryAgain', 'Try again'), () => { findTests(); });
        } else if (why) {
            const hint = examples ? tr('codeStudio.testsNoneHint', 'Files with tests have names like these: {{example}}', { example: examples }) : tr('codeStudio.testsNoProject', 'Tests are found in projects with Go, Node.js, Python or Rust.');
            empty.innerHTML = emptyPageParts('test', none, hint);
            again();
        } else empty.replaceChildren();
    }

    registerStudioCommands('view', [
        ['tests-show', () => tr('codeStudio.testsShow', 'Tests'), {
            icon: 'test', words: ['test explorer', 'unit tests', 'testliste', 'tests anzeigen'], checked: () => viewIsVisible('tests'), run: () => toggleView('tests')
        }]
    ]);
    registerStatusItem({ id: 'tests', side: 'left', order: 35, render: () => testStatus() });
    on('tests', () => {
        renderTests();
        renderStatus();
        refreshStartPage('run');
        // The heads are measured when they are drawn, so only when they say something else.
        const { loading, owners } = testBook();
        const heads = [viewBadge('tests'), viewBadge('test-results'), !!loading, owners.length > 0, testsRunOnSave(), testsAreRunning()].join('|');
        if (state.testHeads === heads) return;
        state.testHeads = heads;
        refreshHeads();
    });

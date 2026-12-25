    // The right side of the results: a test, a run or what went wrong outside of the tests. Everything a program has written is
    // only ever text here, and no button is made of it.
    //   createTestPage(host)   { show(item), focus(), dispose() }, item as testResultItems() gives it

    const TEST_COMPARE = window.CodeStudioTestCompare;
    const TEST_COMPARE_LINES = 7;          // from here on the comparison is worth a tab of its own
    const TEST_OUTPUT_SHOWN = 200 * 1024;  // of a long output only the end is drawn

    function createTestPage(host) {
        host.innerHTML = `<header class="cs-result-head">
                <button type="button" class="cs-iconbtn is-small cs-result-back">${csIcon('back', 14)}</button>
                <span class="cs-test-sign"></span><h3 class="cs-result-title"></h3><button type="button" class="cs-result-place"></button><span class="cs-result-time"></span>
                <div class="cs-result-actions"></div>
            </header>
            <div class="cs-result-body cs-scroll" tabindex="0"></div>`;
        const [head, body] = host.children;
        const back = head.querySelector('.cs-result-back');
        const backText = tr('codeStudio.testsBack', 'Back to the list');
        const page = { host, head, body, item: null, drawn: '', output: null, cleanUp: null };
        setAttribute(back, 'title', backText);
        setAttribute(back, 'aria-label', backText);
        back.addEventListener('click', bind(() => {
            testChoice().page = 'list';
            renderTestResults();
            state.testResults.list.focus(Math.max(0, state.testResults.list.items.findIndex(item => item.key === state.testResults.shown)));
        }));
        head.querySelector('.cs-result-place').addEventListener('click', bind(() => openResultPlace(page.item, {})));
        body.addEventListener('keydown', bind(event => {
            if (event.key !== 'Escape' || event.target !== body) return;
            event.preventDefault();
            event.stopPropagation();
            state.testResults.list.focus(Math.max(0, state.testResults.list.items.findIndex(item => item.key === state.testResults.shown)));
        }));
        return {
            show(item) {
                const isOther = !page.item || page.item.key !== item.key;
                page.item = item;
                if (item.kind === 'run') drawTestRunPage(page, item.record);
                else if (item.kind === 'notice') drawTestNoticePage(page, item.notice);
                else drawTestNodePage(page, item.node);
                if (isOther) body.scrollTop = item.kind === 'run' ? body.scrollHeight : 0;
            },
            focus: () => body.focus({ preventScroll: true }),
            dispose() { if (page.cleanUp) page.cleanUp(); }
        };
    }

    /* ---- The head ---- */

    function drawResultHead({ head }, { sign, title, tip = title, place = '', time = '', actions }) {
        const at = head.querySelector('.cs-result-place');
        const name = head.querySelector('.cs-result-title');
        drawTestSign(head.querySelector('.cs-test-sign'), sign, 16);
        setText(name, title);
        setAttribute(name, 'title', tip);
        at.hidden = !place;
        setText(at, place ? place.slice(place.lastIndexOf('/') + 1) : '');
        setAttribute(at, 'title', place ? `${place}\n${tr('codeStudio.testToPlace', 'Go to the place')}` : null);
        setText(head.querySelector('.cs-result-time'), time);
        syncChildren(head.querySelector('.cs-result-actions'), actions.filter(Boolean).map(action => ({ key: action.id, action })), ({ action }) => {
            const button = studioButton(`cs-btn is-small${action.id === 'aura' ? ' is-ai' : ''}`, () => button.csAction.run());
            button.dataset.resultAction = action.id;
            button.innerHTML = '<span class="cs-action-icon"></span><span></span>';
            return button;
        }, (button, { action }) => {
            button.csAction = action;
            setIcon(button.firstChild, action.icon, 14);
            setText(button.lastChild, action.label);
            button.disabled = !!action.reason;
            setAttribute(button, 'title', [action.label, action.reason].filter(Boolean).join('\n')); // In a narrow view the words are hidden.
        });
    }

    // The test stays on the page while it runs again.
    function testAgainAction(run, reason = testsReason()) {
        return {
            id: 'again', icon: 'restart', label: tr('codeStudio.testAgain', 'Run again'), reason,
            run() {
                testChoice().keeps = state.testResults.page && state.testResults.shown;
                run();
            }
        };
    }

    // Draws the body only when it is another one, so a selection in it stays.
    function drawResultBody(page, key, parts) {
        if (page.drawn === key) return false;
        page.drawn = key;
        if (page.cleanUp) page.cleanUp();
        Object.assign(page, { cleanUp: null, output: null });
        page.body.replaceChildren(...parts().filter(Boolean));
        return true;
    }

    function resultPart(tag, className, text) {
        const element = document.createElement(tag);
        element.className = className;
        if (text !== undefined) setSignText(element, text);
        return element;
    }

    function resultLine(text, tone) {
        const line = resultPart('p', 'cs-result-note', text);
        if (tone) line.dataset.csTone = tone;
        return line;
    }

    /* ---- A test ---- */

    let resultSerial = 0;
    const resultIds = new WeakMap();    // a number for each result, to see whether it is still the same

    function resultId(result) {
        if (!result) return 0;
        if (!resultIds.has(result)) resultIds.set(result, resultSerial += 1);
        return resultIds.get(result);
    }

    function drawTestNodePage(page, node) {
        const { model } = testBook();
        const { result } = node;
        const stands = model.stateOf(node);
        const failure = result && result.state === 'failed' ? result.failure : null;
        const place = testPlace(node);
        const output = model.outputOf(node);
        const time = testTimeText(result);
        const hasFailed = !!result && result.state === 'failed';
        drawResultHead(page, {
            sign: stands, title: testNodeWay(node), place: testPlaceLabel(place),
            time: node.live ? testStateText(stands) : [testStateText(stands), time || (result && ['passed', 'failed'].includes(result.state) && !node.children.length ? tr('codeStudio.testNoTime', 'Time unknown') : '')].filter(Boolean).join(', '),
            actions: [
                place.path && { id: 'place', icon: 'goto-line', label: tr('codeStudio.testToPlaceShort', 'To the place'), run: () => openTest(node, {}) },
                testAgainAction(() => runTestNode(node), testsReason() || (testNodeScope(node) ? '' : tr('codeStudio.testsWhole', 'This tool reports no single tests.'))),
                hasFailed && !whyNotDebugTestNode(node) && { id: 'debug', icon: 'debug-start', label: runActionText('debug'), run: () => { debugTestNode(node); } },
                hasFailed && canFixTests() && { id: 'aura', icon: 'ai-fix', label: fixText(), run: () => { fixTestNode(node); } }
            ]
        });
        page.host.classList.toggle('is-old', !!node.live);
        // Beside a comparison the first line of the message is enough.
        const message = failure && failure.message || '';
        const isShort = !!failure && !!failure.labels && message.trim().includes('\n');
        const asked = result && result.run.isOver ? testAskedText(result.run) : '';
        drawResultBody(page, ['test', node.key, resultId(result), stands === 'none', output.text.length, asked].join('|'), () => [
            asked && resultLine(asked),
            testRunsText(result) && resultLine(testRunsText(result) + '.', result.bad ? 'danger' : null),
            stands === 'none' && resultLine(result && result.state !== 'none' ? tr('codeStudio.testBelowNone', 'A test in it has no result.') : tr('codeStudio.testNoEnd', 'The test did not come to its end, so nobody knows how it would have ended.'), 'warning'),
            result && result.state === 'skipped' && result.reason && resultLine(tr('codeStudio.testSkipReason', 'Reason: {{reason}}', { reason: RUNS.cleanLabel(result.reason, 2000) })),
            hasFailed && !failure && resultLine(node.children.length ? tr('codeStudio.testBelowFailed', 'A test in it has failed.') : tr('codeStudio.testNoMessage', 'The tool gave no reason. The output can say more.')),
            message && resultPart('pre', 'cs-result-message', isShort ? message.trim().split('\n')[0] : message),
            failure && failure.labels && comparisonPart(node, failure),
            ...(failure && failure.also || []).map(alsoPart),
            isShort && foldedPart(tr('codeStudio.testWholeMessage', 'The whole message'), message),
            failure && failure.stack && foldedPart(tr('codeStudio.testStack', 'Where it happened'), failure.stack),
            output.text && titledOutput(output.text),
            !failure && !output.text && stands !== 'none' && resultLine(result ? tr('codeStudio.testSilent', 'This test has written nothing.') : tr('codeStudio.testNeverRan', 'Not run yet'))
        ]);
    }

    // Another failure of the same test, with its place.
    function alsoPart({ message, path, line }) {
        const part = resultPart('div', 'cs-result-also');
        part.append(resultPart('pre', 'cs-result-message', message || ''));
        if (!path) return part;
        const place = { path: projectPath('', path), line: line || 1 };
        const button = studioButton('cs-result-place', () => openTestPlace(place));
        setText(button, `${baseName(path)}${line ? ':' + line : ''}`);
        setAttribute(button, 'title', testPlaceLabel(place));
        part.append(button);
        return part;
    }

    function foldedPart(title, text) {
        const part = resultPart('details', 'cs-result-more');
        const head = resultPart('summary', '');
        head.innerHTML = csIcon('chevron-down', 12);
        head.append(title);
        part.append(head, resultPart('pre', 'cs-result-output', text));
        return part;
    }

    function titledOutput(text) {
        const part = resultPart('section', 'cs-result-printed');
        part.append(resultPart('h4', '', tr('codeStudio.testOutput', 'Output')), resultPart('pre', 'cs-result-output', text));
        return part;
    }

    function comparisonPart(node, failure) {
        const sides = testComparedSides(failure);
        const part = resultPart('section', 'cs-result-compare');
        const columns = resultPart('div', 'cs-result-sides');
        const pieces = TEST_COMPARE.comparedValues(sides[0].text, sides[1].text);
        sides.forEach(({ id, label, text }, at) => {
            const side = resultPart('figure', 'cs-result-side');
            const value = resultPart('pre', 'cs-scroll');
            side.dataset.side = id;
            pieces[at].forEach(piece => value.append(...(piece.isOther ? [resultPart('mark', '', piece.text)] : signNodes(piece.text))));
            if (!text) value.append(resultPart('i', '', tr('codeStudio.testEmptyValue', 'empty')));
            value.tabIndex = 0;
            const name = resultPart('figcaption', '', label);
            name.id = `cs-side-${studioDomId()}`;
            value.setAttribute('aria-labelledby', name.id);
            side.append(name, value);
            columns.append(side);
        });
        part.append(columns);
        const foot = resultPart('div', 'cs-result-foot');
        if (failure.from === 'text') foot.append(resultPart('span', '', tr('codeStudio.testFromText', 'Read from the message')));
        if (sides.some(({ text }) => text.split('\n').length >= TEST_COMPARE_LINES)) {
            const open = studioButton('cs-btn is-small', () => openTestComparison(node, sides));
            open.innerHTML = csIcon('diff', 14);
            open.append(tr('codeStudio.testOpenCompare', 'Open the comparison'));
            foot.append(open);
        }
        if (foot.firstChild) part.append(foot);
        return part;
    }

    function openTestComparison(node, sides) {
        const path = testNodeFile(node);
        const name = testNodeName(node, 60);
        const side = ({ id, label, text }) => ({ type: 'text', path, text, name: label, label: JSON.stringify([node.key, id, text]) });
        // Red is what came and green what should be there, as on the page.
        const of = id => side(sides.find(one => one.id === id));
        openDiff(of('actual'), of('expected'), { path, title: tr('codeStudio.testCompareTab', '{{name}} (comparison)', { name }) });
    }

    /* ---- What went wrong outside of the tests ---- */

    function drawTestNoticePage(page, notice) {
        const { run: record, path, line, text, code } = notice;
        const place = path ? { path: projectPath('', path), line: line || 1 } : null;
        const problem = place && code !== 'tool_missing' ? { file: place.path, line: place.line, column: 1, severity: 'error', message: text, source: TEST_PROBLEMS } : null;
        const canFix = aiState(problem ? 'edit' : 'agent').available && !['tool_missing', 'output_missing'].includes(code);
        page.host.classList.toggle('is-old', testsAreRunning());
        drawResultHead(page, {
            sign: TEST_NOTICES.isSoft(notice) ? 'soft' : 'failed', title: testNoticeTitle(notice), place: place ? testPlaceLabel(place) : '',
            actions: [
                place && { id: 'place', icon: 'goto-line', label: tr('codeStudio.testToPlaceShort', 'To the place'), run: () => openTestPlace(place) },
                testAgainAction(() => { repeatTests(record); }),
                canFix && { id: 'aura', icon: 'ai-fix', label: fixText(), run: () => { if (problem) fixProblem(problem); else fixTestRun(record); } }
            ]
        });
        drawResultBody(page, ['notice', notice.key, resultId(notice), record.isOver].join('|'), () => {
            const tool = resultPart('div', 'cs-result-missing');
            if (code === 'tool_missing') page.cleanUp = showMissing(tool, { tool: notice.tool || '', project: ownerProjectOf(record), close: false, then: () => { repeatTests(record); } });
            return [
                code === 'tool_missing' && tool,
                testDoubtText(notice) && resultLine(testDoubtText(notice)),
                text && resultPart('pre', 'cs-result-message', text),
                (!text || !path) && record.text && titledOutput(shownOutput(record.text))
            ];
        });
    }

    function ownerProjectOf(record) { return (testBook().owners.find(owner => owner.key === record.key) || {}).project || null; }

    // The whole run, for Aura: the command and the end of what it has written.
    async function fixTestRun(record) {
        const instance = state;
        const isRead = await testOutputIsRead(record);
        if (!isLiveInstance(instance)) return false;
        return runWithInstance(instance, () => {
            const run = testRunOf(record);
            if (isRead && run && !record.hasGap) return fixRun({ command: runCommandText(run), cwd: projectPath(codeStudioDesktopPath(run.cwd)), exitCode: run.exit_code, output: record.text });
            flashStatus(tr('codeStudio.runOutputNotHere', 'The output could not be read completely, so Aura was not asked.'), 6000);
            return false;
        });
    }

    /* ---- A run ---- */

    function drawTestRunPage(page, record) {
        const run = testRunOf(record);
        const active = !record.isOver;
        const { model } = testBook();
        const root = model.root(record.key);
        const isWhole = !!root && root.owner.whole;
        const view = run ? viewOfRun(run) : null;
        const ended = view && !RUNS.isActive(run);
        const hasTrouble = model.notices(record.key).some(notice => notice.run === record && ['run_error', 'sum_differs'].includes(notice.code));
        page.host.classList.remove('is-old');
        drawResultHead(page, {
            sign: testRunState(record), title: record.name, time: ended ? runText(RUNS.duration(RUNS.lasted(run, runsNow()))) : '',
            actions: [
                active ? { id: 'stop', icon: 'stop', label: tr('codeStudio.stop', 'Stop'), run: stopTests } : testAgainAction(() => { repeatTests(record); }),
                !active && (hasTrouble || isWhole && testRunState(record) === 'failed') && canFixTests() && { id: 'aura', icon: 'ai-fix', label: fixText(), run: () => { fixTestRun(record); } }
            ]
        });
        if (drawResultBody(page, ['run', record.key, record.order === Infinity ? record.name : record.order].join('|'), () => {
            const said = resultPart('div', 'cs-result-said');
            const pre = resultPart('pre', 'cs-result-output');
            page.output = { said, pre, length: 0, isCut: false };
            return [said, pre];
        })) page.body.scrollTop = 0;
        drawRunSaid(page.output.said, record, { run, view, ended, isWhole });
        drawRunText(page, record);
    }

    // What is known about the run besides its output.
    function drawRunSaid(host, record, { view, ended, isWhole }) {
        const { model } = testBook();
        const note = testRunNote(record);
        const parts = testCountParts(model.tally(record), { all: false });
        const isOdd = ended && !note && !['done', 'failed'].includes(view.state);
        const lines = [
            ...(note ? [note] : []),
            ...(isOdd ? [{ text: [runText(view.word), runText(view.detail)].filter(Boolean).join(' '), tone: view.tone }] : []),
            ...(parts.length ? [{ parts }] : []),
            ...(record.isOver && model.notices(record.key).some(notice => notice.run === record && notice.code === 'no_tests') ? [{ text: tr('codeStudio.testsNoneRan', 'The tool found no tests to run.'), tone: 'warning' }] : []),
            ...(isWhole ? [{ text: tr('codeStudio.testsWhole', 'This tool reports no single tests.') }] : []),
            ...(testAskedText(record) ? [{ text: testAskedText(record) }] : []),
            ...(!record.id && !record.isOver ? [{ text: tr('codeStudio.testsWaitTurn', 'Waiting for its turn…') }] : [])
        ];
        host.hidden = !lines.length;
        syncChildren(host, lines.map((line, at) => ({ key: (line.parts ? 'parts' : 'text') + at, ...line })), () => resultPart('p', 'cs-result-note'), (line, { text, tone, parts: some }) => {
            if (some) drawTestParts(line, some);
            else setText(line, text);
            setAttribute(line, 'data-cs-tone', tone || null);
        });
    }

    function shownOutput(text) {
        if (text.length <= TEST_OUTPUT_SHOWN) return text;
        const end = text.slice(-TEST_OUTPUT_SHOWN);
        return `…\n${end.slice(end.indexOf('\n') + 1)}`;
    }

    // New lines are added below the others, so a selection stays and a long output costs no more than a short one. Who has
    // scrolled up stays there.
    function drawRunText({ body, output }, record) {
        const { pre } = output;
        const { text, dropped } = record;
        const total = dropped + text.length;
        if (total === output.length) {
            if (!total && record.isOver && !pre.firstChild && output.said.hidden) pre.append(resultPart('i', '', tr('codeStudio.testsSilentRun', 'The run has written nothing.')));
            return;
        }
        const isAtEnd = body.scrollHeight - body.scrollTop - body.clientHeight < 40;
        const added = total - output.length;
        if (output.length && added <= text.length && pre.textContent.length + added <= 2 * TEST_OUTPUT_SHOWN) pre.lastChild.appendData(text.slice(-added));
        else pre.textContent = shownOutput(text);
        output.length = total;
        if (isAtEnd) body.scrollTop = body.scrollHeight;
    }

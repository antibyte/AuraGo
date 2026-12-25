    // The tests in the text.
    //   Above a test     a row that starts it and shows how it stands, see editor-lens.js. Above a function the tests that use it, as
    //                    far as the language server has told who does (lsp-counts.js)
    //   Where it failed  a sign beside the number and a few words behind the line, which are not a part of the text
    //   testLineNow(tab, line, node)   where a line of the last run, or a test, is now
    // Results are those of the text that ran. As soon as the file is another one they turn grey, and get their colour back when
    // the change is undone. The marks move with their lines, see editor-marks.js.

    const TEST_TEXT_LENGTH = 80;
    const TEST_TEXT_LEAST = 90;            // pixels: with less room only the sign is there
    const TEST_MARKS_MAX = 500;            // in one file
    const TEST_SOURCES_MAX = 40;           // files that are read to know which test a place is in

    /* ---- The text that ran ---- */

    // The texts of the open files as they are on the disk when the tests start: path -> document or text.
    function openTestTexts(id) {
        const texts = new Map();
        windowsOnWorkspace(id).forEach(instance => runWithInstance(instance, () => state.openTabs.filter(isSourceTab).forEach(tab => {
            const doc = tab.modified ? String(tab.saved || '') : tabDoc(tab);
            if (doc && !texts.has(tab.path)) texts.set(tab.path, doc);
        })));
        return texts;
    }

    // null: nobody knows what ran, for example after a reload. Then the file counts as it is.
    function textOfRun(record, path) { return record && record.texts ? record.texts.get(path) || null : null; }

    function isTextOfRun(record, tab) {
        const then = textOfRun(record, tab.path);
        const doc = tabDoc(tab);
        if (!then || !doc) return true;
        const known = tab.testText;
        if (known && known.then === then && known.doc === doc) return known.isSame;
        const isSame = typeof then === 'string' ? doc.length === then.length && doc.toString() === then : then === doc || then.eq(doc);
        tab.testText = { then, doc, isSame };
        return isSame;
    }

    // A line of the text that ran in the text of now. 0: it is gone.
    function lineSinceRun(record, tab, line) {
        const doc = tabDoc(tab);
        if (!doc || isTextOfRun(record, tab)) return line;
        const then = textOfRun(record, tab.path).toString().split('\n');
        const now = doc.toString().split('\n');
        const at = line - 1;
        if (at >= then.length) return line;
        let head = 0, tail = 0;
        while (head < then.length && head < now.length && then[head] === now[head]) head += 1;
        if (at < head) return line;
        while (tail < then.length - head && tail < now.length - head && then[then.length - 1 - tail] === now[now.length - 1 - tail]) tail += 1;
        if (at >= then.length - tail) return line + now.length - then.length;
        // In the part that is another one: the same line nearest to where it was.
        const places = now.flatMap((text, place) => (place >= head && place < now.length - tail && text === then[at] ? [place] : []));
        return places.length ? places.reduce((best, place) => (Math.abs(place - at) < Math.abs(best - at) ? place : best)) + 1 : 0;
    }

    function testLineNow(tab, line, node) {
        if (node && node.kind !== 'file') {
            const test = testsInTab(tab).find(one => one.id === (node.test || {}).id);
            if (test) return test.line;
        }
        const [view] = editorViewsOf(tab);
        const mark = view && !node ? editorMarks(view.state, 'test').find(one => one.ran === line) : null;
        if (mark) return mark.line;
        const record = testBook().last.get((testOwnerOf(tab.path) || {}).key);
        return record && !node ? lineSinceRun(record, tab, line) || line : line;
    }

    /* ---- The tests of the text ---- */

    // What stands in the text now, also when it is not saved.
    function testsInTab(tab) {
        const owner = isSourceTab(tab) ? testOwnerOf(tab.path) : null;
        const doc = owner && tabDoc(tab);
        if (!doc || isHugeText(doc)) return [];
        const known = tab.testsFound;
        if (known && known.doc === doc && known.owner === owner) return known.tests;
        const path = codeStudioDesktopPath(tab.path);
        const file = owner.dir ? path.slice(owner.dir.length + 1) : path;
        const tests = TEST_SCAN.testsInLines(owner.runner, doc.toString().split('\n').map((text, at) => ({ file, line: at + 1, text })));
        tab.testsFound = { doc, owner, tests };
        return tests;
    }

    const TEST_LENS_ICONS = { passed: 'success', failed: 'error', skipped: 'skipped', running: 'loading', waiting: 'clock', none: 'help', unknown: 'run' };

    // How the nodes stand together, the worst first.
    function commonTestState(nodes) {
        const states = new Set(nodes.map(node => (node ? testBook().model.stateOf(node) : 'unknown')));
        return ['running', 'waiting', 'failed', 'none', 'unknown', 'passed', 'skipped'].find(name => states.has(name)) || 'unknown';
    }

    function testLensItem(owner, tests, { text, tab = null }) {
        const { model } = testBook();
        const nodes = tests.map(test => model.test(owner.key, test.id));
        const stands = commonTestState(nodes);
        const results = nodes.map(node => node && node.result).filter(Boolean);
        const isOld = !!tab && results.some(result => !isTextOfRun(result.run, tab)) && !['running', 'waiting'].includes(stands);
        const why = testsReason();
        const failed = nodes.map(node => node && node.result && node.result.failure).find(Boolean);
        const said = stands === 'unknown' ? '' : [testStateText(stands), ...(nodes.length === 1 ? [testRunsText(results[0]), testTimeText(results[0])] : [])].filter(Boolean).join(', ');
        const title = [
            why || (tests.length === 1 && !tests[0].group ? tr('codeStudio.testLensRun', 'Run this test') : tr('codeStudio.testLensRunAll', 'Run these tests')),
            said, isOld ? testOldText() : '', failed && stands === 'failed' ? testFailureLine(failed, 200) : ''
        ].filter(Boolean).join('\n');
        return {
            text, icon: TEST_LENS_ICONS[stands], title, tone: isOld ? '' : (TEST_SIGNS[stands] || [])[1] === 'muted' ? '' : TEST_SIGNS[stands][1],
            run: why ? null : () => runTests({ owner: owner.key, tests })
        };
    }

    function testOldText() { return tr('codeStudio.testChangedSince', 'Changed since the last run'); }

    registerLensProvider('test', {
        order: 20,
        provide(tab, symbols) {
            const owner = isSourceTab(tab) && !tab.problem ? testOwnerOf(tab.path) : null;
            if (!owner) return testedFunctions(tab, symbols);
            if (!owner.runner.can.one) return [];
            return testsInTab(tab).map(test => ({
                line: test.line,
                items: [testLensItem(owner, [test], { tab, text: test.group ? tr('codeStudio.testLensGroup', 'Tests of this group') : tr('codeStudio.testLens', 'Test: {{name}}', { name: RUNS.cleanLabel(test.name, 60) }) })]
            }));
        }
    });

    /* ---- The tests of a function ---- */

    // Which of the places that use a function lie in a test. The files of the tests are read once.
    function testedFunctions(tab, symbols) {
        if (!isSourceTab(tab) || tab.problem || !tab.counts || !countLanguage(tab)) return [];
        const { known } = tabCounts(tab);
        return COUNTS_MODEL.countedSymbols(symbols).flatMap(({ key, symbol }) => {
            const places = ((known.get(key) || {}).places || []).filter(({ path }) => testOwnerOf(path));
            const owner = places.length ? testOwnerOf(places[0].path) : null;
            if (!owner || !owner.runner.can.one) return [];
            const tests = new Map();
            places.filter(({ path }) => testOwnerOf(path) === owner).forEach(({ path, line }) => {
                const test = testOfPlace(owner, path, line, tab);
                if (test && !test.group) tests.set(test.id, test);
            });
            const list = [...tests.values()];
            if (!list.length) return [];
            const text = list.length === 1 ? tr('codeStudio.testLens', 'Test: {{name}}', { name: RUNS.cleanLabel(list[0].name, 60) }) : countedText('codeStudio.testsCount', ['1 test', '{{count}} tests', '{{count}} tests'], list.length);
            return [{ line: symbol.line, items: [testLensItem(owner, list, { text })] }];
        });
    }

    function testOfPlace(owner, path, line, tab) {
        const sources = state.testSources || (state.testSources = new Map());
        const source = sources.get(path);
        if (source && source.texts) return TEST_SCAN.testAtLine(source.tests, source.texts, line);
        if (source || sources.size >= TEST_SOURCES_MAX) return null;
        const mine = { texts: null, tests: [] };
        sources.set(path, mine);
        const instance = state;
        const file = codeStudioDesktopPath(path);
        readTestFile(requestsOf(instance), file).then(text => {
            if (text === null || instance.testSources !== sources || sources.get(path) !== mine) return;
            const name = owner.dir ? file.slice(owner.dir.length + 1) : file;
            mine.texts = text.split('\n');
            mine.tests = TEST_SCAN.testsInLines(owner.runner, mine.texts.map((content, at) => ({ file: name, line: at + 1, text: content })));
            runWithInstance(instance, () => { if (state.openTabs.includes(tab)) refreshLenses(tab); });
        }, () => { sources.delete(path); });
        return null;
    }

    /* ---- Where a test failed ---- */

    // "got 2, want 3", or the first line of the message.
    function testFailureLine({ message, labels, expected, actual }, most = TEST_TEXT_LENGTH) {
        const short = value => typeof value === 'string' && value.length <= 30 && !value.includes('\n');
        if (labels && short(expected) && short(actual)) {
            const values = { actual: RUNS.cleanLabel(actual, 30) || '""', expected: RUNS.cleanLabel(expected, 30) || '""' };
            return RUNS.cleanLabel(labels[0] === 'left' ? tr('codeStudio.testSidesLine', 'left {{actual}}, right {{expected}}', values) : tr('codeStudio.testValuesLine', 'got {{actual}}, expected {{expected}}', values), most);
        }
        // "Received unexpected error:" says nothing without the line below it.
        const [first = '', second = ''] = String(message || '').split('\n').map(line => line.trim()).filter(Boolean);
        return RUNS.cleanLabel((first.endsWith(':') ? `${first} ${second}` : first) || tr('codeStudio.testFailed', 'Failed'), most);
    }

    // path -> [{ line, key, text, count, record }] for these files, one for each line. The first failure of a line stands for all.
    function failedLines(paths) {
        const { model } = testBook();
        const files = new Map();
        model.failed().forEach(node => {
            const { result } = node;
            const failure = result && result.state === 'failed' ? result.failure : null;
            if (!failure) return;
            [failure, ...(failure.also || [])].filter(place => place.path && place.line).forEach(place => {
                const path = projectPath('', place.path);
                if (!paths.has(path)) return;
                if (!files.has(path)) files.set(path, new Map());
                const lines = files.get(path);
                if (lines.has(place.line)) lines.get(place.line).nodes.add(node.key);
                else lines.set(place.line, { line: place.line, key: node.key, text: testFailureLine(place), nodes: new Set([node.key]), record: result.run });
            });
        });
        return files;
    }

    const testTextParts = onceForEditor(cm => {
        const setOld = cm.StateEffect.define();
        const open = cm.Facet.define();    // (key) => shows the result
        // Every edit makes the results old at once. Whether it was taken back is looked at when nobody types.
        const old = cm.StateField.define({
            create: () => false,
            update(value, transaction) {
                const effect = transaction.effects.find(one => one.is(setOld));
                return effect ? effect.value : value || transaction.docChanged;
            }
        });
        class TestText extends cm.WidgetType {
            constructor(mark, isOld) {
                super();
                Object.assign(this, { key: mark.node, text: mark.count > 1 ? `${mark.text} (+${mark.count - 1})` : mark.text, isOld });
            }

            eq(other) { return other.key === this.key && other.text === this.text && other.isOld === this.isOld; }

            // Like the name behind the line in blame-line.js: without a size of its own it never moves or breaks the line.
            toDOM(view) {
                const place = document.createElement('span');
                place.className = `cs-test-line${this.isOld ? ' is-old' : ''}`;
                place.setAttribute('aria-hidden', 'true');    // The sign beside the number has the words.
                const text = document.createElement('span');
                text.textContent = signText(this.text);
                if (this.isOld) text.title = testOldText();
                text.addEventListener('mousedown', event => event.preventDefault());
                text.addEventListener('click', () => view.state.facet(open).forEach(run => run(this.key)));
                place.append(text);
                return place;
            }

            ignoreEvent() { return true; }
        }
        const { field: marks } = editorMarkParts(cm);
        const drawn = cm.EditorView.decorations.compute([marks, old, 'doc'], editorState => {
            const isOld = editorState.field(old);
            const lines = new Set();
            const texts = editorMarks(editorState, 'test').filter(({ line }) => line <= editorState.doc.lines && !lines.has(line) && lines.add(line))
                .map(mark => cm.Decoration.widget({ widget: new TestText(mark, isOld || !!mark.edited), side: 2 }).range(editorState.doc.line(mark.line).to));
            return cm.Decoration.set(texts, true);
        });
        // The words end where the editor ends, whatever is in front of them.
        const fit = cm.ViewPlugin.define(view => {
            const measure = {
                key: 'cs-test-line',
                read: () => {
                    const texts = Array.from(view.contentDOM.querySelectorAll('.cs-test-line'));
                    if (!texts.length) return [];
                    const right = view.scrollDOM.getBoundingClientRect().left + view.scrollDOM.clientWidth - minimapWidth(view);
                    return texts.map(element => [element.firstChild, Math.floor(right - element.getBoundingClientRect().left - 2 * view.defaultCharacterWidth - 12)]);
                },
                write: rooms => rooms.forEach(([text, room]) => {
                    text.hidden = room < TEST_TEXT_LEAST;
                    text.style.maxWidth = Math.max(0, room) + 'px';
                })
            };
            view.requestMeasure(measure);
            return { update(update) { if (update.docChanged || update.viewportChanged || update.geometryChanged || update.transactions.length) view.requestMeasure(measure); } };
        });
        return { setOld, old, open, extensions: [old, drawn, fit] };
    });

    registerEditorExtension('test-line', {
        order: 80,
        create: (_tab, cm) => [testTextParts(cm).extensions, testTextParts(cm).open.of(bind(key => showTestResult(key)))]
    });

    // Whether the end of this line is taken. Two texts would lie on each other.
    function testTextAt(view, line) { return editorMarks(view.state, 'test').some(mark => mark.line === line); }

    registerGutterSign('test', {
        lane: 'signs', order: 30,
        sign: mark => {
            const isOld = !!mark.edited || !!mark.isOld;
            const more = mark.count > 1 ? countedText('codeStudio.testMoreHere', ['', '', '{{count}} tests failed here'], mark.count) : '';
            return { icon: 'error', tone: isOld ? 'muted' : 'danger', title: [mark.text, more, isOld ? testOldText() : ''].filter(Boolean).join('\n') };
        },
        press: ({ mark }) => { if (mark) showTestResult(mark.node); },
        menu: ({ tab, line, mark, event }) => {
            const node = mark && testBook().model.node(mark.node);
            if (node) openMenu(event, () => [...testNodeMenu(node), ...breakpointLineItems(tab, line)]);
        }
    });

    // Marks that are there stay where the edits have moved them. New ones are looked for in the text of now.
    function markFailedLines(tab, files = failedLines(new Set([tab.path]))) {
        const [view] = editorViewsOf(tab);
        if (!view) return;
        const now = new Map(editorMarks(view.state, 'test').map(mark => [mark.id, mark]));
        const places = isHugeText(view.state.doc) ? [] : [...(files.get(tab.path) || new Map()).values()].slice(0, TEST_MARKS_MAX);
        const marks = places.flatMap(({ line, key, text, nodes, record }) => {
            const id = `${record.key}|${record.id || record.order}|${line}`;
            const known = now.get(id);
            const place = known ? known.line : lineSinceRun(record, tab, line);
            return place ? [{ line: place, id, ran: line, tone: 'danger', node: key, text, count: nodes.size, ...(known && known.edited ? { edited: true } : {}) }] : [];
        });
        const isOld = places.some(({ record }) => !isTextOfRun(record, tab));
        setEditorMarks(tab, 'test', marks.map(mark => ({ ...mark, isOld })));
        const { setOld, old } = testTextParts();
        updateEditorStates(tab, editorState => (editorState.field(old, false) === isOld || editorState.field(old, false) === undefined ? null : { effects: setOld.of(isOld) }));
    }

    // How the tests of a file stand, as one text: only when it changes the rows are drawn again.
    function testFace(tab) {
        const owner = testOwnerOf(tab.path);
        const { model, last } = testBook();
        if (!owner) return tab.counts ? [...last.values()].map(record => `${record.order}${record.isOver}`).join() : '';
        return testsInTab(tab).map(test => {
            const node = model.test(owner.key, test.id);
            return node ? `${model.stateOf(node)}${node.result ? resultId(node.result) : ''}` : '-';
        }).join() + !!testsReason();
    }

    function drawTestsInTabs() {
        const tabs = state.openTabs.filter(tab => isSourceTab(tab) && editorViewsOf(tab).length);
        if (!tabs.length) return;
        const files = failedLines(new Set(tabs.map(tab => tab.path)));
        tabs.forEach(tab => {
            markFailedLines(tab, files);
            const face = testFace(tab);
            if ((tab.testFace || '') === face) return;
            tab.testFace = face;
            refreshLenses(tab);
        });
    }

    // In a piece of time of its own, so that no key press has to wait for the trees and the text together.
    on('tests', () => {
        if (state.testTabsTimer) return;
        const instance = state;
        instance.testTabsTimer = setTimeout(bind(() => {
            instance.testTabsTimer = 0;
            drawTestsInTabs();
        }));
    });
    on('editor-mount', ({ tab }) => { if (isSourceTab(tab)) markFailedLines(tab); });
    // The rows above the tests are asked again by themselves, after the same pause.
    on('file-change', ({ tab }) => {
        clearTimeout(tab.testTimer);
        if (editorViewsOf(tab).length && editorMarks(editorViewsOf(tab)[0].state, 'test').length) tab.testTimer = setTimeout(bind(() => { if (state.openTabs.includes(tab)) markFailedLines(tab); }), LENS_PAUSE_MS);
    });
    on('file-save', () => { state.testSources = null; });
    on('files-changed', () => { state.testSources = null; });
    on('workspace', () => { state.testSources = null; });

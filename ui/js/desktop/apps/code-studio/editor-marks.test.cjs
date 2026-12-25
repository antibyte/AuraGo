// Tests for editor-marks.js: the marks in the real states of CodeMirror with its history, without a browser.
// Run: node --test ui/js/desktop/apps/code-studio/editor-marks.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const source = name => {
    const mod = { exports: {} };
    vm.runInThisContext(`(function (module) {${read(name)}\n})`)(mod);
    return mod.exports;
};

async function studio() {
    const cm = { ...await import('@codemirror/state'), ...await import('@codemirror/commands') };
    const events = [];
    // One resting editor of a tab; what the studio does around it is in tab-doc.js.
    const parts = vm.runInThisContext(`(function (window, cm, emit) {
        const onceForEditor = build => { let parts = null; return next => { if (next && !parts) parts = build(next); return parts; }; };
        const editorViewsOf = () => [];
        const updateEditorStates = (tab, specOf) => { const spec = specOf(tab.state); if (spec) tab.state = tab.state.update(spec).state; };
        const state = { openTabs: [] };
        ${read('editor-marks.js')}
        return { setEditorMarks, editorMarks, editorMarkExtensions, tellMovedMarks, isHugeText, EDITOR_LIMITS };
    })`)({ CodeStudioMarksModel: source('marks-model.js') }, cm, (name, payload) => events.push(payload));
    const open = text => ({ state: cm.EditorState.create({ doc: text, extensions: [cm.history(), parts.editorMarkExtensions(cm)] }) });
    const change = (tab, changes, more = []) => {
        const transaction = tab.state.update({ changes, annotations: [cm.isolateHistory.of('full'), ...more] });
        tab.state = transaction.state;
        parts.tellMovedMarks(tab, transaction);
    };
    const step = (tab, name) => cm[name]({ state: tab.state, dispatch: transaction => { tab.state = transaction.state; parts.tellMovedMarks(tab, transaction); } });
    const lines = (tab, name = 'breakpoint') => parts.editorMarks(tab.state, name).map(mark => (mark.toLine > mark.line ? `${mark.line}-${mark.toLine}` : `${mark.line}`) + (mark.edited ? 'e' : '')).sort((a, b) => parseInt(a, 10) - parseInt(b, 10) || (a < b ? -1 : 1)).join(); // Marks that begin in the same line have no order.
    return { ...parts, cm, events, open, change, undo: tab => step(tab, 'undo'), redo: tab => step(tab, 'redo'), lines };
}

test('a deleted line takes its mark, undo brings it back even when the source was set again', async () => {
    const { open, change, undo, redo, lines, setEditorMarks, editorMarks, events } = await studio();
    const tab = open('a\nb\nc\nd');
    assert.equal(setEditorMarks(tab, 'breakpoint', [{ line: 2, id: 'x' }, { line: 4, id: 'y' }]), true);
    change(tab, { from: 2, to: 4 });
    assert.equal(lines(tab), '3');
    assert.deepEqual(events.map(({ source, marks, lost }) => [source, marks.map(mark => mark.id), lost.map(mark => mark.id)]), [['breakpoint', ['y'], ['x']]]);
    setEditorMarks(tab, 'breakpoint', [...editorMarks(tab.state, 'breakpoint'), { line: 1, id: 'z' }]);
    undo(tab);
    assert.equal(lines(tab), '1,2,4');
    redo(tab);
    assert.equal(lines(tab), '1,3');
});

test('undo does not say again what the edit before it has taken away', async () => {
    const { open, change, undo, setEditorMarks, events } = await studio();
    const tab = open('a\nb\nc\nd');
    setEditorMarks(tab, 'breakpoint', [{ line: 1, id: 'x' }, { line: 3, id: 'y' }]);
    change(tab, { from: 4, to: 6 });
    undo(tab);
    change(tab, { from: 7, insert: ' ' });
    change(tab, { from: 0, insert: 'new\n' });
    assert.deepEqual(events.map(({ marks, lost }) => [marks.map(mark => mark.id).join(' '), lost.map(mark => mark.id).join(' ')]), [['x', 'y'], ['x y', ''], ['x y', '']]);
});

test('marks without an id come back only while nobody has set their source again', async () => {
    const { open, change, undo, lines, setEditorMarks, editorMarks } = await studio();
    const tab = open('a\nb\nc\nd');
    setEditorMarks(tab, 'change', [{ line: 2 }, { line: 4 }]);
    change(tab, { from: 2, to: 4 });
    setEditorMarks(tab, 'change', editorMarks(tab.state, 'change')); // The same marks: nothing has happened.
    undo(tab);
    assert.equal(lines(tab, 'change'), '2,4');
    change(tab, { from: 2, to: 4 });
    setEditorMarks(tab, 'change', [{ line: 1 }]);
    undo(tab);
    assert.equal(lines(tab, 'change'), '1');
});

test('a mark that comes back finds its line when somebody else has written above it', async () => {
    const { cm, open, change, undo, lines, setEditorMarks } = await studio();
    const tab = open('a\nb\nc\nd');
    setEditorMarks(tab, 'breakpoint', [{ line: 3, id: 'x' }]);
    change(tab, { from: 4, to: 6 });
    change(tab, { from: 0, insert: 'new\n' }, [cm.Transaction.addToHistory.of(false)]);
    undo(tab);
    assert.equal(tab.state.doc.toString(), 'new\na\nb\nc\nd');
    assert.equal(lines(tab), '4');
});

test('the marks stay the same object until one of them changes', async () => {
    const { open, change, editorMarks, setEditorMarks } = await studio();
    const tab = open('a\nb\nc');
    setEditorMarks(tab, 'search', [{ line: 1, tone: 'find' }]);
    const before = editorMarks(tab.state);
    change(tab, { from: 4, insert: 'x' });
    setEditorMarks(tab, 'search', [{ line: 1, tone: 'find' }]);
    assert.equal(editorMarks(tab.state), before);
    change(tab, { from: 0, insert: 'x' });
    assert.notEqual(editorMarks(tab.state), before);
});

test('undo and redo of random edits lead through the same marks', async () => {
    const { open, change, undo, redo, lines, setEditorMarks } = await studio();
    let seed = 3;
    const random = limit => { seed = (seed * 1103515245 + 12345) % 2147483648; return (seed >> 8) % limit; };
    for (let round = 0; round < 400; round += 1) {
        const tab = open(Array.from({ length: 12 }, (_, index) => 'line ' + index).join('\n'));
        setEditorMarks(tab, 'breakpoint', Array.from({ length: 5 }, (_, id) => { const line = 1 + random(12); return { line, toLine: line + (random(2) ? 0 : random(4)), id }; }));
        const seen = [lines(tab)];
        for (let edit = 0; edit < 5; edit += 1) {
            const [from, to] = [random(tab.state.doc.length + 1), random(tab.state.doc.length + 1)].sort((a, b) => a - b);
            change(tab, { from, to: random(2) ? to : from, insert: ['x', '\n', 'x\ny', '', '\nx\n'][random(5)] });
            seen.push(lines(tab));
        }
        // An edit without an effect leaves no step, so the walk goes by the marks that were seen.
        const walk = go => { const path = [lines(tab)]; while (go(tab)) path.push(lines(tab)); return path.filter((entry, index) => entry !== path[index - 1]); };
        const short = seen.filter((entry, index) => entry !== seen[index - 1]);
        assert.deepEqual(walk(undo), short.slice().reverse(), `undo in round ${round}`);
        assert.deepEqual(walk(redo), short, `redo in round ${round}`);
    }
});

test('a huge text is one with too many lines or signs', async () => {
    const { isHugeText, EDITOR_LIMITS } = await studio();
    assert.deepEqual([{ lines: 20000, length: 900000 }, { lines: EDITOR_LIMITS.lines + 1, length: 1 }, { lines: 1, length: EDITOR_LIMITS.length + 1 }].map(isHugeText), [false, true, true]);
});

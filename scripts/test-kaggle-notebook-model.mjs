// Tests of the pure notebook model of the Kaggle desktop app. Run: node scripts/test-kaggle-notebook-model.mjs
import assert from 'node:assert/strict';
import '../ui/js/desktop/apps/kaggle/notebook-model.js';

const M = globalThis.KaggleNotebookModel;
let passed = 0;
function test(name, run) {
    run();
    passed++;
    console.log('ok   ' + name);
}
const code = (id, outputs = []) => ({ id, cell_type: 'code', metadata: {}, source: '', execution_count: null, outputs });
const notebook = (...cells) => ({ nbformat: 4, nbformat_minor: 5, metadata: {}, cells });
const ids = doc => doc.cells.map(cell => cell.id).join(',');

test('stream chunks of one name merge, another name starts a new output', () => {
    const cell = code('a');
    const doc = notebook(cell);
    for (const text of ['one\n', 'tw', 'o\n']) M.applyOutput(doc, cell, 'stream', { name: 'stdout', text });
    M.applyOutput(doc, cell, 'stream', { name: 'stderr', text: 'warn\n' });
    M.applyOutput(doc, cell, 'stream', { name: 'stdout', text: 'three\n' });
    assert.deepEqual(cell.outputs.map(out => [out.name, out.text]), [['stdout', 'one\ntwo\n'], ['stderr', 'warn\n'], ['stdout', 'three\n']]);
});

test('a stream stored as a list of lines merges to one string', () => {
    const cell = code('a', [{ output_type: 'stream', name: 'stdout', text: ['a\n', 'b'] }]);
    M.applyOutput(notebook(cell), cell, 'stream', { name: 'stdout', text: ['c\n'] });
    assert.equal(cell.outputs[0].text, 'a\nbc\n');
});

test('carriage return overwrites the line, also across chunks', () => {
    const cell = code('a');
    const doc = notebook(cell);
    for (const text of ['loading\n 10%', '\r 50%', '\r', '100%', '\r\n', 'done\r\n']) M.applyOutput(doc, cell, 'stream', { name: 'stdout', text });
    assert.equal(cell.outputs[0].text, 'loading\n100%\ndone\n');
    assert.equal(M.applyControls('abc\r'), 'abc\r', 'a trailing carriage return waits for the next chunk');
    assert.equal(M.applyControls('a\rb\rc'), 'c');
});

test('backspace removes the character before it, never a newline', () => {
    assert.equal(M.applyControls('abc\b\bX'), 'aX');
    assert.equal(M.applyControls('a\n\bb'), 'a\n\bb');
    assert.equal(M.mergeStream('spin |', '\b/'), 'spin /');
});

test('merging a 5000 line stream only touches the last line', () => {
    const cell = code('a');
    const doc = notebook(cell);
    const started = Date.now();
    for (let i = 0; i < 5000; i++) M.applyOutput(doc, cell, 'stream', { name: 'stdout', text: 'line ' + i + '\n' });
    assert.equal(cell.outputs.length, 1);
    assert.equal(cell.outputs[0].text.split('\n').length, 5001);
    assert.ok(Date.now() - started < 2000);
});

test('stored chunks of one stream merge when a file is opened', () => {
    const cell = code('a', [
        { output_type: 'stream', name: 'stdout', text: ['a\n'] },
        { output_type: 'stream', name: 'stdout', text: 'b\n' },
        { output_type: 'stream', name: 'stderr', text: 'x' },
        { output_type: 'stream', name: 'stdout', text: 'c\n' }]);
    M.mergeStoredStreams(notebook(cell));
    assert.deepEqual(cell.outputs.map(out => M.textOf(out.text)), ['a\nb\n', 'x', 'c\n']);
});

test('the dashed rule above an IPython traceback is left out of the view', () => {
    const parts = M.errorParts({ ename: 'E', evalue: 'v', traceback: ['\x1b[0;31m' + '-'.repeat(75) + '\x1b[0m', 'E: v'] });
    assert.equal(parts.traceback, 'E: v');
    assert.equal(parts.lines, 1);
});

test('ANSI colours become segments, other escapes disappear', () => {
    const { segments, style } = M.ansi('\x1b[1;31mError\x1b[0m: \x1b[38;5;10mok\x1b[39m\x1b[2K\x1b]0;title\x07!\x1b[34m');
    assert.equal(segments.map(part => part.text).join(''), 'Error: ok!');
    assert.equal(M.classesOf(segments[0].style), 'kg-a-fg-1 kg-a-bold');
    assert.equal(M.classesOf(segments[2].style), 'kg-a-fg-10');
    assert.deepEqual(style, { fg: 4 }, 'the style carries into the next chunk');
    assert.equal(M.ansi('x', style).segments[0].style.fg, 4);
});

test('256 and true colours map to the sixteen theme colours', () => {
    assert.equal(M.ansi('\x1b[38;5;196mr').segments[0].style.fg, 1);
    assert.equal(M.ansi('\x1b[48;2;0;0;0mk').segments[0].style.bg, 0);
    assert.equal(M.classesOf({ inverse: true }), 'kg-a-fg-base kg-a-bg-ink');
});

test('stripAnsi handles tracebacks and a cut off escape', () => {
    assert.equal(M.stripAnsi('\x1b[0;32mimport\x1b[0m os\x1b['), 'import os');
    const parts = M.errorParts({ ename: 'ValueError', evalue: 'bad', traceback: ['a', 'b\nc'] });
    assert.deepEqual([parts.name, parts.value, parts.lines], ['ValueError', 'bad', 3]);
});

test('clear_output clears at once, with wait only before the next output', () => {
    const cell = code('a', [{ output_type: 'stream', name: 'stdout', text: 'old\n' }]);
    const doc = notebook(cell);
    const run = {};
    assert.deepEqual(M.applyOutput(doc, cell, 'clear_output', { wait: true }, run), []);
    assert.equal(cell.outputs.length, 1, 'nothing is cleared yet');
    M.applyOutput(doc, cell, 'stream', { name: 'stdout', text: 'new\n' }, run);
    assert.equal(cell.outputs.length, 1);
    assert.equal(cell.outputs[0].text, 'new\n', 'the next chunk did not merge into the cleared text');
    M.applyOutput(doc, cell, 'clear_output', {}, run);
    assert.equal(cell.outputs.length, 0);
});

test('update_display_data replaces the display with the same id, in every cell, and keeps the id out of the file', () => {
    const first = code('a');
    const second = code('b');
    const doc = notebook(first, second);
    M.applyOutput(doc, first, 'display_data', { data: { 'text/plain': '0 %' }, metadata: {}, transient: { display_id: 'bar' } });
    const changed = M.applyOutput(doc, second, 'update_display_data', { data: { 'text/plain': '50 %' }, metadata: {}, transient: { display_id: 'bar' } });
    assert.deepEqual(changed.map(cell => cell.id), ['a']);
    assert.equal(first.outputs.length, 1);
    assert.equal(first.outputs[0].data['text/plain'], '50 %');
    assert.equal(second.outputs.length, 0);
    assert.deepEqual(M.applyOutput(doc, second, 'update_display_data', { data: {}, transient: { display_id: 'other' } }), []);
    assert.ok(!JSON.stringify(doc).includes('bar'));
    assert.ok(!JSON.stringify(doc).includes('transient'));
});

test('cell ids are kept, filled in without collision, and checked', () => {
    const doc = notebook({ cell_type: 'code', source: '' }, { id: 'cell-0', cell_type: 'code', source: '' });
    assert.ok(M.normalizeCells(doc));
    assert.equal(ids(doc), 'cell-0-1,cell-0');
    assert.ok(!M.normalizeCells(notebook(code('x'), code('x'))), 'duplicate ids');
    assert.ok(!M.normalizeCells(notebook(code('no spaces'))), 'characters outside the id rule');
    assert.ok(!M.normalizeCells(notebook(code('y'.repeat(65)))), 'too long');
    assert.ok(!M.normalizeCells(notebook(code('a')), ['b']), 'differs from the server list');
    assert.ok(!M.normalizeCells({ nbformat: 3, cells: [] }));
    assert.ok(!M.normalizeCells(notebook({ cell_type: 'code', source: [1] })));
    assert.match(M.newCell('code').id, /^[a-f0-9]{32}$/);
});

test('insert, move, remove and undo keep the order and the outputs', () => {
    const output = { output_type: 'stream', name: 'stdout', text: 'x' };
    const doc = notebook(code('a'), code('b', [output]), code('c'));
    M.insertCell(doc, 1, code('n'));
    assert.equal(ids(doc), 'a,n,b,c');
    assert.equal(M.moveCell(doc, 0, -1), -1);
    assert.equal(M.moveCell(doc, 1, 1), 2);
    assert.equal(ids(doc), 'a,b,n,c');
    const record = M.removeCell(doc, 1);
    assert.equal(ids(doc), 'a,n,c');
    M.moveCell(doc, 0, 1);
    assert.equal(M.restoreCell(doc, record), 2, 'back after the neighbour it had');
    assert.equal(ids(doc), 'n,a,b,c');
    assert.equal(doc.cells[2].outputs[0], output);
    assert.equal(M.restoreCell(doc, record), -1, 'undo works once');
    assert.equal(M.removeCell(doc, 9), null);
});

test('changing the type keeps id and source and drops what the new type cannot hold', () => {
    const markdown = { id: 'm', cell_type: 'markdown', source: '# t', metadata: {}, attachments: { a: {} } };
    const asCode = M.changeType(markdown, 'code');
    assert.deepEqual([asCode.id, asCode.source, asCode.outputs.length, asCode.attachments], ['m', '# t', 0, undefined]);
    const back = M.changeType(asCode, 'markdown');
    assert.ok(!('outputs' in back) && !('execution_count' in back));
    assert.equal(M.changeType(back, 'markdown'), back);
});

test('source keeps its list or string shape', () => {
    const list = { source: ['a'] };
    M.setSource(list, 'x\ny');
    assert.deepEqual(list.source, ['x\n', 'y']);
    assert.equal(M.sourceOf(list), 'x\ny');
});

test('script to notebook conversion, Python only', () => {
    const doc = M.fromScript('print(1)\n', 'Python');
    assert.ok(M.normalizeCells(doc));
    assert.equal(doc.cells.length, 1);
    assert.equal(doc.cells[0].source, 'print(1)\n');
    assert.equal(doc.metadata.kernelspec.name, 'python3');
    assert.ok(M.fromScript('x', 'ipython'));
    assert.equal(M.fromScript('x <- 1', 'r'), null);
    assert.equal(M.fromScript('x', 'rmarkdown'), null);
    assert.equal(M.fromScript('x', ''), null);
});

const PANDAS = `<div>
<style scoped>
    .dataframe tbody tr th:only-of-type { vertical-align: middle; }
</style>
<table border="1" class="dataframe">
  <thead><tr style="text-align: right;"><th></th><th>name</th><th>amount</th></tr></thead>
  <tbody>
    <tr><th>0</th><td>a &amp; b</td><td>-1.5e3</td></tr>
    <tr><th>1</th><td>&lt;x&gt;</td><td>NaN</td></tr>
  </tbody>
</table>
<p>2 rows &times; 2 columns</p>
</div>`;

test('a pandas table is recognised with numeric columns', () => {
    const table = M.tableModel(PANDAS);
    assert.ok(table);
    assert.deepEqual(table.head[0].map(cell => cell.text), ['', 'name', 'amount']);
    assert.deepEqual(table.body[0].map(cell => cell.text), ['0', 'a & b', '-1.5e3']);
    assert.equal(table.body[1][1].text, '<x>');
    assert.deepEqual(table.body[0].map(cell => cell.numeric), [false, false, true]);
    assert.equal(table.head[0][2].numeric, true, 'the heading follows its column');
    assert.equal(table.note, '2 rows × 2 columns');
    assert.equal(M.tableText(table).split('\n')[1], '0\ta & b\t-1.5e3');
});

test('anything but plain table markup is not treated as a table', () => {
    for (const html of [
        '<table><tr><td>a</td></tr></table><script>alert(1)</script>',
        '<table><tr><td><img src=x onerror=alert(1)></td></tr></table>',
        '<table><tr><td><a href="https://example.org">l</a></td></tr></table>',
        '<style type="text/css">#T_1 td {color:red}</style><table><tr><td>1</td></tr></table>',
        '<table><tr><td>1</td></tr></table><table><tr><td>2</td></tr></table>',
        'Text before<table><tr><td>1</td></tr></table>',
        '<div>no table</div>',
        '<table><tr><td>1 < 2</td></tr></table>'
    ]) assert.equal(M.tableModel(html), null, html);
});

console.log(passed + ' tests passed');

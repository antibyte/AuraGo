const test = require('node:test');
const assert = require('node:assert/strict');
const { pureModel } = require('./commands.fixture.cjs');

const MODEL = pureModel('breakpoint-model.js');
const plain = value => JSON.parse(JSON.stringify(value));
const textOf = lines => ({ lines: lines.length, textOf: line => lines[line - 1] });
const at = (line, text, more) => ({ id: 'b' + line, line, text, enabled: true, condition: '', hit: '', log: '', once: false, ...more });
const places = (items, lines) => Object.fromEntries([...MODEL.reanchor(items, textOf(lines))].map(([id, { line, found }]) => [id, found ? line : line + ' ?']));
const numbered = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => `line ${from + i}`);

test('a line is found again by its text, whatever its indentation is now', () => {
    const text = numbered(1, 9);
    assert.deepEqual(places([at(3, 'line 3'), at(7, 'line 7')], text), { b3: 3, b7: 7 });
    assert.deepEqual(places([at(3, 'line 3'), at(7, 'line 7')], ['new', '', ...text.map(line => '\t\t' + line)]), { b3: 5, b7: 9 });
    assert.deepEqual(places([at(7, 'line 7')], text.slice(4)), { b7: 3 });
    assert.equal(MODEL.lineText('\t  ' + 'x'.repeat(200) + ' '), 'x'.repeat(120));
});

test('a line that is not there any more keeps its number, and one far away is not taken for it', () => {
    assert.deepEqual(places([at(3, 'gone')], numbered(1, 9)), { b3: '3 ?' });
    assert.deepEqual(places([at(2, 'far')], ['a', 'b', ...numbered(3, 51), 'far']), { b2: 52 });
    assert.deepEqual(places([at(2, 'far')], ['a', 'b', ...numbered(3, 52), 'far']), { b2: '2 ?' });
    assert.deepEqual(places([at(40, 'gone')], numbered(1, 9)), { b40: '40 ?' });
});

test('lines that others have are left to them', () => {
    const items = [at(2, 'x'), at(4, 'gone')];
    assert.deepEqual(plain([...MODEL.reanchor(items, textOf(['x', 'x', 'x', 'y', 'y']), new Set([2, 4]))]), [['b2', { line: 3, found: true }], ['b4', { line: 5, found: false }]]);
    assert.deepEqual([MODEL.freeLine(3, 5, new Set()), MODEL.freeLine(5, 5, new Set([5])), MODEL.freeLine(9, 5, new Set([9]))], [3, 4, 10]);
});

test('an edited line is still the same one, another one is not', () => {
    [['foo()', 'foo();'], ['return a, err', 'return b, err'], ['', ''], ['x', 'x']].forEach(([a, b]) => assert.equal(MODEL.isSameLine(a, b), true, a));
    [['return a', 'if err != nil {'], ['', 'x'], ['}', 'return'], ['aaaa', 'aa']].forEach(([a, b]) => assert.equal(MODEL.isSameLine(a, b), false, a));
});

test('an empty line keeps its number and is not looked for', () => {
    assert.deepEqual(places([at(3, '')], ['', '', 'x', '']), { b3: 3 });
});

test('among equal lines the ones that were moved together stay together', () => {
    const block = ['if a {', 'return', '}', 'if b {', 'return', '}'];
    const items = [at(2, 'return'), at(4, 'if b {'), at(5, 'return')];
    assert.deepEqual(places(items, block), { b2: 2, b4: 4, b5: 5 });
    // Three new lines on top: the nearest "return" for the first one would be the line where it stood.
    assert.deepEqual(places(items, ['x', 'return', '}', ...block]), { b2: 5, b4: 7, b5: 8 });
    assert.deepEqual(places([at(2, 'return')], ['return', 'x', 'return']), { b2: 3 });
});

test('two never share a line, and nothing slow happens with many', () => {
    assert.deepEqual(places([at(3, 'gone'), at(5, 'line 3')], numbered(1, 9)), { b5: 3, b3: '4 ?' });
    const items = Array.from({ length: 500 }, (_, i) => at(i * 3 + 1, i % 2 ? '}' : 'word ' + i));
    const lines = Array.from({ length: 1600 }, (_, i) => (i % 5 ? 'x' : '}'));
    const start = performance.now();
    const found = MODEL.reanchor(items, textOf(lines));
    assert.equal(new Set([...found.values()].map(({ line }) => line)).size, 500);
    assert.ok(performance.now() - start < 1000);
});

test('whoever was parted from a line finds it in what the same change has written', () => {
    const lines = ['a', 'moved', 'b', 'moved', 'c'];
    const claim = (wanted, ranges, taken = []) => plain([...MODEL.claimLines(wanted, { ranges, textOf: line => lines[line - 1], taken: new Set(taken) })]);
    assert.deepEqual(claim([{ id: 'x', text: 'moved', was: 5 }], [[1, 5]]), [['x', 4]]);
    assert.deepEqual(claim([{ id: 'x', text: 'moved', was: 5 }], [[1, 3]]), [['x', 2]]);
    assert.deepEqual(claim([{ id: 'x', text: 'moved', was: 5 }, { id: 'y', text: 'moved', was: 5 }], [[1, 5]]), [['x', 4], ['y', 2]]);
    assert.deepEqual(claim([{ id: 'x', text: 'moved', was: 5 }], [[1, 5]], [4]), [['x', 2]]);
    assert.deepEqual(claim([{ id: 'x', text: 'moved', was: 5 }], [[5, 5]]), []);
    assert.deepEqual(claim([{ id: 'x', text: '', was: 5 }], [[1, 5]]), []);
});

test('the breakpoints say what the marks of the editor say', () => {
    const items = [at(2, 'two'), at(4, 'four'), at(9, 'nine')];
    const lines = ['', 'two', 'three', 'four', 'five!'];
    const about = more => ({ marks: [{ id: 'b2', line: 2 }, { id: 'b4', line: 4 }], gone: new Set(), astray: new Map(), known: () => null, textOf: line => lines[line - 1], ...more });
    assert.equal(MODEL.followed(items, about()), items, 'nothing is different, so nothing has to be written');
    const moved = MODEL.followed(items, about({ marks: [{ id: 'b2', line: 3 }, { id: 'b4', line: 5 }] }));
    assert.deepEqual(plain(moved.map(({ id, line, text }) => [id, line, text])), [['b2', 3, 'three'], ['b4', 5, 'five!'], ['b9', 9, 'nine']]);
    assert.deepEqual(plain(MODEL.followed(items, about({ marks: [{ id: 'b2', line: 2 }], gone: new Set(['b4']) })).map(({ id }) => id)), ['b2', 'b9']);
    const back = MODEL.followed(items.slice(0, 1), about({ known: id => (id === 'b4' ? at(4, 'old', { condition: 'x' }) : null) }));
    assert.deepEqual(plain(back[1]), at(4, 'four', { condition: 'x' }));
});

test('one that stands on a strange line keeps looking for its own until that line is edited', () => {
    const items = [at(2, 'its own')];
    const about = text => ({ marks: [{ id: 'b2', line: 3 }], gone: new Set(), astray: new Map([['b2', 'strange']]), known: () => null, textOf: () => text });
    assert.equal(MODEL.followed(items, about('  strange'))[0].text, 'its own');
    assert.equal(MODEL.followed(items, about('strange 2'))[0].text, 'strange 2');
});

test('of two on one line the first one counts', () => {
    const items = [at(2, 'two'), at(3, 'three')];
    const both = { marks: [{ id: 'b2', line: 2 }, { id: 'b3', line: 2 }], gone: new Set(), astray: new Map(), textOf: () => 'two' };
    assert.deepEqual(plain(MODEL.followed(items, { ...both, known: () => null }).map(({ id }) => id)), ['b2']);
    const first = items.slice(0, 1);
    assert.equal(MODEL.followed(first, { ...both, known: () => items[1] }), first, 'the mark of the other one waits for an undo and changes nothing');
});

test('breakpoints go with a file that is renamed, also into the place of another one', () => {
    const files = { '/a/x.go': [1], '/a/y.go': [2], '/b/x.go': [3] };
    const folder = path => path.replace(/^\/a\//, '/b/');
    assert.deepEqual(plain(MODEL.moveFiles(files, folder)), { '/b/x.go': [1], '/b/y.go': [2] });
    assert.deepEqual(plain(MODEL.moveFiles(files, path => path)), files);
    assert.deepEqual(plain(MODEL.takeFiles(files, path => path.startsWith('/a/'))), { files: { '/b/x.go': [3] }, taken: { '/a/x.go': [1], '/a/y.go': [2] } });
});

test('a list is by file name, and names the folder only where that is needed', () => {
    const rows = MODEL.listed({ '/w/b/main.go': [at(4), at(9)], '/w/a/zoo.go': [at(1)], '/w/a/main.go': [at(2)] });
    assert.deepEqual(plain(rows.map(({ name, folder, item }) => `${name}:${item.line} ${folder}`)), ['main.go:2 /w/a', 'main.go:4 /w/b', 'main.go:9 /w/b', 'zoo.go:1 ']);
});

test('the sign shows the most special thing a breakpoint does', () => {
    assert.deepEqual([{}, { hit: '5' }, { hit: '5', condition: 'a' }, { hit: '5', condition: 'a', log: 'b' }].map(MODEL.formOf), ['plain', 'count', 'condition', 'log']);
});

test('what is true of a breakpoint now, and why it does not stop', () => {
    const can = { conditions: true, counts: true, logs: true, functions: true };
    const program = (state, more, own) => ({ fits: true, sent: 5, can, mark: state ? { state, line: 5, message: '', ...more } : null, ...own });
    const says = (item, about) => { const { look, reason, detail, line } = MODEL.standingOf(at(5, '', item), about); return [look, reason ? reason.key.replace('codeStudio.breakpoint', '') : '', detail, line]; };
    const runs = (...programs) => ({ programs });
    assert.deepEqual(says({}, {}), ['on', '', '', 0]);
    assert.deepEqual(says({ enabled: false }, { muted: true, ...runs(program('active')) }), ['off', 'IsOff', '', 0]);
    assert.deepEqual(says({}, { muted: true }), ['muted', 'codeStudio.breakpointsAreOff', '', 0].map(word => (word === 'codeStudio.breakpointsAreOff' ? 'sAreOff' : word)));
    assert.deepEqual(says({ enabled: false }, { missing: true }), ['missing', 'FileMissing', '', 0]);
    assert.deepEqual(says({}, { beyond: true }), ['missing', 'LineMissing', '', 0]);
    assert.deepEqual(says({}, runs(program('active'))), ['on', '', '', 0]);
    assert.deepEqual(says({}, runs(program('active', { line: 7 }))), ['on', '', '', 7]);
    assert.deepEqual(says({}, runs(program('waiting'))), ['waiting', '', '', 0]);
    assert.deepEqual(says({}, runs(program(''))), ['waiting', '', '', 0]);
    assert.deepEqual(says({}, runs(program('', null, { sent: 0 }))), ['idle', 'Changed', '', 0]);
    assert.deepEqual(says({}, runs(program('', null, { fits: false }))), ['idle', 'OtherLanguage', '', 0]);
    assert.deepEqual(says({}, runs(program('not-loaded'))), ['idle', 'NotLoaded', '', 0]);
    assert.deepEqual(says({}, runs(program('inactive', { message: 'could not find statement at /w/a.go:5, please use a line with a statement' }))).slice(0, 2), ['idle', 'NoCode']);
    // These are in the recordings go-breakpoints and node-breakpoints.
    const often = 'unable to parse breakpoint hit condition: "often"\nhit conditions should be of the form "number" or "OP number"';
    assert.deepEqual(says({ hit: 'often' }, runs(program('inactive', { message: often }))), ['idle', 'BadCount', often, 0]);
    assert.deepEqual(says({ condition: 'nobody > 1' }, runs(program('inactive', { message: 'unable to set breakpoint' }))).slice(0, 2), ['idle', 'BadCondition']);
    assert.deepEqual(says({ condition: 'n +' }, runs(program('inactive', { message: 'Unbound breakpoint' }))).slice(0, 2), ['idle', 'BadCondition']);
    assert.deepEqual(says({}, runs(program('inactive', { message: 'Unbound breakpoint' }))), ['idle', 'Refused', 'Unbound breakpoint', 0]);
    // What an adapter cannot do. No recorded one says so.
    assert.deepEqual(says({ hit: '5' }, runs(program('unable', null, { can: { ...can, counts: false } }))).slice(0, 2), ['idle', 'NoCounts']);
    assert.deepEqual(says({ name: 'main.run' }, runs(program('unable', null, { can: { ...can, functions: false } }))).slice(0, 2), ['idle', 'NoFunctions']);
});

test('with several programs the one that would stop counts', () => {
    const program = (state, sent = 5) => ({ fits: true, sent, can: {}, mark: state ? { state, line: sent, message: '' } : null });
    const look = (...programs) => MODEL.standingOf(at(5, ''), { programs }).look;
    assert.equal(look(program('inactive'), program('active')), 'on');
    assert.equal(look(program('', 0), program('waiting')), 'waiting');
    assert.equal(look(program('', 0), program('not-loaded')), 'idle');
    assert.equal(look({ ...program('active'), fits: false }, program('inactive')), 'idle');
});

test('a count that debugpy would take and never stop at is said before', () => {
    const says = text => { const problem = MODEL.countProblem(text); return problem ? problem.key.replace('codeStudio.breakpointCount', '') : ''; };
    ['5', ' 5 ', '>8', '> 8', '>=3', '==2', '%4', '<3', '<=1', '>0'].forEach(text => assert.equal(says(text), '', text));
    ['often', '', '-1', '1.5', '=5', '!=3', '5 times', '>', '5>'].forEach(text => assert.equal(says(text), 'Form', text));
    ['0', '%0', '==0', '<1', '<=0'].forEach(text => assert.equal(says(text), 'Never', text));
});

test('brackets in a log text have partners, except for js-debug', () => {
    assert.equal(MODEL.logProblem('n is {n}, {a[{1}]}', 'go'), null);
    ['{n', 'n}', '}n{'].forEach(text => {
        assert.match(MODEL.logProblem(text, 'python').key, /LogBraces$/);
        assert.equal(MODEL.logProblem(text, 'node'), null);
    });
    assert.match(MODEL.logProblem('a { } b', 'go').key, /LogEmpty$/);
});

test('one word says at which errors it stops', () => {
    const { exceptionChoices } = pureModel('dap-adapters.js');
    const says = (adapter, chosen) => plain(MODEL.exceptionWords(exceptionChoices(adapter), chosen).map(({ key }) => key.replace('codeStudio.', '')));
    assert.deepEqual(says('python', null), ['exceptionsUnhandled']);
    assert.deepEqual(says('python', ['userUnhandled', 'uncaught']), ['exceptionsUnhandled', 'exceptionsLeaving']);
    assert.deepEqual(says('node', ['all', 'uncaught']), ['exceptionsEvery']);
    assert.deepEqual(says('node', []), ['exceptionsNever']);
    assert.deepEqual(says('go', null), []);
    assert.deepEqual(plain(MODEL.exceptionWords([{ filter: 'own', label: { key: '', text: 'On Tuesdays' }, on: true }], null)), [{ key: '', text: 'On Tuesdays' }]);
});

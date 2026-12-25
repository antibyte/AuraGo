const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pureModel } = require('./commands.fixture.cjs');

const MODEL = pureModel('debug-console-model.js', 'debug-ansi.js');
const plain = value => JSON.parse(JSON.stringify(value));
const FOLDER = path.join(__dirname, '../../../../testdata/code-studio-debug');
const ESC = '\x1b';

const output = (text, more = {}) => ({ category: 'stdout', text, group: '', ref: 0, at: null, source: null, path: '', line: 0, column: 0, session: 's', code: '', data: null, ...more });
const err = (text, more) => output(text, { category: 'stderr', ...more });

function bookOf(...items) {
    const book = MODEL.newBook();
    items.forEach(item => (typeof item === 'string' ? MODEL.addOutput(book, output(item)) : item.kind ? MODEL.addLine(book, item.kind, item) : MODEL.addOutput(book, item)));
    return book;
}
// The console as text; what is not from stdout has its tone or kind in front.
const shown = book => plain(MODEL.linesOf(book).map(line => (line.kind === 'out' ? line.tone && line.tone + ' ' : line.kind + ' ') + MODEL.textOf(line)));

test('lines, wherever a message ends', () => {
    assert.deepEqual(shown(bookOf('one\ntwo\n', '\nthree')), ['one', 'two', '', 'three']);
    assert.deepEqual(shown(bookOf('orbit on http://localhost:8123', '\n', 'next\n')), ['orbit on http://localhost:8123', 'next'], 'as Python writes a print');
    assert.deepEqual(shown(bookOf('a\r', '\nb\r\n')), ['a', 'b']);
    assert.deepEqual(shown(bookOf(output('done\n'), err('exit\r\n', { category: 'console' }))), ['done', 'console exit']);
});

test('two streams at once are lines of their own, in the order in which they have begun', () => {
    const book = bookOf('Your name? ', err('warning\n'), 'Ada\n', 'x', output('y', { session: 't' }), 'x\n', output('y\n', { session: 't' }));
    assert.deepEqual(shown(book), ['Your name? Ada', 'stderr warning', 'xx', 'yy']);
    assert.deepEqual(plain(MODEL.linesOf(book).map(line => line.id)), [1, 2, 3, 4]);
});

test('what a step has printed stands at the end', () => {
    const own = { kind: 'own', text: 'Paused in main.go:7' };
    assert.deepEqual(shown(bookOf('a', own, 'b\n')), ['a', 'own Paused in main.go:7', 'b']);
    assert.deepEqual(shown(bookOf('a', own, '\n', 'b\n')), ['a', 'own Paused in main.go:7', 'b'], 'the end of the line before is no empty line');
    assert.deepEqual(shown(bookOf('a\n', own, '\n', 'b\n')), ['a', 'own Paused in main.go:7', '', 'b'], 'an empty one is');
    const far = bookOf('10%', ...Array.from({ length: 51 }, (_, i) => err(`line ${i}\n`)), '\r20%');
    assert.deepEqual([shown(far)[0], shown(far).at(-1)], ['10%', '20%'], 'a line that is far above is not continued there');
});

test('a progress bar is one line', () => {
    const book = bookOf(err('10%'), err('\r20%'), 'step\n', err('\r30%\r'));
    assert.deepEqual(shown(book), ['stderr 30%', 'step']);
    MODEL.addOutput(book, err('\n'));
    MODEL.addOutput(book, err('ready\n'));
    assert.deepEqual(shown(book), ['stderr 30%', 'step', 'stderr ready']);
    assert.deepEqual(shown(bookOf('wait |', '\b/', '\b\b\bx', '\b\b\b\b\b\b\b\b\bok\n')), ['ok']);
    assert.equal(book.kept, '30%stepready'.length);
});

test('colours stay with their words, across messages and lines', () => {
    const [first, second] = MODEL.linesOf(bookOf(`${ESC}[3`, `1mre`, `d\nstill${ESC}[0m not`));
    assert.deepEqual(plain(first.parts), [{ text: 'red', style: { color: 1, fill: -1, bold: false, faint: false } }], 'one part');
    assert.deepEqual(plain(second.parts.map(part => [part.text, !!part.style])), [['still', true], [' not', false]]);
});

test('the place and the objects belong to the first line of an output, groups move in', () => {
    const at = { source: { name: 'main.js' }, path: '/workspace/web/src/main.js', line: 6, column: 11 };
    const book = bookOf('open', output('found {\n}\n', { ...at, ref: 2 }), output('cache', { group: 'start' }), 'inside\n', output('deeper', { group: 'startCollapsed' }), output('', { group: 'end' }), 'inside\n', output('', { group: 'end' }), 'out\n');
    assert.deepEqual(shown(book), ['open', 'found {', '}', 'cache', '    inside', '    deeper', '    inside', 'out']);
    const [, object, rest] = MODEL.linesOf(book);
    assert.deepEqual([object.item.ref, object.place.line, rest.item, rest.place], [2, 6, null, null]);
    assert.equal(MODEL.linesOf(bookOf(output('x\n', { source: { path: null }, line: 0 })))[0].place, null, 'debugpy names no place');
});

test('100,000 lines: the last 5,000 are kept, and how many have gone is known', () => {
    const book = MODEL.newBook();
    const begin = performance.now();
    for (let i = 1; i <= 1e5; i++) MODEL.addOutput(book, output(`line ${i} of a program that writes a lot\n`));
    const took = performance.now() - begin;
    const lines = MODEL.linesOf(book);
    assert.deepEqual([lines.length, book.dropped, MODEL.textOf(lines[0]).slice(0, 10)], [5000, 95000, 'line 95001']);
    assert.ok(book.lines.length <= 5250);
    assert.ok(took < 10000, `${took} ms`);
    MODEL.clear(book);
    assert.deepEqual([MODEL.linesOf(book).length, book.dropped, book.kept], [0, 0, 0]);
    MODEL.addOutput(book, output('next\n'));
    assert.equal(MODEL.linesOf(book)[0].id, 100001, 'a number is never used again');
});

test('memory stays bounded by the characters too', () => {
    const book = MODEL.newBook();
    for (let i = 0; i < 4000; i++) MODEL.addOutput(book, output('x'.repeat(4096) + '\n'));
    assert.ok(book.kept <= MODEL.KEPT && MODEL.linesOf(book).length === 512 && book.dropped === 3488, `${book.kept} ${book.lines.length}`);
    for (let i = 0; i < 80; i++) MODEL.addOutput(book, output('y'.repeat(65536)));
    const long = MODEL.linesOf(book).at(-1);
    assert.deepEqual([long.length, long.kept], [80 * 65536, MODEL.LINE_KEPT], 'five megabytes in one line: how long it was, and the first of it');
    assert.equal(book.kept, MODEL.linesOf(book).reduce((sum, line) => sum + line.kept, 0));
    MODEL.addOutput(book, output('\r1\n'));
    assert.deepEqual([long.length, book.kept], [1, MODEL.linesOf(book).reduce((sum, line) => sum + line.kept, 0)]);
});

test('an own line can change, also after it has gone', () => {
    const book = bookOf('a\n');
    const line = MODEL.addLine(book, 'own', { text: 'Paused', tone: '' });
    const before = line.turn;
    MODEL.changeLine(book, line, { text: 'Paused in main.go:7' });
    assert.ok(line.turn > before);
    assert.deepEqual(shown(book), ['a', 'own Paused in main.go:7']);
    assert.equal(book.kept, 20);
    MODEL.clear(book);
    MODEL.changeLine(book, line, { text: 'x' });
    assert.equal(book.kept, 0);
});

test('the filter looks for words, whatever their case', () => {
    const [line] = MODEL.linesOf(bookOf(`GET /api ${ESC}[31m5${ESC}[0m00\n`));
    assert.ok(MODEL.matches(line, ' get /API ') && MODEL.matches(line, '500') && MODEL.matches(line, '  ') && !MODEL.matches(line, '404'));
});

// Whatever the real adapters have sent comes out again, nothing twice and nothing lost.
test('every recording is complete in the console', () => {
    for (const file of fs.readdirSync(FOLDER).filter(name => name.endsWith('.jsonl'))) {
        const book = MODEL.newBook();
        const whole = {};
        for (const row of fs.readFileSync(path.join(FOLDER, file), 'utf8').split('\n').filter(Boolean).slice(1).map(text => JSON.parse(text))) {
            if (!row.message || row.message.event !== 'output' || row.message.body.category === 'telemetry') continue;
            const { body } = row.message;
            const category = body.category || 'console';
            whole[category] = (whole[category] || '') + body.output;
            MODEL.addOutput(book, output(body.output, { category, session: 'one', ref: body.variablesReference || 0 }));
        }
        for (const [category, text] of Object.entries(whole)) {
            const tone = category === 'stdout' ? '' : category;
            const lines = MODEL.linesOf(book).filter(line => line.tone === tone).map(MODEL.textOf);
            const expected = text.replace(new RegExp(ESC + '\\[[\\d;]*m', 'g'), '').replace(/\r\n/g, '\n').replace(/\n$/, '');
            assert.equal(lines.join('\n'), expected, `${file} ${category}`);
        }
        assert.equal(book.dropped, 0);
    }
});

/* ---- The input ---- */

test('what was evaluated comes back with the arrow keys, and the text that was not sent is the last of it', () => {
    const history = MODEL.newHistory();
    assert.equal(MODEL.recall(history, -1, 'x'), null);
    ['a', 'b', 'a', 'c'].forEach(text => MODEL.remember(history, text));
    assert.deepEqual(plain(history.list), ['b', 'a', 'c'], 'each of them once, where it was last');
    assert.deepEqual([-1, -1, -1, -1, 1, 1, 1, 1].map(step => MODEL.recall(history, step, 'draft')), ['c', 'a', 'b', null, 'a', 'c', 'draft', null]);
    MODEL.recall(history, -1, 'draft');
    MODEL.remember(history, 'c');
    assert.equal(MODEL.recall(history, 1, ''), null, 'after an evaluation it begins at the end');
    for (let i = 0; i < 150; i++) MODEL.remember(history, `n${i}`);
    assert.equal(history.list.length, 100);
});

test('the answers of the adapters say where their word goes', () => {
    const python = MODEL.targetsFor([{ label: 'keys', type: 'function', start: 11, length: 2 }], 'satellites.ke', 13);
    assert.deepEqual(plain(python), [{ label: 'keys', detail: 'function', insert: 'keys', from: 11, to: 13 }]);
    assert.deepEqual(plain(MODEL.take('satellites.ke()', python[0])), { text: 'satellites.keys()', caret: 15 });
    const node = MODEL.targetsFor([{ label: 'altitude', sortText: '~~altitude', type: 'property', detail: '535' }], 'satellite.al + 1', 12);
    assert.deepEqual(plain(node), [{ label: 'altitude', detail: '535', insert: 'altitude', from: 10, to: 12 }]);
    const many = Array.from({ length: 300 }, (_, i) => ({ label: `item${i}` }));
    assert.equal(MODEL.targetsFor([...many, { label: 'ITEM' }, { label: 'unit' }, null, {}], 'ite', 3).length, 50);
    assert.equal(MODEL.targetsFor([{ label: 'myLen' }, { label: 'Length' }, { label: 'len' }, { label: 'x' }], 'le', 2).map(({ label }) => label).join(), 'len,Length,myLen');
    assert.equal(MODEL.targetsFor([{ label: 'a', text: 'a\nb' }], '', 0)[0].insert, 'a', 'one line');
    assert.deepEqual(plain(MODEL.targetsFor('no list', 'x', 1)), []);
});

test('without them the names of the loaded values, also behind a dot', () => {
    const names = [{ name: 'sat', path: 'sat', type: 'store.Satellite' }, { name: 'store', path: 'store', type: '' }, { name: 'ID', path: 'sat.ID', type: 'string' }, { name: 'Altitude', path: 'sat.Altitude', type: 'float64' },
        { name: '[0]', path: 'passes[0]', type: 'int' }, { name: 'Next', path: 'list[2].Next', type: '' }, { name: '~r0', path: '', type: '' }];
    const labels = (text, caret = text.length) => plain(MODEL.namesFor(names, text, caret).map(({ label }) => label));
    assert.deepEqual(labels('s'), ['sat', 'store']);
    assert.deepEqual(labels('len(sa'), ['sat']);
    assert.deepEqual(labels('sat.'), ['Altitude', 'ID']);
    assert.deepEqual(labels('1 + sat.al'), ['Altitude']);
    assert.deepEqual(labels('list[2].N'), ['Next']);
    assert.deepEqual(labels('f().N'), [], 'nobody knows what a call returns');
    assert.deepEqual(plain(MODEL.take('sat.al > 1', MODEL.namesFor(names, 'sat.al > 1', 6)[0])), { text: 'sat.Altitude > 1', caret: 12 });
    assert.deepEqual(plain(MODEL.wordBefore('a.b', 3)), { word: 'b', from: 2, inside: 'a' });
});

test('the end is said once, and what a program writes is never taken for it', () => {
    const says = (category, text, source = null) => MODEL.isFarewell({ category, text, source });
    assert.equal(says('console', 'Process 1001 has exited with status 3\n'), true);
    assert.equal(says('stderr', 'Process exited with code 3\r\n'), true);
    assert.equal(says('stderr', 'Process exited with code 3\n'), false);
    assert.equal(says('stdout', 'Process exited with code 3\r\n'), false);
    assert.equal(says('stderr', 'Process exited with code 3\r\n', { path: '/workspace/a.js' }), false);
    assert.equal(says('console', 'Process 1001 has exited with status 3, and more\n'), false);
});

test('an error in one line, however the adapter tells it', () => {
    assert.equal(MODEL.errorWords({ text: 'ValueError', description: "invalid literal for int() with base 10: 'again'" }), "ValueError: invalid literal for int() with base 10: 'again'");
    assert.equal(MODEL.errorWords({ text: 'SystemExit       (note: full exception trace is shown but execution is paused at: _run_module_as_main)', description: '3' }), 'SystemExit: 3');
    assert.equal(MODEL.errorWords({ text: '"assignment to entry in nil map"', description: 'panic' }), 'panic: assignment to entry in nil map');
    assert.equal(MODEL.errorWords({ text: 'error evaluating expression: could not find symbol value for nobody', description: 'runtime error' }), 'runtime error: error evaluating expression: could not find symbol value for nobody');
    assert.equal(MODEL.errorWords({ text: '', description: 'Paused on exception' }), '', 'js-debug has to be asked');
});

test('a program that waits for an input is recognized by its question', () => {
    assert.ok(MODEL.asksForInput(bookOf('Your name? ')) && MODEL.asksForInput(bookOf('Your name?\n')) && MODEL.asksForInput(bookOf('Password: ')) && MODEL.asksForInput(bookOf('> ')));
    assert.ok(!MODEL.asksForInput(bookOf('Routes:\n')) && !MODEL.asksForInput(bookOf('listening on :8080\n')) && !MODEL.asksForInput(bookOf('</html>\n')) && !MODEL.asksForInput(MODEL.newBook()));
    assert.ok(!MODEL.asksForInput(bookOf('Your name? ', { kind: 'own', text: 'Paused?' })));
    assert.ok(MODEL.endsInput('EOFError: EOF when reading a line') && !MODEL.endsInput('end of the input'));
});

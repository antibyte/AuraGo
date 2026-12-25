// Run: node --test ui/js/desktop/apps/code-studio/inline-edit-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { Text } = require('@codemirror/state');

const load = name => {
    const mod = { exports: {} };
    vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, name), 'utf8')}\n})`)(mod);
    return mod.exports;
};
const AI = load('ai-model.js');
const M = load('inline-edit-model.js');

const doc = Text.of(['package store', '', 'func Get() {', '\treturn', '}', '']);
const at = (line, column = 0) => doc.line(line).from + column;

test('an instruction is about whole lines, and a selection that ends at the start of a line does not mean that line', () => {
    const cases = [
        [at(4, 1), at(4, 3), [4, 4]], [at(3, 2), at(5, 1), [3, 5]], [at(3), at(5), [3, 4]], [at(3), at(4), [3, 3]],
        [at(4, 2), at(4, 2), [4, 4]], [at(2), at(2), [2, 2]], [at(5, 1), at(3, 1), [3, 5]], [-4, 9999, [1, 5]]
    ];
    cases.forEach(([from, to, [first, last]]) => assert.deepEqual(M.wholeLines(doc, from, to), { from: doc.line(first).from, to: doc.line(last).to, first, last }));
});

test('the lines of a proposal are found again while they are the same', () => {
    const lines = ['a', 'x', 'b', '', 'c', 'x', 'd'];
    const old = Text.of(lines);
    const place = (first, last = first) => M.placeOf(old, old.line(first).from, old.line(last).to);
    const line = (found, changed) => { const now = Text.of(changed); const from = M.findPlace(now, found); return from < 0 ? 0 : now.lineAt(from).number; };
    assert.deepEqual(place(2, 3), { from: 2, text: 'x\nb', before: 'a', after: '' });
    assert.equal(line(place(2), lines), 2);
    assert.equal(line(place(6), ['new', ...lines]), 7, 'they have moved');
    assert.equal(line(place(6), ['new', 'a', 'x', 'b', '', 'c', 'x', 'other']), 0, 'two equal lines, and the neighbours are others');
    assert.equal(line(place(3), ['a', 'y', 'b', 'z']), 3, 'the only line like it');
    assert.equal(line(place(3), ['a', 'x', 'bb', '', 'c']), 0, 'a part of a line is not the line');
    assert.equal(line(place(4), ['new', ...lines]), 5, 'an empty line between the same neighbours');
    assert.equal(line(place(4), ['', 'a', 'b2', '', 'c2']), 0);
    assert.equal(line(place(1), ['0', ...lines]), 2);
    assert.equal(line(place(1, 7), lines), 1);
    assert.equal(line(M.placeOf(Text.of(['']), 0, 0), ['']), 1, 'an empty file');
    assert.equal(line(M.placeOf(Text.of(['']), 0, 0), ['', 'x']), 0);
});

test('the innermost function around a line, never one whose end nobody knows', () => {
    const symbols = [
        { kind: 'type', name: 'Store', line: 1, endLine: 40 }, { kind: 'function', name: 'outer', line: 10, endLine: 30 },
        { kind: 'function', name: 'inner', line: 14, endLine: 18 }, { kind: 'function', name: 'open', line: 32, endLine: 0 }
    ];
    const name = line => (M.functionAround(symbols, line) || {}).name;
    assert.deepEqual([9, 10, 13, 14, 18, 19, 30, 31, 33].map(name), [undefined, 'outer', 'outer', 'inner', 'inner', 'outer', 'outer', undefined, undefined]);
    assert.equal(M.functionAround(null, 3), null);
});

test('what surrounds the lines fits the limits of the server and shows that there is more', () => {
    const line = 'x'.repeat(99);
    const long = Text.of(Array.from({ length: 400 }, () => line));
    const { before, after } = M.editContext(long, long.line(200).from, long.line(200).to, AI);
    const most = AI.LIMITS.around + AI.SPARE;
    [before, after].forEach(text => assert.ok(text.length <= most && text.length > AI.LIMITS.around - 100, String(text.length)));
    assert.ok(before.endsWith('\n') && after.startsWith('\n'));
    assert.deepEqual(M.editContext(doc, 0, doc.length, AI), { before: '', after: '' });
});

test('the answer gets the line ends of the editor', () => {
    assert.equal(M.cleanAnswer('a\r\nb\rc'), 'a\nb\nc');
    assert.equal(M.cleanAnswer('a\r\nb', true), 'a\r\nb');
    assert.deepEqual([undefined, null].map(value => M.cleanAnswer(value)), ['', '']);
});

const run = (...events) => events.reduce(M.step, M.newEdit());
const ask = { type: 'ask', instruction: 'shorter', first: true, original: 'old' };
const answer = replacement => ({ type: 'answer', replacement, note: '' });

test('from the question to the proposal and to the next one', () => {
    const waiting = run(ask);
    assert.deepEqual([waiting.phase, waiting.asked.base, waiting.original], ['waiting', 'old', 'old']);
    assert.equal(M.step(waiting, ask), waiting, 'one question at a time');
    const first = M.step(waiting, answer('one'));
    assert.deepEqual([first.phase, first.at, M.shownAttempt(first).replacement], ['result', 0, 'one']);

    // Enter goes on from the proposal, and the lines of the file stay what the numbers are about.
    const next = M.nextAsk(first, 'with a comment');
    assert.deepEqual(next, { base: 'one', first: false });
    const second = M.step(M.step(first, { type: 'ask', instruction: 'with a comment', ...next, original: 'ignored' }), answer('two'));
    assert.deepEqual([second.original, second.at, second.attempts.map(attempt => attempt.replacement)], ['old', 1, ['one', 'two']]);

    // Another try repeats the question of what is shown; other words are about the lines of the file.
    assert.deepEqual(M.nextAsk(second, 'with a comment', true), { base: 'one', first: false });
    assert.deepEqual(M.nextAsk(second, 'all new', true), { base: null, first: true });
    assert.deepEqual(M.nextAsk(first, 'shorter', true), { base: null, first: true });

    const back = M.step(second, { type: 'show', step: -1 });
    assert.equal(M.shownAttempt(back).replacement, 'one');
    assert.equal(M.step(back, { type: 'show', step: -1 }), back);
    assert.deepEqual(M.nextAsk(back, 'longer'), { base: 'one', first: false });
});

test('an answer that changes nothing is no proposal, a stop and an error leave the last one', () => {
    const same = run(ask, answer('old'));
    assert.deepEqual([same.phase, same.trouble.kind], ['input', 'unchanged']);
    const first = run(ask, answer('one'));
    const again = M.step(first, { type: 'ask', instruction: 'x', base: 'one', first: false });
    assert.equal(M.step(again, answer('one')).trouble.kind, 'unchanged');
    assert.equal(M.step(again, answer('old')).trouble.kind, 'unchanged', 'back to the lines of the file is nothing to take');
    [{ type: 'stop' }, { type: 'fail', error: new Error('x') }].forEach(event => {
        assert.deepEqual([M.step(again, event).phase, M.shownAttempt(M.step(again, event)).replacement], ['result', 'one']);
        assert.equal(M.step(run(ask), event).phase, 'input');
    });
    assert.equal(M.step(again, { type: 'fail', error: 'e' }).trouble.error, 'e');
    // An answer that comes after the stop is late.
    const stopped = M.step(again, { type: 'stop' });
    assert.equal(M.step(stopped, answer('late')), stopped);
});

test('other lines make a proposal stale, and undo brings it back', () => {
    const shown = run(ask, answer('one'));
    assert.equal(M.step(shown, { type: 'text', text: 'old' }), shown, 'the lines have moved and are the same');
    const stale = M.step(shown, { type: 'text', text: 'older' });
    assert.equal(stale.phase, 'stale');
    assert.equal(M.step(stale, { type: 'text', text: 'old' }).phase, 'result');
    assert.equal(M.step(stale, { type: 'text', text: null }), stale);
    assert.equal(run(ask, { type: 'text', text: 'older' }).phase, 'stale', 'also while the model is writing');
    // Whoever asks again from there starts anew.
    const fresh = M.step(stale, { type: 'ask', instruction: 'shorter', first: true, original: 'older' });
    assert.deepEqual([fresh.phase, fresh.attempts, fresh.original], ['waiting', [], 'older']);
    // Before the first question the lines may change as they like.
    const open = M.newEdit();
    assert.equal(M.step(open, { type: 'text', text: 'x' }), open);
});

test('the numbers on the card', () => {
    const hunks = [{ a0: 0, a1: 1, b0: 0, b1: 3 }, { a0: 4, a1: 6, b0: 6, b1: 6 }];
    assert.deepEqual(M.numbersOf(hunks, 'text'), { plus: 3, minus: 3 });
    assert.deepEqual(M.numbersOf([{ a0: 0, a1: 1, b0: 0, b1: 5 }], ''), { plus: 5, minus: 0 }, 'an empty line loses nothing');
    assert.deepEqual(M.numbersOf([{ a0: 0, a1: 1, b0: 0, b1: 0 }], '  '), { plus: 0, minus: 1 });
});

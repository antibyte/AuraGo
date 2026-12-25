// Run: node --test ui/js/desktop/apps/code-studio/diff-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const { Chunk, diff } = require('@codemirror/merge');
const { ChangeSet, Text } = require('@codemirror/state');

const load = name => {
    const mod = { exports: {} };
    vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, name), 'utf8')}\n})`)(mod);
    return mod.exports;
};
const D = load('diff-model.js');
const C = load('change-model.js');

const Change = diff('a', 'b')[0].constructor;
const config = { override: (a, b) => C.changeRanges(a, b, { refine: (x, y) => diff(x, y, { scanLimit: 500 }) }).map(range => new Change(...range)) };
const lines = count => Array.from({ length: count }, (_, index) => 'line ' + index);
const docOf = list => Text.of(list);
const rowsOf = (a, b) => {
    const chunks = Chunk.build(a, b, config);
    return { chunks, rows: D.followRows(null, chunks, chunk => C.linesOfChunk(chunk, a, b)) };
};
const plain = list => list.map(({ a0, a1, b0, b1 }) => [a0, a1, b0, b1]);
const change = (a0, a1, b0, b1) => ({ a0, a1, b0, b1 });

test('an edit keeps the changes far from it and moves those behind it', () => {
    let seed = 7;
    const random = most => (seed = (seed * 1103515245 + 12345) % 2147483648) % most;
    const a = docOf(lines(400));
    let b = docOf(lines(400).flatMap((line, index) => (index % 40 === 5 ? [line + ' new'] : index % 40 === 25 ? [] : [line])));
    let known = rowsOf(a, b);
    for (let round = 0; round < 300; round += 1) {
        const from = random(b.length);
        const to = Math.min(b.length, from + random(3) * random(30));
        const changes = ChangeSet.of([{ from, to, insert: ['', 'x', '\n', 'one\ntwo\n', '\n\n'][random(5)] }], b.length);
        const next = changes.apply(b);
        const chunks = Chunk.updateB(known.chunks, a, next, changes, config);
        const rows = D.followRows(known, chunks, chunk => C.linesOfChunk(chunk, a, next), next.lines - b.lines);
        assert.deepEqual(plain(rows.filter(Boolean)), plain(chunks.map(chunk => C.linesOfChunk(chunk, a, next)).filter(Boolean)), 'round ' + round);
        [known, b] = [{ chunks, rows }, next];
    }
    const c = docOf(lines(400).filter((_, index) => index % 50 !== 5));
    const fresh = rowsOf(a, c);
    const changes = ChangeSet.of([{ from: c.line(200).from, insert: 'x' }], c.length);
    const rows = D.followRows(fresh, Chunk.updateB(fresh.chunks, a, changes.apply(c), changes, config), chunk => C.linesOfChunk(chunk, a, changes.apply(c)), 0);
    assert.equal(rows.length, fresh.rows.length + 1);
    assert.equal(rows[0], fresh.rows[0]);
    assert.equal(rows[rows.length - 1], fresh.rows[fresh.rows.length - 1]);
});

test('until it is compared an edit is one change with those it touches, and everything else is still the same text', () => {
    let seed = 11;
    const random = most => (seed = (seed * 1103515245 + 12345) % 2147483648) % most;
    const a = docOf(lines(200));
    let b = docOf(lines(200).flatMap((line, index) => (index % 30 === 4 ? [line + ' new', 'more'] : index % 30 === 20 ? [] : [line])));
    let list = rowsOf(a, b).rows.filter(Boolean);
    for (let round = 0; round < 200; round += 1) {
        const from = random(b.length);
        const to = Math.min(b.length, from + random(2) * random(40));
        const next = ChangeSet.of([{ from, to, insert: ['', 'x', '\n', 'one\ntwo'][random(4)] }], b.length).apply(b);
        const edit = { from: b.lineAt(from).number - 1, end: b.lineAt(to).number, shift: next.lines - b.lines };
        list = D.roughEdit(list, edit);
        let [endA, endB] = [0, 0];
        [...list, { a0: a.lines, a1: a.lines, b0: next.lines, b1: next.lines }].forEach(item => {
            assert.equal(item.a0 - endA, item.b0 - endB, 'round ' + round);
            for (let index = 0; index < item.b0 - endB; index += 1) assert.equal(a.line(endA + index + 1).text, next.line(endB + index + 1).text, 'round ' + round);
            [endA, endB] = [item.a1, item.b1];
        });
        b = next;
        if (list.length < 3) list = rowsOf(a, b).rows.filter(Boolean);
    }
    const one = [change(5, 8, 5, 9)];
    assert.equal(D.roughEdit(one, { from: 6, end: 7, shift: 0 }), one);
});

test('a line has its place on the other side', () => {
    const list = [change(2, 4, 2, 3), change(10, 10, 9, 12), change(20, 22, 22, 22)];
    assert.deepEqual([0, 2, 3, 4, 9, 10].map(line => D.lineAcross(list, line, 'a')), [0, 2, 2, 3, 8, 12]);
    assert.deepEqual([0, 2, 3, 9, 11, 12, 22].map(line => D.lineAcross(list, line, 'b')), [0, 2, 4, 10, 10, 10, 22]);
    assert.deepEqual([2, 3, 9, 12, 22].map(line => D.isCommon(list, line, 'b')), [false, true, false, true, true]);
});

test('next and previous stop at every change once, also at lines that are gone', () => {
    const list = [change(2, 4, 2, 3), change(10, 13, 9, 9), change(20, 22, 17, 17)];
    const walk = (line, step) => {
        const seen = [];
        for (let at = D.stepFrom(list, line, step, 'b', 17); at >= 0; at = D.stepFrom(list, Math.min(list[at].b0, 16), step, 'b', 17)) seen.push(at);
        return seen;
    };
    assert.deepEqual(walk(0, 1), [0, 1, 2]);
    assert.deepEqual(walk(16, -1), [1, 0]);
    assert.deepEqual(walk(12, -1), [1, 0]);
    assert.equal(D.stepFrom([], 0, 1, 'b', 1), -1);
});

test('long unchanged parts are folded and leave three lines beside a change', () => {
    const list = [change(10, 11, 10, 12), change(30, 30, 31, 32), change(38, 39, 40, 41)];
    const folds = D.foldsOf(list, { b: 60 });
    assert.deepEqual(folds.map(({ a0, b0, size }) => [a0, b0, size]), [[0, 0, 7], [14, 15, 13], [42, 44, 16]]);
    assert.deepEqual(D.foldsOf([], { b: 60 }), []);
    const [, middle] = folds;
    assert.equal(D.openFold(folds, middle.id, 'all').length, 2);
    const long = [{ id: 4, a0: 10, b0: 12, size: 50 }];
    assert.deepEqual(D.openFold(long, 4, 'up'), [{ id: 4, a0: 30, b0: 32, size: 30 }]);
    assert.deepEqual(D.openFold(long, 4, 'down'), [{ id: 4, a0: 10, b0: 12, size: 30 }]);
    assert.deepEqual(D.showLine(long, 40, 'b'), [{ id: 4, a0: 10, b0: 12, size: 22 }, { id: 5, a0: 45, b0: 47, size: 15 }]);
    assert.equal(D.showLine(long, 5, 'b'), long);
});

test('folds follow an edit and never cover a change', () => {
    let seed = 3;
    const random = most => (seed = (seed * 1103515245 + 12345) % 2147483648) % most;
    const a = docOf(lines(300).map((line, index) => (index % 9 ? line : '')));
    let b = docOf(a.toString().split('\n').flatMap((line, index) => (index === 60 ? ['new', line] : index === 200 ? [] : [line])));
    let known = rowsOf(a, b);
    let folds = D.foldsOf(known.rows.filter(Boolean), { b: b.lines });
    for (let round = 0; round < 400; round += 1) {
        const from = random(b.length);
        const to = Math.min(b.length, from + random(4) * random(60));
        const changes = ChangeSet.of([{ from, to, insert: ['', 'x', '\n', 'one\ntwo\n'][random(4)] }], b.length);
        const next = changes.apply(b);
        const shift = next.lines - b.lines;
        const chunks = Chunk.updateB(known.chunks, a, next, changes, config);
        const rows = D.followRows(known, chunks, chunk => C.linesOfChunk(chunk, a, next), shift);
        const list = rows.filter(Boolean);
        folds = D.foldsAfter(folds, list, { from: b.lineAt(from).number - 1, end: b.lineAt(to).number, shift });
        let end = 0;
        folds.forEach(fold => {
            assert.ok(fold.b0 >= end && fold.size >= D.FOLD_LEAST, 'in order');
            end = fold.b0 + fold.size;
            for (let index = 0; index < fold.size; index += 1) assert.equal(a.line(fold.a0 + index + 1).text, next.line(fold.b0 + index + 1).text, 'round ' + round);
            assert.ok(list.every(item => item.b1 <= fold.b0 || item.b0 >= end), 'no change inside');
        });
        assert.equal(new Set(folds.map(fold => fold.id)).size, folds.length, 'names are unique');
        [known, b] = [{ chunks, rows }, next];
        if (!folds.length) folds = D.foldsOf(list, { b: b.lines });
    }
    const list = [change(50, 50, 50, 51)];
    const one = [{ id: 1, a0: 0, b0: 0, size: 47 }];
    assert.equal(D.foldsAfter(one, list, { from: 60, end: 61, shift: 2 }), one, 'the same array when nothing is another');
});

test('a pair says what it is and what can be done with it', () => {
    const git = (ref, file = 'a') => ({ type: 'git', ref, path: file, repository: '' });
    const file = { type: 'file', path: 'a' };
    const kind = (left, right) => D.pairKind(left, right);
    assert.deepEqual([kind(git(':0'), file), kind(git('HEAD'), git(':0')), kind(git('HEAD'), file), kind(git('abc1234^'), git('abc1234')), kind(git(':2'), git(':3')),
        kind({ type: 'history', id: 'x' }, file), kind({ type: 'history', id: 'x' }, { type: 'history', id: 'y' }), kind(file, { type: 'file', path: 'b' }), kind({ type: 'disk', path: 'a' }, file), kind({ type: 'text' }, { type: 'text' })],
    ['unstaged', 'staged', 'head', 'commit', 'conflict', 'history', 'versions', 'files', 'saved', 'other']);
    assert.deepEqual(D.pairOffers('unstaged', true), { stage: true, unstage: false, revert: true });
    assert.deepEqual(D.pairOffers('staged', false), { stage: false, unstage: true, revert: false });
    assert.deepEqual(D.pairOffers('commit', false), { stage: false, unstage: false, revert: false });
    assert.deepEqual(D.gitPlaceOf(git(':0'), file), { path: 'a', repository: '', list: 'changes' });
    assert.equal(D.gitPlaceOf(git('HEAD'), file), null);
    assert.notEqual(D.pairKey(git(':0'), file), D.pairKey(git('HEAD'), git(':0')));
    assert.notEqual(D.pairKey({ ...git(':0'), repository: 'x' }, file), D.pairKey(git(':0'), file));
    const turn = (id, side) => ({ type: 'checkpoint', id, side, path: file.path });
    assert.equal(new Set([D.pairKey(turn('1', 'before'), file), D.pairKey(turn('2', 'before'), file), D.pairKey(turn('1', 'before'), turn('1', 'after')), D.pairKey(turn('1', 'after'), file)]).size, 4);
});

test('there is always a reason when nothing can be shown', () => {
    const side = (text, more) => ({ raw: text, text, missing: false, ...more });
    const why = (left, right, more) => D.emptyReason(left, right, more);
    assert.equal(why(side('a'), side('b')), null);
    assert.deepEqual(why(side('', { missing: true }), side('', { missing: true })), { why: 'gone' });
    assert.deepEqual(why(side('', { missing: true, gone: true }), side('b')), { why: 'no-version', side: 'left' });
    assert.deepEqual(why(side('', { missing: true, reason: 'It can hold login data.' }), side('b')), { why: 'reason', side: 'left' });
    assert.deepEqual(why(side('', { submodule: true, missing: true }), side('', { submodule: true, missing: true })), { why: 'submodule', side: 'left' });
    assert.deepEqual(why(side('a'), side('', { binary: true })), { why: 'binary', side: 'right', changed: true });
    assert.deepEqual(why(side('', { truncated: true }), side('b')), { why: 'large', side: 'left' });
    assert.deepEqual(why(side('a'), side(' a'), { equal: true, blank: true }), { why: 'blank' });
    assert.deepEqual(why(side('', { missing: true }), side(''), { equal: true }), { why: 'new-empty' });
    assert.deepEqual(why(side('a\r\nb'), side('a\nb'), { equal: true }), { why: 'ends', from: 'CRLF', to: 'LF' });
    assert.deepEqual(why(side('a', { mode: '100644' }), side('a', { mode: '100755' }), { equal: true }), { why: 'mode', from: '100644', to: '100755' });
    assert.deepEqual(why(side('a', { path: 'x', renamed: true }), side('a', { path: 'y' }), { equal: true }), { why: 'renamed', from: 'x', to: 'y' });
    assert.deepEqual(why(side('a'), side('a'), { equal: true }), { why: 'same' });
    assert.ok(D.isTooMuch([change(0, 15000, 0, 6000)], 10, 10) && !D.isTooMuch([change(0, 5, 0, 6)], 10, 10) && D.isTooMuch([], 3 * 1024 * 1024, 1));
});

test('white space does not count when nobody wants to see it', () => {
    assert.equal(D.plainLine('\t if  (a )\t{ '), 'if (a ) {');
    assert.notEqual(D.plainLine('ab'), D.plainLine('a b'));
});

test('only comparisons that can be read again are remembered', () => {
    const left = { type: 'git', ref: ':0', path: '/workspace/a', repository: '' };
    const right = { type: 'file', path: '/workspace/a' };
    assert.deepEqual(D.storedTab({ left, right, extra: 1 }), { left, right });
    assert.deepEqual(D.storedTab({ left: { ...left, name: 'x' }, right, pinned: true }), { left, right, pinned: true });
    assert.deepEqual(D.storedTab({ left: { type: 'disk', path: '/workspace/a', x: 1 }, right }), { left: { type: 'disk', path: '/workspace/a' }, right });
    const theirs = { type: 'git', ref: ':3', path: '/workspace/a', repository: 'lib', name: 'main', first: 'yes' };
    const save = { type: 'history', id: 'h1', path: '/workspace/a', name: 'Before the save' };
    assert.deepEqual(D.cleanSource({ ...save, more: 1 }), save);
    const turn = { type: 'checkpoint', id: 'c1', side: 'before', path: '/workspace/a', name: 'Before Aura' };
    assert.deepEqual(D.cleanSource({ ...turn, reason: 'x' }), turn);
    assert.equal(D.cleanSource({ ...turn, side: 'both' }), null);
    assert.deepEqual(D.cleanSource(theirs), { type: 'git', ref: ':3', path: '/workspace/a', repository: 'lib', name: 'main' });
    assert.deepEqual(D.cleanSource({ ...left, ref: 'abcdef1^', first: true, renamed: true }), { ...left, ref: 'abcdef1^', first: true, renamed: true });
    assert.equal(D.storedTab({ left: { type: 'text', text: 'a' }, right }), null);
    assert.equal(D.storedTab({ left: { ...left, ref: '--output=x' }, right }), null);
    assert.equal(D.storedTab({ left: { ...left, path: 5 }, right }), null);
    assert.equal(D.storedTab(null), null);
});

// Run: node --test ui/js/desktop/apps/code-studio/change-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const { Chunk, diff } = require('@codemirror/merge');
const { ChangeSet, Text } = require('@codemirror/state');

const mod = { exports: {} };
vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, 'change-model.js'), 'utf8')}\n})`)(mod);
const M = mod.exports;

const Change = diff('a', 'b')[0].constructor;
const config = { override: (a, b) => M.changeRanges(a, b, { refine: (x, y) => diff(x, y, { scanLimit: 500 }) }).map(range => new Change(...range)) };
const plain = text => text.replace(/\r\n/g, '\n');
const docOf = text => Text.of(plain(text).split('\n'));
const hunksOf = (a, b) => Chunk.build(a, b, config).map(chunk => M.hunkOfChunk(chunk, a, b)).filter(Boolean);
const slice = (doc, from, to) => Array.from({ length: to - from }, (_, index) => doc.line(from + index + 1).text);

function changes(headRaw, indexRaw, bufferText) {
    const [head, index, buffer] = [docOf(headRaw), docOf(indexRaw), docOf(bufferText)];
    return M.changesOf({
        head: hunksOf(head, buffer), index: headRaw === indexRaw ? null : hunksOf(index, buffer), lines: buffer.lines,
        sameText: (a0, a1, i0, i1) => slice(head, a0, a1).join('\n') === slice(index, i0, i1).join('\n') && a1 - a0 === i1 - i0
    });
}
const marks = list => list.flatMap(change => change.marks.map(mark => mark.line + (mark.toLine > mark.line ? '-' + mark.toLine : '') + ' ' + mark.tone + (mark.staged ? ' staged' : '') + (mark.below ? ' below' : ''))).join(', ');
const lines = count => Array.from({ length: count }, (_, index) => 'line ' + (index + 1));
const text = list => list.join('\n') + '\n';

test('added, modified and deleted lines, also in one change', () => {
    const base = text(lines(9));
    assert.equal(marks(changes(base, base, base)), '');
    const next = lines(9);
    next.splice(6, 1);
    next[3] = 'line four';
    next.splice(1, 0, 'new');
    assert.equal(marks(changes(base, base, text(next))), '2 add, 5 mod, 8 del');
    // The mock: one line came in front of one that was changed.
    const put = '\ts.mu.Lock()\n\ts.sats[sat.ID] = normalize(sat)\n}\n';
    const seen = '\ts.mu.Lock()\n\tsat.Seen = time.Now()\n\ts.sats[sat.ID] = sat\n}\n';
    assert.equal(marks(changes(put, put, seen)), '2 add, 3 mod');
    assert.equal(marks(changes('a\nold\nz\n', 'a\nold\nz\n', 'a\nfoo\nbar\nz\n')), '2 mod, 3 add');
});

test('of several new lines the one that is most like the old one is the changed one', () => {
    const marked = (a, b) => marks(changes(a, a, b));
    const put = '\ts.mu.Lock()\n\ts.sats[sat.ID] = normalize(sat)\n}\n';
    // All letters of the old line are somewhere in the remark. That does not make it the old line.
    const remark = ' // ' + 'a remark that goes on and on, normalized or not '.repeat(12);
    assert.equal(marked(put, `\ts.mu.Lock()\n\tsat.Seen = time.Now()${remark}\n\ts.sats[sat.ID] = sat\n}\n`), '2 add, 3 mod');
    assert.equal(marked('top\nfirst(a)\nsecond(b)\nend\n', 'top\nfirst(a, 1)\nlog()\nsecond(b, 2)\nend\n'), '2 mod, 3 add, 4 mod');
    // The order counts: two old lines never change places.
    assert.equal(marked('top\none(a)\ntwo(b)\nend\n', 'top\ntwo(b, 1)\none(a, 1)\nnew()\nend\n').match(/mod/g).length, 1);
    // Very many lines: no search, and still as many changed ones as there were lines.
    const many = (count, word) => 'top\n' + Array.from({ length: count }, (_, index) => word + index * 7).join('\n') + '\nend\n';
    assert.equal(marked(many(60, 'old'), many(90, 'new')), '2-61 mod, 62-91 add');
});

test('the first line, the last line and the break at the end', () => {
    const at = (a, b) => changes(a, a, b).map(({ a0, a1, b0, b1, kind }) => [a0, a1, b0, b1, kind]);
    assert.deepEqual(at('a\nb\n', 'x\nb\n'), [[0, 1, 0, 1, 'mod']]);
    assert.deepEqual(at('a\nb', 'a\nb\n'), [[2, 2, 2, 3, 'add']]);
    assert.deepEqual(at('a\nb\n', 'a\nb'), [[2, 3, 2, 2, 'del']]);
    assert.equal(marks(changes('a\nb\n', 'a\nb\n', 'a\nb')), '2 del below');
    assert.deepEqual(at('a\nb', 'a\nb\nc'), [[2, 2, 2, 3, 'add']]);
    assert.deepEqual(at('a\nb\nc', 'a'), [[1, 3, 1, 1, 'del']]);
    assert.deepEqual(at('', 'a\nb\n'), [[0, 0, 0, 2, 'add']]);
    assert.deepEqual(at('a\nb\n', ''), [[0, 2, 0, 0, 'del']]);
    assert.deepEqual(at('a', 'b'), [[0, 1, 0, 1, 'mod']]);
});

test('lines that could stand at several places stand at the lowest', () => {
    const func = name => [`func ${name}() {`, '\twork()', '}', ''];
    const base = text([...func('a'), ...func('c')]);
    const next = text([...func('a'), ...func('b'), ...func('c')]);
    assert.deepEqual(changes(base, base, next).map(({ b0, b1 }) => [b0, b1]), [[4, 8]]);
    assert.deepEqual(changes(next, next, base).map(({ a0, a1, b0 }) => [a0, a1, b0]), [[4, 8, 4]]);
    assert.deepEqual(changes('x\nx\n', 'x\nx\n', 'x\nx\nx\n').map(({ b0, b1 }) => [b0, b1]), [[2, 3]]);
});

test('changes one line apart stay two, with only an empty line between them they are one', () => {
    const base = 'a\nb\nc\nd\n';
    assert.equal(changes(base, base, 'A\nb\nC\nd\n').length, 2);
    assert.equal(changes('a\n\nc\nd\n', 'a\n\nc\nd\n', 'A\n\nC\nd\n').length, 1);
    // The same for a line of one sign between whole new lines, which keeps the bar in one piece and in one colour.
    assert.equal(marks(changes('a\n}\nd\n', 'a\n}\nd\n', 'a\nnew\n}\nnew too\nd\n')), '2-4 add');
    assert.equal(changes('a\n};\nd\n', 'a\n};\nd\n', 'a\nnew\n};\nnew too\nd\n').length, 2);
});

test('what is staged is hollow, a third text in the index makes a change partly staged', () => {
    const head = lines(12);
    const index = [...head];
    index[2] = 'staged';
    const buffer = [...index];
    buffer[8] = 'open';
    const list = changes(text(head), text(index), text(buffer));
    assert.deepEqual(list.map(({ state, base }) => state + ' ' + base), ['staged head', 'open head']);
    assert.equal(marks(list), '3 mod staged, 9 mod');
    buffer[2] = 'staged and more';
    assert.deepEqual(changes(text(head), text(index), text(buffer)).map(change => change.state), ['part', 'open']);
    // Two lines came, one of them is staged.
    const two = [...head.slice(0, 5), 'one', 'two', ...head.slice(5)];
    const one = [...head.slice(0, 5), 'one', ...head.slice(5)];
    const mixed = changes(text(head), text(one), text(two));
    assert.deepEqual(mixed.map(({ state, a0, a1, i0, i1, b0, b1 }) => [state, a0, a1, i0, i1, b0, b1]), [['part', 5, 5, 5, 6, 5, 7]]);
    assert.equal(marks(mixed), '6 add staged, 7 add');
    // Taken back in the editor, but still in the index.
    const only = changes(text(head), text(index), text(head));
    assert.deepEqual(only.map(({ state, base, a0, a1, i0, i1 }) => [state, base, a0, a1, i0, i1]), [['part', 'index', 2, 3, 2, 3]]);
});

test('a line of the editor in HEAD', () => {
    const head = lines(10);
    const next = ['new', ...head.slice(0, 3), 'changed', ...head.slice(4, 6), ...head.slice(8)];
    const list = changes(text(head), text(head), text(next));
    assert.deepEqual(next.map((_, line) => M.baseLineFor(list, line)), [null, 0, 1, 2, null, 4, 5, 8, 9]);
    assert.deepEqual([0, 1, 3, 4, 5, 6, 7, 8].map(line => (M.changeAtLine(list, line, next.length + 1) || {}).kind || ''), ['add', '', '', 'mod', '', '', 'del', '']);
    assert.equal(M.changeAtLine(changes('a\nb\n', 'a\nb\n', 'a'), 0, 1).kind, 'del');
});

test('where only the index differs the lines of the editor are those of HEAD', () => {
    const base = text(lines(6));
    const index = base.replace('line 3', 'staged and taken back');
    const list = changes(base, index, base);
    assert.deepEqual(list.map(({ base: side, b0, b1 }) => [side, b0, b1]), [['index', 2, 3]]);
    assert.deepEqual([0, 1, 2, 3, 5].map(line => M.baseLineFor(list, line)), [0, 1, 2, 3, 5]);
    assert.equal(M.baseLineFor(list, 2, 'i'), null);
});

test('the edit that puts the old lines back', () => {
    for (const [head, next] of [['a\nb\nc\n', 'a\nX\nY\nc\n'], ['a\nb\nc', 'a'], ['a\nb', 'a\nb\n'], ['a\nb\n', ''], ['', 'x\ny'], ['a\nb\n', 'b\n'], ['a', 'b\na']]) {
        const [a, b] = [docOf(head), docOf(next)];
        let doc = b;
        [...changes(head, head, next)].reverse().forEach(({ a0, a1, b0, b1 }) => {
            doc = ChangeSet.of([M.replaceLines(doc, b0, b1, slice(a, a0, a1))], doc.length, '\n').apply(doc);
        });
        assert.equal(doc.toString(), a.toString(), JSON.stringify([head, next]));
    }
});

test('new lines in the index get the right line ends', () => {
    const stage = (indexRaw, bufferText, at = 0, fallback) => M.composeStage({ indexRaw, bufferText, fallback, change: changes(indexRaw, indexRaw, bufferText)[at] });
    assert.equal(stage('a\r\nb\r\nc\r\n', 'a\nX\nY\nc\n'), 'a\r\nX\r\nY\r\nc\r\n');
    assert.equal(stage('a\nb\nc\n', 'a\nX\nc\n'), 'a\nX\nc\n');
    // Several kinds: the lines around keep theirs, new ones get the common one, those of a file with several bring their own.
    assert.equal(stage('a\r\nb\nc\r\nd\r\n', 'a\nb\nX\nd\n'), 'a\r\nb\nX\r\nd\r\n');
    assert.equal(stage('a\r\nb\nc\r\nd\r\n', 'a\r\nb\nX\nd\r\n'), 'a\r\nb\nX\nd\r\n');
    assert.equal(stage('a\nb\nc\n', 'a\r\nX\r\nc\n'), 'a\nX\nc\n', 'a file without "\\r" in Git never gets one');
    // The empty line in the middle of the change is the old one.
    assert.equal(stage('a\r\n\nc\r\nd\r\n', 'A\n\nC\nd\n'), 'A\r\n\nC\r\nd\r\n');
    assert.equal(stage('a\r\nb', 'a\nb\nc'), 'a\r\nb\r\nc');
    assert.equal(stage('a\nb', 'a\nb\n'), 'a\nb\n');
    assert.equal(stage('a\r\nb\r\n', 'a\nb'), 'a\r\nb');
    assert.equal(stage('', 'a\nb\n', 0, '\r\n'), 'a\r\nb\r\n');
    assert.equal(stage('a', '\u{FEFF}a'), '\u{FEFF}a');
    assert.equal(stage('\u{FEFF}a\r\nb\r\n', '\u{FEFF}a\nX\n'), '\u{FEFF}a\r\nX\r\n');
});

// A small generator with a seed, so that a failure can be repeated.
function random(seed) {
    let value = seed;
    return below => {
        value = (value * 1103515245 + 12345) % 2147483648;
        return Math.floor(value / 2147483648 * below);
    };
}
const WORDS = ['', '}', '\tfoo()', '\tbar(1)', 'x', '// note', '\treturn a', 'if y {'];
const someLines = (next, most) => Array.from({ length: next(most) + 1 }, () => WORDS[next(WORDS.length)] + (next(4) ? '' : next(9)));
const someEdits = (next, list) => {
    const result = [...list];
    for (let count = next(4); count >= 0; count -= 1) result.splice(next(result.length + 1), next(3), ...someLines(next, 3).slice(next(2)));
    return result.length ? result : [''];
};

test('any two texts: the hunks lead from one to the other, whatever diff they come from', () => {
    for (let seed = 1; seed <= 3000; seed += 1) {
        const next = random(seed);
        // Now and then many equal lines stand around, more than are looked at.
        const [above, below] = [0, 1].map(() => (next(3) ? [] : Array.from({ length: next(130) }, () => WORDS[next(WORDS.length)])));
        const middle = someLines(next, 14);
        const a = [...above, ...middle, ...below];
        const b = [...above, ...someEdits(next, middle), ...below];
        const check = (hunks, name) => {
            const result = [...a];
            let end = Infinity;
            [...hunks].reverse().forEach(({ a0, a1, b0, b1 }) => {
                assert.ok(a1 < end || end === Infinity, name + ' ' + seed);
                end = a0;
                result.splice(a0, a1 - a0, ...b.slice(b0, b1));
            });
            assert.deepEqual(result, b, name + ' ' + seed);
        };
        check(M.lineHunks(a, b).map(([a0, a1, b0, b1]) => ({ a0, a1, b0, b1 })), 'lines');
        const [docA, docB] = [Text.of(a), Text.of(b)];
        const hunks = hunksOf(docA, docB);
        check(hunks, 'chunks');
        hunks.forEach(({ b0, b1, tones }) => assert.equal(tones.length, b1 - b0));
        // The chunks that follow the edit of a key are as right as new ones.
        const c = someEdits(next, b);
        const docC = Text.of(c);
        const edits = M.lineHunks(b, c).reverse().reduce((set, [b0, b1, c0, c1]) => {
            const doc = set.apply(docB);
            return set.compose(ChangeSet.of([M.replaceLines(doc, b0, b1, c.slice(c0, c1))], doc.length, '\n'));
        }, ChangeSet.empty(docB.length));
        assert.equal(edits.apply(docB).toString(), docC.toString());
        const followed = Chunk.updateB(Chunk.build(docA, docB, config), docA, docC, edits, config).map(chunk => M.hunkOfChunk(chunk, docA, docC)).filter(Boolean);
        const result = [...a];
        [...followed].reverse().forEach(({ a0, a1, b0, b1 }) => result.splice(a0, a1 - a0, ...c.slice(b0, b1)));
        assert.deepEqual(result, c, 'followed ' + seed);
    }
});

test('any index: staging every change gives the text of the editor, unstaging every one gives HEAD', () => {
    for (let seed = 1; seed <= 3000; seed += 1) {
        const next = random(seed * 7);
        const end = ['\n', '\r\n'][next(2)];
        const head = someLines(next, 12);
        const index = next(3) ? someEdits(next, head) : head;
        const buffer = someEdits(next, index);
        const raw = list => list.join(end);
        for (const [goal, compose] of [
            [raw(buffer), (indexRaw, change) => M.composeStage({ indexRaw, bufferText: buffer.join('\n'), change, fallback: end })],
            [raw(head), (indexRaw, change) => M.composeUnstage({ indexRaw, headRaw: raw(head), change })]
        ]) {
            let now = raw(index);
            for (let turn = 0; ; turn += 1) {
                const open = changes(raw(head), now, buffer.join('\n')).filter(change => (goal === raw(buffer) ? change.state !== 'staged' : change.state !== 'open'));
                if (!open.length) break;
                assert.ok(turn < 40, 'no end ' + seed);
                const before = now;
                now = compose(now, open[next(open.length)]);
                assert.notEqual(now, before, 'nothing happened ' + seed);
            }
            assert.equal(plain(now), plain(goal), 'seed ' + seed);
            // A text without any line end has nothing that says which one is right.
            if (raw(index).includes('\n') && raw(head).includes('\n')) assert.equal(now, goal, 'seed ' + seed);
        }
    }
});

test('ten thousand places in a long file are ten thousand changes, and fast', () => {
    const base = Array.from({ length: 20001 }, (_, index) => (index % 7 === 0 ? '}' : index % 7 === 1 ? '' : `\tvalue${index} := compute(${index})`));
    const next = base.map((line, index) => (index % 2 === 1 && line.length > 1 ? line + ' // x' : line));
    const [a, b] = [Text.of(base), Text.of(next)];
    const start = performance.now();
    const hunks = hunksOf(a, b);
    const spent = performance.now() - start;
    const differ = next.filter((line, index) => line !== base[index]).length;
    assert.ok(hunks.length > differ * 0.85 && hunks.length <= differ, `${hunks.length} of ${differ}`);
    assert.ok(spent < 1500, `${Math.round(spent)} ms`);
    // Nothing is alike: one change, without going through all paths.
    const other = Text.of(base.map((_, index) => 'other ' + index * 3));
    const again = performance.now();
    assert.equal(hunksOf(a, other).length, 1);
    assert.ok(performance.now() - again < 1500);
});

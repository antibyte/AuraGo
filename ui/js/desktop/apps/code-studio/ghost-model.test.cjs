// Run: node --test ui/js/desktop/apps/code-studio/ghost-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { ChangeSet, Text } = require('@codemirror/state');

const load = name => {
    const mod = { exports: {} };
    vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, name), 'utf8')}\n})`)(mod);
    return mod.exports;
};
const ai = load('ai-model.js');
const M = load('ghost-model.js');
const { has: hasHidden } = load('hidden-signs.js');
const docOf = text => Text.of(text.split('\n'));

test('the question has the text around the caret and no broken line at its edges', () => {
    const doc = docOf('package a\n\nfunc b() {\n\treturn \n}\n');
    const pos = doc.line(4).to;
    assert.deepEqual(M.buildRequest({ path: '/a.go', language: 'go', doc, pos, ai }), { path: '/a.go', language: 'go', prefix: 'package a\n\nfunc b() {\n\treturn ', suffix: '\n}\n', related: [] });
    const long = docOf(Array.from({ length: 900 }, (_, index) => 'line ' + index).join('\n'));
    const { prefix, suffix } = M.buildRequest({ path: '/a', doc: long, pos: long.line(800).to, ai });
    assert.match(prefix, /^line \d+\n[^]*\nline 799$/);
    assert.match(suffix, /^\nline 800\n[^]*line \d+\n?$/);
    assert.ok(prefix.length > ai.LIMITS.prefix && prefix.length <= ai.LIMITS.prefix + ai.SPARE);
    // One line that is longer than everything is cut in the middle.
    const single = docOf('x'.repeat(20000));
    assert.equal(M.buildRequest({ path: '/a', doc: single, pos: 15000, ai }).prefix.length, ai.LIMITS.prefix + ai.SPARE);
});

test('three excerpts of other files: the same language first, then the last used ones, around their caret', () => {
    const big = docOf(Array.from({ length: 500 }, (_, index) => `row ${index}`).join('\n'));
    const tab = (name, language, usedAt, doc = docOf(name + ' text'), pos = 0) => ({ path: '/' + name, language, usedAt, doc, pos });
    const tabs = [tab('old.go', 'go', 1), tab('new.js', 'javascript', 9), tab('blank.go', 'go', 8, docOf('  \n')), tab('big.go', 'go', 5, big, big.line(250).from + 2), tab('older.js', 'javascript', 2)];
    const { related } = M.buildRequest({ path: '/a.go', language: 'go', doc: docOf(''), pos: 0, tabs, ai });
    assert.deepEqual(related.map(item => item.path), ['/big.go', '/old.go', '/new.js']);
    const [{ text }] = related;
    assert.ok(text.includes('\nrow 249\n') && text.length <= ai.LIMITS.excerpt && text.length > ai.LIMITS.excerpt - 20, String(text.length));
    assert.match(text, /^row \d+\n[^]*\n$/);
    // At the end of a file its whole room goes to the lines before.
    const [last] = M.buildRequest({ path: '/a.go', language: 'go', doc: docOf(''), pos: 0, tabs: [tab('big.go', 'go', 1, big, big.length)], ai }).related;
    assert.ok(last.text.endsWith('row 499') && last.text.length > ai.LIMITS.excerpt - 20);
});

test('an answer is known at its place, and after its first characters were typed', () => {
    const cache = M.createCache(2);
    const head = 'x'.repeat(3000);
    cache.put('/a', head + 'return ', '\n}', 'sat, nil');
    assert.equal(cache.find('/a', head + 'return ', '\n}'), 'sat, nil');
    assert.equal(cache.find('/a', head + 'return sat', '\n}'), ', nil');
    assert.equal(cache.find('/a', head + 'return sat, nil', '\n}'), null, 'nothing is left of it');
    ['return sut', 'retur', 'return'].forEach(text => assert.equal(cache.find('/a', head + text, '\n}'), null, text));
    assert.equal(cache.find('/b', head + 'return ', '\n}'), null);
    assert.equal(cache.find('/a', head + 'return ', '\n'), null);
    cache.put('/a', 'if ', '', '');
    assert.equal(cache.find('/a', 'if ', ''), '', 'there was nothing to suggest');
    cache.put('/a', 'if ', '', 'ok');
    assert.equal(cache.find('/a', head + 'return ', '\n}'), 'sat, nil', 'the same place does not take two');
    cache.put('/a', 'for ', '', 'ok');
    assert.equal(cache.find('/a', head + 'return ', '\n}'), null, 'the oldest one goes');
});

// The document while somebody types the suggestion, with the brackets that the editor closes.
function play(before, text, after, ghost) {
    const doc = docOf(before + text + after);
    const next = M.follow(ghost, { pos: before.length + text.length, before: text, after });
    return { doc, next, places: next && M.placesOf(next), taken: next && take(doc, next) };
}
function take(doc, ghost, length) {
    const { changes, caret } = M.changesFor(ghost, length);
    const text = ChangeSet.of(changes, doc.length).apply(doc).toString();
    return text.slice(0, caret) + '|' + text.slice(caret);
}

test('who types the suggestion keeps the rest of it', () => {
    const ghost = { pos: 4, text: 'sat, nil', closed: '' };
    assert.deepEqual(M.follow(ghost, { pos: 6, before: 'sa', after: '' }), { pos: 6, text: 't, nil', closed: '' });
    [['x', ''], ['', ''], ['sat, nil', ''], ['sat, nil!', '']].forEach(([before, after]) => assert.equal(M.follow(ghost, { pos: 5, before, after }), null, before));
});

test('a bracket that the editor closes by itself is not doubled, and the text goes around it', () => {
    const ghost = { pos: 1, text: '(ctx, f(a)) error {', closed: '' };
    const { next, places, taken, doc } = play('f', '(', ')', ghost);
    assert.deepEqual(places, [{ at: 2, text: 'ctx, f(a)' }, { at: 3, text: ' error {' }]);
    assert.equal(taken, 'f(ctx, f(a)) error {|');
    assert.equal(take(doc, next, 3), 'f(ctx|)');
    assert.equal(take(doc, next, 9), 'f(ctx, f(a)|)');
    assert.equal(take(doc, next, 10), 'f(ctx, f(a))|');
    assert.equal(take(doc, next, 16), 'f(ctx, f(a)) error|');
    // Quotes, and two brackets at once.
    assert.equal(play('p(', '"', '"', { pos: 2, text: '"hello")', closed: '' }).taken, 'p("hello")|');
    assert.equal(play('', '({', '})', { pos: 0, text: '({ a: 1 })', closed: '' }).taken, '({ a: 1 })|');
    // One that the suggestion leaves open stays behind it, unless the suggestion goes over the end of the line.
    assert.equal(play('f', '(', ')', { pos: 1, text: '(ctx', closed: '' }).taken, 'f(ctx|)');
    assert.equal(play('f', '(', ')', { pos: 1, text: '(ctx,\n  b', closed: '' }).next, null);
    assert.deepEqual(play('f', '(', ')', { pos: 1, text: '(ctx, () => {\n})', closed: '' }).places, [{ at: 2, text: 'ctx, () => {\n}' }]);
});

test('one word further', () => {
    const steps = text => {
        const parts = [];
        for (let rest = text; rest; rest = rest.slice(parts.at(-1).length)) parts.push(rest.slice(0, M.nextWord(rest)));
        return parts;
    };
    assert.deepEqual(steps('sat.Größe += 12 {\n\t\tx()\n\n}'), ['sat', '.', 'Größe', ' +=', ' 12', ' {', '\n\t\t', 'x', '()', '\n', '\n', '}']);
    assert.deepEqual(steps(' \n'), [' ', '\n']);
    assert.equal(M.nextWord(''), 0);
});

test('several lines only where the line ends', () => {
    assert.equal(M.fitsLine('a\r\n\tb\n', ''), 'a\n\tb');
    assert.equal(M.fitsLine('a, b\nc', ') {'), 'a, b');
    assert.equal(M.fitsLine('\nc', ') {'), '');
    assert.deepEqual([null, undefined, ' \n '].map(text => M.fitsLine(text, '')), ['', '', '']);
});

test('an answer with a sign that nobody sees is no suggestion, not even its first word', () => {
    const clean = 'if a {\r\n\treturn "\u00fc \ud83d\ude80"\r\n}\r\n';
    assert.equal(M.readAnswer(clean, hasHidden), 'if a {\n\treturn "\u00fc \ud83d\ude80"\n}');
    const signs = { bidi: 0x202e, isolate: 0x2066, 'zero width': 0x200b, joiner: 0x200d, mark: 0xfeff, 'soft hyphen': 0xad, control: 0x1b, nul: 0, filler: 0x3164, tag: 0xe0041 };
    Object.entries(signs).forEach(([name, code]) => {
        const text = M.readAnswer(`return first(second${String.fromCodePoint(code)})\n\tlast()`, hasHidden);
        assert.deepEqual([text, M.nextWord(text)], ['', 0], name);
        assert.equal(M.readAnswer('return first()\n' + String.fromCodePoint(code) + 'last()', hasHidden), '', name + ' in a line further down');
    });
    assert.deepEqual([null, undefined, '', '\n'].map(text => M.readAnswer(text, hasHidden)), ['', '', '', '']);
});

test('when it is quiet', () => {
    const typing = { on: true, writable: true, editor: true, focus: true, carets: 1, empty: true, typed: true, before: 'return ', after: '' };
    assert.equal(M.quiet(typing), '');
    const cases = {
        'editor': { editor: false }, 'read-only': { writable: false }, 'secret': { secret: true }, 'ignored': { ignored: true }, 'off': { on: false }, 'focus': { focus: false },
        'composing': { composing: true }, 'selection': { empty: false }, 'completion': { completion: true }, 'snippet': { snippet: true }, 'folded': { folded: true }, 'not-typed': { typed: false }, 'rejected': { rejected: true }, 'word': { before: 'ret', after: 'urn' }
    };
    Object.entries(cases).forEach(([reason, facts]) => assert.equal(M.quiet({ ...typing, ...facts }), reason));
    assert.equal(M.quiet({ ...typing, carets: 2 }), 'selection');
    ['off', 'not-typed', 'rejected', 'word'].forEach(reason => assert.equal(M.quiet({ ...typing, ...cases[reason], asked: true }), '', 'asked by hand: ' + reason));
    ['editor', 'read-only', 'secret', 'ignored', 'composing', 'selection', 'completion', 'snippet', 'folded'].forEach(reason => assert.equal(M.quiet({ ...typing, ...cases[reason], asked: true }), reason));
    assert.equal(M.quiet({ ...typing, before: 'x', after: ')' }), '');
});

test('the pace: pauses, the limit of a minute, and rests after trouble', () => {
    const pacer = M.createPacer();
    assert.deepEqual([pacer.delay(), pacer.wait(0)], [350, 0]);
    pacer.result('slow', 0);
    assert.equal(pacer.delay(), 800);
    pacer.result('ok', 0);
    assert.equal(pacer.delay(), 350);

    for (let index = 0; index < 30; index += 1) pacer.sent(index * 1000);
    assert.deepEqual([pacer.count, pacer.wait(29000), pacer.wait(60000)], [30, 31000, 0]);
    assert.equal(pacer.pausedUntil, 0, 'the limit of a minute is no pause that somebody has to know about');

    ['failed', 'failed'].forEach(kind => pacer.result(kind, 100000));
    assert.equal(pacer.wait(100000), 0);
    pacer.result('failed', 100000);
    assert.deepEqual([pacer.wait(100000), pacer.wait(100000, true)], [60000, 0], 'by hand it goes on');
    assert.equal(pacer.wait(160000), 0);
    const rests = [];
    for (let now = 200000, round = 0; round < 5; round += 1, now += 700000) {
        pacer.result('failed', now);
        rests.push(pacer.wait(now));
    }
    assert.deepEqual(rests, [120000, 240000, 480000, 600000, 600000]);
    pacer.result('ok', 9e6);
    pacer.result('failed', 9e6);
    assert.equal(pacer.wait(9e6), 0, 'an answer makes it forget');

    pacer.result('limited', 9e6, 9e6 + 5000);
    assert.deepEqual([pacer.wait(9e6), pacer.wait(9e6, true), pacer.wait(9e6 + 5000)], [5000, 5000, 0]);
    pacer.result('failed', 9e6 + 5000);
    assert.equal(pacer.wait(9e6 + 5000), 0, 'a limit is no failure');
    pacer.result('hard', 9e6);
    assert.deepEqual([pacer.wait(9e9), pacer.wait(9e6, true)], [Infinity, 0]);
    pacer.changed();
    assert.equal(pacer.wait(9e6), 0);
});

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

// The parts of the bundle share one function, so the rule for $1 comes from replace.js here as well.
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');
const replace = read('replace.js');
const from = replace.indexOf('    function expandReplaceTemplate(');
const box = vm.createContext({});
vm.runInContext(read('find-model.js') + replace.slice(from, replace.indexOf('\n    }\n', from) + 7)
    + ';Object.assign(globalThis, { findMatches, findStep, findSelected, findReplacement });', box);
const plain = value => JSON.parse(JSON.stringify(value));
const found = (text, query, options, part) => plain(box.findMatches(text, query, options, part).matches).map(match => text.slice(match.from, match.to));

test('letters, whole words and case, also outside of ASCII', () => {
    assert.deepEqual(found('Put put PUT', 'put'), ['Put', 'put', 'PUT']);
    assert.deepEqual(found('Put put PUT', 'put', { caseSensitive: true }), ['put']);
    assert.deepEqual(found('Größe größer Größen', 'größe', { wholeWord: true }), ['Größe']);
    assert.deepEqual(found('a.b a+b', 'a.b'), ['a.b'], 'signs of an expression are plain text');
    assert.deepEqual(found('x(1) xx(1)', 'x(', { wholeWord: true }), ['x('], 'the end that is no letter needs no end of a word');
    assert.deepEqual(found('', 'a'), []);
    assert.deepEqual(found('abc', ''), []);
});

test('expressions work line by line and tell when they cannot be read', () => {
    assert.deepEqual(found('go one\ngo two\nno', '^go \\w+$', { regex: true }), ['go one', 'go two']);
    assert.deepEqual(found('foo-bar', 'foo\\-bar', { regex: true }), ['foo-bar']);
    assert.deepEqual(found('ä1 b2', '\\p{L}\\d', { regex: true }), ['ä1', 'b2']);
    assert.deepEqual(found('sat satellite', 'sat|x', { regex: true, wholeWord: true }), ['sat']);
    const broken = box.findMatches('abc', '(', { regex: true });
    assert.equal(broken.invalid, true);
    assert.equal(broken.matches.length, 0);
    assert.equal(box.findMatches('abc', '', {}).invalid, false);
});

test('empty matches end, also in front of signs with two halves', () => {
    const smile = String.fromCodePoint(0x1f600);
    assert.equal(box.findMatches('a\nb\n', '^', { regex: true }).matches.length, 3);
    assert.equal(box.findMatches(smile + smile, 'x*', { regex: true }).matches.length, 3);
    assert.equal(box.findMatches(smile + smile, '\\p{N}*', { regex: true }).matches.length, 3);
});

test('a search without end stops and says so', () => {
    const result = box.findMatches('a'.repeat(150000), 'a', {});
    assert.equal(result.matches.length, 100000);
    assert.equal(result.more, true);
});

test('only a part of the text', () => {
    assert.deepEqual(plain(box.findMatches('ab ab ab', 'ab', {}, { from: 1, to: 5 }).matches), [{ from: 3, to: 5 }]);
    assert.equal(box.findMatches('ab ab ab', 'ab', {}, { from: 1, to: 4 }).matches.length, 0);
});

test('the way from match to match goes around', () => {
    const matches = [{ from: 2, to: 4 }, { from: 6, to: 8 }, { from: 10, to: 12 }];
    const at = (from, to = from) => ({ from, to });
    assert.equal(box.findStep(matches, at(0), 'here'), 0);
    assert.equal(box.findStep(matches, at(2, 4), 'here'), 0);
    assert.equal(box.findStep(matches, at(2, 4), 'next'), 1);
    assert.equal(box.findStep(matches, at(6), 'next'), 1, 'a caret in front of a match goes to it');
    assert.equal(box.findStep(matches, at(10, 12), 'next'), 0);
    assert.equal(box.findStep(matches, at(11), 'here'), 0);
    assert.equal(box.findStep(matches, at(2, 4), 'previous'), 2);
    assert.equal(box.findStep(matches, at(7), 'previous'), 1);
    assert.equal(box.findStep([], at(0), 'next'), -1);
    assert.equal(box.findSelected(matches, at(6, 8)), 1);
    assert.equal(box.findSelected(matches, at(6, 7)), -1);
});

test('what takes the place of a match', () => {
    const put = (text, query, template, options) => {
        const { matches, pattern } = box.findMatches(text, query, options);
        return matches.reduceRight((all, match) => all.slice(0, match.from) + box.findReplacement(text, match, pattern, template, options.regex) + all.slice(match.to), text);
    };
    assert.equal(put('a b', 'a', '$1\\n', {}), '$1\\n b', 'plain text stays plain text');
    assert.equal(put('x=1\ny=2', '(\\w)=(\\d)', '$2=$1', { regex: true }), '1=x\n2=y');
    assert.equal(put('a, b', ', ', ',\\n\\t', { regex: true }), 'a,\n\tb');
    assert.equal(put('a\nb', '^', '// ', { regex: true }), '// a\n// b');
    assert.equal(put('ab cb', '(?<=a)b', '[$&]', { regex: true }), 'a[b] cb', 'the text around the match counts');
});

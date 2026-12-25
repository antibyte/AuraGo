'use strict';

// Verify: node --test ui/js/desktop/apps/code-studio/test-compare.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = { window: {}, Uint16Array };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'test-compare.js'), 'utf8'), context);
const { comparedValues } = context.window.CodeStudioTestCompare;

// «» around what is marked.
const shown = (one, other) => comparedValues(one, other).map(parts => parts.map(({ text, isOther }) => (isOther ? `«${text}»` : text)).join(''));
const same = (found, wanted) => assert.deepEqual(Array.from(found), wanted);

test('the middle of a line that differs', () => {
    same(shown('3', '2'), ['«3»', '«2»']);
    same(shown('{"id": 7, "name": "iss"}', '{"id": 7, "name": "hubble"}'), ['{"id": 7, "name": "«iss»"}', '{"id": 7, "name": "«hubble»"}']);
    same(shown('abc', 'abcd'), ['abc', 'abc«d»']);
    same(shown('', 'x'), ['', '«x»']);
    same(shown('same', 'same'), ['same', 'same']);
});

test('lines that are the same stand for each other', () => {
    same(shown('a\nb\nc\nd', 'a\nc\nd'), ['a\n«b»\nc\nd', 'a\nc\nd']);
    same(shown('a\none 1\nz', 'a\none 2\nnew\nz'), ['a\none «1»\nz', 'a\none «2»\n«new»\nz']);
    same(shown('x\ny', 'y\nx'), ['«x»\ny', 'y\n«x»']);
});

test('blanks nobody would see get a sign', () => {
    same(shown('end ', 'end'), ['end«·»', 'end']);
    same(shown('a\tb', 'a b'), ['a«→»b', 'a«·»b']);
    same(shown('line\n', 'line'), ['line\n«↵»', 'line']);
});

test('nothing is lost and no letter is cut in half', () => {
    const [a, b] = comparedValues('👩‍🚀 one\n\ntwo', '👨‍🚀 one\ntwo\nthree');
    assert.equal(Array.from(a, part => part.text).join('').replace('↵', ''), '👩‍🚀 one\n\ntwo');
    assert.equal(Array.from(b, part => part.text).join(''), '👨‍🚀 one\ntwo\nthree');
    for (const { text } of [...a, ...b]) assert.equal(text.isWellFormed(), true);
});

test('long values stay fast and go without marks', () => {
    const lines = Array.from({ length: 400 }, (_, at) => `line ${at}`);
    const begun = performance.now();
    comparedValues(lines.join('\n'), lines.map(line => line + '!').join('\n'));
    assert.ok(performance.now() - begun < 500);
    same(shown('a'.repeat(30000), 'b'.repeat(30000)).map(text => text.includes('«')), [false, false]);
});

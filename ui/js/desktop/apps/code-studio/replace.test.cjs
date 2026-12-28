// Unit tests for the pure project replace helpers in ui/js/desktop/apps/code-studio/replace.js.
// The helpers run in a VM together with findPattern from find-model.js, which they share in the bundle.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

function sourceBetween(source, start, end, label) {
    const first = source.indexOf(start);
    assert.notEqual(first, -1, `${label}: missing start marker`);
    const last = source.indexOf(end, first + start.length);
    assert.notEqual(last, -1, `${label}: missing end marker`);
    return source.slice(first, last);
}

const findSource = readFileSync(join(__dirname, 'find-model.js'), 'utf8');
const replaceSource = readFileSync(join(__dirname, 'replace.js'), 'utf8');
const harness = [
    readFileSync(join(__dirname, 'search-model.js'), 'utf8'),
    sourceBetween(findSource, '    const FIND_LIMIT = 100000;', '    // Index of the first match', 'find-model.js search pattern'),
    sourceBetween(replaceSource, '    // --- Project replace: pure helpers.', '    // --- End of the pure project replace helpers. ---', 'replace.js pure helpers'),
    sourceBetween(readFileSync(join(__dirname, 'search-results.js'), 'utf8'), '    function searchHits(', '    // Everything the list shows', 'search-results.js hit count'),
    'window.__replace = { searchHits, buildReplaceRegExp, expandReplaceTemplate, replaceLineSegments, replaceMatchPreview, sameSearchLine, planFileReplace, invertReplace, bufferSearchResults };'
].join('\n');
const context = { window: {}, state: {} };
vm.runInNewContext(harness, context, { filename: 'code-studio-replace-helpers.js' });
const r = context.window.__replace;
const plain = value => JSON.parse(JSON.stringify(value));
const job = (query, options, replacement) => ({ regex: r.buildReplaceRegExp(query, options), replacement, regexMode: !!(options && options.regex) });
const apply = (line, query, options, replacement) => r.planFileReplace(line, [{ line: 1, preview: line }], job(query, options, replacement)).content;

test('whole words exclude partial words but keep incomplete and grep-only results visible', () => {
    context.state.searchOptions = { whole: true };
    context.state.searchQuery = 'se';
    assert.equal(r.searchHits({ preview: 'se käse' }), 1);
    assert.equal(r.searchHits({ preview: 'käse' }), 0);
    assert.equal(r.searchHits({ preview: 'käse', preview_truncated: true }), 1);
    context.state.searchOptions.regex = true;
    assert.equal(r.searchHits({ preview: 'käse' }), 0);
    context.state.searchQuery = '[[:alpha:]]+';
    assert.equal(r.searchHits({ preview: 'abc' }), 1);
});

// Building the RegExp: empty and broken patterns give null, the case switch decides the i flag.
assert.equal(r.buildReplaceRegExp('', {}), null);
assert.equal(r.buildReplaceRegExp('(', { regex: true }), null);
assert.notEqual(r.buildReplaceRegExp('(', {}), null, 'a literal ( is escaped, not compiled');
assert.equal(r.buildReplaceRegExp('a', { case: true }).flags, 'gmu');
assert.equal(r.buildReplaceRegExp('a', {}).flags, 'gimu');

// Literal text: special characters are escaped; the default search ignores case.
assert.equal(apply('a.b axb A.B', 'a.b', {}, 'X'), 'X axb X');
assert.equal(apply('v = (x+1)*[y]$ + 2', '(x+1)*[y]$', {}, 'W'), 'v = W + 2');
assert.equal(apply('end {z}|\\q', '{z}|\\q', {}, 'ok'), 'end ok');
// Outside regex mode the replacement is literal text: $1 and $& stay as typed.
assert.equal(apply('cost: price', 'price', {}, '$1 $& $$'), 'cost: $1 $& $$');

// Match case.
assert.equal(apply('Foo foo FOO', 'Foo', { case: true }, 'Bar'), 'Bar foo FOO');
assert.equal(apply('Foo foo FOO', 'Foo', {}, 'Bar'), 'Bar Bar Bar');

// Whole word uses \b, for literal text and for a regex (wrapped in a group, so alternatives stay inside).
assert.equal(apply('cat concat cat_x cat.', 'cat', { whole: true }, 'dog'), 'dog concat cat_x dog.');
assert.equal(apply('car cart scar cat', 'ca[rt]', { regex: true, whole: true }, 'X'), 'X cart scar X');
assert.equal(r.bufferSearchResults('a', 'käse', r.buildReplaceRegExp('se', { whole: true })).length, 0);
assert.equal(apply('😀 se käse', '(?=.)|$', { regex: true, whole: true }, 'X'), '😀 se käse');
assert.equal(apply('se käse', 's[e]', { regex: true, whole: true }, 'X'), 'X käse');
assert.equal(apply('se käse', 'se', { whole: true }, 'X'), 'X käse', 'project replacement matches only the standalone Unicode word');
assert.equal(apply('käse se', 'se', { whole: true }, 'X'), 'käse X', 'a Unicode word before the query is not an ASCII word boundary');

// Regex mode with $1-style groups.
assert.equal(apply('me@host and you@there', '(\\w+)@(\\w+)', { regex: true }, '$2 at $1'), 'host at me and there at you');
// Every replacement template behaves exactly like String.prototype.replace.
for (const template of ['$1', '$2', '$&', '$$', '$`', "$'", '$0', '$00', '$01', '$10', '$9', '$<word>', '$<nope>', '$<', 'end$', '[$1|$2]']) {
    for (const line of ['abcabd', 'xbx', 'no match here']) {
        const source = '(?<word>b)(c)?';
        assert.equal(apply(line, source, { regex: true }, template), line.replace(new RegExp(source, 'gi'), template), `template ${template} on ${line}`);
    }
}
assert.equal(apply('ab', '(b)', { regex: true }, '$<x>'), 'ab'.replace(/(b)/gi, '$<x>'), '$<name> without named groups stays literal');

// Several matches on one line; the preview of one occurrence leaves the others plain.
const multi = r.replaceLineSegments('foo bar foo baz foo', job('foo', {}, 'qux'));
assert.equal(multi.filter(segment => segment.match).length, 3);
assert.equal(apply('foo bar foo baz foo', 'foo', {}, 'qux'), 'qux bar qux baz qux');
assert.deepEqual(plain(r.replaceMatchPreview(multi, 1)), { before: 'foo bar ', old: 'foo', next: 'qux', after: ' baz foo' });
assert.deepEqual(plain(r.replaceMatchPreview(r.replaceLineSegments('        indented foo', job('foo', {}, 'x')), 0)), { before: 'indented ', old: 'foo', next: 'x', after: '' });

// Empty replacement deletes the matches.
assert.equal(apply('foo bar foo', 'foo', {}, ''), ' bar ');
assert.equal(apply('a1b22c', '\\d+', { regex: true }, ''), 'abc');
// Zero-length matches are skipped.
assert.equal(apply('abc', 'x*', { regex: true }, '-'), 'abc');
assert.equal(apply('baaa', 'a*', { regex: true }, '-'), 'b-');

// Stale check: only line endings may differ.
assert.equal(r.sameSearchLine('\tvalue\r', 'value'), false);
assert.equal(r.sameSearchLine('value\r', 'value'), true);
assert.equal(r.sameSearchLine('value 2', 'value'), false);

// Whole-file plans: one exact occurrence, every occurrence, CRLF kept, stale and no-match files.
const crlf = 'one foo\r\ntwo foo foo\r\nthree\r\n';
const fooJob = job('foo', {}, 'X');
const single = r.planFileReplace(crlf, [{ line: 2, preview: 'two foo foo', occurrence: 1 }], fooJob);
assert.equal(single.status, 'ok');
assert.equal(single.count, 1);
assert.equal(single.content, 'one foo\r\ntwo foo X\r\nthree\r\n', 'only the second occurrence of line 2 changes');
assert.deepEqual(plain(single.changes), [{ from: 17, to: 20, insert: 'X' }]);
const whole = r.planFileReplace(crlf, [{ line: 1, preview: 'one foo', occurrence: null }, { line: 2, preview: 'two foo foo', occurrence: null }], fooJob);
assert.equal(whole.content, 'one X\r\ntwo X X\r\nthree\r\n');
assert.equal(whole.count, 3);
// Undo: the inverse changes lead back, also where the new text has another length.
const undone = r.invertReplace(crlf, whole.changes).reduceRight((text, change) => text.slice(0, change.from) + change.insert + text.slice(change.to), whole.content);
assert.equal(undone, crlf);
assert.equal(r.planFileReplace(crlf, [{ line: 2, preview: 'two foo', occurrence: 0 }], fooJob).status, 'stale', 'changed line text');
assert.equal(r.planFileReplace(crlf, [{ line: 9, preview: 'two foo foo', occurrence: 0 }], fooJob).status, 'stale', 'line beyond the end');
assert.equal(r.planFileReplace(crlf, [{ line: 2, preview: 'two foo foo', occurrence: 5 }], fooJob).status, 'stale', 'occurrence gone');
assert.equal(r.planFileReplace(crlf, [{ line: 3, preview: 'three', occurrence: null }], fooJob).status, 'nomatch');
const swap = r.planFileReplace('let a = b;\n', [{ line: 1, preview: 'let a = b;', occurrence: null }], job('(\\w) = (\\w)', { regex: true }, '$2 = $1'));
assert.equal(swap.content, 'let b = a;\n');

// Buffer results: line numbers of the buffer, CR stripped from the preview.
assert.deepEqual(plain(r.bufferSearchResults('/workspace/a.txt', '// local\nkeep foo here\r\nno\n', r.buildReplaceRegExp('foo', {}))), [{ path: '/workspace/a.txt', line: 2, preview: 'keep foo here' }]);
assert.deepEqual(plain(r.bufferSearchResults('/workspace/a.txt', 'se käse\n', r.buildReplaceRegExp('se', { whole: true }))), [{ path: '/workspace/a.txt', line: 1, preview: 'se käse' }]);

test('project replace keeps the preview authoritative at both cutoffs', () => {
    for (const n of [1999, 2000, 2001]) {
        const rows = r.bufferSearchResults('a', 'foo\n'.repeat(n), fooJob.regex, 2001);
        assert.equal(rows.length, n);
    }
    for (const n of [4999, 5000, 5001]) {
        const line = 'foo'.repeat(n);
        const rows = r.bufferSearchResults('a', line, fooJob.regex);
        const plan = r.planFileReplace(line, rows, fooJob);
        assert.equal(r.planFileReplace(line, [{ line: 1, preview: line.slice(0, 200), preview_truncated: true }], fooJob).status, 'stale');
        assert.equal(plan.status, n <= 5000 ? 'ok' : 'stale');
        assert.equal(plan.content, n <= 5000 ? 'X'.repeat(n) : line);
        assert.equal(r.planFileReplace(line, [{ line: 1, preview: line, occurrence: 0 }], fooJob).count, 1);
    }
    const plan = r.planFileReplace('    note text', [{ line: 1, preview: 'note text', occurrence: 0 }], job(' ', {}, '-'));
    assert.equal(plan.status, 'stale');
    assert.equal(plan.content, '    note text');
});

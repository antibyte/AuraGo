const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const page = {};
['hidden-signs.js', 'review-model.js'].forEach(name => vm.runInThisContext(`(function (module, window) {${fs.readFileSync(path.join(__dirname, name), 'utf8')}\n})`)({ exports: {} }, page));
const { readFindings, cleaned, relocate, groupFindings, baseBranches, comparePage, startOfLine, LINE_TEXT } = page.CodeStudioReviewModel;

const doc = text => { const lines = text.split('\n'); return { lines: lines.length, textOf: line => lines[line - 1] }; };
const finding = (more = {}) => ({ line: 3, lineText: 'c', savedText: null, where: 'here', ...more });

test('an answer becomes findings at paths of the workspace, as plain text', () => {
    const [first, second, ...others] = readFindings([
        { path: 'store.go', line: 45, severity: 'high', title: ' Zeit \n ohne UTC ', detail: 'Zeile 1\r\nZeile 2', line_text: '\tnow()\r' },
        { path: 'a.go', line: 2, severity: 'urgent', title: '', detail: 'Nur\nText' },
        { path: '', line: 1, title: 'nirgends' }, { path: 'b.go', line: 0, title: 'keine Zeile' }, { path: 'c.go', line: 1, title: ' ', detail: '' }, null
    ], name => '/workspace/' + name);
    assert.deepEqual(first, { id: 'f1', path: '/workspace/store.go', line: 45, severity: 'high', title: 'Zeit ohne UTC', detail: 'Zeile 1\nZeile 2', lineText: '\tnow()', savedText: null, where: 'here', hidden: false });
    assert.equal(second.severity, 'low');
    assert.equal(second.title, 'Nur');
    assert.deepEqual(others, []);
    assert.deepEqual(readFindings('<script>'), []);
    const outside = ['../../etc/passwd', 'docs/../../x', '/etc/passwd', 'C:\\Windows\\win.ini', '..\\x'];
    assert.deepEqual(readFindings([...outside, 'docs/..x', 'a:b'].map(path => ({ path, line: 1, title: 'x' }))).map(({ path }) => path), ['docs/..x', 'a:b']);
    // Text that would run backwards on the screen shows itself as it is, with a point for each sign that nobody sees.
    const [odd] = readFindings([{ path: 'a', line: 1, title: 'a\u202egnp.exe\u0007', detail: 'one\u200b\r\ntwo' }]);
    assert.deepEqual([odd.title, odd.detail], ['a\u2022gnp.exe\u2022', 'one\u2022\ntwo']);
});

test('what goes into a field has no hidden signs, and their number is known', () => {
    assert.deepEqual(cleaned('fix: now\r\n\r\nbody '), { text: 'fix: now\n\nbody', hidden: 0 });
    assert.deepEqual(cleaned('fix\u200b: n\u202eow\n\u2066x'), { text: 'fix: now\nx', hidden: 3 });
    assert.deepEqual(cleaned(undefined), { text: '', hidden: 0 });
});

test('a line stays where it is, or is found again near it', () => {
    assert.deepEqual(relocate(finding(), doc('a\nb\nc\nd')), { line: 3, where: 'here' });
    assert.deepEqual(relocate(finding(), doc('new\nnew\na\nb\nc\nd')), { line: 5, where: 'here' });
    assert.deepEqual(relocate(finding(), doc('c\nd')), { line: 1, where: 'here' });
    // Exactly one: with two of them nobody knows which one was meant.
    assert.deepEqual(relocate(finding(), doc('c\na\nb\nd\nc')), { line: 3, where: 'lost' });
    // At its own line it counts, however many equal ones there are.
    assert.deepEqual(relocate(finding(), doc('c\nc\nc')), { line: 3, where: 'here' });
    assert.equal(relocate(finding(), doc('a\nb\nx\nd')).where, 'lost');
    const far = Array.from({ length: 80 }, (_, index) => 'l' + index);
    assert.equal(relocate(finding(), doc([...far.slice(0, 52), 'c'].join('\n'))).line, 53);
    assert.equal(relocate(finding(), doc([...far.slice(0, 53), 'c'].join('\n'))).where, 'lost');
});

test('what was saved after an edit is looked for first', () => {
    const edited = finding({ savedText: 'C!', where: 'edited' });
    assert.deepEqual(relocate(edited, doc('a\na\nb\nC!')), { line: 4, where: 'edited' });
    // The edit was taken back while the file was closed.
    assert.deepEqual(relocate(edited, doc('a\nb\nc')), { line: 3, where: 'here' });
    assert.equal(relocate(edited, doc('a\nb')).where, 'lost');
});

test('a line without a known text is taken at its word, a long one is compared as far as it is known', () => {
    assert.deepEqual(relocate(finding({ lineText: '' }), doc('a\nb\nx')), { line: 3, where: 'here' });
    assert.equal(relocate(finding({ lineText: '' }), doc('a\nb')).where, 'lost');
    const long = '\u{1f600}'.repeat(LINE_TEXT + 40);
    assert.equal(Array.from(startOfLine(long)).length, LINE_TEXT);
    assert.equal(relocate(finding({ line: 1, lineText: startOfLine(long) }), doc(long)).where, 'here');
});

test('files with the worst findings come first, and hidden ones not at all', () => {
    const list = readFindings([
        { path: 'b.go', line: 9, severity: 'medium', title: 'b9' }, { path: 'a.go', line: 5, severity: 'low', title: 'a5' }, { path: 'c.go', line: 1, severity: 'low', title: 'c1' },
        { path: 'b.go', line: 2, severity: 'low', title: 'b2' }, { path: 'a.go', line: 1, severity: 'low', title: 'a1' }, { path: 'b.go', line: 1, severity: 'high', title: 'gone' }
    ]);
    list[2].hidden = true;
    list[5].where = 'gone';
    const groups = groupFindings(list);
    assert.deepEqual(groups.map(group => [group.path, group.worst, group.findings.map(item => item.title)]), [['b.go', 'high', ['b2', 'b9', 'gone']], ['a.go', 'low', ['a1', 'a5']]]);
});

test('the branches to compare with', () => {
    assert.deepEqual(baseBranches(['feature', 'main', 'fix', '+ other', '(HEAD detached at 1)', 'remotes/origin/HEAD -> origin/main', 'remotes/origin/feature', 'remotes/origin/release/1'], 'feature'),
        ['main', 'fix', 'other', 'release/1']);
    assert.deepEqual(baseBranches(undefined, ''), []);
});

test('only a page of the web is opened, with the title where its host takes one', () => {
    const github = comparePage('https://github.com/a/b/compare/main...x?expand=1', 'github', 'Fix & <b>');
    assert.deepEqual(github, { url: 'https://github.com/a/b/compare/main...x?expand=1&title=Fix+%26+%3Cb%3E', host: 'github.com' });
    assert.equal(new URL(comparePage('https://git.example.org/a/-/merge_requests/new?x=1', 'gitlab', 'T').url).searchParams.get('merge_request[title]'), 'T');
    assert.equal(comparePage('http://10.0.0.5:3000/a/compare/main...x', '', 'T').url, 'http://10.0.0.5:3000/a/compare/main...x');
    for (const link of ['javascript:alert(1)', 'data:text/html,<script>', 'file:///etc/passwd', '//github.com', 'https://me:secret@github.com/a', '', undefined, 'x y']) assert.equal(comparePage(link, 'github', 'T'), null, String(link));
});

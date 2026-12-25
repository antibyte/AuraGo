const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const load = name => {
    const mod = { exports: {} };
    vm.runInNewContext(fs.readFileSync(path.join(__dirname, name), 'utf8'), { module: mod, window: {}, TextEncoder, TextDecoder });
    return mod.exports;
};
const M = load('aura-context-model.js');
const S = load('sensitive-model.js');
const json = value => JSON.parse(JSON.stringify(value));
const hides = (file, text) => (!!file && S.isSensitivePath(file)) || S.hasPrivateKey(text);
const file = (name, text = '') => ({ kind: 'file', path: '/workspace/' + name, text });
const KEY = '-----BEGIN OPENSSH ' + 'PRIVATE KEY-----\nabc\n-----END OPENSSH ' + 'PRIVATE KEY-----';

test('a text is cut at a line, and never inside of a letter', () => {
    assert.equal(M.firstBytes('ab\ncd\nef', 7), 'ab\ncd\n');
    assert.equal(M.lastBytes('ab\ncd\nef', 7), 'cd\nef');
    for (let max = 1; max < 9; max += 1) {
        for (const cut of [M.firstBytes('äöüß', max), M.lastBytes('äöüß', max)]) assert.ok(!cut.includes('\ufffd') && M.byteLength(cut) <= max, `${cut} at ${max}`);
    }
    assert.equal(M.lastLines('a\nb\nc\n\n', 2), 'b\nc');
});

test('a message holds 64 KiB, and each thing says what of it goes along', () => {
    const items = [file('a.go', 'x\n'.repeat(15000)), { kind: 'output', label: 'Terminal', text: 'alt\n'.repeat(10000) + 'neu' }, file('b.go', 'y'.repeat(5000)), { kind: 'range', path: '/workspace/c.go', from: 3, to: 9, text: '' }, { kind: 'diff', text: 'z'.repeat(5000) }];
    const parts = M.prepare(items, hides);
    assert.deepEqual(json(parts.map(part => part.state)), ['', 'cut', 'name', '', 'out']);
    assert.ok(parts[1].sent.text.endsWith('neu') && parts[1].sent.text.startsWith('alt\n'));
    assert.deepEqual(json(parts[2].sent), { kind: 'file', path: '/workspace/b.go' });
    assert.deepEqual(json(parts[3].sent), { kind: 'range', path: '/workspace/c.go', from: 3, to: 9 });
    assert.equal(parts[4].sent, null);
    assert.ok(parts.reduce((sum, part) => sum + part.bytes, 0) <= M.ROOM.text);
    const many = M.prepare(Array.from({ length: 22 }, (_, index) => file(`${index}.go`)), hides);
    assert.deepEqual(json(many.slice(19).map(part => part.state)), ['', 'out', 'out']);
});

test('credentials stay on the page: no text, only the name', () => {
    const items = [file('.env', 'TOKEN=abc'), file('notes.md', KEY), { kind: 'output', label: 'Terminal', text: KEY }, { kind: 'output', label: KEY, text: 'ok' }, { ...file('x.txt', 'ok'), secret: true }];
    const parts = M.prepare(items, hides);
    assert.deepEqual(json(parts.map(part => part.state)), ['secret', 'secret', 'secret', '', 'secret']);
    const out = JSON.stringify(parts.map(part => part.sent));
    assert.ok(!out.includes('abc') && !out.includes('PRIVATE') && !out.includes('TOKEN'), out);
    assert.deepEqual(json(parts[0].sent), { kind: 'file', path: '/workspace/.env' });
});

test('a path that is not in the workspace goes along as a name', () => {
    for (const place of ['/etc/passwd', '/workspace/../etc/passwd', 'a.go']) {
        const [part] = M.prepare([{ kind: 'file', path: place }], hides);
        assert.deepEqual([part.sent.path, part.sent.label], [undefined, place]);
    }
    assert.equal(M.prepare([{ kind: 'symbol', path: '/workspace/a.go', label: '  ' + 'ü'.repeat(300) }], hides)[0].sent.label.length, 200);
});

test('a patch goes along without the files that hold credentials', () => {
    const part = (name, ...lines) => `diff --git a/${name} b/${name}\n--- a/${name}\n+++ b/${name}\n@@ -1,2 +1,2 @@\n${lines.join('\n')}\n`;
    const good = part('a.go', ' x', '-y', '+z');
    const { text, left } = M.cleanDiff(good + part('.env', '+TOKEN=abc') + part('key.txt', ...KEY.split('\n').map(line => '+' + line)) + part('b c.go', '+1'), hides);
    assert.equal(text, good + part('b c.go', '+1'));
    assert.deepEqual(json(left), ['.env', 'key.txt']);
    const renamed = 'diff --git a/config/.env b/config/env.txt\nsimilarity index 100%\nrename from config/.env\nrename to config/env.txt\n';
    assert.equal(M.cleanDiff(renamed, hides).text, '');
    assert.equal(M.cleanDiff(part('old.pem', '-x').replace('+++ b/old.pem', '+++ /dev/null'), hides).text, '');
    assert.deepEqual(json(M.cleanDiff('', hides)), { text: '', left: [] });
    assert.deepEqual(json(M.cleanDiff('diff --git "a/x b" "b/config/.env"\t\r\n', hides).left), ['config/.env']);
});

test('a patch with a line of a million signs is read as quickly as another', () => {
    const start = performance.now();
    for (const name of ['\t'.repeat(1e6) + 'x', 'a '.repeat(5e5), '\t'.repeat(1e6)]) M.cleanDiff(`diff --git a/x b/x\n+++ ${name}\n@@ -1 +1 @@\n+${name}\n`, () => false);
    M.fitCode('a', ('a' + ' '.repeat(1000)).repeat(1000), true);
    M.fitCode('a', '\n'.repeat(1e6) + 'x', true);
    assert.ok(performance.now() - start < 2000);
});

test('problems read as a compiler prints them', () => {
    const problem = { file: '/workspace/a/b.go', line: 4, column: 2, severity: 'error', message: ' undefined: x ', source: 'vet' };
    assert.equal(M.problemText([problem]), 'a/b.go:4:2: error: undefined: x [vet]');
    assert.match(M.problemText(Array(45).fill(problem)), /\(5 more\)$/);
});

test('an "@" opens the list where a word begins', () => {
    const at = text => json(M.mentionAt(text, text.length));
    assert.deepEqual(at('Sieh @sto'), { from: 5, query: 'sto' });
    assert.deepEqual(at('@'), { from: 0, query: '' });
    assert.deepEqual(at('(@a/b'), { from: 1, query: 'a/b' });
    for (const text of ['mail an a@b', 'Sieh @sto ', 'ohne']) assert.equal(M.mentionAt(text, text.length), null, text);
    assert.deepEqual(json(M.mentionAt('@abc def', 2)), { from: 0, query: 'a' });
});

test('a name belongs to the message for as long as it stands there', () => {
    for (const text of ['@store.go', 'Sieh @store.go.', '(@store.go)', '@store.gohtml @store.go!']) assert.ok(M.hasMention(text, '@store.go'), text);
    for (const text of ['@store.gohtml', '@store.go.bak', 'a@store.go', '@store.go/x', '']) assert.ok(!M.hasMention(text, '@store.go'), text);
    assert.equal(M.mentionName('store.go', 'internal/store.go', ['@store.go']), '@internal/store.go');
});

test('code takes a place only when there is exactly one', () => {
    assert.deepEqual(json(M.onlyPlace('a b c', 'b')), { from: 2, to: 3 });
    for (const [text, part] of [['a b b', 'b'], ['aaa', 'aa'], ['abc', 'x'], ['abc', ' '], ['abc', '']]) assert.equal(M.onlyPlace(text, part), null, `${text}/${part}`);
});

test('code of an answer gets the indentation of what it replaces', () => {
    assert.equal(M.fitCode('if x {\n\ty()\n}', '\t\tif a {\n\t\t\tb()\n\t\t}\n', true), '\t\tif x {\n\t\t\ty()\n\t\t}\n');
    assert.equal(M.fitCode('\t\tif x {\n\t\t}', '\t\tif a {\n\t\t}', true), '\t\tif x {\n\t\t}');
    assert.equal(M.fitCode('x()\ny()', 'a()\n    b()', false), 'x()\n    y()');
    assert.equal(M.fitCode('eins\n\nzwei', '  a\n', true), '  eins\n\n  zwei\n');
    assert.equal(M.fitCode('x\n\n\n', 'a', true), 'x');
});

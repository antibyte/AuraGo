const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

// package.json has "type": "module": run the UMD source in a vm with a fake module, like lsp-protocol.test.cjs.
const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'document-model.js'), 'utf8'), { module: mod });
const M = mod.exports;
const json = value => JSON.parse(JSON.stringify(value));
const failed = (status, code, message) => Object.assign(new Error(message || ''), { status, code });

test('line ends survive the way from the disk into the editor and back', () => {
    for (const disk of ['', 'one line', 'a\nb\n', 'a\r\nb\r\n', '\r\n', 'a\r\n\r\nb', 'a\r\nb\nc\r\n', 'a\rb', 'a\r\r\nb', '\ufeffa\r\nb']) {
        const read = M.splitDiskText(disk);
        assert.equal(M.joinDiskText(read.text, read.eol), disk, JSON.stringify(disk));
    }
});

test('a file with one kind of line end has plain text in the editor, a mixed one keeps its marks', () => {
    assert.deepEqual(json(M.splitDiskText('a\r\nb\r\n')), { text: 'a\nb\n', eol: '\r\n', mixed: false });
    assert.deepEqual(json(M.splitDiskText('a\nb')), { text: 'a\nb', eol: '\n', mixed: false });
    assert.deepEqual(json(M.splitDiskText('a\r\nb\nc')), { text: 'a\r\nb\nc', eol: '\n', mixed: true });
    assert.equal(M.splitDiskText('a\rb').mixed, true);
    assert.deepEqual(json(M.splitDiskText(null)), { text: '', eol: '\n', mixed: false });
});

test('a new line in a file with CRLF is written as CRLF', () => {
    const read = M.splitDiskText('a\r\nb\r\n');
    assert.equal(M.joinDiskText(read.text + 'c\n', read.eol), 'a\r\nb\r\nc\r\n');
});

test('a plain text field takes the line end that the file has most often', () => {
    assert.equal(M.plainText('a\r\nb\r\nc\n').eol, '\r\n');
    assert.equal(M.plainText('a\nb\nc\r\n').eol, '\n');
    assert.equal(M.plainText('a\r\nb\rc').text, 'a\nb\nc');
});

test('read errors: what the server says about a file', () => {
    const cases = [
        [failed(400, undefined, "[Errno 2] No such file or directory: 'x.go'"), 'missing'],
        [failed(400, '', 'file is outside the workspace or unavailable'), 'missing'],
        [failed(404, 'file_not_found'), 'gone'],
        [failed(404), 'gone'],
        [failed(404, 'workspace_not_found'), 'access'],
        [failed(404, 'device_not_found'), 'access'],
        [failed(413, 'file_too_large'), 'too-large'],
        [failed(502, 'ssh_connection_lost'), 'connection'],
        [failed(503, 'workspace_unavailable'), 'connection'],
        [failed(503), 'connection'],
        [failed(504), 'connection'],
        [failed(502, 'something_else'), 'other'],
        [failed(502, 'ssh_auth_failed'), 'access'],
        [failed(403, 'code_studio_disabled'), 'locked'],
        [failed(403, 'desktop_readonly'), 'locked'],
        [failed(401), 'signed-out'],
        [failed(403), 'signed-out'],
        [failed(400, '', "[Errno 13] Permission denied: 'x'"), 'denied'],
        [failed(400, '', 'not a regular file'), 'no-file'],
        [failed(500), 'other'],
        [Object.assign(new Error('Failed to fetch'), { name: 'TypeError' }), 'offline'],
        [null, 'other']
    ];
    for (const [err, kind] of cases) assert.equal(M.readErrorKind(err), kind, `${err && err.status} ${err && err.code} ${err && err.message}`);
});

test('save errors: conflicts, a full disk and a missing folder have their own answers', () => {
    assert.equal(M.saveErrorKind(failed(409, 'file_changed')), 'file_changed');
    assert.equal(M.saveErrorKind(failed(409, 'file_unreadable')), 'file_unreadable');
    assert.equal(M.saveErrorKind(failed(409, 'file_exists')), 'file_exists');
    assert.equal(M.saveErrorKind(failed(400, '', '[Errno 28] No space left on device')), 'disk-full');
    assert.equal(M.saveErrorKind(failed(400, '', '[Errno 30] Read-only file system')), 'denied');
    assert.equal(M.saveErrorKind(failed(400, '', '[Errno 2] No such file or directory')), 'no-place');
    assert.equal(M.saveErrorKind(failed(503)), 'connection');
    assert.equal(M.saveErrorKind(failed(413, 'file_too_large')), 'too-large');
});

test('trying again is offered only where it can help', () => {
    for (const kind of ['connection', 'offline', 'signed-out', 'locked', 'access', 'denied', 'missing', 'other']) assert.equal(M.canRetry(kind), true, kind);
    for (const kind of ['too-large', 'binary', 'no-file']) assert.equal(M.canRetry(kind), false, kind);
});

test('a file counts as gone only when a listing says so', async () => {
    const listing = folders => async folder => {
        const entry = folders[folder];
        if (!entry) throw failed(400, '', '[Errno 2] No such file or directory');
        if (entry instanceof Error) throw entry;
        return { files: entry.map(name => ({ path: folder + '/' + name })) };
    };
    const gone = (file, folders) => M.fileIsGone(file, '/workspace', listing(folders));
    assert.equal(await gone('/workspace/a/x.go', { '/workspace/a': ['y.go'] }), true);
    assert.equal(await gone('/workspace/a/x.go', { '/workspace/a': ['x.go'] }), false);
    assert.equal(await gone('/workspace/x.go', { '/workspace': [] }), true);
    // The folders are gone too: the first one that can be listed decides.
    assert.equal(await gone('/workspace/a/b/x.go', { '/workspace': ['other'] }), true);
    assert.equal(await gone('/workspace/a/b/x.go', { '/workspace': ['a'], '/workspace/a': failed(503) }), null);
    // Nobody knows: nothing may be thrown away.
    assert.equal(await gone('/workspace/x.go', { '/workspace': failed(400) }), null);
    assert.equal(await gone('/workspace/a/x.go', { '/workspace/a': failed(502, 'ssh_connection_lost') }), null);
    assert.equal(await gone('/workspace/a/x.go', { '/workspace/a': failed(404, 'workspace_not_found') }), null);
    assert.equal(await M.fileIsGone('/workspace/x.go', '/workspace', async () => ({})), null);
    assert.equal(await gone('/elsewhere/x.go', {}), null);
});

test('the mark of a version ignores the fractions that only a listing knows', () => {
    const listed = { size: 10, modified: '2026-12-20T12:00:00.123456Z' };
    const read = { size: 10, modified: '2026-12-20T12:00:00Z' };
    assert.equal(M.fileStamp(listed), M.fileStamp(read));
    assert.notEqual(M.fileStamp(listed), M.fileStamp({ size: 11, modified: read.modified }));
    assert.equal(M.fileStamp(null), '');
    assert.equal(M.fileStamp({ size: 1 }), '');
});

test('texts are compared as strings or as documents', () => {
    const doc = value => ({ length: value.length, toString: () => value, eq: other => String(other) === value });
    assert.equal(M.sameText('a', 'a'), true);
    assert.equal(M.sameText(doc('a\nb'), 'a\nb'), true);
    assert.equal(M.sameText('a\nb', doc('a\nc')), false);
    assert.equal(M.sameText(doc('ab'), doc('ab')), true);
    assert.equal(M.sameText(null, ''), false);
    assert.equal(M.sameText(null, null), true);
});

test('long names are cut in the middle and keep their ending', () => {
    assert.equal(M.cutMiddle('store.go', 20), 'store.go');
    const cut = M.cutMiddle('a_really_long_file_name_for_the_repository_test.go', 24);
    assert.equal(Array.from(cut).length, 24);
    assert.ok(cut.startsWith('a_really'), cut);
    assert.ok(cut.endsWith('_test.go'), cut);
    assert.equal(Array.from(M.cutMiddle('\u{1F600}'.repeat(30), 10)).length, 10);
    assert.deepEqual(json(M.splitName('short.go', 12)), { head: 'short.go', tail: '' });
    const parts = M.splitName('a_really_long_file_name_test.go', 12);
    assert.equal(parts.head + parts.tail, 'a_really_long_file_name_test.go');
    assert.equal(parts.tail.length, 12);
});

test('the symbols around a line', () => {
    const symbols = [
        { name: 'Store', line: 3, level: 0 }, { name: 'Put', line: 5, level: 1 }, { name: 'Get', line: 12, level: 1 }, { name: 'main', line: 20, level: 0 }
    ];
    const names = line => json(M.symbolPath(symbols, line).map(symbol => symbol.name));
    assert.deepEqual(names(1), []);
    assert.deepEqual(names(4), ['Store']);
    assert.deepEqual(names(7), ['Store', 'Put']);
    assert.deepEqual(names(13), ['Store', 'Get']);
    assert.deepEqual(names(25), ['main']);
    assert.deepEqual(json(M.symbolPath(null, 3)), []);
});

test('how the lines of a file begin', () => {
    const indent = text => json(M.detectIndent(text));
    assert.deepEqual(indent('func a() {\n\tb()\n\tif c {\n\t\td()\n\t}\n}\n'), { tabs: true });
    assert.deepEqual(indent('a:\n  b:\n    c: 1\n  d: 2\n'), { tabs: false, size: 2 });
    assert.deepEqual(indent('/**\n * text\n * text\n */\nif (a) {\n    b();\n}\nif (c) {\n    d();\n}\n'), { tabs: false, size: 4 });
    assert.deepEqual(indent('call(a,\n     b)\nfor x in y:\n  if x:\n    z()\n  w()\n'), { tabs: false, size: 2 }, 'one line under a bracket decides nothing');
    assert.equal(indent('one\ntwo\n   \n'), null);
    assert.equal(indent(''), null);
});

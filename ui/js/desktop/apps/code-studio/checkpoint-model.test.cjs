// Run: node --test ui/js/desktop/apps/code-studio/checkpoint-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const mod = { exports: {} };
vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, 'checkpoint-model.js'), 'utf8')}\n})`)(mod);
const MODEL = mod.exports;

const file = (path, more = {}) => ({ path, kind: 'changed', restorable: true, restored: false, size_before: 10, size_after: 12, added: 2, deleted: 1, stale: false, ...more });
const checkpoint = (files, more = {}) => MODEL.readCheckpoint({ id: 'c1', state: 'sealed', created_at: '2026-12-25T10:00:00Z', sealed_at: '2026-12-25T10:01:00Z', files, folders: [], ...more });
const paths = rows => rows.map(row => row.path);

test('the card asks quickly at first and then every ten seconds', () => {
    assert.deepEqual([0, 1, 2, 3, 4, 50].map(MODEL.nextLook), [1000, 2000, 4000, 8000, 10000, 10000]);
});

test('what a checkpoint is about', () => {
    const state = (files, more) => MODEL.stateOf(checkpoint(files, more));
    assert.equal(MODEL.stateOf(null), 'waiting');
    assert.equal(state([file('/workspace/a')], { state: 'open' }), 'waiting');
    assert.equal(state([]), 'nothing');
    // A turn whose files nobody could list is no turn without changes: its checkpoint must not go away silently.
    ['commands', 'truncated', 'unlisted', 'interrupted'].forEach(name => assert.equal(state([], { [name]: true }), 'empty', name));
    assert.equal(state([file('/workspace/a', { restored: true }), file('/workspace/b')]), 'changed');
    assert.equal(state([file('/workspace/a', { restored: true })]), 'reset');
    assert.equal(state([file('/workspace/a')], { state: 'restored' }), 'reset');
    assert.equal(state([], { folders: [{ path: '/workspace/new', kind: 'created' }] }), 'changed');
    assert.equal(MODEL.readCheckpoint({ files: [] }), null);
});

test('a folder is only listed when no file tells about it', () => {
    const { folders } = checkpoint([file('/workspace/a/b/c.js', { kind: 'created' }), file('/workspace/x.js', { kind: 'moved', from: '/workspace/old/x.js' })],
        { folders: [{ path: '/workspace/a', kind: 'created' }, { path: '/workspace/a/b', kind: 'created' }, { path: '/workspace/old', kind: 'deleted' }, { path: '/workspace/empty', kind: 'created' }] });
    assert.deepEqual(folders, [{ path: '/workspace/empty', kind: 'created' }]);
});

test('the lines of files that were not counted are no zero', () => {
    const { files } = checkpoint([file('/workspace/a'), file('/workspace/b.png', { binary: true, added: null, deleted: null })]);
    assert.deepEqual(MODEL.totals(files), { added: 2, deleted: 1, known: 1 });
});

test('the notes', () => {
    assert.deepEqual(MODEL.notesOf(checkpoint([file('/workspace/a')], { truncated: true, interrupted: true, compared: false })), ['truncated', 'interrupted', 'uncompared']);
    assert.deepEqual(MODEL.notesOf(checkpoint([file('/workspace/a')], { truncated: true, unlisted: 7 })), ['unlisted'], 'the number says more');
    assert.deepEqual(MODEL.notesOf(checkpoint([file('/workspace/a', { restored: true })], { compared: false })), []);
});

test('what can be reset, and what nobody could bring back after it', () => {
    assert.ok(MODEL.canReset(checkpoint([file('/workspace/a')])));
    assert.ok(!MODEL.canReset(checkpoint([file('/workspace/a', { restorable: false })])));
    assert.ok(!MODEL.canReset(checkpoint([file('/workspace/a', { restored: true })])));
    const { files } = checkpoint([
        file('/workspace/a'), file('/workspace/logo.png', { kind: 'created', binary: true }), file('/workspace/.env', { sensitive: true }), file('/workspace/big.txt', { size_after: 2 << 20 }),
        file('/workspace/gone.png', { kind: 'deleted', binary: true }), file('/workspace/new.png', { kind: 'moved', from: '/workspace/old.png', binary: true }), file('/workspace/lost.bin', { binary: true, restorable: false })
    ]);
    assert.deepEqual(paths(files.filter(MODEL.leavesNoCopy)), ['/workspace/logo.png', '/workspace/.env', '/workspace/big.txt']);
});

test('a conflict finds its rows, also by an old place, a folder, or what others have put into a folder', () => {
    const { files } = checkpoint([
        file('/workspace/a.js'), file('/workspace/b.js'), file('/workspace/new/c.js', { kind: 'moved', from: '/workspace/old/c.js' }), file('/workspace/tool', { kind: 'deleted' }), file('/workspace/abc.js')
    ]);
    const conflict = (...conflicts) => MODEL.readConflict(files, conflicts, null);
    assert.deepEqual(paths(conflict('/workspace/a.js').changed), ['/workspace/a.js']);
    assert.deepEqual(paths(conflict('/workspace/old/c.js').changed), ['/workspace/new/c.js']);
    assert.deepEqual(paths(conflict('/workspace/old').changed), ['/workspace/new/c.js']);
    const blocked = conflict('/workspace/tool/mine.txt'); // Aura made a folder of the file, somebody put something in it
    assert.deepEqual([paths(blocked.changed), blocked.others], [['/workspace/tool'], ['/workspace/tool/mine.txt']]);
    assert.deepEqual(paths(blocked.safe), ['/workspace/a.js', '/workspace/b.js', '/workspace/new/c.js', '/workspace/abc.js']);
    assert.equal(conflict('/workspace/elsewhere').safe.length, 0, 'a conflict that no row explains counts for all, or the same request would be sent again');
});

test('nothing without a copy goes unless it was ticked, and nothing changed since goes without force', () => {
    const { files } = checkpoint([file('/workspace/a.js'), file('/workspace/logo.png', { kind: 'created', binary: true }), file('/workspace/mine.js'), file('/workspace/mine.png', { binary: true })]);
    const conflict = MODEL.readConflict(files, ['/workspace/mine.js', '/workspace/mine.png'], {
        count: 3, paths: ['/workspace/logo.png', '/workspace/mine.png'], reasons: { '/workspace/logo.png': 'binary', '/workspace/mine.png': 'binary' }
    });
    assert.deepEqual(conflict.lost.map(({ path, reason, changed }) => [path, reason, changed]), [['/workspace/logo.png', 'binary', false], ['/workspace/mine.png', 'binary', true]]);
    assert.equal(conflict.more, 1);
    const chosen = (force, ...ticked) => MODEL.chosenPaths(conflict, { force, ticked: new Set(ticked) });
    assert.deepEqual(chosen(false), ['/workspace/a.js']);
    assert.deepEqual(chosen(false, '/workspace/logo.png', '/workspace/mine.png'), ['/workspace/a.js', '/workspace/logo.png']);
    assert.deepEqual(chosen(true), ['/workspace/a.js', '/workspace/mine.js']);
    assert.deepEqual(chosen(true, '/workspace/mine.png'), ['/workspace/a.js', '/workspace/mine.js', '/workspace/mine.png']);
});

test('after a reset every row knows whether it is back or why not', () => {
    const before = checkpoint([file('/workspace/a', { stale: true }), file('/workspace/b'), file('/workspace/c')]);
    const first = MODEL.afterReset(before, { state: 'sealed', restored: ['/workspace/a'], failed: [{ path: '/workspace/b', code: 'ssh_connection_lost' }, { path: '/workspace/c', code: 'skipped' }] }, new Map());
    assert.deepEqual(first.checkpoint.files.map(({ restored, stale }) => [restored, stale]), [[true, false], [false, false], [false, false]]);
    assert.deepEqual(Array.from(first.failed), [['/workspace/b', 'ssh_connection_lost'], ['/workspace/c', 'skipped']]);
    assert.equal(MODEL.stateOf(first.checkpoint), 'changed');
    const second = MODEL.afterReset(first.checkpoint, { state: 'restored', restored: ['/workspace/b', '/workspace/c'], failed: [] }, first.failed);
    assert.equal(second.failed.size, 0);
    assert.equal(MODEL.stateOf(second.checkpoint), 'reset');
    assert.ok(MODEL.isLost('ssh_connection_lost') && MODEL.isLost('timeout') && !MODEL.isLost('skipped') && !MODEL.isLost('permission_denied'));
});

test('who shows the files is told which ones are gone now', () => {
    const all = checkpoint([
        file('/workspace/new.js', { kind: 'created' }), file('/workspace/b.js', { kind: 'moved', from: '/workspace/a.js' }), file('/workspace/old.js', { kind: 'deleted' }),
        // Two files that changed places
        file('/workspace/x', { kind: 'moved', from: '/workspace/y' }), file('/workspace/y', { kind: 'moved', from: '/workspace/x' })
    ]);
    const { paths: touched, gone } = MODEL.touchedBy(all, paths(all.files));
    assert.deepEqual(touched, ['/workspace/new.js', '/workspace/a.js', '/workspace/b.js', '/workspace/old.js', '/workspace/y', '/workspace/x']);
    assert.deepEqual(gone, ['/workspace/new.js', '/workspace/b.js']);
    assert.deepEqual(MODEL.touchedBy(all, ['/workspace/old.js']), { paths: ['/workspace/old.js'], gone: [] });
});

test('a file says its folder when its name could be another one', () => {
    const all = ['src/index.js', 'test/Index.js', '.github/workflows/ci.yml', 'ci.yml', 'a/b.js', '.env', '.git/hooks/pre-commit'];
    assert.deepEqual(all.map(path => MODEL.folderFor(path, all)), ['src', 'test', '.github/workflows', '', '', '', '.git/hooks']);
    assert.equal(MODEL.folderFor('a/.cache/x.js'), 'a/.cache');
    assert.equal(MODEL.folderFor('a/x.js'), '');
});

test('an answer that got lost is made up from what the checkpoint says now', () => {
    const rows = checkpoint([file('/workspace/a'), file('/workspace/b'), file('/workspace/c', { restorable: false })]).files;
    const now = (state, ...back) => checkpoint(rows.map(row => ({ ...row, restored: back.includes(row.path) })), { state });
    assert.equal(MODEL.answerFromLook(rows, now('sealed')), null);
    assert.deepEqual(MODEL.answerFromLook(rows, now('sealed', '/workspace/a')), { state: 'sealed', restored: ['/workspace/a'], failed: [{ path: '/workspace/b', code: 'timeout' }] });
    assert.deepEqual(MODEL.answerFromLook(rows, now('restored', '/workspace/a', '/workspace/b')), { state: 'restored', restored: ['/workspace/a', '/workspace/b'], failed: [] });
    assert.deepEqual(MODEL.answerFromLook([], now('restored')), { state: 'restored', restored: [], failed: [] }); // Only folders.
});

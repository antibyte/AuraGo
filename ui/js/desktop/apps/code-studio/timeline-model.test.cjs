const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'timeline-model.js'), 'utf8'), { module: mod });
const M = mod.exports;
const json = value => JSON.parse(JSON.stringify(value));
const T = Date.parse('2026-12-24T10:00:00Z');
const save = (minutes, kind = 'save', text = '') => ({ time: T + minutes * 60000, kind, text });

test('saves that follow each other fast are one row, a change by Aura is its own', () => {
    let saves = [];
    for (const next of [save(0), save(0.5), save(1), save(5), save(5.1, 'aura', 'Set Seen'), save(5.2)]) saves = M.addSave(saves, next);
    assert.deepEqual(json(saves.map(item => [item.kind, item.count || 1])), [['save', 3], ['save', 1], ['aura', 1], ['save', 1]]);
});

test('a file keeps its newest saves', () => {
    let saves = [];
    for (let index = 0; index < M.SAVES_KEPT + 5; index += 1) saves = M.addSave(saves, save(index * 2));
    assert.equal(saves.length, M.SAVES_KEPT);
    assert.equal(saves.at(-1).time, save((M.SAVES_KEPT + 4) * 2).time);
});

test('saves and commits are one list, the newest first', () => {
    const commits = [{ hash: 'b', date: '2026-12-24T09:00:00Z', subject: 'Second' }, { hash: 'a', date: '2026-12-20T09:00:00Z', subject: 'First' }];
    const rows = M.timelineRows([save(-90), save(0)], commits);
    assert.deepEqual(json(rows.map(row => row.kind + ' ' + row.text)), ['save ', 'commit Second', 'save ', 'commit First']);
    assert.equal(new Set(rows.map(row => row.key)).size, 4);
    assert.equal(rows[1].commit, commits[0]);
    assert.equal(M.timelineRows([], [{ hash: 'x', date: 'no date', subject: '' }])[0].time, 0);
});

test('the saves follow a file and a folder that got another name', () => {
    const moved = M.movedSaves(new Map([['/w/a/x', [1]], ['/w/ab', [2]]]), '/w/a', '/w/c');
    assert.deepEqual(json(Array.from(moved)), [['/w/c/x', [1]], ['/w/ab', [2]]]);
});

test('a task is one short line', () => {
    assert.equal(M.shortTask('\n  Set Seen on every Put.\nAnd test it.'), 'Set Seen on every Put.');
    assert.equal(Array.from(M.shortTask('ä'.repeat(100), 20)).length, 20);
    assert.equal(M.shortTask(null), '');
});

test('the versions of the server stand in the place of what this window has seen, with the task it knows', () => {
    const at = minutes => new Date(T + minutes * 60000).toISOString();
    const versions = [
        { id: 4, sha: 'd', source: 'restore', label: at(-90), created_at: at(10) }, { id: 3, sha: 'c', source: 'agent', label: '', created_at: at(5) },
        { id: 2, sha: 'b', source: 'save', label: '', created_at: at(0) }, { id: 1, sha: 'a', source: 'baseline', label: '', created_at: at(-60) }
    ];
    const commits = [{ hash: 'x', date: at(1), subject: 'Second' }];
    const rows = M.timelineRows([save(0), save(5.1, 'aura', 'Set Seen'), save(7)], commits, versions, 'b');
    assert.deepEqual(json(rows.map(row => [row.kind, row.text])), [['restore', at(-90)], ['aura', 'Set Seen'], ['commit', 'Second'], ['save', ''], ['baseline', '']]);
    assert.deepEqual(json(rows.filter(row => row.now).map(row => row.version.id)), [2]);
    assert.equal(new Set(rows.map(row => row.key)).size, rows.length);
    // A history without a version of this file has something to say too: there is none.
    assert.deepEqual(json(M.timelineRows([save(0)], [], [], '')), []);
    assert.equal(M.timelineRows([save(0)], [], null, '').length, 1);
    assert.equal(M.timelineRows([], [], [{ id: 9, source: 'of a later server', created_at: at(0) }], '')[0].kind, 'save');
});

test('a turn of Aura and the version she has left are one row that has both', () => {
    const at = minutes => new Date(T + minutes * 60000).toISOString();
    const versions = [
        { id: 5, sha: 'e', source: 'agent', label: '', created_at: at(30) }, { id: 4, sha: 'd', source: 'save', label: '', created_at: at(20) },
        { id: 3, sha: 'c', source: 'agent', label: '', created_at: at(6) }, { id: 2, sha: 'b', source: 'agent', label: '', created_at: at(5) }, { id: 1, sha: 'a', source: 'baseline', label: '', created_at: at(4.9) }
    ];
    const turn = { key: 'checkpoint/one', kind: 'aura', time: T + 6.01 * 60000, text: 'Set Seen', span: [T + 4 * 60000, T + 6.01 * 60000], open() {} };
    const rows = M.timelineRows([], [], versions, 'c', [turn]);
    assert.deepEqual(json(rows.map(row => [row.key, row.version ? row.version.id : 0])), [['version/5', 5], ['version/4', 4], ['checkpoint/one', 3], ['version/2', 2], ['version/1', 1]]);
    assert.equal(rows[2].open, turn.open);
    assert.equal(rows[2].now, true);
    assert.equal(rows[2].before.id, 2);
    // Without a history, what the window has seen is the same turn too. Outside of the span nothing belongs together.
    assert.deepEqual(json(M.timelineRows([save(5, 'aura', 'Set Seen')], [], null, '', [{ ...turn, text: '' }]).map(row => [row.key, row.text])), [['checkpoint/one', 'Set Seen']]);
    assert.equal(M.timelineRows([save(9, 'aura', 'Another task')], [], null, '', [turn]).length, 2);
});

test('only the newest version with the text of the file is the file', () => {
    const versions = ['a', 'b', 'a'].map((sha, index) => ({ id: 3 - index, sha, source: 'save', created_at: new Date(T - index * 60000).toISOString() }));
    assert.deepEqual(json(M.timelineRows([], [], versions, 'a').map(row => row.now)), [true, false, false]);
    assert.deepEqual(json(M.timelineRows([], [], versions, '').map(row => row.now)), [false, false, false]);
});

test('a click compares a version with the file, and the version that is the file with the one before it', () => {
    const versions = ['b', 'a'].map((sha, index) => ({ id: 2 - index, sha, source: 'save', created_at: new Date(T - index * 60000).toISOString() }));
    const [now, old] = M.timelineRows([], [], versions, 'b');
    assert.deepEqual(json(M.rowSides(old, false)), { left: { id: 1 }, right: { file: true } });
    assert.deepEqual(json(M.rowSides(now, false)), { left: { id: 1 }, right: { file: true } });
    assert.deepEqual(json(M.rowSides(now, true)), { left: { id: 2 }, right: { file: true } }, 'the text in the editor is another one by now');
    const [only] = M.timelineRows([], [], versions.slice(1), 'a');
    assert.deepEqual(json(M.rowSides(only, false)), { left: { id: 1 }, right: { file: true } }, 'nothing came before it');
});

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

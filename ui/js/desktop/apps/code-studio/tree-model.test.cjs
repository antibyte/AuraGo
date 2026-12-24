const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'tree-model.js'), 'utf8'), { module: mod, Intl });
const M = mod.exports;
const json = value => JSON.parse(JSON.stringify(value));

const W = '/workspace';
const file = at => ({ name: at.split('/').pop(), path: at, type: 'file' });
const dir = at => ({ name: at.split('/').pop(), path: at, type: 'directory' });
// A listing per folder, sorted as the tree keeps it.
const listings = folders => Object.fromEntries(Object.entries(folders).map(([at, entries]) => [at, M.sortEntries(entries)]));
// "internal/store" for a joined row, "+" and "-" for open and closed, dots for the depth.
const lines = rows => json(rows.map(row => '.'.repeat(row.depth) + (row.note ? `(${row.note})` : row.draft ? `[${row.draft}]` : row.parts.map(part => part.name).join('/') + (row.expanded === null ? '' : row.expanded ? ' +' : ' -'))));

const project = listings({
    [W]: [file(W + '/go.mod'), dir(W + '/cmd'), dir(W + '/internal'), dir(W + '/.git'), file(W + '/README.md')],
    [W + '/cmd']: [dir(W + '/cmd/orbit')],
    [W + '/cmd/orbit']: [file(W + '/cmd/orbit/main.go')],
    [W + '/internal']: [dir(W + '/internal/store'), dir(W + '/internal/api')],
    [W + '/internal/store']: [file(W + '/internal/store/store_test.go'), file(W + '/internal/store/store.go')]
});
const build = (expanded, more = {}) => M.buildRows({ root: W, listings: project, expanded: new Set(expanded.map(at => W + '/' + at)), ...more });

test('folders come first, a file stands before its test, numbers count and the data of Git is left out', () => {
    const names = ['store_test.go', 'store.go', 'a10.txt', 'a2.txt', '.env', 'B.txt'].map(name => file(W + '/' + name)).concat(dir(W + '/z'), dir(W + '/.git'));
    assert.deepEqual(json(M.sortEntries(names).map(entry => entry.name)), ['z', '.env', 'a2.txt', 'a10.txt', 'B.txt', 'store.go', 'store_test.go']);
});

test('the rows show the unfolded folders, and folders with one folder in them share a row', () => {
    assert.deepEqual(lines(build([])), ['cmd/orbit -', 'internal -', 'go.mod', 'README.md']);
    assert.deepEqual(lines(build(['internal', 'internal/store', 'cmd/orbit'])), ['cmd/orbit +', '.main.go', 'internal +', '.api -', '.store +', '..store.go', '..store_test.go', 'go.mod', 'README.md']);
    assert.deepEqual(lines(build(['internal', 'internal/api'])), ['cmd/orbit -', 'internal +', '.api +', '..(loading)', '.store -', 'go.mod', 'README.md']);
    const failed = build(['internal', 'internal/api'], { failed: new Map([[W + '/internal/api', 'permission denied']]) });
    assert.equal(failed.find(row => row.note === 'error').text, 'permission denied');
});

test('a chain that is still being looked into stays one name until its end is known', () => {
    assert.deepEqual(lines(build([], { looking: [W + '/cmd'] })).slice(0, 1), ['cmd -']);
});

test('the row for a new name stands where the new thing will stand, and ends a chain', () => {
    assert.deepEqual(lines(build(['internal', 'internal/store'], { draft: { folder: W + '/internal/store', type: 'file' } })).slice(4, 7), ['..[file]', '..store.go', '..store_test.go']);
    assert.deepEqual(lines(build([], { draft: { folder: W, type: 'directory' } }))[0], '[directory]');
    assert.deepEqual(lines(build([], { draft: { folder: W, type: 'file' } })), ['cmd/orbit -', 'internal -', '[file]', 'go.mod', 'README.md']);
    assert.deepEqual(lines(build(['cmd'], { draft: { folder: W + '/cmd', type: 'file' } })).slice(0, 3), ['cmd +', '.orbit -', '.[file]']);
});

test('only folders that seem to hold one folder are worth a look', () => {
    const rows = [dir(W + '/a'), dir(W + '/b'), dir(W + '/c')].map(entry => ({ path: entry.path, type: 'directory', expanded: false }));
    assert.deepEqual(json(M.likelyChains(rows, ['a/x/1', 'a/x/2', 'b/x/1', 'b/2', 'c/1'], W, 10)), [W + '/a']);
    assert.deepEqual(json(M.likelyChains(rows, ['a/x/1', 'b/x/1'], W, 1)), [W + '/a']);
});

test('the filter finds files and folders that were never opened, with the way to them', () => {
    const names = ['cmd/orbit/main.go', 'internal/store/store.go', 'internal/store/store_test.go', 'web/src/deep/store.ts', 'gone.go'];
    const find = (query, toggled = []) => M.filterRows({ root: W, workspaceRoot: W, listings: project, names, query, toggled: new Set(toggled.map(at => W + '/' + at)) });
    const found = find('store');
    // "web" is not in the listing of the workspace, so the list of all files is out of date there.
    assert.deepEqual(lines(found.rows), ['internal +', '.store +', '..store.go', '..store_test.go']);
    assert.deepEqual([found.files, found.folders, found.more], [2, 1, false]);
    assert.deepEqual(json(found.rows[2].parts[0].hit), [0, 5]);
    assert.deepEqual(lines(find('orbit').rows), ['cmd/orbit -']);
    assert.deepEqual(lines(find('orbit', ['cmd/orbit']).rows), ['cmd/orbit +', '.main.go']);
    assert.deepEqual(lines(find('store', ['internal/store']).rows), ['internal +', '.store -']);
    assert.deepEqual(lines(find('store/sto').rows), ['internal +', '.store +', '..store.go', '..store_test.go']);
    assert.deepEqual(json(find('store/sto').rows[2].parts[0].hit), [0, 3]);
    assert.deepEqual(find('nothing').rows.length, 0);
});

test('the filter stops at its limit and says so', () => {
    const names = Array.from({ length: 30 }, (_, index) => `f${index}.txt`);
    const found = M.filterRows({ root: W, workspaceRoot: W, listings: {}, names, query: 'f', toggled: new Set(), limit: 10 });
    assert.equal(found.files, 10);
    assert.equal(found.more, true);
    assert.equal(found.rows.at(-1).note, 'more');
});

test('a folder shows what has changed in it, and a conflict wins', () => {
    const states = M.folderStates(new Map([
        [W + '/a/new.txt', { code: 'U', kind: 'untracked' }], [W + '/a/two.txt', { code: 'U', kind: 'untracked' }],
        [W + '/b/x.txt', { code: 'M', kind: 'modified' }], [W + '/b/y.txt', { code: 'U', kind: 'untracked' }],
        [W + '/c/d/z.txt', { code: '!', kind: 'conflict' }], [W + '/c/w.txt', { code: 'M', kind: 'modified' }]
    ]));
    const of = at => json(states.get(W + at));
    assert.deepEqual(of('/a'), { code: 'U', kind: 'untracked', count: 2 });
    assert.deepEqual(of('/b'), { code: 'M', kind: 'modified', count: 2 });
    assert.deepEqual(of('/c'), { code: '!', kind: 'conflict', count: 2 });
    assert.equal(states.get(W).count, 6);
});

test('a path is found in a shared row, and the guide belongs to the folder of the open file', () => {
    const rows = build(['internal', 'internal/store', 'cmd/orbit']);
    assert.equal(M.rowOfPath(rows, W + '/cmd'), rows[0]);
    assert.equal(M.rowOfPath(rows, W + '/cmd/orbit'), rows[0]);
    assert.equal(M.rowOfPath(rows, W + '/nowhere'), null);
    assert.deepEqual(json(M.activeGuide(rows, W + '/internal/store/store.go')), { folder: W + '/internal/store', level: 1 });
    assert.equal(M.activeGuide(rows, W + '/go.mod'), null);
    assert.equal(M.parentRow(rows, rows[5]), rows[4]);
    assert.equal(M.parentRow(rows, rows[0]), null);
});

test('five thousand files in one folder are rows in a moment', () => {
    const many = listings({ [W]: [dir(W + '/src')], [W + '/src']: Array.from({ length: 5000 }, (_, index) => file(`${W}/src/item-${index}.ts`)) });
    const start = process.hrtime.bigint();
    const rows = M.buildRows({ root: W, listings: many, expanded: new Set([W + '/src']) });
    assert.equal(rows.length, 5001);
    assert.ok(Number(process.hrtime.bigint() - start) / 1e6 < 500);
});

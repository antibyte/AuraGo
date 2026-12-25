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
    const chains = (folders, names) => {
        const finder = M.chainFinder(folders.map(name => W + '/' + name), W);
        names.forEach(finder.add);
        return json(finder.found());
    };
    assert.deepEqual(chains(['a', 'b', 'c'], ['a/x/1', 'a/x/2', 'b/x/1', 'b/2', 'c/1']), [W + '/a']);
    assert.deepEqual(chains(['a', 'b/x', 'd'], ['a/x/1', 'b/x/y/z/1', 'b/x/y/2', 'd/1']), [W + '/a', W + '/b/x']);
    assert.deepEqual(chains([], ['a/x/1']), []);
});

const finderOf = search => {
    const finder = M.nameFinder(search);
    finder.read();
    return finder;
};

test('the filter finds files and folders that were never opened, with the way to them', () => {
    const names = ['cmd/orbit/main.go', 'internal/store/store.go', 'internal/store/store_test.go', 'web/src/deep/store.ts', 'gone.go'];
    const find = (query, toggled = [], root = W) => M.filterRows({ root, listings: project, finder: finderOf({ names, root, workspaceRoot: W, query }), query, toggled: new Set(toggled.map(at => W + '/' + at)) });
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
    // In a folder that is shown alone, only the way below it counts.
    assert.deepEqual(lines(find('store', [], W + '/internal').rows), ['store +', '.store.go', '.store_test.go']);
    assert.deepEqual(lines(find('store_', [], W + '/internal/store').rows), ['store_test.go']);
    assert.deepEqual(find('store/sto', [], W + '/internal/store').rows.length, 0);
    assert.deepEqual(find('nal/store', [], W + '/internal').rows.length, 0);
});

test('a finder reads a list that grows, no name twice, and stops when its time is over', () => {
    const names = ['src/a.ts', 'src/deep/b.ts', 'docs/src.md'];
    let read = 0;
    const counted = new Proxy(names, { get: (list, key) => { if (/^\d+$/.test(String(key))) read += 1; return list[key]; } });
    const search = { names: counted, root: W, workspaceRoot: W, query: 'SRC' };
    const finder = M.nameFinder(search);
    assert.ok(!finder.atEnd());
    finder.read();
    assert.ok(finder.atEnd());
    assert.deepEqual(json(finder.items), [{ path: W + '/src', type: 'directory' }, { path: W + '/src/deep', type: 'directory' }, { path: W + '/docs/src.md', type: 'file', folder: W + '/docs' }]);
    names.push('lib/src/c.ts');
    assert.ok(!finder.atEnd());
    finder.read(5);
    assert.deepEqual(json(finder.items[3]), { path: W + '/lib/src', type: 'directory' });
    assert.equal(read, 4);
    assert.ok(finder.fits({ ...search }));
    for (const other of [{ names: names.slice() }, { root: W + '/src' }, { query: 'sr' }]) assert.ok(!finder.fits({ ...search, ...other }));

    const many = Array.from({ length: 50000 }, (_, index) => `x/file-${index}.ts`);
    const slices = M.nameFinder({ names: many, root: W, workspaceRoot: W, query: 'nothing' });
    slices.read(0);
    assert.ok(!slices.atEnd());
    slices.read();
    assert.ok(slices.atEnd());
    const enough = M.nameFinder({ names: many, root: W, workspaceRoot: W, query: 'file' });
    enough.read(60000);
    assert.ok(enough.items.length >= M.FILTER_LIMIT && enough.items.length < many.length, String(enough.items.length));
});

test('the filter finds the same as a plain look at every name', () => {
    let seed = 7;
    const any = list => list[(seed = (seed * 16807) % 2147483647) % list.length];
    const words = ['a', 'ab', 'store', 'Store', 'st', 'x.go', 'ä', 'test'];
    for (let round = 0; round < 60; round += 1) {
        const names = Array.from(new Set(Array.from({ length: 40 }, () => Array.from({ length: 1 + (seed % 4) }, () => any(words)).join('/') + any(['', '.go', '.md'])))).sort();
        const real = names.filter(name => !names.some(other => other.startsWith(name + '/')));
        const query = any(['a', 'st', 'store', 'a/', 'b/st', 'e/a', 'tore/x', 'ä', 'x.go', '.go/']);
        const found = M.filterRows({ root: W, listings: {}, finder: finderOf({ names: real, root: W, workspaceRoot: W, query }), query, toggled: new Set() });
        const plain = real.filter(name => {
            const start = name.lastIndexOf('/') + 1;
            const at = name.toLowerCase().lastIndexOf(query);
            return at >= 0 && at + query.length > start && (query.includes('/') || at >= start);
        });
        const folders = new Set(real.flatMap(name => name.split('/').slice(0, -1).map((part, index, parts) => parts.slice(0, index + 1).join('/'))));
        const inFolder = Array.from(folders).filter(name => {
            const start = name.lastIndexOf('/') + 1;
            const at = name.toLowerCase().lastIndexOf(query);
            return at >= 0 && at + query.length > start && (query.includes('/') || at >= start);
        });
        assert.deepEqual([found.files, found.folders], [plain.length, inFolder.length], JSON.stringify([query, real]));
    }
});

test('the filter stops at its limit and says so', () => {
    const names = Array.from({ length: 30 }, (_, index) => `f${index}.txt`);
    const found = M.filterRows({ root: W, listings: {}, finder: finderOf({ names, root: W, workspaceRoot: W, query: 'f' }), query: 'f', toggled: new Set(), limit: 10 });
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

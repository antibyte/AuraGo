const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const mod = { exports: {} };
const page = vm.createContext({ module: mod, window: {}, Promise });
['sensitive-model.js', 'undo-model.js'].forEach(name => vm.runInContext(fs.readFileSync(path.join(__dirname, name), 'utf8'), page));
const U = mod.exports;
const json = value => JSON.parse(JSON.stringify(value));

test('files the history refuses are known by their names', () => {
    for (const name of ['.env', 'prod.env', '.env.local', 'app/.git/config', 'home/.ssh/config', 'id_rsa.pub', 'server.pem', 'main.tfstate', 'db-secret.yaml', '.credentials', 'credentials.json']) {
        assert.equal(U.canComeBack({ path: name }), false, name);
    }
    for (const name of ['.env.example', 'secret_store.go', 'credentials.test.ts', 'main.go', 'README', 'environment.ts']) assert.equal(U.canComeBack({ path: name }), true, name);
    assert.equal(U.canComeBack({ path: 'logo.PNG' }), false);
    assert.equal(U.canComeBack({ path: 'a.txt', size: 2 ** 21 }), false);
    assert.equal(U.canComeBack({ path: 'a.txt', binary: true }), false);
});

test('the outlook says what a question has to name', () => {
    const outlook = (...items) => json(U.outlook(items));
    assert.deepEqual(outlook({ path: 'a.go' }), { comesBack: 'all', lost: [] });
    assert.deepEqual(outlook({ path: 'a.png' }), { comesBack: 'none', lost: [{ path: 'a.png' }] });
    assert.equal(outlook({ path: 'a.go' }, { path: '.env' }).comesBack, 'some');
    assert.equal(outlook({ path: 'src', folder: true }).comesBack, 'texts');
    assert.equal(U.outlook(Array.from({ length: 201 }, (_, i) => ({ path: 'f' + i }))).comesBack, 'some', 'more files than one request keeps');
});

test('answers in parts count as one, and an answer without the fields means nothing was kept', () => {
    const read = json(U.readKept({ kept: [{ path: '/workspace/a', id: 'v1', sha: 'x' }], not_kept: { count: 2, paths: ['/workspace/b'] } }, {}, null, { kept: [{ path: '/workspace/c', id: 'v2' }, { path: 'broken' }], not_kept: { count: 1, paths: [] } }));
    assert.deepEqual(read, { kept: [{ path: '/workspace/a', id: 'v1', sha: 'x' }, { path: '/workspace/c', id: 'v2', sha: '' }], lost: { count: 3, paths: ['/workspace/b'], reasons: {} } });
});

test('the reason that matters most is the one the user can do something about', () => {
    const main = (reasons, count = Object.keys(reasons).length) => json(U.mainReason({ count, paths: Object.keys(reasons), reasons }));
    assert.deepEqual(main({ '/a.png': 'binary', '/b': 'full', '/c': 'secret' }), { reason: 'full', path: '/b', all: false });
    assert.deepEqual(main({ '/a.png': 'binary', '/b.gif': 'binary' }), { reason: 'binary', path: '/a.png', all: true });
    assert.deepEqual(main({ '/a.png': 'binary' }, 30), { reason: 'binary', path: '/a.png', all: false }, 'the answer names twenty files at most');
    assert.deepEqual(main({ '/a': 'something new' }), { reason: '', path: '/a', all: false });
    assert.deepEqual(main({}, 2), { reason: '', path: '', all: false });
    const both = U.readKept({ not_kept: { count: 1, paths: ['/a'], reasons: { '/a': 'large' } } }, { not_kept: { count: 1, paths: ['/b'], reasons: { '/b': 'off' } } });
    assert.deepEqual(json(both.lost), { count: 2, paths: ['/a', '/b'], reasons: { '/a': 'large', '/b': 'off' } });
});

test('one file that cannot come back does not stop the others', async () => {
    let running = 0, most = 0;
    const kept = Array.from({ length: 12 }, (_, i) => ({ path: 'f' + i, id: 'v' + i, sha: '' }));
    const result = await U.bringBack(kept, async item => {
        most = Math.max(most, ++running);
        await new Promise(resolve => setTimeout(resolve, 2));
        running -= 1;
        if (item.path === 'f3') throw Object.assign(new Error('changed'), { code: 'history_file_changed' });
        if (item.path === 'f7') throw new Error('gone');
    });
    assert.equal(result.restored.length, 10);
    assert.deepEqual(json(result.changed.map(item => item.path)), ['f3']);
    assert.deepEqual(json(result.failed.map(item => item.path)), ['f7']);
    assert.ok(most <= 4, 'not all at once');
});

test('another workspace ends it, and what was not reached is named', async () => {
    const kept = Array.from({ length: 12 }, (_, i) => ({ path: 'f' + i, id: 'v' + i, sha: '' }));
    let sent = 0;
    const result = await U.bringBack(kept, async item => {
        if (sent === 5) throw Object.assign(new Error('elsewhere'), { code: 'workspace_changed' });
        sent += 1;
        await new Promise(resolve => setTimeout(resolve, 2));
        return item;
    });
    assert.equal(sent, 5);
    assert.equal(result.restored.length, 5);
    assert.deepEqual(json(result.failed), []);
    assert.deepEqual(json([...result.restored.map(item => item.path), ...result.left.map(item => item.path)]).sort(), kept.map(item => item.path).sort());
    assert.ok(result.left.every(item => item.id), 'the rest can go on later');
});

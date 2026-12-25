const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'file-move-model.js'), 'utf8'), { module: mod, TextEncoder });
const M = mod.exports;
const json = value => JSON.parse(JSON.stringify(value));
const file = at => ({ name: at.split('/').pop(), path: at, type: 'file' });
const dir = at => ({ name: at.split('/').pop(), path: at, type: 'directory' });

test('renaming selects the name without its ending', () => {
    const chosen = (name, folder) => name.slice(0, M.endingAt(name, folder));
    assert.equal(chosen('store.go'), 'store');
    assert.equal(chosen('store_test.go'), 'store_test');
    assert.equal(chosen('backup.tar.gz'), 'backup');
    assert.equal(chosen('types.d.ts'), 'types');
    assert.equal(chosen('.env'), '.env');
    assert.equal(chosen('Makefile'), 'Makefile');
    assert.equal(chosen('v1.2', true), 'v1.2');
});

test('a name says what is wrong with it', () => {
    const taken = name => name === 'store.go';
    assert.equal(M.checkName('cache.go', { taken }), '');
    assert.equal(M.checkName('sub/deep/cache.go', { taken }), '');
    assert.equal(M.checkName('  ', { taken }), 'empty');
    assert.equal(M.checkName('sub//cache.go', { taken }), 'empty');
    assert.equal(M.checkName('sub/', { taken }), 'empty');
    assert.equal(M.checkName('../cache.go', { taken }), 'dots');
    assert.equal(M.checkName('a\x5cb', { taken }), 'sign');
    assert.equal(M.checkName('a' + String.fromCharCode(10) + 'b', { taken }), 'sign');
    assert.equal(M.checkName('x'.repeat(255), { taken }), '');
    assert.equal(M.checkName('ü'.repeat(128), { taken }), 'long');
    assert.equal(M.checkName('store.go', { taken }), 'exists');
    assert.equal(M.checkName('store.go', { taken, before: 'store.go' }), '');
});

test('both are kept under a name that is free', () => {
    assert.equal(M.freeName('store.go', new Set(['store.go'])), 'store-2.go');
    assert.equal(M.freeName('store.go', new Set(['store.go', 'store-2.go'])), 'store-3.go');
    assert.equal(M.freeName('v1.2', new Set(), true), 'v1.2-2');
    assert.equal(M.freeName('.env', new Set()), '.env-2');
});

test('of a folder and what is in it only the folder moves, and never into itself', () => {
    const chosen = [dir('/w/a'), file('/w/a/x'), file('/w/b')];
    assert.deepEqual(json(M.topmost(chosen).map(entry => entry.path)), ['/w/a', '/w/b']);
    assert.equal(M.movable(chosen, '/w/a/deep').reason, 'inside');
    assert.equal(M.movable(chosen, '/w/a').reason, 'inside');
    assert.equal(M.movable([file('/w/b')], '/w').reason, 'same');
    assert.deepEqual(json(M.movable([file('/w/b'), file('/w/c/d')], '/w')).entries.map(entry => entry.path), ['/w/c/d']);
    assert.deepEqual(json(M.topmost([dir('/w/a'), file('/w/ab')]).map(entry => entry.path)), ['/w/a', '/w/ab']);
});

// What the runner in file-arrivals.js does with it, with a server that knows the names in "taken" (name => type).
function arrive(items, { listed = [], taken = {}, answers = [] }) {
    const plan = M.newArrivals(items.map(item => ({ folder: '/w', type: 'file', ...item })), folder => (folder === '/w' ? listed.map(name => file('/w/' + name)) : null));
    const there = { ...taken };
    const asked = [];
    const sent = [];
    for (let round = 0; plan.waiting() && round < 20; round += 1) {
        for (let conflicts = plan.conflicts(); conflicts.length; conflicts = plan.conflicts()) {
            conflicts.forEach(one => { asked.push([one.item.name, one.old.name, one.old.type]); one.answer = answers.shift() || 'skip'; });
        }
        const refused = [];
        plan.steps().forEach(step => {
            const has = Object.keys(there).find(name => name.toLowerCase() === step.to.toLowerCase());
            const type = has && there[has];
            sent.push(step.to + (step.replaces ? '!' : '') + (type && !(step.replaces && type === 'file') ? '?' : ''));
            if (type && !(step.replaces && type === 'file')) refused.push([step, type]);
            else there[step.to] = step.item.type === 'directory' ? 'folder' : 'file';
        });
        refused.forEach(([step, type]) => plan.refused(step, type));
        if (refused.length) plan.learn('/w', Object.entries(there).map(([name, type]) => ({ name, path: '/w/' + name, type: type === 'folder' ? 'directory' : type, size: 7 })));
    }
    return json({ asked, sent, left: plan.waiting() });
}

test('free names go without a question', () => {
    assert.deepEqual(arrive([{ name: 'a.txt' }, { name: 'docs', type: 'directory' }], { listed: ['b.txt'] }), { asked: [], sent: ['a.txt', 'docs'], left: 0 });
});

test('what the tree shows is asked about before anything is sent', () => {
    const run = arrive([{ name: 'store.go' }, { name: 'go.mod' }, { name: 'new.txt' }, { name: 'old' }], {
        listed: ['store.go', 'go.mod', 'old'], taken: { 'store.go': 'file', 'go.mod': 'file', old: 'file' }, answers: ['replace', 'keep', 'skip']
    });
    assert.deepEqual(run, { asked: [['store.go', 'store.go', 'file'], ['go.mod', 'go.mod', 'file'], ['old', 'old', 'file']], sent: ['store.go!', 'go-2.mod', 'new.txt'], left: 0 });
});

test('what only the server knows is asked about after it has refused, with the facts of a fresh listing', () => {
    const run = arrive([{ name: 'late.go' }, { name: 'free.go' }], { taken: { 'late.go': 'file' }, answers: ['replace'] });
    assert.deepEqual(run, { asked: [['late.go', 'late.go', 'file']], sent: ['late.go?', 'free.go', 'late.go!'], left: 0 });
});

test('keeping both takes the next free number, also when the server knows more of them', () => {
    const run = arrive([{ name: 'a.txt' }], { listed: ['a.txt'], taken: { 'a.txt': 'file', 'a-2.txt': 'file', 'a-3.txt': 'file' }, answers: ['keep'] });
    assert.deepEqual(run, { asked: [['a.txt', 'a.txt', 'file']], sent: ['a-2.txt?', 'a-4.txt'], left: 0 });
});

test('a folder is never replaced and never replaces', () => {
    assert.deepEqual(arrive([{ name: 'docs', type: 'directory' }], { listed: ['docs'], taken: { docs: 'folder' }, answers: ['replace'] }).sent, []);
    // The tree remembers a file; a folder has taken its place since. So the question comes again.
    const run = arrive([{ name: 'docs' }], { listed: ['docs'], taken: { docs: 'folder' }, answers: ['replace', 'keep'] });
    assert.deepEqual(run, { asked: [['docs', 'docs', 'file'], ['docs', 'docs', 'directory']], sent: ['docs!?', 'docs-2'], left: 0 });
});

test('two of the same name that arrive together are both kept', () => {
    assert.deepEqual(arrive([{ name: 'a.txt' }, { name: 'a.txt' }], {}).sent, ['a.txt', 'a-2.txt']);
    const replaced = arrive([{ name: 'a.txt' }, { name: 'a.txt' }], { listed: ['a.txt'], taken: { 'a.txt': 'file' }, answers: ['replace'] });
    assert.deepEqual([replaced.asked.length, replaced.sent], [1, ['a.txt!', 'a-2.txt']], 'the second does not replace the first');
    const skipped = arrive([{ name: 'a.txt' }, { name: 'a.txt' }], { listed: ['a.txt'], taken: { 'a.txt': 'file' }, answers: ['skip', 'keep'] });
    assert.deepEqual([skipped.asked.length, skipped.sent], [2, ['a-2.txt']], 'the answer for one is none for the other');
});

test('a computer that does not tell upper and lower case apart names the file as it is written there', () => {
    const run = arrive([{ name: 'readme.md' }], { taken: { 'README.md': 'file' }, answers: ['replace'] });
    assert.deepEqual(run.asked, [['readme.md', 'README.md', 'file']]);
    assert.deepEqual(run.sent, ['readme.md?', 'readme.md!']);
});

test('paths follow a folder that was moved, and only its own', () => {
    assert.equal(M.movedPath('/w/a/b.txt', '/w/a', '/w/c'), '/w/c/b.txt');
    assert.equal(M.movedPath('/w/a', '/w/a', '/w/c'), '/w/c');
    assert.equal(M.movedPath('/w/ab/b.txt', '/w/a', '/w/c'), '/w/ab/b.txt');
});

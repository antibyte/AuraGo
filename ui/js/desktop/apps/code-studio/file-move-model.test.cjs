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

test('what arrives follows the answer for its name', () => {
    const present = [file('/w/store.go'), file('/w/go.mod'), dir('/w/docs'), file('/w/old')];
    const items = [{ name: 'store.go', type: 'file' }, { name: 'go.mod', type: 'file' }, { name: 'docs', type: 'directory' }, { name: 'new.txt', type: 'file' }, { name: 'old', type: 'file' }];
    const steps = M.arrivalSteps(items, present, new Map([['store.go', 'replace'], ['go.mod', 'keep'], ['docs', 'replace']]));
    assert.deepEqual(json(steps.map(step => [step.item.name, step.to, step.replaces && step.replaces.path])), [
        ['store.go', 'store.go', '/w/store.go'], ['go.mod', 'go-2.mod', null], ['new.txt', 'new.txt', null]
    ], 'a folder is never replaced, and a name without an answer is left alone');
});

test('two of the same name that arrive together are both kept', () => {
    const steps = M.arrivalSteps([{ name: 'a.txt', type: 'file' }, { name: 'a.txt', type: 'file' }], [], new Map());
    assert.deepEqual(json(steps.map(step => step.to)), ['a.txt', 'a-2.txt']);
    const both = M.arrivalSteps([{ name: 'a.txt', type: 'file' }, { name: 'a.txt', type: 'file' }], [file('/w/a.txt')], new Map([['a.txt', 'replace']]));
    assert.deepEqual(json(both.map(step => [step.to, !!step.replaces])), [['a.txt', true], ['a-2.txt', false]], 'the second does not replace the first');
});

test('paths follow a folder that was moved, and only its own', () => {
    assert.equal(M.movedPath('/w/a/b.txt', '/w/a', '/w/c'), '/w/c/b.txt');
    assert.equal(M.movedPath('/w/a', '/w/a', '/w/c'), '/w/c');
    assert.equal(M.movedPath('/w/ab/b.txt', '/w/a', '/w/c'), '/w/ab/b.txt');
});

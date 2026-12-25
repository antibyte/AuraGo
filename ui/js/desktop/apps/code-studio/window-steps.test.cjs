// Which window a step belongs to, tested with the functions of core.js themselves.
// Run: node --test ui/js/desktop/apps/code-studio/window-steps.test.cjs
//
// `state` is the window only while a function runs. Between two steps it is nobody's: with two windows a step that comes
// late must neither find the other window there nor work for a window that has closed.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, 'core.js'), 'utf8').replace(/\r\n/g, '\n');
const part = name => {
    const start = source.search(new RegExp(`^    (?:async )?function ${name}\\(`, 'm'));
    assert.ok(start >= 0, name);
    return source.slice(start, source.indexOf('\n    }\n', start) + 7);
};

function load() {
    const instances = new Map([['a', { windowId: 'a' }], ['b', { windowId: 'b' }]]);
    return vm.runInNewContext(`(() => {
        let state = null, latestWindowId = '';
        ${['currentInstance', 'isLiveInstance', 'runWithInstance', 'runAsyncStep', 'bindInstance', 'bind', 'runOnWindow'].map(part).join('\n')}
        return { instances, runWithInstance, runAsyncStep, bindInstance, runOnWindow, now: () => state && state.windowId };
    })()`, { instances });
}

const later = () => new Promise(resolve => setImmediate(resolve));

test('a step has its window until it waits, and nobody has it meanwhile', async () => {
    const { instances, runAsyncStep, now } = load();
    const seen = [];
    let go;
    const step = runAsyncStep(instances.get('a'), async () => {
        seen.push(now());
        await new Promise(resolve => { go = resolve; });
        seen.push(now());
    });
    assert.equal(now(), null, 'not held while the step waits');
    const other = runAsyncStep(instances.get('b'), async () => { seen.push(now()); });
    go();
    await Promise.all([step, other]);
    assert.deepEqual(seen, ['a', 'b', null]);
});

test('an error gives the window back, and one inside another as well', () => {
    const { instances, runWithInstance, now } = load();
    assert.equal(runWithInstance(instances.get('a'), () => {
        assert.throws(() => runWithInstance(instances.get('b'), () => { throw new Error('x'); }));
        return now();
    }), 'a');
    assert.equal(now(), null);
});

test('nothing runs for a window that has closed, also when a new one has its id', async () => {
    const { instances, runAsyncStep, bindInstance } = load();
    const old = instances.get('a');
    let ran = 0;
    const handler = bindInstance(old, () => { ran += 1; });
    handler();
    instances.set('a', { windowId: 'a' });
    handler();
    await runAsyncStep(old, () => { ran += 1; });
    instances.delete('a');
    handler();
    await later();
    assert.equal(ran, 1);
});

test('a call from outside goes to the window it names, never to another one', () => {
    const { runOnWindow, now } = load();
    assert.equal(runOnWindow('b', now), 'b');
    assert.equal(runOnWindow('c', now), undefined);
});

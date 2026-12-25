// Which run is meant by Stop, Restart and F5, and whether the deck names it.
// Run: node --test ui/js/desktop/apps/code-studio/run-target-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ window: {} });
['run-codes.js', 'hidden-signs.js', 'run-model.js', 'run-target-model.js'].forEach(name => vm.runInContext(fs.readFileSync(path.join(__dirname, name), 'utf8'), context));
const { meantRuns, ownRun } = context.window.CodeStudioRunTarget;

// "B2 stopping" is a run with the id B2 of the entry B. Without a word it goes on.
const run = text => {
    const [id, word = 'running'] = text.split(' ');
    return { id, name: id, entry: id[0], kind: 'run', state: ['running', 'stopping', 'left'].includes(word) ? 'running' : word, ...(word === 'stopping' ? { stopping: true } : {}), ...(word === 'left' ? { reason_code: 'stop_incomplete' } : {}) };
};

// runs (the newest first), the chosen entry, what is on the screen => what Stop ends, what Restart means, whether the deck has said it
const CASES = [
    ['nothing runs', '', 'B', '', '-', '-', true],
    ['only the chosen one', 'B', 'B', '', 'B', 'B', true],
    ['only the chosen one, on the screen', 'B', 'B', 'B', 'B', 'B', true],
    ['another one runs', 'A', 'B', '', 'A', 'A', false],
    ['another one runs, no choice', 'A', '', 'A', 'A', 'A', false],
    ['the chosen one and another that is on the screen', 'B, A', 'B', 'A', 'B', 'B', true],
    ['the chosen one and a newer one', 'A, B', 'B', '', 'B', 'B', true],
    ['two others, one on the screen', 'A, C', 'B', 'C', 'C', 'C', false],
    ['two others, none on the screen', 'A, C', 'B', '', 'A', 'A', false],
    ['two others, an ended one on the screen', 'A, C, D exited', 'B', 'D', 'A', 'A', false],
    ['the chosen one twice', 'B2, B1', 'B', '', 'B2', 'B2', false],
    ['the chosen one twice, the older on the screen', 'B2, B1', 'B', 'B1', 'B1', 'B1', false],
    ['the chosen one twice, another on the screen', 'B2, B1, A', 'B', 'A', 'B2', 'B2', false],
    ['the chosen one is being stopped', 'B stopping, A', 'B', '', '-', '-', true],
    ['the chosen one is being stopped, another on the screen', 'B stopping, A', 'B', 'A', '-', '-', true],
    ['another one is being stopped', 'A stopping, C', 'B', '', '-', '-', true],
    ['another one on the screen is being stopped', 'C, A stopping', 'B', 'A', '-', '-', true],
    ['the newer of two is being stopped', 'B2 stopping, B1', 'B', '', '-', '-', true],
    ['the older of two is being stopped, and looked at', 'B2, B1 stopping', 'B', 'B1', '-', '-', true],
    ['something is left of the chosen one', 'B left, A', 'B', '', 'B', 'B', true],
    ['the chosen one has ended, another goes on', 'B exited, A', 'B', 'B', 'A', 'A', false],
    ['the chosen one has ended', 'B exited', 'B', '', '-', 'B', true],
    ['an ended one on the screen', 'B exited, A stopped', 'B', 'A', '-', 'A', true],
    ['an ended one on the screen, no choice', 'A failed', '', 'A', '-', 'A', true]
];

test('Stop and Restart mean the run the deck names', () => {
    for (const [what, runs, key, seen, stop, restart, isNamed] of CASES) {
        const found = meantRuns({ runs: runs.split(', ').filter(Boolean).map(run), key, seen });
        const id = one => (one ? one.id : '-');
        assert.deepEqual([id(found.stop), id(found.restart), found.isNamed], [stop, restart, isNamed], what);
        // The name of the chosen entry in the deck is enough only when Stop ends the only run of it.
        if (found.stop && found.isNamed) assert.equal(found.stop, found.deck, what);
    }
});

test('the name in the deck stands for the run of the chosen entry', () => {
    const own = (runs, key, seen) => (ownRun(runs.split(', ').filter(Boolean).map(run), key, seen) || { id: '-' }).id;
    assert.deepEqual([own('A, B2, B1', 'B', ''), own('A, B2, B1', 'B', 'B1'), own('A, B2, B1', 'B', 'A'), own('B2 exited, B1', 'B', 'B2'), own('B2 exited, B1 exited', 'B', 'B1'), own('A', 'B', 'A'), own('A', '', 'A')], ['B2', 'B1', 'B2', 'B1', 'B2', '-', '-']);
});

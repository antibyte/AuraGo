// Tests for the model of merge, rebase, cherry-pick and revert.
// Run: node --test ui/js/desktop/apps/code-studio/git-operation-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const bundle = {};
vm.runInThisContext(`(window => {${fs.readFileSync(path.join(__dirname, 'git-operation-model.js'), 'utf8')}\n})`, { filename: 'git-operation-model.js' })(bundle);
const O = bundle.CodeStudioOperationModel;

const commit = (hash, ...parents) => ({ hash, parents, subject: 'about ' + hash });
// main: m3 - m2 - base, topic: t2 - t1 - base, and an older merge below.
const LIST = [commit('t2', 't1'), commit('m3', 'm2'), commit('t1', 'base'), commit('m2', 'base'), commit('base', 'old', 'side'), commit('side', 'old'), commit('old')];
const hashes = list => list && list.map(item => item.hash).join(' ');

test('an answer is complete, whatever is missing in it', () => {
    assert.deepEqual(O.operationState(null), { kind: '', message: '', head: '', branch: '', step: 0, steps: 0, conflicts: { count: 0, paths: [] } });
    const waits = O.operationState({ operation: 'rebase', head: 'a', step: 2, steps: 5, message: ' Fix it\n', conflicts: { count: 1, paths: ['a.go'] } });
    assert.equal(waits.message, 'Fix it');
    assert.deepEqual([waits.kind, waits.step, waits.steps, waits.conflicts.paths], ['rebase', 2, 5, ['a.go']]);
});

test('what only the terminal can end gets no buttons', () => {
    assert.deepEqual(['merge', 'rebase', 'cherry-pick', 'revert', 'am', 'bisect', ''].filter(O.endsHere), O.KINDS);
    assert.equal(O.canSkip('merge'), false, 'a merge is one commit');
    assert.deepEqual(['rebase', 'cherry-pick', 'revert', 'am'].filter(O.canSkip), ['rebase', 'cherry-pick', 'revert']);
});

test('the commits of a merge and of a rebase', () => {
    assert.equal(hashes(O.commitsBetween(LIST, 'm3', 't2', 2)), 't2 t1');
    assert.equal(hashes(O.commitsBetween(LIST, 't2', 'm3', 2)), 'm3 m2');
    assert.equal(hashes(O.commitsBetween(LIST, 'old', 'm3', 4)), 'm3 m2 base side', 'both sides of an older merge');
    assert.deepEqual(O.commitsBetween(LIST, 'm3', 'base', 0), []);
});

test('a page that does not hold every commit names none', () => {
    assert.equal(O.commitsBetween(LIST, 'm3', 't2', 3), null);
    // The page ends before the lines meet: the older commits of "from" would look like new ones.
    assert.equal(O.commitsBetween(LIST.slice(0, 3), 'gone', 't2', 1), null);
    assert.equal(O.commitsBetween(LIST, 'm3', 'far', 1), null);
});

test('commits are taken over from the oldest and taken back from the newest', () => {
    const chosen = [LIST[0], LIST[2]];
    assert.equal(hashes(O.chainOrder('cherry-pick', chosen)), 't1 t2');
    assert.equal(hashes(O.chainOrder('revert', chosen)), 't2 t1');
    assert.equal(hashes(chosen), 't2 t1', 'the list of the caller stays');
});

test('several commits are one request each, up to a conflict and on from there', () => {
    const course = O.newCourse({ kind: 'cherry-pick', head: 'h0', rest: [{ hash: 'a' }, { hash: 'b', parent: 2 }, { hash: 'c' }, { hash: 'd' }] });
    assert.deepEqual(O.nextStep(course), { action: 'start', ref: 'a', hash: 'a' });
    O.noteStep(course, O.nextStep(course), { result: 'done', operation: '', head: 'h1' });
    assert.deepEqual(O.nextStep(course), { action: 'start', ref: 'b', hash: 'b', parent: 2 });
    O.noteStep(course, O.nextStep(course), { result: 'conflicts', operation: 'cherry-pick', head: 'h1' });
    assert.deepEqual([course.made, course.rest.length, course.head], [1, 2, 'h1'], 'the commit with the conflict is not made yet');
    O.noteStep(course, { action: 'continue' }, { result: 'done', operation: '', head: 'h2' });
    O.noteStep(course, O.nextStep(course), { result: 'nothing', operation: '', head: 'h2' });
    O.noteStep(course, O.nextStep(course), { result: 'conflicts', operation: 'cherry-pick', head: 'h2' });
    O.noteStep(course, { action: 'skip' }, { result: 'done', operation: '', head: 'h2' });
    assert.deepEqual([course.made, course.empty, course.left, course.rest.length, course.total], [2, 1, 1, 0, 4]);
    assert.equal(O.nextStep(course), null);
    assert.equal(O.wayBack(course), 'h0');
});

test('giving up leaves the rest out and keeps what was made', () => {
    const course = O.newCourse({ kind: 'revert', head: 'h0', rest: [{ hash: 'a' }, { hash: 'b' }, { hash: 'c' }] });
    O.noteStep(course, O.nextStep(course), { result: 'done', operation: '', head: 'h1' });
    O.noteStep(course, O.nextStep(course), { result: 'conflicts', operation: 'revert', head: 'h1' });
    O.noteStep(course, { action: 'abort' }, { result: 'done', operation: '', head: 'h1' });
    assert.deepEqual([course.made, course.left, course.rest], [1, 0, []]);
    assert.equal(O.wayBack(course), 'h0');
});

test('there is a way back only when it takes back nothing else', () => {
    const course = O.newCourse({ kind: 'merge', head: 'h0' });
    assert.equal(O.wayBack(course), '', 'nothing has happened');
    O.noteStep(course, { action: 'start' }, { result: 'done', operation: '', head: 'h1' });
    assert.equal(O.wayBack(course), 'h0');
    const mixed = O.newCourse({ kind: 'cherry-pick', head: 'h0', rest: [{ hash: 'a' }, { hash: 'b' }] });
    O.noteStep(mixed, O.nextStep(mixed), { result: 'done', operation: '', head: 'h1' });
    O.atHead(mixed, 'h1');
    assert.equal(O.wayBack(mixed), 'h0');
    O.atHead(mixed, 'from the terminal');
    assert.equal(mixed.head, 'from the terminal');
    assert.equal(O.wayBack(mixed), '');
    assert.equal(O.wayBack(O.newCourse({ kind: 'rebase', head: 'x', started: false })), '', 'begun elsewhere');
});

test('only a message that somebody has written is one of his own', () => {
    assert.equal(O.ownMessage('Merge x\n', 'Merge x'), false);
    assert.equal(O.ownMessage('  ', 'Merge x'), false);
    assert.equal(O.ownMessage('Merge x and y', 'Merge x'), true);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { pureModel } = require('./commands.fixture.cjs');

const POINTS = pureModel('dap-breakpoints.js', 'dap-adapters.js');
const plain = value => JSON.parse(JSON.stringify(value));
const FILE = '/workspace/app/main.go';
const go = { adapter: 'go', capabilities: null };
const node = { adapter: 'node', capabilities: null };
const one = (line, more) => ({ id: `line ${line}`, line, ...more });
const wants = (breakpoints, more = {}) => ({ files: breakpoints ? [{ path: FILE, breakpoints }] : [], functions: [], exceptions: null, ...more });
const names = requests => plain(requests.map(({ command, arguments: asked }) => `${command} ${(asked.breakpoints || asked.filters).length}`));
const note = (requests, command = 'setBreakpoints') => requests.find(request => request.command === command).note;
const mark = (points, id) => plain(POINTS.markOf(points, id));

test('everything is told at first, afterwards only what is new', () => {
    const wanted = wants([one(3), one(9)]);
    const first = POINTS.tellAll(POINTS.newPoints(), wanted, go);
    assert.deepEqual(names(first.requests), ['setBreakpoints 2', 'setExceptionBreakpoints 2']);
    assert.deepEqual(plain(first.requests[0].arguments), { source: { name: 'main.go', path: FILE }, breakpoints: [{ line: 3 }, { line: 9 }] });
    assert.deepEqual(names(POINTS.tellChanges(first.points, wanted, go).requests), []);
    assert.deepEqual(names(POINTS.tellAll(first.points, wanted, go).requests), ['setBreakpoints 2', 'setExceptionBreakpoints 2']);
    assert.deepEqual(names(POINTS.tellChanges(first.points, wants([one(3), one(9, { condition: 'x' })]), go).requests), ['setBreakpoints 2']);
});

test('a file whose last breakpoint is gone is told so once', () => {
    let { points } = POINTS.tellAll(POINTS.newPoints(), wants([one(3)]), go);
    [wants([]), wants(null)].forEach(wanted => {
        const gone = POINTS.tellChanges(points, wanted, go);
        assert.deepEqual(names(gone.requests), ['setBreakpoints 0']);
        assert.deepEqual(names(POINTS.tellChanges(gone.points, wanted, go).requests), []);
        assert.equal(mark(gone.points, 'line 3'), null);
    });
    ({ points } = POINTS.tellChanges(points, wants(null, { functions: [{ id: 'f', name: 'main.run' }] }), go));
    assert.deepEqual(names(POINTS.tellChanges(points, wants(null), go).requests), ['setFunctionBreakpoints 0']);
});

test('ids of the page stay in the page', () => {
    const { requests } = POINTS.tellAll(POINTS.newPoints(), wants([one(3, { condition: 'a > 1', hitCondition: '5', logMessage: '', muted: true })], { functions: [{ id: 'f', name: 'main.run' }] }), go);
    assert.deepEqual(plain(requests.map(request => request.arguments.breakpoints || 0)), [[{ line: 3, condition: 'a > 1', hitCondition: '5' }], [{ name: 'main.run' }], 0]);
});

test('what the adapter cannot do is not told: it would stop every time', () => {
    const wanted = wants([one(3, { condition: 'x' }), one(9)], { functions: [{ id: 'f', name: 'run' }] });
    const { points, requests } = POINTS.tellAll(POINTS.newPoints(), wanted, { adapter: 'node', capabilities: { supportsConditionalBreakpoints: false } });
    assert.deepEqual(names(requests).slice(0, 1), ['setBreakpoints 1']);
    assert.ok(!requests.some(request => request.command === 'setFunctionBreakpoints'));
    assert.deepEqual(['line 3', 'line 9', 'f'].map(id => mark(points, id).state), ['unable', 'waiting', 'unable']);
});

test('an answer finds its breakpoints by their place in the list', () => {
    const told = POINTS.tellAll(POINTS.newPoints(), wants([one(3), one(9), one(12)]), go);
    const points = POINTS.answered(told.points, note(told.requests), { breakpoints: [{ id: 1, verified: true, line: 4 }, { id: 2, verified: false, message: 'could not find file' }] });
    assert.deepEqual([mark(points, 'line 3'), mark(points, 'line 9')], [{ state: 'active', line: 4, message: '' }, { state: 'inactive', line: 0, message: 'could not find file' }]);
    assert.equal(mark(points, 'line 12').state, 'inactive');
    assert.deepEqual(plain(POINTS.ownIds(points, [2, 1, 99])), ['line 9', 'line 3']);
    assert.deepEqual(plain(POINTS.ownIds(points, undefined)), []);
    const refused = POINTS.answered(told.points, note(told.requests), null, 'no');
    assert.deepEqual(mark(refused, 'line 3'), { state: 'inactive', line: 0, message: 'no' });
});

test('the answer to an older list says nothing about a newer one', () => {
    const old = POINTS.tellAll(POINTS.newPoints(), wants([one(3)]), go);
    const next = POINTS.tellChanges(old.points, wants([one(3), one(9)]), go);
    let points = POINTS.answered(next.points, note(next.requests), { breakpoints: [{ id: 2, verified: true, line: 3 }, { id: 3, verified: true, line: 9 }] });
    points = POINTS.answered(points, note(old.requests), { breakpoints: [{ id: 1, verified: false }] });
    assert.deepEqual([mark(points, 'line 3').state, mark(points, 'line 9').state], ['active', 'active']);
});

test('js-debug answers the second round with an empty list, and the first one still holds', () => {
    const first = POINTS.tellAll(POINTS.newPoints(), wants([one(3)]), node);
    const second = POINTS.tellAll(first.points, wants([one(3)]), node);
    let points = POINTS.answered(second.points, note(first.requests), { breakpoints: [{ id: 1, verified: false, message: 'breakpoint.provisionalBreakpoint' }] });
    assert.deepEqual(mark(points, 'line 3'), { state: 'not-loaded', line: 0, message: '' });
    points = POINTS.answered(points, note(second.requests), { breakpoints: [] });
    assert.equal(mark(points, 'line 3').state, 'not-loaded');
    points = POINTS.changed(points, { reason: 'changed', breakpoint: { id: 1, verified: true, line: 3 } });
    assert.equal(mark(points, 'line 3').state, 'active');
});

test('taken away and set again on its line: nothing is asked, and what is known about it stays', () => {
    const again = [{ id: 'new', line: 3 }, one(9)];
    // The answer has come before.
    let { points, requests } = POINTS.tellAll(POINTS.newPoints(), wants([one(3), one(9)]), node);
    points = POINTS.answered(points, note(requests), { breakpoints: [{ id: 1, verified: true, line: 3 }, { id: 2, verified: true, line: 10 }] });
    let next = POINTS.tellChanges(points, wants(again), node);
    assert.deepEqual([names(next.requests), mark(next.points, 'new'), mark(next.points, 'line 9').line, mark(next.points, 'line 3')], [[], { state: 'active', line: 3, message: '' }, 10, null]);
    assert.deepEqual(plain(POINTS.ownIds(next.points, [1, 2])), ['new', 'line 9']);
    // js-debug says nothing when everything is told once more, for example to a process that is just starting.
    next = POINTS.tellAll(points, wants(again), node);
    assert.equal(mark(POINTS.answered(next.points, note(next.requests), { breakpoints: [] }), 'new').state, 'active');
    // It is still on its way, and the first one comes back once more.
    ({ points, requests } = POINTS.tellAll(POINTS.newPoints(), wants([one(3), one(9)]), node));
    next = POINTS.tellChanges(points, wants(again), node);
    assert.equal(mark(next.points, 'new').state, 'waiting');
    const answer = { breakpoints: [{ id: 1, verified: true, line: 3 }, { id: 2, verified: false, message: 'breakpoint.provisionalBreakpoint' }] };
    const done = POINTS.answered(next.points, note(requests), answer);
    assert.deepEqual([mark(done, 'new').state, mark(done, 'line 9').state, plain(POINTS.ownIds(done, [1]))], ['active', 'not-loaded', ['new']]);
    // It goes for good and comes back with a condition: the answer is about this one, whatever it was called in between.
    const gone = POINTS.tellChanges(done, wants([one(3, { condition: 'n > 2' })]), node);
    assert.equal(mark(POINTS.answered(gone.points, note(gone.requests), { breakpoints: [{ id: 5, verified: true, line: 4 }] }), 'line 3').line, 4);
    // Two lines have changed places with their breakpoints.
    const swapped = POINTS.tellChanges(done, wants([{ id: 'line 9', line: 3 }, { id: 'new', line: 9 }]), node).points;
    assert.deepEqual([mark(swapped, 'line 9').state, mark(swapped, 'new').state, plain(POINTS.ownIds(swapped, [1, 2]))], ['active', 'not-loaded', ['line 9', 'new']]);
    const back = POINTS.answered(POINTS.tellChanges(next.points, wants([one(3), one(9)]), node).points, note(requests), answer);
    assert.deepEqual([mark(back, 'line 3').state, mark(back, 'new'), plain(POINTS.ownIds(back, [1]))], ['active', null, ['line 3']]);
});

test('an event about a breakpoint can overtake the answer that has its number', () => {
    const { points: told, requests } = POINTS.tellAll(POINTS.newPoints(), wants([one(3)]), node);
    const early = POINTS.changed(told, { reason: 'changed', breakpoint: { id: 5, verified: true, line: 4 } });
    const points = POINTS.answered(early, note(requests), { breakpoints: [{ id: 5, verified: false, message: 'breakpoint.provisionalBreakpoint' }] });
    assert.deepEqual(mark(points, 'line 3'), { state: 'active', line: 4, message: '' });
});

test('the number 0 of debugpy is a number', () => {
    const { points, requests } = POINTS.tellAll(POINTS.newPoints(), wants([one(3)]), { adapter: 'python', capabilities: null });
    const answered = POINTS.answered(points, note(requests), { breakpoints: [{ id: 0, verified: true, line: 3 }] });
    assert.deepEqual(plain(POINTS.ownIds(answered, [0])), ['line 3']);
    assert.equal(mark(POINTS.changed(answered, { reason: 'removed', breakpoint: { id: 0 } }), 'line 3').state, 'inactive');
});

test('events about breakpoints of nobody do not pile up', () => {
    let points = POINTS.newPoints();
    for (let id = 1; id <= 5000; id++) points = POINTS.changed(points, { reason: 'new', breakpoint: { id, verified: true } });
    assert.equal(Object.keys(points.early).length, 500);
    assert.equal(POINTS.changed(points, {}), points);
});

test('a condition that cannot be evaluated is said once and marks its breakpoint', () => {
    const wanted = wants([one(3, { condition: 'nobody > 1' }), one(9, { condition: 'n +' }), one(12)]);
    const told = POINTS.tellAll(POINTS.newPoints(), wanted, node);
    const points = POINTS.answered(told.points, note(told.requests), { breakpoints: [1, 2, 3].map(id => ({ id, verified: true, line: [3, 9, 12][id - 1] })) });
    const first = POINTS.conditionFailed(points, { condition: '', text: 'nobody is not defined', isBroken: false });
    assert.deepEqual([first.isNew, plain(first.ids)], [true, ['line 3']]);
    assert.deepEqual(mark(first.points, 'line 3'), { state: 'active', line: 3, message: 'nobody is not defined', fails: true });
    assert.equal(POINTS.conditionFailed(first.points, { condition: '', text: 'nobody is not defined', isBroken: false }).isNew, false);
    const broken = POINTS.conditionFailed(first.points, { condition: 'n +', text: 'Unexpected end', isBroken: true });
    assert.deepEqual([plain(broken.ids), mark(broken.points, 'line 9').state], [['line 9'], 'inactive']);
    assert.equal(mark(broken.points, 'line 12').fails, undefined);
    // It has stopped there, so the name is known now.
    assert.equal(mark(POINTS.reached(broken.points, ['line 3']), 'line 3').fails, undefined);
    // Another condition is a new one.
    const next = POINTS.tellChanges(broken.points, wants([one(3, { condition: 'nobody > 1' }), one(9, { condition: 'n > 1' }), one(12)]), node).points;
    assert.deepEqual([mark(next, 'line 3').fails, mark(next, 'line 9').fails], [true, undefined]);
});

test('words about nobody in particular are said once as well', () => {
    const wanted = wants([one(3, { condition: 'a.b.c' }), one(9, { condition: 'x.b.c' })]);
    const { points } = POINTS.tellAll(POINTS.newPoints(), wanted, node);
    const said = { condition: '', text: 'something went wrong', isBroken: false };
    const first = POINTS.conditionFailed(points, said);
    assert.deepEqual([first.isNew, plain(first.ids), POINTS.conditionFailed(first.points, said).isNew], [true, [], false]);
});

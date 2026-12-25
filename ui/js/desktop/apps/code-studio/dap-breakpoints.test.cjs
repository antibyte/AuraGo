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

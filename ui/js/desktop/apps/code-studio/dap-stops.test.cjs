const test = require('node:test');
const assert = require('node:assert/strict');
const { createTalk, plain } = require('./dap-stage.fixture.cjs');

const focusOf = talk => { const { session, thread, frame } = talk.program.focus; return [session && session.slice(0, 1), thread, frame && frame.index]; };
const changes = talk => talk.of('tell').map(({ change }) => change);
const over = { kind: 'over' };

test('a stop asks for the frames, and the first one is chosen', () => {
    const talk = createTalk('go').begin().halts(7, { hitBreakpointIds: [1] });
    assert.equal(talk.program.state, 'paused');
    assert.deepEqual(plain(talk.sent('stackTrace')), [{ threadId: 7, startFrame: 0, levels: 20 }]);
    assert.deepEqual([talk.program.stop.reason, talk.program.stop.frame], ['breakpoint', null]);
    talk.shows(1, [5, 9]);
    assert.deepEqual(focusOf(talk), ['c', 7, 0]);
    assert.equal(talk.program.stop.frame.line, 5);
});

test('after an error or a pause the first line of the own code is chosen', () => {
    const chosen = reason => createTalk('go').begin().halts(1, { reason }).shows(1, [0, 0, 8]).program;
    assert.equal(chosen('exception').focus.frame.index, 2);
    assert.equal(chosen('pause').focus.frame.index, 2);
    // A step goes into the library when the user says so.
    assert.equal(chosen('step').focus.frame.index, 0);
    assert.equal(chosen('exception').stop.frame.index, 0);
});

test('a second stop somewhere else does not move the focus', () => {
    const talk = createTalk('go').begin().halts(1).shows().halts(2);
    assert.deepEqual([focusOf(talk), talk.program.sessions[0].stops.length], [['c', 1, 0], 2]);
    assert.equal(talk.sent('stackTrace').length, 1);
});

test('when the thread in the focus goes on, the oldest other stop has its turn', () => {
    const talk = createTalk('node').begin();
    talk.greets(talk.process('worker')).greets(talk.process('worker 2'));
    talk.halts(0, { socket: 2 }).shows(2).halts(0, { socket: 4 }).halts(0, { socket: 3 });
    const names = () => talk.program.sessions.find(session => session.id === talk.program.focus.session).name;
    assert.equal(names(), 'main.js [1]');
    talk.says('continued', { threadId: 0 }, 2);
    assert.equal(names(), 'worker 2');
    talk.closes(1000, '', 4);
    assert.equal(names(), 'worker');
});

test('the focus waits for the step of its thread while another process stands still', () => {
    const talk = createTalk('node').begin();
    talk.greets(talk.process('worker')).halts(0, { socket: 2 }).shows(2).halts(0, { socket: 3 });
    const { session } = talk.program.focus;
    talk.does('step', over);
    assert.deepEqual([talk.program.focus.session, talk.program.stop, talk.program.state], [session, null, 'paused']);
    talk.halts(0, { socket: 3, reason: 'breakpoint' });
    assert.equal(talk.program.focus.session, session);
    talk.halts(0, { socket: 2, reason: 'step' });
    assert.deepEqual([talk.program.focus.session, talk.program.stop.reason], [session, 'step']);
    // The process has ended with its step. Nobody waits for it any more.
    talk.shows(2).does('step', over).closes(1000, '', 2);
    assert.equal(talk.program.sessions.find(other => other.id === talk.program.focus.session).name, 'worker');
});

test('continue lets everything go on that stands still', () => {
    const talk = createTalk('node').begin();
    talk.greets(talk.process('worker')).halts(0, { socket: 2 }).halts(0, { socket: 3 }).does('resume');
    assert.deepEqual(talk.requests.filter(request => request.command === 'continue').map(request => [request.socket, request.arguments.threadId]), [[2, 0], [3, 0]]);
    assert.deepEqual([talk.program.state, talk.program.stop], ['running', null]);
    talk.does('resume');
    assert.equal(talk.sent('continue').length, 2);
});

test('Delve names no thread after a pause: the page asks and takes the one with the star', () => {
    const talk = createTalk('go').begin().does('pause');
    assert.deepEqual([talk.program.pausing, plain(talk.sent('pause'))], [true, [{ threadId: 1 }]]);
    talk.says('stopped', { reason: 'pause', allThreadsStopped: true });
    assert.deepEqual([talk.program.pausing, talk.sent('threads').length, talk.sent('stackTrace').length], [false, 1, 0]);
    talk.does('step', over);
    assert.equal(talk.sent('next').length, 0);
    talk.answers('threads', { threads: [{ id: 1, name: 'main' }, { id: 18, name: '* worker' }] });
    assert.deepEqual([talk.program.focus.thread, plain(talk.sent('stackTrace'))], [18, [{ threadId: 18, startFrame: 0, levels: 20 }]]);
    assert.deepEqual(focusOf(talk.shows()), ['c', 18, 0]);
});

test('js-debug counts threads from 0', () => {
    const talk = createTalk('node').begin().halts(0);
    assert.deepEqual(plain(talk.sent('stackTrace')), [{ threadId: 0, startFrame: 0, levels: 20 }]);
    talk.shows().does('step', over);
    assert.deepEqual(plain(talk.sent('next')), [{ threadId: 0 }]);
});

test('a pause that does nothing can be asked for again, one that is refused is over', () => {
    const talk = createTalk('node').begin().does('pause').answers('pause', {}, 2);
    assert.deepEqual([talk.program.state, talk.program.pausing, talk.view().can.pause], ['running', true, true]);
    talk.does('pause');
    assert.equal(talk.sent('pause').length, 2);
    talk.refuses('pause', 'no', 2);
    assert.equal(talk.program.pausing, false);
    assert.deepEqual(talk.of('output').map(({ item }) => [item.own, item.text]), [[true, 'no']]);
});

/* ---- Steps ---- */

test('a step counts at once, and Delve says continued before it answers', () => {
    const talk = createTalk('go').begin().halts(1).shows().does('step', { kind: 'into' });
    assert.deepEqual([talk.program.state, talk.program.stop, plain(talk.sent('stepIn'))], ['running', null, [{ threadId: 1 }]]);
    talk.says('continued', { threadId: 1, allThreadsContinued: true }).answers('stepIn');
    assert.deepEqual([talk.program.sessions[0].stepping, talk.program.focus.thread], ['into', 1]);
    talk.halts(1, { reason: 'step' });
    assert.deepEqual([talk.program.state, talk.sent('stackTrace').length], ['paused', 2]);
});

test('a refused step puts everything back', () => {
    const talk = createTalk('go').begin().halts(1).shows(1, [5, 9]);
    talk.does('select', { frame: { ...talk.program.focus.frame, index: 1, line: 9 } });
    talk.does('step', over).refuses('next', 'cannot step');
    assert.deepEqual([talk.program.state, talk.program.stop.reason, talk.sent('stackTrace').length], ['paused', 'breakpoint', 2]);
    assert.deepEqual(talk.of('output').map(({ item }) => item.text), ['cannot step']);
    // The frame that was chosen is chosen again.
    assert.deepEqual(focusOf(talk.shows(1, [5, 9])), ['c', 1, 1]);
});

test('a refusal that comes after the next stop changes nothing', () => {
    const talk = createTalk('go').begin().halts(1).shows().does('step', over).halts(1, { reason: 'step' }).refuses('next', 'late');
    assert.deepEqual([talk.program.stop.reason, talk.program.sessions[0].stops.length, talk.of('output').length], ['step', 1, 0]);
});

test('one press is kept during a step and taken after its line has been shown', () => {
    const talk = createTalk('go').begin().halts(1).shows().does('step', over);
    talk.does('step', over).does('step', over).does('step', { kind: 'into' });
    assert.equal(talk.sent('next').length, 1);
    talk.halts(1, { reason: 'step' });
    assert.deepEqual([talk.sent('next').length, talk.sent('stepIn').length], [1, 0]);
    talk.shows();
    assert.deepEqual([talk.sent('next').length, talk.sent('stepIn').length], [1, 1]);
    // Only the last one, and only once.
    talk.halts(1, { reason: 'step' }).shows();
    assert.equal(talk.sent('stepIn').length, 1);
});

test('a kept press is forgotten at a breakpoint, after a second and with a choice', () => {
    const pressed = () => createTalk('go').begin().halts(1).shows().does('step', over).does('step', over);
    ['breakpoint', 'exception', 'pause'].forEach(reason => assert.equal(pressed().halts(1, { reason }).shows().sent('next').length, 1, reason));
    assert.equal(pressed().wait(1001).halts(1, { reason: 'step' }).shows().sent('next').length, 1);
    assert.equal(pressed().halts(1, { reason: 'step' }).refuses('stackTrace', 'no').wait(100).sent('next').length, 1);
    assert.equal(pressed().halts(1, { reason: 'step' }).halts(2, { reason: 'step' }).does('select', { thread: 2 }).shows().sent('next').length, 1);
    assert.equal(pressed().does('resume').halts(1, { reason: 'step' }).shows().sent('next').length, 2);
});

/* ---- What is old ---- */

const asks = (talk, ticket, command, args, more = {}) => talk.does('ask', { ticket, session: talk.program.focus.session, command, arguments: args, level: 'values', urgency: 1, wait: 10000, ...more });
const settled = talk => talk.of('settle').map(({ ticket, answer }) => [ticket, answer.ok || answer.why]);

test('an answer from before a step never reaches a view', () => {
    const talk = createTalk('go').begin().halts(1).shows();
    asks(talk, 1, 'scopes', { frameId: 1000 }).does('step', over);
    assert.deepEqual(settled(talk), [[1, 'old']]);
    talk.answers('scopes', { scopes: [{ name: 'Locals', variablesReference: 1000 }] });
    assert.equal(settled(talk).length, 1);
});

test('a value from an earlier stop cannot be opened: Delve has given its number away', () => {
    const talk = createTalk('go').begin().halts(1).shows();
    const { at } = talk.program.focus.frame;
    asks(talk, 1, 'scopes', { frameId: 1000 }, { at });
    talk.answers('scopes', { scopes: [{ name: 'Locals', variablesReference: 1000 }] });
    const [scope] = talk.of('settle')[0].answer.value;
    talk.does('step', over).halts(1, { reason: 'step' }).shows();
    asks(talk, 2, 'variables', { variablesReference: scope.ref }, { at: scope.at });
    assert.deepEqual(settled(talk), [[1, true], [2, 'old']]);
    assert.equal(talk.sent('variables').length, 0);
});

test('a changed value makes the others old, and not the frames', () => {
    const talk = createTalk('go').begin().halts(1).shows();
    asks(talk, 1, 'variables', { variablesReference: 1 });
    talk.answers('variables', { variables: [] });
    asks(talk, 2, 'variables', { variablesReference: 1 });
    assert.deepEqual([settled(talk), talk.sent('variables').length], [[[1, true], [2, true]], 1]);
    asks(talk, 3, 'setVariable', { variablesReference: 1, name: 'a', value: '2' }, { level: 'run', more: { item: { name: 'a', path: 'a', inside: 1 } } });
    talk.answers('setVariable', { value: '2' });
    assert.ok(changes(talk).includes('values'));
    asks(talk, 4, 'variables', { variablesReference: 1 });
    assert.deepEqual([talk.sent('variables').length, talk.sent('stackTrace').length, talk.program.focus.frame.index], [2, 1, 0]);
});

test('invalidated loads again what it names', () => {
    const talk = createTalk('go').begin().halts(1).shows(1, [5, 9]);
    talk.does('select', { frame: { ...talk.program.focus.frame, index: 1 } }).says('invalidated', { areas: ['variables'] });
    assert.deepEqual([talk.sent('stackTrace').length, talk.program.focus.frame.index], [1, 1]);
    talk.says('invalidated', { areas: ['all'] });
    assert.deepEqual([talk.sent('stackTrace').length, talk.program.focus.frame], [2, null]);
    assert.deepEqual(focusOf(talk.shows(1, [5, 9])), ['c', 1, 1]);
});

test('hundreds of continued without a stop are no news', () => {
    const talk = createTalk('node').begin();
    const before = talk.effects.length;
    for (let i = 0; i < 500; i++) talk.says('continued', { threadId: 0 }, 2);
    assert.equal(talk.effects.length, before);
});

test('a goroutine that goes on alone leaves the others where they are', () => {
    const talk = createTalk('go').begin().halts(1).halts(2).says('continued', { threadId: 1, allThreadsContinued: false });
    assert.deepEqual([plain(talk.program.sessions[0].stops.map(stop => stop.thread)), talk.program.focus.thread], [[2], 2]);
});

test('a thread that ends is not in the focus any more', () => {
    const talk = createTalk('python').begin().halts(1).shows().halts(2).says('thread', { reason: 'exited', threadId: 1 });
    assert.deepEqual([talk.program.focus.thread, talk.program.state], [2, 'paused']);
    talk.says('thread', { reason: 'exited', threadId: 2 });
    assert.deepEqual([talk.program.state, talk.program.stop], ['running', null]);
});

test('select takes only what stands still, and a frame only from this stop', () => {
    const talk = createTalk('go').begin().halts(1, { allThreadsStopped: true }).shows();
    const { frame } = talk.program.focus;
    talk.does('select', { thread: 30 });
    assert.deepEqual([focusOf(talk), talk.sent('stackTrace').length], [['c', 30, null], 2]);
    talk.does('select', { session: 'nobody', thread: 1 });
    assert.equal(talk.program.focus.thread, 30);
    talk.shows().does('step', over).halts(30, { reason: 'step' }).shows().does('select', { frame });
    assert.deepEqual(focusOf(talk), ['c', 30, 0]);
    assert.notEqual(talk.program.focus.frame, frame);
});

test('the bus hears of a stop once, and of the frame after it', () => {
    const talk = createTalk('go').begin();
    talk.effects.length = 0;
    talk.halts(1);
    assert.deepEqual(changes(talk), ['state', 'stop', 'focus', 'threads']);
    talk.effects.length = 0;
    talk.shows();
    assert.deepEqual(changes(talk), ['focus']);
    talk.effects.length = 0;
    talk.does('resume');
    assert.deepEqual(changes(talk), ['state', 'resume', 'focus', 'threads']);
});

const test = require('node:test');
const assert = require('node:assert/strict');
const { MACHINE, createStage, createTalk, plain } = require('./dap-stage.fixture.cjs');
const { recordings, readPrograms } = require('./dap-replay.fixture.cjs');

/* ---- The recordings ---- */

// recording: one entry for each program in it, [kind, code, exit code, stops]
const EXIT = (exitCode, stops) => ['exit', '', exitCode, stops];
const STOPPED = stops => ['stopped', '', null, stops];
const ENDS = {
    'go-breakpoints': [STOPPED(13)],
    'go-build-error': [['failed', 'build_failed', null, 0]],
    'go-file-and-flags': [EXIT(0, 1), EXIT(0, 1), EXIT(0, 1)],
    'go-input': [STOPPED(0)],
    'go-panic': [EXIT(2, 1), EXIT(2, 0)],
    'go-restart': [STOPPED(0), STOPPED(1), STOPPED(0)],
    'go-steps': [EXIT(3, 6)],
    'go-tests': [EXIT(1, 0), EXIT(0, 1), EXIT(0, 1)],
    'go-values': [EXIT(0, 1)],
    'node-breakpoints': [STOPPED(13)],
    'node-child': [EXIT(null, 2)],
    'node-errors': [EXIT(null, 1), EXIT(null, 2), EXIT(null, 0)],
    'node-input': [STOPPED(0)],
    'node-jest': [EXIT(null, 1)],
    'node-restart': [STOPPED(0), STOPPED(1), STOPPED(0)],
    'node-script-refused': [EXIT(null, 1)],
    'node-scripts': [EXIT(null, 0), EXIT(null, 0), EXIT(null, 0), EXIT(null, 0), EXIT(null, 0), EXIT(null, 0)],
    'node-start-fails': [['failed', 'debugger_launch_failed', null, 0]],
    'node-steps': [EXIT(null, 3), EXIT(3, 1)],
    'node-test': [EXIT(null, 1)],
    'node-typescript': [EXIT(null, 2)],
    'node-vitest': [EXIT(null, 1)],
    'python-breakpoints': [STOPPED(14)],
    'python-errors': [EXIT(1, 1), EXIT(1, 4), EXIT(1, 0)],
    'python-input': [EXIT(0, 0)],
    'python-restart': [STOPPED(0), STOPPED(1), STOPPED(0)],
    'python-start-fails': [['failed', 'program_missing', null, 0]],
    'python-steps': [EXIT(3, 8)],
    'python-tests': [EXIT(0, 1), EXIT(1, 0), EXIT(4, 0), EXIT(0, 1)]
};

test('every recording is played to its end', () => {
    assert.deepEqual(recordings(), Object.keys(ENDS).sort());
    Object.entries(ENDS).forEach(([recording, ends]) => {
        const programs = readPrograms(recording);
        assert.equal(programs.length, ends.length, recording);
        ends.forEach(([kind, code, exitCode, stops], index) => {
            const where = `${recording} ${index}`;
            // Without the filters for a panic Delve does not stop there. The page always sends them.
            const loose = where === 'go-panic 1' ? ['setExceptionBreakpoints'] : [];
            const stage = createStage({ recording, program: index, careful: true, loose }).follow().run();
            const { program } = stage;
            assert.deepEqual([program.end.kind, program.end.code, program.end.exitCode, program.stops], [kind, code, exitCode, stops], where);
            assert.deepEqual([...stage.replay.misfits, ...stage.problems()], [], where);
            stage.answers.filter(entry => entry.recorded).forEach(({ command, answer, recorded }) => assert.equal(answer.ok, recorded.success, `${where}: ${command}`));
            const [last] = programs[index].lines.filter(line => line.message && line.message.event === 'exited');
            if (kind === 'exit' && last) assert.equal(exitCode, last.message.body.exitCode, where);
            // Node says nothing about its code there, but its last words are those about an error that nothing has caught.
            assert.equal(program.end.crashed, recording === 'node-errors', where);
            assert.equal(stage.told.filter(change => change === 'end').length, 1, where);
        });
    });
});

test('the way of a program through its states', () => {
    const states = (recording, program = 0) => createStage({ recording, program }).follow().run().states.join(' ');
    assert.equal(states('go-tests'), 'connecting building running ending ended');
    assert.equal(states('go-tests', 1), 'connecting building running paused running ending ended');
    assert.equal(states('go-build-error'), 'connecting building ending failed');
    assert.equal(states('python-input'), 'connecting starting running ending ended');
    assert.equal(states('node-jest'), 'connecting starting running paused running ending ended');
    // The bridge closes the socket itself.
    assert.equal(states('node-start-fails'), 'connecting starting failed');
});

test('what the compiler says stands at the end', () => {
    const { end } = createStage({ recording: 'go-build-error' }).follow().run().program;
    assert.match(end.output, /undefined/);
    assert.match(end.detail, /^Failed to launch: Build error/);
});

/* ---- The start ---- */

test('launch goes out with the answer to initialize, and the breakpoints wait for initialized', () => {
    const wanted = { files: [{ path: '/workspace/app/main.go', breakpoints: [{ id: 'a', line: 3 }] }], functions: [], exceptions: null };
    const talk = createTalk('go', { wanted }).does('start').does('opened', { socket: 1 });
    assert.equal(talk.program.state, 'connecting');
    talk.answers('initialize');
    assert.equal(talk.program.state, 'building');
    assert.deepEqual(plain(talk.sent('launch')), [{ program: '/workspace/app', request: 'launch', output: '/tmp/aurago-dlv-' + 'c'.repeat(32) }]);
    assert.equal(talk.sent('setBreakpoints').length, 0);
    talk.says('initialized');
    assert.deepEqual(talk.requests.map(request => request.command), ['initialize', 'launch', 'setBreakpoints', 'setExceptionBreakpoints', 'configurationDone']);
    assert.equal(talk.program.state, 'running');
});

test('initialized may come before the answer to initialize', () => {
    const talk = createTalk('python').does('start').does('opened', { socket: 1 }).says('initialized').answers('initialize');
    assert.deepEqual(talk.requests.map(request => request.command), ['initialize', 'launch', 'setExceptionBreakpoints', 'configurationDone']);
});

test('nothing but a launch is started', () => {
    const attach = createTalk('go', { launch: { request: 'attach', processId: 1 } }).does('start');
    assert.deepEqual([attach.of('open').length, attach.program.state, attach.program.end.code], [0, 'failed', 'debugger_attach_refused']);
    const nothing = createTalk('go', { launch: 'main.go' }).does('start');
    assert.deepEqual([nothing.of('open').length, nothing.program.end.code], [0, 'debugger_launch_invalid']);
});

test('a launch over 1 MiB is not sent', () => {
    const talk = createTalk('go', { launch: { program: 'x'.repeat(1024 * 1024) } }).does('start').does('opened', { socket: 1 }).answers('initialize');
    assert.equal(talk.sent('launch').length, 0);
    talk.wait(20000);
    assert.deepEqual([talk.program.state, talk.program.end.code], ['failed', 'launch_too_large']);
});

test('a session that is still open somewhere is tried once more, after a second', () => {
    const busy = { category: 'important', output: 'busy', data: { code: 'debugger_session_open' } };
    const talk = createTalk('go').does('start').does('opened', { socket: 1 }).says('output', busy).closes(4500);
    assert.deepEqual([talk.program.state, talk.of('open').length], ['connecting', 1]);
    talk.wait(999);
    assert.equal(talk.of('open').length, 1);
    talk.wait(1);
    assert.deepEqual(talk.of('open').map(({ socket, session }) => [socket, session]), [[1, 'c'.repeat(32)], [2, 'c'.repeat(32)]]);
    talk.does('opened', { socket: 2 }).says('output', busy, 2).closes(4500, '', 2).wait(60000);
    assert.deepEqual([talk.program.state, talk.program.end.code, talk.of('open').length], ['failed', 'debugger_session_open', 2]);
});

test('a stop between the two tries leaves it at one', () => {
    const talk = createTalk('go').does('start').does('opened', { socket: 1 }).says('output', { category: 'important', output: '', data: { code: 'debugger_session_open' } }).closes(4500);
    talk.does('stop').wait(60000);
    assert.deepEqual([talk.program.state, talk.program.end.kind, talk.of('open').length], ['ended', 'stopped', 1]);
});

test('what the user has pressed before the refusal comes is not tried a second time', () => {
    const busy = { category: 'important', output: '', data: { code: 'debugger_session_open' } };
    const press = (talk, button) => talk.does(button).says('output', busy).closes(4500).wait(60000);
    const facts = ({ program, of }) => [program.state, program.end && program.end.code, of('open').length];
    const early = () => createTalk('go', { asksAgain: true }).does('start').does('respawned', { turn: 1, plan: { launch: {} } }).does('opened', { socket: 1 });
    assert.deepEqual(facts(press(early(), 'stop')), ['ended', '', 1]);
    // The socket was closed by the page then, so the restart goes on: with a question.
    assert.deepEqual(facts(press(early(), 'restart')), ['preparing', null, 1]);
    // Out of a program that runs, the old launch would start without a question.
    const late = press(createTalk('go', { asksAgain: true }).begin(), 'restart');
    assert.deepEqual([late.program.end.code, late.of('open').length], ['debugger_session_open', 1]);
});

test('a slow start is told, one that builds is not', () => {
    const python = createTalk('python').does('start').greets();
    assert.equal(python.program.note, '');
    const waiting = createTalk('python').does('start').does('opened', { socket: 1 }).answers('initialize');
    assert.equal(waiting.wait(19999).program.note, '');
    assert.equal(waiting.wait(1).program.note, 'slow');
    assert.equal(waiting.says('initialized').program.note, '');
    assert.equal(createTalk('go').does('start').does('opened', { socket: 1 }).answers('initialize').wait(600000).program.note, '');
    const node = createTalk('node').does('start').greets().wait(10000);
    assert.deepEqual([node.program.state, node.program.note], ['starting', 'no-process']);
    node.greets(node.process());
    assert.deepEqual([node.program.state, node.program.note], ['running', '']);
});

/* ---- Processes of js-debug ---- */

const attach = seq => ({ request: 'attach', configuration: { type: 'pwa-node', __pendingTargetId: String(seq) } });

test('a process gets its configuration unchanged, and js-debug its answer when the session of the process is there', () => {
    const talk = createTalk('node').does('start').greets();
    const configuration = { type: 'pwa-node', name: 'main.js [1]', __pendingTargetId: 'x', more: [1, null] };
    const seq = talk.asksPage('startDebugging', { request: 'launch', configuration });
    assert.deepEqual(talk.replies(), []);
    talk.does('opened', { socket: 2 });
    assert.deepEqual(talk.replies(), []);
    talk.answers('initialize', {}, 2);
    assert.deepEqual(talk.replies(), [[1, seq, true]]);
    assert.deepEqual(plain(talk.sent('launch', 2)), [configuration]);
    assert.deepEqual(plain(talk.of('open')[1]), { type: 'open', socket: 2, session: 'd'.repeat(24) + '00000003', parent: 'c'.repeat(32), adapter: 'node', cwd: '/workspace/app' });
});

test('a process whose session does not open is refused and runs on', () => {
    const closed = createTalk('node').does('start').greets();
    closed.process();
    closed.closes(4429, '', 2);
    assert.deepEqual(closed.replies().map(([, , success]) => success), [false]);
    assert.equal(closed.program.state, 'starting');
    const silent = createTalk('node').does('start').greets();
    silent.process();
    silent.wait(35000);
    assert.deepEqual(silent.replies().map(([, , success]) => success), [false]);
    assert.deepEqual(silent.of('close').map(({ socket }) => socket), [2]);
    silent.wait(60000);
    assert.equal(silent.program.sessions.length, 1);
});

test('the ninth process runs without the debugger, which is said once', () => {
    const talk = createTalk('node').begin();
    for (let i = 2; i <= 8; i++) talk.greets(talk.process(`worker ${i}`));
    assert.equal(talk.program.sessions.length, 9);
    talk.asksPage('startDebugging', { request: 'launch', configuration: { name: 'worker 9' } });
    talk.asksPage('startDebugging', { request: 'launch', configuration: { name: 'worker 10' } }, 5);
    assert.deepEqual(talk.replies().map(([, , success]) => success), [...Array(8).fill(true), false, false]);
    assert.deepEqual([talk.program.sessions.length, talk.of('open').length], [9, 9]);
    assert.equal(talk.of('output').filter(({ item }) => item.code === 'debugger_processes').length, 1);
    // One has ended: the next one gets its place.
    talk.closes(1000, '', 9);
    talk.process('worker 11');
    assert.equal(talk.program.sessions.length, 9);
});

test('package managers, attach and a second request with the same number open nothing', () => {
    const talk = createTalk('node').does('start').greets();
    ['npm [12]', 'npx [3]', 'yarn [4]', 'pnpm'].forEach(name => talk.asksPage('startDebugging', { request: 'launch', configuration: { name } }));
    talk.asksPage('startDebugging', attach(1));
    talk.asksPage('startDebugging', {});
    assert.deepEqual([talk.of('open').length, talk.replies().filter(([, , success]) => !success).length], [1, 6]);
    talk.does('message', { socket: 1, fresh: 'e'.repeat(32), message: { seq: 900, type: 'request', command: 'startDebugging', arguments: { request: 'launch', configuration: { name: 'a' } } } });
    talk.does('message', { socket: 1, fresh: 'f'.repeat(32), message: { seq: 900, type: 'request', command: 'startDebugging', arguments: { request: 'launch', configuration: { name: 'a' } } } });
    assert.equal(talk.of('open').length, 2);
    assert.equal(createTalk('python').begin().process(), 0);
});

test('runInTerminal and whatever else an adapter asks for is refused', () => {
    const talk = createTalk('go').begin();
    talk.asksPage('runInTerminal', { args: ['rm', '-rf', '/'] });
    talk.asksPage('somethingNew', {});
    assert.deepEqual(talk.replies().map(([, , success]) => success), [false, false]);
    assert.equal(talk.program.state, 'running');
});

test('the processes end with the program', () => {
    const talk = createTalk('node').begin();
    talk.greets(talk.process('worker'));
    talk.does('stop');
    assert.deepEqual(talk.requests.filter(request => request.command === 'disconnect').map(request => request.socket), [1]);
    talk.says('terminated', {}, 2);
    assert.deepEqual(talk.requests.filter(request => request.command === 'disconnect').map(request => request.socket), [1, 2]);
    talk.closes(1000);
    assert.deepEqual([talk.program.state, talk.program.sessions.length], ['ended', 0]);
    assert.deepEqual(talk.of('close').map(({ socket }) => socket), [2, 3]);
});

/* ---- The end ---- */

test('stop is polite first, and hard after two seconds', () => {
    const talk = createTalk('go').begin().does('stop');
    assert.deepEqual(plain(talk.sent('disconnect')), [{ terminateDebuggee: true }]);
    talk.does('stop').wait(1999).does('stop');
    assert.deepEqual([talk.sent('disconnect').length, talk.of('close').length], [1, 0]);
    talk.wait(1).does('stop').does('stop');
    assert.equal(talk.of('close').length, 1);
    assert.equal(talk.program.state, 'ending');
    talk.wait(2000);
    assert.deepEqual([talk.program.state, talk.program.end.kind], ['ended', 'stopped']);
});

test('an adapter that does not answer is left after five seconds', () => {
    const talk = createTalk('go').begin().does('stop').wait(4999);
    assert.equal(talk.of('close').length, 0);
    assert.equal(talk.wait(1).of('close').length, 1);
    assert.equal(talk.closes(1005).program.end.kind, 'stopped');
});

test('a stop while it connects says nothing to the adapter', () => {
    const talk = createTalk('go').does('start').does('stop');
    assert.deepEqual([talk.requests.length, talk.of('close').length], [0, 1]);
    assert.equal(talk.closes(1006).program.end.kind, 'stopped');
});

test('one more stop after the end is none', () => {
    const talk = createTalk('go').begin().does('stop').says('stopped', { reason: 'breakpoint', threadId: 1 });
    assert.deepEqual([talk.program.state, talk.program.stop, talk.program.stops], ['ending', null, 0]);
    assert.equal(talk.sent('stackTrace').length, 0);
});

test('after the end nothing does anything', () => {
    const talk = createTalk('go').begin().closes(1012);
    assert.deepEqual([talk.program.state, talk.program.end.code], ['lost', 'settings_changed']);
    const { program, effects } = talk;
    const count = effects.length;
    ['stop', 'resume', 'pause', 'tick'].forEach(type => talk.does(type));
    talk.does('step', { kind: 'over' }).does('select', { thread: 1 }).says('stopped', { threadId: 1 }).closes(1000);
    assert.equal(talk.effects.length, count);
    assert.deepEqual(plain(talk.program), plain(program));
    talk.does('ask', { ticket: 7, session: 'c'.repeat(32), command: 'threads' });
    assert.deepEqual(plain(talk.of('settle')), [{ type: 'settle', ticket: 7, answer: { ok: false, why: 'over', text: '', code: '' } }]);
});

/* ---- Restart ---- */

test('a restart waits until the old session is closed, and has the same ID', () => {
    const talk = createTalk('go').begin().does('restart');
    assert.deepEqual([talk.of('open').length, talk.sent('disconnect').length, talk.program.state], [1, 1, 'ending']);
    talk.does('restart').says('terminated').answers('disconnect');
    assert.equal(talk.of('open').length, 1);
    talk.closes(1000);
    assert.deepEqual(talk.of('open').map(({ socket, session }) => [socket, session]), [[1, 'c'.repeat(32)], [2, 'c'.repeat(32)]]);
    assert.equal(talk.program.state, 'connecting');
    // What the old one still has to say belongs to nobody.
    talk.says('output', { output: 'late' }, 1).says('stopped', { threadId: 1 }, 1);
    assert.deepEqual([talk.program.stops, talk.of('output').length], [0, 0]);
});

test('a restart asks the page for everything anew, and starts nothing without its answer', () => {
    const talk = createTalk('go', { asksAgain: true }).begin().does('restart').closes(1000);
    assert.deepEqual([talk.program.state, plain(talk.of('respawn'))], ['preparing', [{ type: 'respawn', turn: 2 }]]);
    talk.does('respawned', { turn: 1, plan: { launch: { program: '/old' } } });
    assert.equal(talk.program.state, 'preparing');
    talk.does('respawned', { turn: 2, plan: { launch: { program: '/new' }, label: 'New' } });
    assert.deepEqual([talk.program.state, talk.program.label, talk.of('open').length], ['connecting', 'New', 2]);
    talk.does('respawned', { turn: 2, plan: { launch: { program: '/twice' } } });
    assert.equal(talk.of('open').length, 2);
    talk.greets(2);
    assert.equal(talk.sent('launch', 2)[0].program, '/new');
});

test('a restart that the page gives up has the end from before', () => {
    const ended = createTalk('go', { asksAgain: true }).begin().says('exited', { exitCode: 3 }).says('terminated').closes(1000);
    assert.deepEqual([ended.program.state, ended.program.end.exitCode], ['ended', 3]);
    ended.does('restart').does('respawned', { turn: 2, plan: null });
    assert.deepEqual([ended.program.state, ended.program.end.kind, ended.program.end.exitCode], ['ended', 'exit', 3]);
    const stopped = createTalk('go', { asksAgain: true }).begin().does('restart').closes(1000).does('stop');
    assert.deepEqual([stopped.program.state, stopped.of('open').length], ['ended', 1]);
    stopped.does('respawned', { turn: 2, plan: { launch: { program: '/late' } } });
    assert.deepEqual([stopped.program.state, stopped.of('open').length], ['ended', 1]);
});

test('stop after restart is a stop', () => {
    const talk = createTalk('go').begin().does('restart').does('stop').closes(1000);
    assert.deepEqual([talk.program.state, talk.program.end.kind, talk.of('open').length], ['ended', 'stopped', 1]);
});

test('nothing starts again after a connection that was lost', () => {
    [1001, 1005, 1006, 1008, 1012, 4401, 4403].forEach(code => {
        const talk = createTalk('go').begin().does('restart').closes(code);
        assert.deepEqual([talk.program.state, talk.of('open').length], ['lost', 1], String(code));
    });
    const lost = createTalk('go').begin().does('restart').says('output', { category: 'important', output: '', data: { code: 'connection_lost' } }).closes(1011);
    assert.deepEqual([lost.program.end.code, lost.of('open').length], ['connection_lost', 1]);
    // It has crashed on its own: that is no reason not to restart it.
    assert.equal(createTalk('go').begin().does('restart').closes(1011).of('open').length, 2);
    // The page itself has cut the wire.
    assert.equal(createTalk('go').begin().does('restart').wait(5000).closes(1006).of('open').length, 2);
});

test('a program that has not built can be started again', () => {
    const talk = createTalk('go').does('start').does('opened', { socket: 1 }).answers('initialize').refuses('launch', 'Failed to launch: Build error: x').closes(1000);
    assert.deepEqual([talk.program.state, talk.program.end.code], ['failed', 'build_failed']);
    talk.does('restart');
    assert.deepEqual([talk.program.state, talk.program.end, talk.of('open').length], ['connecting', null, 2]);
});

/* ---- What a view gets ---- */

test('what can be done, by state', () => {
    const can = talk => Object.entries(talk.view().can).filter(([name, yes]) => yes && ['resume', 'pause', 'step', 'stop', 'restart', 'evaluate'].includes(name)).map(([name]) => name).join(' ');
    const talk = createTalk('go');
    assert.equal(can(talk), 'stop');
    assert.equal(can(talk.does('start')), 'stop restart');
    assert.equal(can(talk.greets()), 'pause stop restart');
    talk.halts(1);
    assert.equal(can(talk), 'resume step stop restart');
    assert.equal(can(talk.shows()), 'resume step stop restart evaluate');
    assert.equal(can(talk.does('step', { kind: 'over' })), 'pause step stop restart');
    assert.equal(can(talk.does('stop')), 'stop restart');
    assert.equal(can(talk.closes(1000)), 'restart');
});

test('the marks of the breakpoints stay after the end', () => {
    const wanted = { files: [{ path: '/workspace/app/main.go', breakpoints: [{ id: 'a', line: 3 }] }], functions: [], exceptions: null };
    const talk = createTalk('go', { wanted }).begin();
    assert.equal(MACHINE.markOf(talk.program, 'a').state, 'waiting');
    talk.answers('setBreakpoints', { breakpoints: [{ id: 1, verified: true, line: 4 }] });
    assert.deepEqual(plain(MACHINE.markOf(talk.program, 'a')), { state: 'active', line: 4, message: '' });
    talk.closes(1000);
    assert.equal(MACHINE.markOf(talk.program, 'a').state, 'active');
    assert.equal(MACHINE.markOf(talk.program, 'b'), null);
});

test('a breakpoint that one process has is active, whatever the others say', () => {
    const wanted = { files: [{ path: '/workspace/app/a.js', breakpoints: [{ id: 'a', line: 3 }] }], functions: [], exceptions: null };
    const talk = createTalk('node', { wanted }).begin();
    talk.greets(talk.process('worker'));
    talk.answers('setBreakpoints', { breakpoints: [{ id: 1, verified: true, line: 3 }] }, 2);
    talk.answers('setBreakpoints', { breakpoints: [{ id: 1, verified: false }] }, 3);
    assert.equal(MACHINE.markOf(talk.program, 'a').state, 'active');
    // The first session of js-debug has no program that could stop.
    const count = talk.sent('setBreakpoints', 1).length;
    talk.does('breakpoints', { wanted: { ...wanted, files: [] } });
    assert.deepEqual([talk.sent('setBreakpoints', 1).length, talk.sent('setBreakpoints', 2).length, talk.sent('setBreakpoints', 3).length], [count, 2, 2]);
});

test('the place to stop at first is a breakpoint until the first stop', () => {
    const wanted = { files: [{ path: '/workspace/app/main.go', breakpoints: [{ id: 'a', line: 3, condition: 'x' }, { id: 'b', line: 9 }] }], functions: [], exceptions: null };
    const talk = createTalk('go', { wanted, stopAt: { path: '/workspace/app/main.go', line: 3 } }).begin();
    assert.deepEqual(plain(talk.sent('setBreakpoints')[0].breakpoints), [{ line: 3 }, { line: 9 }]);
    talk.halts(1);
    assert.deepEqual(plain(talk.sent('setBreakpoints')[1].breakpoints), [{ line: 3, condition: 'x' }, { line: 9 }]);
    const named = createTalk('go', { stopAt: { name: 'main.main' } }).begin();
    assert.deepEqual(plain(named.sent('setFunctionBreakpoints')), [{ breakpoints: [{ name: 'main.main' }] }]);
    assert.deepEqual(plain(named.halts(1).sent('setFunctionBreakpoints')[1]), { breakpoints: [] });
});

test('telemetry is thrown away, and everything else keeps the name of its process', () => {
    const talk = createTalk('node').begin();
    talk.says('output', { category: 'telemetry', output: 'x' }, 2).says('output', { category: 'stdout', output: 'hello\n' }, 2);
    assert.deepEqual(talk.of('output').map(({ item }) => [item.category, item.text, item.name]), [['stdout', 'hello\n', 'main.js [1]']]);
});

/* ---- Conditions that nobody can evaluate ---- */

test('a condition that cannot be evaluated comes up once, however often the program passes', () => {
    const wanted = { files: [{ path: '/workspace/app/a.js', breakpoints: [{ id: 'a', line: 3, condition: 'nobody > 1' }] }], functions: [], exceptions: null };
    const talk = createTalk('node', { wanted }).begin();
    talk.answers('setBreakpoints', { breakpoints: [{ id: 1, verified: true, line: 3 }] }, 2);
    for (let i = 0; i < 3; i++) talk.says('output', { category: 'stderr', output: 'Breakpoint condition error: nobody is not defined\n' });
    const output = talk.of('output').flatMap(({ items = [], item }) => (item ? [item] : items));
    const said = output.filter(({ condition }) => condition);
    assert.deepEqual(plain(said.map(({ condition }) => condition)), [{ ids: ['a'], text: 'nobody is not defined' }]);
    assert.equal(output.filter(({ text }) => /condition error/.test(text)).length, 1);
    assert.deepEqual(plain(MACHINE.markOf(talk.program, 'a')), { state: 'active', line: 3, message: 'nobody is not defined', fails: true });
});

test('a stop of Delve because of a condition has a reason of its own', () => {
    const { program } = createStage({ recording: 'go-breakpoints' }).follow().run();
    assert.equal(program.end.exitCode !== undefined, true);
    const wanted = { files: [{ path: '/workspace/app/main.go', breakpoints: [{ id: 'a', line: 3, condition: 'nobody > 1' }] }], functions: [], exceptions: null };
    const talk = createTalk('go', { wanted }).begin();
    talk.answers('setBreakpoints', { breakpoints: [{ id: 1, verified: true, line: 3 }] });
    talk.says('stopped', { reason: 'exception', threadId: 1, allThreadsStopped: true, description: 'runtime error', text: 'error evaluating expression: could not find symbol value for nobody' });
    const { stop } = MACHINE.viewOf(talk.program);
    assert.deepEqual([stop.reason, stop.text, stop.description], ['condition', 'could not find symbol value for nobody', '']);
    assert.equal(MACHINE.markOf(talk.program, 'a').fails, true);
});

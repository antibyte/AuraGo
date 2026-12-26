const test = require('node:test');
const assert = require('node:assert/strict');
const { createShell } = require('./debug-shell.fixture.cjs');
const { createReplay } = require('./dap-replay.fixture.cjs');

const plain = value => JSON.parse(JSON.stringify(value));
const FILE = '/workspace/api/internal/mission/mission.go';

// A window that debugs a recorded program with its own breakpoints.
async function play(recording, { program = 0, disorder, ...more } = {}) {
    let shell = null;
    const replay = createReplay({ recording, program, disorder, later: (ms, fn) => shell.later(ms, fn) });
    const { lines, adapter, cwd } = replay.programs[program];
    const page = lines.filter(line => line.from === 'page' && line.message.type === 'request').map(line => line.message);
    const first = page.slice(0, page.findIndex(message => message.command === 'configurationDone'));
    const files = first.filter(message => message.command === 'setBreakpoints').map(({ arguments: asked }) => ({ path: asked.source.path, breakpoints: asked.breakpoints.map(point => ({ id: `line ${point.line}`, ...point })) }));
    const functions = first.filter(message => message.command === 'setFunctionBreakpoints').flatMap(message => message.arguments.breakpoints.map(point => ({ id: point.name, ...point })));
    shell = createShell({ replay, points: { files, functions, exceptions: null }, ...more });
    const window = shell.window();
    const started = window.startDebugProgram({ adapter, cwd, launch: page.find(message => message.command === 'launch').arguments, label: 'Orbit' });
    return { shell, replay, window, program: started, questions: page.filter(message => ['scopes', 'variables', 'evaluate'].includes(message.command)) };
}

test('a recorded program from its start to its end', async () => {
    const { shell, replay, window, program } = await play('go-tests', { program: 1 });
    const output = [];
    program.onOutput(item => output.push(item));
    assert.equal(program.state, 'connecting');
    await shell.run(500);
    assert.deepEqual([program.state, program.stopped.reason, program.stops], ['paused', 'breakpoint', 1]);
    assert.ok(program.stopped.frame.path.startsWith('/workspace/'));
    assert.match(program.stopped.hits[0], /^line \d+$/);
    const scopes = await Promise.race([program.scopes(), shell.run(100)]);
    assert.ok(scopes.ok && scopes.value[0].name === 'Locals');
    program.resume();
    await shell.run(500);
    assert.deepEqual([program.state, program.exitCode, program.end.kind], ['ended', 0, 'exit']);
    assert.ok(output.length > 0);
    assert.deepEqual(replay.misfits, []);
    assert.deepEqual([shell.timers.size, shell.errors], [0, []]);
    assert.equal(window.events.filter(change => change === 'end').length, 1);
});

test('every question is answered, whatever becomes of the program', async () => {
    const { shell, program } = await play('go-steps', { disorder: { drop: ['scopes', 'variables'] } });
    await shell.run(500);
    const { frame } = program.focus;
    const answers = [program.scopes(frame), program.scopes(frame), program.variables({ ref: 5, at: frame.at }), program.exception(1)];
    program.step('over');
    const all = await Promise.race([Promise.all(answers), shell.run(50).then(() => 'open')]);
    assert.deepEqual(plain(all.map(answer => answer.why)), Array(4).fill('old'));
    await shell.run(200);
    const silent = program.scopes();
    await shell.run(10000);
    assert.equal((await silent).why, 'silent');
    const late = program.scopes();
    program.stop();
    await shell.run(1000);
    assert.equal((await late).ok, false);
    assert.deepEqual(plain(await program.scopes(frame)), { ok: false, why: 'over', text: '', code: '' });
    assert.equal(shell.timers.size, 0);
});

test('nothing happens when nothing is debugged', async () => {
    const shell = createShell();
    const window = shell.window();
    assert.deepEqual([window.debugPrograms().length, window.debugProgram()], [0, null]);
    window.changeDebugStore(store => { store.muted = true; });
    await shell.run(60000);
    assert.deepEqual([shell.timers.size, shell.sockets.length, shell.requests.length], [0, 0, 0]);
});

test('the address of a session, and of one of its processes', async () => {
    const { shell } = await play('node-jest');
    await shell.run(300);
    const [root, child] = shell.sockets.map(socket => new URL(socket.url));
    assert.equal(root.origin + root.pathname, 'wss://home:8443/api/code-studio/dap');
    assert.match(root.searchParams.get('session'), /^[0-9a-f]{32}$/);
    assert.equal(root.searchParams.get('parent'), null);
    assert.equal(child.searchParams.get('parent'), root.searchParams.get('session'));
    assert.match(child.searchParams.get('session'), /^[0-9a-f]{32}$/);
    assert.notEqual(child.searchParams.get('session'), root.searchParams.get('session'));
    const elsewhere = createShell();
    elsewhere.window('one', 'ws-1').startDebugProgram({ adapter: 'go', cwd: '/workspace/a b', launch: {} });
    const { searchParams } = new URL(elsewhere.sockets[0].url);
    assert.deepEqual([searchParams.get('cwd'), searchParams.get('ws')], ['/workspace/a b', 'ws-1']);
});

/* ---- When it does not connect ---- */

const refused = (status, code) => async () => { throw Object.assign(new Error('no'), { status, code }); };

test('a connection that does not open: the server says why', async () => {
    const reasons = [[401, '', 'unauthorized'], [403, 'desktop_readonly', 'desktop_readonly'], [403, '', 'access_ended'], [400, 'invalid_request', 'socket_blocked'], [502, '', 'offline'],
        [0, '', 'offline'], [502, 'ssh_unreachable', 'ssh_unreachable']];
    for (const [status, code, expected] of reasons) {
        const shell = createShell({ answers: refused(status, code) });
        const program = shell.window().startDebugProgram({ adapter: 'go', cwd: '/workspace/a', launch: {} });
        shell.sockets[0].closes(1006);
        await shell.run(10);
        assert.deepEqual([program.state, program.end.code], ['failed', expected]);
        assert.deepEqual(shell.requests, [shell.sockets[0].url.replace('wss://home:8443', '').replace('&ws=local', '')]);
        assert.equal(shell.sockets.length, 1);
    }
});

test('no socket without a container, and none on a read-only desktop', async () => {
    const away = createShell({ refuse: Object.assign(new Error('away'), { code: 'container_not_running' }) });
    const window = away.window();
    const program = window.startDebugProgram({ adapter: 'go', cwd: '/workspace/a', launch: {} });
    assert.equal(program.state, 'connecting');
    assert.deepEqual(plain(await program.scopes()), { ok: false, why: 'old', text: '', code: '' });
    await away.run();
    assert.deepEqual([program.state, program.end.code, window.debugEndText(program.end), away.requests.length], ['failed', 'container_not_running', 'errorText container_not_running', 0]);
    const locked = createShell();
    locked.readOnly = true;
    const other = locked.window().startDebugProgram({ adapter: 'go', cwd: '/workspace/a', launch: {} });
    await locked.run();
    assert.deepEqual([other.end.code, locked.sockets.length], ['desktop_readonly', 0]);
});

test('a lost connection starts nothing again', async () => {
    const { shell, program, window } = await play('go-steps');
    await shell.run(500);
    shell.sockets[0].closes(1006);
    await shell.run(120000);
    assert.deepEqual([program.state, program.end.code, shell.sockets.length, shell.timers.size], ['lost', 'offline', 1, 0]);
    assert.match(window.debugEndText(program.end), /^The connection to AuraGo was lost/);
});

/* ---- Starting again ---- */

test('a restart waits for the old socket and for the page', async () => {
    let answer = null;
    const shell = createShell();
    const window = shell.window();
    const program = window.startDebugProgram({ adapter: 'go', cwd: '/workspace/a', launch: { program: 'old' }, label: 'Server', respawn: ({ id }) => { assert.equal(id, program.id); return new Promise(resolve => { answer = resolve; }); } });
    shell.sockets[0].opens();
    program.restart();
    await shell.run();
    // The page has asked the socket to close. The server still has the session.
    assert.deepEqual([shell.sockets.length, shell.sockets[0].readyState, answer], [1, 2, null]);
    await shell.run(5);
    assert.deepEqual([program.state, shell.sockets.length, typeof answer], ['preparing', 1, 'function']);
    answer({ launch: { program: 'new' }, label: 'Server 2' });
    await shell.run();
    assert.deepEqual([program.state, program.label, shell.sockets.length, window.debugPrograms().length], ['connecting', 'Server 2', 2, 1]);
    assert.equal(new URL(shell.sockets[1].url).searchParams.get('session'), program.id);
});

test('without a launch the page is asked first; when it says no, nothing has run', async () => {
    const start = async respawn => {
        const shell = createShell();
        const program = shell.window().startDebugProgram({ adapter: 'go', cwd: '/workspace/a', respawn });
        await shell.run();
        return [program.state, program.end && program.end.kind, shell.sockets.length, shell.shown];
    };
    assert.deepEqual(await start(() => null), ['ended', 'stopped', 0, []]);
    assert.deepEqual(await start(async () => { throw new Error('not saved'); }), ['ended', 'stopped', 0, ['not saved']]);
    assert.deepEqual(await start(() => ({ launch: { program: 'a' } })), ['connecting', null, 1, []]);
});

/* ---- Windows, workspaces, several programs ---- */

test('a window that closes takes its programs along', async () => {
    const { shell, window, program } = await play('go-steps');
    await shell.run(500);
    const open = program.scopes();
    window.close();
    assert.equal((await open).ok, false);
    await shell.run(10);
    assert.deepEqual([shell.sockets[0].readyState, shell.timers.size], [3, 0]);
    assert.deepEqual(plain(await program.scopes({ id: 1 })), { ok: false, why: 'closed', text: '', code: '' });
    assert.deepEqual(plain(JSON.parse(shell.session.getItem('aurago.codeStudio.debug.open.v1'))), []);
});

test('another workspace ends them too, the same one again does not', async () => {
    const { shell, window } = await play('go-steps');
    await shell.run(500);
    window.switchTo('local');
    assert.equal(window.debugPrograms().length, 1);
    window.switchTo('ws-1');
    await shell.run(10);
    assert.deepEqual([window.debugPrograms().length, shell.sockets[0].readyState], [0, 3]);
});

test('the windows know nothing of each other', () => {
    const shell = createShell();
    const one = shell.window('one'), two = shell.window('two');
    one.startDebugProgram({ adapter: 'go', cwd: '/workspace/a', launch: {} });
    assert.deepEqual([one.debugPrograms().length, two.debugPrograms().length], [1, 0]);
    assert.ok(!two.events.includes('state'));
});

test('two programs: the one that stops comes to the front, unless there is something to look at', async () => {
    const shell = createShell();
    const window = shell.window();
    const start = label => window.startDebugProgram({ adapter: 'python', cwd: '/workspace/a', launch: {}, label });
    const [one, two] = [start('one'), start('two')];
    shell.sockets.forEach(socket => {
        socket.opens();
        socket.says({ seq: 1, type: 'response', request_seq: 1, command: 'initialize', success: true, body: {} });
        socket.says({ seq: 2, type: 'event', event: 'initialized' });
    });
    const stops = socket => socket.says({ seq: 9, type: 'event', event: 'stopped', body: { reason: 'breakpoint', threadId: 1 } });
    assert.equal(window.debugProgram(), two);
    stops(shell.sockets[0]);
    assert.equal(window.debugProgram(), one);
    stops(shell.sockets[1]);
    assert.equal(window.debugProgram(), one);
    assert.ok(window.chooseDebugProgram(two.id) && window.debugProgram() === two && !window.chooseDebugProgram('nobody'));
    // One that has ended makes room for the next one.
    shell.sockets[0].closes(1000);
    start('three');
    assert.deepEqual(plain(window.debugPrograms().map(program => program.label)), ['two', 'three']);
});

test('a listener that does the next thing at once gets it in order', async () => {
    const { shell, window, program } = await play('go-tests', { program: 1 });
    const seen = [];
    window.on(({ change }) => {
        seen.push(change);
        if (change === 'focus' && program.focus.frame) program.resume();
    });
    await shell.run(2000);
    assert.equal(program.state, 'ended');
    assert.ok(seen.indexOf('stop') < seen.indexOf('focus') && seen.indexOf('focus') < seen.indexOf('resume'), seen.join(' '));
    assert.equal(shell.sockets[0].sent.filter(message => message.command === 'continue').length, 1);
});

test('breakpoints that change are sent once, 50 ms later', async () => {
    const shell = createShell();
    const window = shell.window();
    window.startDebugProgram({ adapter: 'go', cwd: '/workspace/a', launch: {} });
    const [socket] = shell.sockets;
    socket.opens();
    socket.says({ seq: 1, type: 'response', request_seq: 1, command: 'initialize', success: true, body: {} });
    socket.says({ seq: 2, type: 'event', event: 'initialized' });
    const told = () => socket.sent.filter(message => message.command === 'setBreakpoints').map(message => plain(message.arguments.breakpoints));
    [3, 4, 5].forEach(line => {
        shell.points = { files: [{ path: FILE, breakpoints: [{ id: 'a', line }] }], functions: [], exceptions: null };
        window.changeDebugStore(store => { store.files = { [FILE]: [{ id: 'a', line }] }; });
    });
    await shell.run(49);
    assert.deepEqual(told(), []);
    await shell.run(1);
    assert.deepEqual(told(), [[{ line: 5 }]]);
});

test('hundreds of events of one kind come as one change', async () => {
    const { shell, window, program } = await play('node-jest');
    await shell.run(2000);
    const threads = window.events.filter(change => change === 'threads').length;
    assert.ok(threads >= 1 && threads < 12, `${threads}`);
    program.stop();
    await shell.run(500);
    assert.equal(window.events.at(-1), 'end');
});

test('after a reload the page still knows what it was debugging', async () => {
    const { shell, window, program } = await play('go-steps');
    assert.equal(window.debugStore().open, true);
    // The name is of the project, so it is not left readable in the browser.
    assert.ok(!shell.session.getItem('aurago.codeStudio.debug.open.v1').includes('Orbit'));
    const next = createShell({ fresh: true, storage: shell });
    const again = next.window();
    assert.deepEqual([again.debugStore().open, again.debugPrograms().length], [true, 0]);
    await next.run(1000);
    assert.equal(next.sockets.length, 0);
    await shell.run(500);
    program.stop();
    await shell.run(500);
    assert.equal(window.debugStore().open, false);
});

test('nothing starts before the breakpoints are known', async () => {
    let known;
    const shell = createShell({ fresh: true, lock: { ready: () => new Promise(resolve => { known = () => resolve(''); }) } });
    const window = shell.window();
    const start = () => window.startDebugProgram({ adapter: 'go', cwd: '/workspace/a', launch: {} });
    const [first, second] = [start(), shell.window('two').startDebugProgram({ adapter: 'go', cwd: '/workspace/a', launch: {} })];
    await shell.run(5000);
    assert.deepEqual([first.state, first.can.stop, shell.sockets.length, shell.timers.size], ['preparing', true, 0, 0]);
    second.stop();
    assert.equal(second.state, 'ended');
    shell.points = { files: [{ path: FILE, breakpoints: [{ id: 'a', line: 7 }] }], functions: [], exceptions: null };
    known();
    await shell.rest();
    assert.deepEqual([first.state, second.state, shell.sockets.length], ['connecting', 'ended', 1]);
    const [socket] = shell.sockets;
    socket.opens();
    socket.says({ seq: 1, type: 'response', request_seq: 1, command: 'initialize', success: true, body: {} });
    socket.says({ seq: 2, type: 'event', event: 'initialized' });
    assert.deepEqual(plain(socket.sent.find(message => message.command === 'setBreakpoints').arguments.breakpoints), [{ line: 7 }]);
});

test('nothing starts before the lines are looked for in files that nobody has open', async () => {
    let found;
    const shell = createShell({ ready: new Promise(resolve => { found = resolve; }) });
    const window = shell.window();
    const start = () => window.startDebugProgram({ adapter: 'go', cwd: '/workspace/a', launch: {} });
    const [program, stopped] = [start(), start()];
    stopped.stop();
    await shell.run(5000);
    assert.deepEqual([program.state, stopped.state, shell.sockets.length], ['preparing', 'ended', 0]);
    shell.asked.length = 0;
    found();
    await shell.rest();
    assert.deepEqual([program.state, stopped.state, shell.sockets.length, shell.asked.includes('start')], ['connecting', 'ended', 1, true]);
});

test('a change is told in the lines of the program, a restart in those of the disk', async () => {
    const shell = createShell();
    const window = shell.window();
    const program = window.startDebugProgram({ adapter: 'go', cwd: '/workspace/a', launch: {} });
    const [socket] = shell.sockets;
    socket.opens();
    socket.says({ seq: 1, type: 'response', request_seq: 1, command: 'initialize', success: true, body: {} });
    socket.says({ seq: 2, type: 'event', event: 'initialized' });
    const told = () => socket.sent.filter(message => message.command === 'setBreakpoints').map(message => plain(message.arguments.breakpoints));
    shell.asked.length = 0;
    shell.points = { files: [{ path: FILE, breakpoints: [{ id: 'a', line: 3 }] }], functions: [], exceptions: null };
    program.sendBreakpoints();
    assert.deepEqual([shell.asked, told()], [[program.state], [[{ line: 3 }]]]); // At once, not 50 ms later.
    window.changeDebugStore(store => { store.muted = true; });
    await shell.run(50);
    assert.deepEqual(shell.asked, [program.state, program.state]);
    program.restart();
    assert.equal(shell.asked.at(-1), 'start');
});

test('a window that closes before the breakpoints are known starts nothing', async () => {
    let known;
    const shell = createShell({ fresh: true, lock: { ready: () => new Promise(resolve => { known = () => resolve(''); }) } });
    const window = shell.window();
    window.startDebugProgram({ adapter: 'go', cwd: '/workspace/a', launch: {} });
    await shell.rest();
    window.close();
    known();
    await shell.run(5000);
    assert.deepEqual([shell.sockets.length, shell.errors], [0, []]);
});

test('a view can tell a step from a program that really goes on', async () => {
    const { shell, window, program } = await play('go-steps');
    const seen = [];
    window.on(({ change }) => { if (['resume', 'stop', 'end'].includes(change)) seen.push([change, program.stepping]); });
    await shell.run(500);
    for (const kind of ['over', 'into', 'out']) {
        program.step(kind);
        assert.equal(program.stepping, kind);
        await shell.run(500);
        assert.deepEqual([program.state, program.stepping], ['paused', '']);
    }
    program.resume();
    assert.deepEqual(plain(seen), [['stop', ''], ['resume', 'over'], ['stop', ''], ['resume', 'into'], ['stop', ''], ['resume', 'out'], ['stop', ''], ['resume', '']]);
});

/* ---- Text that is no file of the workspace ---- */

test('a library comes from the server, a compiled text from the adapter', async () => {
    const shell = createShell({ answers: async address => { if (address.includes('secret')) throw Object.assign(new Error('no'), { status: 403, code: 'debug_source_secret' }); return { content: 'package fmt', truncated: false }; } });
    const window = shell.window();
    const program = window.startDebugProgram({ adapter: 'node', cwd: '/workspace/a', launch: {} });
    const session = program.id;
    const library = await program.source({ source: { path: '/usr/lib/go/print.go' }, session: 'child' });
    assert.deepEqual(plain(library), { ok: true, value: { content: 'package fmt', path: '/usr/lib/go/print.go' } });
    assert.equal(shell.requests[0], `/api/code-studio/debug/source?session=${session}&path=%2Fusr%2Flib%2Fgo%2Fprint.go`);
    assert.deepEqual(plain(await program.source({ source: { path: '/home/secret' }, session })), { ok: false, why: 'refused', text: 'errorText debug_source_secret', code: 'debug_source_secret' });
    const [socket] = shell.sockets;
    socket.opens();
    socket.says({ seq: 1, type: 'response', request_seq: 1, command: 'initialize', success: true, body: {} });
    socket.says({ seq: 2, type: 'event', event: 'initialized' });
    const compiled = program.source({ source: { path: '/workspace/web/typed.ts', sourceReference: 7 }, session });
    const { seq, arguments: asked } = socket.sent.at(-1);
    assert.deepEqual(asked, { source: { path: '/workspace/web/typed.ts', sourceReference: 7 }, sourceReference: 7 });
    socket.says({ seq: 3, type: 'response', request_seq: seq, command: 'source', success: true, body: { content: 'var a' } });
    assert.equal((await compiled).value.content, 'var a');
    assert.equal(shell.requests.length, 2);
});

test('lists are cut in the page when the debugger cannot do it', async () => {
    const asks = adapter => {
        const shell = createShell();
        const program = shell.window().startDebugProgram({ adapter, cwd: '/workspace/a', launch: {} });
        const [socket] = shell.sockets;
        socket.opens();
        socket.says({ seq: 1, type: 'response', request_seq: 1, command: 'initialize', success: true, body: {} });
        socket.says({ seq: 2, type: 'event', event: 'initialized' });
        socket.says({ seq: 3, type: 'event', event: 'stopped', body: { reason: 'breakpoint', threadId: 1 } });
        const { seq } = socket.sent.at(-1);
        socket.says({ seq: 4, type: 'response', request_seq: seq, command: 'stackTrace', success: true, body: { stackFrames: [{ id: 1, name: 'f', line: 1, source: { path: '/workspace/a/x' } }] } });
        const answer = program.variables({ ref: 9, at: { ...program.focus.frame.at, level: 'values', mark: 1 } }, { filter: 'indexed', start: 2, count: 2 });
        return { socket, answer };
    };
    assert.deepEqual(asks('go').socket.sent.at(-1).arguments, { variablesReference: 9, filter: 'indexed', start: 2, count: 2 });
    const { socket, answer } = asks('python');
    assert.deepEqual(socket.sent.at(-1).arguments, { variablesReference: 9 });
    socket.says({ seq: 5, type: 'response', request_seq: socket.sent.at(-1).seq, command: 'variables', success: true, body: { variables: ['a', 'b', 'c', 'd', 'e'].map(name => ({ name, value: '' })) } });
    assert.deepEqual(plain((await answer).value.map(({ name }) => name)), ['c', 'd']);
});

test('js-debug shows a scope as it was at the stop: after a value was set the page asks the program itself', async () => {
    const shell = createShell();
    const program = shell.window().startDebugProgram({ adapter: 'node', cwd: '/workspace/a', launch: {} });
    const [socket] = shell.sockets;
    let seq = 0;
    const says = message => socket.says({ seq: ++seq, ...message });
    const event = (name, body) => says({ type: 'event', event: name, body });
    const answers = (request, body) => says({ type: 'response', request_seq: request.seq, command: request.command, success: true, body });
    // What the program has, and what the debugger says about it. `name` stands in both scopes.
    const program_ = { a: '20', name: "'inner'", list: 'Array(1)' };
    const scopes = { 1: { a: '20', name: "'inner'" }, 2: { name: "'outer'", list: 'Array(0)', this: 'Object' } };
    const row = ([name, value]) => ({ name, value, evaluateName: name, type: 'x', variablesReference: name === 'list' ? 70 : 0 });
    let arrays = 0, told = 0;
    const asked = [];
    const serve = () => {
        for (; told < socket.sent.length; told++) {
            const request = socket.sent[told], { command, arguments: args } = request;
            asked.push([command, args && (args.expression || args.variablesReference || '')].filter(Boolean).join(' '));
            if (command === 'scopes') answers(request, { scopes: [{ name: 'Local', variablesReference: 1 }, { name: 'Closure', variablesReference: 2 }, { name: 'Global', expensive: true, variablesReference: 3 }] });
            else if (command === 'variables' && scopes[args.variablesReference]) answers(request, { variables: Object.entries(scopes[args.variablesReference]).map(row) });
            else if (command === 'variables') answers(request, { variables: arrays.map((name, i) => ({ ...row([name, program_[name]]), name: String(i) })) });
            else if (command === 'setVariable') { program_[args.name] = args.value; answers(request, { value: args.value, type: 'x' }); }
            else if (command === 'evaluate' && args.expression.startsWith('[')) { arrays = [...args.expression.matchAll(/return (\w+)/g)].map(([, name]) => name); answers(request, { result: 'Array', variablesReference: 99 }); }
            else if (command === 'evaluate') answers(request, { result: program_[args.expression], type: 'x', variablesReference: args.expression === 'list' ? 71 : 0 });
        }
    };
    const answered = async promise => { let got = null; promise.then(value => { got = value; }); for (let turn = 0; turn < 40 && !got; turn++) { serve(); await Promise.resolve(); } return got; };
    socket.opens();
    answers(socket.sent.at(-1), {});
    event('initialized');
    event('stopped', { reason: 'breakpoint', threadId: 1 });
    told = socket.sent.length;
    answers(socket.sent.at(-1), { stackFrames: [{ id: 5, name: 'f', line: 1, source: { path: '/workspace/a/x' } }] });
    const read = async () => {
        const { value } = await answered(program.scopes());
        const all = [];
        for (const scope of value.slice(0, 2)) all.push((await answered(program.variables(scope))).value);
        return all;
    };
    const shown = all => all.map(values => values.map(({ name, value }) => `${name}=${value}`).join());
    const before = await read();
    assert.deepEqual(shown(before), ["a=20,name='inner'", "name='outer',list=Array(0),this=Object"]);
    assert.deepEqual(asked.filter(text => text.startsWith('evaluate')), [], 'nothing has changed, so nothing is asked twice');
    assert.equal((await answered(program.setVariable(before[0][0], '50'))).ok, true);
    const after = await read();
    assert.deepEqual(shown(after), ["a=50,name='inner'", "name='outer',list=Array(1),this=Object"]);
    assert.deepEqual([after[0][0].inside, after[1][1].path, after[1][1].ref], [1, 'list', 71], 'it can be set and opened as before');
    assert.deepEqual(asked.filter(text => /^evaluate \w/.test(text)), ['evaluate a', 'evaluate list']);
    program.step('over');
    serve();
    event('stopped', { reason: 'step', threadId: 1 });
    told = socket.sent.length;
    answers(socket.sent.at(-1), { stackFrames: [{ id: 6, name: 'f', line: 2, source: { path: '/workspace/a/x' } }] });
    asked.length = 0;
    await read();
    assert.deepEqual(asked.filter(text => text.startsWith('evaluate')), [], 'the next stop has scopes of its own');
});

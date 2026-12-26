const test = require('node:test');
const assert = require('node:assert/strict');
const { pureModel } = require('./commands.fixture.cjs');
const { recordings, readPrograms } = require('./dap-replay.fixture.cjs');

const ADAPTERS = pureModel('dap-adapters.js');
const plain = value => JSON.parse(JSON.stringify(value));
const BACKSLASH = String.fromCharCode(92);

test('only a real path below /workspace is a file of the workspace', () => {
    const of = (path, more) => ADAPTERS.workspaceFileOf({ path, ...more });
    ['/workspace/app/main.go', '/workspace/a b/x.py', '/workspace/app/.hidden', '/workspace/app/a..b', '/workspace/app/[id].js', '/workspace/x'].forEach(path => assert.equal(of(path), path));
    [
        '//workspace/app/main.go', '/workspace//app/main.go', '/workspace/app//main.go', '/workspace/', '/workspace', '/workspace/app/', '/workspaces/app/main.go',
        '/workspace/../etc/passwd', '/workspace/app/../../etc/passwd', '/workspace/app/..', '/workspace/./main.go', '/Workspace/app/main.go', '/WORKSPACE/app/main.go',
        'workspace/app/main.go', './main.go', 'main.go', 'file:///workspace/app/main.go', 'https://example.com/workspace/app/main.go', 'webpack:///workspace/app/main.js',
        '<node_internals>/internal/timers', '<string>', '/usr/lib/go/src/fmt/print.go', ' /workspace/app/main.go', '/workspace/app' + BACKSLASH + '..' + BACKSLASH + 'main.go',
        '/workspace/app/main.go' + String.fromCharCode(0), '/workspace/app/main.go' + String.fromCharCode(10), '/workspace/' + 'a'.repeat(5000), '/workspace/' + String.fromCharCode(0xd800), ''
    ].forEach(path => assert.equal(of(path), '', JSON.stringify(path)));
    [undefined, null, {}, { path: null }, { path: 7 }, { path: ['/workspace/a'] }, { name: '/workspace/a' }].forEach(source => assert.equal(ADAPTERS.workspaceFileOf(source), ''));
    // What a TypeScript file was compiled to has its name and other lines.
    assert.equal(of('/workspace/web/src/typed.ts', { sourceReference: 206491531 }), '');
    assert.equal(of('/workspace/web/src/typed.ts', { sourceReference: 0 }), '/workspace/web/src/typed.ts');
});

test('the frames of the recordings: which ones are files of the workspace', () => {
    const files = new Set(), others = new Set();
    recordings().flatMap(readPrograms).flatMap(program => program.lines).filter(line => line.message && line.message.command === 'stackTrace' && line.message.success)
        .flatMap(line => line.message.body.stackFrames).filter(frame => frame.source).forEach(({ source }) => (ADAPTERS.workspaceFileOf(source) ? files : others).add(source.path));
    assert.ok(files.size > 8 && others.size > 8, `${files.size} and ${others.size}`);
    others.forEach(path => assert.ok(!path.startsWith('/workspace/') || path === '/workspace/web/src/typed.ts', path));
});

test('the first frame of the own code is no library and nothing that is skipped', () => {
    const own = { source: { path: '/workspace/app/a.js' } };
    const foreign = { source: { path: '/usr/lib/a.js' } };
    assert.equal(ADAPTERS.ownFrame([foreign, { name: 'await' }, { ...own, presentationHint: 'subtle' }, { source: { path: '/workspace/app/b.js', presentationHint: 'deemphasize' } }, own]), 4);
    assert.equal(ADAPTERS.ownFrame([foreign]), -1);
    assert.equal(ADAPTERS.ownFrame([]), -1);
});

test('the hello of the page is the one that was recorded', () => {
    recordings().flatMap(readPrograms).forEach(({ recording, adapter, lines }) => {
        const hello = lines.find(line => line.from === 'page' && line.message.command === 'initialize').message.arguments;
        assert.deepEqual(plain(ADAPTERS.helloArguments(adapter)), hello, recording);
    });
});

test('launch starts a program and nothing else', () => {
    const id = 'a'.repeat(32);
    assert.deepEqual(plain(ADAPTERS.launchArguments('go', { program: '.' }, id)), { program: '.', request: 'launch', output: '/tmp/aurago-dlv-' + id });
    assert.equal(ADAPTERS.launchArguments('go', { mode: 'test' }, id).output, '/tmp/aurago-dlv-' + id);
    // A finished program is not built.
    assert.equal(ADAPTERS.launchArguments('go', { mode: 'exec' }, id).output, undefined);
    assert.deepEqual(plain(ADAPTERS.launchArguments('node', { type: 'node', program: 'a.js' }, id)), { type: 'pwa-node', program: 'a.js', request: 'launch' });
    ['attach', 'Launch', '', null, 1].forEach(request => assert.equal(ADAPTERS.launchArguments('python', { request }, id), null, String(request)));
    [null, undefined, 'main.py', 0].forEach(launch => assert.equal(ADAPTERS.launchArguments('python', launch, id), null));
    ['ruby', 'toString', '__proto__', ''].forEach(adapter => assert.deepEqual([ADAPTERS.launchArguments(adapter, {}, id), ADAPTERS.adapterInfo(adapter)], [null, null]));
});

test('package managers are known by their name, programs that are called like them are not', () => {
    ['npm [1001]', 'npx [2]', 'yarn [4]', 'pnpm', 'corepack [1]'].forEach(name => assert.ok(ADAPTERS.isPackageManager(name), name));
    ['npm.js [1]', 'main.js [1]', 'my npm [1]', 'npm run', 'npm [x]', '', undefined].forEach(name => assert.ok(!ADAPTERS.isPackageManager(name), String(name)));
});

test('the filters for a panic cannot be switched off', () => {
    const filters = (...args) => plain(ADAPTERS.exceptionFilters(...args));
    assert.deepEqual(filters('go', [], null), ['unrecovered-panic', 'runtime-fatal-throw']);
    assert.deepEqual(filters('python', null, null), ['uncaught']);
    assert.deepEqual(filters('python', [], null), []);
    assert.deepEqual(filters('python', ['raised', 'made up'], null), ['raised']);
    // Only what the adapter offers is asked for, and what is new has its own words.
    const capabilities = { exceptionBreakpointFilters: [{ filter: 'uncaught', label: 'Uncaught' }, { filter: 'rejected', label: 'Rejected', default: true }] };
    assert.deepEqual(filters('node', null, capabilities), ['uncaught', 'rejected']);
    assert.deepEqual(plain(ADAPTERS.exceptionChoices('node', capabilities)[1]), { filter: 'rejected', label: { key: '', text: 'Rejected' }, on: true, fixed: false });
});

test('the abilities that are assumed are those of the recordings', () => {
    recordings().flatMap(readPrograms).forEach(({ recording, adapter, lines }) => {
        const answer = lines.find(line => line.from === 'adapter' && line.message.command === 'initialize').message.body;
        assert.deepEqual(plain(ADAPTERS.canDo(adapter, answer)), plain(ADAPTERS.canDo(adapter, null)), recording);
        const choices = capabilities => plain(ADAPTERS.exceptionFilters(adapter, null, capabilities)).sort();
        assert.deepEqual(choices(answer), choices(null), recording);
    });
});

test('what is said about the end', () => {
    const says = (adapter, category, output) => { const said = ADAPTERS.endSaidBy(adapter, { category, output }); return said && plain(said); };
    assert.deepEqual(says('go', 'console', 'Process 12 has exited with status 2\n'), { exitCode: 2 });
    assert.equal(says('go', 'stdout', 'Process 12 has exited with status 2\n'), null);
    assert.equal(says('go', 'console', 'x\nProcess 12 has exited with status 2\n'), null);
    assert.equal(says('node', 'console', 'Process 12 has exited with status 2\n'), null);
    assert.equal(says('python', 'stderr', 'Process exited with code 3\r\n'), null);
    // Where the program writes too, only the last word counts.
    assert.deepEqual(says('node', 'stderr', 'Process exited with code 3\r\n'), { exitCode: 3 });
    assert.deepEqual(says('node', 'stderr', 'TypeError: late\n    at a.js:3:1\n\nNode.js v22.23.5\n'), { exitCode: null, crashed: true });
    assert.deepEqual(says('node', 'stderr', 'Runs with Node.js v22.23.5\n'), { exitCode: null, crashed: false });
    assert.deepEqual(says('node', 'stdout', 'Node.js v22.23.5\n'), { exitCode: null, crashed: false });
    assert.equal(says('node', 'stderr', 'Waiting for the debugger to disconnect...\n'), null);
});

test('what a debugger says about itself is left out, and nothing that a program could mean', () => {
    const isLeftOut = (adapter, category, output) => ADAPTERS.isChatter(adapter, { category, output });
    assert.equal(isLeftOut('go', 'console', "Type 'dlv help' for list of commands.\n"), true);
    assert.equal(isLeftOut('go', 'console', 'Detaching and terminating target process\n'), true);
    assert.equal(isLeftOut('go', 'console', 'Building /workspace/orbit\n'), false);
    assert.equal(isLeftOut('go', 'stdout', 'Detaching\n'), false);
    assert.equal(isLeftOut('node', 'stderr', 'Debugger attached.\n'), true);
    assert.equal(isLeftOut('node', 'stderr', 'Debugger attached.\nand more\n'), false);
    assert.equal(isLeftOut('python', 'stderr', 'Debugger attached.\n'), false);
});

test('values lose what they repeat, and nothing else', () => {
    const tidy = (adapter, value, type) => { const { value: text, type: name } = ADAPTERS.tidyValue(adapter, { value, type }); return [text, name]; };
    assert.deepEqual(tidy('go', 'store.Satellite {Name: "x"}', 'example.com/orbit/internal/store.Satellite'), ['{Name: "x"}', 'store.Satellite']);
    assert.deepEqual(tidy('go', '7', 'int'), ['7', 'int']);
    assert.deepEqual(tidy('go', 'int', 'int'), ['int', 'int']);
    assert.deepEqual(tidy('go', '1.5', 'string: float64'), ['1.5', 'float64']);
    assert.deepEqual(tidy('go', 'time.Time(2026-03-01T06:00:00Z){wall: 0}', 'time.Time'), ['2026-03-01T06:00:00Z', 'time.Time']);
    assert.deepEqual(tidy('python', "str 'a'", 'str'), ["str 'a'", 'str']);
    assert.deepEqual(tidy('node', undefined, undefined), ['', '']);
});

test('what an adapter says about a condition that cannot be evaluated', () => {
    const said = (adapter, category, output) => plain(ADAPTERS.conditionSaidBy(adapter, { category, output }));
    const python = 'pydevd: Error while evaluating expression in conditional breakpoint: n +\n  File "<string>", line 1\n    n +\nSyntaxError: invalid syntax\n\n';
    assert.deepEqual(said('python', 'important', python), { condition: 'n +', text: 'SyntaxError: invalid syntax', isBroken: true });
    assert.deepEqual(said('node', 'stderr', 'Breakpoint condition error: nobody is not defined\n'), { condition: '', text: 'nobody is not defined', isBroken: false });
    assert.deepEqual(said('node', 'stderr', 'Syntax error setting breakpoint with condition "n +" on line 4: Unexpected token \';\''), { condition: 'n +', text: 'Unexpected token \';\'', isBroken: true });
    // A program may print the same words, and another debugger means nothing by them.
    assert.equal(said('node', 'stdout', 'Breakpoint condition error: nobody is not defined\n'), null);
    assert.equal(said('go', 'stderr', 'Breakpoint condition error: nobody is not defined\n'), null);
    assert.equal(said('python', 'important', 'pydevd: something else'), null);
});

test('Delve stops because of a condition, and that is no error of the program', () => {
    const text = 'error evaluating expression: could not find symbol value for nobody';
    assert.equal(ADAPTERS.failedCondition('go', { reason: 'exception', text }), 'could not find symbol value for nobody');
    assert.equal(ADAPTERS.failedCondition('go', { reason: 'exception', text: 'runtime error: index out of range [3] with length 3' }), '');
    assert.equal(ADAPTERS.failedCondition('python', { reason: 'exception', text }), '');
    assert.equal(ADAPTERS.failedCondition('go', { reason: 'step' }), '');
});

test('the text of a log point comes without what Delve puts before it', () => {
    const said = (output, more) => ADAPTERS.saidText('go', { category: 'stdout', source: { path: '/workspace/main.go' }, output, ...more });
    assert.equal(said('> [Go 1]: n is 101\n'), 'n is 101\n');
    assert.equal(said('> [Go 19]: n is 101\n'), '[Go 19] n is 101\n');
    // What the program itself prints has no place in the code.
    assert.equal(said('> [Go 1]: n is 101\n', { source: null }), '> [Go 1]: n is 101\n');
});

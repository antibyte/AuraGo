// What each kind of program is started with in the debugger, word for word, and why another one is not. That the real debuggers
// take these launches is in ui/testdata/code-studio-debug and was tried in the image of Code Studio.
// Run: node --test ui/js/desktop/apps/code-studio/debug-launch.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { spawnSync } = require('node:child_process');
const { pureModel } = require('./commands.fixture.cjs');

const RUN = ['run-codes.js', 'hidden-signs.js', 'fingerprint.js', 'run-model.js'];
const PARTS = ['debug-launch-words.js', 'debug-shell-line.js', 'command-needs.js', ...RUN, 'debug-launch-go.js', 'debug-launch-python.js', 'debug-launch-node.js'];
const LAUNCH = pureModel('debug-launch.js', ...PARTS);
const PYTHON = pureModel('debug-launch-python.js', 'debug-launch-words.js');
const GO = pureModel('debug-launch-go.js', 'debug-launch-words.js');
const plain = value => JSON.parse(JSON.stringify(value));

const PROJECTS = {
    orbit: { dir: 'orbit', kinds: ['go'], module: 'example.com/orbit', environment: '', scripts: [], python: null },
    py: { dir: 'py', kinds: ['python'], module: '', environment: '', scripts: [], python: { scripts: [] } },
    env: { dir: 'env', kinds: ['python'], module: '', environment: '.venv', scripts: [], python: { scripts: [{ name: 'shop', target: 'shop:main' }] } },
    web: { dir: 'web', kinds: ['node'], module: '', environment: '', python: null, scripts: [{ name: 'dev', command: 'vite --host' }, { name: 'start', command: 'node src/main.js' }, { name: 'api', command: 'go run ./api' }, { name: 'up', command: 'docker compose up' }, { name: 'again', command: 'npm run api' }, { name: 'round', command: 'npm run round' }] }
};
const contextOf = (name, more = {}) => ({ label: 'x', dir: '/workspace/' + name, folder: '/workspace/' + name, project: PROJECTS[name] || null, ...more });
const lineOf = (name, line, more) => plain(LAUNCH.launchOfLine(line, contextOf(name, more)));

const GO_ALL = { request: 'launch', name: 'x', cwd: '/workspace/orbit', args: [], mode: 'debug', outputMode: 'remote', hideSystemGoroutines: true };
const PY_ALL = { request: 'launch', name: 'x', cwd: '/workspace/py', args: [], python: ['python3'], console: 'internalConsole', redirectOutput: true, subProcess: false };
const NODE_ALL = {
    request: 'launch', name: 'x', cwd: '/workspace/web', args: [], console: 'internalConsole', outputCapture: 'std', sourceMaps: true, skipFiles: ['<node_internals>/**', '**/node_modules/**'],
    resolveSourceMapLocations: ['/workspace/**', '!**/node_modules/**'], __workspaceFolder: '/workspace/web'
};

/* ---- What can be debugged ---- */

const go = (line, more) => [line, 'orbit', 'go', { ...GO_ALL, ...more }];
const py = (line, more, name = 'py') => [line, name, 'python', { ...PY_ALL, cwd: '/workspace/' + name, ...more }];
const js = (line, more) => [line, 'web', 'node', { ...NODE_ALL, ...more }];
const VENV = ['/workspace/env/.venv/bin/python'];
const SHELL = line => ({ runtimeExecutable: '/bin/sh', runtimeArgs: ['-c', line] });

const LINES = [
    go('go run .', { program: '/workspace/orbit' }),
    go('go run ./cmd/orbit --all "a b" -- -x', { program: '/workspace/orbit/cmd/orbit', args: ['--all', 'a b', '--', '-x'] }),
    go('go run example.com/orbit/cmd/orbit', { program: '/workspace/orbit/cmd/orbit' }),
    go('go run tools/version.go -v', { program: '/workspace/orbit/tools/version.go', args: ['-v'] }),
    go('go run main.go util.go a', { program: '/workspace/orbit', args: ['a'] }),
    go("go run -race -tags 'extra more' --ldflags '-s -w -X main.version=1.2' -trimpath -v -gcflags=-m ./cmd/orbit", { program: '/workspace/orbit/cmd/orbit', buildFlags: ['-race', '-tags=extra more', '-ldflags=-X main.version=1.2'] }),
    go('go run -ldflags="-s -w" .', { program: '/workspace/orbit' }),
    go('go run -C cmd/orbit . a', { program: '/workspace/orbit/cmd/orbit', cwd: '/workspace/orbit/cmd/orbit', args: ['a'] }),
    go('go -C cmd run ./orbit', { program: '/workspace/orbit/cmd/orbit', cwd: '/workspace/orbit/cmd' }),
    go('PORT=8080 NAME="a b" exec env MODE=x go run .', { program: '/workspace/orbit', env: { PORT: '8080', NAME: 'a b', MODE: 'x' } }),
    go('/usr/local/go/bin/go run "./Mein Ordner/größe"', { program: '/workspace/orbit/Mein Ordner/größe' }),
    go('go test ./internal/store', { mode: 'test', program: '/workspace/orbit/internal/store', cwd: '/workspace/orbit/internal/store', args: ['-test.v'] }),
    go("go test -tags extra ./internal/store -count=1 -timeout 5m -run '^TestA$' -race -update -args -x y", {
        mode: 'test', program: '/workspace/orbit/internal/store', cwd: '/workspace/orbit/internal/store', buildFlags: ['-tags=extra', '-race'], args: ['-test.v', '-test.count=1', '-test.run=^TestA$', '-update', '-x', 'y']
    }),
    go('go test', { mode: 'test', program: '/workspace/orbit', args: ['-test.v'] }),

    py('python3 main.py --all "a b"', { program: '/workspace/py/main.py', args: ['--all', 'a b'] }),
    py('python -u -X dev -W ignore ./app/main.py -c', { program: '/workspace/py/app/main.py', python: ['python', '-u', '-X', 'dev', '-W', 'ignore'], args: ['-c'] }),
    py('python3 -um http.server 8000', { module: 'http.server', python: ['python3', '-u'], args: ['8000'] }),
    py('python3 ./-c', { program: '/workspace/py/-c' }),
    py('python3 -m unittest tests.test_main', { module: 'unittest', args: ['tests.test_main'] }),
    py('pytest tests/test_main.py -k "a or b"', { module: 'pytest', args: ['tests/test_main.py', '-k', 'a or b'] }),
    py('python3 -m pytest --cov=src -n auto -x', { module: 'pytest', args: ['--cov=src', '-x', '--no-cov', '-n0'] }),
    py('/usr/bin/python3.12 main.py', { program: '/workspace/py/main.py', python: ['/usr/bin/python3.12'] }),
    py('uvicorn main:app --port 8000', { module: 'uvicorn', args: ['main:app', '--port', '8000'] }),
    py('.venv/bin/python main.py', { program: '/workspace/env/main.py', python: VENV }, 'env'),
    py('.venv/bin/uvicorn main:app --reload --reload-dir src --workers 4', { module: 'uvicorn', python: VENV, args: ['main:app'] }, 'env'),
    py('flask --app main run --debug', { module: 'flask', python: VENV, args: ['--app', 'main', 'run', '--debug', '--no-reload'] }, 'env'),
    py('django-admin runserver', { module: 'django', python: VENV, args: ['runserver', '--noreload'] }, 'env'),
    py('.venv/bin/python manage.py runserver 127.0.0.1:8000', { program: '/workspace/env/manage.py', python: VENV, args: ['runserver', '127.0.0.1:8000', '--noreload'] }, 'env'),
    py('.venv/bin/python manage.py migrate', { program: '/workspace/env/manage.py', python: VENV, args: ['migrate'] }, 'env'),
    py('fastapi dev main.py', { module: 'fastapi', python: VENV, args: ['dev', 'main.py', '--no-reload'] }, 'env'),
    py('streamlit run app.py', { module: 'streamlit', python: VENV, args: ['run', 'app.py'] }, 'env'),
    py('celery -A shop worker -P solo', { module: 'celery', python: VENV, args: ['-A', 'shop', 'worker', '-P', 'solo'] }, 'env'),
    py('.venv/bin/shop --port 1', { program: '/workspace/env/.venv/bin/shop', python: VENV, args: ['--port', '1'] }, 'env'),
    py('shop', { program: '/workspace/env/.venv/bin/shop', python: VENV }, 'env'),
    py('uv run python main.py', { program: '/workspace/env/main.py', python: VENV }, 'env'),
    py('uv run main.py a', { program: '/workspace/env/main.py', python: VENV, args: ['a'] }, 'env'),
    py('poetry run pytest -q', { module: 'pytest', python: VENV, args: ['-q'] }, 'env'),

    js('node src/main.js --all "a b"', { program: '/workspace/web/src/main.js', args: ['--all', 'a b'] }),
    js('node --inspect=0.0.0.0 --env-file .env --max-old-space-size=100 src/main.js -x', { program: '/workspace/web/src/main.js', args: ['-x'], runtimeArgs: ['--env-file', '.env', '--max-old-space-size=100'] }),
    js('tsx src/typed.ts', { program: '/workspace/web/src/typed.ts', runtimeExecutable: 'tsx' }),
    js('node_modules/.bin/tsx src/typed.ts', { program: '/workspace/web/src/typed.ts', runtimeExecutable: '/workspace/web/node_modules/.bin/tsx' }),
    js('tsx watch src/typed.ts', { runtimeExecutable: 'tsx', runtimeArgs: ['watch', 'src/typed.ts'] }),
    js('node --watch src/main.js', { runtimeExecutable: 'node', runtimeArgs: ['--watch', 'src/main.js'] }),
    js('node -e "1"', { runtimeExecutable: 'node', runtimeArgs: ['-e', '1'] }),
    js('npm run start -- --port "1 2"', { runtimeExecutable: 'npm', runtimeArgs: ['run', 'start', '--', '--port', '1 2'] }),
    js('pnpm dev', { runtimeExecutable: 'pnpm', runtimeArgs: ['dev'] }),
    js('yarn run start', { runtimeExecutable: 'yarn', runtimeArgs: ['run', 'start'] }),
    js('npx tsx src/typed.ts', { runtimeExecutable: 'npx', runtimeArgs: ['tsx', 'src/typed.ts'] }),
    js('NODE_ENV=x npm run start', { runtimeExecutable: 'npm', runtimeArgs: ['run', 'start'], env: { NODE_ENV: 'x' } }),
    js('cd src && node main.js | tee "$LOG"', SHELL('cd src && node main.js | tee "$LOG"')),
    js('vite --host', SHELL('vite --host')),
    js('./start.sh', SHELL('./start.sh')),
    ['cd web && npm run dev', '', 'node', { ...NODE_ALL, cwd: '/workspace', __workspaceFolder: '/workspace', ...SHELL('cd web && npm run dev') }]
];

test('each line that can be debugged has exactly this launch', () => {
    for (const [line, name, adapter, launch] of LINES) {
        const context = name ? {} : { dir: '/workspace', folder: '/workspace' };
        const found = lineOf(name, line, context);
        assert.deepEqual(found.launch, launch, line);
        assert.deepEqual([found.adapter, found.cwd], [adapter, name ? '/workspace/' + name : '/workspace'], line);
    }
});

test('hostile words arrive as one argument, whatever is in them', t => {
    const words = ["it's", '$(id)', '`id`', '; rm -rf /', '--inspect-brk', '-c', '', 'a\nb', '{{name}}', '<img onerror=1>', String.fromCodePoint(0x202e) + 'gpj.exe', '../../etc'];
    const quoted = words.map(word => `'${word.replaceAll("'", String.raw`'\''`)}'`).join(' ');
    [['orbit', 'go run . '], ['py', 'python3 main.py ']].forEach(([name, start]) => assert.deepEqual(lineOf(name, start + quoted).launch.args, words));
    assert.deepEqual(lineOf('web', 'node main.js ' + quoted.replace(" '' ", ' ')).launch.args, words.filter(Boolean));
    assert.deepEqual(lineOf('web', 'npm run start -- ' + quoted).launch.runtimeArgs, ['run', 'start', '--', ...words]);
    assert.deepEqual(lineOf('orbit', `A='${words[1]}' go run .`).launch.env, { A: '$(id)' });
    // js-debug would take the empty one out of args, so a shell hands them on. This is what a real one makes of its line.
    const { launch, look } = lineOf('web', 'node --inspect src/main.js ' + quoted, { dir: '/workspace/web/a' });
    assert.deepEqual([launch.runtimeExecutable, launch.runtimeArgs[0], launch.args, look], ['/bin/sh', '-c', [], '/workspace/web/a/src/main.js']);
    const sh = spawnSync('sh', ['-c', launch.runtimeArgs[1].replace(/^node /, "printf '%s\\0' ")], { encoding: 'utf8' });
    if (sh.error) return t.diagnostic('NOT CHECKED: there is no sh on this computer');
    assert.deepEqual(sh.stdout.split('\0').slice(0, -1), ['./src/main.js', ...words]);
    return undefined;
});

test('the entry has its own folder and variables, and those of the line count more', () => {
    const found = lineOf('orbit', 'A=2 go run ../cmd/orbit', { dir: '/workspace/orbit/sub', env: { A: '1', B: 'secret' }, label: 'Server' });
    assert.deepEqual(found, { adapter: 'go', cwd: '/workspace/orbit', notes: [], look: '/workspace/orbit/cmd/orbit/main.go', launch: { ...GO_ALL, name: 'Server', cwd: '/workspace/orbit/sub', program: '/workspace/orbit/cmd/orbit', env: { A: '2', B: 'secret' } } });
});

test('steps go into libraries when they shall', () => {
    assert.equal(lineOf('py', 'python3 main.py', { libraries: true }).launch.justMyCode, false);
    const { launch } = lineOf('web', 'node main.js', { libraries: true });
    assert.deepEqual([launch.skipFiles, launch.resolveSourceMapLocations], [['<node_internals>/**'], undefined]);
});

test('what is different while debugging is said', () => {
    const notes = (name, line) => lineOf(name, line).notes.map(({ key }) => key.replace('codeStudio.', ''));
    const RELOAD = ['debugReloadOff'];
    [['env', 'uvicorn main:app --reload', RELOAD], ['env', 'uvicorn main:app', []], ['env', 'uvicorn main:app --workers 2', ['debugOneWorker']], ['env', 'flask run --debug', RELOAD], ['env', 'FLASK_DEBUG=1 flask run', RELOAD], ['env', 'flask run', []],
        ['env', 'flask run --debug --no-reload', []], ['env', 'fastapi dev a.py', RELOAD], ['env', 'fastapi run a.py', []], ['env', 'python manage.py runserver', RELOAD], ['env', 'python manage.py runserver --noreload', []], ['env', 'python manage.py test', []],
        ['web', 'npm run dev', ['debugNotBrowser']], ['web', 'npm run start', []], ['web', 'npx vite', ['debugNotBrowser']], ['web', 'cd a && next dev', ['debugNotBrowser']]
    ].forEach(([name, line, wanted]) => assert.deepEqual(notes(name, line), wanted, line));
});

/* ---- What cannot ---- */

test('everything else has a reason and a way on', () => {
    const cases = [
        ['orbit', 'make build', 'debugNoMake', undefined, ['run']], ['orbit', 'cargo run', 'debugNoLanguage', { language: 'Rust' }, ['run']], ['orbit', 'gcc a.c && ./a.out', 'debugNoLanguage', { language: 'C' }, ['run']], ['orbit', 'g++ a.cpp', 'debugNoLanguage', { language: 'C++' }, ['run']],
        ['orbit', 'wasbas-dev run .', 'debugNoWasBas', undefined, ['run']], ['orbit', 'docker compose up', 'debugNoContainer', undefined, ['run']], ['web', 'bun run dev', 'debugNoBun', undefined, ['run']], ['web', 'cd a && bun dev', 'debugNoBun', undefined, ['run']],
        ['web', 'npm run up', 'debugNoContainer', undefined, ['run']], ['env', 'gunicorn a:app', 'debugNoChildren', undefined, ['run']], ['env', 'celery -A a worker', 'debugNoChildren', undefined, ['run']], ['env', 'python -m celery -A a worker -c 4', 'debugNoChildren', undefined, ['run']],
        ['orbit', 'go run . > log', 'debugShellPart', { part: '>' }, ['edit', 'run']], ['py', 'python3 main.py $HOME', 'debugShellPart', { part: '$HOME' }, ['edit', 'run']], ['py', 'cd a && python3 main.py', 'debugShellPart', { part: '&&' }, ['edit', 'run']],
        ['web', 'npm run build && go run .', 'debugShellPart', { part: '&&' }, ['edit', 'run']], ['orbit', 'a\nb', 'debugShellLines', undefined, ['edit', 'run']], ['web', "node 'a", 'debugShellOpen', undefined, ['edit', 'run']], ['web', 'A=1', 'debugShellEmpty', undefined, ['edit']],
        ['orbit', 'go build ./...', 'debugNoProgramIn', { part: 'go build' }, ['edit', 'run']], ['orbit', 'go run', 'debugNoProgramIn', { part: 'go run' }, ['edit', 'run']], ['web', 'npm install', 'debugNoProgramIn', { part: 'npm install' }, ['edit', 'run']], ['web', 'node', 'debugNoProgramIn', { part: 'node' }, ['edit', 'run']],
        ['py', 'python3', 'debugNoProgramIn', { part: 'python3' }, ['edit', 'run']], ['py', 'python3 -c "print(1)"', 'debugShellPart', { part: '-c' }, ['edit', 'run']], ['orbit', 'go run -exec sudo .', 'debugShellPart', { part: '-exec' }, ['edit', 'run']],
        ['orbit', 'go run example.com/other/x@latest', 'debugNotInWorkspace', { part: 'example.com/other/x@latest' }, ['edit', 'run']], ['orbit', 'go run ../../etc', 'debugNotInWorkspace', { part: '../../etc' }, ['edit', 'run']], ['py', 'python3 /etc/x.py', 'debugNotInWorkspace', { part: '/etc/x.py' }, ['edit', 'run']],
        ['orbit', './server', 'debugUnknownProgram', { part: 'server' }, ['edit', 'run']], ['py', 'uv run main.py', 'debugNoEnvironment', { tool: 'uv' }, ['edit', 'run']], ['py', 'conda run python main.py', 'debugUnknownProgram', { part: 'conda' }, ['edit', 'run']]
    ];
    for (const [name, line, key, vars, ways] of cases) {
        const { reason, ways: offered, launch } = lineOf(name, line);
        assert.deepEqual([reason && reason.key, reason && reason.vars, offered, launch], ['codeStudio.' + key, vars, ways, undefined], line);
    }
    const several = lineOf('orbit', 'go test ./...');
    assert.deepEqual([several.reason.key, several.packages], ['codeStudio.debugWhichPackage', null]);
    assert.deepEqual(lineOf('orbit', 'go test ./a ./b').packages, ['/workspace/orbit/a', '/workspace/orbit/b']);
});

test('a script of npm that starts another language is debugged as that', () => {
    const API = { ...GO_ALL, cwd: '/workspace/web', program: '/workspace/web/api' };
    assert.deepEqual(lineOf('web', 'npm run api').launch, API);
    assert.deepEqual(lineOf('web', 'npm run again').launch, API, 'behind another script');
    assert.deepEqual(lineOf('web', "npm run api -- --port 3 'a b'").launch.args, ['--port', '3', 'a b']);
    assert.deepEqual(lineOf('web', 'npm run api -v x').launch.args, ['x'], 'npm keeps its own options');
    assert.deepEqual(lineOf('web', 'yarn api -v x').launch.args, ['-v', 'x']);
    assert.deepEqual(lineOf('web', 'npm run round').reason, undefined, 'a script that starts itself ends here too');
    assert.deepEqual(plain(LAUNCH.launchOfLine('npm run api', { ...contextOf('web'), project: { ...PROJECTS.web, scripts: [...PROJECTS.web.scripts, { name: 'preapi', command: 'make' }] } })).notes, [{ key: 'codeStudio.debugNoPre', text: 'The script “{{name}}” does not run first when debugging.', vars: { name: 'preapi' } }]);
});

/* ---- Files ---- */

test('a file of each language', () => {
    const file = (path, language, text = '', mains = 1) => plain(LAUNCH.launchOfFile({ path: '/workspace/' + path, language, text, mains }, contextOf(path.split('/')[0])));
    const MAIN = '// Hello.\npackage main\n\nfunc main() {}\n';
    assert.deepEqual(file('orbit/cmd/orbit/main.go', 'go', MAIN).launch, { ...GO_ALL, program: '/workspace/orbit/cmd/orbit' });
    assert.equal(file('orbit/tools/a.go', 'go', MAIN, 2).launch.program, '/workspace/orbit/tools/a.go', 'two programs in one folder');
    ['ignore', 'windows', 'tools && !linux', '!(linux || darwin)', 'extra'].forEach(tag => assert.equal(file('orbit/tools/a.go', 'go', `//go:build ${tag}\n\n${MAIN}`).launch.program, '/workspace/orbit/tools/a.go', tag));
    ['linux', '!windows', 'amd64 || arm64', 'go1.22 && unix'].forEach(tag => assert.equal(file('orbit/tools/a.go', 'go', `//go:build ${tag}\n\n${MAIN}`).launch.program, '/workspace/orbit/tools', tag));
    assert.equal(file('orbit/store/store.go', 'go', '/*\npackage main\n*/\npackage store\n\nconst s = `\npackage main\n`').reason.key, 'codeStudio.debugNoGoProgram');
    ['Mein Ordner', 'größe', 'a@b'].forEach(name => assert.equal(file(`orbit/${name}/main.go`, 'go', MAIN).launch.program, `/workspace/orbit/${name}/main.go`, 'Go builds no package of this name'));
    assert.equal(plain(LAUNCH.launchOfFile({ path: '/workspace/Mein Ordner/a+b/main.go', language: 'go', text: MAIN, mains: 1 }, { ...contextOf('orbit'), folder: '/workspace/Mein Ordner' })).launch.program, '/workspace/Mein Ordner/a+b');
    assert.equal(file('py/main.go', 'go', MAIN).launch.program, '/workspace/py/main.go', 'there is no go.mod');
    assert.deepEqual(file('py/main.py', 'python').launch, { ...PY_ALL, program: '/workspace/py/main.py' });
    assert.deepEqual(file('env/main.py', 'python').launch.python, VENV);
    assert.deepEqual(file('web/src/main.js', 'javascript').launch, { ...NODE_ALL, program: '/workspace/web/src/main.js' });
    ['a.ts', 'a.tsx', 'a.mts', 'a.cts', 'a.jsx'].forEach(name => assert.deepEqual(file('web/' + name, 'typescript').launch, { ...NODE_ALL, program: '/workspace/web/' + name, runtimeExecutable: 'tsx' }));
    [['a.rs', 'rust', 'debugNoLanguage'], ['a.c', 'c', 'debugNoLanguage'], ['a.bas', 'wasbas', 'debugNoWasBas'], ['a.md', 'markdown', 'debugNoDebugger']].forEach(([name, language, key]) => assert.equal(file(name, language).reason.key, 'codeStudio.' + key));
    assert.deepEqual(plain(LAUNCH.adapterOfFile('/workspace/a_test.go', 'go')), { adapter: 'go', isTest: true });
});

test('the very same start can stop at the beginning', () => {
    const start = (name, line, more) => { const found = lineOf(name, line, more); const first = plain(LAUNCH.startsAtBeginning(found)); return first && [first.launch.stopOnEntry, first.stopAt]; };
    assert.deepEqual(start('orbit', 'go run .'), [undefined, { name: 'main.main' }]);
    [['py', 'python3 main.py'], ['py', 'python3 -m http.server'], ['web', 'node main.js']].forEach(([name, line]) => assert.deepEqual(start(name, line), [true, null]));
    assert.deepEqual(start('web', 'npm run start'), ['./src/main.js', null], 'npm is not the program that is meant');
    assert.deepEqual(start('web', 'npm run start', { dir: '/workspace/web/src/a' }), ['../main.js', null]);
    [['npx tsx -r a.js src/b.ts --x c.js', './src/b.ts'], ['npm exec -- tsx b.ts', './b.ts'], ['nodemon b.js', './b.js'], ['node --watch b.js', './b.js'], ['tsx watch b.ts', './b.ts']].forEach(([line, file]) => assert.deepEqual(start('web', line), [file, null], line));
    [['web', 'npx vite b.js'], ['web', 'node --test b.js'], ['web', 'node -e "1"'], ['web', 'npm run dev'], ['web', 'cd a && node b.js']].forEach(([name, line]) => assert.equal(start(name, line), null, line));
});

test('what a program reads and whether it restarts itself', () => {
    const hint = (adapter, text) => plain(LAUNCH.programHints(text, adapter));
    [['go', 'bufio.NewScanner(os.Stdin)'], ['go', 'fmt.Scanln(&x)'], ['python', 'name = input("x")'], ['python', 'for line in sys.stdin:'], ['node', 'process.stdin.on("data", x)']].forEach(([adapter, text]) => assert.equal(hint(adapter, text).reads, true, text));
    [['go', '// os.Stdin'], ['python', '# input("x")'], ['python', 'self.input(1)'], ['python', 'my_input(1)'], ['node', 'process.stdout']].forEach(([adapter, text]) => assert.equal(hint(adapter, text).reads, false, text));
    [['app.run(debug=True)', true], ['app.run(debug=True, use_reloader=False)', false], ['app.run()', false], ['uvicorn.run("a:b", reload = True)', true], ['# app.run(debug=True)', false]].forEach(([text, wanted]) => assert.equal(hint('python', text).reloads, wanted, text));
});

test('whether pytest counts lines or shares its tests out', () => {
    const settings = texts => plain(PYTHON.pytestSettings(texts));
    const none = { coverage: false, workers: false };
    assert.deepEqual(settings({}), none);
    assert.deepEqual(settings({ 'pytest.ini': '[pytest]\naddopts = -q --cov=src\ntestpaths = tests\n' }), { coverage: true, workers: false });
    assert.deepEqual(settings({ 'pyproject.toml': '[tool.pytest.ini_options]\naddopts = [\n  "--cov=src",\n  "-n", "auto",\n]\ntestpaths = ["x"]\n' }), { coverage: true, workers: true });
    assert.deepEqual(settings({ 'tox.ini': '[pytest]\r\naddopts =\r\n    -x\r\n    -n 4\r\nfoo = --cov\r\n' }), { coverage: false, workers: true });
    assert.deepEqual(settings({ 'setup.cfg': '[tool:pytest]\naddopts = -q\n# addopts = --cov\n[x]\ny = --cov\n', a: null }), none);
});

test('a line of tags that never ends does not hold the page up', () => {
    const text = '//go:build ' + '!('.repeat(100000) + '\npackage main\n';
    assert.equal(GO.isBuiltAlone(text), false);
});

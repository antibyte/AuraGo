// What helps when a tool or the packages of a project are missing.
// Run: node --test ui/js/desktop/apps/code-studio/tools-model.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const M = pureModel('tools-model.js', 'command-needs.js', 'debug-remedies.js');
const project = more => ({ dir: 'shop', kinds: ['node'], manifests: ['package.json'], manager: 'pnpm', locks: [], packages: 'missing', environment: '', dependencies: ['vite'], pythonDependencies: [], python: null, ...more });
const python = more => project({ kinds: ['python'], manifests: ['requirements.txt'], manager: '', packages: '', dependencies: ['flask'], pythonDependencies: ['flask'], ...more });
const toml = (...tables) => ({ name: '', scripts: [], dependencies: [], tables });
const command = (tool, one) => M.remedyFor(tool, { project: one }).command;
const say = (tool, context) => { const { text, action, command: line } = M.remedyFor(tool, context); return [text.key.replace('codeStudio.', ''), action, line].join(' ').trim(); };

test('packages are installed with the manager of the project, in its folder', () => {
    const remedy = M.remedyFor('node-packages', { project: project() });
    assert.deepEqual([remedy.command, remedy.dir, remedy.action, remedy.offline], ['pnpm install', 'shop', 'install', false]);
    assert.equal(M.remedyFor('node-packages', { project: project(), network: false }).offline, true);
    assert.equal(M.remedyFor('node-packages', { project: project(), network: false, remote: true }).offline, false, 'the setting is about the local workspace');
    // A clean installation would delete node_modules and refuse an edited package.json.
    assert.equal(command('node-packages', project({ manager: 'npm', locks: ['package-lock.json'] })), 'npm install');
    assert.equal(say('node-packages', { project: project({ packages: 'installed' }) }), 'toolPackagesAgain install pnpm install');
});

test('when the program that would install them is missing, that comes first', () => {
    assert.equal(say('node-packages', { project: project({ manager: 'bun', locks: ['bun.lock'] }), tools: { bun: false } }), 'toolNotInImage');
    assert.equal(say('node-packages', { project: project({ manager: 'npm' }), tools: { npm: false }, remote: true }), 'toolInstallServer');
    assert.equal(say('python-packages', { project: python(), tools: { python3: false }, remote: true }), 'toolInstallServer');
    assert.match(say('node-packages', { project: project(), tools: { npm: false } }), /^toolNodePackages install/, 'only the one it needs');
});

test('Python: an environment of its own, never the one of the system', () => {
    const fresh = 'python3 -m venv .venv && .venv/bin/python ';
    assert.equal(command('python-packages', python()), fresh + '-m pip install -r requirements.txt');
    assert.equal(command('python-packages', python({ manifests: ['pyproject.toml'], python: toml('build-system', 'project') })), fresh + '-m pip install -e .');
    assert.equal(command('python-packages', python({ manifests: ['pyproject.toml'], python: toml('tool.poetry', 'tool.poetry.dependencies') })), fresh + '-m pip install -e .');
    // With both files the versions come from requirements.txt. The project itself is installed when it is a package.
    assert.equal(command('python-packages', python({ manifests: ['pyproject.toml', 'requirements.txt'], python: toml('build-system', 'project') })), fresh + '-m pip install -r requirements.txt -e .');
    assert.equal(command('python-packages', python({ manifests: ['pyproject.toml', 'requirements.txt'], python: toml('project', 'tool.black') })), fresh + '-m pip install -r requirements.txt');
    // A list of packages without [build-system] is no package that pip could install.
    const listed = command('python-packages', python({ manifests: ['pyproject.toml'], python: toml('project') }));
    assert.ok(listed.startsWith(fresh + '-c "import subprocess, sys, tomllib;') && !listed.includes('-e .'), listed);
    assert.doesNotMatch(listed.slice(listed.indexOf('"') + 1, -1), /["$`\\]/, 'one text for the shell');
});

test('Python: an environment that is there is only emptied when it is known to be broken', () => {
    const pip = '{ venv/bin/python -m pip --version || venv/bin/python -m ensurepip; }';
    assert.equal(command('python-packages', python({ environment: 'venv' })), pip + ' && venv/bin/python -m pip install -r requirements.txt');
    assert.equal(say('pytest', { project: python({ environment: 'venv' }) }), `toolPytest install ${pip} && venv/bin/python -m pip install pytest`);
    const broken = python({ environment: '.venv', trouble: { packages: 'python', why: 'python' } });
    assert.equal(M.lacksPackages(broken, 'python'), true);
    assert.equal(say('python-packages', { project: broken }), 'toolPythonBroken install { .venv/bin/python -m pip --version || .venv/bin/python -m ensurepip || python3 -m venv --clear .venv; }'
        + ' && .venv/bin/python -m pip install -r requirements.txt');
});

test('pytest does not take the place of the packages of the project', () => {
    assert.equal(command('pytest', python()), 'python3 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt && .venv/bin/python -m pip install pytest');
    assert.equal(command('pytest', python({ pythonDependencies: [] })), 'python3 -m venv .venv && .venv/bin/python -m pip install pytest');
});

test('what the runs tell: an installation that failed, and an environment that does not start', () => {
    const setups = { node: 'shop|setup:node-packages', python: 'shop|setup:python-packages' };
    const setup = (packages, state, exit_code) => ({ task: true, entry: setups[packages], state, exit_code, dir: 'shop', program: 'npm' });
    const start = (program, exit_code, dir = 'shop') => ({ task: false, entry: '', state: 'exited', exit_code, dir, program });
    const one = python({ environment: '.venv' });
    const tell = (...runs) => { const trouble = M.packagesTrouble(one, runs, setups); return trouble ? [trouble.packages, trouble.why].join(' ') : ''; };
    assert.equal(tell(), '');
    assert.equal(tell(setup('python', 'exited', 1)), 'python unfinished', '.venv is there, its packages are not');
    assert.equal(tell(setup('node', 'stopped')), 'node unfinished');
    assert.equal(tell(setup('node', 'failed'), setup('node', 'exited', 0)), '', 'it was never started, so nothing has changed');
    assert.equal(tell(setup('node', 'running'), setup('node', 'exited', 1)), 'node unfinished', 'the next one has not ended yet');
    assert.equal(tell(setup('python', 'exited', 0), start('.venv/bin/python', 127), setup('python', 'exited', 1)), '', 'the newest one counts');
    assert.equal(tell(start('.venv/bin/python3.13', 127)), 'python python');
    assert.equal(tell(start('.venv/bin/flask', 127)), 'python program');
    assert.equal(tell(start('.venv/bin/python', 1), start('.venv/bin/python', 127)), '', 'it starts again');
    assert.equal(tell(start('python3', 127), start('.venv/bin/python', 127, 'other')), '');
    const unfinished = python({ environment: '.venv', trouble: { packages: 'python', why: 'unfinished' } });
    assert.equal(M.lacksPackages(unfinished, 'python'), true);
    assert.match(say('python-packages', { project: unfinished }), /^toolUnfinished install \{ .* \|\| python3 -m venv --clear \.venv; \} && /);
    assert.match(say('node-packages', { project: project({ packages: 'installed', trouble: { packages: 'node', why: 'unfinished' } }) }), /^toolUnfinished install pnpm install$/);
    assert.match(say('python-packages', { project: python({ environment: '.venv', trouble: { packages: 'python', why: 'program' } }) }), /^toolPythonProgram install /);
});

test('what is missing in a project, only when it is certain', () => {
    const lacks = one => ['node', 'python'].filter(kind => M.lacksPackages(one, kind)).join(' ');
    const both = project({ kinds: ['node', 'python', 'go'], pythonDependencies: ['flask'] });
    assert.deepEqual([project(), project({ packages: '' }), project({ packages: 'installed' }), python(), python({ environment: '.venv' }), python({ pythonDependencies: [] }), both, project({ kinds: ['node', 'python'] }), null].map(lacks),
        ['node', '', '', 'python', '', '', 'node python', 'node', '']);
    assert.deepEqual(['npm run dev', 'python3 app.py', 'go run .', 'make', 'sh run.sh'].map(line => M.missingPackages(both, line)), ['node', 'python', '', '', ''], 'a matter of the command');
    assert.deepEqual([M.missingPackages(project({ packages: 'installed' }), 'npm run dev'), M.missingPackages(project(), 'python3 app.py'), M.missingPackages(null, 'npm run dev')], ['', '', '']);
    const after = [['make dev', 'vite'], ['sh run.sh', 'flask'], ['./dev.sh', 'vite'], ['make', 'gcc'], ['make', 'go'], ['go run .', 'gcc'], ['makeup', 'vite'], ['npm run dev', 'vite']];
    assert.deepEqual(after.map(pair => M.packagesOfMissing(both, ...pair)), ['node', 'node', 'node', '', '', '', '', 'node'], 'what make has not found can be one of the packages');
});

test('Rust: a pinned installer that is checked before it runs, for both kinds of computers', () => {
    const { command: line, note, action, dir } = M.remedyFor('cargo', { setups: { cargo: M.RUST_SETUP }, project: project() });
    assert.equal(action, 'install');
    assert.equal(dir, '', 'one installation for all projects');
    assert.deepEqual([note.key, note.vars.download > 0, note.vars.space > note.vars.download], ['codeStudio.toolRustNote', true, true], 'the size is named before');
    const steps = line.split('\n');
    const at = text => steps.findIndex(step => step.includes(text));
    assert.equal(steps[0], 'set -eu', 'the first step that fails ends it');
    assert.ok(at('curl ') < at('sha256sum --check') && at('sha256sum --check') < at('chmod +x') && at('chmod +x') < at('-y --no-modify-path'));
    assert.match(line, /static\.rust-lang\.org\/rustup\/archive\/1\.29\.4\/\$arch-unknown-linux-gnu\/rustup-init/);
    assert.match(line, /\nx86_64=dd881cd289f588cae10e098b675fe77e2dc66cba7246a2ef2381f33a0f363c13\n[^]*x86_64\) arch=x86_64 sum=\$x86_64 ;;/);
    assert.match(line, /\naarch64=62688ed6e38d7331725d3d7d6029811188350be85d74f07f6edf22929a8a9125\n[^]*aarch64 \| arm64\) arch=aarch64 sum=\$aarch64 ;;/);
    assert.match(line, /--profile minimal --component rustfmt,clippy --default-toolchain 1\.101\.0$/);
    // Containers from before have no CARGO_HOME. The installer takes the home folder by itself.
    assert.doesNotMatch(line, /CARGO_HOME|RUSTUP_HOME/);
    assert.equal(say('cargo', { setups: { cargo: M.RUST_SETUP }, remote: true }), 'toolInstallServer', 'nothing is guessed about a server');
    assert.equal(M.remedyFor('cargo', { setups: { cargo: M.RUST_SETUP }, network: false }).offline, true);
});

test('nothing is promised that does not work in this workspace, and never sudo', () => {
    assert.equal(say('go'), 'toolNotInImage');
    assert.equal(say('go', { outdated: true }), 'toolNewerImage');
    assert.equal(say('go', { outdated: true, renewable: true }), 'toolNewerImage renew');
    assert.equal(say('go', { remote: true, outdated: true, renewable: true }), 'toolInstallServer');
    assert.equal(say('wasbas_dev'), 'toolNewerImage', 'without a newer image there is nothing to press');
    assert.equal(say('wasbas_dev', { renewable: true }), 'toolNewerImage renew');
    assert.equal(say('wasbas_dev', { remote: true }), 'toolWasbasSource');
    assert.equal(say('docker'), 'toolNoDocker');
    assert.equal(say('docker', { remote: true }), 'toolInstallServer');
    assert.equal(say('bun', { project: project() }), 'toolNpmWorks');
    assert.equal(say('bun', { project: project({ locks: ['bun.lock'] }) }), 'toolNotInImage');
    const contexts = [true, false].flatMap(remote => [project(), python(), python({ environment: 'venv', trouble: { packages: 'python', why: 'python' } }), python({ manifests: ['pyproject.toml'], python: toml('project') }), null]
        .map(one => ({ remote, project: one, setups: { cargo: M.RUST_SETUP }, outdated: true, renewable: true })));
    for (const tool of [...Object.keys(M.TOOLS), 'node-packages', 'python-packages', 'new-thing']) {
        for (const context of contexts) assert.doesNotMatch(M.remedyFor(tool, context).command, /sudo|\bapt|\bdnf|\bapk\b/, tool);
    }
});

test('the tool behind a program', () => {
    assert.deepEqual(['go', '/usr/bin/python3', 'pip', 'wasbas-dev', 'npx', 'gcc', 'ls', ''].map(M.toolOfProgram), ['go', 'python3', 'python3', 'wasbas_dev', 'npm', '', '', '']);
});

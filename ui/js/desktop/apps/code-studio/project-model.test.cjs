// Which projects a workspace holds, and what their manifests say.
// Run: node --test ui/js/desktop/apps/code-studio/project-model.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const M = pureModel('project-model.js');
const plain = value => JSON.parse(JSON.stringify(value));
const dirs = paths => M.findProjects(paths).map(project => project.dir);
const describe = (paths, texts, facts, dir = '') => plain(M.describeProject(M.findProjects(paths).find(project => project.dir === dir), texts, facts));
const targets = text => Array.from(M.makeTargets(text));

test('five projects in folders, none out of the code of others', () => {
    const paths = ['README.md', 'orbit/go.mod', 'orbit/cmd/orbit/main.go', 'orbit/vendor/x/go.mod', 'web/package.json', 'web/node_modules/vite/package.json', 'web/dist/package.json',
        'data/pyproject.toml', 'data/.venv/lib/x/pyproject.toml', 'cli/Cargo.toml', 'cli/target/package/x/Cargo.toml', 'games/maze/main.bas', 'a/b/c/d/e/package.json', 'a/b/c/d/e/f/package.json'];
    assert.deepEqual(plain(dirs(paths)), ['a/b/c/d/e', 'cli', 'data', 'games/maze', 'orbit', 'web']);
    const orbit = M.findProjects(paths).find(project => project.dir === 'orbit');
    assert.deepEqual(plain([orbit.kinds, orbit.manifests, orbit.files]), [['go'], ['go.mod'], ['cmd/orbit/main.go']]);
});

test('names may be listings and Windows paths; an app counts only in its place', () => {
    assert.deepEqual(plain(dirs([{ path: '/workspace/go.mod', type: 'file' }, { path: '/workspace/web/package.json', type: 'directory' }, 'tools\x5cx\x5cgo.mod'])), ['', 'tools/x']);
    const found = plain(M.findProjects(['Apps/list/manifest.json', 'Apps/list/package.json', 'web/manifest.json', 'Apps/manifest.json', 'maze/src/main.bas']));
    assert.deepEqual(found.map(project => [project.dir, project.kinds.join(), project.manifests.join()]), [['Apps/list', 'node,app', 'manifest.json,package.json'], ['maze', 'wasbas', 'src/main.bas']]);
    for (const none of [null, undefined, '', 'go.mod', []]) assert.deepEqual(plain(dirs(none)), []);
});

test('of too many projects those close to the root stay', () => {
    const paths = Array.from({ length: 80 }, (_, i) => `packages/group/p${i}/package.json`).concat('package.json', 'zoo/go.mod');
    const found = plain(dirs(paths));
    assert.equal(found.length, 50);
    assert.deepEqual([found[0], found.at(-1)], ['', 'zoo']);
});

test('a file belongs to the deepest project around it', () => {
    const projects = M.findProjects(['go.mod', 'web/package.json', 'web/tools/go.mod']);
    const of = path => { const project = M.projectOf(path, projects); return project && project.dir; };
    assert.deepEqual(['main.go', 'web/src/app.ts', 'web/tools/x/main.go', 'website/x.js', '/workspace/web/package.json'].map(of), ['', 'web', 'web/tools', '', 'web']);
    assert.equal(M.projectOf('a.js', M.findProjects(['web/package.json'])), null);
});

test('the manager: the field, then the lock file, also of a folder above', () => {
    assert.equal(M.packageManager({ packageManager: 'pnpm@9.1.0+sha512.x' }, ['yarn.lock']), 'pnpm');
    assert.equal(M.packageManager({ packageManager: 'evil; rm x' }, ['yarn.lock']), 'yarn');
    assert.equal(M.packageManager(null, ['package-lock.json', 'bun.lockb']), 'bun');
    assert.equal(M.packageManager({}, []), 'npm');
    const paths = ['pnpm-lock.yaml', 'package.json', 'packages/web/package.json', 'packages/old/package.json', 'packages/old/yarn.lock'];
    const manager = dir => describe(paths, { 'package.json': '{}' }, {}, dir).manager;
    assert.deepEqual(['', 'packages/web', 'packages/old'].map(manager), ['pnpm', 'pnpm', 'yarn']);
});

test('package.json: names, scripts in their order, and what a script can never be', () => {
    const text = '\uFEFF' + JSON.stringify({ name: '@acme/shop', scripts: { test: 'vitest', dev: 'vite', empty: ' ', number: 3 }, dependencies: { react: '1' }, devDependencies: { vitest: '1', react: '1' } }).replace(/,/g, ',\r\n');
    const project = describe(['package.json'], { 'package.json': text }, { folders: ['src'] });
    assert.equal(project.name, 'shop');
    assert.deepEqual(project.scripts, [{ name: 'test', command: 'vitest' }, { name: 'dev', command: 'vite' }]);
    assert.deepEqual([project.dependencies, project.packages, project.broken], [['react', 'vitest'], 'missing', []]);
    for (const scripts of ['"x"', '[]', '["dev"]', 'null', '5']) assert.deepEqual(describe(['package.json'], { 'package.json': `{"scripts":${scripts}}` }).scripts, [], scripts);
    const odd = describe(['package.json'], { 'package.json': '{"name":{},"scripts":{"__proto__":"a","constructor":"b"},"dependencies":[1],"packageManager":{}}' });
    assert.deepEqual([odd.name, odd.scripts.map(script => script.name), odd.dependencies, odd.manager], ['', ['__proto__', 'constructor'], [], 'npm']);
});

test('packages: there, missing, not needed, or not known', () => {
    const of = (text, facts) => describe(['package.json'], { 'package.json': text }, facts).packages;
    const needs = '{"dependencies":{"a":"1"}}';
    assert.deepEqual([of(needs, { folders: ['node_modules'] }), of(needs, { folders: [] }), of(needs, { folders: [], above: true }), of(needs), of('{}', { folders: [] }), of('{', { folders: [] })], ['installed', 'missing', 'installed', '', 'none', '']);
});

test('broken and too large manifests are named, and nothing throws', () => {
    const paths = ['package.json', 'go.mod', 'Cargo.toml', 'pyproject.toml', 'Makefile'];
    const project = describe(paths, { 'package.json': '{"scripts":', 'go.mod': null, 'Cargo.toml': '[package\nname = "x', 'pyproject.toml': '\u0000\u0001[[[', Makefile: ':::\n\t\n=' });
    assert.deepEqual(project.broken.sort(), ['go.mod', 'package.json']);
    assert.deepEqual([project.name, project.scripts, project.targets, project.manager], ['', [], [], 'npm']);
    // What would make a careless expression run for minutes.
    const spaces = ' '.repeat(200000);
    const started = Date.now();
    M.makeTargets(`a${spaces}`); M.parsePyproject(`[${spaces}`); M.parsePyproject(`x = [\n${'"a",\n'.repeat(40000)}`); M.parsePyproject(`x = """\n${'\n'.repeat(200000)}`); M.parseGoModule('\n'.repeat(200000)); M.parseGoModule(`module${spaces}`); M.parseRequirements(spaces + 'x');
    assert.ok(Date.now() - started < 1500, `took ${Date.now() - started} ms`);
});

test('pyproject.toml and requirements.txt', () => {
    const read = plain(M.parsePyproject('# x\r\n[project]\r\nname = "report" # y\r\ndependencies = [\r\n  "Click>=8", # [z]\r\n  "py_yaml[fast] ; python_version > \'3\'",\r\n]\r\ndescription = """\r\n[project.scripts]\r\n"""\r\n[project.scripts]\r\nreport = "report.main:run"\r\n"odd name" = \'x:y\'\r\n[dependency-groups]\r\ndev = ["pytest"]\r\n[tool.pytest.ini_options]\r\nminversion = "8"\r\n'));
    assert.deepEqual(read, { name: 'report', scripts: [{ name: 'report', target: 'report.main:run' }, { name: 'odd name', target: 'x:y' }], dependencies: ['click', 'py-yaml', 'pytest'], tables: ['project', 'project.scripts', 'dependency-groups', 'tool.pytest.ini_options'] });
    const poetry = plain(M.parsePyproject('[tool.poetry]\nname = "old"\n[tool.poetry.dependencies]\npython = "^3.12"\nflask = {version = "3", optional = true}\n[tool.poetry.group.dev.dependencies]\npytest = "*"\n[tool.poetry.scripts]\nold = "old:main"\n'));
    assert.deepEqual([poetry.name, poetry.dependencies, poetry.scripts.length], ['old', ['flask', 'pytest'], 1]);
    assert.deepEqual(plain(M.parseRequirements('# x\n-r other.txt\nDjango==5.0\n\nzope.interface\n')), ['django', 'zope-interface']);
});

test('Cargo.toml and go.mod', () => {
    assert.deepEqual(plain(M.parseCargo('[workspace]\r\n[package]\r\nname = "orbit" # x\r\ndefault-run = "orbit"\r\n[[bin]]\r\nname = "tool"\r\npath = "tools/t.rs"\r\n[[bin]]\r\nname = "bare"\r\n')),
        { name: 'orbit', defaultRun: 'orbit', programs: [{ name: 'tool', path: 'tools/t.rs' }, { name: 'bare', path: '' }] });
    assert.deepEqual(plain(M.parseCargo('')), { name: '', defaultRun: '', programs: [] });
    assert.deepEqual(['module example.com/acme/orbit/v2\n', '// x\r\nmodule "orbit"\r\n', 'go 1.27'].map(M.parseGoModule), ['orbit', 'orbit', '']);
});

test('Makefile: rules count, assignments, recipes, defines, patterns and file targets do not', () => {
    const makefile = [
        'BINARY := orbit', 'FLAGS ?= -v', 'POSIX ::= x', 'URL = http://localhost:8080', 'export PATH := bin:$(PATH)', '',
        '.PHONY: build test release.zip', '.PHONY: lint; @true',
        'build test: deps # comment: not a target', '\tgo build -o $(BINARY)', '\techo label: value', 'main.o: main.c', 'release.zip: build',
        'build: CFLAGS = -g', 'only-variable: LEVEL := 3', 'double:: a', 'long: one \x5c', '    two', '# hidden:', 'ifeq ($(OS),x)', 'windows:', 'endif',
        'define SCRIPT', 'inside:', 'endef', 'install:', 'dist/app: x', '-B:', '$(NAME):', '%.o: %.c'
    ].join('\r\n');
    assert.deepEqual(targets(makefile), ['build', 'test', 'release.zip', 'double', 'long', 'windows', 'install', 'dist/app']);
    assert.deepEqual(targets(undefined), []);
    assert.deepEqual(plain(M.manifestsToRead({ manifests: ['Makefile', 'GNUmakefile', 'compose.yaml', 'go.mod'] })), ['GNUmakefile', 'go.mod']);
});

test('the environment, the repository and the label of a project', () => {
    const paths = ['shop/api/pyproject.toml', 'shop/api/uv.lock'];
    const project = describe(paths, { 'pyproject.toml': '' }, { folders: ['src', 'venv'], repositories: ['shop', 'shop/api/deep'] }, 'shop/api');
    assert.deepEqual([project.name, project.environment, project.repo], ['api', 'venv', 'shop']);
    assert.equal(describe(['go.mod'], {}, { repositories: [''] }).repo, '');
    assert.equal(describe(['go.mod'], {}, {}).repo, null);
    const projects = [{ dir: 'a/web', name: 'web' }, { dir: 'b/web', name: 'web' }, { dir: 'c', name: '' }, { dir: '', name: 'orbit' }];
    assert.deepEqual(projects.map(item => M.projectLabel(item, projects)), ['a/web', 'b/web', 'c', 'orbit']);
});

test('the files whose change means reading again', () => {
    const yes = ['package.json', '/workspace/a/go.mod', 'x/cmd/y/main.go', 'yarn.lock', 'Apps/x/manifest.json', 'src/bin/x.rs'];
    assert.deepEqual([...yes, 'README.md', 'web/manifest.json', 'src/app.ts'].map(M.isProjectFile), [...yes.map(() => true), false, false, false]);
});

test('50,000 names are gone through in the time of a picture', () => {
    const paths = Array.from({ length: 50000 }, (_, i) => `src/part${i % 300}/deep/er/file${i}.${i % 3 ? 'ts' : 'rs'}`).concat('a/go.mod', 'b/package.json');
    // The fastest of several: on a busy computer any single one can be interrupted for longer than it takes.
    const times = Array.from({ length: 8 }, () => {
        const started = performance.now();
        assert.equal(M.findProjects(paths).length, 2);
        return performance.now() - started;
    });
    assert.ok(Math.min(...times) < 200, 'far below what a person notices: ' + times.map(Math.round));
});

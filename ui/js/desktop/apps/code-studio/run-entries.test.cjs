// What can be started in a project, and with which command.
// Run: node --test ui/js/desktop/apps/code-studio/run-entries.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const PROJECTS = pureModel('project-model.js');
const E = pureModel('run-entries.js', 'run-codes.js', 'hidden-signs.js', 'fingerprint.js', 'run-model.js');
const RUNS = pureModel('run-model.js', 'run-codes.js');
const plain = value => JSON.parse(JSON.stringify(value));
// The project in the folder dir as projects.js reads it. texts: manifest -> text; its names count as files too.
const project = (paths, texts = {}, facts = {}, dir = '') => {
    const names = [...paths, ...Object.keys(texts).map(name => (dir ? dir + '/' : '') + name)];
    return PROJECTS.describeProject(PROJECTS.findProjects(names).find(found => found.dir === dir), texts, facts);
};
const entries = (paths, texts, facts, options) => plain(E.detectRunEntries(project(paths, texts, facts), options));
const commands = (...args) => entries(...args).map(entry => entry.command);
const pkg = scripts => ({ 'package.json': JSON.stringify({ scripts }) });

test('a mixed project lists scripts, Go programs and Makefile targets', () => {
    const list = entries(['go.mod', 'cmd/orbit/main.go', 'internal/store/store.go'], { ...pkg({ build: 'vite build', dev: 'vite' }), Makefile: 'run:\n\tgo run ./cmd/orbit\n' });
    assert.deepEqual(list, [
        { dir: '', id: 'npm:dev', kind: 'npm', label: 'dev', command: 'npm run dev' },
        { dir: '', id: 'npm:build', kind: 'npm', label: 'build', command: 'npm run build' },
        { dir: '', id: 'go:cmd/orbit', kind: 'go', label: 'cmd/orbit', command: 'go run ./cmd/orbit' },
        { dir: '', id: 'make:run', kind: 'make', label: 'run', command: 'make run' }
    ]);
    const short = E.startersFirst(E.detectRunEntries(project(['go.mod', 'cmd/orbit/main.go'], { ...pkg({ build: 'x', dev: 'x', lint: 'x' }), Makefile: 'check:\nrun:\n' })));
    assert.deepEqual(plain(short.map(entry => entry.id)), ['npm:dev', 'go:cmd/orbit', 'make:run', 'npm:build', 'npm:lint', 'make:check']);
});

test('scripts: start scripts first, no lifecycle, no hooks, and "test" belongs to the tests', () => {
    assert.deepEqual(commands([], pkg({ test: 'x', prebuild: 'x', build: 'x', postbuild: 'x', postinstall: 'x', prepare: 'x', start: 'x', preview: 'x', prettier: 'x', posture: 'x' })),
        ['npm run start', 'npm run preview', 'npm run build', 'npm run prettier', 'npm run posture']);
    assert.deepEqual(commands(['pnpm-lock.yaml'], pkg({ dev: 'x' })), ['pnpm run dev']);
});

test('a name is one word of the command, or no entry', () => {
    assert.deepEqual(commands([], pkg({ 'ok:one.two_three-4': 'x', 'a b': 'x', "'; touch x; '": 'x', '$(id)': 'x', '--help': 'x', 'a\nb': 'x', ä: 'x', '': 'x' })),
        ['npm run ok:one.two_three-4', "npm run 'a b'", `npm run ${RUNS.shellQuote("'; touch x; '")}`, "npm run '$(id)'", "npm run 'ä'"]);
    assert.deepEqual(commands(['go.mod', 'cmd/a b/main.go', 'cmd/$(id)/main.go', 'cmd/-x/main.go', 'cmd/ok/main.go']), ["go run './cmd/$(id)'", "go run './cmd/a b'", 'go run ./cmd/ok']);
    assert.equal(entries([], pkg({ 'nice\u202Eexe': 'x' }))[0].label, 'nice•exe');
    assert.deepEqual(plain(entries([], pkg({ '\u3164': 'x', dev: 'x' })).map(item => [item.label, !!item.isNameless])), [['dev', false], ['•', true]]);
});

test('Go: a program at the root and below cmd, only in a module', () => {
    assert.deepEqual(commands(['go.mod', 'main.go', 'cmd/b/main.go', 'cmd/a/main.go', 'cmd/a/sub/main.go', 'tools/x/main.go']), ['go run .', 'go run ./cmd/a', 'go run ./cmd/b']);
    assert.deepEqual(commands(['go.mod', 'store.go']), [], 'a library has nothing to run');
});

test('Cargo: several programs are named, because "cargo run" refuses to choose', () => {
    const cargo = '[package]\nname = "orbit"\n';
    assert.deepEqual(commands(['src/main.rs'], { 'Cargo.toml': cargo }), ['cargo run']);
    assert.deepEqual(commands(['src/lib.rs'], { 'Cargo.toml': cargo }), []);
    const files = ['src/main.rs', 'src/bin/tool.rs', 'src/bin/other/main.rs'];
    assert.deepEqual(commands(files, { 'Cargo.toml': cargo }), ['cargo run --bin orbit', 'cargo run --bin other', 'cargo run --bin tool']);
    assert.deepEqual(commands(files, { 'Cargo.toml': cargo + 'default-run = "orbit"\n' }), ['cargo run', 'cargo run --bin other', 'cargo run --bin tool']);
    assert.deepEqual(commands(['src/main.rs'], { 'Cargo.toml': cargo + '[[bin]]\nname="cli"\npath="src/main.rs"\n[[bin]]\nname="far"\npath="tools/far.rs"\n' }), ['cargo run --bin cli', 'cargo run --bin far']);
    assert.deepEqual(commands(files, { 'Cargo.toml': null }), ['cargo run --bin other', 'cargo run --bin tool'], 'the main program has no known name');
});

test('Python: only files that are there, with the interpreter of the environment', () => {
    const toml = { 'pyproject.toml': '[project]\nname="report"\n[project.scripts]\nreport = "x:y"\n' };
    assert.deepEqual(commands(['app/main.py'], toml), ['python3 app/main.py']);
    assert.deepEqual(commands(['app.py', 'main.py'], toml, { folders: ['.venv'] }), ['.venv/bin/python main.py', '.venv/bin/report']);
    assert.deepEqual(commands(['manage.py', 'main.py'], { 'requirements.txt': 'django' }, { folders: ['venv'] }), ['venv/bin/python manage.py runserver 127.0.0.1:8000']);
    assert.deepEqual(commands([], { 'requirements.txt': 'flask' }), [], 'nothing is guessed from a dependency');
});

test('WasBas, apps of the desktop and Docker, each only where it works', () => {
    assert.deepEqual(commands(['main.bas']), ['wasbas-dev run .']);
    assert.deepEqual(commands(['compose.yaml']), []);
    assert.deepEqual(commands(['compose.yaml'], {}, {}, { docker: true }), ['docker compose up']);
    const app = PROJECTS.describeProject(PROJECTS.findProjects(['Apps/list/manifest.json'])[0], { 'manifest.json': '{"name":"List"}' });
    assert.deepEqual(plain(E.detectRunEntries(app)), []);
    assert.deepEqual(plain(E.detectRunEntries(app, { local: true })), [{ dir: 'Apps/list', id: 'app:publish', kind: 'app', label: '', command: '' }]);
});

test('keys: with the folder, short enough for the server, and the old ones still count for the root', () => {
    assert.equal(E.entryKey({ dir: 'shop', id: 'npm:dev' }), 'shop|npm:dev');
    assert.equal(E.sameKey('npm:dev', E.entryKey({ dir: '', id: 'npm:dev' })), true);
    assert.equal(E.sameKey('npm:dev', E.entryKey({ dir: 'shop', id: 'npm:dev' })), false);
    const long = name => E.entryKey({ dir: 'd'.repeat(190), id: 'npm:' + name });
    assert.ok(long('development').length <= 200);
    assert.notEqual(long('development'), long('devserver-two'));
    // The checksum of before was the same for these two, and any project can write such names.
    const twins = ['Aa', 'BB'].map(end => E.entryKey({ dir: 'd'.repeat(190), id: 'own:' + 'x'.repeat(20) + end }));
    assert.notEqual(twins[0], twins[1]);
    assert.match(twins[0], /^~[0-9a-f]{64}\|own:$/, 'the kind is still to be seen');
    assert.match(E.entryKey({ dir: 'a\nb', id: 'npm:dev' }), /^~[0-9a-f]{64}\|npm:$/, 'the server takes no control character');
    assert.equal(E.entryKey(null), '');
});

test('an own entry with variables of its own stands beside the found one', () => {
    const own = env => [{ id: 'own:a', dir: '', cwd: 'web', kind: 'own', label: 'Mine', command: 'npm run dev', env }];
    const found = [{ id: 'npm:dev', dir: 'web', kind: 'npm', label: 'dev', command: 'npm run dev' }];
    assert.deepEqual([{}, { PORT: '4000' }, undefined].map(env => E.mergeEntries(found, own(env)).length), [1, 2, 1]);
});

test('own entries come first and take the place of the same found one', () => {
    const own = [{ id: 'own:a', dir: '', cwd: 'web', kind: 'own', label: 'Mine', command: 'npm run dev' }];
    const found = [{ id: 'npm:dev', dir: 'web', kind: 'npm', label: 'dev', command: 'npm run dev' }, { id: 'npm:dev', dir: '', kind: 'npm', label: 'dev', command: 'npm run dev' }];
    assert.deepEqual(plain(E.mergeEntries(found, own).map(entry => entry.dir + entry.id)), ['own:a', 'npm:dev']);
    assert.deepEqual(plain(E.mergeEntries(found, null)).length, 2);
});

test('one file: seen from the folder of its project, and never an option', () => {
    const run = (path, language, owner = null) => { const found = E.runCommandFor(path, language, owner); return found && [found.dir, found.command].join(' $ '); };
    const web = { dir: 'web', kinds: ['node'], environment: '' };
    const data = { dir: 'data', kinds: ['python'], environment: '.venv' };
    const maze = { dir: 'maze', kinds: ['wasbas'], environment: '' };
    assert.equal(run('main.go', 'go'), ' $ go run main.go');
    const go = (path, owner) => { const { dir, command } = E.runCommandFor(path, 'go', owner, true); return [dir, command].join(' $ '); };
    assert.deepEqual([go('main.go', null), go('orbit/main.go', { dir: 'orbit', kinds: ['go'] }), go('orbit/cmd/x/main.go', { dir: 'orbit', kinds: ['go'] })], [' $ go run .', 'orbit $ go run .', 'orbit $ go run ./cmd/x']);
    assert.equal(run('web/src/it\'s.js', 'javascript', web), `web $ node ${RUNS.shellQuote("src/it's.js")}`);
    assert.equal(run('data/x.py', 'python', data), 'data $ .venv/bin/python x.py');
    assert.equal(run('-rf.py', 'python'), ' $ python3 ./-rf.py');
    assert.match(run('@x.c', 'c'), / -x c (['"]?)\.\/@x\.c\1 /, 'gcc reads "@x.c" as a file with options');
    assert.equal(run('maze/util.bas', 'wasbas', maze), 'maze $ wasbas-dev run .', 'its modules only resolve in the program');
    assert.equal(run('tool.bas', 'wasbas'), ' $ wasbas-dev run tool.bas');
    assert.equal(run('web/a.tsx', 'typescript', web), 'web $ tsx a.tsx');
    assert.match(run('my tool.c', 'c'), /gcc -std=c17 -Wall -Wextra -x c 'my tool\.c' -o "\$cs_run_dir\/program"/);
    assert.match(run('a.rs', 'rust'), /rustc a\.rs -o /);
    assert.deepEqual([run('notes.txt', null), run('a\nb.py', 'python')], [null, null]);
});

test('a script is started with the shell its first line asks for, and with its options', () => {
    const run = (text, path = 'tools/do it.sh') => (E.runCommandFor(path, 'shell', null, false, text) || { command: null }).command;
    const file = "'tools/do it.sh'";
    assert.deepEqual([run('echo hi'), run('#!/bin/bash\necho hi'), run('#!/bin/sh\r\necho hi'), run('#!/usr/bin/env bash'), run('#!/bin/bash -eu\n'), run('#! /usr/bin/env -S bash -e -x\n')],
        ['bash ' + file, 'bash ' + file, 'sh ' + file, 'bash ' + file, 'bash -eu ' + file, 'bash -e -x ' + file]);
    assert.deepEqual([run('#!/usr/bin/env fish\n'), run('#!/bin/bash; rm x\n'), run('#!/usr/bin/python3\n')], [null, null, null], 'no shell, no guess');
    assert.equal(run('', '-x.sh'), 'bash ./-x.sh');
    assert.equal(E.runCommandFor('web/build.sh', 'shell', { dir: 'web', kinds: ['node'] }, false, '').dir, 'web');
});

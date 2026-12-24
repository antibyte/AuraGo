const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

// package.json has "type": "module": run the UMD source in a vm with a fake module, like workspace-model.test.cjs.
const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'run-entries.js'), 'utf8'), { module: mod, window: {} });
const { detectRunEntries, startersFirst, makeTargets } = mod.exports;
const commands = project => Array.from(detectRunEntries(project), item => item.command);
const targets = text => Array.from(makeTargets(text));

test('a mixed project lists scripts, Go programs and Makefile targets', () => {
    const entries = JSON.parse(JSON.stringify(detectRunEntries({
        files: ['/workspace/go.mod', '/workspace/cmd/orbit/main.go', '/workspace/internal/store/store.go', '/workspace/package.json'],
        packageJson: '{"scripts":{"build":"vite build","dev":"vite"}}',
        makefile: 'run:\n\tgo run ./cmd/orbit\n'
    })));
    assert.deepEqual(entries, [
        { id: 'npm:dev', kind: 'npm', label: 'dev', command: 'npm run dev' },
        { id: 'npm:build', kind: 'npm', label: 'build', command: 'npm run build' },
        { id: 'go:cmd/orbit', kind: 'go', label: 'cmd/orbit', command: 'go run ./cmd/orbit' },
        { id: 'make:run', kind: 'make', label: 'run', command: 'make run' }
    ]);
});

test('a short list begins with what starts the program', () => {
    const labels = Array.from(startersFirst(detectRunEntries({
        files: ['go.mod', 'cmd/orbit/main.go'], packageJson: { scripts: { build: 'vite build', dev: 'vite', test: 'vitest' } }, makefile: 'test:\nrun:\n'
    })), entry => entry.id);
    assert.deepEqual(labels, ['npm:dev', 'go:cmd/orbit', 'make:run', 'npm:build', 'npm:test', 'make:test']);
});

test('names that a shell or a command line could read differently are left out', () => {
    const scripts = { 'ok:one.two_three-4': 'x', 'a b': 'x', 'a;rm': 'x', '$(id)': 'x', '--help': 'x', '-c': 'x', "a'b": 'x', 'a\nb': 'x', '../x': 'x', ä: 'x', '': 'x' };
    assert.deepEqual(commands({ packageJson: { scripts } }), ['npm run ok:one.two_three-4']);
    assert.deepEqual(commands({ files: ['go.mod', 'cmd/a b/main.go', 'cmd/$(id)/main.go', 'cmd/../main.go', 'cmd/-x/main.go', 'cmd/ok/main.go'] }), ['go run ./cmd/ok']);
    assert.deepEqual(targets('ok:\n-B:\na/b:\n$(NAME):\n%.o: %.c\n.PHONY: ok\n.DEFAULT: ok\n'), ['ok']);
});

test('package.json: lifecycle scripts and hooks are no run entries, start scripts come first', () => {
    assert.deepEqual(commands({ packageJson: { scripts: {
        test: 'node --test', prebuild: 'x', build: 'y', postbuild: 'z', postinstall: 'x', prepare: 'husky', start: 'node .', preview: 'vite preview',
        prettier: 'prettier .', empty: '  ', number: 3
    } } }), ['npm run start', 'npm run preview', 'npm run test', 'npm run build', 'npm run prettier']);
    for (const packageJson of ['', '{', '[]', 'null', null, { scripts: [] }, { scripts: 'x' }, 5]) assert.deepEqual(commands({ packageJson }), []);
    assert.deepEqual(commands({ packageJson: '\uFEFF{"scripts":{"dev":"x"}}' }), ['npm run dev']);
});

test('Makefile: rules count, assignments, recipes, defines and file targets do not', () => {
    const makefile = [
        'BINARY := orbit', 'FLAGS ?= -v', 'POSIX ::= x', 'URL = http://localhost:8080', 'export PATH := bin:$(PATH)', '',
        '.PHONY: build test release.zip', '.PHONY: lint; @true',
        'build test: deps # comment: not a target', '\tgo build -o $(BINARY)', '\techo label: value', 'main.o: main.c', 'release.zip: build',
        'build: CFLAGS = -g', 'only-variable: LEVEL := 3', 'double:: a', 'long: one \x5c', '    two', '# hidden:', 'ifeq ($(OS),x)', 'windows:', 'endif',
        'define SCRIPT', 'inside:', 'endef', 'install:'
    ].join('\r\n');
    assert.deepEqual(targets(makefile), ['build', 'test', 'release.zip', 'double', 'long', 'windows', 'install']);
    assert.deepEqual(targets(undefined), []);
});

test('Go: a program at the root and below cmd, only in a module', () => {
    assert.deepEqual(commands({ files: ['./go.mod', './main.go', './cmd/b/main.go', './cmd/a/main.go', './cmd/a/sub/main.go', './tools/x/main.go'] }),
        ['go run .', 'go run ./cmd/a', 'go run ./cmd/b']);
    assert.deepEqual(commands({ files: ['main.go'] }), []);
    assert.deepEqual(commands({ files: ['go.mod', 'store.go'] }), [], 'a library has nothing to run');
});

test('Cargo: several programs are named, because "cargo run" refuses to choose', () => {
    assert.deepEqual(commands({ files: ['Cargo.toml', 'src/main.rs'] }), ['cargo run']);
    assert.deepEqual(commands({ files: ['Cargo.toml', 'src/lib.rs'] }), []);
    assert.deepEqual(commands({ files: ['Cargo.toml', 'src/bin/tool.rs'] }), ['cargo run']);
    const files = ['Cargo.toml', 'src/main.rs', 'src/bin/tool.rs', 'src/bin/other/main.rs'];
    assert.deepEqual(commands({ files }), ['cargo run --bin other', 'cargo run --bin tool'], 'the main program has no known name');
    assert.deepEqual(commands({ files, cargoToml: '[package]\nname = "orbit" # x\nversion = "1"\n[[bin]]\nname = "zzz"\n' }),
        ['cargo run --bin orbit', 'cargo run --bin other', 'cargo run --bin tool']);
    assert.deepEqual(commands({ files, cargoToml: '[workspace]\r\n[package]\r\nname = "orbit"\r\ndefault-run = "orbit"\r\n' }),
        ['cargo run', 'cargo run --bin other', 'cargo run --bin tool']);
});

test('file lists may be listings, sets or missing', () => {
    assert.deepEqual(commands({ files: [{ path: '/workspace/go.mod', type: 'file' }, { path: '/workspace/main.go', type: 'file' }, { path: '/workspace/cmd/x/main.go', type: 'directory' }] }), ['go run .']);
    assert.deepEqual(commands({ files: new Set(['go.mod', 'cmd\x5ctool\x5cmain.go']) }), ['go run ./cmd/tool']);
    assert.deepEqual(commands({ files: 'go.mod' }), []);
    assert.deepEqual(commands({}), []);
    assert.deepEqual(commands(), []);
});

// What is checked before a program starts, and what the dialog writes into .code-studio/run.json.
// Run: node --test ui/js/desktop/apps/code-studio/run-start-model.test.cjs
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const context = vm.createContext({ window: {}, TextEncoder });
['run-codes.js', 'hidden-signs.js', 'server-limits.js', 'fingerprint.js', 'run-model.js', 'run-config.js', 'run-start-model.js'].forEach(name => vm.runInContext(fs.readFileSync(path.join(__dirname, name), 'utf8'), context));
const S = context.window.CodeStudioRunStart;
const C = context.window.CodeStudioRunConfig;
const plain = value => JSON.parse(JSON.stringify(value));
const char = String.fromCodePoint;

test('the fingerprint is SHA-256', () => {
    const texts = ['', 'abc', 'ü'.repeat(31), ...[54, 55, 56, 57, 63, 64, 65, 119, 120, 1000].map(length => 'x'.repeat(length)), 'go run . '.repeat(20000)];
    texts.forEach(text => assert.equal(context.window.CodeStudioFingerprint.sha256(text), crypto.createHash('sha256').update(text).digest('hex'), `${text.length} characters`));
});

test('every change of what is executed is a new agreement', () => {
    const spec = { command: 'npm run dev', dir: 'api', env: { PORT: '1', LOG: 'x' } };
    const print = S.startPrint(spec);
    assert.equal(S.startPrint({ ...spec, env: { LOG: 'x', PORT: '1' }, name: 'other', preview: 'open' }), print, 'the order and the name do not matter');
    const others = [{ command: 'npm run dev ' }, { dir: '' }, { env: { PORT: '1' } }, { env: { PORT: '2', LOG: 'x' } }, { env: { PORT: '1', LOG: 'x', A: '' } }].map(change => S.startPrint({ ...spec, ...change }));
    assert.equal(new Set([print, ...others]).size, 6);
    assert.equal(S.startPrint({ command: 'x' }), S.startPrint({ command: 'x', dir: '', env: {} }));
    const project = { manager: 'npm', locks: [], scripts: [{ name: 'dev', command: 'vite' }], dependencies: ['vite'], trouble: null };
    const without = [[spec, project], [{ ...spec, command: 'npm run dev -- -x' }, project], [spec, { ...project, scripts: [{ name: 'dev', command: 'vite --host' }] }], [spec, { ...project, dependencies: ['vite', 'zod'] }]].map(pair => S.withoutPrint(...pair));
    assert.equal(new Set(without).size, 4, 'another command or another project file may need the packages');
    assert.equal(S.withoutPrint({ ...spec, name: 'other' }, { ...project, files: ['a.js'] }), without[0]);
    assert.deepEqual(['|own:r_1', 'a/b|own:#3', '|npm:dev', '|file:own:x', '', undefined, `~${'0'.repeat(64)}|own:`].map(key => S.isOwnKey(key)), [true, true, false, false, false, false, true]);
});

test('a long calculation is recognised', () => {
    const run = { state: 'running', started_at: '2025-01-01T00:00:00Z' };
    const at = minutes => Date.parse(run.started_at) + minutes * 60000;
    assert.deepEqual([S.looksLikeWork(run, at(9.9), []), S.looksLikeWork(run, at(10), []), S.looksLikeWork(run, at(600), [8080]), S.looksLikeWork({ ...run, stopping: true }, at(20), []),
        S.looksLikeWork({ ...run, state: 'exited', ended_at: '2025-01-01T01:00:00Z' }, at(20), []), S.looksLikeWork({ state: 'running' }, at(20), [])], [false, true, false, false, false, false]);
});

test('the missing program is the one that was looked for', () => {
    const missing = (output, command = 'npm run dev') => S.missingProgram({ command }, output);
    assert.equal(missing('> dev\nsh: 1: vite: not found\n'), 'vite');
    assert.equal(missing('bash: line 1: pnpm: command not found\r\n'), 'pnpm');
    assert.equal(missing('zsh: command not found: cargo'), 'cargo');
    assert.equal(missing('make: go: No such file or directory\nmake: *** [Makefile:3: run] Error 127', 'make run'), 'go');
    assert.equal(missing('/bin/sh: 1: /usr/local/bin/tool: not found'), 'tool');
    assert.equal(missing('page /x: not found in 3 ms\nbye', 'LOG=1 ./server'), 'server', 'a sentence of the program itself is no answer of the shell');
    assert.equal(missing(''), 'npm');
});

test('a draft is the entry with its folder from the workspace on', () => {
    const [own] = C.ownEntries(C.parseRunConfig('{"entries":[{"id":"a","name":"API","command":"go run .","cwd":"cmd","env":{"PORT":1},"preview":"open"}]}').entries, 'shop');
    assert.deepEqual(plain(S.draftOf(own)), { name: 'API', command: 'go run .', dir: 'shop/cmd', env: [{ name: 'PORT', value: '1' }], again: 'restart', preview: 'open' });
    assert.deepEqual(plain(S.draftOf({ kind: 'npm', dir: 'web', label: 'dev', command: 'npm run dev' })), { name: 'dev', command: 'npm run dev', dir: 'web', env: [], again: 'restart', preview: 'ask' });
    assert.deepEqual(plain(S.draftOf(null, 'web')), { name: '', command: '', dir: 'web', env: [], again: 'restart', preview: 'ask' });
});

test('a folder is read as people type it', () => {
    const roots = ['/home/andi/shop', '~/shop/'];
    const folder = text => S.folderOf(text, roots);
    assert.deepEqual(['', ' api ', './api/', 'api/../web', '/workspace', '/workspace/api/', '/home/andi/shop/api', '~/shop', '~/shop/web', '/', 'a//b/./c'].map(folder), ['', 'api', 'api', 'web', '', 'api', 'api', '', 'web', '', 'a/b/c']);
    assert.deepEqual(['..', 'a/../../b', '/etc', '~/other', '/workspaces/x', '/workspace/../etc'].map(folder), [null, null, null, null, null, null]);
    const projects = [{ dir: '' }, { dir: 'shop' }, { dir: 'shop/api' }, { dir: 'sh' }];
    assert.deepEqual(['', 'shop', 'shop/api/cmd', 'shopping', 'other'].map(dir => S.homeOf(dir, projects)), ['', 'shop', 'shop/api', '', '']);
    assert.equal(S.homeOf('x', []), '');
});

test('what is wrong stands at its field', () => {
    const draft = { name: 'x', command: 'ls', env: [], again: 'restart', preview: 'ask' };
    const check = (change, options) => plain(S.checkDraft({ ...draft, ...change }, options));
    assert.deepEqual(check({}), { name: '', command: '', dir: '', env: '', rows: [] });
    assert.equal(check({ name: ' API ' }, { others: ['web', 'api'] }).name, 'taken');
    assert.equal(check({ name: '  ' }, { others: [''] }).name, '', 'two entries without a name are called by their commands');
    assert.deepEqual(['', ' \n', 'a' + char(0), 'x'.repeat(100 * 1024 + 1), 'x'.repeat(100 * 1024), 'ü'.repeat(60000)].map(command => check({ command }).command), ['empty', 'empty', 'signs', 'long', '', 'long']);
    assert.equal(check({}, { folder: null }).dir, 'outside');
    const row = (name, value = 'v') => ({ name, value });
    assert.deepEqual(check({ env: [row('PORT'), row('1x'), row('a-b'), row('AURAGO_KEY'), row('A'), row(' A '), row('', ''), row('', 'v'), row('N', 'a' + char(0)), row('ÄB')] }).rows, ['', 'name', 'name', 'reserved', 'twice', 'twice', '', 'nameless', 'signs', 'name']);
    const many = count => check({ env: Array.from({ length: count }, (_, i) => row('V' + i)) }).env;
    const large = value => check({ env: [row('A', value)] }).env;
    assert.deepEqual([many(50), many(51), large('x'.repeat(32 * 1024 - 3)), large('x'.repeat(32 * 1024 - 2)), large('\u00fc'.repeat(17000))], ['', 'many', '', 'long', 'long'], 'as the server counts');
    assert.deepEqual(['API_TOKEN', 'db_password', 'KEY', 'SSH_KEY_FILE', 'APIKEY', 'DB_PASS', 'KEYBOARD', 'MONKEY', 'PORT', 'COMPASS'].map(name => S.looksSecret(name)), [true, true, true, true, true, true, false, false, false, false]);
});

test('the folder of an entry counts from its file', () => {
    const item = (home, folder) => S.itemOfDraft({ name: ' a ', command: ' ls \n', env: [{ name: ' B ', value: ' x ' }, { name: '', value: '' }], again: 'parallel', preview: 'never' }, 'r_1', home, folder);
    assert.deepEqual(plain(item('', 'api')), { id: 'r_1', name: 'a', command: 'ls', cwd: 'api', env: { B: ' x ' }, again: 'parallel', preview: 'never' });
    const cases = [['', ''], ['shop', 'shop'], ['shop', 'shop/api'], ['shop', 'web'], ['shop', ''], ['shop', 'shopping']];
    assert.deepEqual(cases.map(([home, folder]) => item(home, folder).cwd), ['', '', 'api', '/workspace/web', '/workspace', '/workspace/shopping']);
    // What is written is read back as the same folder.
    cases.forEach(([home, folder]) => assert.equal(C.ownEntries(C.parseRunConfig(JSON.stringify({ entries: [item(home, folder)] })).entries, home)[0].cwd, folder));
});

const FILE = `{
\t"version": 1, "note": "ours",
\t"entries": [
\t\t{ "id": "a", "name": "A", "command": "ls", "color": "red", "env": { "X": "1", "ODD": [1] } },
\t\t{ "name": "B", "command": "make" }
\t]
}
`;
const seen = id => C.parseRunConfig(FILE).entries.find(entry => entry.id === id);
const next = (item, change) => ({ ...plain(item), ...change });

test('a change keeps what it does not know, and the indentation', () => {
    const { kind, text, id } = S.changeConfig(FILE, { id: 'a', before: seen('a'), item: next(seen('a'), { command: 'ls -l', env: { Y: '2' } }) });
    assert.deepEqual([kind, id], ['ok', 'a']);
    assert.match(text, /\n\t"entries"/);
    const file = JSON.parse(text);
    assert.deepEqual([file.note, file.entries[0].color, file.entries[0].command, file.entries[0].env, file.entries[1]], ['ours', 'red', 'ls -l', { ODD: [1], Y: '2' }, { name: 'B', command: 'make' }]);
    const fresh = JSON.parse(S.changeConfig('', { id: 'r_1', item: { id: 'r_1', command: 'x' } }).text);
    assert.deepEqual(fresh, { version: 1, entries: [{ id: 'r_1', command: 'x' }] });
});

test('an entry without an id gets one', () => {
    const { text, id } = S.changeConfig(FILE, { id: '#2', before: seen('#2'), item: next(seen('#2'), { name: 'C' }) });
    assert.match(id, /^r_/);
    assert.deepEqual(JSON.parse(text).entries.map(entry => [entry.id, entry.name]), [['a', 'A'], [id, 'C']]);
});

test('somebody else was faster', () => {
    const now = FILE.replace('"ls"', '"ls -a"');
    const change = { id: 'a', before: seen('a'), item: next(seen('a'), { name: 'Z' }) };
    assert.deepEqual(plain(S.changeConfig(now, change)), { kind: 'changed' });
    assert.equal(JSON.parse(S.changeConfig(now, { ...change, force: true }).text).entries[0].command, 'ls');
    assert.equal(S.changeConfig(FILE.replace('"make"', '"make all"'), change).kind, 'ok', 'another entry does not matter');
    assert.deepEqual(plain(S.changeConfig('{"entries":[]}', change)), { kind: 'gone' });
    assert.equal(JSON.parse(S.changeConfig('{"entries":[]}', { ...change, force: true }).text).entries[0].name, 'Z');
    assert.deepEqual(plain(S.changeConfig(now, { id: 'a', before: seen('a') })), { kind: 'changed' }, 'also when it should go');
    assert.equal(S.changeConfig('{"entries":[]}', { id: 'a', before: seen('a') }).kind, 'ok', 'it is gone already');
});

test('a file that cannot be read is never written', () => {
    const change = { id: 'n', item: { id: 'n', command: 'x' }, force: true };
    assert.deepEqual(plain(S.changeConfig(FILE.replace('"ls",', '"ls"'), change)), { kind: 'broken', line: 4 });
    assert.deepEqual(plain(S.changeConfig('{"version":2,"entries":[]}', change)), { kind: 'newer' });
    assert.deepEqual(plain(S.changeConfig(JSON.stringify({ entries: Array(200).fill({ command: 'x' }) }), change)), { kind: 'full' });
});

test('the lines of an .env file become variables, any other text stays what it is', () => {
    assert.deepEqual(plain(S.variablesOf('# local\nPORT=8080\r\nexport NAME="two words" # note\n\nURL=http://x/?a=b#c\nEMPTY=')),
        [{ name: 'PORT', value: '8080' }, { name: 'NAME', value: 'two words' }, { name: 'URL', value: 'http://x/?a=b#c' }, { name: 'EMPTY', value: '' }]);
    ['PORT', 'some words', 'A=1\nno variable', '', '1A=2'].forEach(text => assert.deepEqual(plain(S.variablesOf(text)), [], text));
});

test('what goes without saying is not written, unless the file says it', () => {
    const item = { id: 'n', name: '', command: 'x', cwd: '', env: {}, again: 'restart', preview: 'ask' };
    const entries = text => JSON.parse(text).entries;
    assert.deepEqual(entries(S.changeConfig('', { id: 'n', item }).text), [{ id: 'n', command: 'x' }]);
    const file = JSON.stringify({ entries: [{ id: 'n', name: 'N', command: 'y', again: 'parallel', env: { A: '1' } }] });
    assert.deepEqual(entries(S.changeConfig(file, { id: 'n', item, force: true }).text), [{ id: 'n', name: '', command: 'x', again: 'restart', env: {} }]);
});

test('a deleted entry comes back as it was, where it was', () => {
    const gone = S.changeConfig(FILE, { id: 'a', before: seen('a') });
    assert.deepEqual(JSON.parse(gone.text).entries.map(entry => entry.name), ['B']);
    const back = S.changeConfig(gone.text, { id: 'a', raw: gone.raw, at: gone.at });
    assert.deepEqual(JSON.parse(back.text), JSON.parse(FILE));
    assert.equal(S.changeConfig(back.text, { id: 'a', raw: gone.raw, at: gone.at }).text, back.text, 'twice is once');
});

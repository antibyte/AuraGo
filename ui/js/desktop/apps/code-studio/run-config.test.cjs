// The start entries people write themselves, .code-studio/run.json.
// Run: node --test ui/js/desktop/apps/code-studio/run-config.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const C = pureModel('run-config.js', 'run-codes.js', 'hidden-signs.js', 'run-model.js');
const plain = value => JSON.parse(JSON.stringify(value));
const FILE = `{
  "version": 1,
  "comment": "ours",
  "entries": [
    { "id": "r_1", "name": "Server", "command": "go run ./cmd/orbit", "cwd": "api", "env": { "LOG": "debug", "PORT": 8080, "BAD": [] }, "again": "parallel", "preview": "open", "color": "red" },
    { "note": "no command" },
    { "command": "make", "again": "sometimes" }
  ]
}`;

test('every field has a value, and what cannot be started is named', () => {
    const { entries, problems } = plain(C.parseRunConfig('\uFEFF' + FILE.replace(/\n/g, '\r\n')));
    assert.deepEqual(entries, [
        { id: 'r_1', name: 'Server', command: 'go run ./cmd/orbit', cwd: 'api', env: { LOG: 'debug', PORT: '8080' }, again: 'parallel', preview: 'open' },
        { id: '#3', name: '', command: 'make', cwd: '', env: {}, again: 'restart', preview: 'ask' }
    ]);
    assert.deepEqual(problems, [{ kind: 'entry', index: 1 }]);
});

test('writing keeps what this version does not know', () => {
    const { config } = C.parseRunConfig(FILE);
    const changed = JSON.parse(C.serializeRunConfig(C.withEntry(C.withEntry(config, { id: 'r_1', name: 'API' }), { id: 'r_2', name: 'New', command: 'ls' })));
    assert.equal(changed.comment, 'ours');
    assert.deepEqual([changed.entries.length, changed.entries[0].name, changed.entries[0].color, changed.entries[0].command, changed.entries[1].note, changed.entries[3].id], [4, 'API', 'red', 'go run ./cmd/orbit', 'no command', 'r_2']);
    const less = JSON.parse(C.serializeRunConfig(C.withoutEntry(config, '#3')));
    assert.deepEqual(less.entries.map(entry => entry.id), ['r_1', undefined]);
    assert.equal(config.entries.length, 3, 'the old one is as it was');
    assert.deepEqual(JSON.parse(C.serializeRunConfig(C.withEntry(C.parseRunConfig('').config, { id: 'a', command: 'x' }))), { version: 1, entries: [{ id: 'a', command: 'x' }] });
});

test('a broken file says where, and is never written', () => {
    const broken = FILE.replace('"cwd": "api",', '"cwd": "api"');
    const { entries, problems, config } = plain(C.parseRunConfig(broken));
    assert.deepEqual([entries, problems, config], [[], [{ kind: 'syntax', line: 5 }], null]);
    assert.equal(C.parseRunConfig('{\n"entries": [\n').problems[0].line, 2);
    const line = text => C.parseRunConfig(text).problems[0].line;
    assert.deepEqual([
        line('{\n"entries": [\n{ "command": "x" },\n]\n}'), line('{\n// ours\n"entries": [] }'), line('{ "entries": [\n\n oops ] }'), line('{"entries":[]}\n}'), line('{\n"a": "never closed\n}'), line("{\n'entries': [] }"),
        line('{ "entries": [] }\n\nx'), line('\n\n{')
    ], [4, 2, 3, 2, 2, 2, 3, 3], 'also for what the browser does not say');
    assert.equal(line('['.repeat(200000)), 0, 'nobody writes that');
    for (const text of ['[]', '5', 'null', '{"entries":{}}']) assert.equal(C.parseRunConfig(text).config, null, text);
    const newer = plain(C.parseRunConfig('{"version":2,"entries":[{"id":"a","command":"x"}]}'));
    assert.deepEqual([newer.entries.length, newer.problems, newer.config], [1, [{ kind: 'version' }], null], 'usable, but nobody here knows how to write it');
    assert.deepEqual(plain(C.parseRunConfig('{"entries":[{"id":"a","command":"x"},{"id":"a","command":"y"}]}').problems), [{ kind: 'entry', index: 1 }]);
});

test('the folder counts from the one that holds the file', () => {
    const cwd = (value, dir) => C.ownEntries(C.parseRunConfig(JSON.stringify({ entries: [{ id: 'a', command: 'x', cwd: value }] })).entries, dir)[0].cwd;
    assert.deepEqual([cwd('', ''), cwd('', 'shop'), cwd('./api/', 'shop'), cwd('.', 'shop'), cwd('/workspace/web', 'shop'), cwd('/workspace', 'shop')], ['', 'shop', 'shop/api', 'shop', 'web', '']);
    const [entry] = plain(C.ownEntries([{ id: 'a', name: 'nice\u202Etxt\nname', command: 'x', cwd: '' }], 'shop'));
    assert.deepEqual([entry.id, entry.kind, entry.dir, entry.label], ['own:a', 'own', 'shop', 'nice•txt name']);
    assert.match(C.newEntryId(), /^r_[0-9a-z]{6}$/);
});

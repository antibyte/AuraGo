// What the tab "Tools" says about a project and about each program.
// Run: node --test ui/js/desktop/apps/code-studio/tools-list-model.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const L = pureModel('tools-list-model.js', 'command-needs.js', 'debug-remedies.js', 'tools-model.js');
const { TOOLS } = pureModel('tools-model.js', 'command-needs.js', 'debug-remedies.js');
const plain = value => JSON.parse(JSON.stringify(value));
const IMAGE = 'ghcr.io/antibyte/aurago-code-studio:latest';
const project = more => ({ dir: 'shop', kinds: ['node'], manager: 'npm', packages: 'missing', environment: '', dependencies: ['vite'], pythonDependencies: [], ...more });
const marks = needs => plain(needs.map(need => need.id + { true: '+', false: '-', null: '?' }[need.there]));
const all = value => Object.fromEntries(Object.keys(TOOLS).map(id => [id, value]));

test('what a project needs: its programs first, then its packages', () => {
    assert.deepEqual(marks(L.needsOf(project(), { node: true, npm: true })), ['node+', 'npm+', 'packages-']);
    assert.deepEqual(marks(L.needsOf(project({ manager: 'bun', packages: 'installed' }), { node: true, bun: false })), ['node+', 'bun-', 'packages+']);
    assert.deepEqual(marks(L.needsOf(project({ kinds: ['go', 'make'], packages: '', dependencies: [] }), { go: true })), ['go+', 'make?'], 'what nobody knows is not called missing');
    assert.deepEqual(marks(L.needsOf(project({ kinds: ['python'], packages: '', pythonDependencies: ['flask'] }), { python3: true })), ['python3+', 'packages-']);
    assert.deepEqual(marks(L.needsOf(project({ kinds: ['python'], packages: '', environment: '.venv', pythonDependencies: ['flask'] }), { python3: true })), ['python3+', 'packages+']);
    assert.deepEqual(marks(L.needsOf(project({ kinds: ['python'], packages: '', environment: '.venv', pythonDependencies: ['flask'], trouble: { packages: 'python', why: 'python' } }), { python3: true })), ['python3+', 'packages-']);
    assert.deepEqual(marks(L.needsOf(project({ kinds: ['rust', 'wasbas', 'compose'], packages: '' }), { cargo: false, wasbas_dev: true, docker: false })), ['cargo-', 'wasbas_dev+', 'docker-']);
    assert.deepEqual(marks(L.needsOf(project({ packages: 'none', dependencies: [] }), {})), ['node?', 'npm?']);
    assert.deepEqual([marks(L.needsOf(project({ kinds: ['app'], packages: '', dependencies: [] }), {})), marks(L.needsOf(null, {}))], [[], []]);
});

test('the list has every tool the server looks for, with a purpose and a command to try', () => {
    const groups = L.toolGroups({ tools: all(true), image: IMAGE });
    const rows = groups.flatMap(group => group.rows);
    assert.deepEqual(plain(rows.map(row => row.id)).sort(), [...Object.keys(TOOLS), 'pip', 'tsx', 'tsc', 'gcc'].sort());
    assert.deepEqual(plain(rows.filter(row => !row.example).map(row => row.id)), ['debugpy', 'js_debug']);
    for (const { id, purpose, example } of rows) {
        assert.ok(purpose.text.endsWith('.') && purpose.key.startsWith('codeStudio.toolFor'), id);
        assert.doesNotMatch(example, /sudo|[;&|<>$`]/, 'one plain command');
    }
    assert.equal(new Set(rows.map(row => row.purpose.key)).size, rows.length);
});

test('what the image brings is only claimed for the image of AuraGo', () => {
    const ids = options => plain(L.toolGroups({ tools: { node: true, bun: false, python3: true }, ...options }).flatMap(group => group.rows.map(row => row.id)));
    assert.deepEqual(ids({ image: IMAGE }), ['node', 'python3', 'pip', 'bun', 'tsx', 'tsc', 'gcc'], 'what is missing comes last in its group');
    for (const options of [{ image: 'my/image' }, { image: '' }, { image: 'example.com/ghcr.io/antibyte/aurago-code-studio' }, { image: IMAGE + '-other', remote: true }, { image: IMAGE, remote: true }]) {
        assert.deepEqual(ids(options), ['node', 'python3', 'bun'], JSON.stringify(options));
    }
    assert.deepEqual(plain(L.toolGroups()), []);
});

// Unit tests for the WasBas branch of runCommandFor in ui/js/desktop/apps/code-studio/core.js.
// Run: node --test ui/js/desktop/apps/code-studio/run-command.test.cjs
//
// core.js is a part of the code-studio bundle and not a module, so the two functions are read from the source and
// evaluated in a vm with the workspace state they read. The test fails loudly when they move.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, 'core.js'), 'utf8');
const start = source.indexOf('    // A WasBas project is the workspace root with its entry file');
const end = source.indexOf('\n    function isVirtualTab(', start);
assert.ok(start >= 0 && end > start, 'core.js must still hold wasbasProjectRoot() and runCommandFor() in front of isVirtualTab()');

const LANGUAGES = { '.bas': 'wasbas', '.go': 'go', '.py': 'python', '.js': 'javascript', '.rs': 'rust' };

function load(state) {
    const sandbox = {
        console,
        WORKSPACE_ROOT: '/workspace',
        state,
        normalizeCodeStudioPath: value => String(value || '/workspace'),
        languageForPath: value => {
            const name = String(value || '');
            return LANGUAGES[name.slice(name.lastIndexOf('.')).toLowerCase()] || null;
        }
    };
    vm.createContext(sandbox);
    vm.runInContext(source.slice(start, end) + '\n;globalThis.run = runCommandFor;', sandbox, { filename: 'core.js' });
    return sandbox.run;
}

test('a workspace with main.bas runs the project, so that its modules resolve', () => {
    const run = load({ currentPath: '/workspace', files: [{ name: 'main.bas' }, { name: 'util.bas' }], treeCache: {} });
    assert.equal(run('/workspace/main.bas'), "wasbas-dev run '/workspace'");
    assert.equal(run('/workspace/util.bas'), "wasbas-dev run '/workspace'");
});

test('a manifest names the project as well', () => {
    const run = load({ currentPath: '/workspace', files: [{ name: 'wasbas.json' }, { name: 'app.bas' }], treeCache: {} });
    assert.equal(run('/workspace/app.bas'), "wasbas-dev run '/workspace'");
});

test('src/main.bas counts when the directory was loaded', () => {
    const run = load({
        currentPath: '/workspace',
        files: [{ name: 'src' }, { name: 'util.bas' }],
        treeCache: { '/workspace/src': [{ name: 'main.bas' }] }
    });
    assert.equal(run('/workspace/src/main.bas'), "wasbas-dev run '/workspace'");
});

test('the root listing counts when the explorer shows a subdirectory', () => {
    const run = load({
        currentPath: '/workspace/sub',
        files: [{ name: 'tool.bas' }],
        treeCache: { '/workspace': [{ name: 'main.bas' }, { name: 'sub' }] }
    });
    assert.equal(run('/workspace/sub/tool.bas'), "wasbas-dev run '/workspace'");
});

test('loose scripts without an entry file run themselves', () => {
    const run = load({ currentPath: '/workspace', files: [{ name: 'tool.bas' }, { name: 'other.bas' }], treeCache: {} });
    assert.equal(run('/workspace/tool.bas'), "wasbas-dev run '/workspace/tool.bas'");
    assert.equal(run("/workspace/it's.bas"), "wasbas-dev run '/workspace/it'\"'\"'s.bas'");
});

test('the other languages keep their commands', () => {
    const run = load({ currentPath: '/workspace', files: [{ name: 'main.bas' }], treeCache: {} });
    assert.equal(run('/workspace/main.go'), "go run '/workspace/main.go'");
    assert.equal(run('/workspace/app.py'), "python3 '/workspace/app.py'");
    assert.equal(run('/workspace/app.js'), "node '/workspace/app.js'");
    assert.equal(run('/workspace/notes.txt'), null);
});

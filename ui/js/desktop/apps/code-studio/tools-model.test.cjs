// What helps when a tool or the packages of a project are missing.
// Run: node --test ui/js/desktop/apps/code-studio/tools-model.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const M = pureModel('tools-model.js');
const project = more => ({ dir: 'shop', kinds: ['node'], manifests: ['package.json'], manager: 'pnpm', locks: [], packages: 'missing', environment: '', dependencies: ['vite'], ...more });
const python = more => project({ kinds: ['python'], manifests: ['requirements.txt'], manager: '', packages: '', ...more });

test('packages are installed with the manager of the project, in its folder', () => {
    const remedy = M.remedyFor('node-packages', { project: project() });
    assert.deepEqual([remedy.command, remedy.dir, remedy.action, remedy.offline], ['pnpm install', 'shop', 'install', false]);
    assert.equal(M.remedyFor('node-packages', { project: project(), network: false }).offline, true);
    assert.equal(M.remedyFor('node-packages', { project: project(), network: false, remote: true }).offline, false, 'the setting is about the local workspace');
});

test('Python: an environment of its own, never the one of the system', () => {
    assert.equal(M.remedyFor('python-packages', { project: python() }).command, 'python3 -m venv .venv && .venv/bin/python -m pip install -r requirements.txt');
    assert.equal(M.remedyFor('python-packages', { project: python({ manifests: ['pyproject.toml'], environment: 'venv' }) }).command, 'venv/bin/python -m pip install -e .');
    assert.equal(M.remedyFor('pytest', { project: python() }).command, 'python3 -m venv .venv && .venv/bin/python -m pip install pytest');
});

test('what is missing in a project, only when it is certain', () => {
    assert.deepEqual([project(), project({ packages: '' }), project({ packages: 'installed' }), python(), python({ environment: '.venv' }), python({ dependencies: [] }), null].map(M.missingPackages),
        ['node', '', '', 'python', '', '', '']);
});

test('nothing is promised that does not work in this workspace, and never sudo', () => {
    const say = (tool, context) => { const { text, action, command } = M.remedyFor(tool, context); return [text.key.replace('codeStudio.', ''), action, command].join(' ').trim(); };
    assert.equal(say('go'), 'toolNotInImage');
    assert.equal(say('go', { outdated: true }), 'toolNewerImage renew');
    assert.equal(say('go', { remote: true, outdated: true }), 'toolInstallServer');
    assert.equal(say('wasbas_dev'), 'toolNewerImage renew');
    assert.equal(say('wasbas_dev', { remote: true }), 'toolWasbasSource');
    assert.equal(say('docker'), 'toolNoDocker');
    assert.equal(say('docker', { remote: true }), 'toolInstallServer');
    assert.equal(say('bun', { project: project() }), 'toolNpmWorks');
    assert.equal(say('bun', { project: project({ locks: ['bun.lock'] }) }), 'toolNotInImage');
    assert.equal(say('cargo', { commands: { cargo: 'sh setup' } }), 'toolSetUp install sh setup');
    for (const tool of [...Object.keys(M.TOOLS), 'node-packages', 'python-packages', 'new-thing']) {
        for (const remote of [true, false]) assert.doesNotMatch(M.remedyFor(tool, { remote, project: project() }).command, /sudo/);
    }
});

test('the tool behind a program', () => {
    assert.deepEqual(['go', '/usr/bin/python3', 'pip', 'wasbas-dev', 'npx', 'gcc', 'ls', ''].map(M.toolOfProgram), ['go', 'python3', 'python3', 'wasbas_dev', 'npm', '', '', '']);
});

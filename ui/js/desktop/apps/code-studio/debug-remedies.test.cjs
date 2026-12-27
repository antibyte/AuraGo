// What helps when a debugger is missing. That the commands are those of the server: ui/code_studio_debug_missing_contract_test.go.
// Run: node --test ui/js/desktop/apps/code-studio/debug-remedies.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const DEBUGGERS = pureModel('debug-remedies.js');
const TOOLS = pureModel('tools-model.js', 'command-needs.js', 'debug-remedies.js');
const plain = value => JSON.parse(JSON.stringify(value));
const remedy = (tool, context) => plain(TOOLS.remedyFor(tool, context));
const short = ({ tool, text, action, command, offline, note, words }) => [tool, text.key.replace('codeStudio.', ''), action, command ? 'command' : '', offline ? 'offline' : '', note ? note.key.replace('codeStudio.', '') : '', words ? 'words' : ''].join(' ').trim().replace(/ +/g, ' ');

const server = (more = {}) => ({
    folder: '/home/me/.local/share/aurago', adapters: {
        dlv: { version: '1.28.0', needs: ['go'], command: 'install dlv' }, debugpy: { version: '1.8.23', needs: ['python3'], command: 'install debugpy' }, js_debug: { version: '1.151.0', needs: ['node', 'curl'], command: 'install js' }
    }, ...more
});

test('a local image without a replacement can install the missing debugger in the home folder', () => {
    ['dlv', 'debugpy', 'js_debug'].forEach(tool => {
        assert.equal(short(remedy(tool, { outdated: true, renewable: true })), `${tool} renewOld renew`);
        const found = remedy(tool, { tools: { go: true, node: true, python3: true }, network: true, project: { dir: 'shop' } });
        assert.equal(short(found), `${tool} debugImageLacks install command debugInstallWhere`);
        assert.equal(found.command, DEBUGGERS.INSTALLS[tool].command);
        assert.equal(found.dir, '', 'the home folder is one for all projects');
        assert.equal(remedy(tool, { network: false }).offline, true);
        const older = remedy(tool, { outdated: true, renewable: false, network: true });
        assert.equal(older.action, 'install');
        assert.equal(older.command, found.command);
        assert.equal(remedy(tool, { outdated: true, network: false }).offline, true);
    });
    assert.equal(short(remedy('dlv', { outdated: true, tools: { go: false } })), 'go toolNewerImage');
});

test('an SSH server says how it gets the debugger, and what has to be there first', () => {
    const context = { remote: true, network: false, tools: { go: true, node: true, python3: true }, debuggers: server() };
    assert.deepEqual(['dlv', 'debugpy', 'js_debug'].map(tool => remedy(tool, context).command), ['install dlv', 'install debugpy', 'install js']);
    assert.equal(short(remedy('dlv', context)), 'dlv debugServerLacks install command debugInstallWhere', 'the network of the local workspace does not matter there');
    assert.equal(short(remedy('dlv', { ...context, tools: { go: false } })), 'go toolInstallServer');
    assert.equal(short(remedy('dlv', { remote: true, debuggers: null })), 'dlv debugServerLacks', 'an older AuraGo names no command');
});

test('a debugger that others could have changed is put right first', () => {
    const refused = { reason: 'writable', path: '/home/me/.local', command: "chmod go-w '/home/me/.local'" };
    const way = remedy('dlv', { remote: true, debuggers: server({ refused }) });
    assert.equal(short(way), 'dlv debugFolderWritable install command debugRepairNote words');
    assert.deepEqual([way.command, way.text.vars], [refused.command, { path: refused.path }]);
    const own = server();
    own.adapters.dlv.refused = { reason: 'owner', path: '/home/me/.local/share/aurago/bin' };
    assert.equal(short(remedy('dlv', { remote: true, debuggers: own })), 'dlv debugFolderOwner', 'nothing is promised that a command cannot do');
    assert.equal(short(remedy('debugpy', { remote: true, debuggers: own })), 'debugpy debugServerLacks install command debugInstallWhere');
    [['link', 'debugFolderLink'], ['unchecked', 'debugFolderUnchecked'], ['new', 'debugFolderUnchecked']].forEach(([reason, key]) => assert.equal(short(remedy('dlv', { remote: true, debuggers: server({ refused: { reason, path: '/x' } }) })), 'dlv ' + key));
});

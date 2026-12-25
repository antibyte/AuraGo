const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { test } = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const { LIMITS, bytesOf, envBytes } = pureModel('server-limits.js');

test('a text is as long as the server counts it', () => {
    for (const text of ['', 'abc', 'ümlaut', '\u20ac', 'a\u{1f600}b', 'x'.repeat(70) + '\u00e4']) assert.equal(bytesOf(text), Buffer.byteLength(text), text);
    assert.equal(envBytes({ PORT: '80', NAME: '\u00fc' }), 4 + 2 + 2 + 4 + 2 + 2);
    assert.equal(envBytes(undefined), 0);
});

// The numbers of the server, where its source lies in the same tree or CS_SERVER_SOURCE says where.
const SERVER = process.env.CS_SERVER_SOURCE || path.join(__dirname, '../../../../../internal/server');
test('the limits are those of the server', { skip: !fs.existsSync(path.join(SERVER, 'code_studio_runs_spec.go')) && 'the server is not in this tree' }, () => {
    const number = (name, pattern) => {
        const found = pattern.exec(fs.readFileSync(path.join(SERVER, name), 'utf8'));
        assert.ok(found, `${pattern} in ${name}`);
        return Number(found[1]) << Number(found[2] || 0);
    };
    const spec = name => number('code_studio_runs_spec.go', new RegExp(name + '\\s*= (\\d+)(?: << (\\d+))?'));
    const folder = fs.readdirSync(SERVER).find(name => /^code_studio_.*[^t]\.go$/.test(name) && /func codeStudioNewFolderPath/.test(fs.readFileSync(path.join(SERVER, name), 'utf8')));
    const remote = fs.readdirSync(SERVER).find(name => /func checkCodeStudioGitRemoteURL/.test(fs.readFileSync(path.join(SERVER, name), 'utf8')));
    assert.deepEqual({ ...LIMITS }, {
        command: spec('codeStudioRunCommandLimit'), env: spec('codeStudioRunEnvLimit'), variables: spec('codeStudioRunEnvEntries'), entry: spec('codeStudioRunEntryLimit'),
        input: number('code_studio_runs_ws.go', /codeStudioRunInputLimit = (\d+) << (\d+)/), address: number(remote, /len\(raw\) > (\d+)/),
        folder: number(folder, /len\(path\) > (\d+)/), part: number(folder, /len\(part\) > (\d+)/)
    });
    assert.match(fs.readFileSync(path.join(SERVER, 'code_studio_runs_spec.go'), 'utf8'), /len\(name\) \+ len\(value\) \+ 2/, 'how variables are counted');
});

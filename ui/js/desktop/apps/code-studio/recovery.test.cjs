const test = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const { pureModel } = require('./commands.fixture.cjs');

const source = name => readFileSync(join(__dirname, name + '.js'), 'utf8');

test('JSON formatting is idempotent and preserves raw tokens without rawJSON', () => {
    const file = source('format');
    const format = vm.runInNewContext(file.slice(file.indexOf('function formatJsonText'), file.indexOf('function formatScriptOptions')) + '\nformatJsonText', { JSON: { parse: JSON.parse } });
    const text = '{"z":[],"12":{},"2":-0.00,"id":9007199254740993,"id":1e+60,"s":"\\u0020, :[\\"{}]","a":[null,true,false]}';
    for (const end of ['', '\n', '\r\n']) {
        const output = format(text + end, { insertSpaces: false });
        assert.ok(output.includes((end || '\n') + '\t"z": []'));
        assert.deepEqual(output.match(/"(?:\\.|[^"\\])*"|[^\s]/g), text.match(/"(?:\\.|[^"\\])*"|[^\s]/g));
        assert.equal(output.endsWith('\n'), !!end);
        assert.equal(format(output, { insertSpaces: false }), output);
    }
    assert.throws(() => format('{"trailing":1,}', {}), SyntaxError);
});

test('symbol search continues through the ninth repository and remembers partial coverage', async () => {
    const entry = { files: {}, names: new Set(), repositories: Array.from({ length: 9 }, (_, i) => 'r' + i), symbols: new Map() };
    const seen = [];
    let cut = false;
    const context = {
        state: { workspaceId: 'ws' }, on() {}, sameWorkspace: () => () => true,
        activeTab: () => null, isSourceTab: () => false, projectIndex: () => entry, refreshProjectIndex: async () => {},
        INDEX_MODEL: pureModel('project-index-model.js'), SYMBOL_MODEL: pureModel('symbols-model.js'), SYMBOL_HITS: 400,
        LSP_LANGUAGES: [], languageForPath: () => 'go', outlineTypeSign: () => '',
        OUTLINE_RULES: { go: [{ kind: 'function', regex: /^func (\w+)/ }] },
        runAsyncStep: (_, fn) => fn(), runWithInstance: (_, fn) => fn(),
        apiClient: { async search({ repo }) {
            seen.push(repo);
            return { truncated: cut, results: repo === 'r8' ? [{ path: '/workspace/r8/a.go', line: 1, preview: 'func Ninth() {}' }] : [] };
        } }
    };
    vm.runInNewContext(source('project-index').split('/* ---- Symbols of the project ---- */')[1], context);
    const lookup = context.lookUpProjectSymbols;
    const progress = [];
    await lookup('Ni', { came: () => progress.push(context.knownProjectSymbols('Ni').searched) });
    assert.deepEqual(progress, [8, 9]);
    assert.equal(context.knownProjectSymbols('Ni').symbols[0].name, 'Ninth');
    assert.equal(context.knownProjectSymbols('Ni').complete, true);
    await lookup('Ni');
    assert.equal(seen.length, 9);
    entry.repositories = ['r8'];
    entry.symbols.clear();
    cut = true;
    await lookup('Ni');
    for (let n = 0; n < 2; n++) {
        const cached = context.knownProjectSymbols('Ni');
        assert.equal(cached.finished, true);
        assert.equal(cached.complete, false);
    }
    const controller = new AbortController();
    await lookup('Ni', { signal: controller.signal, came: () => controller.abort() });
    assert.equal(context.knownProjectSymbols('Ni').finished, true);
});

test('an unreadable favourite falls back without retiring a distinct draft', async () => {
    const candidates = [
        { kind: 'file', workspace: 'local', path: 'a', page: 'two', at: 2, key: 'new' },
        { kind: 'file', workspace: 'local', path: 'a', page: 'one', at: 1, key: 'old' }
    ];
    const file = source('drafts');
    const read = vm.runInNewContext(file.slice(file.indexOf('async function draftsFor'), file.indexOf('async function readWithDraft')) + '\ndraftsFor', {
        DRAFTS: pureModel('drafts-model.js'), listDrafts: async () => candidates, draftPage: () => 'other',
        shownDrafts: async () => new Set(), readDraftText: async draft => draft.key === 'new' ? null : 'readable'
    });
    const result = await read({ workspaceId: 'local' }, 'file');
    assert.equal(result.get('a').text, 'readable');
});

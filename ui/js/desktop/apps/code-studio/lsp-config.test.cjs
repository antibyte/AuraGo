// The settings of the language servers, against what the real servers asked for and answered (ui/testdata/code-studio-lsp).
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');
const { recorded } = require('./lsp-answers.fixture.cjs');

const CONFIG = pureModel('lsp-config.js');
const LANGUAGES = ['go', 'typescript', 'python', 'cpp', 'wasbas'];
const plain = value => JSON.parse(JSON.stringify(value));
const kindsOf = answer => [...new Set((answer || []).map(hint => ({ 1: 'type', 2: 'parameter', type: 'type', parameter: 'parameter' })[hint.kind]))].sort();

test('every question of a server for its settings gets one answer for each item', () => {
    LANGUAGES.forEach(language => recorded(language).asked.filter(entry => entry.method === 'workspace/configuration').forEach(({ params }) => {
        const answer = CONFIG.configuration(params);
        assert.equal(answer.length, params.items.length, language);
        answer.forEach((value, i) => assert.ok(value === null || typeof value === 'object', `${language} ${params.items[i].section}`));
    }));
    for (const nothing of [undefined, null, {}, { items: null }]) assert.deepEqual(plain(CONFIG.configuration(nothing)), []);
    assert.deepEqual(plain(CONFIG.configuration({ items: [{ section: 'constructor' }, {}, null, { section: 'pyright' }] })), [null, null, null, null]);
});

test('gopls gets its settings under the name it asks for', () => {
    const [question] = recorded('go').asked;
    const [answer] = CONFIG.configuration(question.params);
    assert.deepEqual([answer.hints.parameterNames, answer.hints.assignVariableTypes, answer.symbolScope], [true, true, 'workspace']);
});

test('with these settings the servers send both kinds of hints', () => {
    // An unknown name of a setting gives no error, the hints are just missing. So the recorded answers are the proof.
    ['go', 'typescript', 'cpp'].forEach(language => {
        const { hintMethod, capabilities, inlayHint } = recorded(language);
        assert.equal(CONFIG.hintMethod(capabilities), hintMethod, language);
        assert.deepEqual(kindsOf(inlayHint), ['parameter', 'type'], language);
    });
    assert.ok(CONFIG.initializationOptions('typescript').preferences.includeInlayParameterNameHints);
    assert.equal(CONFIG.initializationOptions('go'), undefined);
    assert.equal(CONFIG.initializationOptions('toString'), undefined);
});

test('a server without hints is not asked for them', () => {
    ['python', 'wasbas'].forEach(language => assert.equal(CONFIG.hintMethod(recorded(language).capabilities), '', language));
    assert.equal(CONFIG.hintMethod(null), '');
});

test('the search for symbols leaves out the standard library', () => {
    LANGUAGES.filter(language => Array.isArray(recorded(language).workspaceSymbol)).forEach(language => {
        recorded(language).workspaceSymbol.forEach(symbol => assert.match(symbol.location.uri, /^file:\/\/\/workspace\//, language));
    });
});

test('the page says what it can do', () => {
    const { workspace, textDocument } = plain(CONFIG.CLIENT_CAPABILITIES);
    assert.equal(workspace.configuration, true, 'gopls sends no hints to a page that cannot be asked');
    assert.equal(workspace.inlayHint.refreshSupport, true);
    assert.equal(textDocument.documentSymbol.hierarchicalDocumentSymbolSupport, true, 'otherwise the list is flat');
    ['inlayHint', 'callHierarchy', 'implementation', 'typeDefinition', 'rename'].forEach(name => assert.ok(textDocument[name], name));
});

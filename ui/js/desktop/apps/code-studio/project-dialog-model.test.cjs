// What the dialog for a new project accepts and says. The cases are those of the server: code_studio_templates/templates_test.go
// and code_studio_projects_test.go. ui/code_studio_templates_contract_test.go compares the two rules themselves.
// Run: node --test ui/js/desktop/apps/code-studio/project-dialog-model.test.cjs
const assert = require('node:assert/strict');
const test = require('node:test');
const { pureModel } = require('./commands.fixture.cjs');

const NEW = pureModel('project-dialog-model.js', 'lost-answer.js', 'server-limits.js');
const GO = NEW.templateOf('go-service');
const PYTHON = NEW.templateOf('python');
const APP = NEW.templateOf('desktop-app');
const say = label => label && label.text.replace('{{count}}', label.vars.count);

test('the names of the server', () => {
    for (const name of ['a', '7', 'my-app', 'a--b', 'con1', 'x'.repeat(49), 'vendor']) assert.equal(NEW.nameProblem(name, PYTHON), null, name);
    for (const name of ['', '-a', 'a-', 'My-app', 'my_app', 'my app', 'a/b', '..', '.', 'a.b', String.fromCodePoint(0xe4), 'a\n', '$(id)', 'con', 'nul', 'com1', 'lpt9', 'x'.repeat(50)]) {
        assert.ok(NEW.nameProblem(name, PYTHON), JSON.stringify(name));
    }
    assert.ok(NEW.nameProblem('vendor', GO) && NEW.nameProblem('testdata', GO));
});

test('one sentence, about the first mistake', () => {
    const cases = {
        '': 'Give the project a name.', 'büro': 'Only lowercase letters, digits and hyphens.', '-b.': 'Only lowercase letters, digits and hyphens.', '-a': 'Begins and ends with a letter or a digit.',
        'a-': 'Begins and ends with a letter or a digit.', [`${'x'.repeat(60)}`]: 'At most 49 characters.', con: 'This name is reserved.'
    };
    for (const [name, sentence] of Object.entries(cases)) assert.equal(say(NEW.nameProblem(name, GO)), sentence, name);
    // Nobody is told about the end of a name before it is there.
    assert.equal(NEW.nameProblem('my-', GO, { typing: true }), null);
    assert.equal(NEW.nameProblem('', GO, { typing: true }), null);
    assert.equal(say(NEW.nameProblem('-my', GO, { typing: true })), 'Begins and ends with a letter or a digit.');
});

test('capital letters and spaces are put right without moving the caret', () => {
    const tidy = (text, caret) => { const { text: name, caret: place } = NEW.tidyName(text, caret); return `${name.slice(0, place)}|${name.slice(place)}`; };
    assert.equal(tidy('Mein Dienst'), 'mein-dienst|');
    assert.equal(tidy('meinX-dienst', 5), 'meinx|-dienst');
    assert.equal(tidy('my_App 2', 3), 'my-|app-2');
    assert.equal(tidy('  Mein', 2), '|mein');
    assert.equal(tidy('  Mein', 1), '|mein');
    // A capital that becomes two characters: the caret stays behind both.
    const wide = String.fromCodePoint(0x130);
    assert.equal(NEW.tidyName(wide + 'x', 1).caret, wide.toLowerCase().length);
    assert.equal(tidy('büro.x', 4), 'büro|.x');
    assert.equal(tidy(''), '|');
});

test('the folders of the server', () => {
    const good = { app: 'app', ' a/b ': 'a/b', '/workspace/x/': 'x', 'a\\b': 'a/b', './a//b/.': 'a/b', 'mein Dienst': 'mein Dienst', ['x'.repeat(255)]: 'x'.repeat(255) };
    for (const [raw, folder] of Object.entries(good)) assert.equal(NEW.folderOf(raw), folder, raw);
    const bad = ['', '  ', '../up', '/etc/app', '/workspace', '/workspacex/a', '.', '/', 'a/../b', 'a/.GIT/hooks', '.git', 'a/.aurago-new', 'a\nb', 'a\0b', 'x'.repeat(256), 'ä'.repeat(128), Array(300).fill('abc').join('/')];
    for (const raw of bad) {
        assert.equal(NEW.folderOf(raw), null, JSON.stringify(raw));
        assert.ok(NEW.folderProblem(raw));
    }
    assert.equal(say(NEW.folderProblem('')), 'Say in which folder it should go.');
    assert.equal(NEW.appFolder('liste'), 'Apps/liste');
});

test('a folder inside a repository gets none of its own', () => {
    assert.equal(NEW.repositoryAround('orbit/tools/a', ['orbit', 'orbit/tools', 'other']), 'orbit/tools');
    assert.equal(NEW.repositoryAround('orbit-2', ['orbit']), null);
    assert.equal(NEW.repositoryAround('orbit', ['orbit']), null);
    assert.equal(NEW.repositoryAround('orbit', ['']), '');
    assert.equal(NEW.repositoryAround('orbit', undefined), null);
});

test('what is missing is only what the workspace has denied', () => {
    const wasbas = NEW.templateOf('wasbas');
    const missing = (template, tools) => { const { start, tests } = NEW.missingFor(template, tools); return [Array.from(start), Array.from(tests)]; };
    assert.deepEqual(missing(wasbas, { wasbas_dev: false }), [['wasbas_dev'], ['wasbas_dev']]);
    assert.deepEqual(missing(wasbas, { go: true }), [[], []]);
    assert.deepEqual(missing(wasbas, null), [[], []]);
    assert.deepEqual(missing(APP, { node: false, npm: true }), [[], ['node']]);
});

test('a suggestion is always a name the server takes, and one that is free', () => {
    for (const template of NEW.TEMPLATES) {
        assert.equal(NEW.nameProblem(template.suggest.text, template), null, template.id);
        assert.equal(NEW.suggestedName(template, 'Größe', []), template.suggest.text, 'a translation that is no name');
    }
    const python = NEW.templateOf('python');
    assert.equal(NEW.suggestedName(python, 'Mein Bericht'), 'mein-bericht');
    assert.equal(NEW.suggestedName(python, 'mein-bericht', ['Mein-Bericht', 'mein-bericht-2']), 'mein-bericht-3');
    assert.equal(NEW.suggestedName(python, 'x'.repeat(49)), python.suggest.text, 'no room for a number');
    assert.equal(NEW.suggestedName(NEW.templateOf('go-service'), 'vendor'), 'my-service');
});

test('every error has its place', () => {
    const at = (code, template = PYTHON) => NEW.fieldOfError(code, template);
    for (const code of ['project_name_invalid', 'app_exists']) assert.equal(at(code), 'name', code);
    for (const code of ['invalid_path', 'target_not_empty', 'target_busy', 'permission_denied']) {
        assert.equal(at(code), 'folder', code);
        assert.equal(at(code, APP), 'name', code); // it has no field for a folder
    }
    for (const code of ['disk_full', 'local_only', 'apps_disabled', 'project_failed', 'git_not_installed', '']) assert.equal(at(code), '', code);
    assert.ok(NEW.isUnsure({ code: 'workspace_timeout', status: 504 }));
    assert.ok(NEW.isUnsure({ status: 502, code: 'project_failed', body: { may_have_changed: true } }));
    assert.ok(NEW.isUnsure(new TypeError('Failed to fetch')));
    assert.ok(!NEW.isUnsure({ status: 409, code: 'target_not_empty' }) && !NEW.isUnsure({ code: 'workspace_changed' }) && !NEW.isUnsure(null));
});

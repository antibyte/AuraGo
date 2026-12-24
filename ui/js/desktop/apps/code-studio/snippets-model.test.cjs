// Tests for snippets-model.js and snippets-data.js. Run: node --test ui/js/desktop/apps/code-studio/snippets-model.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

function load(name) {
    const mod = { exports: {} };
    vm.runInThisContext(`(function (module) {${fs.readFileSync(path.join(__dirname, name), 'utf8')}\n})`)(mod);
    return mod.exports;
}
const { fittingSnippets, numberedFields, snippetLine, snippetText, wordBefore } = load('snippets-model.js');
const SNIPPETS = load('snippets-data.js');
const names = (list, before, options = {}) => {
    const at = wordBefore(before, options.html);
    return at ? fittingSnippets(list, at, options).map(([label]) => label) : [];
};

test('a snippet begins with the word and stands at the beginning of a statement', () => {
    assert.deepEqual(names(SNIPPETS.go, '\tif'), ['iferr', 'ifwrap', 'ifok']);
    assert.deepEqual(names(SNIPPETS.go, '\tx := if'), []);
    assert.deepEqual(names(SNIPPETS.go, '\tx(); ife'), ['iferr']);
    assert.deepEqual(names(SNIPPETS.go, 'a.if'), [], 'after a dot');
    assert.deepEqual(names(SNIPPETS.cpp, 'p->fo'), []);
    assert.deepEqual(names(SNIPPETS.cpp, 'std::fo'), []);
    assert.deepEqual(names(SNIPPETS.javascript, 'const f = ar'), ['arrow'], 'an expression may stand inside');
    assert.deepEqual(names(SNIPPETS.wasbas, 'sel'), ['Select'], 'small letters find it as well');
});

test('one letter and whole lines offer nothing unless they are asked for', () => {
    assert.deepEqual(names(SNIPPETS.c, 'i'), []);
    assert.ok(names(SNIPPETS.c, 'i', { explicit: true }).includes('ifelse'));
    assert.deepEqual(names(SNIPPETS.wasbas, 'Do'), []);
    assert.deepEqual(names(SNIPPETS.wasbas, 'DoW'), ['DoWhile']);
    assert.equal(names(SNIPPETS.c, '', { explicit: true }).length, SNIPPETS.c.filter(([, , where]) => where !== 'inside').length + SNIPPETS.c.filter(([, , where]) => where === 'inside').length);
});

test('in HTML they come after < or when asked for, not while a text is written', () => {
    const html = { html: true };
    assert.deepEqual(names(SNIPPETS.html, 'a new form', html), []);
    assert.deepEqual(names(SNIPPETS.html, '  <fo', html), ['form']);
    assert.deepEqual(names(SNIPPETS.html, '  </fo', html), []);
    assert.deepEqual(names(SNIPPETS.html, 'fo', { html: true, explicit: true }), ['form']);
    assert.equal(wordBefore('  <fo', true).from, 3);
});

test('style sheets have snippets around and in the braces', () => {
    assert.deepEqual(names(SNIPPETS.css, 'me', { place: 'rule' }), ['media']);
    assert.deepEqual(names(SNIPPETS.css, '    ce', { place: 'value' }), ['centered']);
    assert.deepEqual(names(SNIPPETS.css, '    ce', { place: 'rule' }), []);
    assert.deepEqual(names(SNIPPETS.css, '    align-items: ce', { place: 'value' }), []);
});

test('places get numbers in the order of the text, the same name the same number', () => {
    assert.equal(numberedFields('For ${i} = ${1} To ${10}\n${}\n${i}${}'), 'For ${1:i} = ${2:1} To ${3:10}\n${4}\n${1:i}${5}');
    assert.equal(snippetLine('if (${a}) {\n\t${}\n}'), 'if (a) { … }');
    assert.equal(snippetLine('one two three', 8), 'one two…');
    assert.equal(snippetText('if (${a}) {\n\t${}\n}\n'), 'if (a) {\n\t\n}');
});

test('every snippet is complete', () => {
    assert.deepEqual(Object.keys(SNIPPETS).sort(), ['c', 'cpp', 'css', 'go', 'html', 'javascript', 'jsx', 'python', 'tsx', 'typescript', 'wasbas']);
    // What the languages of CodeMirror bring themselves.
    const known = { go: ['func', 'var', 'type', 'const', 'for', 'select', 'case', 'switch', 'if', 'import'], javascript: ['function', 'for', 'do', 'while', 'try', 'if', 'class', 'import'], python: ['def', 'for', 'while', 'try', 'if', 'class', 'import', 'from'] };
    for (const [language, list] of Object.entries(SNIPPETS)) {
        const labels = list.map(([label]) => label);
        assert.equal(new Set(labels).size, labels.length, language + ' has a name twice');
        for (const [label, text, where] of list) {
            const place = `${language} ${label}`;
            assert.match(label, /^[A-Za-z]{2,14}$/, place);
            assert.ok([undefined, 'inside', 'rule', 'value'].includes(where), place);
            assert.equal(where === 'rule' || where === 'value', language === 'css', place);
            assert.ok(!(known[language] || []).includes(label), place + ' exists already');
            assert.ok(!/^ | $/m.test(text), place + ' is indented with tabs');
            assert.match(text, /\$\{/, place);
            for (const [open, close] of ['{}', '()', '[]']) assert.equal(snippetText(text).split(open).length, snippetText(text).split(close).length, place + ' ' + open);
        }
    }
});

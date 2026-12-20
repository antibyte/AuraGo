// Unit tests for the WasBas rules of ui/js/desktop/apps/code-studio/outline.js.
// Run: node --test ui/js/desktop/apps/code-studio/outline-wasbas.test.cjs
//
// outline.js is a part of the code-studio bundle and not a module, so the rule table is read from the source and
// evaluated in a vm. The test fails loudly when the table moves, which is the moment to update it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const source = fs.readFileSync(path.join(__dirname, 'outline.js'), 'utf8');
const start = source.indexOf('    const JAVASCRIPT_RULES = [');
const end = source.indexOf('\n    function outlineLanguage(', start);
assert.ok(start >= 0 && end > start, 'outline.js must still hold OUTLINE_RULES in front of outlineLanguage()');
const sandbox = { console };
vm.createContext(sandbox);
vm.runInContext(source.slice(start, end) + '\n;globalThis.rules = OUTLINE_RULES;', sandbox, { filename: 'outline.js' });
const rules = sandbox.rules;

// The rule application of scanDocumentSymbols(): the first rule that matches a line names the symbol.
function scan(text) {
    const out = [];
    text.split('\n').forEach(raw => {
        const trimmed = raw.trim();
        if (!trimmed || trimmed.startsWith('//')) return;
        for (const rule of rules.wasbas) {
            const match = rule.regex.exec(raw);
            if (!match) continue;
            out.push([match[1], rule.kind]);
            break;
        }
    });
    return out;
}

test('the table holds WasBas rules', () => {
    assert.ok(Array.isArray(rules.wasbas) && rules.wasbas.length >= 5, 'OUTLINE_RULES.wasbas must hold the declaration rules');
});

test('plain declarations keep their name and kind', () => {
    const text = [
        'Function Greeting(name As String) As String',
        'Sub Main()',
        'Property Value As Integer',
        'Class Animal',
        'Interface Shape',
        'Enum Light',
        'Type Box',
        'Const Limit = 10',
        'Dim total As Integer'
    ].join('\n');
    assert.deepEqual(scan(text), [
        ['Greeting', 'function'], ['Main', 'function'], ['Value', 'function'], ['Animal', 'class'],
        ['Shape', 'type'], ['Light', 'type'], ['Box', 'type'], ['Limit', 'variable'], ['total', 'variable']
    ]);
});

test('modifier words in front of a declaration do not hide it', () => {
    const text = [
        'Public Function Greet(name As String) As String',
        'Private Sub Helper()',
        'Shared Function Total() As Integer',
        'Protected Property Value As Integer',
        'MustOverride Sub Speak()',
        'Overrides Sub Speak()',
        'ReadOnly Property Name As String',
        'Default Property Item(index As Integer) As String',
        'MustInherit Class Animal',
        'NotInheritable Class Dog',
        'Public Interface Shape',
        'Public Enum Light',
        'Public Type Box',
        'Public Const Limit = 10',
        'Public Dim total As Integer',
        'Tool Sub Ask(question As String)'
    ].join('\n');
    assert.deepEqual(scan(text), [
        ['Greet', 'function'], ['Helper', 'function'], ['Total', 'function'], ['Value', 'function'], ['Speak', 'function'],
        ['Speak', 'function'], ['Name', 'function'], ['Item', 'function'], ['Animal', 'class'], ['Dog', 'class'],
        ['Shape', 'type'], ['Light', 'type'], ['Box', 'type'], ['Limit', 'variable'], ['total', 'variable'], ['Ask', 'function']
    ]);
});

test('QB forms: Dim Shared, Static and an operator named by its token', () => {
    const text = [
        'Dim Shared g As Integer',
        'Static counter As Integer',
        'Operator +(a As Vec2, b As Vec2) As Vec2',
        'Public Operator =(a As Vec2, b As Vec2) As Boolean'
    ].join('\n');
    assert.deepEqual(scan(text), [['g', 'variable'], ['counter', 'variable'], ['+', 'function'], ['=', 'function']]);
});

test('a field of a type may be written without Dim', () => {
    const text = ['Public legs As Integer', 'Private name As String', 'Protected total As Double'].join('\n');
    assert.deepEqual(scan(text), [['legs', 'variable'], ['name', 'variable'], ['total', 'variable']]);
});

test('WasBas is case insensitive', () => {
    const text = ['function greet()', 'DIM total AS Integer', 'shared sub helper()', 'dim shared g as integer'].join('\n');
    assert.deepEqual(scan(text), [['greet', 'function'], ['total', 'variable'], ['helper', 'function'], ['g', 'variable']]);
});

test('statements, block ends and text in strings are not declarations', () => {
    const text = [
        'End Function',
        'End Class',
        'Print total',
        '    total = Dim',
        '    message = "Dim x As Integer"',
        '    Shared total',
        '    Import Util',
        '    Return Greeting(name)'
    ].join('\n');
    assert.deepEqual(scan(text), []);
});

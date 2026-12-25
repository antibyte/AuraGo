// Tests for the icon names of the studio.
// Run: node --test ui/js/desktop/apps/code-studio/icons.test.cjs
//
// csIcon() draws a small circle for a name it does not know, so a wrong name breaks nothing and is easy to miss. These
// tests read every part of the bundle and compare the names in it with the table in icons.js.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const { CS_ICONS, CS_ICON_ALIASES, csIcon } = vm.runInNewContext(`(() => {
const esc = String; const tr = (key, text) => text;
${read('icons.js')}
return { CS_ICONS, CS_ICON_ALIASES, csIcon }; })()`);
const known = name => Object.hasOwn(CS_ICONS, name) || Object.hasOwn(CS_ICON_ALIASES, name);
const parts = fs.readdirSync(__dirname).filter(name => name.endsWith('.js') && name !== 'icons.js');
const code = part => read(part).replace(/^\s*\/\/.*$/gm, '');

// The text of the arguments that start at index, split at the commas of the outermost level.
function splitArguments(source, index) {
    const result = [];
    let depth = 0;
    let start = index;
    for (let i = index; i < source.length; i += 1) {
        const letter = source[i];
        if (letter === '\'' || letter === '"') {
            for (i += 1; i < source.length && source[i] !== letter; i += 1) if (source[i] === '\\') i += 1;
        } else if (letter === '`') {
            for (i += 1; i < source.length && source[i] !== '`'; i += 1) {
                if (source[i] === '\\') i += 1;
                else if (source[i] === '$' && source[i + 1] === '{') i = splitArguments(source, i + 2).end;
            }
        } else if ('([{'.includes(letter)) depth += 1;
        else if (')]}'.includes(letter)) {
            if (!depth) return { list: [...result, source.slice(start, i).trim()], end: i };
            depth -= 1;
        } else if (letter === ',' && !depth) {
            result.push(source.slice(start, i).trim());
            start = i + 1;
        }
    }
    return { list: result, end: source.length };
}

const calls = (source, name) => Array.from(source.matchAll(new RegExp(`(?<![\\w.$]|function )${name}\\(`, 'g')),
    match => splitArguments(source, match.index + match[0].length).list);

// The names an expression can become: 'a', or both ends of condition ? 'a' : 'b'. What it compares with is no name.
const literals = text => Array.from(text.replace(/[!=]==\s*'[^']*'/g, '').matchAll(/'([^']*)'/g), match => match[1]).filter(Boolean);

function namesIn(source) {
    const names = [];
    const computed = [];
    const take = text => (literals(text).length ? names.push(...literals(text).filter(name => name !== 'panel-')) : computed.push(text)); // 'panel-' + dock: below
    calls(source, 'csIcon').forEach(([name]) => take(name));
    calls(source, 'setIcon').forEach(([, name]) => take(name || ''));
    // icon: 'x' of commands, views, menu and status items.
    for (const match of source.matchAll(/\b(?:icon|tabIcon|confirmIcon):\s*/g)) take(splitArguments(source, match.index + match[0].length).list[0]);
    // Small builders of a part: const button = (hook, icon, label) => ... csIcon(icon, 14) ...
    for (const match of source.matchAll(/const (\w+) = \(([^)]*\bicon\b[^)]*)\) => `/g)) {
        const at = match[2].split(',').findIndex(parameter => parameter.trim() === 'icon');
        calls(source, match[1]).forEach(list => take(list[at] || ''));
    }
    return { names, computed };
}

test('every icon name in the parts of the studio exists', () => {
    const unknown = [];
    let count = 0;
    parts.forEach(part => namesIn(code(part)).names.forEach(name => {
        if (part === 'workspace-connect-folders.js' && /[^\x20-\x7e]/.test(name)) return; // An icon for the central file picker, which has its own.
        count += 1;
        if (!known(name)) unknown.push(`${part}: ${name}`);
    }));
    assert.deepEqual(unknown, [], 'these names would show the placeholder circle');
    assert.ok(count > 200, `the search for names finds only ${count} of them, it no longer understands the sources`);
});

test('names that come from data are of a known kind', () => {
    // Add a line only when all values of the new expression are checked: here, or as "icon:" in the test above.
    const allowed = new Set(['', 'true', 'name', 'icon', 'confirmIcon', 'item.icon', 'entry.icon', 'view.icon', 'command.icon', 'action.icon', 'problem.severity', 'read(item.icon)',
        'commandTable.get(id).icon', 'sign', 'PROBLEM_KINDS[problem.severity].icon', 'device.icon', 'PREVIEW_DEVICES[id].icon', 'part.icon', 'icons[name]', 'section.icon', 'look.icon', 'source.icon',
        'starter.icon', 'AURA_CHIPS[item.kind].icon', 'AURA_CHIPS[item ? item.kind : key].icon', 'TEST_LENS_ICONS[stands]', 'kind', 'course.kind']);
    const found = parts.flatMap(part => namesIn(code(part)).computed.map(text => text.replace(/^.*\? '' : |\s*\|\|\s*''$|^''$/g, '')).filter(text => !allowed.has(text)).map(text => `${part}: ${text}`));
    assert.deepEqual(found, []);
    ['error', 'warning', 'info', 'hint', 'run', 'terminal'].forEach(severity => assert.ok(known(severity), severity));
    ['merge', 'rebase', 'cherry-pick', 'revert'].forEach(kind => assert.ok(known(kind), kind)); // git-operation-model.js KINDS
    ['success', 'error', 'skipped', 'clock', 'help', 'pending', 'loading', 'run'].forEach(sign => assert.ok(known(sign), sign)); // TEST_SIGNS and TEST_LENS_ICONS
    ['left', 'bottom', 'right'].forEach(dock => assert.ok(known('panel-' + dock), dock));
});

test('second names lead to a drawing, and only an unknown name gets the circle', () => {
    Object.entries(CS_ICON_ALIASES).forEach(([name, target]) => assert.ok(Object.hasOwn(CS_ICONS, target), `${name} -> ${target}`));
    const circle = csIcon('no-such-icon', 24);
    Object.keys(CS_ICONS).forEach(name => assert.notEqual(csIcon(name, 24), circle, name));
});

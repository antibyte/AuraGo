const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

// package.json has "type": "module": run the UMD source in a vm with a fake module, like workspace-model.test.cjs.
const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'shortcut-keys.js'), 'utf8'), { module: mod, window: {} });
const KEYS = mod.exports;
const BACKSLASH = String.fromCharCode(92);

const windows = { mac: false, layout: KEYS.US, browser: 'chromium', app: false };
const german = Object.assign({}, windows, { layout: KEYS.GERMAN });
const mac = Object.assign({}, windows, { mac: true });
// press('Ctrl+Shift', '?', 'Minus') is what a browser reports.
const press = (modifiers, key, code, altGraph) => ({
    ctrlKey: modifiers.includes('Ctrl'), shiftKey: modifiers.includes('Shift'), altKey: modifiers.includes('Alt'), metaKey: modifiers.includes('Meta'),
    key, code, getModifierState: name => name === 'AltGraph' && !!altGraph
});

test('letters follow the character, not the place, and survive Alt and other alphabets', () => {
    assert.ok(KEYS.matches(press('Ctrl', 'p', 'KeyP'), 'Ctrl+P', windows));
    assert.ok(KEYS.matches(press('Ctrl+Shift', 'P', 'KeyP'), 'Ctrl+Shift+P', windows));
    assert.ok(!KEYS.matches(press('Ctrl+Shift', 'P', 'KeyP'), 'Ctrl+P', windows));
    assert.ok(!KEYS.matches(press('', 'p', 'KeyP'), 'Ctrl+P', windows));
    // The German Z lies where the American Y is. Undo must not be redo.
    assert.ok(KEYS.matches(press('Ctrl', 'z', 'KeyY'), 'Ctrl+Z', german));
    assert.ok(!KEYS.matches(press('Ctrl', 'z', 'KeyY'), 'Ctrl+Y', german));
    assert.ok(KEYS.matches(press('Ctrl', 'з', 'KeyP'), 'Ctrl+P', windows), 'Cyrillic');
    assert.ok(KEYS.matches(press('Alt', '∑', 'KeyW'), 'Alt+W', mac), 'Option types a sign on a Mac');
    assert.ok(KEYS.matches(press('Meta+Alt', 'Dead', 'KeyN'), 'Ctrl+Alt+N', mac), 'a dead key');
    assert.ok(!KEYS.matches(press('Ctrl', 'ö', 'Semicolon'), 'Ctrl+P', german));
});

test('the Windows key is not Ctrl, and on a Mac Ctrl is not the Command key', () => {
    assert.ok(!KEYS.matches(press('Meta', 'k', 'KeyK'), 'Ctrl+K', windows));
    assert.ok(!KEYS.matches(press('Ctrl+Meta', 'k', 'KeyK'), 'Ctrl+K', windows));
    assert.ok(KEYS.matches(press('Meta', 'k', 'KeyK'), 'Ctrl+K', mac));
    assert.ok(!KEYS.matches(press('Ctrl', 'k', 'KeyK'), 'Ctrl+K', mac));
    assert.ok(KEYS.matches(press('Ctrl', 'g', 'KeyG'), 'Control+G', mac));
    assert.ok(KEYS.matches(press('Ctrl', 'g', 'KeyG'), 'Control+G', windows));
    // Back and forward of a German Mac: the minus lies where the American slash is.
    const germanMac = Object.assign({}, mac, { layout: KEYS.GERMAN });
    assert.ok(KEYS.matches(press('Ctrl', '-', 'Slash'), 'Control+-', germanMac));
    assert.ok(KEYS.matches(press('Ctrl+Shift', '_', 'Slash'), 'Control+Shift+-', germanMac));
    assert.ok(!KEYS.matches(press('Ctrl+Shift', '_', 'Slash'), 'Control+-', germanMac));
});

test('zoom works with and without Shift, on the number pad and on a German keyboard', () => {
    for (const event of [press('Ctrl', '=', 'Equal'), press('Ctrl+Shift', '+', 'Equal'), press('Ctrl', '+', 'NumpadAdd'), press('Ctrl', '+', 'BracketRight')]) {
        assert.ok(KEYS.matches(event, 'Ctrl+=', german), event.code + ' ' + event.key);
    }
    for (const event of [press('Ctrl', '-', 'Minus'), press('Ctrl', '-', 'Slash'), press('Ctrl+Shift', '_', 'Minus'), press('Ctrl', '-', 'NumpadSubtract')]) assert.ok(KEYS.matches(event, 'Ctrl+-', german));
    for (const event of [press('Ctrl', '0', 'Digit0'), press('Ctrl', '0', 'Numpad0'), press('Ctrl', 'à', 'Digit0'), press('Ctrl+Shift', '=', 'Digit0')]) {
        assert.ok(KEYS.matches(event, 'Ctrl+0', german));
        assert.ok(!KEYS.matches(event, 'Ctrl+=', german));
    }
    assert.ok(!KEYS.matches(press('Ctrl', 'Insert', 'Numpad0'), 'Ctrl+0', german), 'Ctrl+Insert copies');
    assert.ok(!KEYS.matches(press('Ctrl', 'ß', 'Minus'), 'Ctrl+-', german));
});

test('a German keyboard: every sign has a key that can be pressed, and no key has two', () => {
    const keys = {
        'Ctrl+`': [press('Ctrl', 'ö', 'Semicolon'), press('Ctrl', 'Dead', 'Backquote')],
        'Ctrl+/': [press('Ctrl', '#', 'Backslash'), press('Ctrl+Shift', '/', 'Digit7')],
        ['Ctrl+' + BACKSLASH]: [press('Ctrl', '<', 'IntlBackslash')],
        'Ctrl+Shift+[': [press('Ctrl+Shift', '?', 'Minus')],
        'Ctrl+Shift+]': [press('Ctrl+Shift', 'Dead', 'Equal')],
        'Ctrl+=': [press('Ctrl', '+', 'BracketRight')],
        'Ctrl+-': [press('Ctrl', '-', 'Slash')],
        'Ctrl+,': [press('Ctrl', ',', 'Comma')],
        'Ctrl+.': [press('Ctrl', '.', 'Period')]
    };
    for (const [shortcut, events] of Object.entries(keys)) {
        for (const event of events) assert.deepEqual(Object.keys(keys).filter(other => KEYS.matches(event, other, german)), [shortcut], `${event.code} ${event.key}`);
    }
});

test('an American keyboard while a German one is expected: the sign that was typed counts', () => {
    const signs = { '`': 'Backquote', '/': 'Slash', [BACKSLASH]: 'Backslash', '-': 'Minus', '=': 'Equal', ',': 'Comma', '.': 'Period' };
    for (const [sign, code] of Object.entries(signs)) {
        assert.deepEqual(Object.keys(signs).filter(other => KEYS.matches(press('Ctrl', sign, code), 'Ctrl+' + other, german)), [sign], sign);
    }
});

test('an American and a French keyboard', () => {
    assert.ok(KEYS.matches(press('Ctrl', '`', 'Backquote'), 'Ctrl+`', windows));
    assert.ok(KEYS.matches(press('Ctrl', BACKSLASH, 'Backslash'), 'Ctrl+' + BACKSLASH, windows));
    assert.ok(KEYS.matches(press('Ctrl+Shift', '{', 'BracketLeft'), 'Ctrl+Shift+[', windows));
    assert.ok(!KEYS.matches(press('Ctrl', '/', 'Slash'), 'Ctrl+-', windows));
    const french = Object.assign({}, windows, { layout: Object.assign({}, KEYS.US, { Backquote: '²', Slash: '!', Minus: ')', BracketLeft: '^', Backslash: '*', Period: ':', Comma: ';' }) });
    assert.ok(KEYS.matches(press('Ctrl', '²', 'Backquote'), 'Ctrl+`', french));
    assert.ok(KEYS.matches(press('Ctrl', '!', 'Slash'), 'Ctrl+/', french));
    assert.ok(KEYS.matches(press('Ctrl+Shift', '/', 'Period'), 'Ctrl+/', french));
    assert.equal(KEYS.label('Ctrl+/', french), 'Ctrl !');
    // Without knowing the layout: a key that types another sign of a shortcut is never read by its place.
    assert.ok(!KEYS.matches(press('Ctrl', '-', 'Slash'), 'Ctrl+/', windows));
});

test('AltGr types a character, except on a Mac', () => {
    assert.ok(KEYS.typesCharacter(press('Ctrl+Alt', '@', 'KeyQ', true), german));
    assert.ok(!KEYS.typesCharacter(press('Alt', '∑', 'KeyW', true), mac));
    assert.ok(!KEYS.typesCharacter(press('Ctrl+Alt', 'b', 'KeyB'), german));
});

test('in the terminal the shell keeps its keys', () => {
    const taken = ['Ctrl+J', 'Ctrl+P', 'Ctrl+Shift+P', 'F5', 'Ctrl+=', 'Ctrl+-', 'Ctrl+0', 'Control+`', 'Ctrl+Shift+F', 'Ctrl+Alt+B', 'Ctrl+Alt+N', 'Ctrl+Shift+M'];
    const shell = ['Ctrl+N', 'Ctrl+O', 'Ctrl+S', 'Ctrl+B', 'Ctrl+K', 'Ctrl+C', 'Ctrl+D', 'Ctrl+R', 'Ctrl+L', 'Ctrl+W', 'Ctrl+,', 'Ctrl+F', 'Ctrl+G', 'Alt+W', 'Alt+Left', 'F1', 'F3', 'F8', 'Shift+F8',
        'Ctrl+Shift+C', 'Ctrl+Shift+V', '?', 'Ctrl+' + BACKSLASH];
    for (const shortcut of taken) assert.ok(KEYS.worksInTerminal(shortcut, windows), shortcut);
    for (const shortcut of shell) assert.ok(!KEYS.worksInTerminal(shortcut, windows), shortcut);
    // The Command key never reaches a shell; the real Ctrl key does.
    for (const shortcut of ['Ctrl+S', 'Ctrl+K', 'Ctrl+Shift+A']) assert.ok(KEYS.worksInTerminal(shortcut, mac), shortcut);
    for (const shortcut of ['Ctrl+C', 'Ctrl+V', 'Control+G', 'Control+-', 'Alt+W', 'F3']) assert.ok(!KEYS.worksInTerminal(shortcut, mac), shortcut);
});

test('a shortcut that the browser keeps is not offered', () => {
    const command = { shortcut: 'Ctrl+Alt+N', moreShortcuts: ['Ctrl+N'] };
    const list = (item, env) => Array.from(KEYS.shortcutsOf(item, env));
    assert.deepEqual(list(command, windows), ['Ctrl+Alt+N']);
    assert.deepEqual(list(command, Object.assign({}, windows, { app: true })), ['Ctrl+Alt+N', 'Ctrl+N']);
    const palette = { shortcut: 'Ctrl+Shift+P', moreShortcuts: ['F1'] };
    assert.deepEqual(list(palette, windows), ['Ctrl+Shift+P', 'F1']);
    assert.deepEqual(list(palette, Object.assign({}, windows, { browser: 'firefox' })), ['F1'], 'a private window in Firefox');
    assert.deepEqual(list({ shortcut: 'Ctrl+H', mac: 'Ctrl+Alt+F' }, mac), ['Ctrl+Alt+F']);
    assert.deepEqual(list({ shortcut: 'Ctrl+H', mac: 'Ctrl+Alt+F' }, windows), ['Ctrl+H']);
    assert.deepEqual(list({}, windows), []);
});

test('the editor needs help only where the keyboard differs from the American one', () => {
    assert.ok(KEYS.editorMisses(press('Ctrl', '#', 'Backslash'), 'Ctrl+/'));
    assert.ok(KEYS.editorMisses(press('Ctrl+Shift', '?', 'Minus'), 'Ctrl+Shift+['));
    assert.ok(!KEYS.editorMisses(press('Ctrl', '/', 'Slash'), 'Ctrl+/'));
    assert.ok(!KEYS.editorMisses(press('Ctrl+Shift', '/', 'Digit7'), 'Ctrl+/'));
    assert.ok(!KEYS.editorMisses(press('Ctrl+Shift', '{', 'BracketLeft'), 'Ctrl+Shift+['));
    assert.ok(!KEYS.editorMisses(press('Ctrl', 'd', 'KeyD'), 'Ctrl+D'));
});

test('labels name the key of the keyboard', () => {
    const words = { Ctrl: 'Strg', Shift: 'Umschalt', Delete: 'Entf' };
    assert.equal(KEYS.label('Ctrl+Shift+U', german, words), 'Strg ⇧ U');
    assert.equal(KEYS.label('Shift+Alt+F', german, words), '⇧ Alt F');
    assert.equal(KEYS.label('Ctrl+Enter', german, words), 'Strg ↵');
    assert.equal(KEYS.label('Delete', german, words), 'Entf');
    assert.equal(KEYS.label('Control+`', german, words), 'Strg Ö');
    assert.equal(KEYS.label('Ctrl+/', german, words), 'Strg #');
    assert.equal(KEYS.label('Ctrl+' + BACKSLASH, german, words), 'Strg <');
    assert.equal(KEYS.label('Ctrl+Shift+[', german, words), 'Strg ⇧ ß');
    assert.equal(KEYS.label('Ctrl+=', german, words), 'Strg +');
    assert.equal(KEYS.label('Ctrl+-', german, words), 'Strg -');
    assert.equal(KEYS.label('Control+`', windows), 'Ctrl `');
    assert.equal(KEYS.label('Ctrl+=', windows), 'Ctrl =');
    assert.equal(KEYS.label('Ctrl+Alt+F', mac), '⌥⌘F');
    assert.equal(KEYS.label('Control+Shift+-', mac), '⌃⇧-');
    assert.equal(KEYS.label('F5', mac), 'F5');
    assert.equal(KEYS.label('?', german), '?');
    assert.equal(KEYS.label('', german), '');
    assert.equal(KEYS.spoken('Ctrl+Shift+U', german, words), 'Strg + Umschalt + U');
    assert.equal(KEYS.spoken('Ctrl+Alt+F', mac), 'Option + Command + F');
});

test('the layout is learned from what the keys type', () => {
    assert.ok(KEYS.isGerman(KEYS.layoutFor('de-AT')));
    assert.ok(!KEYS.isGerman(KEYS.layoutFor('en-US')));
    assert.ok(KEYS.isGerman(KEYS.learnLayout(KEYS.US, press('', 'ß', 'Minus'))));
    assert.equal(KEYS.learnLayout(KEYS.US, press('Shift', '?', 'Minus')), KEYS.US);
    assert.equal(KEYS.learnLayout(KEYS.GERMAN, press('', 'ö', 'Semicolon')), KEYS.GERMAN);
    // A German who types on an American keyboard.
    const learned = KEYS.learnLayout(KEYS.GERMAN, press('', ';', 'Semicolon'));
    assert.ok(!KEYS.isGerman(learned));
    assert.equal(KEYS.label('Ctrl+/', learned), 'Ctrl /');
    const mapped = KEYS.layoutFromMap(Object.entries(KEYS.GERMAN));
    assert.ok(KEYS.isGerman(mapped));
});

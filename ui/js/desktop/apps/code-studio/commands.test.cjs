const assert = require('node:assert/strict');
const test = require('node:test');
const { loadCommands, KEYS } = require('./commands.fixture.cjs');

const read = name => require('node:fs').readFileSync(require('node:path').join(__dirname, name), 'utf8');

const environments = {
    windows: {}, german: { layout: KEYS.GERMAN }, mac: { mac: true }, 'german mac': { mac: true, layout: KEYS.GERMAN }, firefox: { browser: 'firefox' }, app: { app: true }
};

test('every entry of a menu is a command, and no menu has one twice', () => {
    const { menus, commands } = loadCommands('en');
    const known = new Set(commands.map(command => command.id));
    const placed = [];
    const missing = [];
    for (const menu of menus) {
        for (const entry of menu.entries.filter(entry => entry !== '-')) {
            const id = entry.replace(/^\?/, '');
            if (!known.has(id)) missing.push(id);
            placed.push(id);
        }
        assert.ok(!/(^|,)-,(-|$)/.test(menu.entries.join(',')), `${menu.id}: a separator without a group`);
    }
    assert.equal(new Set(placed).size, placed.length);
    assert.deepEqual(missing, []);
    // These act on a view, not on the window; their buttons and menus are in the heads of the views. What belongs to
    // source control starts with "git-" and is reached from there, what belongs to a shell with "terminal-". What works on
    // the lines of a change or a conflict is in the menu on the text. What starts with "ai-", "aura-" or "checkpoint-" stands
    // where it is about something: at a selection, a problem, a turn or the list of changes.
    const elsewhere = commands.map(command => command.id).filter(id => !placed.includes(id));
    assert.deepEqual(elsewhere.filter(id => !/^(git|terminal|change|conflict|ai|aura|checkpoint)-/.test(id)).sort(), ['collapse-all', 'knowledge', 'refresh']);
    const lineMenu = /function gitLineMenuItems\(\)[^]*?\n    \}/.exec(read('change-commands.js'))[0];
    assert.deepEqual(elsewhere.filter(id => /^(change|conflict)-/.test(id) && !lineMenu.includes(`'${id}'`)), ['conflict-resolved']); // its button is above the editor
    const terminalMenus = /function terminalScreenMenu\([^]*/.exec(read('terminal-input.js'))[0];
    assert.deepEqual(elsewhere.filter(id => id.startsWith('terminal-') && !terminalMenus.includes(`'${id}'`)), []);
    const menu = /function gitMoreItems\(\)[^]*?\n    \}/.exec(read('git.js'))[0];
    const buttons = elsewhere.filter(id => id.startsWith('git-') && !menu.includes(`'${id}'`));
    // Buttons: the message box, the head of the history, the list of tags; git-line-commit is a click on the author.
    assert.deepEqual(buttons.sort(), ['git-commit', 'git-commit-push', 'git-history-head', 'git-history-search', 'git-line-commit', 'git-new-tag', 'git-sync']);
});

test('every command has a name, a category, an icon and words to find it by', () => {
    for (const language of ['en', 'de']) {
        for (const command of loadCommands(language).commands) {
            assert.ok(command.text && command.categoryName && command.icon, command.id);
            assert.ok(command.words.length >= 2, `${command.id} has no other words`);
            for (const word of command.words) assert.equal(word, word.toLowerCase(), `${command.id}: ${word}`);
        }
    }
});

test('a command that can be grey says why', () => {
    // Those of the menus with "?" are left out there, and in the search, while they make no sense.
    const { menus, commands } = loadCommands('en');
    const optional = new Set(menus.flatMap(menu => menu.entries.filter(entry => entry[0] === '?').map(entry => entry.slice(1))));
    const silent = commands.filter(command => command.waits && !command.why && !command.needsFile && !optional.has(command.id)).map(command => command.id);
    // These two wait for a part of the desktop that is always there.
    assert.deepEqual(silent.sort(), ['knowledge', 'open-file-dialog']);
});

test('every shortcut is shown in a menu or belongs to a command that the search shows', () => {
    const { menus, commands } = loadCommands('en');
    const placed = new Set(menus.flatMap(menu => menu.entries.map(entry => entry.replace(/^\?/, ''))));
    for (const command of commands) if (command.shortcuts.length) assert.ok(placed.has(command.id), command.id);
});

test('no key stands for two commands, on any keyboard and in any browser', () => {
    // Two may share it when all but one say with takesKey() that it is theirs only at times.
    // A key press for every shortcut, made from the shortcut as the keyboard would report it.
    const press = (shortcut, env) => {
        const want = KEYS.parse(shortcut);
        const places = { '`': 'Backquote', '=': 'Equal', '-': 'Minus', '[': 'BracketLeft', ']': 'BracketRight', '/': 'Slash', ',': 'Comma', '.': 'Period' };
        const event = {
            ctrlKey: env.mac ? want.control : want.ctrl || want.control, metaKey: !!env.mac && want.ctrl, shiftKey: want.shift, altKey: want.alt,
            key: want.named || (want.key.length > 1 ? want.name : want.key), code: places[want.key] || (/^[a-z]$/.test(want.key) ? 'Key' + want.key.toUpperCase() : '')
        };
        return event;
    };
    for (const [name, env] of Object.entries(environments)) {
        const full = Object.assign({ mac: false, layout: KEYS.US, browser: 'chromium', app: false }, env);
        const commands = loadCommands('en', env).commands;
        for (const command of commands) {
            for (const shortcut of command.shortcuts) {
                const taking = commands.filter(other => other.shortcuts.some(own => KEYS.matches(press(shortcut, full), own, full)));
                const always = taking.filter(other => !other.takesKey).map(other => other.id);
                assert.ok(taking.includes(command) && always.length <= 1 && taking.length - always.length <= 1, `${name}: ${shortcut}: ${taking.map(other => other.id)}`);
                assert.ok(!KEYS.keptByBrowser(shortcut, full), `${name}: the browser keeps ${shortcut}`);
            }
        }
    }
});

test('the debugger shares its keys and takes no other one', () => {
    const { commands } = loadCommands('en');
    const shared = Object.fromEntries(commands.filter(command => command.takesKey).map(command => [command.shortcuts.join(' '), commands.filter(other => !other.takesKey && other.shortcuts.some(keys => command.shortcuts.includes(keys))).map(other => other.id).join()]));
    assert.deepEqual(shared, { F5: 'run-entry', 'Shift+F5': 'stop-run', F10: '', 'F11 Ctrl+F11': '', 'Shift+F11': '', F9: '', 'Shift+F9': '', 'Ctrl+F10': '', 'Ctrl+F': 'find' });
    // Without a program that is debugged nobody takes F11, so it goes on to the desktop. See TestCodeStudioDebugKeysBrowser.
    assert.ok(commands.filter(command => command.takesKey && !command.id.startsWith('breakpoint-')).every(command => command.takesKey({ editor: true }) === false));
});

test('every command with Ctrl+Shift or Ctrl+Alt works in the terminal too, as the overview says', () => {
    const { commands } = loadCommands('en', { app: true });
    const held = commands.filter(command => command.scope !== 'editor' && command.shortcuts.some(keys => /^Ctrl[+](Shift|Alt)[+]/.test(keys)
        && !(KEYS.worksInTerminal(keys, {}) && !command.scope))).map(command => command.id);
    // Ctrl+Shift+V pastes in every terminal.
    assert.deepEqual(held, ['html-preview']);
});

test('the keys the brief names', () => {
    const keysOf = env => Object.fromEntries(loadCommands('en', env).commands.map(command => [command.id, command.shortcuts.join(' ')]));
    const tab = keysOf({});
    assert.equal(tab['new-file'], 'Ctrl+Alt+N');
    assert.equal(tab['close-tab'], 'Alt+W');
    assert.equal(tab['panel-terminal'], 'Control+`');
    assert.equal(tab['command-palette'], 'Ctrl+Shift+P F1');
    assert.equal(tab['go-to-project-symbol'], 'Alt+T', 'Ctrl+T belongs to the browser');
    const app = keysOf({ app: true });
    assert.equal(app['new-file'], 'Ctrl+Alt+N Ctrl+N');
    assert.equal(app['close-tab'], 'Alt+W Ctrl+W');
    assert.equal(app['reopen-tab'], 'Alt+Shift+T Ctrl+Shift+T');
    assert.equal(app['go-to-project-symbol'], 'Alt+T Ctrl+T');
    assert.equal(keysOf({ browser: 'firefox' })['command-palette'], 'F1', 'Ctrl+Shift+P opens a private window');
    // Command+H hides an application, and Option with the arrows moves by words.
    const mac = keysOf({ mac: true });
    assert.equal(mac.replace, 'Ctrl+Alt+F');
    assert.equal(mac['go-to-project-symbol'], 'Control+Alt+T', 'Option+T types a character');
    assert.equal(mac['navigate-back'], 'Control+-');
});

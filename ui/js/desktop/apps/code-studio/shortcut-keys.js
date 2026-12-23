// What a shortcut means on a keyboard: which key press it is, what is written on the key, and who gets it first, the
// browser, the shell in the terminal or the code editor. Pure functions, see shortcut-keys.test.cjs.
//
// A shortcut is written like 'Ctrl+Shift+P'. Ctrl is the Command key on a Mac; 'Control' is the real Ctrl key there and the
// same as Ctrl everywhere else. The key is the one of an American keyboard, such as 'Ctrl+/'.
//
// env: { mac, layout, browser: 'chromium' | 'firefox' | 'safari', app }. layout maps event.code to the character that the key
// types without Shift. app says that Code Studio runs in a window of its own, without the tabs of a browser.
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioShortcutKeys = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const NAMED = {
        up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', enter: 'Enter', escape: 'Escape', delete: 'Delete',
        backspace: 'Backspace', tab: 'Tab', space: ' ', home: 'Home', end: 'End', pageup: 'PageUp', pagedown: 'PageDown', click: 'Click'
    };
    const BACKSLASH = String.fromCharCode(92);
    const US = {
        Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: BACKSLASH, Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
        KeyY: 'y', KeyZ: 'z'
    };
    const GERMAN = Object.assign({}, US, {
        Backquote: '^', Minus: 'ß', Equal: '´', BracketLeft: 'ü', BracketRight: '+', Backslash: '#', IntlBackslash: '<', Semicolon: 'ö', Quote: 'ä', Slash: '-', KeyY: 'z', KeyZ: 'y'
    });
    // These characters need Shift or AltGr on a German keyboard, so other keys stand in for them: the same ones as in
    // VS Code. The first one is shown. The key left of 1 opens the terminal, therefore the split has the key beside Y.
    const GERMAN_KEYS = { '/': ['Backslash'], '[': ['Minus'], ']': ['Equal'], '`': ['Semicolon', 'Backquote'], [BACKSLASH]: ['IntlBackslash'] };
    const US_CODES = Object.fromEntries(Object.entries(US).map(([code, key]) => [key, code]));
    // Characters that a shortcut can stand for by themselves. A key that types one of them is never read as another one.
    const PUNCTUATION = new Set(['`', '-', '=', '[', ']', BACKSLASH, ',', '.', '/']);

    // Combinations a browser with tabs keeps for itself; a page never sees them. In a window without tabs it gives them away.
    const BROWSER_KEYS = {
        chromium: ['Ctrl+N', 'Ctrl+T', 'Ctrl+W', 'Ctrl+Shift+N', 'Ctrl+Shift+T', 'Ctrl+Shift+W', 'Control+Tab', 'Control+Shift+Tab'],
        firefox: ['Ctrl+N', 'Ctrl+T', 'Ctrl+W', 'Ctrl+Shift+W', 'Ctrl+Shift+P', 'Control+Tab', 'Control+Shift+Tab'],
        safari: ['Ctrl+N', 'Ctrl+T', 'Ctrl+W', 'Ctrl+Shift+N', 'Ctrl+Shift+T', 'Ctrl+Shift+W', 'Control+Tab', 'Control+Shift+Tab']
    };

    // The terminal gives up these keys besides the combinations of Ctrl with Shift or Alt.
    const TERMINAL_GIVES = new Set(['Ctrl+J', 'Ctrl+P', 'Ctrl+Shift+P', 'F5', 'Ctrl+=', 'Ctrl+-', 'Ctrl+0', 'Control+`']);
    // Copy and paste of every terminal.
    const TERMINAL_KEEPS = new Set(['Ctrl+Shift+C', 'Ctrl+Shift+V']);

    const parsed = new Map();

    function parse(shortcut) {
        const text = String(shortcut || '');
        if (!parsed.has(text)) {
            const parts = text.split('+');
            const key = parts.pop() || '+';
            if (key === '+' && parts[parts.length - 1] === '') parts.pop();
            parsed.set(text, {
                ctrl: parts.includes('Ctrl'), control: parts.includes('Control'), shift: parts.includes('Shift'), alt: parts.includes('Alt'),
                name: key, key: key.toLowerCase(), named: NAMED[key.toLowerCase()] || '',
                text: [...['Control', 'Ctrl', 'Shift', 'Alt'].filter(name => parts.includes(name)), key].join('+')
            });
        }
        return parsed.get(text);
    }

    function isGerman(layout) {
        return !!layout && layout.Semicolon === 'ö' && layout.Minus === 'ß';
    }

    // What is known about the keyboard before a key was pressed: the language of the browser.
    function layoutFor(language) {
        return /^de\b/i.test(String(language || '')) ? GERMAN : US;
    }

    // From navigator.keyboard.getLayoutMap(), which has entries() of code and character.
    function layoutFromMap(entries) {
        return Object.assign({}, US, Object.fromEntries(Array.from(entries).filter(([code]) => !/^(Digit|Numpad)/.test(code)).map(([code, key]) => [code, String(key).toLowerCase()])));
    }

    // Every key typed without modifiers tells what it types. Returns the same object while there is nothing new.
    function learnLayout(layout, event) {
        const key = String(event.key || '').toLowerCase();
        if (key.length !== 1 || event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || !Object.hasOwn(GERMAN, event.code) || layout[event.code] === key) return layout;
        if (key === 'ß' && event.code === 'Minus') return GERMAN;
        const base = isGerman(layout) && US[event.code] === key ? US : layout;
        return Object.assign({}, base, { [event.code]: key });
    }

    /* ---- Is this key press the shortcut? ---- */

    // The letter of a key: what it types, or, where Alt or another alphabet makes it something else, what stands in its place.
    function letterOf(event, layout) {
        const key = String(event.key || '').toLowerCase();
        if (/^[a-z]$/.test(key)) return key;
        const own = layout[event.code];
        if (own && /^[a-z]$/.test(own)) return own;
        const place = /^Key([A-Z])$/.exec(event.code || '');
        return place ? place[1].toLowerCase() : '';
    }

    // The physical keys that stand for a character of a shortcut on this keyboard.
    function placesOf(key, layout) {
        const own = Object.keys(layout).filter(code => layout[code] === key);
        if (own.length) return own;
        if (isGerman(layout) && Object.hasOwn(GERMAN_KEYS, key)) return GERMAN_KEYS[key];
        return US_CODES[key] ? [US_CODES[key]] : [];
    }

    function modifiersMatch(event, want, mac) {
        if (want.alt !== event.altKey) return false;
        if (mac) return want.ctrl === event.metaKey && want.control === event.ctrlKey;
        return (want.ctrl || want.control) === event.ctrlKey && !event.metaKey;
    }

    function matches(event, shortcut, env) {
        const want = parse(shortcut);
        const layout = env && env.layout || US;
        if (!modifiersMatch(event, want, !!(env && env.mac))) return false;
        const key = String(event.key || '').toLowerCase();
        const zero = event.code === 'Digit0' || (event.code === 'Numpad0' && key === '0');
        if (want.named) return event.key === want.named && want.shift === event.shiftKey;
        if (/^f\d+$/.test(want.key)) return key === want.key && want.shift === event.shiftKey;
        if (/^[a-z]$/.test(want.key)) return want.shift === event.shiftKey && letterOf(event, layout) === want.key;
        // On some keyboards these need Shift, so Shift does not count.
        if (want.ctrl && !want.shift) {
            if (want.key === '0') return zero || key === '0';
            if (want.key === '=') return !zero && (key === '=' || key === '+');
            if (want.key === '-') return key === '-' || key === '_';
        }
        if (want.key === '?') return key === '?';
        if (key === want.key) return want.shift === event.shiftKey || (event.shiftKey && event.code !== US_CODES[want.key]);
        if (want.shift !== event.shiftKey || !placesOf(want.key, layout).includes(event.code)) return false;
        const typed = layout[event.code];
        return isGerman(layout) || (!PUNCTUATION.has(key) && (typed === want.key || !PUNCTUATION.has(typed)));
    }

    // AltGr types a character. A Mac has no AltGr, there Option can be a part of a shortcut.
    function typesCharacter(event, env) {
        return !(env && env.mac) && typeof event.getModifierState === 'function' && event.getModifierState('AltGraph');
    }

    /* ---- Who gets the key? ---- */

    // In the terminal the keys of the shell belong to the shell. On a Mac the Command key never reaches a shell.
    function worksInTerminal(shortcut, env) {
        const want = parse(shortcut);
        if (TERMINAL_GIVES.has(want.text)) return true;
        if (env && env.mac) return want.ctrl && !(/^[acv]$/.test(want.key) && !want.shift && !want.alt);
        return (want.ctrl || want.control) && (want.shift || want.alt) && !TERMINAL_KEEPS.has(want.text);
    }

    function keptByBrowser(shortcut, env) {
        return !(env && env.app) && (BROWSER_KEYS[env && env.browser] || BROWSER_KEYS.chromium).includes(parse(shortcut).text);
    }

    // A command has shortcut and perhaps moreShortcuts; mac: 'Ctrl+Alt+F' or a list replaces both on a Mac.
    function allShortcutsOf(command, env) {
        const own = env && env.mac && command.mac ? [].concat(command.mac) : [command.shortcut, ...(command.moreShortcuts || [])];
        return Array.from(new Set(own.filter(Boolean)));
    }

    // Those that can work here, the one to show first.
    function shortcutsOf(command, env) {
        return allShortcutsOf(command, env).filter(shortcut => !keptByBrowser(shortcut, env));
    }

    // CodeMirror knows the American key. It misses the place of the key on another keyboard, so somebody has to help.
    function editorMisses(event, shortcut) {
        const want = parse(shortcut);
        return PUNCTUATION.has(want.key) && String(event.key || '').toLowerCase() !== want.key && event.code !== US_CODES[want.key];
    }

    /* ---- What is written on the keys ---- */

    const MAC_SIGNS = { Control: '⌃', Alt: '⌥', Shift: '⇧', Ctrl: '⌘' };
    const SIGNS = { up: '↑', down: '↓', left: '←', right: '→', enter: '↵' };

    function keyLabel(want, env, words, signs) {
        const names = words || {};
        if (signs && SIGNS[want.key]) return SIGNS[want.key];
        if (want.named) return names[want.name] || want.name;
        if (want.key.length > 1) return want.name;
        const layout = env && env.layout || US;
        const typed = Object.values(layout);
        if (want.key === '=') return typed.includes('+') ? '+' : '=';
        if (PUNCTUATION.has(want.key) && !typed.includes(want.key)) {
            const place = layout[placesOf(want.key, layout)[0]];
            if (place && !PUNCTUATION.has(place)) return place === 'ß' ? place : place.toUpperCase();
        }
        return want.name.toUpperCase();
    }

    function modifiersOf(want, mac) {
        return (mac ? ['Control', 'Alt', 'Shift', 'Ctrl'] : ['Ctrl', 'Shift', 'Alt'])
            .filter(name => (name === 'Ctrl' ? want.ctrl || (!mac && want.control) : name === 'Control' ? want.control : name === 'Shift' ? want.shift : want.alt));
    }

    // 'Strg ⇧ U' or, on a Mac, '⇧⌘U'. words: { Ctrl: 'Strg', Delete: 'Entf', ... }.
    function label(shortcut, env, words) {
        if (!shortcut) return '';
        const want = parse(shortcut);
        const mac = !!(env && env.mac);
        const names = words || {};
        const keys = modifiersOf(want, mac).map(name => (mac ? MAC_SIGNS[name] : name === 'Shift' ? '⇧' : names[name] || name));
        return [...keys, keyLabel(want, env, names, true)].join(mac ? '' : ' ');
    }

    // The same in words, for screen readers and for a search: 'Strg + Umschalt + U'.
    function spoken(shortcut, env, words) {
        if (!shortcut) return '';
        const want = parse(shortcut);
        const mac = !!(env && env.mac);
        const names = words || {};
        const keys = modifiersOf(want, mac).map(name => (mac && name === 'Ctrl' ? names.Command || 'Command' : mac && name === 'Alt' ? names.Option || 'Option' : names[name] || (name === 'Control' ? 'Ctrl' : name)));
        return [...keys, keyLabel(want, env, names, false)].join(' + ');
    }

    return {
        US, GERMAN, parse, isGerman, layoutFor, layoutFromMap, learnLayout, matches, typesCharacter, worksInTerminal, keptByBrowser, allShortcutsOf, shortcutsOf, editorMisses, label, spoken
    };
});

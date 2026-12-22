// Tests for the appearance functions in theme-tokens.js.
// Run: node --test ui/js/desktop/apps/code-studio/theme-tokens.test.cjs
//
// theme-tokens.js is a part of the code-studio bundle and not a module. It runs here in a vm with a body that answers
// the tokens a browser would compute, and with the functions of the other parts it calls.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const { pathToFileURL } = require('node:url');

const source = fs.readFileSync(path.join(__dirname, 'theme-tokens.js'), 'utf8');

const DARK = {
    '--cs-isle': 'rgb(20, 25, 32)', '--cs-text': 'rgb(219, 225, 234)', '--cs-soft': 'rgb(174, 183, 196)', '--cs-muted': 'rgb(127, 138, 153)',
    '--cs-raise-2': 'rgb(33, 41, 52)', '--cs-cursor': 'color(srgb 0.9 0.5 0.2)', '--cs-line': 'rgba(255, 255, 255, 0.5)',
    '--cs-selection': 'color(srgb 0.4 0.7 1 / 0.17)', '--cs-selection-strong': 'color(srgb 0.4 0.7 1 / 0.26)',
    '--cs-danger': 'rgb(242, 112, 124)', '--cs-success': 'rgb(88, 201, 139)', '--cs-warning': 'rgb(239, 179, 84)', '--cs-info': 'rgb(111, 177, 255)',
    '--cs-syn-type': 'rgb(99, 210, 189)', '--cs-odd': 'oklch(0.7 0.1 200)'
};

function studio(stored = {}, light = false) {
    const attributes = new Map();
    const tokens = { ...DARK };
    const log = { settings: [], events: [], reads: 0, observers: [], disposers: [] };
    const body = {
        getAttribute: name => (attributes.has(name) ? attributes.get(name) : null),
        setAttribute: (name, value) => attributes.set(name, value),
        removeAttribute: name => attributes.delete(name),
        append: probe => { probe.parent = body; }
    };
    const sandbox = {
        log,
        light,
        settings: { ...stored },
        document: { body, createElement: () => ({ style: {}, remove() { this.parent = null; } }) },
        getComputedStyle(element) {
            if (element === body) return { getPropertyValue: name => tokens[name] || '' };
            assert.equal(element.parent, body, 'the probe is in the page while it is read');
            log.reads += 1;
            return { color: tokens[/^var\((.+)\)$/.exec(element.style.color)[1]] || 'rgb(1, 2, 3)' };
        },
        MutationObserver: class {
            constructor(callback) { this.callback = callback; log.observers.push(this); }
            observe(_target, options) { this.filter = options.attributeFilter; }
            disconnect() { this.stopped = true; }
        }
    };
    vm.createContext(sandbox);
    vm.runInContext(`(function () {
        let state = null;
        const tr = (key, fallback) => fallback;
        const studioRoot = () => null;
        const usesLightEditorTheme = () => light;
        const editorSettings = () => settings;
        const updateEditorSettings = patch => { Object.assign(settings, patch); log.settings.push(patch); };
        const emitToAll = (event, payload) => log.events.push([event, payload]);
        const registerDisposer = fn => log.disposers.push(fn);
        ${source}
        globalThis.studio = { COLOR_THEMES, normalizeAppearanceSettings, applyColorTheme, applyDensity, restoreAppearance, resolveColor, terminalTheme, studioHighlight, watchStudioTheme,
            inside: (instance, fn) => { state = instance; try { return fn(); } finally { state = null; } } };
    })();`, sandbox, { filename: 'theme-tokens.js' });
    return Object.assign(sandbox.studio, { log, attributes, tokens, settings: sandbox.settings });
}

const plain = value => JSON.parse(JSON.stringify(value));

test('settings are always valid', () => {
    const app = studio();
    assert.deepEqual(plain(app.normalizeAppearanceSettings(null)), { colorTheme: 'desktop', density: 'comfortable' });
    assert.deepEqual(plain(app.normalizeAppearanceSettings({ colorTheme: 'glut', density: 'compact', other: 1 })), { colorTheme: 'glut', density: 'compact' });
    assert.deepEqual(plain(app.normalizeAppearanceSettings({ colorTheme: 'gone', density: 9 })), { colorTheme: 'desktop', density: 'comfortable' });
    assert.ok(app.COLOR_THEMES.every(theme => /^[a-z]+$/.test(theme.id) && theme.label().length > 2));
});

test('a preview shows a colour theme without storing it, Escape brings the stored one back', () => {
    const app = studio({ colorTheme: 'glut' });
    app.restoreAppearance();
    assert.equal(app.attributes.get('data-cs-colors'), 'glut');
    assert.equal(app.applyColorTheme('beere', { preview: true }), 'beere');
    assert.equal(app.attributes.get('data-cs-colors'), 'beere');
    app.restoreAppearance();
    assert.equal(app.attributes.get('data-cs-colors'), 'glut');
    assert.deepEqual(app.log.settings, []);

    app.applyColorTheme('desktop');
    app.applyDensity('compact');
    assert.equal(app.attributes.has('data-cs-colors'), false, 'the default needs no attribute');
    assert.equal(app.attributes.get('data-cs-density'), 'compact');
    assert.deepEqual(plain(app.log.settings), [{ colorTheme: 'desktop' }, { density: 'compact' }]);
});

test('resolveColor gives opaque hex colours and reads each token once until the look changes', () => {
    const app = studio();
    assert.equal(app.resolveColor('--cs-isle'), '#141920');
    assert.equal(app.resolveColor('--cs-cursor'), '#e68033');
    assert.equal(app.resolveColor('--cs-line'), '#8a8c90', 'half white over the isle');
    assert.equal(app.resolveColor('--cs-missing'), '');
    assert.equal(app.resolveColor('--cs-odd'), '', 'a notation it cannot read is no colour');
    const reads = app.log.reads;
    app.resolveColor('--cs-isle');
    assert.equal(app.log.reads, reads);
    app.tokens['--cs-isle'] = 'rgb(0, 0, 0)';
    app.applyColorTheme('aura', { preview: true });
    assert.equal(app.resolveColor('--cs-isle'), '#000000');
});

test('the terminal gets a full set of plain colours in both schemes', () => {
    const names = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];
    for (const light of [false, true]) {
        const theme = studio({}, light).terminalTheme();
        const all = ['background', 'foreground', 'cursor', 'cursorAccent', 'selectionBackground', 'selectionInactiveBackground', ...names, ...names.map(name => 'bright' + name[0].toUpperCase() + name.slice(1))];
        assert.deepEqual(Object.keys(theme).sort(), all.sort());
        Object.entries(theme).forEach(([name, value]) => assert.match(value, /^#[0-9a-f]{6}$/, name));
        assert.equal(theme.black, light ? '#dbe1ea' : '#212934');
        assert.equal(theme.brightRed, '#ec8c98', 'a quarter of the way to the text');
    }
});

test('the highlight style colours the tags through the variables', async () => {
    const cm = await import(pathToFileURL(path.join(__dirname, '../../../vendor/codemirror-bundle.esm.js')).href);
    const app = studio();
    const style = app.studioHighlight(cm);
    assert.equal(app.studioHighlight(cm), style, 'one style per editor module');
    const rules = style.module.getRules();
    const colorOf = (...tags) => {
        const names = style.style(tags).split(' ');
        const rule = rules.split('\n').find(line => names.some(name => line.startsWith('.' + name + ' ')));
        return /--cs-[\w-]+/.exec(rule)[0].replace('--cs-', '');
    };
    const t = cm.tags;
    assert.deepEqual([colorOf(t.controlKeyword), colorOf(t.function(t.definition(t.variableName))), colorOf(t.typeName), colorOf(t.string), colorOf(t.integer), colorOf(t.lineComment), colorOf(t.variableName), colorOf(t.brace)],
        ['syn-keyword', 'syn-function', 'syn-type', 'syn-string', 'syn-number', 'syn-comment', 'syn-plain', 'syn-punct']);
    assert.doesNotMatch(rules, /#[0-9a-f]{3,8}\b/i, 'no fixed colour');

    // Methods and built-ins of Go come from scripts/codemirror-go.js, the grammar does not name them.
    const code = 'package a\nfunc (s *Store) Put(sat Sat) { s.mu.Lock(); x := make([]int, s.size) }\n';
    const functions = [];
    cm.highlightTree(cm.go().language.parser.parse(code), style, (from, to, names) => {
        const rule = rules.split('\n').find(line => names.split(' ').some(name => line.startsWith('.' + name + ' ')));
        if (/--cs-syn-function/.test(rule)) functions.push(code.slice(from, to));
    });
    assert.deepEqual(functions, ['Put', 'Lock', 'make']);
});

test('watching starts with the stored look, tells about changes and cleans up with the last window', () => {
    const app = studio({ colorTheme: 'moos', density: 'compact' });
    const one = {}, two = {};
    app.inside(one, app.watchStudioTheme);
    app.inside(one, app.watchStudioTheme);
    app.inside(two, app.watchStudioTheme);
    assert.deepEqual([app.log.observers.length, app.log.disposers.length], [1, 2]);
    assert.deepEqual([app.attributes.get('data-cs-colors'), app.attributes.get('data-cs-density')], ['moos', 'compact']);
    assert.ok(app.log.observers[0].filter.includes('data-scheme'));
    app.resolveColor('--cs-isle');
    app.tokens['--cs-isle'] = 'rgb(255, 255, 255)';
    app.log.observers[0].callback();
    assert.equal(app.resolveColor('--cs-isle'), '#ffffff');
    assert.deepEqual(plain(app.log.events), [['settings', { source: 'theme' }]]);
    app.log.disposers[0]();
    assert.equal(app.attributes.size, 2);
    app.log.disposers[1]();
    assert.equal(app.attributes.size, 0);
    assert.equal(app.log.observers[0].stopped, true);
});

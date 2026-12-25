// Tests for the extension points in extensions.js.
// Run: node --test ui/js/desktop/apps/code-studio/extensions.test.cjs
//
// extensions.js is a part of the code-studio bundle and not a module. It runs here in a vm behind the instance functions
// of the real core.js, with the few functions of other parts it calls as recorders and the real CodeMirror state.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const { pathToFileURL } = require('node:url');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const core = read('core.js');
const start = core.indexOf('    function currentInstance()');
const end = core.indexOf('    function clampEditorFontSize(', start);
assert.ok(start >= 0 && end > start, 'core.js must still hold the instance functions in front of clampEditorFontSize()');

class FakeElement {
    constructor(tag) { Object.assign(this, { tag, children: [], dataset: {}, attributes: {}, listeners: {}, hidden: false, focused: 0, text: '' }); }
    set textContent(value) { this.text = String(value); this.children = []; }
    get textContent() { return this.text + this.children.map(child => child.textContent).join(' '); }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren(...nodes) { this.children = nodes; }
    setAttribute(name, value) { this.attributes[name] = value; }
    hasAttribute(name) { return name in this.attributes; }
    set tabIndex(value) { this.attributes.tabindex = String(value); }
    addEventListener(name, fn) { this.listeners[name] = fn; }
    focus() { this.focused += 1; }
    find(className) {
        for (const child of this.children) {
            if (child.className === className) return child;
            const inner = child.find(className);
            if (inner) return inner;
        }
        return null;
    }
}

const NAMES = ['registerCommand', 'runCommand', 'availableCommands', 'commandAvailable', 'commandTitle', 'registerViewDefinition', 'viewDefinition',
    'viewDefinitions', 'viewAvailable', 'viewTitle', 'viewBadge', 'mountView', 'registerEditorExtension', 'mountEditorExtensions', 'reconfigureEditorExtension',
    'registerEditorKind', 'openEditorKind', 'mountEditorKind', 'unmountEditorKind', 'editorKindTitle', 'editorKindIcon', 'registerStatusItem', 'statusItems',
    'registerStartSection', 'renderStartSections', 'on', 'emit', 'emitToAll', 'isLiveInstance', 'runWithInstance'];

function studio(extra = '') {
    const log = { errors: [], shown: [], activated: [], beside: [] };
    const sandbox = {
        log,
        console: { error: (...args) => log.errors.push(args.map(item => String(item && item.message || item)).join(': ')) },
        document: { createElement: tag => new FakeElement(tag) },
        window: {}
    };
    vm.createContext(sandbox);
    vm.runInContext(`(function () {
        const WORKSPACE_ROOT = '/workspace';
        const instances = new Map();
        let state = null;
        let latestWindowId = '';
        const tr = (key, fallback) => fallback;
        const baseName = value => String(value || '').split('/').pop();
        const showOperationError = err => log.shown.push([state && state.windowId, err.message]);
        const shortcutText = keys => keys.replaceAll('+', ' ');
        const setText = (element, text) => { element.textContent = text; };
        const canWrite = () => !!state && !state.readOnly;
        const closeDockOverlays = () => { log.covered = (log.covered || 0) + 1; };
        const activateTab = index => { state.activeTabIndex = index; log.activated.push(index); };
        ${extra}
        ${core.slice(start, end)}
        ${read('extensions.js')}
        globalThis.studio = { ${NAMES.join(', ')}, instances, current: () => state };
    })();`, sandbox, { filename: 'extensions.js' });
    const app = sandbox.studio;
    app.log = log;
    app.open = windowId => {
        const instance = { windowId, openTabs: [], activeTabIndex: -1, disposers: [], cmModule: null };
        app.instances.set(windowId, instance);
        return instance;
    };
    app.inside = (instance, fn) => app.runWithInstance(instance, fn);
    return app;
}

const plain = value => JSON.parse(JSON.stringify(value));

test('runCommand runs in the window, respects when() and tells a failure once to the user', async () => {
    const app = studio();
    const one = app.open('one');
    let available = true;
    const seen = [];
    app.registerCommand({ id: 'say', label: () => 'Say it', shortcut: 'Ctrl+I', category: 'git', when: () => available, run: (...args) => { seen.push([app.current().windowId, ...args]); } });
    app.registerCommand({ id: 'broken', label: () => 'Broken', run: () => { throw new Error('no disk'); } });
    app.registerCommand({ id: 'later', label: () => 'Later', run: () => Promise.reject(new Error('no network')) });
    app.registerCommand({ id: 'cancelled', label: () => 'Cancelled', run: () => Promise.reject(Object.assign(new Error('x'), { name: 'AbortError' })) });

    assert.equal(app.inside(one, () => app.runCommand('say', 1, 2)), true);
    assert.deepEqual(seen, [['one', 1, 2]]);
    assert.equal(app.commandTitle('say'), 'Say it (Ctrl I)');
    assert.deepEqual(plain(app.inside(one, () => app.availableCommands('git'))), [{ id: 'say', category: 'git', shortcut: 'Ctrl+I', icon: '', label: 'Say it' }]);
    available = false;
    assert.equal(app.inside(one, () => app.runCommand('say')), false);
    assert.equal(app.inside(one, () => app.runCommand('nobody')), false);
    assert.equal(seen.length, 1);

    assert.equal(app.inside(one, () => app.runCommand('broken')), false);
    assert.equal(await app.inside(one, () => app.runCommand('later')), false);
    assert.equal(await app.inside(one, () => app.runCommand('cancelled')), false);
    assert.deepEqual(plain(app.log.shown), [['one', 'no disk'], ['one', 'no network']]);
    assert.equal(app.current(), null, 'the window is left again');
});

test('a read-only desktop locks the commands that write, whatever their "when" says', () => {
    const app = studio();
    const one = app.open('one');
    let runs = 0;
    app.registerCommand({ id: 'erase', label: () => 'Erase', writes: true, when: () => true, run: () => { runs += 1; } });
    app.registerCommand({ id: 'look', label: () => 'Look', run: () => 'seen' });
    assert.equal(app.inside(one, () => app.runCommand('erase')), true);
    one.readOnly = true;
    assert.equal(app.inside(one, () => app.runCommand('erase')), false);
    assert.equal(app.inside(one, () => app.runCommand('look')), 'seen');
    assert.deepEqual(plain(app.inside(one, () => app.availableCommands()).map(command => command.id)), ['look']);
    assert.equal(runs, 1);
});

test('a wrong registration is reported and left out, the off function removes only its own entry', () => {
    const app = studio();
    const one = app.open('one');
    app.registerCommand({ id: 'half', label: () => 'Half' });
    app.registerViewDefinition({ id: 'attic', dock: 'roof', title: () => 'Attic', mount: () => ({}) });
    assert.equal(app.inside(one, () => app.commandAvailable('half')), false);
    assert.equal(app.viewDefinition('attic'), null);
    assert.equal(app.log.errors.length, 2);

    const offFirst = app.registerCommand({ id: 'twice', label: () => 'First', run: () => 'first' });
    app.registerCommand({ id: 'twice', label: () => 'Second', run: () => 'second' });
    assert.match(app.log.errors[2], /twice/);
    offFirst();
    assert.equal(app.inside(one, () => app.runCommand('twice')), 'second');
});

test('views are listed per dock in order, without the hidden ones, and a failing badge is no badge', () => {
    const app = studio();
    const one = app.open('one');
    const add = (id, dock, order, more) => app.registerViewDefinition({ id, dock, order, title: () => id.toUpperCase(), mount: () => ({}), ...more });
    add('git', 'left', 30, { badge: () => 4 });
    add('files', 'left', 10, { badge: () => 0 });
    add('debug', 'left', 20, { when: () => false });
    add('aura', 'right', 10, { badge: () => { throw new Error('badge'); } });
    app.inside(one, () => {
        assert.deepEqual(plain(app.viewDefinitions('left').map(view => view.id)), ['files', 'git']);
        assert.deepEqual([app.viewBadge('git'), app.viewBadge('files'), app.viewBadge('aura'), app.viewBadge('aura')], ['4', '', '', '']);
        assert.equal(app.viewTitle('git'), 'GIT');
        assert.equal(app.viewAvailable('debug'), false);
    });
    assert.equal(app.log.errors.length, 1, 'the same failure is logged once');
});

test('a view that cannot be built says so and works after the retry', () => {
    const app = studio();
    const one = app.open('one');
    const calls = [];
    let broken = true;
    app.registerViewDefinition({
        id: 'files', dock: 'left', title: () => 'Files',
        mount(host, instance) {
            if (broken) throw new Error('no tree');
            host.append(new FakeElement('ul'));
            return { update: () => calls.push('update ' + app.current().windowId), dispose: () => calls.push('dispose ' + instance.windowId), actions: () => [null, { id: 'new' }] };
        }
    });
    const host = new FakeElement('section');
    const view = app.inside(one, () => app.mountView('files', host));
    assert.equal(view.failed, true);
    assert.match(host.textContent, /could not be opened.*no tree.*Try again/);
    view.update();
    assert.deepEqual(plain(view.actions()), []);

    broken = false;
    host.find('cs-empty').find('cs-empty-actions').children[0].listeners.click();
    assert.equal(view.failed, false);
    assert.equal(host.children[0].tag, 'ul');
    view.update();
    view.focus();
    assert.equal(host.focused, 1, 'a view without focus() gives the focus to its host');
    assert.deepEqual(plain(view.actions()), [{ id: 'new' }]);
    view.dispose();
    view.dispose();
    view.update();
    assert.deepEqual(calls, ['update one', 'dispose one']);
    assert.equal(host.children.length, 0);
    assert.equal(app.mountView('nobody', host), null);
});

test('editor extensions have one compartment per view and switch in the open editors', async () => {
    const cm = await import(pathToFileURL(path.join(__dirname, '../../../vendor/codemirror-bundle.esm.js')).href);
    const app = studio();
    const one = app.open('one');
    one.cmModule = cm;
    const mark = cm.Facet.define();
    let level = 1;
    let on = true;
    app.registerEditorExtension('late', { order: 90, create: tab => mark.of('late ' + tab.path) });
    app.registerEditorExtension('level', { order: 10, enabled: () => on, create: () => mark.of('level ' + level) });
    app.registerEditorExtension('wrong', { order: 20, create: () => ({ nonsense: true }) });
    app.registerEditorExtension('throws', { order: 30, create: () => { throw new Error('extension'); } });

    const openView = tab => {
        const mounted = app.mountEditorExtensions(cm, tab);
        return mounted.attach({
            state: cm.EditorState.create({ extensions: mounted.extensions }),
            dispatch(spec) { this.state = this.state.update(spec).state; }
        });
    };
    const first = { path: 'a', views: [] };
    const second = { path: 'b', views: [] };
    one.openTabs.push(first, second);
    app.inside(one, () => {
        first.view = openView(first);
        first.views = [first.view, openView(first)];
        second.view = openView(second);
    });
    const marks = view => plain(view.state.facet(mark));
    assert.deepEqual(marks(first.view), ['level 1', 'late a'], 'a lower order comes first');
    assert.equal(app.log.errors.length, 2, 'the two broken extensions are reported and the editor still opens');

    level = 2;
    assert.equal(app.reconfigureEditorExtension('level'), 3);
    assert.deepEqual([marks(first.view), marks(first.views[1]), marks(second.view)], [['level 2', 'late a'], ['level 2', 'late a'], ['level 2', 'late b']]);
    on = false;
    assert.equal(app.reconfigureEditorExtension('level', second), 1);
    assert.deepEqual([marks(first.view), marks(second.view)], [['level 2', 'late a'], ['late b']]);
    assert.equal(app.reconfigureEditorExtension('unknown'), 0);
});

test('openEditorKind opens one tab per key, keeps a shown one and passes new data on', () => {
    const app = studio();
    const one = app.open('one');
    const seen = [];
    app.registerEditorKind('diff', {
        title: tab => 'Diff ' + tab.title, icon: () => 'diff',
        mount: (host, tab) => { seen.push('mount ' + tab.mode); return { focus: () => seen.push('focus'), dispose: () => seen.push('dispose') }; }
    });
    app.inside(one, () => {
        const host = new FakeElement('div');
        const tab = app.openEditorKind('diff', { key: 'a.go', title: 'a.go', path: '/workspace/a.go', mode: 'split', kind: 'file', modified: true });
        assert.deepEqual([tab.kind, tab.key, tab.modified, one.openTabs.length, one.activeTabIndex], ['diff', 'a.go', false, 1, 0]);
        assert.deepEqual([app.editorKindTitle(tab), app.editorKindIcon(tab)], ['Diff a.go', 'diff']);
        app.mountEditorKind(host, tab);

        assert.equal(app.openEditorKind('diff', { key: 'a.go', mode: 'split' }), tab);
        assert.deepEqual([seen, app.log.activated], [['mount split', 'focus'], [0]], 'nothing new: the shown tab only gets the focus');
        app.openEditorKind('diff', { key: 'a.go', mode: 'unified' });
        assert.deepEqual(app.log.activated, [0, 0]);
        app.mountEditorKind(host, tab);
        assert.deepEqual(seen, ['mount split', 'focus', 'dispose', 'mount unified']);

        app.openEditorKind('diff', { key: 'b.go' }, { side: true });
        assert.deepEqual([one.openTabs.length, one.activeTabIndex], [2, 1], 'without a split it opens in front');
        app.unmountEditorKind(tab);
        app.unmountEditorKind(tab);
        assert.equal(seen.filter(entry => entry === 'dispose').length, 2);
        assert.equal(app.openEditorKind('unknown', { key: 'x' }), null);
        assert.equal(one.openTabs.length, 2);
    });
    const split = studio('const openTabBeside = index => { log.beside.push(index); };');
    split.registerEditorKind('markdown', { mount: () => ({}) });
    split.inside(split.open('one'), () => split.openEditorKind('markdown', { key: 'r.md' }, { side: true }));
    assert.deepEqual([split.log.beside, split.log.activated], [[0], []]);
});

test('status items and start sections come in order, a failing one is left out', async () => {
    const app = studio();
    const one = app.open('one');
    const ran = [];
    app.registerStatusItem({ id: 'branch', order: 20, render: () => ({ text: 'main', icon: 'branch', run: () => ran.push(app.current().windowId) }) });
    app.registerStatusItem({ id: 'problems', order: 10, render: () => null });
    app.registerStatusItem({ id: 'broken', order: 5, render: () => { throw new Error('status'); } });
    app.registerStatusItem({ id: 'line', side: 'right', render: () => ({ text: 'Ln 1' }) });
    const items = app.inside(one, () => app.statusItems('left'));
    assert.deepEqual(plain(items.map(item => [item.id, item.text, item.tone])), [['branch', 'main', '']]);
    items[0].run();
    assert.deepEqual(ran, ['one']);
    assert.equal(app.inside(one, () => app.statusItems('right'))[0].run, null);

    let loaded;
    app.registerStartSection({ id: 'recent', order: 20, render: () => true });
    app.registerStartSection({ id: 'news', order: 10, render: () => new Promise(resolve => { loaded = resolve; }) });
    app.registerStartSection({ id: 'empty', order: 30, render: () => false });
    app.registerStartSection({ id: 'aside', column: 'side', render: () => true });
    const host = new FakeElement('div');
    app.inside(one, () => app.renderStartSections(host, 'main'));
    const shown = () => host.children.map(child => [child.dataset.startSection, !child.hidden]);
    assert.deepEqual(shown(), [['news', false], ['recent', true], ['empty', false]]);
    loaded(true);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(shown()[0], ['news', true]);
});

test('events stay in their window, a listener of the bundle hears all, closing a window ends its listeners', () => {
    const app = studio();
    const heard = [];
    app.on('file-save', (payload, instance) => heard.push(`all ${payload} ${instance.windowId} ${app.current().windowId}`));
    const one = app.open('one');
    const two = app.open('two');
    const listener = payload => heard.push('one ' + payload);
    const off = app.inside(one, () => app.on('file-save', listener));
    const offAgain = app.inside(one, () => app.on('file-save', listener));
    app.inside(one, () => app.on('file-save', () => { throw new Error('listener'); }));
    app.inside(two, () => app.emit('file-save', 'b'));
    assert.deepEqual(heard, ['all b two two']);
    app.inside(one, () => app.emit('file-save', 'a'));
    assert.deepEqual(heard.slice(1), ['all a one one', 'one a', 'one a']);
    off();
    app.inside(one, () => app.emit('file-save', 'c'));
    assert.deepEqual(heard.slice(4), ['all c one one', 'one c']);
    offAgain();
    app.emitToAll('file-save', 'd');
    assert.deepEqual(heard.slice(6), ['all d one one', 'all d two two']);
    app.instances.delete('one');
    app.inside(one, () => app.emit('file-save', 'e'));
    app.emit('file-save', 'f');
    assert.equal(heard.length, 8);
    app.inside(two, () => app.emit('file-saved'));
    assert.match(app.log.errors.at(-1), /file-saved.*no such event/);
});

test('a shortcut is written in one form everywhere', () => {
    const source = read('shortcuts.js');
    const labels = source.slice(source.indexOf('/* ---- What is written on the keys ---- */'));
    const model = { exports: {} };
    vm.runInNewContext(read('shortcut-keys.js'), { module: model, window: {} });
    const make = mac => vm.runInNewContext(`(() => { const tr = (key, text) => (key === 'codeStudio.keyCtrl' ? 'Strg' : text); ${labels} return shortcutText; })()`,
        { SHORTCUTS: model.exports, studioKeyboard: () => ({ mac, layout: model.exports.US }) });
    const pc = make(false);
    assert.equal(pc('Ctrl+P'), 'Strg P');
    assert.equal(pc('Ctrl+Shift+U'), 'Strg \u21e7 U');
    assert.equal(pc('Ctrl+Enter'), 'Strg \u21b5');
    assert.equal(pc('Alt+Up'), 'Alt \u2191');
    assert.equal(pc(''), '');
    assert.equal(make(true)('Ctrl+Shift+U'), '\u21e7\u2318U');
    // No part asks for another form or writes the keys by hand.
    fs.readdirSync(__dirname).filter(name => name.endsWith('.js')).forEach(name => {
        const text = read(name).replace(/^\s*\/\/.*$/gm, '');
        assert.doesNotMatch(text, /shortcutText\((?:[^()']|'[^']*')*,\s*'/, name);
        assert.doesNotMatch(text, />[^<$`'\n]*(?:Ctrl|Strg)\s*\+/, name);
    });
});

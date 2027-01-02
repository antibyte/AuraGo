// applyDesktopSettings runs on every settings echo (each session save after a window click). An icon node replaced
// between pointer down and up loses the click, so unchanged icons must stay the very same node objects.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../ui/js/desktop/core/icon-theme-runtime.js', import.meta.url), 'utf8');

const nodes = [];
let renders = 0, replacements = 0;

// Just enough DOM: an icon is equal to another when markup and attributes match, as isEqualNode would report.
class FakeIcon {
    constructor(markup) {
        this.markup = markup;
        this.attributes = new Set();
        this.dataset = {};
        for (const [, name, value] of markup.matchAll(/data-vd-icon-([a-z]+)="([^"]*)"/g)) {
            this.dataset['vdIcon' + name[0].toUpperCase() + name.slice(1)] = value;
        }
    }
    hasAttribute(name) { return this.attributes.has(name); }
    setAttribute(name) { this.attributes.add(name); }
    isEqualNode(other) {
        return !!other && other.markup === this.markup
            && [...this.attributes].sort().join() === [...other.attributes].sort().join();
    }
    replaceWith(next) {
        nodes[nodes.indexOf(this)] = next;
        replacements++;
    }
}

const state = { bootstrap: { settings: { 'appearance.icon_theme': 'papirus' } }, iconManifest: { icons: [] }, miniIconManifest: {} };
state.iconThemeManifests = { papirus: { icons: {} }, tela: { icons: {} } };
const document = {
    body: { dataset: { scheme: 'light' } },
    querySelectorAll: selector => (selector === '[data-vd-icon-key]' ? [...nodes] : []),
    createElement: () => ({ set innerHTML(markup) { this.content = { firstElementChild: markup ? new FakeIcon(markup) : null }; } }),
    addEventListener() {}
};
const settingValue = key => state.bootstrap.settings[key];
function iconMarkup(key, fallback, className, size, usage) {
    renders++;
    const theme = settingValue('appearance.icon_theme');
    const art = state.iconThemeManifests[theme] ? `/img/${theme}/${document.body.dataset.scheme}/${key}.svg` : 'sprite';
    return `<span data-vd-icon-key="${key}" data-vd-icon-fallback="${fallback}" data-vd-icon-class="${className}"`
        + `${size ? ` data-vd-icon-size="${size}"` : ''} data-vd-icon-usage="${usage}"><img src="${art}"></span>`;
}
const context = {
    document, state, settingValue, iconMarkup, esc: String, iconUrlStyle: String, versionedIconAssetPath: String,
    sdkFrameClients: new Map(), isCurrentSDKClient: () => true, revokeSDKFrameClient() {},
    window: { AuraDesktopIcons: { themes: ['papirus', 'whitesur', 'windows_xp', 'tela', 'candy', 'fluent', 'buuf_nestort', 'voxel_harbour', 'night_sketchbook', 'paper_theatre', 'giger_dock'] } }
};
vm.runInNewContext(source + '\nglobalThis.refreshAll = refreshThemeIconElements;'
    + '\nglobalThis.refreshOnChange = typeof refreshDesktopThemeIcons === "function" ? refreshDesktopThemeIcons : null;', context);

// Window title bar controls, a taskbar logo, a start menu entry and a desktop folder; one icon is hidden.
const rendered = [
    ['window-close', 'X', 'vd-window-control-icon', 16, 'action'],
    ['window-maximize', 'M', 'vd-window-control-icon', 16, 'action'],
    ['files', 'F', 'vd-task-icon', 16, 'icon'],
    ['writer', 'W', 'vd-sprite-start-item', 0, 'icon'],
    ['documents', 'D', 'vd-desktop-icon', 0, 'folder']
].map(([key, fallback, className, size, usage]) => new FakeIcon(iconMarkup(key, fallback, className, size || undefined, usage)));
rendered[1].setAttribute('hidden');
nodes.push(...rendered);
const sameNodes = expected => nodes.length === expected.length && nodes.every((node, index) => node === expected[index]);

// 1. Unchanged settings: the refresh keeps every node object, hidden state included.
context.refreshAll(document);
assert.equal(replacements, 0, 'unchanged icons must not be replaced');
assert.ok(sameNodes(rendered), 'the document must keep the very same icon nodes');
assert.ok(nodes[1].hasAttribute('hidden'), 'a hidden icon stays hidden');

// 2. The settings apply refreshes icons only when an icon input changed.
assert.equal(typeof context.refreshOnChange, 'function', 'refreshDesktopThemeIcons gates the icon refresh');
assert.equal(context.refreshOnChange(), true, 'the first apply refreshes');
assert.ok(sameNodes(rendered), 'the first apply with unchanged markup keeps the nodes');
const rendersBefore = renders;
state.bootstrap.settings['session.windows'] = '{"windows":[]}';
state.bootstrap.settings['appearance.wallpaper'] = 'aurora';
assert.equal(context.refreshOnChange(), false, 'a session save or wallpaper change skips the icon refresh');
assert.equal(renders, rendersBefore, 'a skipped refresh renders no markup');
assert.ok(sameNodes(rendered), 'a repeated apply keeps the nodes');

// 3. An icon theme change re-renders and replaces every icon and keeps the hidden state.
state.bootstrap.settings['appearance.icon_theme'] = 'tela';
assert.equal(context.refreshOnChange(), true, 'an icon theme change refreshes');
assert.ok(nodes.every((node, index) => node !== rendered[index] && node.markup.includes('/img/tela/')), 'every icon shows the new theme');
assert.ok(nodes[1].hasAttribute('hidden'), 'the hidden icon stays hidden after a theme change');
const telaNodes = [...nodes];
assert.equal(context.refreshOnChange(), false);
assert.ok(sameNodes(telaNodes), 'the new icons survive the next unchanged apply');

// 4. Scheme, folder colour and manifest changes reach the icons as well.
document.body.dataset.scheme = 'dark';
assert.equal(context.refreshOnChange(), true, 'a scheme change refreshes');
assert.ok(nodes.every(node => node.markup.includes('/dark/')), 'icons follow the new scheme');
state.bootstrap.settings['appearance.candy_folder_color'] = 'blue';
assert.equal(context.refreshOnChange(), true, 'any icon theme folder colour change refreshes');
delete state.iconThemeManifests.tela;
assert.equal(context.refreshOnChange(), true, 'a missing manifest refreshes');
assert.ok(nodes.every(node => node.markup.includes('src="sprite"')), 'a missing manifest clears the old artwork');

// 5. Freedesktop themes resolve scale before physical distance, then fall through
// to parents and hicolor without looping. Explicit choices stay pinned.
const pack = { id: 'icons_' + '1'.repeat(32), kind: 'icons', name: 'Leaf', inherits: ['Base'] };
const base = { id: 'icons_' + '2'.repeat(32), kind: 'icons', theme: 'base', inherits: ['Leaf'] };
const fallback = { id: 'icons_' + '3'.repeat(32), kind: 'icons', theme: 'hicolor' };
const order = context.iconPackOrder([fallback, base, pack], pack.id);
assert.deepEqual([...order], [pack, base, fallback]);
const dirs = [{ min: 32, max: 32, scale: 1 }, { min: 16, max: 16, scale: 2 }];
const variants = [{ d: 0, f: '0.png' }, { d: 1, f: '1.svg' }];
state.linuxIcons = [
    { id: pack.id, index: { dirs, icons: { my_app: variants, 'my-app': variants.slice(0, 1) } } },
    { id: base.id, index: { dirs, icons: { 'system-file-manager': variants } } }
];
context.window.devicePixelRatio = 2;
assert.equal(context.linuxIconPath('my_app', 'icon', 16), context.appearanceURL(pack.id, '1.svg'));
assert.equal(context.linuxIconPath('files', 'icon', 16), context.appearanceURL(base.id, '1.svg'));
assert.equal(context.linuxIconPath('unknown', 'icon', 16), '');
assert.equal(context.refreshOnChange(), true);
state.bootstrap.appearance = { app_icons: { files: pack.id + ':0.png' } };
assert.equal(context.appIconOverride({ id: 'files' }), 'logo:' + context.appearanceURL(pack.id, '0.png'));
assert.equal(context.refreshOnChange(), true);
assert.equal(context.refreshOnChange(), false);
delete state.bootstrap.appearance.app_icons.files;
assert.equal(context.refreshOnChange(), true);

// An index request can fail independently of the rest of the theme. The
// picker, a fresh bootstrap and automatic retries must share one request.
const nextTurn = () => new Promise(resolve => setImmediate(resolve));
const pendingTimers = new Set();
context.setTimeout = fn => { pendingTimers.add(fn); return fn; };
context.clearTimeout = fn => pendingTimers.delete(fn);
context.CustomEvent = class { constructor(type) { this.type = type; } };
context.window.dispatchEvent = () => {};
state.linuxIcons = [];
state.bootstrap.appearance = { packs: [pack, base] };
state.bootstrap.settings['appearance.icon_theme'] = pack.id;
let attempts = 0, parentRequests = 0;
const index = { dirs, icons: { 'system-file-manager': variants } };
context.api = async url => {
    if (url.includes(base.id)) {
        parentRequests++;
        return { dirs, icons: { folder: variants } };
    }
    if (++attempts === 1) throw new Error('one failed index');
    return index;
};
context.syncDesktopAppearance();
await nextTurn();
assert.equal(attempts, 1);
assert.equal(pendingTimers.size, 1);
assert.equal(context.linuxIconPath('files', 'icon', 16), context.appearanceURL(base.id, '1.svg'));
state.bootstrap = { ...state.bootstrap };
context.syncDesktopAppearance();
await Promise.all([context.desktopIconIndex(pack.id), context.desktopIconIndex(pack.id)]);
await nextTurn();
assert.equal(attempts, 2, 'preview and shell share the retry');
assert.equal(parentRequests, 1, 'keep a working parent');
assert.equal(pendingTimers.size, 0);
assert.equal(context.linuxIconPath('files', 'icon', 16), context.appearanceURL(pack.id, '1.svg'));

// Neither a pending retry nor its late response may bring back an old theme.
let respond;
context.api = async () => { throw new Error('temporary'); };
state.bootstrap.appearance.packs = [fallback];
state.bootstrap.settings['appearance.icon_theme'] = fallback.id;
context.syncDesktopAppearance();
await nextTurn();
assert.equal(pendingTimers.size, 1);
context.api = () => new Promise(resolve => { respond = resolve; });
for (const retry of [...pendingTimers]) retry();
state.bootstrap.settings['appearance.icon_theme'] = 'papirus';
context.syncDesktopAppearance();
respond(index);
await nextTurn();
assert.equal(state.linuxIcons.length, 0);
assert.equal(pendingTimers.size, 0);

console.log('Desktop icon refresh, Linux directory selection, retry, fallback order and app overrides verified');

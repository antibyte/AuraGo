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
    window: { AuraDesktopIcons: { themes: ['papirus', 'whitesur', 'windows_xp', 'tela', 'candy', 'fluent', 'buuf_nestort'] } }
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

console.log('Desktop icon refresh keeps unchanged icon nodes and re-renders on icon theme, scheme and manifest changes');

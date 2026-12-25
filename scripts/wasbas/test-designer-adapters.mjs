// Exercise the real GUI component host with a minimal DOM and explicit user actions.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

class Element {
    constructor(tag) {
        this.tag = tag; this.children = []; this.dataset = {}; this.style = {};
        this.classList = { add() {}, remove() {}, toggle() {} };
        this.offsetWidth = this.clientWidth = 640;
        this.offsetHeight = this.clientHeight = 400;
    }
    append(...nodes) { for (const n of nodes) { n.parent = this; this.children.push(n); } }
    prepend(node) { node.parent = this; this.children.unshift(node); }
    replaceChildren(...nodes) { this.children = []; this.append(...nodes); }
    replaceWith(node) {
        node.parent = this.parent;
        this.parent.children[this.parent.children.indexOf(this)] = node;
        this.parent = null;
    }
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(n => n !== this); }
    setAttribute() {}
    toggleAttribute() {}
    querySelectorAll(selector) {
        return this.children.flatMap(child => {
            const matches = selector === 'img[data-wbf-icon]' ? child.tag === 'img' && child.dataset.wbfIcon :
                selector.startsWith('.') ? child.className?.split(' ').includes(selector.slice(1)) : child.tag === selector;
            return [...(matches ? [child] : []), ...child.querySelectorAll(selector)];
        });
    }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    addEventListener() {}
    scrollIntoView() {}
    showModal() { this.open = true; }
    close() { this.open = false; }
}
const body = new Element('body');
const document = { body, createElement: tag => new Element(tag), getElementById: () => new Element('screen') };
const runtime = {
    modules: {},
    defineImport(host, module, name, sig, fn) { host.imports[module][name] = fn; }
};
const ctx = vm.createContext({ document, WasBasRuntime:runtime, performance,
    ResizeObserver:class { observe() {} disconnect() {} }, JSON, Number, Math, String, Set, Map });
vm.runInContext(readFileSync(new URL('../../ui/js/wasbas/runtime/gui.js', import.meta.url), 'utf8'), ctx);
const downloads = [];
const host = { imports:{}, writeStr: s => s, downloadText: (...args) => downloads.push(args) };
runtime.modules.gui(host, { guiCanvas:new Element('canvas') });
const gui = host.imports.wb_gui;
assert.equal(gui.add('Form', 'Form1', 'Test', 0, 0, 480, 320), 0);
assert.equal(gui.add('Icon', 'Icon1', '', 8, 8, 40, 40), 0);
assert.equal(gui.get('Icon1', 'Icon'), 'star');
assert.equal(gui.get('Icon1', 'IconColor'), 'Color');
assert.equal(gui.get('Icon1', 'Clickable'), '1');
const icon = () => body.querySelector('.wbf-Icon');
assert.equal(icon().tag, 'button');
assert.equal(gui.set('Icon1', 'TabIndex', '4'), 0);
assert.equal(gui.set('Icon1', 'Clickable', '0'), 0);
assert.equal(gui.get('Icon1', 'clickable'), '0');
assert.equal(gui.get('Icon1', 'Enabled'), '1');
assert.equal(icon().tag, 'div');
assert.equal(icon().inert, false);
assert.equal(icon().tabIndex, undefined);
for (const handler of ['onclick', 'ondblclick', 'onpointerdown', 'onpointerup', 'onkeydown']) {
    assert.equal(icon()[handler], undefined);
}
gui.set('Form1', 'Icon', 'home');
gui.set('Form1', 'Theme', 'Ubuntu');
for (const name of ['home', 'star']) {
    const img = body.querySelectorAll('img[data-wbf-icon]').find(node => node.dataset.wbfIcon === name);
    assert.equal(img?.src, ctx.WasBasForms.iconURL(name, 'Ubuntu'));
}
gui.set('Form1', 'IconColor', 'White');
gui.set('Icon1', 'IconColor', 'black');
gui.set('Form1', 'Theme', 'Amiga');
for (const [name,mode] of [['home','White'],['star','Black']]) {
    const img = body.querySelectorAll('img[data-wbf-icon]').find(node => node.dataset.wbfIcon === name);
    assert.equal(img?.src, ctx.WasBasForms.iconURL(name, 'Amiga', mode));
}
gui.set('Form1', 'Icon', '');
assert.equal(body.querySelectorAll('img[data-wbf-icon]').length, 1);
assert.equal(gui.add('Dialog', 'Dialog1', '', 0, 0, 0, 0), 0);
assert.equal(gui.add('FileTransfer', 'Files1', '', 0, 0, 0, 0), 0);
const event = expected => {
    for (let i = 0; i < 10; i++) if (gui.event() === expected) return;
    assert.fail('Missing event ' + expected);
};
assert.equal(gui.set('Icon1', 'Clickable', '1'), 0);
assert.equal(icon().tag, 'button');
assert.equal(icon().tabIndex, 4);
icon().onclick();
event('Icon1_Click');
gui.set('Dialog1', 'Mode', 'Input');
gui.set('Dialog1', 'Text', 'Name?');
gui.set('Dialog1', 'Action', 'Show');
let panel = body.children.at(-1);
assert.equal(panel.tag, 'dialog');
panel.children.find(n => n.tag === 'input').value = 'Ada';
panel.children.find(n => n.tag === 'button').onclick();
assert.equal(gui.get('Dialog1', 'Result'), 'Ada');
event('Dialog1_Accepted');
gui.set('Dialog1', 'Action', 'Show');
body.children.at(-1).oncancel({ preventDefault() {} });
event('Dialog1_Cancelled');
gui.set('Files1', 'Action', 'Import');
panel = body.children.at(-1);
const input = panel.children.find(n => n.tag === 'input');
input.files = [{ size:7, text: async () => '[1,2,3]' }];
await input.onchange();
assert.equal(gui.get('Files1', 'Result'), '[1,2,3]');
event('Files1_Imported');
gui.set('Files1', 'Action', 'Import');
panel = body.children.at(-1);
const invalid = panel.children.find(n => n.tag === 'input');
invalid.files = [{ size:3, text: async () => 'bad' }];
await invalid.onchange();
event('Files1_Error');
gui.set('Files1', 'Text', '{"ok":true}');
gui.set('Files1', 'Action', 'Export');
body.children.at(-1).children.find(n => n.tag === 'button').onclick();
assert.deepEqual(downloads, [['Files1','json','{"ok":true}']]);
host.gui.downloadResult('Files1', true);
event('Files1_Exported');
gui.set('Files1', 'Format', 'Binary');
gui.set('Files1', 'Accept', '.tap,.d64');
function openBinary(file) {
    gui.set('Files1', 'Action', 'Import');
    const dialog = body.children.at(-1), picker = dialog.querySelector('input');
    assert.equal(picker.accept, '.tap,.d64');
    picker.files = [file];
    return { dialog, changed:picker.onchange() };
}
const disk = Uint8Array.from({ length:174848 }, (_, i) => i % 256);
await openBinary({ name:'path/alpha.d64', size:disk.length, arrayBuffer:async () => disk.buffer }).changed;
event('Files1_Imported');
assert.equal(gui.get('Files1', 'FileName'), 'alpha.d64');
assert.equal(gui.get('Files1', 'Size'), '174848');
const contents = gui.get('Files1', 'Result');
assert.equal(contents.length, disk.length);
assert.ok(disk.every((v,i) => contents.charCodeAt(i) === v));
gui.set('Files1', 'Result', '');
let reads = 0;
await openBinary({ size:4194305, arrayBuffer() { reads++; } }).changed;
event('Files1_Error');
assert.equal(reads, 0);
let resolveRead;
const late = openBinary({ size:1, arrayBuffer:() => new Promise(resolve => { resolveRead = resolve; }) });
late.dialog.oncancel({ preventDefault() {} });
resolveRead(new Uint8Array([65]).buffer);
await late.changed;
event('Files1_Cancelled');
assert.equal(gui.get('Files1', 'Result'), '');
assert.equal(gui.event(), '');
gui.set('Files1', 'Action', 'Export');
event('Files1_Error');
assert.equal(downloads.length, 1);
gui.set('Files1', 'Format', 'P8');
gui.set('Files1', 'Action', 'Import');
event('Files1_Error');
gui.set('Files1', 'Text', 'not a cartridge');
gui.set('Files1', 'Action', 'Export');
body.children.at(-1).children.find(n => n.tag === 'button').onclick();
event('Files1_Error');
assert.equal(downloads.length, 1);
const cart = 'pico-8 cartridge // http://www.pico-8.com\nversion 42\n__lua__\n';
gui.set('Files1', 'Text', cart);
for (let i = 1; i <= 7; i++) gui.set('Files1', 'Part' + i, String(i).repeat(16384));
gui.set('Files1', 'Action', 'Export');
body.children.at(-1).children.find(n => n.tag === 'button').onclick();
assert.deepEqual(downloads.at(-1), ['Files1','p8',cart + [...'1234567'].map(d => d.repeat(16384)).join('')]);
host.gui.downloadResult('Files1', false);
event('Files1_Cancelled');
gui.set('Files1', 'Format', 'Binary');
const pending = openBinary({ size:1, arrayBuffer:() => new Promise(resolve => { resolveRead = resolve; }) });
gui.set('Dialog1', 'Action', 'Show');
host.gui.dispose();
resolveRead(new Uint8Array([0xff]).buffer);
await pending.changed;
assert.equal(gui.event(), '');
assert.ok(!body.children.some(n => n.tag === 'dialog'));
console.log('wasbas designer adapters OK');

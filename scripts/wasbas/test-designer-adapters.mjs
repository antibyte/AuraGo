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
    remove() { if (this.parent) this.parent.children = this.parent.children.filter(n => n !== this); }
    setAttribute() {}
    toggleAttribute() {}
    querySelector(tag) {
        for (const child of this.children) {
            if (child.tag === tag) return child;
            const nested = child.querySelector(tag);
            if (nested) return nested;
        }
        return null;
    }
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
assert.equal(gui.add('Dialog', 'Dialog1', '', 0, 0, 0, 0), 0);
assert.equal(gui.add('FileTransfer', 'Files1', '', 0, 0, 0, 0), 0);
const event = expected => {
    for (let i = 0; i < 10; i++) if (gui.event() === expected) return;
    assert.fail('Missing event ' + expected);
};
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
gui.set('Dialog1', 'Action', 'Show');
host.gui.dispose();
assert.ok(!body.children.some(n => n.tag === 'dialog'));
console.log('wasbas designer adapters OK');

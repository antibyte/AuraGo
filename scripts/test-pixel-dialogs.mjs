// Dialog keyboard contract: openDialog (pixel-actions.js) and the shortcut lock in handleKeydown (pixel-events.js).
// The shared fake DOM answers querySelectorAll with [] and swallows every event, so it cannot judge focus, Tab
// wrapping or ARIA. This script therefore installs a small DOM of its own that supports exactly what openDialog
// uses: attributes, a selector subset, focus, contains, bubbling keydown and removal.
import assert from 'node:assert/strict';
import { installFakeDom, makeEl, loadPixelApp } from './pixel-test-dom.mjs';

installFakeDom();
const Pixel = loadPixelApp();

// ---------------------------------------------------------------------------------------------------------------
// a minimal DOM
// ---------------------------------------------------------------------------------------------------------------

function matchesCompound(node, selector) {
    let rest = selector;
    const tag = /^[a-zA-Z][\w-]*/.exec(rest);
    if (tag) {
        if (node.tagName !== tag[0].toUpperCase()) return false;
        rest = rest.slice(tag[0].length);
    }
    const token = /^(?:\[([\w-]+)(?:="([^"]*)")?\]|:not\(\[([\w-]+)(?:="([^"]*)")?\]\)|\.([\w-]+)|#([\w-]+))/;
    while (rest.length) {
        const m = token.exec(rest);
        if (!m) return false; // a selector this DOM does not support never matches
        rest = rest.slice(m[0].length);
        if (m[1] !== undefined) {
            if (m[2] !== undefined) { if (node.getAttribute(m[1]) !== m[2]) return false; }
            else if (!node.hasAttribute(m[1])) return false;
        } else if (m[3] !== undefined) {
            const present = m[4] !== undefined ? node.getAttribute(m[3]) === m[4] : node.hasAttribute(m[3]);
            if (present) return false;
        } else if (m[5] !== undefined) {
            if (!(node.getAttribute('class') || '').split(/\s+/).includes(m[5])) return false;
        } else if (m[6] !== undefined) {
            if (node.getAttribute('id') !== m[6]) return false;
        }
    }
    return true;
}

function matches(node, selectorList) {
    return String(selectorList).split(',').map(s => s.trim()).filter(Boolean).some(sel => matchesCompound(node, sel));
}

const doc = { body: null, active: null };

// The dialog keys are caught on the document (a click on the dialog text moves the focus to <body>, where a listener on
// the dialog element never sees a key), so the document keeps real listeners here.
const docListeners = {};
document.addEventListener = (type, fn) => { (docListeners[type] || (docListeners[type] = [])).push(fn); };
document.removeEventListener = (type, fn) => {
    const list = docListeners[type] || [];
    const i = list.indexOf(fn);
    if (i >= 0) list.splice(i, 1);
};

class Node {
    constructor(tag, attrs) {
        this.tagName = String(tag).toUpperCase();
        this._attrs = Object.assign({}, attrs || {});
        this.children = [];
        this.parent = null;
        this.hidden = false;
        this.listeners = {};
    }
    get id() { return this._attrs.id || ''; }
    set id(value) { this._attrs.id = String(value); }
    getAttribute(name) { return Object.prototype.hasOwnProperty.call(this._attrs, name) ? this._attrs[name] : null; }
    setAttribute(name, value) { this._attrs[name] = String(value); }
    hasAttribute(name) { return Object.prototype.hasOwnProperty.call(this._attrs, name); }
    appendChild(child) { child.parent = this; this.children.push(child); return child; }
    remove() {
        if (!this.parent) return;
        const i = this.parent.children.indexOf(this);
        if (i >= 0) this.parent.children.splice(i, 1);
        this.parent = null;
    }
    contains(other) { for (let n = other; n; n = n.parent) if (n === this) return true; return false; }
    focus() { doc.active = this; }
    blur() { if (doc.active === this) doc.active = doc.body; }
    getClientRects() { return this.hidden ? [] : [{}]; }
    addEventListener(type, fn) { (this.listeners[type] || (this.listeners[type] = [])).push(fn); }
    removeEventListener(type, fn) {
        const list = this.listeners[type] || [];
        const i = list.indexOf(fn);
        if (i >= 0) list.splice(i, 1);
    }
    descendants() {
        const out = [];
        const walk = n => n.children.forEach(c => { out.push(c); walk(c); });
        walk(this);
        return out;
    }
    querySelectorAll(selector) { return this.descendants().filter(n => matches(n, selector)); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    closest(selector) { for (let n = this; n; n = n.parent) if (matches(n, selector)) return n; return null; }
}

// A keydown that bubbles from the target up to the root and on to the document, where the dialog handlers live.
function keydown(node, key, extra) {
    const event = Object.assign({
        key, shiftKey: false, ctrlKey: false, metaKey: false, altKey: false,
        defaultPrevented: false, propagationStopped: false, target: node
    }, extra);
    event.preventDefault = () => { event.defaultPrevented = true; };
    event.stopPropagation = () => { event.propagationStopped = true; };
    for (let n = node; n && !event.propagationStopped; n = n.parent) {
        (n.listeners.keydown || []).slice().forEach(fn => fn(event));
    }
    if (!event.propagationStopped) (docListeners.keydown || []).slice().forEach(fn => fn(event));
    return event;
}

// The event shape handleKeydown expects: a target whose closest() answers for the selectors it asks about.
const appKey = (props, hit) => {
    const e = Object.assign({
        key: '', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, defaultPrevented: false,
        target: { closest: sel => (hit && hit.test(sel) ? {} : null) }
    }, props);
    e.preventDefault = () => { e.defaultPrevented = true; };
    return e;
};

// The markup of the real dialogs: a backdrop with a [role="dialog"] form, a title and a few controls.
function modalDialog() {
    const backdrop = new Node('div', { class: 'vd-modal-backdrop' });
    const form = new Node('form', { class: 'vd-modal', role: 'dialog' });
    const title = new Node('div', { class: 'vd-modal-title' });
    const first = new Node('input', { type: 'text' });
    const hiddenRow = new Node('input', { type: 'text', 'aria-hidden': 'true' });
    const disabled = new Node('button', { type: 'button', disabled: '' });
    const last = new Node('button', { type: 'submit' });
    form.appendChild(title).appendChild(first).appendChild(hiddenRow).appendChild(disabled).appendChild(last);
    backdrop.appendChild(form);
    return { backdrop, form, title, first, hiddenRow, disabled, last };
}

// ---------------------------------------------------------------------------------------------------------------
// runtime
// ---------------------------------------------------------------------------------------------------------------

const runtimes = [];
Pixel.registerModule('test-capture-dialogs', r => { runtimes.push(r); });
function renderWindow(id) {
    const host = makeEl('div');
    // The window registers its pointer-focus listener on the host: record it, so a dispose can be checked.
    const hostListeners = [];
    host.addEventListener = (type, fn, opts) => { hostListeners.push([type, fn, opts]); };
    host.removeEventListener = (type, fn, opts) => {
        const i = hostListeners.findIndex(l => l[0] === type && l[1] === fn && l[2] === opts);
        if (i >= 0) hostListeners.splice(i, 1);
    };
    window.PixelApp.render(host, id, {
        esc: v => String(v == null ? '' : v), t: (k, f) => f || k, api: async () => ({}),
        iconMarkup: () => '', notify: () => {}, setWindowMenus: () => {}, readonly: false
    });
    const rt = runtimes[runtimes.length - 1];
    // The window's own shortcut handler is called directly by the checks below; it stays out of the key dispatch.
    if (rt.state._keydown) document.removeEventListener('keydown', rt.state._keydown);
    if (rt.state._keyup) document.removeEventListener('keyup', rt.state._keyup);
    return { host, rt, hostListeners };
}

const { rt } = renderWindow('dlg-w1');
rt.newBlankCanvas(40, 30);

// The mini DOM takes over body, activeElement and contains once the window is rendered.
doc.body = new Node('body');
document.body = doc.body;
Object.defineProperty(document, 'activeElement', { get: () => doc.active || doc.body, configurable: true });
document.contains = node => !!node && doc.body.contains(node);

const results = [];
// Every check starts from an empty window: no dialog open, nothing focused, no pan key held.
function reset() {
    rt.closeAllDialogs();
    doc.active = null;
    rt.spaceHeld = false;
    rt.state.lastPointerControl = null;
    rt.setActiveTool(null);
}
function check(name, fn) {
    try {
        reset();
        fn();
        results.push('ok   ' + name);
    } catch (err) {
        results.push('FAIL ' + name + ': ' + (err && err.stack || err));
    }
}

// ---------------------------------------------------------------------------------------------------------------
// openDialog
// ---------------------------------------------------------------------------------------------------------------

check('a modal dialog is labelled, marked modal and takes the focus', () => {
    const opener = doc.body.appendChild(new Node('button', { type: 'button' }));
    opener.focus();
    const d = modalDialog();
    rt.openDialog(d.backdrop);
    assert.equal(d.form.getAttribute('aria-modal'), 'true');
    assert.ok(d.title.id, 'the title got an id');
    assert.equal(d.form.getAttribute('aria-labelledby'), d.title.id);
    assert.equal(doc.active, d.first, 'the first control has the focus');
    assert.equal(rt.state.openDialogs.size, 1);
    assert.equal(d.backdrop.parent, doc.body);
});

check('Tab stays inside the dialog and skips hidden and disabled controls', () => {
    const d = modalDialog();
    rt.openDialog(d.backdrop);
    assert.equal(doc.active, d.first);

    const middle = keydown(d.first, 'Tab');
    assert.equal(middle.defaultPrevented, false, 'Tab inside the list is left to the browser');
    assert.equal(doc.active, d.first);

    d.last.focus();
    const wrap = keydown(d.last, 'Tab');
    assert.equal(wrap.defaultPrevented, true);
    assert.equal(doc.active, d.first, 'Tab after the last control wraps to the first');

    const back = keydown(d.first, 'Tab', { shiftKey: true });
    assert.equal(back.defaultPrevented, true);
    assert.equal(doc.active, d.last, 'Shift+Tab before the first control wraps to the last');

    // The focus trap must not fire for keys other than Tab and Escape.
    const typing = keydown(d.first, 'a');
    assert.equal(typing.defaultPrevented, false);
});

check('Escape closes the dialog and gives the focus back to the opener', () => {
    const opener = doc.body.appendChild(new Node('button', { type: 'button' }));
    opener.focus();
    const d = modalDialog();
    const close = rt.openDialog(d.backdrop);
    const event = keydown(d.form, 'Escape');
    assert.equal(event.defaultPrevented, true);
    assert.equal(event.propagationStopped, true);
    assert.equal(d.backdrop.parent, null, 'the dialog left the document');
    assert.equal(rt.state.openDialogs.size, 0);
    assert.equal(doc.active, opener, 'the focus went back');
    assert.doesNotThrow(() => close());
});

check('Escape closes only the topmost dialog', () => {
    const lower = modalDialog();
    const upper = modalDialog();
    rt.openDialog(lower.backdrop);
    rt.openDialog(upper.backdrop);
    assert.equal(rt.state.openDialogs.size, 2);

    // The keys are caught on the document, so the target does not matter: one Escape closes one layer.
    keydown(lower.form, 'Escape');
    assert.equal(rt.state.openDialogs.size, 1, 'one Escape closes one layer');
    assert.equal(upper.backdrop.parent, null, 'the topmost dialog closed');
    assert.equal(lower.backdrop.parent, doc.body, 'the dialog below stays open');

    keydown(lower.form, 'Escape');
    assert.equal(rt.state.openDialogs.size, 0);
    assert.equal(lower.backdrop.parent, null);
});

check('closing twice runs the cleanup once and detaches the key handler', () => {
    const d = modalDialog();
    let closed = 0;
    const close = rt.openDialog(d.backdrop, () => { closed++; });
    close();
    close();
    assert.equal(closed, 1);
    assert.equal(rt.state.openDialogs.size, 0);
    keydown(d.form, 'Escape');
    assert.equal(closed, 1, 'the detached dialog no longer reacts');
});

check('a focus that already sits inside the dialog is left alone', () => {
    const d = modalDialog();
    doc.body.appendChild(d.backdrop);
    d.last.focus();
    rt.openDialog(d.backdrop);
    assert.equal(doc.active, d.last);
    keydown(d.last, 'Escape');
    assert.equal(d.backdrop.parent, null);
});

check('the focus goes nowhere when the opener is gone', () => {
    const opener = doc.body.appendChild(new Node('button', { type: 'button' }));
    opener.focus();
    const d = modalDialog();
    rt.openDialog(d.backdrop);
    opener.remove();
    assert.doesNotThrow(() => keydown(d.form, 'Escape'));
    assert.equal(d.backdrop.parent, null);
});

check('an element without a dialog role gets no modal contract', () => {
    const menu = new Node('div', { class: 'pixel-ctx-menu' });
    const item = menu.appendChild(new Node('button', { type: 'button' }));
    const before = doc.active;
    const close = rt.openDialog(menu);
    assert.equal(menu.getAttribute('aria-modal'), null);
    assert.equal(doc.active, before, 'nothing stole the focus');
    assert.equal(item.parent, menu);
    assert.equal(menu.parent, doc.body);
    close();
    assert.equal(menu.parent, null);
});

check('the window that opens a dialog becomes the active one', () => {
    const other = renderWindow('dlg-w2');
    other.rt.newBlankCanvas(20, 20);
    other.rt.markActiveWindow();
    assert.equal(Pixel.activeInstance, other.rt.state);
    const d = modalDialog();
    const close = rt.openDialog(d.backdrop);
    assert.equal(Pixel.activeInstance, rt.state, 'shortcuts survive the dialog');
    close();
    window.PixelApp.dispose('dlg-w2');
});

// ---------------------------------------------------------------------------------------------------------------
// handleKeydown
// ---------------------------------------------------------------------------------------------------------------

check('an open dialog silences tool shortcuts and space panning', () => {
    rt.setActiveTool(null);
    rt.spaceHeld = false;
    const d = modalDialog();
    const close = rt.openDialog(d.backdrop);
    rt.handleKeydown(appKey({ key: 'b' }));
    assert.equal(rt.activeTool, null, 'no tool shortcut behind a dialog');
    const space = appKey({ key: ' ' });
    rt.handleKeydown(space);
    assert.equal(rt.spaceHeld, false, 'no panning behind a dialog');
    assert.equal(space.defaultPrevented, false);
    close();
    rt.handleKeydown(appKey({ key: 'b' }));
    assert.equal(rt.activeTool, 'brush', 'the shortcut works again once the dialog is closed');
    rt.setActiveTool(null);
});

check('space on a focused control activates the control instead of panning', () => {
    rt.spaceHeld = false;
    const onButton = appKey({ key: ' ' }, /button|a\[href\]|role=/);
    rt.handleKeydown(onButton);
    assert.equal(rt.spaceHeld, false);
    assert.equal(onButton.defaultPrevented, false, 'the key reaches the control');

    const onCanvas = appKey({ key: ' ' });
    rt.handleKeydown(onCanvas);
    assert.equal(rt.spaceHeld, true, 'space still pans from the canvas');
    assert.equal(onCanvas.defaultPrevented, true);
    rt.spaceHeld = false;
});

check('a dialog of another window does not silence this one', () => {
    const other = renderWindow('dlg-w3');
    other.rt.newBlankCanvas(20, 20);
    const d = modalDialog();
    const close = other.rt.openDialog(d.backdrop);
    rt.markActiveWindow();
    rt.setActiveTool(null);
    rt.handleKeydown(appKey({ key: 'b' }));
    assert.equal(rt.activeTool, 'brush');
    rt.setActiveTool(null);
    close();
    window.PixelApp.dispose('dlg-w3');
});

// ---------------------------------------------------------------------------------------------------------------
// keys on the document, focus return and dispose
// ---------------------------------------------------------------------------------------------------------------

check('keys reach the dialog while the focus sits on the body', () => {
    const d = modalDialog();
    rt.openDialog(d.backdrop);
    doc.active = null; // a click on the dialog text moved the focus out of the dialog
    assert.equal(document.activeElement, doc.body);
    const escape = keydown(doc.body, 'Escape');
    assert.equal(escape.defaultPrevented, true);
    assert.equal(d.backdrop.parent, null, 'Escape closed the dialog from the body');
});

check('Tab from outside the dialog pulls the focus back in', () => {
    const d = modalDialog();
    rt.openDialog(d.backdrop);
    doc.active = null;
    const tab = keydown(doc.body, 'Tab');
    assert.equal(tab.defaultPrevented, true);
    assert.equal(doc.active, d.first, 'the first control has the focus again');
});

check('closeAllDialogs detaches the dialog key handler', () => {
    const before = (docListeners.keydown || []).length;
    const d = modalDialog();
    rt.openDialog(d.backdrop);
    assert.equal((docListeners.keydown || []).length, before + 1, 'the dialog registers one document key handler');
    rt.closeAllDialogs();
    assert.equal((docListeners.keydown || []).length, before, 'closeAllDialogs removes it again');
    assert.equal(d.backdrop.parent, null);
});

check('a pointer click releases the focus and is remembered for the dialog', () => {
    const control = doc.body.appendChild(new Node('button', { type: 'button' }));
    control.focus();
    rt.state._releaseFocus({ detail: 1, target: control });
    assert.equal(doc.active, doc.body, 'the pointer click released the focus');
    assert.equal(rt.state.lastPointerControl, control, 'the control is remembered');
    const d = modalDialog();
    const close = rt.openDialog(d.backdrop);
    assert.equal(rt.state.lastPointerControl, null, 'the remembered control is used up');
    close();
    assert.equal(doc.active, control, 'the focus went back to the clicked control');
});

check('a keyboard activation keeps the focus on the control', () => {
    const control = doc.body.appendChild(new Node('button', { type: 'button' }));
    control.focus();
    rt.state._releaseFocus({ detail: 0, target: control });
    assert.equal(doc.active, control);
    assert.equal(rt.state.lastPointerControl, null, 'a keyboard activation is not remembered');
});

check('dispose removes the pointer focus listener', () => {
    const second = renderWindow('dlg-w4');
    second.rt.newBlankCanvas(20, 20);
    const registered = () => second.hostListeners.filter(l => l[0] === 'click' && l[1] === second.rt.state._releaseFocus);
    assert.equal(registered().length, 1, 'the click listener is registered');
    window.PixelApp.dispose('dlg-w4');
    assert.equal(registered().length, 0, 'dispose removed it');
});

console.log(results.join('\n'));
if (results.some(line => line.startsWith('FAIL'))) process.exit(1);
console.log('test-pixel-dialogs: ' + results.length + ' checks passed');

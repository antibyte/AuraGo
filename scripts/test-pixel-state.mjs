// History, state and events: the behaviours phase 4 of the fix plan added. Runs the real Pixel modules against the fake DOM
// of pixel-test-dom.mjs. Selection history (a burst of arrow keys, the clamp at the document edge, selections from a layer
// or its mask, cut on a locked layer), one history step for "apply mask" on a sticker layer, the mask that follows an
// aligned layer, an unfinished gesture that is dropped (pointercancel, window blur), zoomFit on a window without a size,
// and the unsaved marker after saving, undoing and redoing.
import assert from 'node:assert/strict';
import { installFakeDom, makeEl, loadPixelApp } from './pixel-test-dom.mjs';
import { readAppFile } from './pixel-test-util.mjs';

installFakeDom();
const Pixel = loadPixelApp();

const runtimes = [];
Pixel.registerModule('test-capture-state', r => { runtimes.push(r); });
const notes = [];
const host = makeEl('div');
window.PixelApp.render(host, 'state-1', {
    esc: v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
    t: (k, f) => f || k, api: async () => ({}), iconMarkup: () => '', notify: n => notes.push(n),
    setWindowMenus: () => {}, readonly: false
});
const rt = runtimes[runtimes.length - 1];
const ops = rt.layerOps;
const lastNote = () => notes[notes.length - 1] || {};
const lastLabel = () => rt.history[rt.historyIdx].label;
const count = (a, test) => { let n = 0; for (let i = 0; i < a.length; i++) if (test(a[i])) n++; return n; };
const selCount = () => { const m = rt.getSelectionMask(); return m ? count(m.alpha, v => v > 127) : 0; };
const pointer = props => Object.assign({ clientX: 0, clientY: 0, button: 0, buttons: 1, pointerId: 1, pointerType: 'mouse', pressure: 0.5, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, type: 'pointermove' }, props);
const press = (x, y, extra) => rt.onCanvasMouseDown(pointer(Object.assign({ clientX: x, clientY: y, type: 'pointerdown' }, extra)));
const drag = (x, y, extra) => rt.onCanvasMouseMove(pointer(Object.assign({ clientX: x, clientY: y }, extra)));
const release = (x, y, extra) => rt.onCanvasMouseUp(pointer(Object.assign({ clientX: x, clientY: y, buttons: 0, type: 'pointerup' }, extra)));
// The browser took the gesture away: same handler as pointerup, but the event says the button was never released.
const cancel = (x, y) => rt.onCanvasMouseUp(pointer({ clientX: x, clientY: y, buttons: 0, type: 'pointercancel' }));
const key = props => rt.handleKeydown(Object.assign({ key: '', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, defaultPrevented: false, target: { closest: () => null }, preventDefault() { this.defaultPrevented = true; } }, props));
// setActiveTool toggles: picking the tool that is already active switches it off.
const useTool = id => { if (rt.activeTool !== id) rt.setActiveTool(id); };

// A layer canvas whose alpha channel is a filled rectangle; the context records what is drawn into it.
function rectCanvas(w, h, rect) {
    const data = new Uint8ClampedArray(w * h * 4);
    if (rect) {
        for (let y = rect.y; y < rect.y + rect.h; y++) {
            for (let x = rect.x; x < rect.x + rect.w; x++) data[(y * w + x) * 4 + 3] = 255;
        }
    }
    const calls = [];
    const ctx = new Proxy({ calls }, {
        get(t, p) {
            if (p in t) return t[p];
            if (p === 'getImageData') return () => ({ data, width: w, height: h });
            return (...args) => { calls.push([String(p), ...args.map(a => (typeof a === 'number' ? a : null))]); };
        },
        set(t, p, v) { t[p] = v; return true; }
    });
    return { width: w, height: h, calls, getContext: () => ctx };
}

// The checks share one window and run one after the other (the nudge burst uses a timer).
const results = [];
let chain = Promise.resolve();
function check(name, fn) {
    chain = chain.then(async () => {
        try {
            await fn();
            results.push('ok   ' + name);
        } catch (err) {
            results.push('FAIL ' + name + ': ' + (err && err.stack || err));
        }
    });
}

// ---------------------------------------------------------------------------------------------------------------
// Selection history
// ---------------------------------------------------------------------------------------------------------------

check('a burst of arrow keys is one history step, written at once', () => {
    rt.newBlankCanvas(100, 80);
    rt.markActiveWindow();
    useTool('select-rect');
    rt.selection = { type: 'rect', x: 10, y: 10, w: 20, h: 20 };
    rt.recordSelection('select:test');
    const dirty = rt.isDirty;
    const before = rt.history.length;
    key({ key: 'ArrowRight' });
    assert.equal(rt.history.length, before + 1, 'the first nudge is in the history at once');
    assert.equal(lastLabel(), 'select:nudge');
    assert.equal(rt.selection.x, 11);
    key({ key: 'ArrowRight' });
    key({ key: 'ArrowDown' });
    assert.equal(rt.history.length, before + 1, 'the following nudges replace that entry');
    assert.deepEqual([rt.selection.x, rt.selection.y], [12, 11]);
    assert.equal(rt.isDirty, dirty, 'moving a selection does not dirty the file');
    rt.undo();
    assert.deepEqual([rt.selection.x, rt.selection.y], [10, 10], 'undo returns to the position before the burst');
    key({ key: 'ArrowRight' });
    assert.equal(rt.history.length, before + 1, 'after an undo the burst starts again');
    assert.equal(rt.selection.x, 11);
});

check('a burst that is over is a new history step', async () => {
    rt.newBlankCanvas(100, 80);
    rt.markActiveWindow();
    useTool('select-rect');
    rt.selection = { type: 'rect', x: 10, y: 10, w: 20, h: 20 };
    rt.recordSelection('select:test');
    const before = rt.history.length;
    key({ key: 'ArrowRight' });
    assert.equal(rt.history.length, before + 1);
    await new Promise(resolve => setTimeout(resolve, 600));
    key({ key: 'ArrowRight' });
    assert.equal(rt.history.length, before + 2, 'the pause ended the burst');
    assert.equal(rt.selection.x, 12);
    rt.undo();
    assert.equal(rt.selection.x, 11, 'undo steps back one nudge');
});

check('a rectangle selection keeps one pixel inside the document', () => {
    rt.newBlankCanvas(100, 80);
    rt.markActiveWindow();
    useTool('select-rect');
    rt.selection = { type: 'rect', x: 10, y: 10, w: 20, h: 20 };
    rt.recordSelection('select:test');
    for (let i = 0; i < 12; i++) key({ key: 'ArrowLeft', shiftKey: true });
    assert.equal(rt.selection.x, -19, 'the left edge stops with one column inside');
    assert.equal(selCount(), 20, 'the selection still has a mask');
    for (let i = 0; i < 12; i++) key({ key: 'ArrowUp', shiftKey: true });
    assert.equal(rt.selection.y, -19, 'the top edge stops with one row inside');
    assert.equal(selCount(), 1);
    for (let i = 0; i < 12; i++) key({ key: 'ArrowRight', shiftKey: true });
    assert.equal(rt.selection.x, 99, 'the right edge stops with one column inside');
    assert.equal(selCount(), 1);
    assert.ok(rt.getSelectionMask(), 'a selection that left the document would have no mask at all');
});

check('a selection from a layer or its mask is a history step', () => {
    rt.newBlankCanvas(100, 80);
    let layer = rt.activeLayer();
    layer.canvas = rectCanvas(100, 80, { x: 10, y: 10, w: 20, h: 10 });
    assert.equal(rt.selection, null);
    const before = rt.history.length;
    assert.equal(ops.selectionFromLayer(layer.id), true);
    assert.equal(rt.history.length, before + 1);
    assert.equal(lastLabel(), 'select:layer');
    assert.equal(selCount(), 200);
    rt.undo();
    assert.equal(rt.selection, null, 'undo takes the layer selection back');
    layer = rt.activeLayer();
    layer.maskCanvas = rectCanvas(100, 80, { x: 0, y: 0, w: 50, h: 40 });
    assert.equal(ops.selectionFromMask(layer.id), true);
    assert.equal(lastLabel(), 'select:mask');
    assert.equal(selCount(), 2000);
    rt.undo();
    assert.equal(rt.selection, null, 'undo takes the mask selection back');
    layer = rt.activeLayer();
    layer.canvas = rectCanvas(100, 80, null);
    assert.equal(ops.selectionFromLayer(layer.id), false);
    assert.equal(lastLabel(), 'select:none', 'an empty layer clears the selection as a step of its own');
});

check('cut to a new layer is refused on a locked layer; a copy still works', () => {
    rt.newBlankCanvas(100, 80);
    rt.selection = { type: 'rect', x: 10, y: 10, w: 20, h: 20 };
    const src = rt.activeLayer();
    src.canvas = rectCanvas(100, 80, { x: 0, y: 0, w: 100, h: 80 });
    const before = rt.history.length;
    notes.length = 0;
    src.lockAlpha = true;
    assert.equal(rt.layerFromSelection(true), false);
    assert.equal(lastNote().message, 'pixel.layer_locked');
    src.lockAlpha = false;
    src.lockPixels = true;
    assert.equal(rt.layerFromSelection(true), false);
    assert.equal(lastNote().message, 'pixel.layer_locked');
    assert.equal(rt.layers.length, 1, 'nothing was cut');
    assert.equal(rt.history.length, before, 'a refused cut records nothing');
    src.lockPixels = false;
    assert.equal(rt.layerFromSelection(false), true, 'a copy does not touch the source');
    assert.equal(rt.layers.length, 2);
    assert.equal(lastLabel(), 'select:copy-to-layer');
});

// ---------------------------------------------------------------------------------------------------------------
// Layers
// ---------------------------------------------------------------------------------------------------------------

check('aligning a layer moves its mask with it', () => {
    rt.newBlankCanvas(100, 80);
    const layer = rt.activeLayer();
    layer.canvas = rectCanvas(100, 80, { x: 10, y: 10, w: 20, h: 10 });
    const mask = rectCanvas(100, 80, { x: 10, y: 10, w: 20, h: 10 });
    layer.maskCanvas = mask;
    const maskRev = layer.maskRev || 0;
    assert.equal(ops.align('left'), true);
    const move = mask.calls.filter(c => c[0] === 'drawImage').pop();
    assert.deepEqual(move.slice(2), [-10, 0], 'the mask is shifted by the same delta as the pixels');
    assert.ok((layer.maskRev || 0) > maskRev, 'the mask is marked dirty');
    assert.equal(lastLabel(), 'Align layer');
});

check('applying the mask of a sticker layer records one history step', () => {
    rt.newBlankCanvas(100, 80);
    const layer = rt.activeLayer();
    layer.maskCanvas = rectCanvas(100, 80, { x: 0, y: 0, w: 50, h: 40 });
    layer.sticker = { matrix: [1, 0, 0, 1, 0, 0] };
    const calls = [];
    const original = rt.rasterizeSticker;
    rt.rasterizeSticker = options => { calls.push(options); delete layer.sticker; };
    const before = rt.history.length;
    assert.equal(ops.applyMask(), true);
    assert.deepEqual(calls, [{ history: false }], 'the sticker is baked without a step of its own');
    assert.equal(rt.history.length, before + 1, 'one step for the whole command');
    assert.equal(lastLabel(), 'Apply mask');
    assert.equal(layer.maskCanvas, null);
    // The dock button hands the click event to the same method: an event must not pass for { history: false }.
    rt.rasterizeSticker = original;
    const second = rt.activeLayer();
    second.sticker = { matrix: [1, 0, 0, 1, 0, 0] };
    const beforeClick = rt.history.length;
    rt.rasterizeSticker({ type: 'click' });
    assert.equal(rt.history.length, beforeClick + 1, 'the button still records its own step');
    assert.equal(second.sticker, undefined);
});

// ---------------------------------------------------------------------------------------------------------------
// Unfinished gestures
// ---------------------------------------------------------------------------------------------------------------

check('a cancelled pointer drops the stroke instead of committing it', () => {
    rt.newBlankCanvas(100, 80);
    useTool('brush');
    const before = rt.history.length;
    // The brush paints into the layer while the stroke runs; a cancelled stroke ends with the layer restored from the
    // snapshot taken before it, a released one with the stroke buffer composited in.
    const lastSource = () => { const draws = rt.layers[0].canvas.getContext('2d').log.filter(l => l[0] === 'drawImage'); return draws.length ? draws[draws.length - 1][1] : null; };
    press(10, 10);
    assert.ok(rt.strokeState, 'stroke open');
    drag(30, 20);
    cancel(40, 30);
    // Object identity, not assert.equal: a failing inspect of the stroke state walks the fake DOM proxies for minutes.
    assert.ok(rt.strokeState === null, 'the stroke was dropped');
    assert.ok(rt.gesture === null, 'the gesture was closed');
    assert.equal(rt.history.length, before, 'a cancelled stroke leaves no history');
    assert.ok(lastSource() !== rt.brushBuffer.surface, 'the layer was restored, not left with the stroke buffer in it');
    press(10, 10); drag(30, 20); release(40, 30);
    assert.equal(rt.history.length, before + 1, 'a released stroke is committed');
    assert.equal(lastLabel(), 'draw:brush');
    assert.ok(lastSource() === rt.brushBuffer.surface, 'a released stroke ends with the buffer composited into the layer');
});

check('a cancelled pointer drops a shape and a gradient draft', () => {
    rt.newBlankCanvas(100, 80);
    const commits = [];
    const original = rt.commitLayerPixels;
    rt.commitLayerPixels = function (layer, source, opts) { commits.push(opts && opts.label); return original.call(rt, layer, source, opts); };
    useTool('rectangle');
    press(10, 10); drag(40, 30); cancel(50, 40);
    assert.deepEqual(commits, [], 'the shape draft is dropped');
    assert.equal(rt.shapeDraft, null);
    assert.equal(rt.gesture, null);
    press(10, 10); drag(40, 30); release(50, 40);
    assert.deepEqual(commits, ['shape:rectangle'], 'a released shape is drawn');
    useTool('gradient');
    press(0, 0); drag(40, 10); cancel(60, 40);
    assert.deepEqual(commits, ['shape:rectangle'], 'the gradient draft is dropped');
    rt.commitLayerPixels = original;
});

check('a window that loses the focus ends an open gesture like a pointercancel', () => {
    rt.newBlankCanvas(100, 80);
    useTool('brush');
    const before = rt.history.length;
    press(10, 10); drag(30, 20);
    assert.ok(rt.strokeState && rt.gesture, 'gesture open');
    rt.state._abortGesture();
    assert.ok(rt.strokeState === null, 'the stroke was dropped');
    assert.ok(rt.gesture === null, 'the gesture was closed');
    assert.equal(rt.history.length, before);
    assert.doesNotThrow(() => rt.state._abortGesture(), 'nothing is open: the abort does nothing');
    assert.equal(rt.history.length, before);
});

// ---------------------------------------------------------------------------------------------------------------
// Zoom and the unsaved marker
// ---------------------------------------------------------------------------------------------------------------

check('zoomFit leaves the zoom alone while the window has no size and never goes below 5 %', () => {
    rt.newBlankCanvas(100, 80);
    const area = rt.canvasArea;
    const w = area.clientWidth, h = area.clientHeight;
    rt.zoomTo(1);
    area.clientWidth = 0;
    area.clientHeight = 0;
    rt.zoomFit();
    assert.equal(rt.zoom, 1, 'a window that is not laid out keeps its zoom');
    area.clientWidth = 21;
    area.clientHeight = h;
    rt.zoomFit();
    assert.equal(rt.zoom, 0.05, 'clamped to the minimum');
    assert.equal(rt.canvas.style.width, '5px');
    area.clientWidth = w;
    rt.zoomFit();
    assert.equal(rt.zoom, 1, 'a large window shows the document at 100 %');
    assert.equal(rt.canvas.style.width, '100px');
});

check('the unsaved marker follows the saved step through undo and redo', async () => {
    rt.newBlankCanvas(100, 80);
    rt.pushHistory('stroke');
    assert.equal(rt.isDirty, true);
    const saved = rt.history[rt.historyIdx];
    await rt.saveFile('Pictures/state-test.png');
    assert.equal(rt.state.savedRev, saved.rev, 'the saved revision is remembered');
    assert.equal(rt.isDirty, false, 'saving clears the marker');
    rt.pushHistory('second');
    assert.equal(rt.isDirty, true);
    rt.undo();
    assert.equal(rt.isDirty, false, 'back on the saved step');
    rt.undo();
    assert.equal(rt.isDirty, true, 'before the saved step');
    rt.redo();
    assert.equal(rt.isDirty, false);
    rt.redo();
    assert.equal(rt.isDirty, true, 'after the saved step again');
});

// ---------------------------------------------------------------------------------------------------------------
// Findings of the independent review
// ---------------------------------------------------------------------------------------------------------------

check('undoing and redoing a selection keeps the file saved', () => {
    rt.newBlankCanvas(100, 80);
    rt.pushHistory('stroke');
    rt.state.savedRev = rt.history[rt.historyIdx].rev;
    rt.isDirty = false;
    rt.selection = { type: 'rect', x: 10, y: 10, w: 20, h: 20 };
    rt.recordSelection('select:test');
    assert.equal(rt.isDirty, false, 'selecting does not mark the file as unsaved');
    rt.undo();
    assert.equal(rt.isDirty, false, 'undo of a selection step keeps the marker');
    rt.redo();
    assert.equal(rt.isDirty, false, 'redo of a selection step keeps the marker');
    rt.pushHistory('stroke');
    assert.equal(rt.isDirty, true, 'a pixel change does');
    rt.undo();
    assert.equal(rt.isDirty, false, 'and undoing it clears the marker again');
});

check('jumping in the history panel updates the unsaved marker', () => {
    rt.newBlankCanvas(100, 80);
    rt.pushHistory('stroke');
    const savedIdx = rt.historyIdx;
    rt.state.savedRev = rt.history[savedIdx].rev;
    rt.pushHistory('second');
    assert.equal(rt.isDirty, true);
    rt.jumpToHistory(savedIdx);
    assert.equal(rt.isDirty, false, 'jumping back to the saved step clears the marker');
    rt.jumpToHistory(rt.history.length - 1);
    assert.equal(rt.isDirty, true, 'jumping forward sets it again');
});

check('a cancelled pointer drops a marquee draft and rolls a selection move back', async () => {
    rt.newBlankCanvas(100, 80);
    useTool('select-rect');
    const before = rt.history.length;
    press(10, 10); drag(40, 30);
    assert.ok(rt.gesture, 'the marquee is open');
    // The window blur aborts at 0,0: without the guard the marquee would commit a rectangle around that position.
    cancel(0, 0);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.ok(rt.gesture === null, 'the gesture was closed');
    assert.ok(rt.selection === null, 'no rectangle built from the abort position');
    assert.equal(rt.history.length, before, 'a cancelled marquee records nothing');

    rt.selection = { type: 'rect', x: 10, y: 10, w: 20, h: 20 };
    rt.recordSelection('select:test');
    const afterSelect = rt.history.length;
    press(15, 15); drag(25, 25);
    assert.equal(rt.selection.x, 20, 'the outline follows the pointer');
    cancel(0, 0);
    assert.equal(rt.selection.x, 10, 'the cancelled move is rolled back');
    assert.equal(rt.history.length, afterSelect, 'a cancelled move records nothing');
    press(15, 15); drag(25, 25); release(25, 25);
    assert.equal(rt.selection.x, 20, 'a released move is committed');
    assert.equal(rt.history.length, afterSelect + 1);
});

check('a cancelled zoom rectangle does not zoom', () => {
    rt.newBlankCanvas(100, 80);
    useTool('zoom');
    rt.zoomTo(1);
    press(10, 10); drag(40, 30);
    assert.ok(rt.zoomDrag, 'the rectangle is open');
    cancel(0, 0);
    assert.ok(rt.zoomDrag === null, 'the rectangle was dropped');
    assert.equal(rt.zoom, 1, 'no zoom to the abort position');
    press(10, 10); drag(40, 30); release(40, 30);
    assert.notEqual(rt.zoom, 1, 'a released rectangle zooms');
});

check('aligning a sticker layer moves its mask with it', () => {
    rt.newBlankCanvas(100, 80);
    const layer = rt.activeLayer();
    layer.canvas = rectCanvas(100, 80, { x: 10, y: 10, w: 20, h: 10 });
    layer.maskCanvas = rectCanvas(100, 80, { x: 10, y: 10, w: 20, h: 10 });
    layer.sticker = { id: 'sticker-1', matrix: [1, 0, 0, 1, 0, 0] };
    const maskRev = layer.maskRev || 0;
    assert.equal(ops.align('left'), true);
    assert.deepEqual(layer.sticker.matrix.slice(4), [-10, 0], 'the sticker moved');
    const move = layer.maskCanvas.calls.filter(c => c[0] === 'drawImage').pop();
    assert.deepEqual(move.slice(2), [-10, 0], 'the mask is shifted by the same delta as the sticker');
    assert.ok((layer.maskRev || 0) > maskRev, 'the mask is marked dirty');
});

check('the ORA source blend op survives undo, redo, duplicate and layer via copy', () => {
    rt.newBlankCanvas(100, 80);
    const layer = rt.activeLayer();
    layer.sourceBlendOp = 'svg:plus';
    rt.pushHistory('open');
    assert.equal(rt.history[rt.historyIdx].layers[0].meta.sourceBlendOp, 'svg:plus', 'the snapshot keeps the op');
    assert.equal(ops.setProps(layer.id, { blend: 'multiply' }), true);
    assert.ok(!rt.activeLayer().sourceBlendOp, 'a blend change drops the stale op');
    rt.undo();
    assert.equal(rt.activeLayer().sourceBlendOp, 'svg:plus', 'undo brings it back');
    rt.redo();
    assert.ok(!rt.activeLayer().sourceBlendOp, 'redo removes it again');
    rt.undo();
    const src = rt.activeLayer();
    assert.equal(src.sourceBlendOp, 'svg:plus');
    const copy = ops.duplicate(src.id);
    assert.equal(copy.sourceBlendOp, 'svg:plus', 'a duplicate keeps the op');
    rt.selection = { type: 'rect', x: 0, y: 0, w: 10, h: 10 };
    const via = ops.viaCopy({ cut: false });
    assert.ok(via && via.sourceBlendOp === 'svg:plus', 'layer via copy keeps the op');
});

check('a refused AI result notifies once and adds no layer', async () => {
    rt.newBlankCanvas(100, 80);
    while (rt.layers.length < rt.MAX_LAYERS) rt.layers.push(rt.createLayer({ name: 'filler' }));
    notes.length = 0;
    const applied = await rt.applyAIResult({ url: 'data:image/png;base64,AAAA' });
    assert.equal(applied, 'refused', 'the layer limit refuses the result');
    assert.equal(notes.length, 1, 'the refusal notifies once');
    assert.equal(notes[0].type, 'error');
    assert.equal(rt.layers.length, rt.MAX_LAYERS, 'no layer was added');
    // The caller must not add a second notice: success only for true, "discarded" only for false.
    notes.length = 0;
    const original = rt.applyAIResult;
    rt.applyAIResult = async () => 'refused';
    await rt.aiRemoveBG();
    rt.applyAIResult = original;
    assert.equal(notes.length, 0, 'the caller adds no notice of its own');
    assert.equal(rt.state.aiBusy, false, 'the job ended');
});

check('label ids carry the window id', () => {
    const idsOf = html => Array.from(String(html).matchAll(/\sid="(pixel-[^"]+)"/g)).map(m => m[1]);
    rt.newBlankCanvas(100, 80);
    const panel = Pixel.getPanel('cutout');
    assert.ok(panel, 'the cutout panel is registered');
    const panelIds = idsOf(panel.build(rt));
    assert.ok(panelIds.length > 0, 'the panel has controls');
    panelIds.forEach(id => assert.ok(id.includes('state-1'), id + ' carries the window id'));
    assert.deepEqual(idsOf(rt.buildParamControls([{ key: 'amount', type: 'int' }], {}, {})), ['pixel-state-1-param-amount']);

    rt.selection = { type: 'rect', x: 0, y: 0, w: 10, h: 10 };
    const before = document.body.children.length;
    rt.showContentAwareFillDialog();
    assert.ok(document.body.children.length > before, 'the dialog was appended');
    const dlg = document.body.children[document.body.children.length - 1];
    const dialogIds = idsOf(dlg.innerHTML);
    assert.ok(dialogIds.length > 0, 'the dialog has controls');
    dialogIds.forEach(id => assert.ok(id.includes('state-1'), id + ' carries the window id'));
    rt.closeAllDialogs();
});

check('two windows share no label id', () => {
    const idsOf = html => Array.from(String(html).matchAll(/\sid="(pixel-[^"]+)"/g)).map(m => m[1]);
    const host2 = makeEl('div');
    window.PixelApp.render(host2, 'state-2', {
        esc: v => String(v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
        t: (k, f) => f || k, api: async () => ({}), iconMarkup: () => '', notify: n => notes.push(n),
        setWindowMenus: () => {}, readonly: false
    });
    const rt2 = runtimes[runtimes.length - 1];
    rt2.newBlankCanvas(100, 80);
    const first = idsOf(Pixel.getPanel('cutout').build(rt));
    const second = idsOf(Pixel.getPanel('cutout').build(rt2));
    assert.ok(first.length > 0 && second.length > 0, 'both panels have controls');
    assert.equal(second.filter(id => first.includes(id)).length, 0, 'no id appears in both windows');
    window.PixelApp.dispose('state-2');
});

check('no panel builds its label ids from a prefix two windows would share', () => {
    // The generator panel cannot be driven in this fake DOM (its detail view needs a mounted panel and a preview job),
    // so the remaining call sites are guarded at the source: every id prefix has to carry the window id.
    ['pixel-view.js', 'pixel-cutout.js', 'pixel-generators.js', 'pixel-smart.js', 'pixel-brush.js', 'pixel-filters.js', 'pixel-paint-ui.js'].forEach(name => {
        Array.from(readAppFile(name).matchAll(/idPrefix:\s*([^}\n]+)/g)).forEach(match => {
            const expr = match[1];
            if (/windowId/.test(expr)) return;
            const literal = /'pixel-[^']*'/.exec(expr);
            assert.ok(!literal, name + ' builds label ids from the static prefix ' + (literal ? literal[0] : ''));
        });
    });
});

check('a cancelled quick selection drops the stroke instead of committing it', async () => {
    rt.newBlankCanvas(100, 80);
    useTool('quick-select');
    const before = rt.history.length;
    press(20, 20); drag(30, 30);
    assert.ok(rt.gesture, 'the stroke is open');
    cancel(0, 0);
    // The grower keeps working in ticks when it is not cancelled: give the commit path time to land.
    await new Promise(resolve => setTimeout(resolve, 100));
    assert.ok(rt.gesture === null, 'the gesture was closed');
    assert.equal(rt.history.length, before, 'a cancelled quick selection records nothing');
    assert.ok(rt.selection === null, 'no selection painted at the abort position');
});

check('the command palette and the selection dialogs build window-specific ids', () => {
    const idsOf = html => Array.from(String(html).matchAll(/\sid="(pixel-[^"]+)"/g)).map(m => m[1]);
    rt.openCommandPalette();
    const root = rt.appEl || rt.host;
    const el = root.children[root.children.length - 1];
    assert.ok(el, 'the palette was appended');
    const shellIds = idsOf(el.innerHTML);
    assert.ok(shellIds.some(id => id.endsWith('-list')), 'the listbox has an id');
    shellIds.forEach(id => assert.ok(id.includes('state-1'), id + ' carries the window id'));
    const rows = idsOf(el.querySelector('[data-pal-list]').innerHTML);
    assert.ok(rows.length > 0, 'the palette lists commands');
    rows.forEach(id => assert.ok(id.includes('state-1'), id + ' carries the window id'));
    const restoreTarget = root.querySelector('.pixel-tool-btn.active, [data-action="open"]');
    let restored = 0;
    restoreTarget.focus = () => { restored++; };
    rt.closeCommandPalette();
    assert.equal(restored, 1, 'a palette opened while body-focused returns focus to the Pixel tool rail');
    const toolbarOpener = root.querySelector('.pixel-palette-btn');
    let toolbarRestored = 0;
    toolbarOpener.focus = () => { toolbarRestored++; };
    document.activeElement = document.body;
    rt.toggleCommandPalette(toolbarOpener);
    rt.closeCommandPalette();
    assert.equal(toolbarRestored, 1, 'pointer opening returns to the command-palette toolbar button');
    // The small selection dialogs (grow, shrink, stroke) build their field ids inside askValues; the fake DOM cannot
    // open two of them, so this one is guarded at the source.
    assert.ok(!/'pixel-sel-field-' \+ f\.key/.test(readAppFile('pixel-selection.js')), 'the selection dialogs must not use a static field id');
});

check('export format and quality labels are associated, and PNG disables quality', () => {
    const source = readAppFile('pixel-actions.js');
    assert.match(source, /label class="pixel-label" for="pixel-export-format-/);
    assert.match(source, /label class="pixel-label" for="pixel-export-quality-/);
    assert.match(source, /qSlider\.disabled = format\.value === 'png'/);
    assert.match(source, /aria-valuetext/);
});

chain.then(() => {
    results.forEach(line => console.log(line));
    const failed = results.filter(line => line.startsWith('FAIL'));
    if (failed.length) {
        console.error('test-pixel-state: ' + failed.length + ' failed');
        process.exit(1);
    }
    console.log('test-pixel-state: ' + results.length + ' checks passed');
    process.exit(0);
});

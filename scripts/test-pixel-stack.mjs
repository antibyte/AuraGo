// Worker math and filter session contracts. Real controls run in TestDesktopPixelFilterStackBrowser.
import assert from 'node:assert/strict';
import { englishT, installFakeDom, loadPixelApp, makeEl } from './pixel-test-dom.mjs';

installFakeDom();
const Pixel = loadPixelApp();
const lib = window.AuraPixelLib, fx = lib.fx;
const row = (...colors) => ({ width: colors.length, height: 1, data: new Uint8ClampedArray(colors.flat()) });
const gray = (v, a = 255) => [v, v, v, a];
const at = (img, x) => Array.from(img.data.slice(x * 4, x * 4 + 4));

const hsl = row([255, 0, 3, 128], [255, 3, 0, 255], gray(96), [0, 255, 0, 255], [255, 0, 0, 0]);
const shifted = fx.apply(hsl, 'selective-hsl', { color: '#ff0000', width: 40, hue: 120 });
assert.deepEqual(at(shifted, 0), [3, 255, 0, 128]);
assert.deepEqual(at(shifted, 1), [0, 255, 3, 255]);
for (const i of [2, 3, 4]) assert.deepEqual(at(shifted, i), at(hsl, i));
assert.deepEqual(fx.apply(hsl, 'selective-hsl', { hue: 0, saturation: 0 }).data, hsl.data);

const ramp = row(gray(0), gray(50, 180), gray(128), gray(205), gray(255));
const toned = fx.apply(ramp, 'split-tone', { shadow: '#0000ff', highlight: '#ff0000', amount: 80 });
assert.ok(at(toned, 1)[2] > at(toned, 1)[0] && at(toned, 3)[0] > at(toned, 3)[2]);
for (let x = 0; x < ramp.width; x++) {
    const [r, g, b, a] = at(toned, x);
    assert.ok(Math.abs(0.3 * r + 0.59 * g + 0.11 * b - at(ramp, x)[0]) <= 1);
    assert.equal(a, at(ramp, x)[3]);
}

const flat = row(gray(128), gray(128, 12), gray(128));
const grad = { exposure: 1, angle: 0, feather: 50 };
const lit = fx.apply(flat, 'graduated', grad);
assert.deepEqual(at(lit, 0), gray(128));
assert.deepEqual(at(lit, 2), gray(176));
assert.deepEqual(at(lit, 1), gray(150, 12));
assert.deepEqual(at(fx.apply(flat, 'graduated', { ...grad, reverse: true }), 0), gray(176));
assert.deepEqual(fx.apply(ramp, 'graduated', { exposure: 0 }).data, ramp.data);

const lights = row(gray(0), gray(12), gray(255), gray(12, 72), gray(0));
const halo = fx.apply(lights, 'halation', { radius: 1 });
assert.ok(at(halo, 1)[0] > at(halo, 1)[1] && at(halo, 1)[1] > at(halo, 1)[2]);
assert.deepEqual(at(halo, 2), gray(255));
assert.equal(at(halo, 3)[3], 72);
const invisible = row(gray(36), gray(255, 0), gray(36));
assert.deepEqual(fx.apply(invisible, 'halation', { radius: 1 }).data, invisible.data);

const steps = [
    { id: 'invert', params: {}, strength: 70, blend: 'normal' },
    { id: 'halation', params: {}, enabled: false },
    { id: 'split-tone', params: { balance: 12 }, strength: 55, blend: 'screen' }
];
const mask = new Uint8ClampedArray([0, 64, 128, 192, 255]);
const args = { id: 'stack', image: ramp, params: { steps }, keepRaw: true, mask };
const progress = [];
const res = lib.handleMessage({ id: 5, op: 'fx.render', args }, { progress: n => progress.push(n) });
assert.equal(res.error, undefined);
const first = fx.compose(ramp, fx.apply(ramp, 'invert'), { strength: 70 });
const expected = fx.compose(first, fx.apply(first, 'split-tone', { balance: 12 }), { mode: 'screen', strength: 55 });
assert.deepEqual(res.result.raw.data, expected.data);
assert.deepEqual(res.result.image.data, fx.compose(ramp, expected, null, mask).data);
assert.notDeepEqual(fx.render({ ...args, params: { steps: steps.slice().reverse() } }).raw.data, expected.data);
assert.equal(progress.at(-1), 1);
assert.throws(() => fx.render(args, { cancelled: () => true }), /cancelled/);
for (const bad of [[], Array(fx.maxSteps + 1).fill(steps[0]), [{ id: 'stack' }], [{ id: 'constructor' }]]) {
    assert.throws(() => fx.render({ ...args, params: { steps: bad } }), /stack/);
}
assert.deepEqual(at(ramp, 1), gray(50, 180));

let r;
Pixel.registerModule('test-stack', runtime => { r = runtime; });
window.PixelApp.render(makeEl('div'), 'stack', {
    t: englishT(), esc: String, api: async () => ({}), notify() {}, iconMarkup() { return ''; }, setWindowMenus() {}
});
r.newBlankCanvas(32, 24);
// Every catalog schema, including curves, gradient stops and random seeds,
// must round-trip through the same bounded storage path as the inspector.
const panel = makeEl('div');
let store = null, click;
const current = { steps: [] };
panel.addEventListener = (name, fn) => { if (name === 'click') click = fn; };
const stack = Pixel.createFilterStack(r, { current: () => current });
const storage = globalThis.localStorage;
globalThis.localStorage = { getItem() { return store; }, setItem(k, value) { store = value; } };
stack.mount(panel);
const save = name => {
    panel.querySelector('[data-stack-name]').value = name;
    click({ target: { closest: selector => selector === '[data-stack]' ? { dataset: { stack: 'store' } } : null } });
};
for (const def of Pixel.FILTERS) {
    store = null;
    current.steps = [{ id: def.id, params: r.defaultParams(def.params), enabled: true, strength: 95, blend: 'overlay' }];
    save(def.id);
    assert.ok(store, 'unsavable filter: ' + def.id);
    assert.deepEqual(JSON.parse(store)[0].steps, current.steps);
}
const previous = store;
current.steps = stack.builtIn(1);
save(JSON.parse(store)[0].name);
assert.equal(store, previous, 'name collision must not overwrite');
current.steps[0].params.warmth = 1e30;
save('invalid');
assert.equal(store, previous, 'unbounded parameters must not be stored');
store = '[{"name":"bad","steps":[{"id":"stack"}]}]';
stack.refreshSaved();
assert.equal(panel.querySelector('[data-stack-saved]').hidden, true);
globalThis.localStorage = storage;

const initial = r.history.length;
r.selectFilter('invert');
for (let n = 1; n <= fx.maxSteps; n++) r.selectFilter('split-tone', { picking: 'add' });
assert.equal(r.filterPreview.steps.length, fx.maxSteps);
r.filterPreview.params.amount = 90;
assert.equal(r.filterPreview.steps[1].params.amount, 35);
r.resetFilterParams();
assert.equal(r.filterPreview.steps.length, fx.maxSteps);
assert.equal(r.filterPreview.params.amount, 35);
r.filterStrength = 73;
r.previewFilterBlend();
assert.equal(r.filterPreview.steps.at(-1).strength, 73);
assert.ok(await r.applyFilter());
assert.equal(r.history.length, initial + 1);
r.repeatLastFilter(true);
r.filterPreview.steps[0].enabled = false;
assert.equal(r.lastFilter.steps[0].enabled, true);
r.resetFilterPreview();
assert.equal(r.activeLayer().preview, null);

const realJob = r.runJob;
let release;
r.runJob = (op, args) => new Promise(resolve => { release = () => resolve(fx.render(args)); });
r.selectFilter('invert');
r.selectFilter('split-tone', { picking: 'add' });
const pending = r.applyFilter();
assert.equal(r.applyFilter(), false, 'double apply must not enqueue a second write');
r.resetFilterPreview();
release();
assert.equal(await pending, false);
assert.equal(r.history.length, initial + 1, 'a stale job must not commit');
r.runJob = realJob;
r.activeLayer().lockPixels = true;
r.selectFilter('halation');
assert.equal(r.filterPreview, null);
window.PixelApp.dispose('stack');
console.log('test-pixel-stack: photo effects, compositing, history, bounds and stale jobs passed');

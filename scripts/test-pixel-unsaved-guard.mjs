// Pixel close and replacement guards. All storage endpoints are mocked so these checks never read or write project files.
import assert from 'node:assert/strict';
import { installFakeDom, makeEl, loadPixelApp } from './pixel-test-dom.mjs';

installFakeDom();
const Pixel = loadPixelApp();
let choice = false;
let saveResult = { canceled: true };
let saveFailure = false;
let fetchCalls = 0;
let saveCalls = 0;
let lastSaveBody = null;
let closeHandler = null;
let sessionAction = null;
let saveDialogOptions = null;
const notices = [];
globalThis.fetch = async () => { fetchCalls++; throw new Error('unexpected fetch'); };

const host = makeEl('div');
window.PixelApp.render(host, 'guard-w1', {
    esc: value => String(value == null ? '' : value),
    t: (key, fallback) => fallback || key,
    api: async (url, options) => {
        saveCalls++;
        assert.equal(url, '/api/pixel/save');
        if (saveFailure) throw new Error('mock save failure');
        const body = JSON.parse(options.body);
        lastSaveBody = body;
        return { path: body.path, version: 'mock-version' };
    },
    iconMarkup: () => '',
    notify: notice => notices.push(notice),
    readonly: false,
    modalDialog: async () => choice,
    saveFileDialog: async options => { saveDialogOptions = options; return saveResult; },
    setWindowBeforeClose: (_id, handler) => { closeHandler = handler; },
    registerSessionAction: (_id, participant) => { sessionAction = participant; },
    decideSessionAction: async () => 'keep',
    focusWindow: () => {}
});

// Capture the installed runtime through a test module; the app state remains private to this window.
let runtime;
Pixel.registerModule('test-capture-unsaved-guard', value => { runtime = value; });
window.PixelApp.dispose('guard-w1');
window.PixelApp.render(host, 'guard-w1', {
    esc: value => String(value == null ? '' : value),
    t: (key, fallback) => fallback || key,
    api: async (url, options) => {
        saveCalls++;
        assert.equal(url, '/api/pixel/save');
        if (saveFailure) throw new Error('mock save failure');
        const body = JSON.parse(options.body);
        lastSaveBody = body;
        return { path: body.path, version: 'mock-version' };
    },
    iconMarkup: () => '', notify: notice => notices.push(notice), readonly: false,
    modalDialog: async () => choice,
    saveFileDialog: async options => { saveDialogOptions = options; return saveResult; },
    setWindowBeforeClose: (_id, handler) => { closeHandler = handler; },
    registerSessionAction: (_id, participant) => { sessionAction = participant; },
    decideSessionAction: async () => 'keep', focusWindow: () => {}
});
assert.ok(runtime, 'the Pixel runtime was captured');
assert.equal(typeof closeHandler, 'function', 'the desktop titlebar and taskbar get a close guard');
assert.equal(typeof sessionAction?.inspect, 'function', 'desktop session actions inspect Pixel drafts');

const checks = [];
async function check(name, run) {
    try { await run(); checks.push('ok   ' + name); }
    catch (error) { checks.push('FAIL ' + name + ': ' + (error && error.stack || error)); }
}

await check('cancel blocks titlebar and taskbar close', async () => {
    runtime.newBlankCanvas(20, 20);
    runtime.isDirty = true;
    choice = false;
    assert.equal(await closeHandler(), false);
    assert.equal(runtime.isDirty, true);
});

await check('discard allows close without saving', async () => {
    const before = saveCalls;
    choice = 'discard';
    assert.equal(await closeHandler(), true);
    assert.equal(saveCalls, before);
});

await check('file replacement cancellation leaves the old document and skips file access', async () => {
    runtime.filePath = 'Pictures/current.png';
    runtime.isDirty = true;
    choice = false;
    assert.equal(await runtime.loadDesktopImagePath('Pictures/next.png'), false);
    assert.equal(runtime.filePath, 'Pictures/current.png');
    assert.equal(fetchCalls, 0);
});

await check('new document cancellation preserves the current document', async () => {
    runtime.isDirty = true;
    choice = false;
    assert.equal(await runtime.createNewDocument(40, 30), false);
    assert.equal(runtime.canvas.width, 20);
    assert.equal(runtime.filePath, 'Pictures/current.png');
});

await check('Save As cancellation keeps layered work open and offers only ORA', async () => {
    runtime.filePath = '';
    runtime.layers.push(runtime.createLayer({ name: 'Upper layer' }));
    runtime.oraDataURL = async () => 'data:application/openraster;base64,AA==';
    runtime.isDirty = true;
    choice = 'save';
    saveResult = { canceled: true };
    assert.equal(await closeHandler(), false);
    assert.deepEqual(saveDialogOptions.filters.map(filter => filter.extensions), [['ora']]);
    assert.equal(saveDialogOptions.defaultFilterIndex, 0, 'OpenRaster is the selected output filter');
    assert.equal(saveDialogOptions.defaultName, 'New image.ora', 'the project name includes its extension');
    assert.equal(saveDialogOptions.defaultExtension, 'ora');
    assert.equal(saveDialogOptions.forceExtension, true, 'the project-only save cannot choose a raster extension');
    assert.equal(runtime.isDirty, true);
});

await check('failed ORA write blocks close and reports failure', async () => {
    saveResult = { path: 'Documents/pixel-guard.ora' };
    saveFailure = true;
    choice = 'save';
    const before = saveCalls;
    assert.equal(await closeHandler(), false);
    assert.equal(saveCalls, before + 1);
    assert.equal(runtime.isDirty, true);
    assert.ok(notices.length > 0, 'failed save was reported');
});

await check('successful ORA write clears the dirty draft before close', async () => {
    saveFailure = false;
    choice = 'save';
    assert.equal(await closeHandler(), true);
    assert.equal(runtime.isDirty, false);
    assert.match(runtime.filePath, /\.ora$/i);
    assert.equal(lastSaveBody.format, 'ora', 'the selected extension uses the OpenRaster serializer');
});

await check('unsupported groups block Save while keeping explicit discard available', async () => {
    runtime.state.oraHasGroups = true;
    runtime.isDirty = true;
    choice = 'save';
    const before = saveCalls;
    assert.equal(await closeHandler(), false);
    assert.equal(saveCalls, before);
    assert.ok(notices.some(notice => /group|metadata/i.test(String(notice.message || ''))));
    choice = 'discard';
    assert.equal(await closeHandler(), true);
    runtime.state.oraHasGroups = false;
});

await check('single-layer names route Save through ORA', async () => {
    runtime.layers = [runtime.createLayer({ name: 'Named layer' })];
    runtime.filePath = '';
    runtime.isDirty = true;
    choice = 'save';
    saveResult = { canceled: true };
    assert.equal(await closeHandler(), false);
    assert.deepEqual(saveDialogOptions.filters.map(filter => filter.extensions), [['ora']]);
});

await check('Ctrl+S protects layered and unsupported ORA documents', async () => {
    runtime.filePath = 'Pictures/layered.png';
    runtime.layers = [runtime.createLayer({ name: 'Background' }), runtime.createLayer({ name: 'Upper' })];
    runtime.oraDataURL = async () => 'data:application/openraster;base64,AA==';
    saveResult = { canceled: true };
    const before = saveCalls;
    await runtime.saveFile();
    assert.deepEqual(saveDialogOptions.filters.map(filter => filter.extensions), [['ora']]);
    assert.equal(saveCalls, before, 'Save As cancel must not write a flattened PNG');

    runtime.filePath = 'Documents/unsupported.ora';
    runtime.state.oraHasUnsupportedMetadata = true;
    await runtime.saveFile();
    assert.equal(saveCalls, before, 'unsupported metadata must block even an ORA overwrite');
    assert.ok(notices.some(notice => /cannot save|OpenRaster|metadata/i.test(String(notice.message || ''))));
    await runtime.saveFile('Pictures/flattened.png');
    assert.equal(saveCalls, before + 1, 'an explicit raster destination may flatten the project');
    runtime.state.oraHasUnsupportedMetadata = false;
});

await check('AI replace asks before discarding a dirty document', async () => {
    runtime.host.querySelector = () => ({ value: 'replace' });
    let replaced = 0;
    const originalLoad = runtime.loadImageToCanvas;
    runtime.loadImageToCanvas = async () => { replaced++; return true; };
    runtime.isDirty = true;
    runtime.filePath = 'Documents/current.ora';

    choice = false;
    const cancelledJob = runtime.beginAIJob();
    assert.equal(await runtime.applyAIResult({ url: 'result://image' }, cancelledJob), false);
    runtime.endAIJob(cancelledJob);
    assert.equal(replaced, 0, 'cancel leaves the current document in place');
    assert.equal(runtime.isDirty, true, 'cancel retains unsaved edits');

    choice = 'discard';
    const discardJob = runtime.beginAIJob();
    assert.equal(await runtime.applyAIResult({ url: 'result://image' }, discardJob), true);
    runtime.endAIJob(discardJob);
    assert.equal(replaced, 1, 'replace proceeds only after explicit discard');
    runtime.loadImageToCanvas = originalLoad;
});

await check('AI replace rechecks the document after its discard question', async () => {
    runtime.host.querySelector = () => ({ value: 'replace' });
    runtime.isDirty = true;
    let replaced = 0;
    const originalLoad = runtime.loadImageToCanvas;
    const originalModal = runtime.ctx.modalDialog;
    const originalRevision = runtime.state.documentRevision;
    const originalHistory = runtime.history;
    const originalHistoryIdx = runtime.historyIdx;
    runtime.loadImageToCanvas = async () => { replaced++; return true; };
    let resolvePrompt;
    runtime.ctx.modalDialog = () => new Promise(resolve => { resolvePrompt = resolve; });

    const job = runtime.beginAIJob();
    const pending = runtime.applyAIResult({ url: 'result://image' }, job);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(typeof resolvePrompt, 'function', 'the replacement prompt opened');
    assert.strictEqual(runtime.history, originalHistory, 'the current history remains intact during the prompt');
    assert.equal(runtime.historyIdx, originalHistoryIdx, 'the edit does not need to move the history cursor');
    runtime.state.documentRevision++;
    runtime.isDirty = true;
    resolvePrompt('discard');
    assert.equal(await pending, false, 'a changed document invalidates the old AI result');
    runtime.endAIJob(job);
    assert.equal(replaced, 0, 'stale AI results never replace the newer document');

    runtime.ctx.modalDialog = originalModal;
    runtime.loadImageToCanvas = originalLoad;
    runtime.state.documentRevision = originalRevision;
    runtime.history = originalHistory;
    runtime.historyIdx = originalHistoryIdx;
});

await check('repeated window renders share one prompt and use the latest requested target', async () => {
    let resolvePrompt;
    let promptCount = 0;
    const raceHost = makeEl('div');
    const raceContext = marker => ({
        esc: value => String(value == null ? '' : value),
        t: key => marker + ':' + key,
        api: async () => ({}), iconMarkup: () => '', notify: () => {}, readonly: false,
        modalDialog: () => { promptCount++; return new Promise(resolve => { resolvePrompt = resolve; }); },
        setWindowBeforeClose: () => {}, registerSessionAction: () => {}, decideSessionAction: async () => 'keep'
    });
    window.PixelApp.render(raceHost, 'render-race', raceContext('initial'));
    runtime.isDirty = true;
    window.PixelApp.render(raceHost, 'render-race', raceContext('first'));
    window.PixelApp.render(raceHost, 'render-race', raceContext('latest'));
    assert.equal(promptCount, 1, 'overlapping render requests share the active close question');
    assert.equal(typeof resolvePrompt, 'function');
    resolvePrompt('discard');
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.ok(raceHost.innerHTML.includes('latest:pixel.open'), 'the most recent pending render is applied');
    window.PixelApp.dispose('render-race');
});

const failures = checks.filter(line => line.startsWith('FAIL'));
console.log(checks.join('\n'));
if (failures.length) process.exit(1);
console.log('test-pixel-unsaved-guard: ' + checks.length + ' checks passed');
window.PixelApp.dispose('guard-w1');

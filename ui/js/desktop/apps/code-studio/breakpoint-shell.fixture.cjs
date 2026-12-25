// The breakpoints of a window without a browser: their real files with the real texts and marks of CodeMirror, the real store
// and the real event bus. The tabs, the programs and the time are of the test. Not a part of the bundle.
//   const shell = await createBreakpointShell({ disk: { path: text } })
//   shell.window(id) -> window       window.inside(fn) runs fn in it, window.api has the functions of the studio
//   window.open(path) -> tab         as from the disk, with an editor (tab.view); window.hide(tab) and window.show(tab) as when
//                                    another tab comes to the front; window.close(tab)
//   window.type(tab, changes)        what the user types. window.press(tab, 'moveLineUp') a command of the editor, also undo, redo
//   window.save(tab), shell.write(path, text)      the disk; write tells all windows, null takes the file away
//   window.marks(tab, source) -> '3 7'
//   window.points(path) -> [{ line, text, … }]     what the store has
//   window.programs = [shell.program(adapter, { state, marks: { id: mark } })]
//   shell.run(ms)                    time passes. shell.slow: no file can be read. shell.full: the browser stores nothing
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');
const PURE = ['debug-store-model.js', 'dap-adapters.js', 'breakpoint-model.js', 'file-move-model.js', 'document-model.js', 'marks-model.js'];
const PARTS = ['tab-doc.js', 'editor-marks.js', 'debug-store.js', 'breakpoints.js', 'breakpoint-texts.js', 'breakpoint-files.js', 'breakpoint-actions.js'];

function part(source, from, to) {
    const start = source.indexOf(from), end = source.indexOf(to, start);
    if (start < 0 || end < 0) throw new Error(`"${from}" or "${to}" is not there any more`);
    return source.slice(start, end);
}

let editorModule = null;

async function createBreakpointShell({ disk = {} } = {}) {
    const cm = editorModule = editorModule || { ...await import('@codemirror/state'), ...await import('@codemirror/commands'), ...await import('@codemirror/merge') };
    const shell = { cm, now: 1000, disk: new Map(Object.entries(disk)), timers: new Map(), reads: [], shown: [], said: [], flashed: [], sent: 0, local: new Map() };
    let order = 0;
    const later = (fn, ms) => { shell.timers.set(++order, { at: shell.now + Math.max(0, ms || 0), fn }); return order; };
    const sandbox = {
        shell, cm, console: { error: (...args) => { throw args.find(item => item instanceof Error) || new Error(args.join(' ')); }, warn() {} }, crypto: globalThis.crypto,
        setTimeout: later, clearTimeout: id => shell.timers.delete(id), performance: { timeOrigin: 0, now: () => shell.now }, Date: class extends Date { static now() { return shell.now; } },
        localStorage: { getItem: key => shell.local.get(key) ?? null, setItem(key, value) { if (shell.full) throw new Error('full'); shell.local.set(key, value); } }, window: { addEventListener() {} }, queueMicrotask
    };
    vm.createContext(sandbox);
    PURE.forEach(name => vm.runInContext(read(name), sandbox));
    // Some models know only `self`.
    vm.runInContext('Object.assign(window, Object.fromEntries(Object.entries(globalThis).filter(([name]) => name.startsWith("CodeStudio"))));', sandbox);
    const core = read('core.js'), extensions = read('extensions.js');
    vm.runInContext(`shell.api = (function () {
        const instances = new Map();
        let state = null, latestWindowId = '';
        const studioListeners = new Map();
        const STUDIO_EVENTS = new Set(['debug-state', 'workspace', 'file-change', 'file-disk', 'file-save', 'editor-marks', 'editor-mount', 'files-changed']);
        ${part(core, '    function currentInstance()', '    function sessionRevision(')}
        ${part(core, '    function runWithInstance(', '    async function runAsyncStep(')}
        ${part(core, '    function bindInstance(', '    function addDisposer(')}
        ${part(core, '    function registerDisposer(', '    function clampEditorFontSize(')}
        ${part(core, '    function tr(', '    function esc(')}
        ${part(extensions, '    const reportedExtensionErrors', '    // Every register function returns')}
        ${part(extensions, '    function on(event, listener)', '    // For changes that concern every window')}
        const WORKSPACE_ROOT = '/workspace';
        const DOC = window.CodeStudioDocumentModel, FILE_MOVES = window.CodeStudioFileMoveModel, DAP_ADAPTERS = window.CodeStudioDAPAdapters;
        const onceForEditor = build => { let parts = null; return () => parts || (parts = build(cm)); };
        const windowsOnWorkspace = id => [...instances.values()].filter(instance => instance.workspaceId === id);
        const sameWorkspace = target => { const id = target.workspaceId; return () => isLiveInstance(target) && target.workspaceId === id; };
        const isSourceTab = tab => !!tab && !tab.virtual;
        const editorValue = tab => String(tab.text);
        const activeTab = () => state.openTabs[0] || null;
        const canWrite = () => true;
        const runText = ({ key, text, vars }) => tr(key, text, vars);
        const newEditorState = (cm, tab) => cm.EditorState.create({ doc: tab.text, extensions: [cm.history(), editorMarkExtensions(cm)] });
        const shareTabDocument = (tab, doc) => { if (!tab.modified) tab.saved = doc; tab.text = doc; };
        const noteTabChange = (tab, changes, doc) => {
            tab.text = doc;
            tab.modified = tab.saved === null || !DOC.sameText(doc, tab.saved);
            emit('file-change', { tab, path: tab.path, changes });
        };
        const debugPrograms = () => state.programs;
        const activeDebugPrograms = () => state.programs.filter(program => !['ended', 'failed', 'lost'].includes(program.state));
        const debugProgram = () => state.programs.at(-1) || null;
        const debugWaitText = () => (debugProgram() && debugProgram().state === 'paused' ? '' : 'it runs');
        const newDebugId = () => 'id ' + (shell.ids = (shell.ids || 0) + 1);
        const readTabFile = async (_target, path) => { shell.reads.push(path); if (shell.slow) await new Promise(() => {}); const text = shell.disk.get(path); return text === undefined ? { gone: true } : { file: { content: text } }; };
        const showNotice = notice => shell.shown.push(notice), sayInStudio = text => shell.said.push(text), flashStatus = text => shell.flashed.push(text);
        const renderStatus = () => {}, registerGutterSign = () => {}, registerEditorExtension = () => {}, registerStatusItem = () => {}, registerStudioCommands = () => {}, rememberDebugOpenPlaces = () => {};
        const tabIsShown = tab => !!tab.view, pageStorage = () => ({ getItem: () => null, setItem() {} });
        ${PARTS.map(read).join('\n')}
        drawDebugStrips = () => {}; // There is no page.
        Object.assign(debugLock, { ready: async () => '', again() {}, open: async raw => raw, lock: text => text });
        debugShelf.known = true;
        const mount = tab => {
            const view = {
                state: (tab.editorSnapshot || {}).state || newEditorState(cm, tab), dom: null,
                dispatch(...specs) {
                    const transaction = specs[0] instanceof cm.Transaction ? specs[0] : view.state.update(...specs);
                    view.state = transaction.state;
                    if (!transaction.docChanged) return;
                    if (view.busy) throw new Error('the editor is in the middle of an update');
                    view.busy = true;
                    try { noteTabChange(tab, transaction.changes, transaction.newDoc); tellMovedMarks(tab, transaction); } finally { view.busy = false; }
                }
            };
            const update = view.dispatch;
            view.dispatch = (...specs) => { if (view.busy) throw new Error('the editor is in the middle of an update'); update(...specs); };
            Object.assign(tab, { view, editorSnapshot: null });
            shareTabDocument(tab, view.state.doc);
            emit('editor-mount', { tab });
        };
        return {
            create(id, workspaceId) { const instance = { windowId: id, workspaceId, disposers: [], openTabs: [], programs: [], cmModule: cm, editorType: 'codemirror' }; instances.set(id, instance); return instance; },
            mount, emit, runWithInstance, editorMarks, setEditorMarks, breakpointEditor, breakpointProblemLines, debugStore, changeDebugStore, applyTabText, applyTabChanges, windowsOnWorkspace,
            breakpointsOf, setBreakpoint, changeBreakpoint, toggleBreakpoint, removeBreakpoints, breakpointAt, breakpointStanding, breakpointsAreReady, breakpointPathMoved, breakpointFileState,
            adapterBreakpoints, debugLineOnScreen, debugLineAtStart, debugTextState, runToLine, breakpointOnce, breakpointDesk, lookForBreakpointFiles
        };
    })()`, sandbox);

    const { api } = shell;
    shell.window = (id = 'one', workspaceId = 'local') => {
        const instance = api.create(id, workspaceId);
        const inside = fn => api.runWithInstance(instance, fn);
        const stateOf = tab => inside(() => api.breakpointEditor(tab));
        const window = {
            instance, inside, api,
            get programs() { return instance.programs; }, set programs(list) { instance.programs = list; },
            open(name, text = shell.disk.get(name)) {
                const doc = cm.Text.of(text.split('\n'));
                const tab = { path: name, text: doc, saved: doc, modified: false, problem: null, conflict: null, view: null, get content() { return String(this.text); } };
                instance.openTabs.push(tab);
                inside(() => api.mount(tab));
                return tab;
            },
            hide(tab) { tab.editorSnapshot = { state: tab.view.state }; tab.view = null; },
            show: tab => inside(() => api.mount(tab)),
            close(tab) { instance.openTabs = instance.openTabs.filter(other => other !== tab); },
            type: (tab, changes, more = {}) => inside(() => tab.view.dispatch({ changes, userEvent: 'input', annotations: cm.isolateHistory.of('full'), ...more })),
            press: (tab, name, selection) => inside(() => {
                if (selection) tab.view.dispatch({ selection });
                return cm[name]({ state: tab.view.state, dispatch: transaction => tab.view.dispatch(transaction) });
            }),
            save(tab) { Object.assign(tab, { saved: tab.text, modified: false }); shell.disk.set(tab.path, String(tab.text)); inside(() => api.emit('file-save', { tab, path: tab.path })); },
            line: (tab, number) => stateOf(tab).doc.line(number),
            marks: (tab, source = 'breakpoint') => inside(() => api.editorMarks(stateOf(tab), source)).map(({ line }) => line).join(' '),
            signs: tab => inside(() => ['breakpoint', 'breakpoint-moved'].flatMap(source => api.editorMarks(stateOf(tab), source)).filter(({ elsewhere }) => !elsewhere).map(({ line, kind }) => `${line} ${kind}`)),
            points: name => JSON.parse(JSON.stringify(inside(() => api.debugStore().files[name] || []))),
            lines: name => window.points(name).map(({ line }) => line).join(' '),
            set: (name, ...lines) => lines.forEach(line => inside(() => api.setBreakpoint(name, line)))
        };
        return window;
    };
    // What another program has written, as the page hears of it: open files take over the new text.
    shell.write = (texts, { gone = [], many = false } = {}) => {
        Object.entries(texts).forEach(([name, text]) => shell.disk.set(name, text));
        gone.forEach(name => shell.disk.delete(name));
        ['local'].flatMap(id => api.windowsOnWorkspace(id)).forEach(instance => api.runWithInstance(instance, () => {
            instance.openTabs.filter(tab => tab.path in texts && !tab.modified).forEach(tab => {
                tab.saved = cm.Text.of(texts[tab.path].split('\n'));
                api.applyTabText(tab, texts[tab.path]);
                api.emit('file-disk', { tab, path: tab.path, ends: false });
            });
            api.emit('files-changed', many ? { gone: [], followed: [] } : { paths: [...Object.keys(texts), ...gone], gone, followed: [] });
        }));
    };
    shell.program = (adapter, { state = 'running', marks = {}, can = { conditions: true, counts: true, logs: true, functions: true, restart: true } } = {}) => ({
        id: 'p' + (order += 1), adapter, state, can, marks, breakpoint: id => marks[id] || null, sendBreakpoints() { shell.sent += 1; }, resume() { this.resumed = true; }
    });
    shell.tell = (window, program, change = 'state') => window.inside(() => api.emit('debug-state', { program, change }));
    shell.rest = async () => { for (let i = 0; i < 12; i += 1) await Promise.resolve(); await new Promise(resolve => setImmediate(resolve)); };
    shell.run = async (ms = 0) => {
        const until = shell.now + ms;
        await shell.rest();
        for (;;) {
            const [next] = [...shell.timers].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at || a[0] - b[0]);
            if (!next) break;
            shell.timers.delete(next[0]);
            shell.now = Math.max(shell.now, next[1].at);
            next[1].fn();
            await shell.rest();
        }
        shell.now = until;
    };
    return shell;
}

module.exports = { createBreakpointShell };

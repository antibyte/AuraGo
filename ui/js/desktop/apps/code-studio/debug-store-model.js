/* What the browser remembers for the debugger, by workspace: breakpoints, watch expressions and choices. Never in the project:
   there they would show up in Git, and a cloned one could bring conditions, which are code.
     STORE_KEY                           the key in localStorage
     emptyStore() -> data                { files, functions, exceptions, watch, muted, libraries, last }
       files        { path: [breakpoint] }, breakpoint = { id, line, text, enabled, condition, hit, log, once }. path is one of
                    the workspace or the absolute path of a library
       functions    [{ id, name, enabled, condition, hit }]
       exceptions   { adapter: [filter] }. An adapter that is not there has what is on by default
       watch        [{ id, text }]
       muted        all breakpoints are off, without losing them
       libraries    steps and callers also show code that is not of the project
       last         the key of the launch entry that was debugged last, or ''
     readStore(text, id) -> data         text is what localStorage has. Whatever does not belong there is left out
     writeStore(text, id, data, now) -> { text, problem }
       problem      '', or why nothing was changed: 'breakpoints' or 'watch' too many, 'text' too long
     forgetStore(text, id) -> text
   At most 24 workspaces; the one changed longest ago goes first. Pure functions without DOM access. */
(function (root, factory) {
    'use strict';
    const api = factory();
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    if (root) root.CodeStudioDebugStoreModel = api;
})(typeof window !== 'undefined' ? window : null, () => {
    'use strict';

    const STORE_KEY = 'aurago.codeStudio.debug.v1';
    const WORKSPACES = 24;
    const BREAKPOINTS = 500;
    const WATCH = 50;
    const TEXT = 2048;       // characters
    const LINE_TEXT = 120;   // of the line a breakpoint is on, to find it again
    const PATH = 4096;
    const ADAPTERS = ['go', 'python', 'node'];

    const isObject = value => !!value && typeof value === 'object' && !Array.isArray(value);
    const text = value => (typeof value === 'string' ? value : '');
    const list = value => (Array.isArray(value) ? value : []);
    const isPath = path => path.startsWith('/') && path.length <= PATH;

    function emptyStore() { return { files: {}, functions: [], exceptions: {}, watch: [], muted: false, libraries: false, last: '' }; }

    function cleanBreakpoint(item) {
        if (!isObject(item) || !Number.isInteger(item.line) || item.line < 1 || !text(item.id)) return null;
        return {
            id: item.id, line: item.line, text: text(item.text).slice(0, LINE_TEXT), enabled: item.enabled !== false, condition: text(item.condition), hit: text(item.hit),
            log: text(item.log), once: item.once === true
        };
    }

    function cleanFunction(item) {
        if (!isObject(item) || !text(item.id) || !text(item.name)) return null;
        return { id: item.id, name: item.name, enabled: item.enabled !== false, condition: text(item.condition), hit: text(item.hit) };
    }

    const isShort = item => Object.values(item).every(value => typeof value !== 'string' || value.length <= TEXT);

    // Puts data into the form above. Two of the same id would be one for the debugger, so the first one counts.
    function clean(data) {
        const from = isObject(data) ? data : {};
        const ids = new Set();
        const once = item => !!item && !ids.has(item.id) && !!ids.add(item.id);
        const store = emptyStore();
        Object.entries(isObject(from.files) ? from.files : {}).forEach(([path, items]) => {
            const own = isPath(path) ? list(items).map(cleanBreakpoint).filter(once).sort((a, b) => a.line - b.line) : [];
            if (own.length) store.files[path] = own;
        });
        store.functions = list(from.functions).map(cleanFunction).filter(once);
        store.watch = list(from.watch).filter(item => isObject(item) && text(item.id) && text(item.text)).map(({ id, text: words }) => ({ id, text: words })).filter(once);
        ADAPTERS.filter(adapter => isObject(from.exceptions) && Array.isArray(from.exceptions[adapter])).forEach(adapter => {
            store.exceptions[adapter] = from.exceptions[adapter].filter(filter => text(filter));
        });
        store.muted = from.muted === true;
        store.libraries = from.libraries === true;
        store.last = text(from.last);
        return store;
    }

    const everything = store => [...Object.values(store.files).flat(), ...store.functions];

    function problemOf(store) {
        if (everything(store).length > BREAKPOINTS) return 'breakpoints';
        if (store.watch.length > WATCH) return 'watch';
        const texts = [...everything(store), ...store.watch, { last: store.last }, ...Object.values(store.exceptions).flat().map(filter => ({ filter }))];
        return texts.every(isShort) ? '' : 'text';
    }

    function readAll(raw) {
        try {
            const all = JSON.parse(raw);
            if (isObject(all) && isObject(all.workspaces)) return new Map(Object.entries(all.workspaces).filter(([, data]) => isObject(data)));
        } catch (_) { /* damaged, or nothing there */ }
        return new Map();
    }

    // Somebody else may have written there. What is too much for this page is not a reason to lose the rest.
    function readStore(raw, id) {
        const store = clean(readAll(raw).get(id));
        if (!problemOf(store)) return store;
        let left = BREAKPOINTS;
        const some = items => { const kept = items.filter(isShort).slice(0, left); left -= kept.length; return kept; };
        store.files = Object.fromEntries(Object.entries(store.files).map(([path, items]) => [path, some(items)]).filter(([, items]) => items.length));
        store.functions = some(store.functions);
        store.watch = store.watch.filter(isShort).slice(0, WATCH);
        store.last = store.last.length > TEXT ? '' : store.last;
        Object.entries(store.exceptions).forEach(([adapter, filters]) => { store.exceptions[adapter] = filters.filter(filter => filter.length <= TEXT); });
        return store;
    }

    const write = all => JSON.stringify({ workspaces: Object.fromEntries(all) });

    function writeStore(raw, id, data, now) {
        const store = clean(data);
        const problem = problemOf(store);
        if (problem) return { text: raw || write(new Map()), problem };
        const all = readAll(raw);
        all.set(id, { ...store, at: now });
        const oldest = [...all].filter(([other]) => other !== id).sort((a, b) => (Number(a[1].at) || 0) - (Number(b[1].at) || 0));
        oldest.slice(0, Math.max(0, all.size - WORKSPACES)).forEach(([other]) => all.delete(other));
        return { text: write(all), problem: '' };
    }

    function forgetStore(raw, id) {
        const all = readAll(raw);
        all.delete(id);
        return write(all);
    }

    return { STORE_KEY, WORKSPACES, BREAKPOINTS, WATCH, TEXT, emptyStore, readStore, writeStore, forgetStore };
});

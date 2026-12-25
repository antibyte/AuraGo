    // Breakpoints, watch expressions and choices of the debugger, for the workspace of this window. debug-store-model.js has the
    // form and the limits. The page has them in memory: reading costs nothing, and every change is written right behind it.
    //   debugStore()             the data, and three more. Nobody can change it, and it is the same object as long as nothing in it
    //                            is different.
    //                            known   false until the browser has been read once
    //                            kept    false when the browser keeps nothing, because it is full or there is no key to lock it
    //                                    with (sealing.js): then it holds until the page is closed
    //                            open    this tab of the browser was debugging when its page was left. The program has ended
    //                                    with it; `last` says which one it was
    //   changeDebugStore(fn, id)  fn(store) changes a copy or returns another one. id: another workspace than that of the
    //                            window. Returns '' when it is kept, 'storage' when it only holds for this page, and 'breakpoints', 'watch' or 'text' when there is too much of it and
    //                            nothing was changed
    //   debugStoreIsRead()       a promise, for whoever has to know the breakpoints. startDebugProgram() waits by itself
    //   forgetDebugStore(id)     goes with the workspace
    //   rememberDebugOpen(open, id)  only for debug-program.js
    // All windows and tabs with this workspace hear of a change as 'debug-state' { program: null, change: 'store' }, also when the
    // first reading is through. Whoever changes something before that keeps it.

    const DEBUG_STORE = window.CodeStudioDebugStoreModel;
    const DEBUG_OPEN_KEY = 'aurago.codeStudio.debug.open.v1';

    // How it lies in the browser: locked, because conditions and expressions are text of the user and of the project.
    //   ready()      waits for the key, and always ends. Why nothing is kept, or ''; then what is there stays untouched
    //   again(fn)    fn() when the key comes after all
    //   open(raw)    the text in what is stored; '' when nobody can open it, and then the next change takes its place
    //   lock(text)   what is stored of the text, at once. '' while that is not possible yet: keepDebugStores() is called when
    //                it is. null when it never will be
    const DEBUG_ABOUT = ['debug'];
    const debugLock = {
        ready: async () => { await sealAsked(); return sealTrouble(); },
        again: fn => onSealKey(fn),
        open: async raw => await unsealNote(DEBUG_ABOUT, raw) || '',
        lock(text) {
            const room = 3 * text.length + 64;
            const note = sealNow(DEBUG_ABOUT, text);
            if (!note && room > PAD_MOST) return null;
            if (!note) keepPad(room).then(keepDebugStores);
            return note;
        }
    };

    // raw: what lies in the browser, as this page has last read or written it. text: what is in it.
    const debugShelf = { raw: '', text: '', trouble: '', full: false, known: false, first: null };
    const debugShelves = new Map(); // workspace -> { data, base, shown }. base: what the browser has of it
    let debugWasOpen = null;

    function debugRaw() {
        try { return localStorage.getItem(DEBUG_STORE.STORE_KEY) || ''; } catch (_) { return ''; }
    }

    function frozenStore(value) {
        if (value && typeof value === 'object') Object.values(Object.freeze(value)).forEach(frozenStore);
        return value;
    }

    const sameStore = (a, b) => JSON.stringify(a) === JSON.stringify(b);

    function debugShelfOf(id) {
        if (!debugShelves.has(id)) {
            const base = frozenStore(DEBUG_STORE.readStore(debugShelf.text, id));
            debugShelves.set(id, { data: base, base, shown: null });
        }
        return debugShelves.get(id);
    }

    function debugStoreIsRead() {
        debugShelf.first = debugShelf.first || readDebugStores().then(() => { if (debugShelf.trouble) debugLock.again(readDebugStores); });
        return debugShelf.first;
    }

    // At the first question, when the key has come late, and when another tab has written.
    async function readDebugStores() {
        const trouble = await debugLock.ready();
        let raw, text;
        do {
            raw = debugRaw();
            text = raw && !trouble ? await debugLock.open(raw) : '';
        } while (raw !== debugRaw());
        const news = !debugShelf.known || trouble !== debugShelf.trouble;
        Object.assign(debugShelf, { raw, text, trouble, known: true });
        const changed = [...debugShelves].filter(([id, shelf]) => {
            const before = shelf.data;
            const theirs = frozenStore(DEBUG_STORE.readStore(text, id));
            const joined = DEBUG_STORE.joinStore(shelf.base, before, theirs);
            Object.assign(shelf, { data: sameStore(joined, theirs) ? theirs : frozenStore(joined), base: theirs, shown: null });
            return !sameStore(before, shelf.data);
        }).map(([id]) => id);
        keepDebugStores();
        tellDebugStore(id => news || changed.includes(id));
    }

    // Returns '' or 'storage'. Before the first reading nothing is written: what is there would be lost.
    function keepDebugStores() {
        const waiting = [...debugShelves].filter(([, shelf]) => shelf.data !== shelf.base);
        if (!debugShelf.known || !waiting.length) return '';
        if (!debugShelf.trouble && debugRaw() !== debugShelf.raw) { // Another tab was faster, and its message is still on its way.
            readDebugStores();
            return '';
        }
        const full = !!debugShelf.trouble || !writeDebugStores(waiting);
        if (full !== debugShelf.full) debugShelves.forEach(shelf => { shelf.shown = null; });
        debugShelf.full = full;
        return full ? 'storage' : '';
    }

    // false when there is no room or no storage. The next change tries again.
    function writeDebugStores(waiting) {
        const text = waiting.reduce((all, [id, shelf]) => DEBUG_STORE.writeStore(all, id, shelf.data, Date.now()), debugShelf.text);
        const raw = debugLock.lock(text);
        if (!raw) return raw === '';
        try { localStorage.setItem(DEBUG_STORE.STORE_KEY, raw); } catch (_) { return false; }
        Object.assign(debugShelf, { raw, text });
        waiting.forEach(([, shelf]) => { shelf.base = shelf.data; });
        return true;
    }

    function putDebugStore(id, store) {
        Object.assign(debugShelfOf(id), { data: frozenStore(store), shown: null });
        const problem = keepDebugStores();
        tellDebugStore(other => other === id);
        return problem;
    }

    function tellDebugStore(concerns) {
        Array.from(instances.values()).filter(instance => concerns(instance.workspaceId))
            .forEach(instance => runWithInstance(instance, () => emit('debug-state', { program: null, change: 'store' })));
    }

    /* ---- For everybody ---- */

    function debugStore() {
        debugStoreIsRead();
        const { workspaceId } = state;
        const shelf = debugShelfOf(workspaceId);
        shelf.shown = shelf.shown || Object.freeze({ ...shelf.data, known: debugShelf.known, kept: !debugShelf.full && !debugShelf.trouble, open: debugOpenPlaces().includes(workspaceId) });
        return shelf.shown;
    }

    function changeDebugStore(fn, workspaceId = state.workspaceId) {
        debugStoreIsRead();
        const { data } = debugShelfOf(workspaceId);
        const copy = JSON.parse(JSON.stringify(data));
        const { store, problem } = DEBUG_STORE.checkStore(fn(copy) || copy);
        if (problem || sameStore(store, data)) return problem;
        return putDebugStore(workspaceId, store);
    }

    function forgetDebugStore(id) {
        rememberDebugOpen(false, id);
        debugStoreIsRead().then(() => putDebugStore(id, DEBUG_STORE.emptyStore()));
    }

    /* ---- What was open. Numbers of workspaces and no names, so there is nothing to lock ---- */

    function debugOpenPlaces() {
        if (debugWasOpen) return debugWasOpen;
        try { debugWasOpen = JSON.parse(pageStorage().getItem(DEBUG_OPEN_KEY)); } catch (_) { /* no storage, or damaged */ }
        debugWasOpen = Array.isArray(debugWasOpen) ? debugWasOpen : [];
        return debugWasOpen;
    }

    // In this tab only: another one may be debugging something else, and that has not ended with this page.
    function rememberDebugOpen(open, id = state.workspaceId) {
        const before = debugOpenPlaces();
        if (before.includes(id) === open) return;
        debugWasOpen = open ? [...before, id] : before.filter(other => other !== id);
        debugShelfOf(id).shown = null;
        try { pageStorage().setItem(DEBUG_OPEN_KEY, JSON.stringify(debugWasOpen)); } catch (_) { /* Then nobody says it after a reload. */ }
    }

    window.addEventListener('storage', event => {
        if (debugShelf.first && (event.key === DEBUG_STORE.STORE_KEY || event.key === null)) debugShelf.first.then(readDebugStores);
    });

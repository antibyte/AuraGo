    // Breakpoints, watch expressions and choices of the debugger, for the workspace of this window. debug-store-model.js has the
    // form and the limits.
    //   debugStore()             a copy of the data, and open: { label } of the program that this tab of the browser was debugging.
    //                            After a reload it is still there although the program has ended; null when there is none
    //   changeDebugStore(fn)     fn(store) changes the copy or returns another one. Returns '' when it is kept, 'breakpoints',
    //                            'watch' or 'text' when there is too much of it and nothing was changed, and 'storage' when the
    //                            browser keeps nothing: then it holds until the page is closed
    //   forgetDebugStore(id)     goes with the workspace
    //   rememberDebugOpen(open, id)  only for debug-program.js
    // All windows and tabs with this workspace hear of a change as 'debug-state' { program: null, change: 'store' }.

    const DEBUG_STORE = window.CodeStudioDebugStoreModel;
    const DEBUG_OPEN_KEY = 'aurago.codeStudio.debug.open.v1';
    let debugStoreText = null; // what counts when the browser keeps nothing

    function debugStoreRaw() {
        if (debugStoreText !== null) return debugStoreText;
        try { return localStorage.getItem(DEBUG_STORE.STORE_KEY) || ''; } catch (_) { return ''; }
    }

    function keepDebugStore(text) {
        try {
            localStorage.setItem(DEBUG_STORE.STORE_KEY, text);
            debugStoreText = null;
            return true;
        } catch (_) { // full, or none
            debugStoreText = text;
            return false;
        }
    }

    function debugOpenPrograms() {
        try { return JSON.parse(pageStorage().getItem(DEBUG_OPEN_KEY)) || {}; } catch (_) { return {}; }
    }

    // In this tab only: another one may be debugging something else, and that has not ended with this page.
    function rememberDebugOpen(open, id = state.workspaceId) {
        const all = debugOpenPrograms();
        if (open) all[id] = open;
        else delete all[id];
        try { pageStorage().setItem(DEBUG_OPEN_KEY, JSON.stringify(all)); } catch (_) { /* Then nobody says it after a reload. */ }
    }

    function debugStore() {
        const open = debugOpenPrograms()[state.workspaceId];
        return { ...DEBUG_STORE.readStore(debugStoreRaw(), state.workspaceId), open: open && typeof open.label === 'string' ? { label: open.label } : null };
    }

    // Read anew each time, because another tab may have written in the meantime.
    function changeDebugStore(fn) {
        const { workspaceId } = state;
        const store = DEBUG_STORE.readStore(debugStoreRaw(), workspaceId);
        const before = JSON.stringify(store);
        const next = fn(store) || store;
        if (JSON.stringify(next) === before) return '';
        const { text, problem } = DEBUG_STORE.writeStore(debugStoreRaw(), workspaceId, next, Date.now());
        if (problem) return problem;
        const kept = keepDebugStore(text);
        tellDebugStore(workspaceId);
        return kept ? '' : 'storage';
    }

    function forgetDebugStore(id) {
        keepDebugStore(DEBUG_STORE.forgetStore(debugStoreRaw(), id));
        tellDebugStore(id);
    }

    function tellDebugStore(workspaceId) {
        Array.from(instances.values()).filter(instance => !workspaceId || instance.workspaceId === workspaceId)
            .forEach(instance => runWithInstance(instance, () => emit('debug-state', { program: null, change: 'store' })));
    }

    // Another tab has written.
    window.addEventListener('storage', event => {
        if (event.key !== DEBUG_STORE.STORE_KEY && event.key !== null) return;
        debugStoreText = null;
        tellDebugStore('');
    });
